import { VEHICLE_STATES } from '../../entities/Vehicle.js';

// Most między interfejsem HTML a systemami gry. UI nie importuje systemów:
// wysyła żądania zdarzeniami (ui:*, clock:request), a tu są wykonywane.
// Stan do wyświetlenia wraca jako ui:snapshot (okresowo i po zmianach).
// Żadnej logiki gry - tylko tłumaczenie żądań i odczyt stanu.
const REPUBLISH_EVENTS = [
  'incident:created',
  'incident:updated',
  'incident:resolved',
  'unit:dispatched',
  'unit:arrived',
  'unit:returned',
  'incident:attribute-revealed',
  'sensor:state',
  'sensor:warned',
  'comms:lost',
  'comms:restored',
];

export class UiBridge {
  constructor({ bus, clock, incidents, fleet, dispatch, greenWave, map, minigames, onMenu }) {
    Object.assign(this, { bus, clock, incidents, fleet, dispatch, greenWave, map, minigames });
    this.onMenu = onMenu;
    this.handlers = [
      ['clock:request', ({ scale }) => this.setScale(scale)],
      ['ui:options-request', ({ incidentId }) => this.sendOptions(incidentId)],
      ['ui:dispatch-request', (req) => this.sendDispatch(req)],
      ['ui:greenwave-request', ({ unitId }) => this.greenWaveFor(unitId)],
      ['ui:menu-request', () => this.onMenu?.()],
      ['ui:warn-request', ({ incidentId }) => this.warn(incidentId)],
      ...REPUBLISH_EVENTS.map((e) => [e, () => this.publish()]),
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
  }

  // Czujniki IoT podpinane po utworzeniu (powstają razem z dyżurem).
  attachSensors(sensors) {
    this.sensors = sensors;
  }

  warn(incidentId) {
    const result = this.sensors?.warn(incidentId) ?? { ok: false, reason: 'notSensor' };
    this.bus.emit('ui:warn-result', { incidentId, ...result });
    this.publish();
  }

  // Skala czasu zmienia się tylko poza minigrą (ta ma własne slow-motion).
  setScale(scale) {
    if (this.minigames.isActive || !Number.isFinite(scale) || scale < 0) return;
    this.clock.setTimeScale(scale);
  }

  async sendOptions(incidentId) {
    const options = await this.dispatch.getOptions(incidentId);
    this.bus.emit('ui:options', { incidentId, options });
  }

  async sendDispatch({ unitId, incidentId }) {
    const result = await this.dispatch.dispatch(unitId, incidentId);
    this.bus.emit('ui:dispatch-result', { unitId, incidentId, ...result });
  }

  // Pierwsze wolne skrzyżowanie na trasie wozu; odmowy zgłasza sam system (greenwave:rejected).
  greenWaveFor(unitId) {
    const v = this.fleet.get(unitId);
    if (!v) return;
    const free = this.greenWave
      .routeIntersections(v)
      .find((c) => !this.greenWave.isActive(c.intersectionId));
    const target = free ?? this.greenWave.routeIntersections(v)[0];
    if (!target) {
      this.bus.emit('greenwave:rejected', { intersectionId: null, reason: 'notOnRoute' });
      return;
    }
    this.greenWave.activate(target.intersectionId);
    this.publish();
  }

  districtName(id) {
    return this.map.districts.find((d) => d.id === id)?.name ?? 'Poza dzielnicą';
  }

  incidentSnapshot(inc) {
    return {
      id: inc.id,
      name: inc.name,
      type: inc.type,
      typeName: this.incidents.typeName(inc.type),
      severity: inc.severity,
      state: inc.state,
      districtName: this.districtName(inc.districtId),
      createdAtSec: inc.createdAtSec,
      closedAtSec: inc.closedAtSec,
      timeLimitSec: inc.timeLimitSec,
      isClosed: inc.isClosed,
      canDispatch: inc.canDispatch,
      accuracy: inc.accuracy,
      radiusTiles: inc.radiusTiles,
      servicesAreEstimate: inc.servicesAreEstimate,
      knownServices: [...inc.knownServices],
      revealed: inc.hiddenAttributes.filter((a) => a.revealed).map((a) => a.name),
      recommendedUnits: inc.recommendedUnits ? [...inc.recommendedUnits] : null,
      scanned: inc.scanned,
      sensor: this.sensors?.incidentInfo(inc.id) ?? null,
      assigned: inc.assignedUnits.map(({ unitId }) => ({
        unitId,
        name: this.fleet.get(unitId)?.spec.name ?? unitId,
        onScene: inc.unitsOnScene.includes(unitId),
      })),
    };
  }

  unitSnapshot(v) {
    return {
      id: v.id,
      name: `${v.spec.name} ${v.id.split('-').pop()}`,
      service: v.service,
      state: v.waitingForRoute ? 'waiting' : v.state,
      etaSec: v.isMoving ? v.etaSec : null,
      incidentId: v.incidentId,
      linked: this.fleet.comms ? this.fleet.comms.isUnitLinked(v) : true,
      canGreenWave:
        v.state === VEHICLE_STATES.EN_ROUTE && this.greenWave.routeIntersections(v).length > 0,
    };
  }

  snapshot() {
    return {
      timeSec: this.incidents.timeSec,
      timeScale: this.clock.timeScale,
      incidents: this.incidents.incidents.map((i) => this.incidentSnapshot(i)),
      units: this.fleet.vehicles.map((v) => this.unitSnapshot(v)),
    };
  }

  publish() {
    this.bus.emit('ui:snapshot', this.snapshot());
  }
}
