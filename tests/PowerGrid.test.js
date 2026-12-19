import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GameClock } from '../src/core/GameClock.js';
import { createSeededRng } from '../src/core/seededRng.js';
import { CameraSystem } from '../src/systems/CameraSystem.js';
import { FleetSystem } from '../src/systems/FleetSystem.js';
import { GREEN_WAVE_ERRORS, GreenWaveSystem } from '../src/systems/GreenWaveSystem.js';
import { IncidentSystem } from '../src/systems/IncidentSystem.js';
import { PowerGrid } from '../src/systems/PowerGrid.js';
import { ShiftRunner } from '../src/systems/ShiftRunner.js';
import { CityMap } from '../src/world/CityMap.js';
import { LIGHT, TrafficLight } from '../src/world/TrafficLights.js';
import { Pathfinder } from '../src/world/Pathfinder.js';
import { TrafficModel } from '../src/world/TrafficModel.js';
import { asciiMap } from './support/asciiMap.js';
import { balance, incidentData, read, vehicleSpecs } from './support/incidentSetup.js';

const cameraData = read('../../data/cameras.json');
const map = CityMap.fromTiled(
  JSON.parse(readFileSync(new URL('../assets/maps/test-city.tmj', import.meta.url), 'utf8')),
  'test-city.tmj',
);
const OFFICE = 'office-center';
const RESIDENTIAL = 'residential';
const clock = { delta: (ms) => ms };

function setup({ outages = [{ atSec: 5, districtIds: [OFFICE] }] } = {}) {
  const bus = new EventEmitter();
  const events = [];
  const emit = bus.emit.bind(bus);
  bus.emit = (name, payload) => (events.push([name, payload]), emit(name, payload));
  const gameClock = new GameClock();
  const pathfinder = new Pathfinder(map, bus);
  const traffic = new TrafficModel({
    map,
    trafficBalance: balance.traffic,
    reliefFraction: balance.greenWave.congestionRelief,
  });
  const fleet = new FleetSystem({
    map,
    pathfinder,
    vehicleSpecs,
    dispatchBalance: balance.dispatch,
    bus,
    clock: gameClock,
    traffic,
  });
  fleet.spawnFromDepots();
  const incidents = new IncidentSystem({
    incidentData,
    balance: { ...balance.incidents, randomSpawn: false },
    map,
    bus,
    clock: gameClock,
    rng: createSeededRng(7),
  });
  const cameras = new CameraSystem({ cameraData, map, incidents, bus });
  const power = new PowerGrid({
    map,
    incidents,
    bus,
    cfg: balance.power,
    outages,
    lights: traffic.lights,
    cameras,
    pathfinder,
    fleet,
  });
  traffic.addModifier(power);
  const tick = (sec = 1) => {
    for (let i = 0; i < sec; i++) {
      incidents.update(1000);
      power.update();
    }
  };
  return { bus, events, incidents, cameras, power, traffic, fleet, pathfinder, tick };
}

const districtIntersections = (id) =>
  map.intersections.filter((n) => map.districtAt(n.tile.x, n.tile.y)?.id === id);
const names = (events) => events.map(([n]) => n);
// Zgłoszenie dochodzi do stanu "na miejscu" i zostaje zamknięte z wynikiem.
function finish(incidents, inc, outcome) {
  inc.assignUnit('u1', 'fire');
  inc.unitArrived('u1');
  return incidents.close(inc, outcome);
}

describe('TrafficLight bez zasilania', () => {
  const light = () => new TrafficLight(1, { greenSec: 8, yellowSec: 2 });

  it('nie świeci, nie zatrzymuje ruchu i nie daje czekać', () => {
    const l = light();
    l.powered = false;
    expect(l.lightFor('A')).toBe(LIGHT.OFF);
    expect(l.lightFor('B')).toBe(LIGHT.OFF);
    expect(l.canEnter('A')).toBe(true);
    expect(l.canEnter('B')).toBe(true);
    expect(l.waitFor('B', 0)).toBe(0);
  });

  it('nie da się wymusić zielonego, a po powrocie zasilania światło działa dalej', () => {
    const l = light();
    l.powered = false;
    expect(l.forceGreen('A', 10)).toBe(false);
    expect(l.forcedAxis).toBeNull();
    l.powered = true;
    expect(l.lightFor('A')).toBe(LIGHT.GREEN);
    expect(l.forceGreen('B', 10)).toBe(true);
    expect(l.lightFor('B')).toBe(LIGHT.GREEN);
  });
});

