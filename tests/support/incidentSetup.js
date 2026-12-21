import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { GameClock } from '../../src/core/GameClock.js';
import { DispatchSystem } from '../../src/systems/DispatchSystem.js';
import { FleetSystem } from '../../src/systems/FleetSystem.js';
import { IncidentSystem } from '../../src/systems/IncidentSystem.js';
import { Pathfinder } from '../../src/world/Pathfinder.js';

export const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
export const incidentData = read('../../data/incidents.json');
export const balance = read('../../data/balance.json');
export const vehicleSpecs = read('../../data/vehicles.json');
export const FRAME_MS = 1000 / 60;
export const flush = () => new Promise((r) => setTimeout(r, 0));

// Szyna + zegar + systemy na podanej mapie; events: [nazwa, payload].
export function setupSystems(
  map,
  { incidentBalance = {}, rng = () => 0.5, schedule, data = incidentData } = {},
) {
  const bus = new EventEmitter();
  const events = [];
  const emit = bus.emit.bind(bus);
  bus.emit = (name, payload) => {
    events.push([name, payload]);
    return emit(name, payload);
  };
  const clock = new GameClock();
  const pathfinder = new Pathfinder(map, bus);
  const fleet = new FleetSystem({
    map,
    pathfinder,
    vehicleSpecs,
    dispatchBalance: balance.dispatch,
    bus,
    clock,
  });
  fleet.spawnFromDepots();
  const incidents = new IncidentSystem({
    incidentData: data,
    balance: { ...balance.incidents, randomSpawn: false, ...incidentBalance },
    map,
    bus,
    clock,
    rng,
    schedule,
  });
  const dispatch = new DispatchSystem({
    fleet,
    incidents,
    pathfinder,
    bus,
    targetCandidates: balance.dispatch.targetCandidates,
  });
  return { bus, events, clock, pathfinder, fleet, incidents, dispatch };
}

export const depot = (service, x, y, id = 1) => ({
  id,
  name: 'Baza',
  service,
  tile: { x, y },
  accessTile: { x, y },
});
