import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { Camera } from '../src/entities/Camera.js';
import { CameraSystem } from '../src/systems/CameraSystem.js';
import { FleetSystem } from '../src/systems/FleetSystem.js';
import { WeatherSystem, isCornerTile } from '../src/systems/WeatherSystem.js';
import { Pathfinder } from '../src/world/Pathfinder.js';
import { TrafficModel } from '../src/world/TrafficModel.js';
import { buildTimeline } from '../src/systems/shiftTimeline.js';
import { createSeededRng } from '../src/core/seededRng.js';
import { asciiMap } from './support/asciiMap.js';
import { balance, read, vehicleSpecs } from './support/incidentSetup.js';

const clock = { delta: (ms) => ms };
const STEP_MS = 50;
const cfg = balance.weather;

// Prosta droga y=0 (x = 0..14) z poprzeczną ulicą w x=7 - kafel (7, 0) to skrzyżowanie.
const rows = [...['sssssssssssssss'], ...Array.from({ length: 4 }, () => '.......s.......')];
const roadMap = () => asciiMap(rows);

function weatherSystem(map = roadMap()) {
  const bus = new EventEmitter();
  return { bus, weather: new WeatherSystem({ balance: cfg, map, bus }) };
}

describe('WeatherSystem: mnożniki', () => {
  it('bez pogody wszystko ma mnożnik 1', () => {
    const { weather } = weatherSystem();
    expect(weather.cameraRangeMultiplier()).toBe(1);
    expect(weather.speedMultiplier(7, 0)).toBe(1);
    expect(weather.speedMultiplier(3, 0)).toBe(1);
  });

  it('mgła skraca zasięg kamer silniej niż deszcz, a oba efekty się mnożą', () => {
    const { bus, weather } = weatherSystem();
    bus.emit('weather:changed', { fog: true });
    expect(weather.cameraRangeMultiplier()).toBe(cfg.fog.cameraRangeMultiplier);
    bus.emit('weather:changed', { fog: false, rain: true });
    expect(weather.cameraRangeMultiplier()).toBe(cfg.rain.cameraRangeMultiplier);
    expect(cfg.fog.cameraRangeMultiplier).toBeLessThan(cfg.rain.cameraRangeMultiplier);
    bus.emit('weather:changed', { fog: true });
    expect(weather.cameraRangeMultiplier()).toBeCloseTo(
      cfg.fog.cameraRangeMultiplier * cfg.rain.cameraRangeMultiplier,
    );
  });

  it('zakręty i skrzyżowania zwalniają bardziej niż prosta', () => {
    const { bus, weather } = weatherSystem();
    bus.emit('weather:changed', { fog: true });
    const straight = weather.speedMultiplier(3, 0);
    const corner = weather.speedMultiplier(7, 0);
    expect(straight).toBeCloseTo(cfg.fog.speedMultiplier);
    expect(corner).toBeCloseTo(cfg.fog.speedMultiplier * cfg.fog.cornerSpeedMultiplier);
    expect(corner).toBeLessThan(straight);
    expect(straight).toBeLessThan(1);
  });

  it('ustąpienie pogody przywraca mnożniki; zmiana jednego żywiołu nie rusza drugiego', () => {
    const { bus, weather } = weatherSystem();
    bus.emit('weather:changed', { fog: true, rain: true });
    bus.emit('weather:changed', { rain: false });
    expect(weather.active).toEqual(['fog']);
    bus.emit('weather:changed', { fog: false });
    expect(weather.speedMultiplier(7, 0)).toBe(1);
    weather.destroy();
    bus.emit('weather:changed', { fog: true });
    expect(weather.active).toEqual([]);
  });

  it('rozpoznaje zakręt i skrzyżowanie na mapie, a prostą nie', () => {
    const map = asciiMap(['sss', '.s.', '.s.']);
    expect(isCornerTile(map, 1, 0)).toBe(true); // rozgałęzienie
    expect(isCornerTile(map, 0, 0)).toBe(false);
    expect(isCornerTile(map, 1, 2)).toBe(false);
    const bend = asciiMap(['ss.', '.s.']);
    expect(isCornerTile(bend, 1, 0)).toBe(true); // zakręt
  });

  it('wartości z balance.json: pogoda tylko utrudnia', () => {
    for (const kind of ['fog', 'rain']) {
      for (const field of ['cameraRangeMultiplier', 'speedMultiplier', 'cornerSpeedMultiplier']) {
        expect(cfg[kind][field], `${kind}.${field}`).toBeGreaterThan(0);
        expect(cfg[kind][field], `${kind}.${field}`).toBeLessThan(1);
      }
    }
  });
});

