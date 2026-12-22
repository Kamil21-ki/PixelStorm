import { describe, expect, it } from 'vitest';
import { applyShiftState, captureShiftState } from '../src/systems/ShiftSnapshot.js';
import {
  assessRisk,
  buildRiskAreas,
  rankRisk,
  riskNoise,
  shiftHour,
  validateRiskModel,
} from '../src/systems/RiskModel.js';
import { aggregateEffects } from '../src/systems/Upgrades.js';
import { buildWorld, flush, gameData } from './support/shiftHarness.js';

const BASE = (await gameData()).data.balance.riskModel;
const cfg = (over = {}) => ({ ...structuredClone(BASE), ...over });
// Bez losowego komponentu: kolejność wynika wyłącznie z cech.
const calm = cfg({ noiseAmplitude: 0 });

// Mapa 24x8 = trzy kwartały 8x8: A (stare, palne mieszkania), B (nowe biura), C (publiczne).
function fakeMap() {
  const kinds = ['residential', 'office', 'public'];
  const flammability = [0.9, 0.2, 0.3];
  const districts = [
    { id: 'old', name: 'Stare Miasto' },
    { id: 'biz', name: 'Centrum biurowe' },
    { id: 'pub', name: 'Dzielnica publiczna' },
  ];
  return {
    width: 24,
    height: 8,
    getRoad: (x, y) => (y === 7 ? { roadType: 'street', speedFactor: 1 } : null),
    getBuilding: (x, y) => {
      if (x < 0 || y < 0 || x >= 24 || y >= 8 || y === 7 || (x + y) % 2) return null;
      const i = Math.floor(x / 8);
      return { kind: kinds[i], flammability: flammability[i] };
    },
    districtAt: (x) => districts[Math.floor(x / 8)],
  };
}

const ctxAt = (over = {}) => ({
  timeSec: 0,
  startHour: 20,
  weather: { rain: false, fog: false },
  history: [],
  sensors: [],
  patrols: new Map(),
  ...over,
});

const areas = buildRiskAreas(fakeMap(), BASE);
const ids = areas.map((a) => a.id);
const scoreOf = (list, id) => list.find((r) => r.areaId === id).score;

describe('kwartały miasta', () => {
  it('dzieli mapę na kwartały z nazwą dzielnicy i etykietą', () => {
    expect(areas).toHaveLength(3);
    expect(areas[0]).toMatchObject({ districtId: 'old', dominantKind: 'residential' });
    expect(areas[0].name).toBe('Stare Miasto, kwartał A1');
    expect(areas[1].name).toBe('Centrum biurowe, kwartał B1');
    expect(areas[0].buildingFactor).toBeGreaterThan(areas[1].buildingFactor);
  });
});

describe('ranking ryzyka (zadane dane)', () => {
  it('bez zdarzeń wygrywa stara, palna zabudowa, a uzasadnienie jest po polsku', () => {
    const top = rankRisk(assessRisk(areas, ctxAt(), calm), 3);
    expect(top.map((r) => r.areaId)).toEqual([ids[0], ids[2], ids[1]]);
    expect(top[0].reasons.join(' ')).toMatch(/zabudowa/);
  });

  it('żółty czujnik IoT wynosi kwartał na szczyt i trafia do uzasadnienia', () => {
    const sensors = [
      { id: 's1', name: 'Czujnik gazu — hala A', tile: { x: 10, y: 2 }, state: 'yellow' },
    ];
    const top = rankRisk(assessRisk(areas, ctxAt({ sensors }), calm), 3);
    expect(top[0].areaId).toBe(ids[1]);
    expect(top[0].reasons[0]).toContain('Czujnik gazu');
    expect(top[0].reasons[0]).toContain('ostrzegawczym');
  });

  it('świeża historia zgłoszeń podnosi ryzyko, a z czasem zanika', () => {
    const history = [
      { x: 18, y: 2, atSec: 100 },
      { x: 19, y: 2, atSec: 110 },
    ];
    const fresh = assessRisk(areas, ctxAt({ history, timeSec: 120 }), calm);
    const old = assessRisk(areas, ctxAt({ history, timeSec: 120 + 900 }), calm);
    expect(rankRisk(fresh, 1)[0].areaId).toBe(ids[2]);
    expect(scoreOf(old, ids[2])).toBeLessThan(scoreOf(fresh, ids[2]));
    expect(rankRisk(fresh, 3)[0].reasons.join(' ')).toMatch(/2 zgł\./);
  });

  it('deszcz i mgła podnoszą ryzyko, zwłaszcza w kwartałach z drogami', () => {
    const dry = assessRisk(areas, ctxAt(), calm);
    const fog = assessRisk(areas, ctxAt({ weather: { rain: false, fog: true } }), calm);
    for (const id of ids) expect(scoreOf(fog, id)).toBeGreaterThan(scoreOf(dry, id));
  });

  it('godzina dyżuru zmienia profil: biura w dzień, mieszkania wieczorem', () => {
    const noon = assessRisk(areas, ctxAt({ startHour: 12 }), calm);
    const night = assessRisk(areas, ctxAt({ startHour: 23 }), calm);
    expect(scoreOf(noon, ids[1])).toBeGreaterThan(scoreOf(night, ids[1]));
    expect(scoreOf(night, ids[0])).toBeGreaterThan(scoreOf(noon, ids[0]));
    expect(shiftHour(BASE, 23, 1200)).toBeCloseTo(1, 5);
  });
});

