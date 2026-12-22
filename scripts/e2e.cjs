// Testy E2E w prawdziwym Electronie (okno z grą ze zbudowanego dist/).
//   npx vite build && npx electron scripts/e2e.cjs smoke
//   npx electron scripts/e2e.cjs perf [sekundy]
// smoke: menu -> dyżur 1 (klawiatura) -> zgłoszenie -> wysłanie jednostki z panelu -> koniec dyżuru.
// tutorial: dyżur 1 na świeżym profilu -> nakładka samouczka, pauza czasu, kroki i pominięcie.
// settings: okno ustawień (O w menu), skala UI, tryby dostępności, zmiana skrótu, zapis po restarcie strony.
// resume: wyjście do menu w środku dyżuru, Kontynuuj wraca do tego samego momentu; uszkodzony zapis jest odrzucany.
// lesson: tryb lekcji -> dyżur 1 -> quiz z wyjaśnieniami -> ocena z premią i sesja do raportu.
// perf:  1920x1080, aktywne pożary i 3 kamery, pomiar FPS oraz czasu poszczególnych systemów.
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { app, BrowserWindow } = require('electron');

const MODES = ['smoke', 'perf', 'tutorial', 'settings', 'resume', 'lesson', 'replay'];
const mode = process.argv.find((a) => MODES.includes(a)) ?? 'smoke';
const perfSec = Number(process.argv[process.argv.indexOf('perf') + 1]) || 20;
process.env.NEXUS_E2E = '1';
process.env.NEXUS_USERDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-e2e-'));
require('../electron/main.cjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
let win;

const run = (code) => win.webContents.executeJavaScript(code, true);
async function waitFor(code, what, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await run(code).catch(() => false)) return;
    await sleep(100);
  }
  const scenes = await run(
    `window.__game ? window.__game.scene.getScenes(true).map((s) => s.scene.key).join() : 'brak __game'`,
  ).catch((e) => String(e));
  const logged = errors.length ? `\nbłędy w konsoli:\n${errors.join('\n')}` : '';
  throw new Error(`Przekroczono czas oczekiwania: ${what} (aktywne sceny: ${scenes})${logged}`);
}
const press = async (keyCode) => {
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode });
  await sleep(50);
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode });
};
const CITY = `window.__game.scene.getScene('City')`;
const step = (msg) => console.log(`[e2e] ${msg}`);

async function startShift(downs = 0) {
  await waitFor(`!!window.__game && window.__game.scene.isActive('Menu')`, 'menu');
  // Menu główne -> Wybór dyżuru (pozycja 3), potem lista dyżurów.
  await run(`window.__game.scene.getScene('Menu').activate({ id: 'shifts', enabled: true })`);
  await waitFor(`window.__game.scene.isActive('ShiftSelect')`, 'wybór dyżuru');
  await sleep(300);
  step('wybór dyżuru gotowy, Enter -> odprawa');
  for (let i = 0; i < downs; i++) {
    await press('Down');
    await sleep(150);
  }
  await press('Return');
  await waitFor(`window.__game.scene.isActive('Briefing')`, 'odprawa');
  await sleep(300);
  await press('Return');
  await waitFor(`window.__game.scene.isActive('City') && !!${CITY}.world`, 'scena City');
  step('scena City działa');
}

async function smoke() {
  await startShift();
  await run(`void ${CITY}.world.debug.setSpeed(10)`);
  await waitFor(`document.querySelectorAll('.incident-item').length > 0`, 'zgłoszenie na liście');
  step('zgłoszenie widoczne, klik na liście');
  await run(`document.querySelector('.incident-item').click()`);
  await waitFor(
    `!!document.querySelector('.unit-option__send:not([disabled])')`,
    'przycisk Wyślij',
  );
  await run(`void ${CITY}.world.debug.setSpeed(1)`);
  await run(`document.querySelector('.unit-option__send:not([disabled])').click()`);
  await waitFor(
    `${CITY}.world.fleet.vehicles.some((v) => v.state === 'enRoute')`,
    'jednostka w drodze',
  );
  step('jednostka wysłana i jedzie');
  await run(`void ${CITY}.world.debug.endShift()`);
  await waitFor(`window.__game.scene.isActive('Debrief')`, 'ekran podsumowania');
  step('dyżur zakończony, Debrief widoczny');
  if (await run(`!!document.querySelector('.crash')`)) throw new Error('pojawił się ekran awarii');
}

