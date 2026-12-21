import { computeStars, summarize } from './shiftScoring.js';

// Przebieg dyżuru: komunikaty, pogoda, statystyki i koniec zmiany.
// Zgłoszenia z harmonogramu spawnuje IncidentSystem (timeline.incidents);
// runner czyta jego zegar, więc skala czasu gry działa tak samo wszędzie.
// cfg: balance.shifts { overtimeGraceSec }; scoring: ScoringSystem (opcjonalnie) - raport w wyniku;
// power: PowerGrid (opcjonalnie) - dyżur nie kończy się przed zapowiedzianymi awariami;
// isDebug: () => bool - czy użyto narzędzi balansu (DebugTools);
// pending: systemy z `hasPending` (czujniki, LPR) - dyżur czeka na ich zaplanowane zdarzenia;
// hospitals: HospitalSystem (opcjonalnie) - dyżur nie kończy się, dopóki wozy wiozą poszkodowanych.
export class ShiftRunner {
  constructor({
    shift,
    timeline,
    incidents,
    bus,
    cfg,
    scoring = null,
    power = null,
    pending = [],
    hospitals = null,
    isDebug = () => false,
  }) {
    Object.assign(this, {
      shift,
      incidents,
      bus,
      cfg,
      scoring,
      power,
      pending,
      hospitals,
      isDebug,
    });
    this.messages = [...timeline.messages];
    this.weather = [...timeline.weather];
    this.createdAt = new Map();
    this.reactions = new Map(); // incidentId -> sekundy do pierwszego wysłania wozu
    this.outcomes = [];
    this.ended = false;
    this.result = null;
    this.handlers = [
      ['incident:created', ({ id }) => this.createdAt.set(id, this.incidents.timeSec)],
      ['unit:dispatched', (e) => this.onDispatched(e)],
      ['incident:resolved', ({ outcome }) => this.outcomes.push(outcome)],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
  }

  start() {
    const { shift } = this;
    this.bus.emit('shift:started', {
      shiftId: shift.id,
      name: shift.name,
      durationSec: shift.durationSec,
      budget: shift.start.budget,
    });
    this.applyDue();
  }

  onDispatched({ incidentId }) {
    if (!incidentId || this.reactions.has(incidentId) || !this.createdAt.has(incidentId)) return;
    this.reactions.set(incidentId, this.incidents.timeSec - this.createdAt.get(incidentId));
  }

  applyDue() {
    const t = this.incidents.timeSec;
    while (this.weather.length && this.weather[0].atSec <= t) {
      const { rain, fog } = this.weather.shift();
      const state = {};
      if (rain !== undefined) state.rain = rain;
      if (fog !== undefined) state.fog = fog;
      for (const [layer, on] of Object.entries(state)) this.bus.emit('fx:toggle', { layer, on });
      this.bus.emit('weather:changed', state);
    }
    while (this.messages.length && this.messages[0].atSec <= t) {
      const m = this.messages.shift();
      this.bus.emit(m.event, m.payload);
    }
  }

  stats() {
    const unresolved = this.incidents.active().map(() => 'unresolved');
    return summarize([...this.reactions.values()], [...this.outcomes, ...unresolved]);
  }

  update() {
    if (this.ended) return;
    this.applyDue();
    const t = this.incidents.timeSec;
    const idle = this.incidents.active().length === 0 && !this.hospitals?.hasPending;
    const allScheduled =
      this.incidents.schedule.length === 0 &&
      this.incidents.followUps.length === 0 &&
      this.messages.length === 0 &&
      !this.power?.hasPending &&
      !this.pending.some((s) => s.hasPending);
    const over = t >= this.shift.durationSec;
    if (
      (allScheduled && idle) ||
      (over && idle) ||
      t >= this.shift.durationSec + this.cfg.overtimeGraceSec
    )
      this.finish();
  }

  finish() {
    this.ended = true;
    const stats = this.stats();
    this.result = {
      shiftId: this.shift.id,
      stats,
      stars: computeStars(stats, this.shift.stars),
      elapsedSec: this.incidents.timeSec,
      report: this.scoring?.report() ?? null,
      debug: this.isDebug(), // dyżur z narzędziami balansu: bez zapisu do kampanii
    };
    this.bus.emit('shift:ended', this.result);
  }
}
