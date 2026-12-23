import { applyCommand } from './ReplayCommands.js';

// Symulacja w stałym kroku z kolejką rozkazów: nagrywa grę albo odtwarza zapisane wejścia.
// Każdy krok: rozkazy -> mikrozadania (trasy liczą się asynchronicznie) -> krok świata ->
// mikrozadania. Dzięki temu wynik nie zależy od liczby klatek na sekundę ani od tego,
// ile kroków przypada na jedną klatkę.
// Ile razy oddajemy sterowanie, żeby łańcuchy `await` w systemach dobiegły do końca.
const FLUSH_TURNS = 64;
const MARKER_EVENTS = {
  'incident:created': 'incident',
  'incident:resolved': 'resolved',
  'unit:dispatched': 'dispatch',
  'minigame:start': 'minigame',
  'minigame:end': 'minigameEnd',
  'mass:start': 'mass',
};

async function flush() {
  for (let i = 0; i < FLUSH_TURNS; i++) await null;
}

export class ReplayDriver {
  // world: createShiftWorld(); cfg: balance.replay; replay: nagranie do odtworzenia albo null.
  constructor({ world, cfg, replay = null }) {
    Object.assign(this, { world, cfg, replay });
    this.tickMs = 1000 / cfg.tickHz;
    this.previewEvery = Math.max(1, Math.round(cfg.previewRevealSec * cfg.tickHz));
    this.tick = 0;
    this.queue = [];
    this.events = [];
    this.markers = [];
    this.previews = [];
    this.next = 0; // pierwsze niewykonane zdarzenie nagrania
    this.backlogMs = 0;
    this.pending = null; // trwająca seria kroków
    this.stopped = false;
    this.lastScale = world.clock.timeScale;

    this.handlers = Object.entries(MARKER_EVENTS).map(([name, kind]) => [
      name,
      (e) => this.mark(kind, e),
    ]);
    this.handlers.push(['minigame:input', (e) => this.note(e)]);
    for (const [name, fn] of this.handlers) world.bus.on(name, fn);
    world.minigames.sink = (cmd) => void this.submit(cmd);
  }

  get isPlayback() {
    return this.replay !== null;
  }

  // Po world.start() i odtworzeniu zapisu: od tej skali czasu liczymy zmiany z zewnątrz.
  begin() {
    this.lastScale = this.world.clock.timeScale;
  }

  destroy() {
    this.stopped = true;
    this.queue = [];
    for (const [name, fn] of this.handlers) this.world.bus.off(name, fn);
    this.world.minigames.sink = null;
  }

  // Rozkaz gracza: wykona się na początku najbliższego kroku. W powtórce wejście jest ignorowane.
  // -> Promise z wynikiem rozkazu (null w powtórce).
  submit(cmd) {
    if (this.isPlayback || this.stopped) return Promise.resolve(null);
    return new Promise((resolve) => this.queue.push({ cmd, resolve }));
  }

  // Decyzja w minigrze: tylko do wglądu (na świat działa dopiero minigameResult).
  note(note) {
    if (!this.isPlayback) this.events.push({ t: this.tick, note: { ...note } });
  }

  mark(kind, event) {
    if (this.isPlayback) return;
    const incidentId =
      kind === 'dispatch' || kind.startsWith('minigame') ? event.incidentId : event.id;
    const name = this.world.incidents.get(incidentId)?.name ?? '';
    this.markers.push({ t: this.tick, kind, label: kind === 'mass' ? '' : name });
  }

  run(cmd) {
    if (cmd.type === 'previews') this.previews = [...cmd.ids];
    return applyCommand(this.world, cmd);
  }

  record(cmd) {
    this.events.push({ t: this.tick, cmd: structuredClone(cmd) });
    return this.run(cmd);
  }

  get canStep() {
    return !this.stopped && !this.world.shiftRunner.ended;
  }

  async step() {
    const { clock } = this.world;
    if (this.isPlayback) {
      const { events } = this.replay;
      for (; this.next < events.length && events[this.next].t <= this.tick; this.next++) {
        if (events[this.next].cmd) this.run(events[this.next].cmd);
      }
    } else {
      // Skala czasu zmieniona poza krokiem (przyciski, skróty, panel balansu).
      if (clock.timeScale !== this.lastScale) {
        this.record({ type: 'clock', scale: clock.timeScale });
      }
      for (const { cmd, resolve } of this.queue.splice(0)) {
        Promise.resolve(this.record(cmd)).then(resolve);
      }
    }
    await flush();
    if (!this.canStep) return;
    if (this.tick % this.previewEvery === 0 && this.previews.length > 0) {
      this.world.cameraSystem.revealThroughPreviews(this.previews);
    }
    this.world.update(this.tickMs);
    this.lastScale = clock.timeScale;
    this.tick += 1;
    await flush();
  }

  // Wykonuje do `ticks` kroków. -> Promise (równoległe wywołanie zwraca trwającą serię).
  runTicks(ticks, shouldContinue = () => true) {
    if (this.pending) return this.pending;
    this.pending = (async () => {
      for (let i = 0; i < ticks && this.canStep && shouldContinue(); i++) await this.step();
    })().finally(() => (this.pending = null));
    return this.pending;
  }

  // Klatka gry: surowa delta zamieniana na całe kroki (nadmiar ponad limit przepada).
  advance(rawDeltaMs) {
    if (this.pending) {
      this.backlogMs += rawDeltaMs;
      return this.pending;
    }
    const max = this.cfg.maxTicksPerFrame;
    this.backlogMs = Math.min(this.backlogMs + rawDeltaMs, max * this.tickMs);
    const ticks = Math.floor(this.backlogMs / this.tickMs);
    this.backlogMs -= ticks * this.tickMs;
    return ticks > 0 ? this.runTicks(ticks) : Promise.resolve();
  }
}
