import { TUTORIAL_UI } from '../core/config.js';

// Prowadzony samouczek (czysta logika, bez DOM i Phasera): sekwencja kroków z data/tutorial.json.
// Krok czeka na `startOn` (opcjonalnie), pokazuje tekst (faza "read", z przyciskiem i opcjonalną
// pauzą symulacji), potem czeka na zdarzenie `completeOn` (faza "do"). Interfejs tylko wyświetla
// zdarzenia tutorial:* i odpowiada żądaniami tutorial:continue-request / tutorial:skip-request.
// Pauza dotyczy wyłącznie zegara symulacji (GameClock); UI HTML działa normalnie.

export const PRESENT = '$present'; // w match: wartość musi istnieć (nie null/undefined)
const SEEN_LIMIT = 20;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const names = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

// Czy payload zdarzenia spełnia warunki { pole: wartość | "$present" }.
export function matchPayload(payload, match) {
  if (!match) return true;
  return Object.entries(match).every(([key, want]) => {
    const got = payload?.[key];
    return want === PRESENT ? got !== null && got !== undefined : got === want;
  });
}

// Samouczek startuje sam tylko na dyżurze z data/tutorial.json, dopóki nie został ukończony
// ani pominięty, a gracz nie zaliczył tego dyżuru (stary zapis nie dostaje samouczka).
export function shouldAutoStart({ tutorial, shiftId, tutorialDone, shiftCompleted }) {
  return shiftId === tutorial?.shiftId && !tutorialDone && !shiftCompleted;
}

// Walidacja data/tutorial.json -> lista komunikatów (pusta = poprawny).
// ctx: { shiftIds: string[] }.
export function validateTutorial(data, { shiftIds = [] } = {}) {
  const problems = [];
  const add = (path, message) => problems.push(`data/tutorial.json: ${path}: ${message}`);
  if (!isObj(data)) return ['data/tutorial.json: oczekiwano obiektu JSON'];
  if (!shiftIds.includes(data.shiftId)) add('shiftId', `nieznany dyżur "${data.shiftId}"`);
  if (data.finishOn !== undefined && !isText(data.finishOn)) add('finishOn', 'oczekiwano tekstu');
  if (!Array.isArray(data.steps) || data.steps.length === 0) {
    add('steps', 'oczekiwano niepustej listy kroków');
    return problems;
  }
  const seen = new Set();
  data.steps.forEach((s, i) => {
    const p = `steps[${i}]`;
    if (!isObj(s)) return add(p, 'oczekiwano obiektu');
    if (!isText(s.id)) add(`${p}.id`, 'brak identyfikatora');
    else if (seen.has(s.id)) add(`${p}.id`, `powtórzony identyfikator "${s.id}"`);
    else seen.add(s.id);
    if (!isText(s.text)) add(`${p}.text`, 'brak tekstu po polsku');
    if (s.hint !== undefined && !isText(s.hint)) add(`${p}.hint`, 'oczekiwano tekstu');
    for (const f of ['startOn', 'completeOn']) {
      const list = names(s[f]);
      if (s[f] !== undefined && (list.length === 0 || !list.every(isText)))
        add(`${p}.${f}`, 'oczekiwano nazwy zdarzenia albo listy nazw');
    }
    for (const f of ['startMatch', 'completeMatch']) {
      if (s[f] !== undefined && !isObj(s[f]))
        add(`${p}.${f}`, 'oczekiwano obiektu { pole: wartość }');
    }
    if (s.startMatch && !s.startOn) add(`${p}.startMatch`, 'wymaga startOn');
    if (s.completeMatch && !s.completeOn) add(`${p}.completeMatch`, 'wymaga completeOn');
    if (s.button !== undefined && !isText(s.button)) add(`${p}.button`, 'oczekiwano tekstu');
    if (!s.completeOn && !s.button) add(p, 'krok bez completeOn musi mieć przycisk (button)');
    if (s.pause && !s.button) add(`${p}.pause`, 'pauza wymaga przycisku wznowienia (button)');
    if (s.forceOn && !s.startOn) add(`${p}.forceOn`, 'wymaga startOn');
    if (s.highlight !== undefined && !isText(s.highlight))
      add(`${p}.highlight`, 'oczekiwano selektora CSS');
    if (s.mapTarget !== undefined && !TUTORIAL_UI.mapTargets.includes(s.mapTarget))
      add(`${p}.mapTarget`, `dozwolone: ${TUTORIAL_UI.mapTargets.join(', ')}`);
    if (s.anchor !== undefined && !TUTORIAL_UI.anchors.includes(s.anchor))
      add(`${p}.anchor`, `dozwolone: ${TUTORIAL_UI.anchors.join(', ')}`);
  });
  return problems;
}

export class TutorialSystem {
  // data: data/tutorial.json; clock: GameClock; canPause(): czy wolno zatrzymać symulację teraz.
  constructor({ bus, clock, data, canPause = () => true }) {
    this.bus = bus;
    this.clock = clock;
    this.steps = data.steps;
    this.finishOn = data.finishOn ?? null;
    this.canPause = canPause;
    this.state = 'idle'; // idle | waiting | read | do | hold
    this.index = -1;
    this.seen = new Map(); // zdarzenie -> ostatnie payloady (gracz mógł wykonać krok wcześniej)
    this.paused = false;
    this.resumeScale = 1;
    this.listeners = [];
    this.onContinue = () => this.continue();
    this.onSkip = () => this.skip();
    this.onEnded = () => this.onShiftEnded();
    this.onMenu = () => this.abort();
  }