describe('wpływ patrolu', () => {
  it('patrol obniża ryzyko kwartału o riskReduction i zdejmuje go ze szczytu', () => {
    const before = assessRisk(areas, ctxAt(), calm);
    const after = assessRisk(areas, ctxAt({ patrols: new Map([[ids[0], true]]) }), calm);
    expect(scoreOf(after, ids[0])).toBeCloseTo(
      scoreOf(before, ids[0]) * (1 - BASE.patrol.riskReduction),
      6,
    );
    expect(scoreOf(after, ids[1])).toBe(scoreOf(before, ids[1]));
    expect(rankRisk(before, 1)[0].areaId).toBe(ids[0]);
    expect(rankRisk(after, 1)[0].areaId).not.toBe(ids[0]);
  });
});

describe('determinizm i dokładność', () => {
  it('to samo ziarno daje ten sam wynik, inne ziarno inny szum', () => {
    const run = (seed) => assessRisk(areas, ctxAt({ timeSec: 40 }), BASE, { seed });
    expect(run(7)).toEqual(run(7));
    expect(run(7).map((r) => r.score)).not.toEqual(run(8).map((r) => r.score));
    expect(riskNoise(1, 0, 3)).toBe(riskNoise(1, 0, 3));
  });

  it('szum jest ograniczony, odświeża się co refreshSec i nie zależy od kolejności wywołań', () => {
    for (let e = 0; e < 50; e++) expect(Math.abs(riskNoise(5, 2, e))).toBeLessThanOrEqual(1);
    const a = assessRisk(areas, ctxAt({ timeSec: 0 }), BASE, { seed: 3 });
    const sameEpoch = assessRisk(areas, ctxAt({ timeSec: BASE.refreshSec - 1 }), BASE, { seed: 3 });
    const next = assessRisk(areas, ctxAt({ timeSec: BASE.refreshSec }), BASE, { seed: 3 });
    expect(sameEpoch.map((r) => r.score)).toEqual(a.map((r) => r.score));
    expect(next.map((r) => r.score)).not.toEqual(a.map((r) => r.score));
  });

  it('ulepszenie dokładności zbliża wynik do modelu bez szumu', () => {
    const truth = assessRisk(areas, ctxAt(), calm);
    const err = (accuracyPct) => {
      let sum = 0;
      for (let e = 0; e < 40; e++) {
        const noisy = assessRisk(areas, ctxAt({ timeSec: e * BASE.refreshSec }), BASE, {
          seed: 11,
          accuracyPct,
        });
        noisy.forEach((r, i) => (sum += Math.abs(r.score - truth[i].score)));
      }
      return sum;
    };
    expect(err(40)).toBeLessThan(err(0));
    expect(err(80)).toBeLessThan(err(40));
  });
});

describe('dane', () => {
  it('balance.riskModel przechodzi walidację, błędne wartości są zgłaszane', () => {
    expect(validateRiskModel(BASE)).toEqual([]);
    expect(validateRiskModel(cfg({ weights: { history: -1 } })).length).toBeGreaterThan(0);
    expect(validateRiskModel(cfg({ blockTiles: 0 })).length).toBeGreaterThan(0);
  });

  it('ulepszenia Analityka AI sumują dokładność', async () => {
    const { data } = await gameData();
    const total = aggregateEffects(data.upgrades, ['ext-analyst-1', 'ext-analyst-2']);
    expect(total.analystAccuracyPct).toBe(80);
    expect(aggregateEffects(data.upgrades, []).analystAccuracyPct).toBe(0);
  });
});

// --- AnalystSystem w prawdziwym świecie dyżuru ---
const SHIFT = '02';

async function patrolWorld() {
  const env = await buildWorld(SHIFT);
  const { world } = env;
  const top = world.analyst.ranking();
  // Kwartał blisko bazy radiowozów, żeby test był krótki.
  const area = world.analyst.areas
    .map((a) => ({ a, d: Math.hypot(a.center.x - 0, a.center.y - 0) }))
    .sort((x, y) => x.d - y.d)[0].a;
  return { ...env, top, area };
}

