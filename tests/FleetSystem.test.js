import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { GameClock } from '../src/core/GameClock.js';
import { estimateTravelSec } from '../src/entities/Vehicle.js';
import { FleetSystem } from '../src/systems/FleetSystem.js';
import { CityMap } from '../src/world/CityMap.js';
import { Pathfinder } from '../src/world/Pathfinder.js';
import { asciiMap } from './support/asciiMap.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const specs = read('../data/vehicles.json');
const balance = read('../data/balance.json');
const FRAME_MS = 1000 / 60;
const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(map, { timeScale = 1 } = {}) {
  const bus = new EventEmitter();
  const events = [];
  for (const name of ['unit:dispatched', 'unit:arrived', 'unit:returned', 'unit:rerouted']) {
    bus.on(name, (payload) => events.push([name, payload]));
  }
  const clock = new GameClock({ timeScale });
  const pathfinder = new Pathfinder(map, bus);
  const fleet = new FleetSystem({
    map,
    pathfinder,
    vehicleSpecs: specs,
    dispatchBalance: balance.dispatch,
    bus,
    clock,
  });
  fleet.spawnFromDepots();
  return { bus, events, clock, pathfinder, fleet };
}

// Klatki aż do warunku; zwraca czas gry (s). onFrame dostaje pojazd po klatce.
function runUntil(fleet, done, { frameMs = FRAME_MS, maxFrames = 100000, onFrame } = {}) {
  for (let i = 1; i <= maxFrames; i++) {
    fleet.update(frameMs);
    onFrame?.();
    if (done()) return (i * fleet.clock.delta(frameMs)) / 1000;
  }
  throw new Error('warunek niespełniony');
}

const depot = (service, x, y) => ({
  id: 1,
  name: 'Baza',
  service,
  tile: { x, y },
  accessTile: { x, y },
});

