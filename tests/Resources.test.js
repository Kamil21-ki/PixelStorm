import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { VEHICLE_STATES, Vehicle } from '../src/entities/Vehicle.js';
import { DISPATCH_ERRORS } from '../src/systems/DispatchSystem.js';
import { MinigameManager } from '../src/systems/MinigameManager.js';
import {
  dispatchBlock,
  fatigueSpeedFactor,
  minigameMultiplier,
  tickResources,
  validateResources,
} from '../src/systems/ResourceLogic.js';
import { aggregateEffects, applyVehicleEffects } from '../src/systems/Upgrades.js';
import { asciiMap } from './support/asciiMap.js';
import {
  FRAME_MS,
  balance,
  depot,
  flush,
  read,
  setupSystems,
  vehicleSpecs,
} from './support/incidentSetup.js';

const cfg = balance.resources;
const catalog = read('../../data/upgrades.json');
const home = { x: 1, y: 1 };
const make = (typeId = 'fireTruck', specs = vehicleSpecs) =>
  new Vehicle({ id: `${typeId}-1`, typeId, spec: specs[typeId], homeTile: home });
const tick = (v, sec, step = 0.5) => {
  const events = [];
  for (let t = 0; t < sec; t += step) events.push(...tickResources(v, step, cfg));
  return events;
};
// Droga 0..20 z samą strażą w bazie na 0.
function lineSetup() {
  const t = setupSystems(asciiMap(['s'.repeat(21)], { depots: [depot('fire', 0, 0, 1)] }));
  t.fleet.resourcesCfg = cfg;
  return t;
}

describe('dane zasobów', () => {
  it('vehicles.json i balance.resources są poprawne', () => {
    expect(validateResources(vehicleSpecs, cfg)).toEqual([]);
  });
  it('typy mają zasoby zależne od służby', () => {
    expect(Object.keys(make('fireTruck').resources)).toEqual(['fuel', 'agent']);
    expect(Object.keys(make('ambulance').resources)).toEqual(['fuel', 'medical']);
    expect(Object.keys(make('policeCar').resources)).toEqual(['fuel']);
  });
});

describe('zużycie', () => {
  it('jazda zużywa paliwo i męczy załogę, ale nie wodę', () => {
    const v = make();
    v.state = VEHICLE_STATES.EN_ROUTE;
    v.path = [{ x: 9, y: 9 }];
    tick(v, 20);
    expect(v.resources.fuel.value).toBeCloseTo(100 - 20 * 0.45, 5);
    expect(v.resources.agent.value).toBe(100);
    expect(v.fatigue).toBeCloseTo(20 * cfg.fatigue.perDriveSec, 5);
  });
  it('akcja zużywa środek gaśniczy i szybciej męczy', () => {
    const v = make();
    v.setOnScene(60);
    tick(v, 5);
    expect(v.resources.agent.value).toBeCloseTo(100 - 5 * 6, 5);
    expect(v.fatigue).toBeCloseTo(5 * cfg.fatigue.perSceneSec, 5);
  });
  it('zasoby nie schodzą poniżej zera, a zmęczenie nie powyżej maksimum', () => {
    const v = make();
    v.setOnScene(1e6);
    tick(v, 500);
    expect(v.resources.agent.value).toBe(0);
    expect(v.fatigue).toBe(cfg.fatigue.max);
  });
  it('niski stan zgłasza ostrzeżenie raz', () => {
    const v = make();
    v.setOnScene(1e6);
    const lows = tick(v, 20).filter((e) => e.type === 'low');
    expect(lows).toEqual([{ type: 'low', resourceId: 'agent' }]);
  });
});

