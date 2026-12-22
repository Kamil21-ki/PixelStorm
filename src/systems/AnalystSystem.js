// Analityk AI (symulacja): ranking ryzyka kwartałów miasta i patrole prewencyjne.
// Model liczy RiskModel; tu jest stan: patrole jednostek, ich skutki i statystyka trafności.
//
// Patrol: wolna jednostka (balance.riskModel.patrol.services) jedzie na środek kwartału i stoi
// tam stationSec. Dopóki stoi, ryzyko kwartału w rankingu spada, a zgłoszenie, które w tym czasie
// powstanie w kwartale, jest od razu wykryte (bez czekania na kamerę) i ma dłuższy limit czasu.
// Trafny patrol = w oknie stacjonowania wybuchło zgłoszenie; fałszywy = nic się nie stało,
// a jednostka straciła czas (liczymy go w stats.wastedUnitSec).
// Brak stanu losowego: szum modelu zależy tylko od ziarna, kwartału i czasu (zob. RiskModel).
import { VEHICLE_STATES } from '../entities/Vehicle.js';
import { areaOfTile, assessRisk, buildRiskAreas, rankRisk, riskLevel } from './RiskModel.js';

export const PATROL_ERRORS = Object.freeze({
  UNKNOWN_AREA: 'unknownArea',
  ALREADY_PATROLLED: 'alreadyPatrolled',
  TOO_MANY: 'tooMany',
  NO_UNIT: 'noUnit',
  NO_ROUTE: 'noRoute',
});

const EMPTY_STATS = Object.freeze({
  patrolsSent: 0,
  hits: 0,
  falses: 0,
  coveredIncidents: 0,
  unitSec: 0,
  wastedUnitSec: 0,
});

