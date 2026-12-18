import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { FleetSystem } from '../src/systems/FleetSystem.js';
import { GREEN_WAVE_ERRORS, GreenWaveSystem } from '../src/systems/GreenWaveSystem.js';
import { Pathfinder } from '../src/world/Pathfinder.js';
import { TrafficModel } from '../src/world/TrafficModel.js';
import { asciiMap } from './support/asciiMap.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const specs = read('../data/vehicles.json');
const balance = read('../data/balance.json');
const clock = { delta: (ms) => ms };
const STEP_MS = 50;

const traffic = {
  ...balance.traffic,
  lightCycle: { greenSec: 8, yellowSec: 2, offsetStepSec: 0 },
  districtCongestion: {},
  defaultCongestion: 1,
  segmentVariation: 0,
};
const waveBalance = { ...balance.greenWave, durationSec: 15, cooldownSec: 10, maxActive: 2 };

// Prosta droga y=0, skrzyżowania co 4 kafle; odcinki między nimi.
function setup({ wave = {} } = {}) {
  const ixs = [4, 8, 12].map((x, i) => ({ id: i + 1, tile: { x, y: 0 } }));
  const map = asciiMap(['s'.repeat(17)], {
    depots: [
      { id: 1, name: 'Remiza', service: 'fire', tile: { x: 0, y: 0 }, accessTile: { x: 0, y: 0 } },
    ],
    intersections: ixs,
  });
  map.segments = [
    { id: 1, from: 1, to: 2, tiles: [5, 6, 7].map((x) => ({ x, y: 0 })) },
    { id: 2, from: 2, to: 3, tiles: [9, 10, 11].map((x) => ({ x, y: 0 })) },
  ];
  const bus = new EventEmitter();
  const events = [];
  for (const n of ['greenwave:activated', 'greenwave:ended', 'greenwave:rejected']) {
    bus.on(n, (p) => events.push([n, p]));
  }
  const model = new TrafficModel({
    map,
    trafficBalance: traffic,
    reliefFraction: 1,
    periodId: 'morningRush',
  });
  const fleet = new FleetSystem({
    map,
    pathfinder: new Pathfinder(map, bus),
    vehicleSpecs: specs,
    dispatchBalance: balance.dispatch,
    bus,
    clock,
    traffic: model,
  });
  fleet.spawnFromDepots();
  const gw = new GreenWaveSystem({
    fleet,
    balance: { ...waveBalance, ...wave },
    bus,
    clock,
  });
  return { map, model, fleet, gw, events, v: fleet.vehicles[0] };
}

// Czas gry (s) do końca trasy; onTick wywoływany co krok.
function runToArrival(fleet, gw, v, onTick) {
  for (let t = 0; t < 600; t += STEP_MS / 1000) {
    onTick?.(t);
    fleet.update(STEP_MS);
    gw.update(STEP_MS);
    if (v.state !== 'enRoute') return t + STEP_MS / 1000;
  }
  throw new Error('nie dojechał');
}

// Oś A czerwona: B zielone przez ok. 8 s (t = 10.5 s).
const makeRed = (model) => model.update(10.5);