describe('uzupełnianie w bazie', () => {
  it('wolna jednostka uzupełnia zasoby w refillSec i odpoczywa', () => {
    const v = make();
    v.setOnScene(1e6);
    tick(v, 12);
    v.setIdle();
    const events = tick(v, cfg.refillSec + 1);
    expect(v.resources.agent.value).toBe(100);
    expect(v.resources.fuel.value).toBe(100);
    expect(events.filter((e) => e.type === 'refilled')).toHaveLength(1);
    expect(v.refilling).toBe(false);
  });
  it('uzupełnianie trwa: w połowie czasu zasób nie jest pełny', () => {
    const v = make();
    v.resources.agent.value = 0;
    tick(v, cfg.refillSec / 2);
    expect(v.resources.agent.value).toBeCloseTo(50, 0);
    expect(v.refilling).toBe(true);
  });
  it('ulepszenia zwiększają pojemność i przyspieszają uzupełnianie i odpoczynek', () => {
    const effects = aggregateEffects(catalog, [
      'res-capacity-1',
      'res-capacity-2',
      'res-refill-1',
      'res-rest-1',
    ]);
    const specs = applyVehicleEffects(vehicleSpecs, effects);
    const up = make('fireTruck', specs);
    expect(up.resources.agent.capacity).toBe(150);
    expect(up.spec.refillPct).toBe(40);
    const base = make();
    for (const v of [base, up]) {
      v.resources.fuel.value = 0;
      v.fatigue = 50;
    }
    tick(up, 10);
    tick(base, 10);
    // Pełny bak 150 vs 100: ułamek uzupełnienia jest większy dzięki refillPct.
    expect(up.resources.fuel.value / up.resources.fuel.capacity).toBeGreaterThan(
      base.resources.fuel.value / base.resources.fuel.capacity,
    );
    expect(up.fatigue).toBeLessThan(base.fatigue);
  });
});

describe('blokada wysłania', () => {
  it('jednostka poniżej minimum zasobu nie jest gotowa', () => {
    const v = make();
    expect(dispatchBlock(v)).toBeNull();
    v.resources.agent.value = 10;
    expect(dispatchBlock(v)).toMatchObject({ resourceId: 'agent' });
    v.resources.agent.value = 25;
    expect(dispatchBlock(v)).toBeNull();
  });
  it('DispatchSystem odrzuca wysłanie i oznacza opcję jako zablokowaną', async () => {
    const t = lineSetup();
    const unit = t.fleet.get('fireTruck-1');
    const inc = t.incidents.spawn({ templateId: 'officeFire', position: { x: 10, y: 0 } });
    inc.detect();
    unit.resources.agent.value = 10;
    const [fire] = await t.dispatch.getOptions(inc.id);
    expect(fire).toMatchObject({ unitId: unit.id, blocked: 'Woda i środek gaśniczy' });
    const res = await t.dispatch.dispatch(unit.id, inc.id);
    expect(res).toEqual({ ok: false, reason: DISPATCH_ERRORS.LOW_RESOURCES });
    expect(unit.state).toBe(VEHICLE_STATES.IDLE);
    unit.resources.agent.value = 100;
    expect((await t.dispatch.dispatch(unit.id, inc.id)).ok).toBe(true);
  });
});

describe('wpływ zmęczenia', () => {
  it('prędkość maleje liniowo od startAt do maxReduction', () => {
    const f = cfg.fatigue;
    expect(fatigueSpeedFactor(0, cfg)).toBe(1);
    expect(fatigueSpeedFactor(f.speed.startAt, cfg)).toBe(1);
    expect(fatigueSpeedFactor(f.max, cfg)).toBeCloseTo(1 - f.speed.maxReduction, 5);
    expect(fatigueSpeedFactor(65, cfg)).toBeLessThan(1);
  });
  it('zmęczony wóz ma niższą prędkość maksymalną i dłuższe ETA', () => {
    const fresh = make();
    const tired = make();
    tired.fatigue = 100;
    tired.state = VEHICLE_STATES.LOADED; // stoi: bez odpoczynku i zużycia
    tickResources(tired, 0.1, cfg);
    expect(tired.topSpeed).toBeCloseTo(fresh.topSpeed * (1 - cfg.fatigue.speed.maxReduction), 5);
  });
  it('pusty bak spowalnia wóz', () => {
    const v = make();
    v.resources.fuel.value = 0;
    v.state = VEHICLE_STATES.LOADED;
    tickResources(v, 0.1, cfg);
    expect(v.speedModifier).toBeCloseTo(cfg.emptyFuelSpeedFactor, 5);
  });
  it('mnożnik wyniku minigry spada ze zmęczeniem do minMultiplier', () => {
    expect(minigameMultiplier(0, cfg)).toBe(1);
    expect(minigameMultiplier(cfg.fatigue.max, cfg)).toBeCloseTo(
      cfg.fatigue.minigame.minMultiplier,
      5,
    );
  });
  it('MinigameManager skaluje wynik i skutki zmęczoną załogą', () => {
    const unit = { id: 'unit-1', service: 'fire', fatigue: 100 };
    const finalize = (fatigue) => {
      const bus = new EventEmitter();
      const m = new MinigameManager({
        bus,
        incidents: { addResolveGuard() {}, get: () => null },
        fleet: { get: () => ({ ...unit, fatigue }) },
        slowMotion: { enter() {}, exit() {} },
        balance,
        launcher: { open() {}, close() {} },
      });
      m.active = { type: 'dummy', incidentId: null, unitId: unit.id };
      return m.finalize({
        type: 'dummy',
        incidentId: null,
        success: true,
        score: 0.8,
        effects: { peopleSaved: 4, fireSuppress: 2 },
      });
    };
    const rested = finalize(0);
    const exhausted = finalize(100);
    expect(rested.score).toBeCloseTo(0.8, 5);
    expect(exhausted.score).toBeCloseTo(0.8 * cfg.fatigue.minigame.minMultiplier, 5);
    expect(exhausted.effects.peopleSaved).toBe(2);
    expect(exhausted.effects.fireSuppress).toBeCloseTo(1, 5);
  });
});

