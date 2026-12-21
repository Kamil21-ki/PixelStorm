import { VEHICLE_STATES, estimateTravelSec } from '../entities/Vehicle.js';

// Powody odrzucenia wysłania (UI tłumaczy je na komunikaty).
export const DISPATCH_ERRORS = Object.freeze({
  UNKNOWN_UNIT: 'unknownUnit',
  UNKNOWN_INCIDENT: 'unknownIncident',
  UNIT_BUSY: 'unitBusy',
  INCIDENT_CLOSED: 'incidentClosed',
  NO_ROUTE: 'noRoute',
  NO_COMMS: 'noComms',
  LOW_RESOURCES: 'lowResources',
});

// Dysponowanie: dobór wolnych jednostek z ETA i wysyłanie ich do zgłoszeń.
// Wiąże stany zgłoszenia (IncidentSystem) i pojazdu (FleetSystem).
export class DispatchSystem {
  constructor({
    fleet,
    incidents,
    pathfinder,
    bus,
    targetCandidates = { count: 1, radiusTiles: 0 },
  }) {
    this.targetCandidatesCfg = targetCandidates;
    this.fleet = fleet;
    this.incidents = incidents;
    this.pathfinder = pathfinder;
    this.bus = bus;
    this.onArrived = ({ unitId, incidentId }) => this.handleArrival(unitId, incidentId);
    bus.on('unit:arrived', this.onArrived);
  }

  destroy() {
    this.bus.off('unit:arrived', this.onArrived);
  }

  // Kafel drogi, do którego jadą wozy (najbliższy znanej pozycji zdarzenia).
  targetFor(incident) {
    const p = incident.knownPosition;
    return this.pathfinder.nearestRoadTile(p.x, p.y);
  }

  // Kafle drogi przy zgłoszeniu od najbliższego. Blokada po kolizji potrafi odciąć
  // najbliższy kafel (ślepa uliczka), więc dalsze kafle służą za zapasowy cel.
  targetCandidates(incident) {
    const p = incident.knownPosition;
    const { count, radiusTiles } = this.targetCandidatesCfg;
    return this.pathfinder.nearbyRoadTiles(p.x, p.y, count, radiusTiles);
  }

  // -> Promise<[{ unitId, typeId, name, service, etaSec, matches }]>
  // Tylko wolne jednostki; etaSec null = brak trasy. Kolejność: pasujące
  // do zgłoszenia, potem osiągalne, potem rosnąco po ETA.
  async getOptions(incidentId) {
    const incident = this.incidents.get(incidentId);
    if (!incident || !incident.canDispatch) return [];
    const targets = this.targetCandidates(incident);
    const idle = this.fleet.vehicles.filter((v) => v.state === VEHICLE_STATES.IDLE);
    const options = await Promise.all(
      idle.map(async (v) => {
        let route = null;
        for (const target of targets) {
          route = await this.pathfinder.findPath(v.routeOrigin(), target);
          if (route) break;
        }
        return {
          unitId: v.id,
          typeId: v.typeId,
          name: v.spec.name,
          service: v.service,
          etaSec: route
            ? (this.fleet.estimateEta(v, route.path) ??
              estimateTravelSec(route.cost, v.topSpeed, v.acceleration))
            : null,
          matches: incident.knownServices.includes(v.service),
          // Za mało zasobów: jednostka musi wrócić do uzupełnienia, nie wolno jej wysłać.
          blocked: this.fleet.dispatchBlock(v)?.name ?? null,
          fatigue: Math.round(v.fatigue),
          tired: this.fleet.resourcesCfg
            ? v.fatigue >= this.fleet.resourcesCfg.fatigue.warnAt
            : false,
        };
      }),
    );
    const rank = (o) => [
      o.blocked ? 1 : 0,
      o.matches ? 0 : 1,
      o.etaSec === null ? 1 : 0,
      o.etaSec ?? 0,
    ];
    return options.sort((a, b) => {
      const [ra, rb] = [rank(a), rank(b)];
      return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2] || ra[3] - rb[3];
    });
  }

  // -> Promise<{ ok: true, etaSec } | { ok: false, reason }>
  async dispatch(unitId, incidentId) {
    const v = this.fleet.get(unitId);
    if (!v) return { ok: false, reason: DISPATCH_ERRORS.UNKNOWN_UNIT };
    const incident = this.incidents.get(incidentId);
    if (!incident) return { ok: false, reason: DISPATCH_ERRORS.UNKNOWN_INCIDENT };
    if (!incident.canDispatch) return { ok: false, reason: DISPATCH_ERRORS.INCIDENT_CLOSED };
    if (v.state !== VEHICLE_STATES.IDLE) return { ok: false, reason: DISPATCH_ERRORS.UNIT_BUSY };
    if (this.fleet.dispatchBlock(v)) return { ok: false, reason: DISPATCH_ERRORS.LOW_RESOURCES };
    if (this.fleet.comms && !this.fleet.comms.isUnitLinked(v))
      return { ok: false, reason: DISPATCH_ERRORS.NO_COMMS };
    let sent = false;
    for (const target of this.targetCandidates(incident)) {
      sent = await this.fleet.dispatch(unitId, target, incidentId);
      if (sent) break;
    }
    if (!sent) return { ok: false, reason: DISPATCH_ERRORS.NO_ROUTE };
    const previous = incident.state;
    incident.assignUnit(unitId, v.service);
    this.incidents.notifyChanged(incident, previous);
    return { ok: true, etaSec: v.etaSec };
  }

  handleArrival(unitId, incidentId) {
    const incident = incidentId ? this.incidents.get(incidentId) : null;
    if (!incident) return;
    const previous = incident.state;
    if (incident.unitArrived(unitId)) this.incidents.notifyChanged(incident, previous);
  }
}
