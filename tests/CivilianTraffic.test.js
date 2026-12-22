import { beforeAll, describe, expect, it } from 'vitest';
import { Pathfinder } from '../src/world/Pathfinder.js';
import { TrafficModel } from '../src/world/TrafficModel.js';
import { CivilianTraffic, sirenVehicles } from '../src/systems/CivilianTraffic.js';
import {
  FpsGovernor,
  ObjectPool,
  densityFor,
  segmentCapacity,
  validateCivilianTraffic,
  yieldResponse,
} from '../src/systems/CivilianLogic.js';
import { VEHICLE_STATES } from '../src/entities/Vehicle.js';
import { gameData } from './support/shiftHarness.js';

let data;
let map;
beforeAll(async () => {
  ({ data, map } = await gameData());
});

const clone = (o) => JSON.parse(JSON.stringify(o));

function build({ period, cfgPatch = {}, emergencies = () => [] } = {}) {
  const { balance } = data;
  const pathfinder = new Pathfinder(map);
  const traffic = new TrafficModel({
    map,
    trafficBalance: balance.traffic,
    reliefFraction: balance.greenWave.congestionRelief,
    periodId: period,
  });
  const cfg = { ...clone(balance.civilianTraffic), ...cfgPatch };
  const civ = new CivilianTraffic({ map, pathfinder, traffic, cfg, emergencies });
  return { civ, traffic, pathfinder, cfg };
}

// Krok symulacji jak w grze: światła + auta; await przepuszcza obietnice tras.
async function run(w, seconds, { dt = 0.05, each = null } = {}) {
  for (let t = 0; t < seconds; t += dt) {
    w.traffic.update(dt);
    w.civ.update(1000 / 60, dt * 1000);
    await null;
    each?.(t);
  }
}

describe('gęstość od zatłoczenia', () => {
  const cfg = () => data.balance.civilianTraffic;
  const max = () => data.balance.traffic.maxCongestion;

  it('rośnie z zatłoczeniem i mieści się w widełkach', () => {
    const c = cfg();
    expect(densityFor(0, c, max())).toBeCloseTo(c.minDensity);
    expect(densityFor(max(), c, max())).toBeCloseTo(c.maxDensity);
    expect(densityFor(max() * 5, c, max())).toBeCloseTo(c.maxDensity);
    expect(densityFor(1, c, max())).toBeGreaterThan(densityFor(0.5, c, max()));
  });

  it('pojemność odcinka nigdy nie spada poniżej minimum', () => {
    expect(segmentCapacity(1, 0, cfg(), max())).toBe(cfg().minSegmentCapacity);
    expect(segmentCapacity(20, max(), cfg(), max())).toBeGreaterThan(
      segmentCapacity(20, 0, cfg(), max()),
    );
  });

  it('godziny szczytu dają więcej miejsca na auta niż noc, a Zielona Fala je zmniejsza', () => {
    const night = build({ period: 'night' }).civ;
    const rush = build({ period: 'eveningRush' }).civ;
    const sum = (civ) => civ.capacity.reduce((a, b) => a + b, 0);
    expect(sum(rush)).toBeGreaterThan(sum(night));
    const relieved = build({ period: 'eveningRush' });
    for (const light of relieved.traffic.lights.lights.values())
      relieved.traffic.setRelief(light.id, true);
    relieved.civ.refreshDensity();
    expect(sum(relieved.civ)).toBeLessThan(sum(rush));
  });

  it('więcej zatłoczenia = więcej aut na mapie po tym samym czasie', async () => {
    const night = build({ period: 'night' });
    const rush = build({ period: 'eveningRush' });
    await run(night, 40);
    await run(rush, 40);
    expect(rush.civ.activeCount).toBeGreaterThan(night.civ.activeCount);
  });
});