async function runUntil(world, cond, maxSteps = 6000) {
  for (let i = 0; i < maxSteps && !cond(); i++) {
    world.step(100);
    if (i % 5 === 0) await flush();
  }
}

describe('Analityk AI w świecie dyżuru', () => {
  it('zwraca top 3 z uzasadnieniami i jest deterministyczny', async () => {
    const a = await buildWorld(SHIFT);
    const b = await buildWorld(SHIFT);
    const ra = a.world.analyst.ranking();
    expect(ra).toHaveLength(3);
    expect(ra.every((r) => r.reasons.length > 0)).toBe(true);
    expect(ra).toEqual(b.world.analyst.ranking());
  });

  it('patrol dojeżdża, obniża ryzyko, a zgłoszenie w kwartale jest wykryte od razu', async () => {
    const { world, area } = await patrolWorld();
    const before = world.analyst.assess().find((r) => r.areaId === area.id).raw;
    const sent = await world.analyst.sendPatrol(area.id);
    expect(sent.ok).toBe(true);
    await runUntil(world, () => world.analyst.activePatrol(area.id));
    expect(world.analyst.activePatrol(area.id)).toBeTruthy();
    const during = world.analyst.assess().find((r) => r.areaId === area.id);
    expect(during.raw).toBeLessThan(before);
    expect(during.patrolled).toBe(true);

    // Zgłoszenie w patrolowanym kwartale kontra takie samo poza nim.
    const covered = world.incidents.spawn({
      templateId: 'trafficCollision',
      position: area.center,
    });
    const limit = world.data.incidents.templates.trafficCollision.timeLimitSec;
    expect(covered.state).toBe('detected');
    expect(covered.timeLimitSec).toBeCloseTo(
      limit * world.analyst.cfg.patrol.timeLimitMultiplier,
      6,
    );
    const other = world.analyst.areas.find((a) => a.id !== area.id);
    const plain = world.incidents.spawn({ templateId: 'trafficCollision', position: other.center });
    expect(plain.timeLimitSec).toBe(limit);
    expect(plain.state).not.toBe('detected');
    expect(world.analyst.stats.coveredIncidents).toBe(1);
  });

  it('fałszywe ostrzeżenie kosztuje czas jednostki, trafne nie jest liczone jako stracone', async () => {
    const { world, area } = await patrolWorld();
    await world.analyst.sendPatrol(area.id);
    await runUntil(
      world,
      () => world.analyst.stats.falses > 0 && world.analyst.patrols.length === 0,
    );
    const s = world.analyst.stats;
    expect(s.falses).toBe(1);
    expect(s.hits).toBe(0);
    expect(s.wastedUnitSec).toBeGreaterThan(world.analyst.cfg.patrol.stationSec);
    expect(s.wastedUnitSec).toBe(s.unitSec);
  });

  it('odmawia, gdy brak wolnego radiowozu albo kwartał ma już patrol', async () => {
    const { world, area } = await patrolWorld();
    expect((await world.analyst.sendPatrol('nie-ma')).reason).toBe('unknownArea');
    expect((await world.analyst.sendPatrol(area.id)).ok).toBe(true);
    expect((await world.analyst.sendPatrol(area.id)).reason).toBe('alreadyPatrolled');
  });

  it('stan patroli przechodzi przez zapis i wczytanie dyżuru', async () => {
    const { world, area } = await patrolWorld();
    await world.analyst.sendPatrol(area.id);
    await runUntil(world, () => world.analyst.activePatrol(area.id));
    const snap = captureShiftState(world);
    expect(snap.analyst.patrols).toHaveLength(1);
    const fresh = await buildWorld(SHIFT);
    applyShiftState(fresh.world, snap);
    expect(fresh.world.analyst.patrols).toEqual(world.analyst.patrols);
    expect(fresh.world.analyst.stats).toEqual(world.analyst.stats);
  });
});

describe('przewaga mierzalna', () => {
  it('patrol w kwartale skraca czas do wykrycia zgłoszenia względem braku patrolu', async () => {
    const withPatrol = await patrolWorld();
    const without = await patrolWorld();
    const { world, area } = withPatrol;
    await world.analyst.sendPatrol(area.id);
    await runUntil(world, () => world.analyst.activePatrol(area.id));
    const a = world.incidents.spawn({ templateId: 'trafficCollision', position: area.center });
    const b = without.world.incidents.spawn({
      templateId: 'trafficCollision',
      position: area.center,
    });
    // Z patrolem zgłoszenie jest od razu "detected" i ma więcej czasu na reakcję.
    expect(a.state).toBe('detected');
    expect(b.state).toBe('reported');
    expect(a.timeLimitSec).toBeGreaterThan(b.timeLimitSec);
  });
});
