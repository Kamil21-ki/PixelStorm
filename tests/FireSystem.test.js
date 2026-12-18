import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/core/seededRng.js';
import { FireSystem } from '../src/systems/FireSystem.js';
import { asciiMap } from './support/asciiMap.js';
import { balance, incidentData, setupSystems } from './support/incidentSetup.js';

const FIRE = { ...balance.fire };
const TICK_MS = FIRE.tickSec * 1000;

// Mapa z pożarem w (0, 0); fire: nadpisania balansu pożarów.
function setup(rows, { fire = {}, seed = 1, severity = 2 } = {}) {
  const map = asciiMap(rows);
  const data = structuredClone(incidentData);
  data.templates.officeFire.severity = { min: severity, max: severity };
  data.templates.officeFire.hiddenAttributes = [];
  const sys = setupSystems(map, { rng: () => 0.5, data });
  const fires = new FireSystem({
    map,
    bus: sys.bus,
    clock: sys.clock,
    incidents: sys.incidents,
    balance: { ...FIRE, ...fire },
    rng: createSeededRng(seed),
  });
  const start = (pos = { x: 0, y: 0 }) => {
    return sys.incidents.spawn({ templateId: 'officeFire', position: pos });
  };
  const ticks = (n) => {
    for (let i = 0; i < n; i++) fires.update(TICK_MS);
  };
  return { ...sys, fires, start, ticks, map };
}

const BLOCKS = ['BBBBBBBBBB', 'BBBBBBBBBB', 'BBBBBBBBBB'];
const burning = (fires) => fires.burningTiles().map((t) => `${t.x},${t.y}:${t.intensity}`);

describe('FireSystem: rozprzestrzenianie', () => {
  it('zapala kafel zgłoszenia z intensywnością zależną od powagi', () => {
    const { fires, start } = setup(BLOCKS, { severity: 3 });
    start();
    expect(fires.intensityAt(0, 0)).toBe(FIRE.initialIntensityBySeverity[2]);
  });

  it('jest deterministyczny dla tego samego ziarna i różny dla innego', () => {
    const run = (seed) => {
      const t = setup(BLOCKS, { seed });
      t.start();
      t.ticks(15);
      return burning(t.fires);
    };
    expect(run(7)).toEqual(run(7));
    expect(run(7)).not.toEqual(run(8));
  });

  it('szybkość rozprzestrzeniania przy zadanym ziarnie (regresja)', () => {
    const t = setup(BLOCKS, { seed: 42 });
    t.start();
    const counts = [];
    for (let i = 0; i < 4; i++) {
      t.ticks(5);
      counts.push(t.fires.burningTiles().length);
    }
    expect(counts).toEqual([1, 6, 10, 18]);
    expect(counts.at(-1)).toBeGreaterThan(counts[0]);
  });

  it('wolniej niszczy budynki o niskiej palności', () => {
    const count = (ch) => {
      const t = setup([ch.repeat(12), ch.repeat(12)], { seed: 3 });
      t.start();
      t.ticks(20);
      return t.fires.burningTiles().length;
    };
    expect(count('B')).toBeGreaterThan(count('1'));
  });

  it('nie rozprzestrzenia się przez rzekę', () => {
    const t = setup(['Bww.BBB'], { fire: { baseSpreadChance: 1, growChance: 1 } });
    t.start();
    t.ticks(30);
    expect(t.fires.intensityAt(4, 0)).toBe(0);
    expect(t.fires.burningTiles()).toHaveLength(1);
  });

  it('nie rozprzestrzenia się przez drogę szerszą niż 1 kafel', () => {
    const t = setup(['BssB'], { fire: { baseSpreadChance: 1, growChance: 1 } });
    t.start();
    t.ticks(30);
    expect(t.fires.intensityAt(3, 0)).toBe(0);
  });

  it('przeskakuje przez drogę o szerokości 1 kafla', () => {
    const t = setup(['BsB'], { fire: { baseSpreadChance: 1, roadJumpFactor: 1, growChance: 1 } });
    t.start();
    t.ticks(5);
    expect(t.fires.intensityAt(2, 0)).toBeGreaterThan(0);
  });

  it('przeskok przez drogę emituje fire:spread', () => {
    const t = setup(['BsB'], { fire: { baseSpreadChance: 1, roadJumpFactor: 1 } });
    const inc = t.start();
    t.ticks(5);
    const spread = t.events.filter(([n]) => n === 'fire:spread').map(([, p]) => p);
    expect(spread[0]).toMatchObject({
      incidentId: inc.id,
      from: { x: 0, y: 0 },
      to: { x: 2, y: 0 },
    });
  });
});