// Tryb lekcji: po dyżurze quiz z wyjaśnieniami, premia do budżetu i wpis do raportu.
async function lesson() {
  await waitFor(`!!window.__game && window.__game.scene.isActive('Menu')`, 'menu');
  await run(`window.__game.scene.getScene('Menu').activate({ id: 'lesson', enabled: true })`);
  await waitFor(`!!document.querySelector('.quiz input[type=checkbox]')`, 'okno trybu lekcji');
  await run(`document.querySelector('.quiz input[type=checkbox]').click()`);
  await run(`document.querySelector('.quiz .quiz__next').click()`);
  await startShift();
  await run(`void ${CITY}.world.debug.setSpeed(1)`);
  await sleep(500);
  // Kończymy bez narzędzi balansu, żeby wynik trafił do kampanii i sesji.
  await run(`void (${CITY}.world.debug.used = false, ${CITY}.world.shiftRunner.finish())`);
  await waitFor(`!!document.querySelector('.quiz__answer')`, 'quiz po dyżurze');
  const budget = `window.__game.registry.get('campaign').budget`;
  const before = await run(budget);
  for (let i = 0; i < 3; i++) {
    await run(`document.querySelector('.quiz__answer').click()`);
    await waitFor(`!!document.querySelector('.quiz__source')`, 'wyjaśnienie i źródło');
    if (i === 0) await shot('lesson-question');
    await run(`document.querySelector('.quiz-modal:not([hidden]) .quiz__next').click()`);
  }
  await shot('lesson-result');
  const records = await run(`window.__game.registry.get('lesson').session.records`);
  if (records.length !== 1 || records[0].total !== 3) throw new Error('brak wpisu w sesji');
  if ((await run(budget)) < before) throw new Error('budżet zmalał po quizie');
  await run(`document.querySelector('.quiz-modal:not([hidden]) .quiz__next').click()`);
  await waitFor(
    `window.__game.scene.isActive('Debrief') && !document.querySelector('.quiz__answer')`,
    'ocena',
  );
  await sleep(500);
  await shot('lesson-debrief');
  step(`quiz ${records[0].correct}/3, ocena widoczna`);
}

async function shot(name) {
  await sleep(300);
  const dir = process.env.NEXUS_SHOTS;
  if (!dir) return;
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(dir, `${name}.png`), img.toPNG());
}

// Powtórka: dyżur z rozkazami z interfejsu -> ekran oceny -> odtworzenie do końca, ten sam wynik.
async function replay() {
  await waitFor(`!!window.__game && window.__game.scene.isActive('Menu')`, 'menu');
  await run(
    `void window.__game.scene.getScene('Menu').registry.get('campaign').completeTutorial()`,
  );
  await startShift();
  await run(`void ${CITY}.world.clock.setTimeScale(10)`);
  // Zastępczy gracz: wysyła jednostki przyciskami, minigry przerywa.
  const play = `(() => {
    const mini = window.__game.scene.getScenes(true).find((s) => s.scene.key.startsWith('Minigame:'));
    // Kilka sekund akcji, żeby było co pokazać w powtórce.
    if (mini && mini.control?.run.elapsedSec > 4) mini.abort();
    const city = window.__game.scene.getScene('City');
    // Po minigrze czas wraca do x1 - przyspieszamy ponownie.
    if (city.scene.isActive() && city.world.clock.timeScale === 1) city.world.clock.setTimeScale(10);
    const send = document.querySelector('.unit-option__send:not([disabled])');
    if (send) send.click();
    else document.querySelector('.incident-item:not(.is-closed)')?.click();
    return window.__game.scene.isActive('Debrief');
  })()`;
  await waitFor(play, 'koniec dyżuru', 300000);
  const info = await run(
    `(() => { const r = window.__game.scene.getScene('Debrief').result;
      return r.replay && { ticks: r.replay.ticks, types: r.replay.events.map((e) => e.cmd?.type) }; })()`,
  );
  if (!info?.types.includes('dispatch')) throw new Error('brak nagrania z rozkazami');
  step(`nagranie: ${info.ticks} kroków, ${info.types.length} zdarzeń`);
  await shot('replay-debrief');
  await run(
    `(() => { const d = window.__game.scene.getScene('Debrief');
      d.go('City', { replay: d.result.replay }); })()`,
  );
  await waitFor(`!!document.querySelector('.replay-bar')`, 'pasek powtórki');
  await run(`void ${CITY}.player.setSpeed(4)`);
  await waitFor(`${CITY}.minigames.isActive`, 'akcja ratownicza w powtórce', 60000);
  const overlay = await run(
    `window.__game.scene.getScenes(true).some((s) => s.scene.key.startsWith('Minigame:'))`,
  );
  if (overlay) throw new Error('powtórka otworzyła grywalny ekran minigry');
  await shot('replay-playing');
  await run(`void ${CITY}.player.seek(${CITY}.replay.ticks)`);
  await waitFor(
    `document.querySelector('.replay-bar__status').textContent.includes('Koniec powtórki')`,
    'koniec powtórki',
    180000,
  );
  const status = await run(`document.querySelector('.replay-bar__status').textContent`);
  await shot('replay-end');
  step(status);
  if (!status.includes('zgodny z oryginałem')) throw new Error('wynik powtórki inny niż oryginału');
}