describe('PowerGrid: awaria w dzielnicy', () => {
  it('przed czasem awarii nic się nie dzieje, potem gasną światła tylko w wybranej dzielnicy', () => {
    const { power, traffic, tick, events } = setup();
    tick(4);
    expect(power.hasPending).toBe(true);
    expect(names(events)).not.toContain('power:outage');
    tick(1);
    expect(power.hasPending).toBe(false);
    const dark = districtIntersections(OFFICE);
    const lit = districtIntersections(RESIDENTIAL);
    expect(dark.length).toBeGreaterThan(0);
    expect(lit.length).toBeGreaterThan(0);
    for (const n of dark) {
      expect(traffic.lights.get(n.id).lightFor('A')).toBe(LIGHT.OFF);
      expect(power.isIntersectionPowered(n.id)).toBe(false);
    }
    for (const n of lit) {
      expect(traffic.lights.get(n.id).lightFor('A')).not.toBe(LIGHT.OFF);
      expect(power.isIntersectionPowered(n.id)).toBe(true);
    }
    const payload = events.find(([n]) => n === 'power:outage')[1];
    expect(payload.districtId).toBe(OFFICE);
    expect(payload.intersectionIds.sort()).toEqual(dark.map((n) => n.id).sort());
  });

  it('generuje zgłoszenie techniczne w dotkniętej dzielnicy', () => {
    const { incidents, tick, events, power } = setup();
    tick(5);
    const repair = incidents.active().find((i) => i.templateId === balance.power.repairTemplateId);
    expect(repair).toBeDefined();
    expect(repair.type).toBe('technical');
    expect(map.districtAt(repair.position.x, repair.position.y).id).toBe(OFFICE);
    expect(events.find(([n]) => n === 'power:outage')[1].incidentId).toBe(repair.id);
    expect(power.repairs.get(repair.id)).toBe(OFFICE);
  });

  it('wyłącza kamery dzielnicy do naprawy, a pozostałe działają', () => {
    const { cameras, tick } = setup();
    const inOffice = (c) => map.districtAt(c.tile.x, c.tile.y)?.id === OFFICE;
    expect(cameras.cameras.filter(inOffice).length).toBeGreaterThan(0);
    tick(5);
    for (const cam of cameras.cameras) expect(cam.powered, cam.id).toBe(!inOffice(cam));
  });

  it('kamera bez zasilania nie wykrywa zgłoszenia, a po naprawie wykrywa', () => {
    const { cameras, incidents, tick } = setup();
    const cam = cameras.cameras.find((c) => map.districtAt(c.tile.x, c.tile.y)?.id === OFFICE);
    const isBlocked = (x, y) => Boolean(map.getBuilding(x, y));
    let spot = null;
    for (let dy = -3; dy <= 3 && !spot; dy++) {
      for (let dx = -3; dx <= 3 && !spot; dx++) {
        const p = { x: cam.tile.x + dx, y: cam.tile.y + dy };
        const others = cameras.cameras.filter((c) => c !== cam);
        if (cam.sees(p, isBlocked) && !others.some((c) => c.sees(p, isBlocked))) spot = p;
      }
    }
    expect(spot).not.toBeNull();
    tick(5);
    const inc = incidents.spawn({ templateId: 'trafficCollision', position: spot });
    expect(inc.state).toBe('reported');
    expect(cameras.scan(inc)).toBe(false);
    cameras.setDistrictPowered(OFFICE, true); // powrót zasilania sam sprawdza otwarte zgłoszenia
    expect(inc.state).toBe('detected');
  });

  it('naprawa (zgłoszenie opanowane) przywraca światła i kamery; porażka - nie', () => {
    const a = setup();
    a.tick(5);
    const repair = a.incidents.active().find((i) => i.type === 'technical');
    finish(a.incidents, repair, 'timeout');
    expect(a.power.isDistrictPowered(OFFICE)).toBe(false);
    expect(names(a.events)).not.toContain('power:restored');

    const b = setup();
    b.tick(5);
    finish(
      b.incidents,
      b.incidents.active().find((i) => i.type === 'technical'),
      'success',
    );
    expect(b.power.isDistrictPowered(OFFICE)).toBe(true);
    expect(names(b.events)).toContain('power:restored');
    expect(b.cameras.cameras.every((c) => c.powered)).toBe(true);
    for (const n of districtIntersections(OFFICE)) {
      expect(b.traffic.lights.get(n.id).powered).toBe(true);
    }
  });

  it('ponowna awaria w ciemnej dzielnicy nie dubluje zgłoszenia', () => {
    const { power, incidents, tick } = setup();
    tick(5);
    expect(power.fail(OFFICE)).toBeNull();
    expect(incidents.active().filter((i) => i.type === 'technical')).toHaveLength(1);
  });
});