describe('FireSystem: gaszenie', () => {
  const hot = { baseSpreadChance: 0, growChance: 0 };

  it('suppress obniża intensywność i gasi kafel (bez ponownego rozprzestrzeniania)', () => {
    const t = setup(['BBB'], { fire: { ...hot, initialIntensityBySeverity: [3, 3, 3, 3, 3] } });
    const inc = t.start();
    expect(t.fires.intensityAt(0, 0)).toBe(3);
    t.fires.suppress(inc.id, 2);
    expect(t.fires.intensityAt(0, 0)).toBe(1);
    t.fires.suppress(inc.id, 1);
    expect(t.fires.isBurning(inc.id)).toBe(false);
    t.ticks(10);
    expect(t.fires.burningTiles()).toEqual([]);
    expect(t.events.filter(([n]) => n === 'fire:intensity').at(-1)[1]).toMatchObject({
      intensity: 0,
      previous: 1,
    });
  });

  it('obniżanie zaczyna od najsilniejszych kafli', () => {
    const t = setup(['BBB'], { fire: { baseSpreadChance: 0, growChance: 0 } });
    const inc = t.start();
    t.fires.ignite(1, 0, inc.id, 3);
    t.fires.suppress(inc.id, 1);
    expect(t.fires.intensityAt(1, 0)).toBe(2);
    expect(t.fires.intensityAt(0, 0)).toBe(FIRE.initialIntensityBySeverity[1]);
  });

  it('jednostki straży na miejscu gaszą ogień, a zgłoszenie zamyka się dopiero po zgaszeniu', () => {
    const t = setup(['BBBB'], {
      fire: { baseSpreadChance: 0, growChance: 0, initialIntensityBySeverity: [3, 3, 3, 3, 3] },
    });
    const inc = t.start();
    inc.assignUnit('fire-1', 'fire');
    inc.unitArrived('fire-1');
    // Czas na miejscu wystarcza do zamknięcia, ale ogień jeszcze płonie.
    t.incidents.update(1000 * (t.incidents.balance.onSceneResolveSec + 1));
    expect(inc.isClosed).toBe(false);
    for (let i = 0; i < 40 && t.fires.isBurning(inc.id); i++) t.ticks(1);
    expect(t.fires.isBurning(inc.id)).toBe(false);
    t.incidents.update(TICK_MS);
    expect(inc.outcome).toBe('success');
  });

  it('zamknięcie zgłoszenia gasi jego pożar', () => {
    const t = setup(['BBB'], { fire: { baseSpreadChance: 1, growChance: 0 } });
    const inc = t.start();
    t.ticks(3);
    t.incidents.close(inc, 'timeout');
    expect(t.fires.burningTiles()).toEqual([]);
  });
});

describe('FireSystem: liczniki strat', () => {
  it('zagrożone osoby i straty rosną z intensywnością', () => {
    const t = setup(['BBB'], { fire: { baseSpreadChance: 0, growChance: 0 } });
    const inc = t.start();
    t.ticks(5);
    const low = inc.peopleAtRisk;
    expect(low).toBeGreaterThan(0);
    expect(inc.infrastructureLoss).toBeGreaterThan(0);
    t.fires.setIntensity(t.fires.fires.get('0,0'), 3);
    const before = inc.peopleAtRisk;
    t.ticks(1);
    expect(inc.peopleAtRisk - before).toBeGreaterThan(low / 5);
  });
});