// Zapis dyżuru: wyjście w środku dyżuru, powrót przez "Kontynuuj", odrzucenie uszkodzonego pliku.
async function resume() {
  const MENU = `window.__game.scene.getScene('Menu')`;
  await waitFor(`!!window.__game && window.__game.scene.isActive('Menu')`, 'menu');
  await run(
    `void window.__game.scene.getScene('Menu').registry.get('campaign').completeTutorial()`,
  );
  if (await run(`${MENU}.target?.kind === 'resume'`)) throw new Error('zapis dyżuru bez dyżuru');
  await startShift();
  await run(`void ${CITY}.world.clock.setTimeScale(10)`);
  await waitFor(`${CITY}.incidents.incidents.length > 0`, 'zgłoszenie');
  await run(`document.querySelector('.incident-item').click()`);
  await waitFor(
    `!!document.querySelector('.unit-option__send:not([disabled])')`,
    'przycisk Wyślij',
  );
  await run(`document.querySelector('.unit-option__send:not([disabled])').click()`);
  await waitFor(
    `${CITY}.world.fleet.vehicles.some((v) => v.state === 'enRoute')`,
    'jednostka w drodze',
  );
  await sleep(800);
  const snapshot = () =>
    run(`(() => { const w = ${CITY}.world;
      return { t: w.incidents.timeSec, ids: w.incidents.incidents.map((i) => i.id),
        units: w.fleet.vehicles.map((v) => [v.id, v.state]), budget: ${CITY}.campaign.budget,
        scale: w.clock.timeScale }; })()`);
  await run(`void ${CITY}.world.clock.setTimeScale(0)`); // pauza: stan nie ucieka
  await sleep(200);
  const before = await snapshot();
  step(`dyżur w toku: t=${before.t.toFixed(1)} s, zgłoszeń ${before.ids.length}`);
  await run(`window.confirm = () => true; void document.querySelector('.btn--menu').click()`);
  await waitFor(`window.__game.scene.isActive('Menu')`, 'powrót do menu');
  await sleep(300);
  if (!(await run(`${MENU}.items[0].enabled && ${MENU}.target.kind === 'resume'`)))
    throw new Error('po wyjściu w trakcie dyżuru Kontynuuj nie oferuje zapisu');
  step('menu oferuje Kontynuuj z zapisem');
  await run(`void ${MENU}.activate(${MENU}.items[0])`);
  await waitFor(`window.__game.scene.isActive('City') && !!${CITY}.world`, 'wznowiony dyżur');
  await sleep(500);
  const after = await snapshot();
  if (Math.abs(after.t - before.t) > 0.5) throw new Error(`inny czas: ${before.t} -> ${after.t}`);
  if (JSON.stringify(after.ids) !== JSON.stringify(before.ids)) throw new Error('inne zgłoszenia');
  if (JSON.stringify(after.units) !== JSON.stringify(before.units)) throw new Error('inne wozy');
  if (after.budget !== before.budget || after.scale !== 0) throw new Error('inny budżet lub czas');
  step('dyżur wznowiony z tego samego momentu (czas, zgłoszenia, wozy, budżet)');
  await run(`void ${CITY}.world.clock.setTimeScale(5)`);
  await sleep(1500);
  if ((await run(`${CITY}.world.incidents.timeSec`)) <= before.t)
    throw new Error('czas nie płynie');

  // Uszkodzony plik zapisu: odrzucony, menu wraca bez Kontynuuj z zapisem.
  await run(`window.confirm = () => true; void document.querySelector('.btn--menu').click()`);
  await waitFor(`window.__game.scene.isActive('Menu')`, 'menu');
  await sleep(500);
  const file = path.join(process.env.NEXUS_USERDATA, 'shift.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('payload":"', 'payload":"x'));
  await win.webContents.reload();
  await waitFor(`!!window.__game && window.__game.scene.isActive('Menu')`, 'menu po restarcie');
  await sleep(300);
  if (await run(`${MENU}.target?.kind === 'resume'`)) throw new Error('uszkodzony zapis przyjęty');
  if (fs.existsSync(file)) throw new Error('uszkodzony zapis nie został usunięty');
  if (!fs.readdirSync(process.env.NEXUS_USERDATA).some((f) => f.startsWith('shift.rejected-')))
    throw new Error('brak pliku kwarantanny');
  step('uszkodzony zapis odrzucony i odłożony do kwarantanny');
  if (await run(`!!document.querySelector('.crash')`)) throw new Error('pojawił się ekran awarii');
}

// Samouczek: widoczna nakładka, pauza symulacji na czas czytania, przejście kroków, pominięcie.
async function tutorial() {
  await startShift();
  const timeScale = `${CITY}.world.clock.timeScale`;
  const shown = `(() => { const t = document.querySelector('.tutorial'); return !!t && !t.hidden; })()`;
  await run(`void ${CITY}.world.debug.setSpeed(10)`);
  await waitFor(shown, 'nakładka samouczka (krok 1)');
  if ((await run(timeScale)) !== 0) throw new Error('czas gry nie zatrzymał się na kroku czytania');
  step('krok 1 widoczny, czas stoi');
  if (process.argv.includes('--shot')) {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(process.argv[process.argv.indexOf('--shot') + 1], img.toPNG());
  }
  await run(`document.querySelector('.tutorial__continue').click()`);
  if ((await run(timeScale)) === 0) throw new Error('"Rozumiem" nie wznowiło czasu');
  await run(`document.querySelector('.incident-item').click()`);
  await waitFor(
    `document.querySelector('.tutorial__counter')?.textContent.startsWith('Krok 2')`,
    'krok 2 (kamera)',
  );
  await waitFor(
    `!document.querySelector('.tutorial__spot').hidden`,
    'podświetlenie kamery na mapie',
  );
  step('krok 2: podświetlona kamera na mapie');
  await run(`document.querySelector('.tutorial__skip').click()`);
  await waitFor(`!!document.querySelector('.tutorial').hidden`, 'ukrycie nakładki po pominięciu');
  if (await run(`!${CITY}.registry.get('campaign').tutorialDone`)) throw new Error('brak zapisu');
  step('pominięcie ukrywa nakładkę i zapisuje ukończenie');
  if (await run(`!!document.querySelector('.crash')`)) throw new Error('pojawił się ekran awarii');
}

// Ustawienia: zmiany działają od razu, konflikt klawiszy jest odrzucany, po przeładowaniu wracają.
async function settings() {
  await waitFor(`!!window.__game && window.__game.scene.isActive('Menu')`, 'menu');
  await sleep(300);
  await press('O');
  await waitFor(`!document.querySelector('.settings-modal').hidden`, 'okno ustawień');
  step('okno ustawień otwarte klawiszem O');
  const setRange = (index, value) =>
    run(`(() => { const i = document.querySelectorAll('.settings input[type=range]')[${index}];
      i.value = '${value}'; i.dispatchEvent(new Event('input')); })()`);
  const clickCheck = (text) =>
    run(
      `[...document.querySelectorAll('.settings__row--check')].find((r) => r.textContent.includes('${text}')).querySelector('input').click()`,
    );
  const scale = Number(process.argv[process.argv.indexOf('--scale') + 1]) || 140;
  await setRange(5, scale);
  await clickCheck('deuteranopia');
  await clickCheck('migotania');
  const state = () =>
    run(`({ scale: document.documentElement.style.getPropertyValue('--ui-scale'),
      cb: document.body.classList.contains('colorblind'),
      rf: document.body.classList.contains('reduce-flicker') })`);
  const now = await state();
  if (now.scale !== String(scale / 100) || !now.cb || !now.rf)
    throw new Error(`ustawienia nie działają od razu: ${JSON.stringify(now)}`);
  step('skala 140%, deuteranopia i redukcja migotania działają od razu');
  const keyButton = (n) => `document.querySelectorAll('.settings__key')[${n}]`;
  await run(`${keyButton(5)}.click()`); // mapa ciepła
  await press('Space');
  await waitFor(
    `document.querySelector('.settings__message').classList.contains('is-error')`,
    'komunikat konfliktu',
  );
  if ((await run(`${keyButton(5)}.textContent`)) !== 'H') throw new Error('konflikt zmienił skrót');
  step('konflikt klawisza (Spacja) wykryty, skrót bez zmian');
  await run(`${keyButton(5)}.click()`);
  await press('M');
  await waitFor(`${keyButton(5)}.textContent === 'M'`, 'nowy skrót M');
  await press('Escape');
  await waitFor(`document.querySelector('.settings-modal').hidden`, 'zamknięcie okna');
  step('skrót mapy ciepła zmieniony na M');
  await win.webContents.reload();
  await waitFor(`!!window.__game && window.__game.scene.isActive('Menu')`, 'menu po restarcie');
  const after = await state();
  if (after.scale !== String(scale / 100) || !after.cb || !after.rf)
    throw new Error(`ustawienia nie wróciły po restarcie: ${JSON.stringify(after)}`);
  step('ustawienia wróciły po restarcie strony');
  await startShift();
  const rect =
    await run(`(() => { const r = document.querySelector('.btn--settings').getBoundingClientRect();
    return { right: Math.round(r.right), iw: innerWidth }; })()`);
  if (rect.right > rect.iw + 1)
    throw new Error(`układ wychodzi poza okno: ${JSON.stringify(rect)}`);
  await sleep(500);
  await press('M');
  await waitFor(`${CITY}.heatScope === 0`, 'mapa ciepła pod nowym klawiszem');
  step('M przełącza mapę ciepła, układ mieści się w oknie');
  if (process.argv.includes('--shot')) {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(process.argv[process.argv.indexOf('--shot') + 1], img.toPNG());
  }
  if (await run(`!!document.querySelector('.crash')`)) throw new Error('pojawił się ekran awarii');
}

async function emulate(rate) {
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  await dbg.sendCommand('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false,
  });
  if (rate > 1) await dbg.sendCommand('Emulation.setCPUThrottlingRate', { rate });
}