describe('PowerGrid: ruch i trasy', () => {
  it('ciemne skrzyżowanie i okolica zwalniają pojazdy', () => {
    const { power, traffic, tick } = setup();
    const n = districtIntersections(OFFICE)[0].tile;
    expect(power.speedMultiplier(n.x, n.y)).toBe(1);
    const before = traffic.speedMultiplier(n.x, n.y);
    tick(5);
    expect(power.speedMultiplier(n.x, n.y)).toBe(balance.power.darkIntersectionSpeedMultiplier);
    expect(traffic.speedMultiplier(n.x, n.y)).toBeCloseTo(
      before * balance.power.darkIntersectionSpeedMultiplier,
    );
    const far = { x: n.x + balance.power.darkZoneRadiusTiles + 1, y: n.y };
    expect(power.speedMultiplier(far.x, far.y)).toBe(1);
    const residential = districtIntersections(RESIDENTIAL)[0].tile;
    expect(power.speedMultiplier(residential.x, residential.y)).toBe(1);
  });

  it('ciemne skrzyżowania dostają karę trasowania, po naprawie znika', () => {
    const { pathfinder, power, tick } = setup();
    tick(5);
    const dark = districtIntersections(OFFICE).map((n) => n.tile);
    for (const t of dark) expect(pathfinder.penalties.has(`${t.x},${t.y}`)).toBe(true);
    power.restore(OFFICE);
    expect(pathfinder.penalties.size).toBe(0);
  });

  it('wóz w drodze przez ciemne skrzyżowanie dostaje nową trasę', async () => {
    const { fleet, tick, events } = setup({ outages: [{ atSec: 5, districtIds: [OFFICE] }] });
    const fire = fleet.vehicles.find((v) => v.service === 'fire');
    const target = districtIntersections(OFFICE)[0].tile;
    await fleet.dispatch(fire.id, { x: target.x, y: target.y });
    tick(5);
    await new Promise((r) => setTimeout(r, 0));
    expect(names(events)).toContain('unit:rerouted');
  });
});

describe('Pathfinder: kara kafla (objazd)', () => {
  // Krótka droga środkiem (y=0) i dłuższy objazd dołem (y=2).
  const rows = ['sssssss', 's.....s', 'sssssss'];
  const run = async (penalty) => {
    const m = asciiMap(rows);
    const pf = new Pathfinder(m);
    if (penalty) pf.setTilePenalty(3, 0, penalty);
    return (await pf.findPath({ x: 0, y: 0 }, { x: 6, y: 0 })).path;
  };

  it('bez kary trasa prowadzi prosto, z karą omija kafel', async () => {
    expect((await run(0)).some((t) => t.x === 3 && t.y === 0)).toBe(true);
    expect((await run(50)).some((t) => t.x === 3 && t.y === 0)).toBe(false);
  });

  it('kara jest miękka: gdy objazdu nie ma, trasa nadal przechodzi', async () => {
    const m = asciiMap(['sssssss']);
    const pf = new Pathfinder(m);
    expect(pf.setTilePenalty(3, 0, 50)).toBe(true);
    expect((await pf.findPath({ x: 0, y: 0 }, { x: 6, y: 0 })).path).toHaveLength(7);
    expect(pf.clearTilePenalty(3, 0)).toBe(true);
    expect(pf.clearTilePenalty(3, 0)).toBe(false);
    expect(pf.setTilePenalty(3, 1, 4)).toBe(false); // nie droga
  });
});

