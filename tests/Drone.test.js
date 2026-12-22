import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { Drone, DRONE_STATES as S } from '../src/entities/Drone.js';
import { DroneSystem, validateDrones } from '../src/systems/DroneSystem.js';
import { CameraSystem } from '../src/systems/CameraSystem.js';
import { Incident } from '../src/entities/Incident.js';
import { read } from './support/incidentSetup.js';

const cfg = read('../../data/drones.json');
const templates = read('../../data/incidents.json').templates;
const spec = {
  ...cfg,
  speedTilesPerSec: 2,
  batterySec: 20,
  rechargeSec: 10,
  visionRangeTiles: 5,
};

const make = () => new Drone({ id: 'd', label: 'Dron 1', baseTile: { x: 0, y: 0 }, spec });
const run = (drone, sec, step = 0.1) => {
  const changes = [];
  for (let i = 0; i < Math.round(sec / step); i++) {
    const c = drone.update(step);
    if (c) changes.push(c);
  }
  return changes;
};

describe('Drone: lot i bateria', () => {
  it('leci w linii prostej i zużywa baterię', () => {
    const d = make();
    expect(d.sendTo({ x: 6, y: 8 })).toBe(true); // 10 kafli = 5 s
    run(d, 2.5);
    expect(d.position.x).toBeCloseTo(3);
    expect(d.position.y).toBeCloseTo(4);
    expect(run(d, 2.6)).toEqual(['arrived']);
    expect(d.state).toBe(S.WATCHING);
    expect(d.battery).toBeCloseTo(14.9);
  });

  it('wraca sam przy wyczerpującej się baterii, ładuje się i jest znów gotowy', () => {
    const d = make();
    d.sendTo({ x: 10, y: 0 });
    expect(run(d, 20)).toEqual(['arrived', 'returning', 'landed']);
    expect(d.position).toEqual({ x: 0, y: 0 });
    expect(d.battery).toBeGreaterThanOrEqual(0);
    expect(d.sendTo({ x: 1, y: 0 })).toBe(false);
    expect(run(d, 11)).toEqual(['ready']);
    expect(d.batteryPct).toBe(100);
  });

  it('odmawia celu, z którego nie zdoła wrócić', () => {
    const d = make();
    expect(d.refusal({ x: 21, y: 0 })).toBe('outOfRange');
    expect(d.refusal({ x: 20, y: 0 })).toBeNull();
  });
});

function setup({ enabled = true, random = 0.1 } = {}) {
  const bus = new EventEmitter();
  const list = [];
  const incidents = {
    get: (id) => list.find((i) => i.id === id),
    active: () => list.filter((i) => !i.isClosed),
    notifyChanged: () => {},
    revealAttribute: (id, attrId) => list.find((i) => i.id === id).revealAttribute(attrId),
  };
  const map = {
    depots: [{ service: cfg.base, tile: { x: 2, y: 2 } }],
    cameraSlots: [{ id: 1, tile: { x: 2, y: 2 } }],
    getBuilding: () => null,
  };
  const clock = { delta: (ms) => ms };
  const system = new DroneSystem({ cfg, map, incidents, bus, clock, enabled });
  const add = (templateId, position) => {
    const inc = Incident.fromTemplate({
      id: `inc-${list.length + 1}`,
      templateId,
      template: templates[templateId],
      position,
      nowSec: 0,
      rng: () => random,
      bounds: { width: 60, height: 40 },
    });
    list.push(inc);
    return inc;
  };
  const fly = (sec) => {
    for (let i = 0; i < sec * 10; i++) system.update(100);
  };
  return { system, add, fly, bus, incidents, map };
}

describe('DroneSystem', () => {
  it('bez ulepszenia nie ma dronów', () => {
    const { system, add } = setup({ enabled: false });
    const inc = add('apartmentFire', { x: 20, y: 20 });
    expect(system.send(inc.id)).toEqual({ ok: false, reason: 'noDrone' });
    expect(system.status()).toEqual([]);
  });

  it('martwa strefa kamer: dron daje dokładną lokalizację', () => {
    const { system, add, fly, bus, incidents, map } = setup();
    const cameraData = read('../../data/cameras.json');
    const cameras = new CameraSystem({ cameraData, map, incidents, bus });
    const inc = add('apartmentFire', { x: 30, y: 22 });
    expect(cameras.scan(inc)).toBe(false);
    expect(inc.accuracy).toBe('approximate');
    const sources = [];
    bus.on('incident:detected', (e) => sources.push(e.source));
    expect(system.send(inc.id).ok).toBe(true);
    fly(14);
    expect(inc.state).toBe('detected');
    expect(inc.accuracy).toBe('exact');
    expect(inc.knownPosition).toEqual({ x: 30, y: 22 });
    expect(sources).toEqual(['drone-1']);
  });

  it('ujawnia tylko ogólne atrybuty', () => {
    const { system, add, fly } = setup({ random: 0 });
    const inc = add('trafficCollision', { x: 12, y: 10 });
    system.send(inc.id);
    fly(10);
    const revealed = inc.hiddenAttributes.filter((a) => a.revealed).map((a) => a.id);
    expect(revealed).toEqual(['fuelLeak']); // uwięziony kierowca zostaje ukryty
  });

  it('deszcz i mgła skracają zasięg widzenia', () => {
    const { system } = setup();
    system.setRangeMultiplier(0.5);
    expect(system.drones[0].eye.range).toBe(cfg.visionRangeTiles * 0.5);
  });

  it('zapis i odtworzenie zachowuje lot', () => {
    const a = setup();
    const inc = a.add('apartmentFire', { x: 30, y: 22 });
    a.system.send(inc.id);
    a.fly(2);
    const b = setup();
    b.system.restoreState(a.system.captureState());
    expect(b.system.status()).toEqual(a.system.status());
  });

  it('data/drones.json jest poprawny', () => {
    const ids = Object.values(templates).flatMap((t) =>
      (t.hiddenAttributes ?? []).map((a) => a.id),
    );
    expect(validateDrones(cfg, ids, ['fire', 'ambulance', 'police'])).toEqual([]);
  });
});