async function perf() {
  const throttle = Number(process.argv[process.argv.indexOf('--throttle') + 1]) || 1;
  await emulate(throttle); // 1920x1080; --throttle N spowalnia CPU N-krotnie (słaby laptop)
  await startShift(2); // dyżur 3 (3 kamery)
  await run(`(() => {
    const c = ${CITY};
    c.world.debug.setGodMode(true);
    for (const t of ['officeFire', 'apartmentFire', 'officeFire', 'apartmentFire', 'industrialFire'])
      try { c.world.debug.forceIncident(t); } catch {}
    for (const m of c.cameraMarkers.values()) c.cameraPreviews.toggle(m.camera);
    c.cameras.main.setZoom(0.5);
    c.world.minigames.start = () => null; // bez minigier: mierzymy mapę
  })()`);
  step(`rozgrzewka 3 s, pomiar ${perfSec} s`);
  await sleep(3000);
  if (process.argv.includes('--shot')) {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(process.argv[process.argv.indexOf('--shot') + 1], img.toPNG());
  }
  await run(`void (window.__measure = (secs) => new Promise((resolve) => {
    const c = ${CITY};
    window.__parts ??= {};
    if (!window.__wrapped) {
      window.__wrapped = true;
      const wrap = (obj, name, label) => {
        const f = obj[name].bind(obj);
        obj[name] = (...a) => { const t = performance.now(); const r = f(...a); window.__parts[label] = (window.__parts[label] ?? 0) + performance.now() - t; return r; };
      };
      wrap(c.world, 'update', 'logika (world.update)');
      wrap(c.cameraPreviews, 'update', 'podglądy kamer');
      wrap(c.fireRenderer, 'sync', 'ogień (emitery)');
      wrap(c.bridge, 'publish', 'most UI (snapshot)');
      const ev = window.__game.events;
      window.__phase = { update: 0, render: 0 }; let mark = 0;
      ev.on('prestep', () => (mark = performance.now()));
      ev.on('poststep', () => (window.__phase.update += performance.now() - mark));
      ev.on('prerender', () => (mark = performance.now()));
      ev.on('postrender', () => (window.__phase.render += performance.now() - mark));
    }
    for (const k of Object.keys(window.__parts)) window.__parts[k] = 0;
    window.__phase.update = 0; window.__phase.render = 0;
    const deltas = []; let last = performance.now(); let frames = 0; const t0 = last;
    const tick = (now) => {
      deltas.push(now - last); last = now; frames++;
      if (now - t0 < secs * 1000) requestAnimationFrame(tick);
      else {
        deltas.sort((x, y) => x - y);
        const total = now - t0;
        resolve({ frames, fps: +(frames / (total / 1000)).toFixed(1), avgMs: +(total / frames).toFixed(2),
          p95Ms: +deltas[Math.floor(deltas.length * 0.95)].toFixed(1), maxMs: +deltas.at(-1).toFixed(1),
          phaseMsPerFrame: { update: +(window.__phase.update / frames).toFixed(2), render: +(window.__phase.render / frames).toFixed(2) },
          partsMsPerFrame: Object.fromEntries(Object.entries(window.__parts).map(([k, v]) => [k, +(v / frames).toFixed(3)])),
          burningTiles: c.fire.burningTiles().length, emitters: c.fireRenderer.assigned.size, objects: c.children.length,
          activeIncidents: c.incidents.active().length, renderer: window.__game.renderer.type, size: [innerWidth, innerHeight] });
      }
    };
    requestAnimationFrame(tick);
  }))`);
  const result = await run(`window.__measure(${perfSec})`);
  if (process.argv.includes('--probe')) {
    // Co kosztuje render: kolejne warianty z wyłączonym elementem sceny.
    const imgs = `${CITY}.children.list.filter((o) => o.type === 'Image')`;
    const variants = {
      'bez obrazów kafli (Image)': [
        `${imgs}.forEach((o) => o.setVisible(false))`,
        `${imgs}.forEach((o) => o.setVisible(true))`,
      ],
      'bez emiterów ognia': [
        `${CITY}.fireRenderer.slots.forEach((s) => { s.fire.setVisible(false); s.smoke.setVisible(false); })`,
        `${CITY}.fireRenderer.slots.forEach((s) => { s.fire.setVisible(true); s.smoke.setVisible(true); })`,
      ],
      'bez Graphics': [
        `${CITY}.children.list.filter((o) => o.type === 'Graphics').forEach((o) => o.setVisible(false))`,
        `${CITY}.children.list.filter((o) => o.type === 'Graphics').forEach((o) => o.setVisible(true))`,
      ],
      'bez Container': [
        `${CITY}.children.list.filter((o) => o.type === 'Container').forEach((o) => o.setVisible(false))`,
        `${CITY}.children.list.filter((o) => o.type === 'Container').forEach((o) => o.setVisible(true))`,
      ],
    };
    const probe = {};
    probe['baseline'] = await run('window.__measure(5)');
    for (const [label, [apply, revert]] of Object.entries(variants)) {
      await run(`void (${apply})`).catch(() => {});
      await sleep(500);
      probe[label] = await run('window.__measure(5)');
      await run(`void (${revert})`).catch(() => {});
    }
    console.log(
      `[e2e] PROBE ${JSON.stringify(Object.fromEntries(Object.entries(probe).map(([k, v]) => [k, { fps: v.fps, render: v.phaseMsPerFrame.render, update: v.phaseMsPerFrame.update }])), null, 1)}`,
    );
  }
  console.log(`[e2e] WYNIK PERF ${JSON.stringify(result, null, 2)}`);
  if (process.argv.includes('--json'))
    fs.writeFileSync(
      process.argv[process.argv.indexOf('--json') + 1],
      JSON.stringify(result, null, 2),
    );
}

