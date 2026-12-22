import { VEHICLE_STATES } from '../../entities/Vehicle.js';
import { resourceStatus } from '../../systems/ResourceLogic.js';

// Most między interfejsem HTML a systemami gry. UI nie importuje systemów:
// wysyła żądania zdarzeniami (ui:*, clock:request), a tu są wykonywane.
// Stan do wyświetlenia wraca jako ui:snapshot (okresowo i po zmianach).
// Żadnej logiki gry - tylko tłumaczenie żądań i odczyt stanu.
const REPUBLISH_EVENTS = [
  'incident:created',
  'incident:updated',
  'incident:resolved',
  'mass:start',
  'mass:wave',
  'mass:end',
  'unit:dispatched',
  'unit:arrived',
  'unit:returned',
  'incident:attribute-revealed',
  'sensor:state',
  'sensor:warned',
  'comms:lost',
  'comms:restored',
  'unit:loaded',
  'transport:started',
  'hospital:admitted',
  'hospital:rejected',
  'hospital:discharged',
  'analyst:patrol-sent',
  'analyst:patrol-on-station',
  'analyst:patrol-done',
  'drone:launched',
  'drone:arrived',
  'drone:returning',
  'drone:landed',
  'drone:ready',
];

export class UiBridge {
  constructor({
    bus,
    clock,
    incidents,
    fleet,
    dispatch,
    greenWave,
    map,
    minigames,
    hospitals = null,
    massEvents = null,
    analyst = null,
    drones = null,
    onMenu,
    driver,
  }) {
    Object.assign(this, { bus, clock, incidents, fleet, dispatch, greenWave, map, minigames });
    this.hospitals = hospitals;
    this.massEvents = massEvents;
    this.analyst = analyst;
    this.drones = drones;
    this.onMenu = onMenu;
    this.driver = driver;
    // Powtórka: interfejs tylko pokazuje stan, żadne żądanie nie jest wykonywane.
    const requests = [
      ['clock:request', ({ scale }) => this.setScale(scale)],
      ['ui:options-request', ({ incidentId }) => this.sendOptions(incidentId)],
      ['ui:dispatch-request', (req) => this.sendDispatch(req)],
      ['ui:transport-options-request', ({ unitId }) => this.sendTransportOptions(unitId)],
      ['ui:transport-request', (req) => this.sendTransport(req)],
      ['ui:greenwave-request', ({ unitId }) => this.greenWaveFor(unitId)],
      ['ui:patrol-request', ({ areaId }) => this.sendPatrol(areaId)],
      ['ui:drone-request', ({ incidentId }) => this.sendDrone(incidentId)],
      ['ui:menu-request', () => this.onMenu?.()],
      ['ui:warn-request', ({ incidentId }) => this.warn(incidentId)],
    ];
    this.handlers = [
      ...(driver.isPlayback ? [] : requests),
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

  async warn(incidentId) {
    const result = await this.driver.submit({ type: 'warn', incidentId });
    this.bus.emit('ui:warn-result', { incidentId, ...result });
    this.publish();
  }

  // Skala czasu zmienia się tylko poza minigrą (ta ma własne slow-motion).
  // Zmianę zapisuje w powtórce ReplayDriver (porównuje skalę między krokami).
  setScale(scale) {
    if (this.minigames.isActive || !Number.isFinite(scale) || scale < 0) return;
    this.clock.setTimeScale(scale);
  }

  async sendOptions(incidentId) {
    const options = await this.dispatch.getOptions(incidentId);
    this.bus.emit('ui:options', { incidentId, options });
  }

  async sendDispatch({ unitId, incidentId }) {
    const result = await this.driver.submit({ type: 'dispatch', unitId, incidentId });
    this.bus.emit('ui:dispatch-result', { unitId, incidentId, ...result });
  }

  async sendTransportOptions(unitId) {
    const options = (await this.hospitals?.getOptions(unitId)) ?? [];
    this.bus.emit('ui:transport-options', { unitId, options });
  }

  async sendTransport({ unitId, hospitalId }) {
    const result = await this.driver.submit({ type: 'transport', unitId, hospitalId });
    this.bus.emit('ui:transport-result', { unitId, hospitalId, ...result });
    this.publish();
  }

  async sendPatrol(areaId) {
    const result = await this.driver.submit({ type: 'patrol', areaId });
    this.bus.emit('ui:patrol-result', { areaId, ...result });
    this.publish();
  }

  async greenWaveFor(unitId) {
    await this.driver.submit({ type: 'greenWave', unitId });
    this.publish();
  }

  async sendDrone(incidentId) {
    const result = await this.driver.submit({ type: 'drone', incidentId });
    this.bus.emit('ui:drone-result', { incidentId, ...result });
    this.publish();
  }

  districtName(id) {
    return this.map.districts.find((d) => d.id === id)?.name ?? 'Poza dzielnicą';
  }

  incidentSnapshot(inc) {
    return {
      id: inc.id,
      name: inc.name,
      massEventId: inc.massEventId ?? null,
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
      patients: v.patients ? { count: v.patients.count, need: v.patients.need } : null,
      linked: this.fleet.comms ? this.fleet.comms.isUnitLinked(v) : true,
      ...(this.fleet.resourcesCfg ? resourceStatus(v, this.fleet.resourcesCfg) : {}),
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
      hospitals: this.hospitals?.status() ?? [],
      massEvents: this.massEvents?.status() ?? [],
      analyst: this.analyst?.status() ?? null,
      drones: this.drones?.status() ?? [],
    };
  }

  publish() {
    this.bus.emit('ui:snapshot', this.snapshot());
  }
}