export function formatClock(hour) {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export class AnalystSystem {
  // upgradesPct: bonus dokładności z drzewka (effects.analystAccuracyPct).
  constructor({
    map,
    incidents,
    fleet,
    pathfinder,
    weather,
    sensors,
    telemetry,
    comms = null,
    bus,
    cfg,
    seed,
    startHour,
    accuracyPct = 0,
    districtIds = null,
  }) {
    Object.assign(this, { map, incidents, fleet, pathfinder, weather, sensors, telemetry, comms });
    Object.assign(this, { bus, cfg, seed, startHour, accuracyPct });
    this.areas = buildRiskAreas(map, cfg, districtIds);
    this.patrols = []; // { unitId, areaId, state, sentAtSec, arrivedAtSec, untilSec, hit, covered }
    this.stats = { ...EMPTY_STATS };
    this.pendingSend = new Set(); // obszary, do których właśnie wysyłamy patrol (async)
    this.handlers = [
      ['unit:arrived', (e) => this.onArrived(e)],
      ['unit:returned', (e) => this.onReturned(e)],
      ['incident:created', (e) => this.onCreated(e)],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
  }

  get timeSec() {
    return this.incidents.timeSec;
  }

  area(id) {
    return this.areas.find((a) => a.id === id) ?? null;
  }

  // Patrol aktualnie obniżający ryzyko w kwartale (jednostka na stanowisku).
  activePatrol(areaId) {
    const t = this.timeSec;
    return this.patrols.find(
      (p) => p.areaId === areaId && p.state === 'onStation' && t < p.untilSec,
    );
  }

  patrolledAreas() {
    return new Map(
      this.patrols.filter((p) => this.activePatrol(p.areaId)).map((p) => [p.areaId, true]),
    );
  }

  context() {
    return {
      timeSec: this.timeSec,
      startHour: this.startHour,
      weather: this.weather.state,
      history: this.telemetry
        .incidentRows()
        .filter((r) => r.x !== null && r.y !== null)
        .map((r) => ({ x: r.x, y: r.y, atSec: r.createdSec })),
      sensors: [...(this.sensors?.sensors.values() ?? [])],
      patrols: this.patrolledAreas(),
    };
  }

  // Wszystkie kwartały z oceną ryzyka (bez rankingu).
  assess() {
    return assessRisk(this.areas, this.context(), this.cfg, {
      seed: this.seed,
      accuracyPct: this.accuracyPct,
    });
  }

  // Ranking top N z uzasadnieniami: [{ areaId, name, score, level, reasons, patrol }].
  ranking() {
    return rankRisk(this.assess(), this.cfg.topCount).map((r) => {
      const patrol = this.patrols.find((p) => p.areaId === r.areaId && p.state !== 'leaving');
      return {
        areaId: r.areaId,
        name: r.name,
        score: r.score,
        level: riskLevel(r.score, this.cfg),
        reasons: r.reasons,
        patrolled: r.patrolled,
        patrol: patrol
          ? {
              unitId: patrol.unitId,
              unitName: this.unitName(patrol.unitId),
              state: patrol.state,
              remainingSec:
                patrol.state === 'onStation' ? Math.max(0, patrol.untilSec - this.timeSec) : null,
              etaSec:
                patrol.state === 'enRoute' ? (this.fleet.get(patrol.unitId)?.etaSec ?? null) : null,
            }
          : null,
      };
    });
  }

  unitName(unitId) {
    const v = this.fleet.get(unitId);
    return v ? `${v.spec.name} ${v.id.split('-').pop()}` : unitId;
  }

  // Dokładność modelu w % (szum zmniejsza ją od 100; ulepszenia zmniejszają szum).
  modelAccuracyPct() {
    const noise = this.cfg.noiseAmplitude * Math.max(0, 1 - this.accuracyPct / 100);
    return Math.round(100 * Math.max(0, 1 - noise));
  }

  // Stan do UI (ui:snapshot).
  status() {
    const s = this.stats;
    const done = s.hits + s.falses;
    return {
      clock: formatClock(
        (((this.startHour + this.timeSec / this.cfg.secondsPerGameHour) % 24) + 24) % 24,
      ),
      accuracyPct: this.modelAccuracyPct(),
      top: this.ranking(),
      freeUnits: this.patrolCandidates().length,
      activePatrols: this.patrols.length,
      maxPatrols: this.cfg.patrol.maxActive,
      stats: { ...s, hitRate: done > 0 ? s.hits / done : null },
    };
  }

  patrolCandidates() {
    return this.fleet.vehicles.filter(
      (v) =>
        v.state === VEHICLE_STATES.IDLE &&
        this.cfg.patrol.services.includes(v.service) &&
        !this.fleet.dispatchBlock(v) &&
        (!this.fleet.comms || this.fleet.comms.isUnitLinked(v)),
    );
  }

  // Wysyła najbliższą wolną jednostkę na patrol prewencyjny w kwartale.
  // -> Promise<{ ok: true, unitId, etaSec } | { ok: false, reason }>
  async sendPatrol(areaId) {
    const area = this.area(areaId);
    if (!area) return { ok: false, reason: PATROL_ERRORS.UNKNOWN_AREA };
    if (this.pendingSend.has(areaId) || this.patrols.some((p) => p.areaId === areaId)) {
      return { ok: false, reason: PATROL_ERRORS.ALREADY_PATROLLED };
    }
    if (this.patrols.length + this.pendingSend.size >= this.cfg.patrol.maxActive) {
      return { ok: false, reason: PATROL_ERRORS.TOO_MANY };
    }
    const candidates = this.patrolCandidates();
    if (candidates.length === 0) return { ok: false, reason: PATROL_ERRORS.NO_UNIT };
    const target = this.pathfinder.nearestRoadTile(area.center.x, area.center.y);
    if (!target) return { ok: false, reason: PATROL_ERRORS.NO_ROUTE };

    this.pendingSend.add(areaId);
    try {
      const routes = await Promise.all(
        candidates.map(async (v) => ({
          v,
          route: await this.pathfinder.findPath(v.routeOrigin(), target),
        })),
      );
      const best = routes
        .filter((r) => r.route && r.v.state === VEHICLE_STATES.IDLE)
        .sort((a, b) => a.route.cost - b.route.cost || a.v.id.localeCompare(b.v.id))[0];
      if (!best) return { ok: false, reason: PATROL_ERRORS.NO_ROUTE };
      const sent = await this.fleet.dispatch(best.v.id, target, null);
      if (!sent) return { ok: false, reason: PATROL_ERRORS.NO_ROUTE };
      this.patrols.push({
        unitId: best.v.id,
        areaId,
        state: 'enRoute',
        sentAtSec: this.timeSec,
        arrivedAtSec: null,
        untilSec: null,
        hit: false,
        covered: 0,
      });
      this.stats.patrolsSent++;
      this.bus.emit('analyst:patrol-sent', {
        unitId: best.v.id,
        areaId,
        areaName: area.name,
        etaSec: best.v.etaSec,
      });
      return { ok: true, unitId: best.v.id, etaSec: best.v.etaSec };
    } finally {
      this.pendingSend.delete(areaId);
    }
  }

  patrolOf(unitId) {
    return this.patrols.find((p) => p.unitId === unitId) ?? null;
  }

  onArrived({ unitId, incidentId }) {
    const p = this.patrolOf(unitId);
    if (!p || incidentId || p.state !== 'enRoute') return;
    const v = this.fleet.get(unitId);
    p.state = 'onStation';
    p.arrivedAtSec = this.timeSec;
    p.untilSec = this.timeSec + this.cfg.patrol.stationSec;
    if (v) v.sceneTimerSec = this.cfg.patrol.stationSec;
    this.bus.emit('analyst:patrol-on-station', {
      unitId,
      areaId: p.areaId,
      areaName: this.area(p.areaId)?.name ?? p.areaId,
      untilSec: p.untilSec,
    });
  }

  // Zgłoszenie w kwartale z patrolem na stanowisku: natychmiast wykryte, dłuższy limit czasu.
  onCreated({ id, position }) {
    if (!position) return;
    const area = areaOfTile(
      this.areas,
      this.cfg.blockTiles,
      Math.round(position.x),
      Math.round(position.y),
    );
    const patrol = area ? this.activePatrol(area.id) : null;
    const incident = patrol ? this.incidents.get(id) : null;
    if (!incident) return;
    incident.timeLimitSec *= this.cfg.patrol.timeLimitMultiplier;
    const previous = incident.state;
    if (incident.detect()) {
      this.incidents.notifyChanged(incident, previous);
      this.bus.emit('incident:detected', { id, source: 'patrol' });
    } else if (incident.pinpoint) incident.pinpoint();
    patrol.covered++;
    patrol.hit = true;
    this.stats.coveredIncidents++;
    this.bus.emit('analyst:hit', {
      unitId: patrol.unitId,
      areaId: area.id,
      areaName: area.name,
      incidentId: id,
    });
  }

  // Koniec okna stacjonowania rozstrzyga, czy ostrzeżenie było trafne.
  update() {
    const t = this.timeSec;
    for (const p of this.patrols) {
      if (p.state === 'onStation' && t >= p.untilSec) this.finishStation(p);
      const v = this.fleet.get(p.unitId);
      if (!v || (v.state === VEHICLE_STATES.IDLE && p.state !== 'enRoute')) this.drop(p);
    }
  }

  finishStation(p) {
    p.state = 'leaving';
    const areaName = this.area(p.areaId)?.name ?? p.areaId;
    if (p.hit) this.stats.hits++;
    else {
      this.stats.falses++;
      this.bus.emit('analyst:false-alarm', { unitId: p.unitId, areaId: p.areaId, areaName });
    }
  }

  onReturned({ unitId }) {
    const p = this.patrolOf(unitId);
    if (p) this.drop(p);
  }

  // Patrol zakończony: czas jednostki od wysłania do powrotu trafia do statystyki.
  drop(p) {
    this.patrols = this.patrols.filter((x) => x !== p);
    if (p.state === 'onStation') this.finishStation(p);
    const spent = Math.max(0, this.timeSec - p.sentAtSec);
    this.stats.unitSec += spent;
    if (!p.hit) this.stats.wastedUnitSec += spent;
    this.bus.emit('analyst:patrol-done', {
      unitId: p.unitId,
      areaId: p.areaId,
      hit: p.hit,
      unitSec: spent,
    });
  }

  captureState() {
    return {
      patrols: this.patrols.map((p) => ({ ...p })),
      stats: { ...this.stats },
    };
  }

  restoreState(state) {
    this.patrols = (state?.patrols ?? []).filter(
      (p) => this.area(p.areaId) && this.fleet.get(p.unitId),
    );
    this.stats = { ...EMPTY_STATS, ...(state?.stats ?? {}) };
  }
}