describe('FleetSystem', () => {
  it('tworzy po pojeździe z każdej bazy mapy testowej', () => {
    const map = CityMap.fromTiled(read('../assets/maps/test-city.tmj'), 'test-city.tmj');
    const { fleet } = setup(map);
    expect(fleet.vehicles.map((v) => v.typeId).sort()).toEqual([
      'ambulance',
      'fireTruck',
      'policeCar',
    ]);
    for (const v of fleet.vehicles) {
      const d = map.depots.find((x) => x.id === v.depotId);
      expect(v.position).toEqual(d.accessTile);
    }
  });

  it('czas dojazdu zgodny z prędkością i przyspieszeniem', async () => {
    const map = asciiMap(['s'.repeat(21)], { depots: [depot('fire', 0, 0)] });
    const { fleet, events } = setup(map);
    const v = fleet.vehicles[0];
    expect(await fleet.dispatch(v.id, { x: 20, y: 0 })).toBe(true);
    const spec = specs.fireTruck;
    const expected = 20 / spec.speed + spec.speed / (2 * spec.acceleration);
    expect(v.etaSec).toBeCloseTo(estimateTravelSec(20, spec.speed, spec.acceleration));
    expect(v.etaSec).toBeCloseTo(expected);
    const t = runUntil(fleet, () => v.state === 'onScene');
    expect(t).toBeGreaterThan(expected - 0.05);
    expect(t).toBeLessThan(expected + 0.05);
    expect(events.map((e) => e[0])).toEqual(['unit:dispatched', 'unit:arrived']);
    expect(events[0][1]).toMatchObject({ unitId: v.id, incidentId: null, target: { x: 20, y: 0 } });
  });

  it('cykl: dispatched -> enRoute -> onScene -> returning -> idle', async () => {
    const map = asciiMap(['sssss'], { depots: [depot('police', 0, 0)] });
    const { fleet, events } = setup(map);
    const v = fleet.vehicles[0];
    const pending = fleet.dispatch(v.id, { x: 4, y: 0 }, 'inc-1');
    expect(v.state).toBe('dispatched');
    await pending;
    expect(v.state).toBe('enRoute');
    runUntil(fleet, () => v.state === 'onScene');
    runUntil(fleet, () => v.state === 'returning');
    await flush();
    runUntil(fleet, () => v.state === 'idle');
    expect(v.position).toEqual({ x: 0, y: 0 });
    expect(events).toEqual([
      ['unit:dispatched', expect.objectContaining({ unitId: v.id, incidentId: 'inc-1' })],
      ['unit:arrived', { unitId: v.id, incidentId: 'inc-1' }],
      ['unit:returned', { unitId: v.id }],
    ]);
  });

  it('obraca się zgodnie z kierunkiem jazdy', async () => {
    const map = asciiMap(['s.', 's.', 's.'], { depots: [depot('fire', 0, 0)] });
    const { fleet } = setup(map);
    const v = fleet.vehicles[0];
    await fleet.dispatch(v.id, { x: 0, y: 2 });
    fleet.update(FRAME_MS * 30);
    expect(v.heading).toBeCloseTo(Math.PI / 2); // na południe
  });

  it('przelicza trasę po nagłej blokadzie i jej nie przejeżdża', async () => {
    const map = asciiMap(['sssssssss', 's.......s', 'sssssssss'], {
      depots: [depot('ambulance', 0, 0)],
    });
    const { fleet, pathfinder, events } = setup(map);
    const v = fleet.vehicles[0];
    await fleet.dispatch(v.id, { x: 8, y: 0 });
    runUntil(fleet, () => v.lastTile.x >= 2);
    pathfinder.blockTile(5, 0);
    await flush();
    expect(events.some(([n]) => n === 'unit:rerouted')).toBe(true);
    expect(v.remainingPath().some((t) => t.x === 5 && t.y === 0)).toBe(false);
    const visited = [];
    runUntil(fleet, () => v.state === 'onScene', {
      onFrame: () => visited.push({ ...v.lastTile }),
    });
    expect(visited.some((t) => t.x === 5 && t.y === 0)).toBe(false);
    expect(visited.some((t) => t.y === 2)).toBe(true);
  });

  it('bez objazdu czeka i rusza po odblokowaniu', async () => {
    const map = asciiMap(['sssssssss'], { depots: [depot('police', 0, 0)] });
    const { fleet, pathfinder } = setup(map);
    const v = fleet.vehicles[0];
    await fleet.dispatch(v.id, { x: 8, y: 0 });
    runUntil(fleet, () => v.lastTile.x >= 2);
    pathfinder.blockTile(6, 0);
    await flush();
    expect(v.waitingForRoute).toBe(true);
    runUntil(fleet, () => v.speed === 0, { maxFrames: 600 });
    expect(v.lastTile.x).toBeLessThan(6);
    pathfinder.unblockTile(6, 0);
    await flush();
    expect(v.waitingForRoute).toBe(false);
    runUntil(fleet, () => v.state === 'onScene');
    expect(v.position).toEqual({ x: 8, y: 0 });
  });

  it('timeScale = 0.2 spowalnia ruch pięciokrotnie', async () => {
    const make = async (timeScale) => {
      const map = asciiMap(['s'.repeat(40)], { depots: [depot('fire', 0, 0)] });
      const s = setup(map, { timeScale });
      await s.fleet.dispatch(s.fleet.vehicles[0].id, { x: 39, y: 0 });
      return s;
    };
    const slow = await make(0.2);
    const normal = await make(1);
    const reference = await make(1);
    const frames = 120;
    for (let i = 0; i < frames; i++) {
      slow.fleet.update(FRAME_MS);
      normal.fleet.update(FRAME_MS);
      reference.fleet.update(FRAME_MS * 0.2);
    }
    const x = (s) => s.fleet.vehicles[0].position.x;
    expect(x(slow)).toBeCloseTo(x(reference), 6);
    expect(x(slow)).toBeLessThan(x(normal) / 4);
    expect(x(slow)).toBeGreaterThan(0);
  });
});
