import { el, button } from './dom.js';
import { eventBus } from '../core/index.js';
import { formatClock } from './uiModel.js';

const KIND_LABELS = {
  incident: 'Zgłoszenie',
  dispatch: 'Wysłanie jednostki',
  minigame: 'Akcja ratownicza',
  minigameEnd: 'Koniec akcji',
  resolved: 'Zamknięcie zgłoszenia',
  mass: 'Zdarzenie masowe',
};
const ACTION_LABELS = {
  advance: 'koniec rozpoznania',
  agent: 'wybór środka gaśniczego',
  units: 'liczba jednostek',
  exit: 'ewakuacja wyjściem',
  distress: 'reakcja na zagrożenie strażaka',
  guess: 'wskazany typ pojazdu',
  finishRecon: 'koniec rozpoznania',
  finishSafety: 'koniec zabezpieczenia',
  'click:recon': 'oznaczenie poszkodowanego',
  'click:safety': 'zabezpieczenie pojazdu',
  'click:cut': 'cięcie nożycami',
  classify: 'klasyfikacja obiektu',
  finish: 'koniec analizy',
};

// Pasek odtwarzania: pauza, prędkość, przewijanie do zdarzeń. Kamera mapy pozostaje swobodna.
export class ReplayBar {
  constructor({ player, onSeek, onRestart, onExit }) {
    Object.assign(this, { player, onSeek, onRestart, onExit });
    const { replay, cfg } = player;
    this.hz = replay.tickHz;
    this.root = el('div', 'replay-bar');
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Powtórka dyżuru');
    this.status = el('div', 'replay-bar__status');
    this.status.setAttribute('role', 'status');
    this.time = el('span', 'replay-bar__time');
    this.pauseBtn = button('Pauza', 'btn', () => player.togglePause(), { title: 'Spacja' });
    this.speedBtns = cfg.speeds.map((s, i) =>
      button(`×${s}`, 'btn btn--speed', () => player.setSpeed(s), { title: `Klawisz ${i + 1}` }),
    );
    this.events = el('select', 'replay-bar__events');
    this.events.setAttribute('aria-label', 'Przewiń do zdarzenia');
    this.events.append(new Option('Przewiń do zdarzenia…', ''));
    const lead = Math.round(cfg.jumpLeadSec * this.hz);
    for (const m of replay.markers) {
      const label = `${this.clockAt(m.t)} ${KIND_LABELS[m.kind] ?? ''} ${m.label ?? ''}`;
      this.events.append(new Option(label.trim(), String(Math.max(0, m.t - lead))));
    }
    this.events.addEventListener('change', () => {
      if (this.events.value !== '') this.onSeek(Number(this.events.value));
      this.events.value = '';
      this.events.blur();
    });

    const controls = el('div', 'replay-bar__controls');
    controls.append(
      button('⏮ Od początku', 'btn', () => this.onRestart()),
      button('« Zdarzenie', 'btn', () => this.jump(-1), { title: 'Strzałka w lewo' }),
      this.pauseBtn,
      ...this.speedBtns,
      button('Zdarzenie »', 'btn', () => this.jump(1), { title: 'Strzałka w prawo' }),
      this.events,
      this.time,
      button('Zamknij powtórkę', 'btn', () => this.onExit()),
    );
    this.root.append(this.status, controls);
    document.getElementById('game').append(this.root);
    document.body.classList.add('is-replay');

    this.minigame = null;
    this.handlers = [
      ['minigame:start', ({ type }) => (this.minigame = type)],
      ['minigame:end', () => (this.minigame = null)],
    ];
    for (const [name, fn] of this.handlers) eventBus.on(name, fn);

    this.onKey = (e) => this.handleKey(e);
    window.addEventListener('keydown', this.onKey);
    this.sync();
  }

  clockAt(tick) {
    return formatClock(tick / this.hz);
  }

  jump(direction) {
    const tick = this.player.markerTick(direction);
    if (tick !== null) this.onSeek(tick);
  }

  handleKey(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.target?.tagName === 'SELECT') return;
    const speed = this.player.cfg.speeds[Number(e.key) - 1];
    if (e.key === ' ') this.player.togglePause();
    else if (speed) this.player.setSpeed(speed);
    else if (e.key === 'ArrowRight') this.jump(1);
    else if (e.key === 'ArrowLeft') this.jump(-1);
    else return;
    e.preventDefault();
  }

  // Ekranów minigier nie odtwarzamy: pokazujemy ostatnią nagraną decyzję gracza.
  minigameCaption() {
    const { replay, driver } = this.player;
    const last = replay.events.findLast(
      (e) => e.note && e.t <= driver.tick && e.note.type === this.minigame,
    );
    const action = last ? (ACTION_LABELS[last.note.action] ?? last.note.action) : null;
    return `Trwa akcja ratownicza${action ? ` · ostatnia decyzja: ${action}` : ''}`;
  }

  sync() {
    const { player } = this;
    const { driver, replay } = player;
    this.time.textContent = `${this.clockAt(driver.tick)} / ${this.clockAt(replay.ticks)}`;
    this.pauseBtn.textContent = player.paused ? 'Wznów' : 'Pauza';
    this.speedBtns.forEach((b, i) =>
      b.setAttribute('aria-pressed', String(player.cfg.speeds[i] === player.speed)),
    );
    if (this.result) return;
    if (player.target !== null) this.status.textContent = 'Przewijanie…';
    else this.status.textContent = this.minigame ? this.minigameCaption() : 'Powtórka dyżuru';
  }

  showResult(result, matches) {
    this.result = result;
    const saved = result.report?.peopleSaved ?? result.peopleSaved ?? 0;
    const score = result.report ? ` · wynik ${result.report.score} pkt` : '';
    const stars = result.stars === undefined ? '' : ` · gwiazdki: ${result.stars}`;
    this.status.textContent =
      `Koniec powtórki${stars}${score} · uratowane osoby: ${saved}. ` +
      (matches ? 'Wynik zgodny z oryginałem.' : 'UWAGA: wynik różni się od oryginału.');
    this.status.classList.toggle('is-bad', !matches);
  }

  destroy() {
    window.removeEventListener('keydown', this.onKey);
    for (const [name, fn] of this.handlers) eventBus.off(name, fn);
    document.body.classList.remove('is-replay');
    this.root.remove();
  }
}