describe('ustępowanie wozom na sygnałach', () => {
  const cfg = () => data.balance.civilianTraffic;

  it('daleko od wozu bez zmian, blisko zwalnia, w promieniu zatrzymania staje', () => {
    const c = cfg();
    expect(yieldResponse(c.yield.radiusTiles + 1, 0, 0, c)).toEqual({
      factor: 1,
      intensity: 0,
    });
    const mid = yieldResponse((c.yield.radiusTiles + c.yield.stopRadiusTiles) / 2, 0, 0, c);
    expect(mid.factor).toBeGreaterThan(c.yield.minSpeedFactor);
    expect(mid.factor).toBeLessThan(1);
    expect(yieldResponse(c.yield.stopRadiusTiles - 0.1, 0, 0, c)).toEqual({
      factor: 0,
      intensity: 1,
    });
  });

  it('auto daleko za wozem (już minął) wraca do jazdy', () => {
    const c = cfg();
    // wóz jedzie na wschód (0 rad); auto 3 kafle na zachód od niego
    expect(yieldResponse(-3, 0, 0, c).factor).toBe(1);
    expect(yieldResponse(3, 0, 0, c).factor).toBeLessThan(1);
  });

  it('wozy z sygnałami to tylko jadące do zdarzenia i z pacjentami', () => {
    const vs = Object.values(VEHICLE_STATES).map((state) => ({ state }));
    expect(
      sirenVehicles(vs)
        .map((v) => v.state)
        .sort(),
    ).toEqual([VEHICLE_STATES.EN_ROUTE, VEHICLE_STATES.TRANSPORTING].sort());
  });

  it('auto przed wozem zjeżdża na bok i staje, a po jego przejeździe rusza', async () => {
    let siren = [];
    const w = build({ period: 'night', emergencies: () => siren });
    await run(w, 25);
    const isFree = (c) => c.speed > 0.5 && !w.civ.isNode(c.cur) && !w.civ.isNode(c.path[c.idx]);
    const car = w.civ.cars.find(isFree);
    expect(car, 'powinno jechać jakieś auto').toBeTruthy();
    // wóz tuż za autem, jedzie w tę samą stronę
    siren = [
      {
        position: { x: car.x - Math.cos(car.heading), y: car.y - Math.sin(car.heading) },
        heading: car.heading,
      },
    ];
    await run(w, 2);
    expect(car.active).toBe(true);
    expect(car.yielding).toBe(true);
    expect(car.pull).toBeGreaterThan(0.9);
    expect(car.speed).toBeLessThan(0.5);
    const where = { x: car.x, y: car.y };
    siren = [];
    await run(w, 20);
    const moved = !car.active || Math.hypot(car.x - where.x, car.y - where.y) > 1;
    expect(moved).toBe(true);
  });
});

describe('Zielona Fala i światła', () => {
  it('przy wymuszonym zielonym osi A żadne auto nie wjeżdża na skrzyżowanie osią B, a część czeka', async () => {
    const w = build({ period: 'eveningRush' });
    await run(w, 30); // rozjedź ruch
    for (const light of w.traffic.lights.lights.values()) light.forceGreen('A', 60);
    const violations = [];
    const begin = w.civ.beginStep.bind(w.civ);
    w.civ.beginStep = (car, next) => {
      const vertical = next.x === car.cur.x;
      if (vertical && w.civ.isNode(next)) violations.push({ x: next.x, y: next.y });
      begin(car, next);
    };
    let waiting = 0;
    let crossedA = 0;
    const beginA = w.civ.beginStep;
    w.civ.beginStep = (car, next) => {
      if (next.y === car.cur.y && w.civ.isNode(next)) crossedA++;
      beginA(car, next);
    };
    await run(w, 50, {
      each: () => {
        waiting = Math.max(waiting, w.civ.cars.filter((c) => c.waitingAtLight).length);
      },
    });
    expect(violations).toEqual([]);
    expect(waiting).toBeGreaterThan(0);
    expect(crossedA).toBeGreaterThan(0);
  });

  it('auta nie stoją na czerwonym bez końca: ruch po cyklu świateł płynie', async () => {
    const w = build({ period: 'morningRush' });
    await run(w, 60);
    const before = w.civ.cars.map((c) => `${c.id}:${c.serial}:${c.idx}`);
    await run(w, 10);
    const moved = w.civ.cars.filter((c) => !before.includes(`${c.id}:${c.serial}:${c.idx}`));
    expect(moved.length).toBeGreaterThan(0);
  });
});