app.whenReady().then(async () => {
  await sleep(500);
  win = BrowserWindow.getAllWindows()[0];
  win.webContents.on('console-message', (e, level, message) => {
    const lvl = e.level ?? level; // nowy i stary podpis zdarzenia
    if (lvl === 'error' || lvl >= 3) errors.push(e.message ?? message);
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    errors.push(`render-process-gone: ${d.reason}`);
    console.log('[e2e] render-process-gone', JSON.stringify(d));
  });
  win.on('closed', () => {
    // Okno zamknięte w trakcie testu = awaria procesu GPU/renderera, nie wynik testu (kod 2: ponów).
    if (!finished) {
      console.log('[e2e] okno zamknięte przedwcześnie');
      app.exit(2);
    }
  });
  let code = 0;
  let finished = false;
  try {
    await { perf, tutorial, settings, smoke, resume, lesson, replay }[mode]();
    if (errors.length) throw new Error(`błędy w konsoli:\n${errors.join('\n')}`);
    step(`${mode}: OK`);
  } catch (err) {
    console.error(`[e2e] BŁĄD: ${err.message}`);
    code = 1;
  }
  finished = true;
  try {
    fs.rmSync(process.env.NEXUS_USERDATA, { recursive: true, force: true });
  } catch {
    /* pliki może jeszcze trzymać Chromium; katalog tymczasowy */
  }
  app.exit(code);
});
