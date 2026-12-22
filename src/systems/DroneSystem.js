// Drony zwiadowcze (ulepszenie "ext-drone"): wysyłanie nad zgłoszenie, lot, rozpoznanie.
// Dron w polu widzenia: lokalizacja dokładna i ujawnienie ogólnych ukrytych atrybutów.
import { Drone, DRONE_STATES } from '../entities/Drone.js';
import { INCIDENT_STATES, LOCATION_ACCURACY } from '../entities/Incident.js';

const MS_PER_SEC = 1000;

export function validateDrones(data, attributeIds, depotServices) {
  const problems = [];
  const add = (field, detail) => problems.push(`data/drones.json: ${field}: ${detail}`);
  for (const f of [
    'speedTilesPerSec',
    'visionRangeTiles',
    'fovDeg',
    'scanDegPerSec',
    'batterySec',
    'rechargeSec',
  ]) {
    if (!(data[f] > 0)) add(f, 'oczekiwano liczby > 0');
  }
  if (!Number.isInteger(data.count) || data.count < 1) add('count', 'liczba całkowita >= 1');
  if (!depotServices.includes(data.base)) add('base', `dozwolone: ${depotServices.join(', ')}`);
  for (const id of data.generalAttributes ?? []) {
    if (!attributeIds.includes(id)) add('generalAttributes', `nieznany atrybut "${id}"`);
  }
  return problems;
}

export class DroneSystem {
  // cfg: data/drones.json; map: CityMap (depots); enabled: kupione ulepszenie.
  constructor({ cfg, map, incidents, bus, clock, enabled = false }) {
    Object.assign(this, { cfg, incidents, bus, clock });
    const depot = map.depots?.find((d) => d.service === cfg.base) ?? map.depots?.[0];
    this.drones =
      enabled && depot
        ? Array.from(
            { length: cfg.count },
            (_, i) =>
              new Drone({
                id: `drone-${i + 1}`,
                label: `Dron ${i + 1}`,
                baseTile: depot.tile,
                spec: cfg,
              }),
          )
        : [];
  }

  get enabled() {
    return this.drones.length > 0;
  }

  get(id) {
    return this.drones.find((d) => d.id === id) ?? null;
  }

  // Wysyła wolnego drona (w bazie, potem w powietrzu) nad znaną pozycję zgłoszenia.
  // -> { ok, droneId?, etaSec?, reason? } (noDrone | incidentClosed | charging | outOfRange)
  send(incidentId) {
    const incident = this.incidents.get(incidentId);
    if (!incident || incident.isClosed) return { ok: false, reason: 'incidentClosed' };
    const target = incident.knownPosition;
    const order = [...this.drones].sort((a, b) => a.airborne - b.airborne);
    const drone = order.find((d) => !d.refusal(target));
    if (!drone) {
      const reason = order.map((d) => d.refusal(target)).find((r) => r === 'outOfRange');
      return { ok: false, reason: reason ?? (order.length ? 'charging' : 'noDrone') };
    }
    drone.sendTo(target, incidentId);
    this.bus.emit('drone:launched', { id: drone.id, incidentId });
    return { ok: true, droneId: drone.id, etaSec: drone.etaSec };
  }

  update(rawDeltaMs) {
    const dt = this.clock.delta(rawDeltaMs) / MS_PER_SEC;
    for (const drone of this.drones) {
      const change = drone.update(dt);
      if (change) this.bus.emit(`drone:${change}`, { id: drone.id });
      if (drone.airborne) this.observe(drone);
    }
  }

  observe(drone) {
    for (const incident of this.incidents.active()) {
      if (!drone.sees(incident.position)) continue;
      this.locate(incident, drone.id);
      for (const attr of incident.hiddenAttributes) {
        if (!attr.revealed && this.cfg.generalAttributes.includes(attr.id)) {
          this.incidents.revealAttribute(incident.id, attr.id, drone.id);
        }
      }
    }
  }

  locate(incident, source) {
    const previous = incident.state;
    if (previous === INCIDENT_STATES.REPORTED) {
      incident.detect();
      this.incidents.notifyChanged(incident, previous);
    } else if (incident.accuracy === LOCATION_ACCURACY.APPROXIMATE) {
      incident.pinpoint();
    } else return;
    this.bus.emit('incident:detected', { id: incident.id, source });
  }

  // Zasięg widzenia w deszczu i mgle (ten sam mnożnik co kamery).
  setRangeMultiplier(multiplier) {
    for (const d of this.drones) d.eye.setRangeMultiplier(multiplier);
  }

  status() {
    return this.drones.map((d) => ({
      id: d.id,
      name: d.label,
      state: d.state,
      batteryPct: d.batteryPct,
      etaSec: d.etaSec,
      incidentId: d.incidentId,
    }));
  }

  captureState() {
    return this.drones.map((d) => ({
      id: d.id,
      state: d.state,
      battery: d.battery,
      position: { ...d.position },
      directionDeg: d.eye.directionDeg,
      target: d.target && { ...d.target },
      incidentId: d.incidentId,
    }));
  }

  restoreState(saved = []) {
    for (const s of saved) {
      const d = this.get(s.id);
      if (!d || !Object.values(DRONE_STATES).includes(s.state)) continue;
      d.state = s.state;
      d.battery = Math.min(s.battery, d.spec.batterySec);
      Object.assign(d.position, s.position);
      d.turn(s.directionDeg);
      d.target = s.target;
      d.incidentId = s.incidentId;
    }
  }
}