describe('pula i limit aut', () => {
  it('ObjectPool zwraca null po wyczerpaniu i odzyskuje zwolnione obiekty', () => {
    const pool = new ObjectPool(2, (id) => ({ id }));
    const a = pool.acquire();
    const b = pool.acquire();
    expect(pool.acquire()).toBeNull();
    expect(pool.inUse).toBe(2);
    pool.release(a);
    pool.release(a); // podwójne zwolnienie nic nie psuje
    expect(pool.inUse).toBe(1);
    expect(pool.acquire()).toBe(a);
    expect(b.id).toBe(1);
  });

  it('liczba aut nie przekracza maxCars, a pula zgadza się z listą aktywnych', async () => {
    const w = build({ period: 'eveningRush', cfgPatch: { maxCars: 12 } });
    let peak = 0;
    await run(w, 60, { each: () => (peak = Math.max(peak, w.civ.activeCount)) });
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(12);
    expect(w.civ.pool.inUse).toBe(w.civ.activeCount);
    expect(w.civ.pool.size).toBe(12);
  });

  it('liczniki odcinków i pasy są spójne z listą aut (brak wycieków)', async () => {
    const w = build({ period: 'eveningRush' });
    await run(w, 90);
    const expected = new Array(w.civ.count.length).fill(0);
    let claims = 0;
    for (const car of w.civ.cars) {
      const seg = w.civ.segOf(car.cur);
      if (seg !== null) expected[seg]++;
      if (car.enteringSeg !== null) expected[car.enteringSeg]++;
      claims += car.claims.length;
    }
    expect(w.civ.count).toEqual(expected);
    expect(w.civ.lanes.size).toBe(claims);
  });

  it('wyłączenie w ustawieniach zdejmuje wszystkie auta i zwalnia zasoby, włączenie je przywraca', async () => {
    const w = build({ period: 'eveningRush' });
    await run(w, 20);
    expect(w.civ.activeCount).toBeGreaterThan(0);
    w.civ.setEnabled(false);
    expect(w.civ.activeCount).toBe(0);
    expect(w.civ.pool.inUse).toBe(0);
    expect(w.civ.lanes.size).toBe(0);
    expect(w.civ.count.every((n) => n === 0)).toBe(true);
    await run(w, 5);
    expect(w.civ.activeCount).toBe(0);
    w.civ.setEnabled(true);
    await run(w, 20);
    expect(w.civ.activeCount).toBeGreaterThan(0);
  });

  it('ten sam seed daje ten sam przebieg', async () => {
    const a = build({ period: 'morningRush' });
    const b = build({ period: 'morningRush' });
    await run(a, 40);
    await run(b, 40);
    const snap = (w) => w.civ.cars.map((c) => [c.id, c.cur.x, c.cur.y, c.style]);
    expect(snap(a)).toEqual(snap(b));
  });
});

describe('ochrona wydajności (FPS)', () => {
  const fpsCfg = () => ({ fps: clone(data.balance.civilianTraffic.fps) });
  const feed = (gov, fps, seconds) => {
    let last = null;
    for (let t = 0; t < seconds * fps; t++) last = gov.sample(1000 / fps) ?? last;
    return last;
  };

  it('niski FPS zmniejsza limit, wysoki go odbudowuje', () => {
    const gov = new FpsGovernor(fpsCfg(), 60);
    const low = feed(gov, 30, 2.5);
    expect(low.reason).toBe('lowFps');
    expect(gov.limit).toBeLessThan(60);
    const reduced = gov.limit;
    feed(gov, 60, 4.5);
    expect(gov.limit).toBeGreaterThan(reduced);
  });

  it('krytycznie niski FPS wyłącza ruch do resetu', () => {
    const gov = new FpsGovernor(fpsCfg(), 60);
    expect(feed(gov, 10, 2.5)).toMatchObject({ limit: 0, reason: 'critical' });
    expect(gov.disabled).toBe(true);
    feed(gov, 60, 5);
    expect(gov.limit).toBe(0);
    gov.reset();
    expect(gov.limit).toBe(60);
  });

  it('długo niski FPS przy minimalnym limicie też wyłącza ruch', () => {
    const gov = new FpsGovernor(fpsCfg(), 60);
    for (let i = 0; i < 20 && !gov.disabled; i++) feed(gov, 30, 2.5);
    expect(gov.disabled).toBe(true);
  });

  it('ignoruje skoki klatek (zakładka w tle)', () => {
    const gov = new FpsGovernor(fpsCfg(), 60);
    expect(gov.sample(5000)).toBeNull();
    expect(gov.limit).toBe(60);
  });

  it('ruch cywilny zdejmuje auta przy spadku FPS i zgłasza to na szynie', async () => {
    const w = build({ period: 'eveningRush' });
    const events = [];
    w.civ.bus = { emit: (name, payload) => events.push([name, payload]) };
    await run(w, 20);
    expect(w.civ.activeCount).toBeGreaterThan(5);
    for (let i = 0; i < 80; i++) w.civ.update(1000 / 10, 0); // 10 FPS przez ~8 s
    expect(w.civ.activeCount).toBe(0);
    expect(events.at(-1)[0]).toBe('traffic:civilian-throttled');
    expect(events.at(-1)[1].limit).toBe(0);
  });
});

describe('konfiguracja', () => {
  it('balance.civilianTraffic przechodzi walidację', () => {
    expect(validateCivilianTraffic(data.balance.civilianTraffic)).toEqual([]);
  });

  it('walidacja wykrywa złe parametry', () => {
    const bad = clone(data.balance.civilianTraffic);
    bad.yield.stopRadiusTiles = bad.yield.radiusTiles;
    bad.fps.lowFps = bad.fps.criticalFps;
    expect(validateCivilianTraffic(bad).length).toBe(2);
    expect(validateCivilianTraffic(undefined)).toHaveLength(1);
  });
});