describe('Zielona Fala', () => {
  it('czerwone światło zatrzymuje pojazd służb', async () => {
    const { model, fleet, gw, v } = setup();
    makeRed(model);
    await fleet.dispatch(v.id, { x: 16, y: 0 });
    const t = runToArrival(fleet, gw, v);
    expect(t).toBeGreaterThan(9); // czeka na zielone przy pierwszym skrzyżowaniu
    expect(v.lostAtLightsSec).toBeGreaterThan(5);
  });

  it('po aktywacji ETA spada, a opóźnienie na skrzyżowaniu znika', async () => {
    const { model, fleet, gw, v } = setup({ wave: { maxActive: 3 } });
    makeRed(model);
    await fleet.dispatch(v.id, { x: 16, y: 0 });
    const before = v.etaSec;
    expect(gw.candidates().map((c) => c.intersectionId)).toEqual([1, 2, 3]);
    for (const id of [1, 2, 3]) expect(gw.activate(id).ok).toBe(true);
    expect(v.etaSec).toBeLessThan(before - 8);
  });

  it('pojazd z falą dojeżdża szybciej niż bez niej', async () => {
    const a = setup();
    makeRed(a.model);
    await a.fleet.dispatch(a.v.id, { x: 16, y: 0 });
    const plain = runToArrival(a.fleet, a.gw, a.v);

    const b = setup();
    makeRed(b.model);
    await b.fleet.dispatch(b.v.id, { x: 16, y: 0 });
    b.gw.activate(1);
    b.gw.activate(2);
    const waved = runToArrival(b.fleet, b.gw, b.v, () => b.gw.activate(3));
    expect(waved).toBeLessThan(plain - 5);
    expect(b.v.lostAtLightsSec).toBeLessThan(a.v.lostAtLightsSec);
  });

  it('wymusza zielone dla kierunku jazdy i czerwone dla poprzecznego', async () => {
    const { model, fleet, gw, v } = setup();
    makeRed(model);
    await fleet.dispatch(v.id, { x: 16, y: 0 });
    gw.activate(1);
    const light = model.lights.get(1);
    expect(light.canEnter('A')).toBe(true);
    expect(light.canEnter('B')).toBe(false);
  });

  it('z odcinków przy skrzyżowaniu znika korek, a po fali wraca', async () => {
    const { model, fleet, gw, v } = setup({ wave: { releaseAfterPassSec: 0 } });
    await fleet.dispatch(v.id, { x: 16, y: 0 });
    expect(model.congestionAt(6, 0)).toBeGreaterThan(0);
    expect(model.congestionAt(10, 0)).toBeGreaterThan(0);
    gw.activate(1); // odcinek 1 (1-2) przylega do skrzyżowania 1
    expect(model.congestionAt(6, 0)).toBe(0);
    expect(model.congestionAt(10, 0)).toBeGreaterThan(0); // odcinek 2 nie przylega
    gw.update(15_100);
    expect(gw.isActive(1)).toBe(false);
    expect(model.congestionAt(6, 0)).toBeGreaterThan(0);
  });

  it('cooldown blokuje ponowną aktywację do upływu czasu', async () => {
    const { fleet, gw, v, events } = setup();
    await fleet.dispatch(v.id, { x: 16, y: 0 });
    expect(gw.activate(1).ok).toBe(true);
    gw.update(15_100); // koniec fali
    expect(gw.cooldownLeft(1)).toBeGreaterThan(9);
    const r = gw.activate(1);
    expect(r).toEqual({ ok: false, reason: GREEN_WAVE_ERRORS.COOLDOWN });
    gw.update(9_000);
    expect(gw.activate(1).reason).toBe(GREEN_WAVE_ERRORS.COOLDOWN);
    gw.update(1_100);
    expect(gw.cooldownLeft(1)).toBe(0);
    expect(gw.activate(1).ok).toBe(true);
    expect(events.map(([n]) => n)).toContain('greenwave:rejected');
  });

  it('limit jednoczesnych fal', async () => {
    const { fleet, gw, v } = setup();
    await fleet.dispatch(v.id, { x: 16, y: 0 });
    expect(gw.activate(1).ok).toBe(true);
    expect(gw.activate(2).ok).toBe(true);
    expect(gw.activate(3)).toEqual({ ok: false, reason: GREEN_WAVE_ERRORS.LIMIT });
    expect(gw.activeCount).toBe(2);
  });

  it('wymaga skrzyżowania na trasie jadącego wozu', async () => {
    const { fleet, gw, v } = setup();
    expect(gw.activate(1).reason).toBe(GREEN_WAVE_ERRORS.NOT_ON_ROUTE); // wóz stoi
    await fleet.dispatch(v.id, { x: 6, y: 0 });
    expect(gw.activate(3).reason).toBe(GREEN_WAVE_ERRORS.NOT_ON_ROUTE);
    expect(gw.activate(99).reason).toBe(GREEN_WAVE_ERRORS.UNKNOWN_INTERSECTION);
    expect(gw.activate(1).ok).toBe(true);
    expect(gw.activate(1).reason).toBe(GREEN_WAVE_ERRORS.ALREADY_ACTIVE);
  });

  it('fala kończy się po przejeździe wozu', async () => {
    const { fleet, gw, v, events } = setup();
    makeRed(fleet.traffic);
    await fleet.dispatch(v.id, { x: 16, y: 0 });
    gw.activate(1);
    runToArrival(fleet, gw, v);
    const ended = events.filter(([n]) => n === 'greenwave:ended').map(([, p]) => p.reason);
    expect(ended).toContain('passed');
  });
});