describe('ciągłe wysyłanie tej samej jednostki', () => {
  it('kolejne akcje bez odpoczynku obniżają skuteczność i prędkość', () => {
    const v = make('fireTruck');
    const multipliers = [];
    const speeds = [];
    for (let run = 0; run < 6; run++) {
      // jazda 40 s, przybycie, 5 s akcji, powrót 40 s; wysłanie natychmiast po powrocie
      v.state = VEHICLE_STATES.EN_ROUTE;
      v.path = [{ x: 9, y: 9 }];
      tick(v, 40);
      v.setOnScene(1e6);
      tick(v, 5);
      v.state = VEHICLE_STATES.RETURNING;
      v.path = [{ x: 9, y: 9 }];
      tick(v, 40);
      v.setIdle();
      tick(v, 5); // krótka przerwa w bazie
      multipliers.push(minigameMultiplier(v.fatigue, cfg));
      speeds.push(v.topSpeed);
    }
    expect(multipliers[5]).toBeLessThan(multipliers[0]);
    expect(speeds[5]).toBeLessThan(speeds[0]);
    expect(multipliers[5]).toBeLessThan(0.8);
  });
});

describe('FleetSystem: pętla wysyłania tej samej jednostki', () => {
  it('kolejne dojazdy są coraz wolniejsze, a zmęczenie i zużycie rosną', async () => {
    const t = lineSetup();
    const unit = t.fleet.get('fireTruck-1');
    const events = [];
    t.bus.on('unit:resource-low', (e) => events.push(e));
    const etas = [];
    let blocked = null;
    for (let run = 0; run < 8; run++) {
      const inc = t.incidents.spawn({ templateId: 'officeFire', position: { x: 16, y: 0 } });
      inc.detect();
      const res = await t.dispatch.dispatch(unit.id, inc.id);
      if (!res.ok) {
        blocked = res.reason; // zasoby się wyczerpały: trzeba czekać na uzupełnienie
        break;
      }
      etas.push(res.etaSec);
      for (let i = 0; i < 100000 && unit.state !== VEHICLE_STATES.IDLE; i++) {
        t.fleet.update(FRAME_MS);
        t.incidents.update(FRAME_MS);
        if (unit.isMoving && !unit.path) await flush(); // trasa powrotna liczona asynchronicznie
      }
    }
    expect(etas.length).toBeGreaterThanOrEqual(2);
    expect(blocked).toBe(DISPATCH_ERRORS.LOW_RESOURCES);
    expect(events.length).toBeGreaterThan(0);
    expect(etas[etas.length - 1]).toBeGreaterThan(etas[0]);
    expect(unit.fatigue).toBeGreaterThan(cfg.fatigue.speed.startAt - 1);
    expect(unit.resources.agent.value).toBeLessThan(100);
  });
});