  get active() {
    return this.state !== 'idle';
  }

  get step() {
    return this.steps[this.index] ?? null;
  }

  start() {
    if (this.active) this.teardown();
    this.seen.clear();
    this.index = -1;
    this.bus.on('tutorial:continue-request', this.onContinue);
    this.bus.on('tutorial:skip-request', this.onSkip);
    this.bus.on('shift:ended', this.onEnded);
    this.bus.on('ui:menu-request', this.onMenu);
    const events = new Set(this.finishOn ? [this.finishOn] : []);
    for (const s of this.steps) {
      for (const e of [...names(s.startOn), ...names(s.completeOn)]) events.add(e);
    }
    for (const event of events) {
      const fn = (payload) => this.onEvent(event, payload);
      this.listeners.push([event, fn]);
      this.bus.on(event, fn);
    }
    this.bus.emit('tutorial:started', { total: this.steps.length });
    this.enter(0);
  }

  // Zdarzenie z gry: zapamiętaj, potem ewentualnie przejdź dalej.
  onEvent(event, payload) {
    if (!this.active) return;
    const list = this.seen.get(event) ?? [];
    list.push(payload);
    this.seen.set(event, list.slice(-SEEN_LIMIT));

    if (event === this.finishOn) return this.finish('completed');
    const idle = this.state === 'waiting' || this.state === 'hold';
    const forced = this.steps.findIndex(
      (s, i) =>
        s.forceOn &&
        (i !== this.index || idle) &&
        names(s.startOn).includes(event) &&
        matchPayload(payload, s.startMatch),
    );
    if (forced >= 0) return this.begin(forced);
    const step = this.step;
    if (this.state === 'waiting' && this.startMet(step)) this.begin(this.index);
    else if (this.state === 'do' && this.completeMet(step)) this.advance();
  }

  seenMatch(events, match) {
    return names(events).some((e) => (this.seen.get(e) ?? []).some((p) => matchPayload(p, match)));
  }

  startMet(step) {
    return !step.startOn || this.seenMatch(step.startOn, step.startMatch);
  }

  completeMet(step) {
    return step.completeOn !== undefined && this.seenMatch(step.completeOn, step.completeMatch);
  }

  enter(index) {
    this.resume();
    if (index >= this.steps.length) return this.finish('completed');
    this.index = index;
    if (this.startMet(this.step)) this.begin(index);
    else {
      this.state = 'waiting';
      this.emitStep();
    }
  }

  // Krok się zaczyna: faza czytania (przycisk, ewentualna pauza) albo od razu wykonanie.
  begin(index) {
    this.resume();
    this.index = index;
    const step = this.step;
    if (!step.button) return this.startDo();
    this.state = 'read';
    if (step.pause && this.canPause() && this.clock.timeScale > 0) {
      this.resumeScale = this.clock.timeScale;
      this.paused = true;
      this.clock.setTimeScale(0);
    }
    this.emitStep();
  }

  startDo() {
    this.resume();
    if (this.completeMet(this.step)) return this.advance(); // gracz zrobił to już wcześniej
    this.state = 'do';
    this.emitStep();
  }

  advance() {
    this.enter(this.index + 1);
  }

  // Przycisk "Rozumiem": wznawia czas i przechodzi do wykonania (albo kończy krok bez completeOn).
  continue() {
    if (this.state !== 'read') return;
    this.resume();
    if (this.step.completeOn !== undefined) this.startDo();
    else this.advance();
  }

  skip() {
    if (this.active) this.finish('skipped');
  }

  // Wyjście z dyżuru bez ukończenia: nic nie zapisujemy, samouczek wróci przy następnym starcie.
  abort() {
    if (this.active) this.finish('aborted');
  }

  // Koniec dyżuru: czas już nie płynie. Czekamy na krok wymuszony (ekran oceny) albo kończymy.
  onShiftEnded() {
    if (!this.active) return;
    this.resume();
    if (this.steps.some((s) => s.forceOn)) {
      this.state = 'hold';
      this.emitStep();
    } else this.finish('completed');
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    if (this.clock.timeScale === 0) this.clock.setTimeScale(this.resumeScale);
  }

  emitStep() {
    const step = this.step;
    const visible = this.state === 'read' || this.state === 'do';
    this.bus.emit('tutorial:step', {
      id: step.id,
      index: this.index,
      total: this.steps.length,
      phase: visible ? this.state : 'waiting',
      text: this.state === 'do' && step.hint ? step.hint : step.text,
      button: this.state === 'read' ? step.button : null,
      highlight: step.highlight ?? null,
      mapTarget: step.mapTarget ?? null,
      anchor: step.anchor ?? TUTORIAL_UI.defaultAnchor,
    });
  }

  finish(reason) {
    this.teardown();
    this.bus.emit('tutorial:finished', { reason });
  }

  teardown() {
    this.resume();
    this.state = 'idle';
    this.index = -1;
    for (const [event, fn] of this.listeners) this.bus.off(event, fn);
    this.listeners = [];
    this.bus.off('tutorial:continue-request', this.onContinue);
    this.bus.off('tutorial:skip-request', this.onSkip);
    this.bus.off('shift:ended', this.onEnded);
    this.bus.off('ui:menu-request', this.onMenu);
  }

  destroy() {
    this.teardown();
  }
}