describe('Zielona Fala bez zasilania', () => {
  const waveBalance = { ...balance.greenWave, durationSec: 15, cooldownSec: 10, maxActive: 3 };
  const traffic = {
    ...balance.traffic,
    lightCycle: { greenSec: 8, yellowSec: 2, offsetStepSec: 0 },
    districtCongestion: {},
    defaultCongestion: 1,
    segmentVariation: 0,
  };

  function waveSetup(power) {
    const ixs = [4, 8, 12].map((x, i) => ({ id: i + 1, tile: { x, y: 0 } }));
    const m = asciiMap(['s'.repeat(17)], {
      depots: [
        { id: 1, name: 'R', service: 'fire', tile: { x: 0, y: 0 }, accessTile: { x: 0, y: 0 } },
      ],
      intersections: ixs,
    });
    m.segments = [
      { id: 1, from: 1, to: 2, tiles: [5, 6, 7].map((x) => ({ x, y: 0 })) },
      { id: 2, from: 2, to: 3, tiles: [9, 10, 11].map((x) => ({ x, y: 0 })) },
    ];
    const bus = new EventEmitter();
    const events = [];
    for (const n of ['greenwave:activated', 'greenwave:ended', 'greenwave:rejected'])
      bus.on(n, (p) => events.push([n, p]));
    const model = new TrafficModel({ map: m, trafficBalance: traffic, reliefFraction: 1 });
    const fleet = new FleetSystem({
      map: m,
      pathfinder: new Pathfinder(m, bus),
      vehicleSpecs,
      dispatchBalance: balance.dispatch,
      bus,
      clock,
      traffic: model,
    });
    fleet.spawnFromDepots();
    const gw = new GreenWaveSystem({ fleet, balance: waveBalance, bus, clock, power });
    return { fleet, gw, events, v: fleet.vehicles[0] };
  }

  it('odrzuca aktywację na skrzyżowaniu bez prądu i nie podaje go jako kandydata', async () => {
    const dark = new Set([2]);
    const { fleet, gw, events, v } = waveSetup({ isIntersectionPowered: (id) => !dark.has(id) });
    await fleet.dispatch(v.id, { x: 16, y: 0 });
    expect(gw.candidates().map((c) => c.intersectionId)).toEqual([1, 3]);
    expect(gw.activate(2)).toEqual({ ok: false, reason: GREEN_WAVE_ERRORS.BLACKOUT });
    expect(events).toContainEqual([
      'greenwave:rejected',
      { intersectionId: 2, reason: 'blackout' },
    ]);
    expect(gw.activate(1).ok).toBe(true);
  });

  it('trwająca fala kończy się, gdy skrzyżowanie traci zasilanie', async () => {
    const dark = new Set();
    const { fleet, gw, events, v } = waveSetup({ isIntersectionPowered: (id) => !dark.has(id) });
    await fleet.dispatch(v.id, { x: 16, y: 0 });
    expect(gw.activate(1).ok).toBe(true);
    expect(gw.isActive(1)).toBe(true);
    dark.add(1);
    gw.update(50);
    expect(gw.isActive(1)).toBe(false);
    expect(events).toContainEqual(['greenwave:ended', { intersectionId: 1, reason: 'blackout' }]);
  });

  it('w mieście: Zielona Fala przestaje działać po awarii dzielnicy', () => {
    const s = setup();
    const gw = new GreenWaveSystem({
      fleet: s.fleet,
      balance: waveBalance,
      bus: s.bus,
      clock,
      power: s.power,
    });
    const id = districtIntersections(OFFICE)[0].id;
    s.tick(5);
    expect(gw.activate(id)).toEqual({ ok: false, reason: 'blackout' });
    const lit = districtIntersections(RESIDENTIAL)[0].id;
    expect(gw.activate(lit).reason).not.toBe('blackout');
  });
});

describe('ShiftRunner a awarie', () => {
  it('dyżur nie kończy się przed zapowiedzianą awarią ani przed naprawą', () => {
    const s = setup({ outages: [{ atSec: 30, districtIds: [OFFICE] }] });
    const runner = new ShiftRunner({
      shift: { id: 'x', name: 'x', durationSec: 600, start: { budget: 0 }, stars: {} },
      timeline: { messages: [], weather: [] },
      incidents: s.incidents,
      bus: s.bus,
      cfg: balance.shifts,
      power: s.power,
    });
    runner.start();
    s.tick(10);
    runner.update();
    expect(runner.ended).toBe(false); // brak zgłoszeń, ale awaria jeszcze przed nami
    s.tick(25);
    runner.update();
    expect(runner.ended).toBe(false); // jest zgłoszenie techniczne do naprawy
    finish(s.incidents, s.incidents.active()[0], 'success');
    runner.update();
    expect(runner.ended).toBe(true);
  });
});