describe('pogoda a kamery', () => {
  const cam = () =>
    new Camera({
      id: 'c',
      label: 'CAM 01',
      slot: { id: 1, tile: { x: 5, y: 5 } },
      directionDeg: 0,
      fovDeg: 80,
      rangeTiles: 8,
    });

  it('mnożnik skraca zasięg i unieważnia wielokąt widoczności', () => {
    const c = cam();
    const target = { x: 11, y: 5 };
    expect(c.sees(target)).toBe(true);
    const v = c.version;
    expect(c.setRangeMultiplier(cfg.fog.cameraRangeMultiplier)).toBe(true);
    expect(c.range).toBeCloseTo(8 * cfg.fog.cameraRangeMultiplier);
    expect(c.sees(target)).toBe(false);
    expect(c.version).toBeGreaterThan(v);
    expect(c.setRangeMultiplier(cfg.fog.cameraRangeMultiplier)).toBe(false);
    c.setRangeMultiplier(1);
    expect(c.sees(target)).toBe(true);
  });

  it('ulepszenie zasięgu też podlega pogodzie', () => {
    const c = cam();
    c.upgrade({ rangeTiles: 2 });
    c.setRangeMultiplier(0.5);
    expect(c.range).toBe(5);
  });

  it('CameraSystem: w mgle zgłoszenie na skraju zasięgu nie jest wykryte, po rozpogodzeniu - tak', () => {
    const bus = new EventEmitter();
    const incident = { isClosed: false, state: 'reported', position: { x: 11, y: 5 }, detect() {} };
    const incidents = {
      get: () => incident,
      active: () => [incident],
      notifyChanged: () => {},
    };
    const data = read('../../data/cameras.json');
    const map = {
      cameraSlots: [{ id: 1, tile: { x: 5, y: 5 } }],
      getBuilding: () => null,
    };
    const system = new CameraSystem({
      cameraData: { ...data, defaults: { ...data.defaults, directionDeg: 0, rangeTiles: 8 } },
      map,
      incidents,
      bus,
    });
    system.setRangeMultiplier(cfg.fog.cameraRangeMultiplier);
    expect(system.scan(incident)).toBe(false);
    expect(system.setRangeMultiplier(1)).toBe(true);
    expect(system.scan(incident)).toBe(true);
    system.destroy();
  });
});

describe('pogoda a ruch pojazdów', () => {
  // Czas dojazdu (s) wozu z (0, 0) do (14, 0) przy podanej pogodzie.
  async function travelSec(change) {
    const map = asciiMap(rows, {
      depots: [
        { id: 1, name: 'R', service: 'fire', tile: { x: 0, y: 0 }, accessTile: { x: 0, y: 0 } },
      ],
    });
    const bus = new EventEmitter();
    const weather = new WeatherSystem({ balance: cfg, map, bus });
    bus.emit('weather:changed', change);
    const traffic = new TrafficModel({
      map,
      trafficBalance: { ...balance.traffic, defaultCongestion: 0, districtCongestion: {} },
      modifiers: [weather],
    });
    const fleet = new FleetSystem({
      map,
      pathfinder: new Pathfinder(map, bus),
      vehicleSpecs,
      dispatchBalance: balance.dispatch,
      bus,
      clock,
      traffic,
    });
    fleet.spawnFromDepots();
    const v = fleet.vehicles[0];
    await fleet.dispatch(v.id, { x: 14, y: 0 });
    const etaSec = v.etaSec;
    for (let t = 0; t < 600; t += STEP_MS / 1000) {
      fleet.update(STEP_MS);
      if (v.state !== 'enRoute') return { t, etaSec };
    }
    throw new Error('nie dojechał');
  }

  it('ten sam przejazd w mgle trwa wyraźnie dłużej, a ETA to uwzględnia', async () => {
    const clear = await travelSec({});
    const fog = await travelSec({ fog: true });
    const storm = await travelSec({ fog: true, rain: true });
    expect(fog.t).toBeGreaterThan(clear.t * 1.1);
    expect(storm.t).toBeGreaterThan(fog.t);
    expect(fog.etaSec).toBeGreaterThan(clear.etaSec * 1.1);
  });

  it('deszcz spowalnia słabiej niż mgła', async () => {
    const rain = await travelSec({ rain: true });
    const fog = await travelSec({ fog: true });
    const clear = await travelSec({});
    expect(rain.t).toBeGreaterThan(clear.t);
    expect(rain.t).toBeLessThan(fog.t);
  });
});

describe('pogoda w harmonogramie dyżuru', () => {
  it('dyżur z mgłą w pliku: zmiany pogody trafiają do osi czasu w kolejności', () => {
    const shift = read('../../data/shifts/04-wieloetapowy.json');
    const { weather } = buildTimeline(shift, createSeededRng(shift.seed), {});
    expect(weather.map((w) => w.atSec)).toEqual([0, 300]);
    expect(weather[0]).toMatchObject({ fog: true, rain: false });
  });
});
