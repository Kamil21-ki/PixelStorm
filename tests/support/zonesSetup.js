import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createSeededRng } from '../../src/core/seededRng.js';
import { GameClock } from '../../src/core/GameClock.js';
import { IncidentSystem } from '../../src/systems/IncidentSystem.js';
import { CityMap } from '../../src/world/CityMap.js';
import { ZoneMap } from '../../src/world/zones.js';
import { balance, incidentData, read } from './incidentSetup.js';

export const zonesData = read('../../data/zones.json');
export const map = CityMap.fromTiled(
  JSON.parse(readFileSync(new URL('../../assets/maps/test-city.tmj', import.meta.url), 'utf8')),
  'test-city.tmj',
);
export { balance, incidentData };

// Szyna z dziennikiem zdarzeń + IncidentSystem + ZoneMap; tick(n) = n sekund czasu gry.
export function setupZones({ onTick = () => {} } = {}) {
  const bus = new EventEmitter();
  const events = [];
  const emit = bus.emit.bind(bus);
  bus.emit = (name, payload) => (events.push([name, payload]), emit(name, payload));
  const incidents = new IncidentSystem({
    incidentData,
    balance: { ...balance.incidents, randomSpawn: false },
    map,
    bus,
    clock: new GameClock(),
    rng: createSeededRng(11),
  });
  const zones = new ZoneMap(zonesData);
  const tick = (sec = 1) => {
    for (let i = 0; i < sec; i++) {
      incidents.update(1000);
      onTick();
    }
  };
  const named = (name) => events.filter(([n]) => n === name).map(([, p]) => p);
  return { bus, events, incidents, zones, tick, named };
}
