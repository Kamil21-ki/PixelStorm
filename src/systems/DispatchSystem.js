import { VEHICLE_STATES, estimateTravelSec } from '../entities/Vehicle.js';

// Powody odrzucenia wysłania (UI tłumaczy je na komunikaty).
export const DISPATCH_ERRORS = Object.freeze({
  UNKNOWN_UNIT: 'unknownUnit',
  UNKNOWN_INCIDENT: 'unknownIncident',
  UNIT_BUSY: 'unitBusy',
  INCIDENT_CLOSED: 'incidentClosed',
  NO_ROUTE: 'noRoute',
  NO_COMMS: 'noComms',
});

// Dysponowanie: dobór wolnych jednostek z ETA i wysyłanie ich do zgłoszeń.
// Wiąże stany zgłoszenia (IncidentSystem) i pojazdu (FleetSystem).
export class DispatchSystem {
  constructor({ fleet, incidents, pathfinder, bus }) {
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

  // -> Promise<[{ unitId, typeId, name, service, etaSec, matches }]>
  // Tylko wolne jednostki; etaSec null = brak trasy. Kolejność: pasujące
  // do zgłoszenia, potem osiągalne, potem rosnąco po ETA.
  async getOptions(incidentId) {
    const incident = this.incidents.get(incidentId);
    if (!incident || !incident.canDispatch) return [];
    const target = this.targetFor(incident);
    const idle = this.fleet.vehicles.filter((v) => v.state === VEHICLE_STATES.IDLE);
    const options = await Promise.all(
      idle.map(async (v) => {
        const route = target ? await this.pathfinder.findPath(v.routeOrigin(), target) : null;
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
        };
      }),
    );
    const rank = (o) => [o.matches ? 0 : 1, o.etaSec === null ? 1 : 0, o.etaSec ?? 0];
    return options.sort((a, b) => {
      const [ra, rb] = [rank(a), rank(b)];
      return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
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
    if (this.fleet.comms && !this.fleet.comms.isUnitLinked(v))
      return { ok: false, reason: DISPATCH_ERRORS.NO_COMMS };
    const target = this.targetFor(incident);
    if (!target || !(await this.fleet.dispatch(unitId, target, incidentId))) {
      return { ok: false, reason: DISPATCH_ERRORS.NO_ROUTE };
    }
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
