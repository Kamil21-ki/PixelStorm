// Narzędzia balansu: przyspieszanie czasu, god-mode i wymuszanie zdarzeń.
// Czysta logika nad światem dyżuru (ShiftWorld); panel HTML jest osobno (BalanceDebugPanel).
// cfg: balance.debug { timeSpeeds[], forceTemplates?[], weatherPresets }.
// Dyżur rozegrany z narzędziami jest oznaczony (`debug`) i nie trafia do zapisu kampanii.
export class DebugTools {
  constructor({ world, cfg }) {
    Object.assign(this, { world, cfg, bus: world.bus });
    this.godMode = false;
    this.used = false; // true, gdy cokolwiek zmieniło przebieg dyżuru
    this.log = [];
  }

  get state() {
    return {
      godMode: this.godMode,
      timeScale: this.world.clock.timeScale,
      used: this.used,
    };
  }

  announce(kind, detail = {}) {
    this.log.push({ kind, ...detail });
    this.bus.emit('debug:changed', { kind, ...this.state, ...detail });
  }

  setSpeed(scale) {
    if (!this.cfg.timeSpeeds.includes(scale)) return false;
    if (this.world.minigames.isActive) return false;
    this.world.clock.setTimeScale(scale);
    if (scale > Math.max(...this.world.data.balance.timeSpeeds)) this.used = true;
    this.announce('speed', { scale });
    return true;
  }

  // God-mode: zgłoszenia nie przepadają po czasie ani nie eskalują; wozy nie tracą łączności.
  setGodMode(on) {
    this.godMode = Boolean(on);
    this.world.incidents.suspendTimeouts = this.godMode;
    this.world.escalation.suspended = this.godMode;
    if (this.godMode) this.used = true;
    this.announce('godMode');
    return this.godMode;
  }

  // Wymuszone zgłoszenie z szablonu (opcjonalnie w danym miejscu). -> Incident | null
  forceIncident(templateId, position = null) {
    const inc = this.world.incidents.spawn({ templateId, position });
    if (inc) this.markUsed('incident', { templateId, id: inc.id });
    return inc;
  }

  forceEscalation(incidentId) {
    const inc = this.world.incidents.get(incidentId);
    if (!inc || inc.isClosed) return false;
    const previous = inc.severity;
    if (!inc.escalate()) return false;
    this.bus.emit('incident:escalated', {
      id: inc.id,
      severity: inc.severity,
      previous,
      reason: 'debug',
      elapsedSec: this.world.incidents.timeSec - inc.createdAtSec,
    });
    this.markUsed('escalation', { id: incidentId });
    return true;
  }

  forceSensor(sensorId, level) {
    const { sensors } = this.world;
    const ok = level === 'red' ? sensors.raiseRed(sensorId) : sensors.raiseYellow(sensorId);
    if (ok) this.markUsed('sensor', { sensorId, level });
    return ok;
  }

  forceWeather(preset) {
    const state = this.cfg.weatherPresets[preset];
    if (!state) return false;
    for (const [layer, on] of Object.entries(state)) this.bus.emit('fx:toggle', { layer, on });
    this.bus.emit('weather:changed', { ...state });
    this.markUsed('weather', { preset });
    return true;
  }

  // Natychmiastowy koniec dyżuru z bieżącym stanem (np. do testu ekranu podsumowania).
  endShift() {
    this.markUsed('endShift'); // najpierw znacznik, żeby wynik dyżuru był oznaczony
    this.world.shiftRunner.finish();
  }

  markUsed(kind, detail) {
    this.used = true;
    this.announce(kind, detail);
  }
}
