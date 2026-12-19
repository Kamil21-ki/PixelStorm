// Czujniki IoT w strefach przemysłowych i tunelach (czysta logika, bez Phasera).
// Żółty = podwyższone ryzyko: powstaje zgłoszenie ostrzegawcze. Opanowane w oknie czasu
// (jednostka na miejscu) - katastrofie zapobieżono. Zignorowane - czujnik robi się czerwony:
// powstaje właściwe zgłoszenie (pożar, wyciek), które eskaluje szybciej, dopóki gracz nie
// zareaguje w ciągu fastReactionSec. Ostrzeżenie obecnych ratuje część osób ze strefy.
// cfg: balance.sensors; zones: ZoneMap; events: [{ atSec, sensorId, level: 'yellow'|'red' }].
export const SENSOR_STATES = Object.freeze({ GREEN: 'green', YELLOW: 'yellow', RED: 'red' });
const S = SENSOR_STATES;

export class SensorSystem {
  constructor({ zones, incidents, bus, cfg, events = [] }) {
    Object.assign(this, { zones, incidents, bus, cfg });
    this.pending = [...events].sort((a, b) => a.atSec - b.atSec);
    this.sensors = new Map(
      zones.sensors.map((s) => [
        s.id,
        { ...s, state: S.GREEN, incidentId: null, redAtSec: null, warned: false, reacted: false },
      ]),
    );
    this.handlers = [
      ['incident:resolved', (e) => this.onResolved(e)],
      ['unit:dispatched', (e) => this.onDispatched(e)],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
  }

  get(id) {
    return this.sensors.get(id) ?? null;
  }

  // Czekają zaplanowane odczyty albo trwa okno reakcji na żółty alarm.
  get hasPending() {
    return this.pending.length > 0 || [...this.sensors.values()].some((s) => s.state === S.YELLOW);
  }

  byIncident(incidentId) {
    return [...this.sensors.values()].find((s) => s.incidentId === incidentId) ?? null;
  }

  update() {
    const t = this.incidents.timeSec;
    while (this.pending.length && this.pending[0].atSec <= t) {
      const e = this.pending.shift();
      if (e.level === S.RED) this.raiseRed(e.sensorId);
      else this.raiseYellow(e.sensorId);
    }
  }

  spawnAt(sensor, templateId, extra = {}) {
    const incident = this.incidents.spawn({ templateId, position: sensor.tile, ...extra });
    if (!incident) return null;
    incident.sensorId = sensor.id;
    // Czujnik zna dokładne miejsce zdarzenia.
    const previous = incident.state;
    if (incident.detect()) this.incidents.notifyChanged(incident, previous);
    return incident;
  }

  emitState(sensor, extra = {}) {
    this.bus.emit('sensor:state', {
      sensorId: sensor.id,
      sensorName: sensor.name,
      zoneId: sensor.zoneId,
      zoneName: sensor.zoneName,
      state: sensor.state,
      incidentId: sensor.incidentId,
      ...extra,
    });
  }

  raiseYellow(sensorId) {
    const s = this.get(sensorId);
    if (!s || s.state !== S.GREEN) return null;
    const incident = this.spawnAt(s, s.alertTemplateId);
    if (!incident) return null;
    incident.timeLimitSec = this.cfg.alertWarnWindowSec;
    s.state = S.YELLOW;
    s.incidentId = incident.id;
    this.emitState(s);
    return incident.id;
  }

  raiseRed(sensorId) {
    const s = this.get(sensorId);
    if (!s || s.state === S.RED) return null;
    const now = this.incidents.timeSec;
    const incident = this.spawnAt(s, s.redTemplateId);
    if (!incident) return null;
    incident.escalationScale = this.cfg.redEscalationScale;
    if (s.warned) incident.timeLimitSec *= this.cfg.warnedTimeLimitMultiplier;
    Object.assign(s, { state: S.RED, incidentId: incident.id, redAtSec: now, reacted: false });
    this.emitState(s);
    return incident.id;
  }

  onResolved({ id, outcome }) {
    const s = this.byIncident(id);
    if (!s) return;
    if (s.state === S.YELLOW) {
      if (outcome === 'success') {
        Object.assign(s, { state: S.GREEN, incidentId: null });
        this.bus.emit('sensor:prevented', {
          sensorId: s.id,
          sensorName: s.name,
          zoneName: s.zoneName,
          incidentId: id,
        });
        this.emitState(s);
      } else this.raiseRed(s.id);
    } else if (s.state === S.RED) {
      Object.assign(s, { state: S.GREEN, incidentId: null });
      this.emitState(s);
    }
  }

  // Pierwszy wóz wysłany do czerwonego czujnika w oknie reakcji: eskalacja wraca do normalnej.
  onDispatched({ incidentId }) {
    const s = incidentId ? this.byIncident(incidentId) : null;
    if (!s || s.state !== S.RED || s.reacted) return;
    s.reacted = true;
    const reactionSec = this.incidents.timeSec - s.redAtSec;
    if (reactionSec > this.cfg.fastReactionSec) return;
    const incident = this.incidents.get(incidentId);
    if (incident) incident.escalationScale = 1;
    this.bus.emit('sensor:fast-reaction', { sensorId: s.id, incidentId, reactionSec });
  }

  // Ostrzeżenie obecnych w strefie. -> { ok, saved } | { ok: false, reason }.
  warn(incidentId) {
    const s = this.byIncident(incidentId);
    if (!s) return { ok: false, reason: 'notSensor' };
    if (s.warned) return { ok: false, reason: 'alreadyWarned' };
    const incident = this.incidents.get(incidentId);
    if (!incident || incident.isClosed) return { ok: false, reason: 'closed' };
    s.warned = true;
    const saved = Math.round(this.zones.zone(s.zoneId).occupants * this.cfg.warnSavedFraction);
    incident.peopleSaved += saved;
    if (s.state === S.RED) incident.timeLimitSec *= this.cfg.warnedTimeLimitMultiplier;
    this.bus.emit('sensor:warned', {
      sensorId: s.id,
      zoneName: s.zoneName,
      incidentId,
      saved,
    });
    return { ok: true, saved };
  }

  // Dane do UI: czy zgłoszenie pochodzi z czujnika i czy można ostrzec obecnych.
  incidentInfo(incidentId) {
    const s = this.byIncident(incidentId);
    return s ? { sensorId: s.id, state: s.state, warned: s.warned } : null;
  }
}
