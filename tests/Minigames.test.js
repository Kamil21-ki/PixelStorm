import { describe, expect, it } from 'vitest';
import { GameClock } from '../src/core/GameClock.js';
import { createSeededRng } from '../src/core/seededRng.js';
import { MinigameRun, validateDuration } from '../src/minigames/MinigameRun.js';
import { FireSystem } from '../src/systems/FireSystem.js';
import { MinigameManager } from '../src/systems/MinigameManager.js';
import { SlowMotion } from '../src/systems/SlowMotion.js';
import { asciiMap } from './support/asciiMap.js';
import { balance, incidentData, setupSystems } from './support/incidentSetup.js';

const mg = balance.minigames;
const names = (events, name) => events.filter(([n]) => n === name).map(([, p]) => p);

describe('SlowMotion: skalowanie czasu', () => {
  function setup() {
    const events = [];
    const clock = new GameClock({ bus: { emit: (n, p) => events.push([n, p]) } });
    return { clock, events, slow: new SlowMotion({ clock, balance }) };
  }

  it('wejście płynnie obniża timeScale do slowMotionScale i emituje clock:timescale', () => {
    const { clock, events, slow } = setup();
    slow.enter();
    slow.update(mg.slowMotionTweenMs / 2);
    expect(clock.timeScale).toBeLessThan(1);
    expect(clock.timeScale).toBeGreaterThan(balance.slowMotionScale);
    slow.update(mg.slowMotionTweenMs);
    expect(clock.timeScale).toBe(balance.slowMotionScale);
    expect(slow.isTweening).toBe(false);
    expect(events.length).toBeGreaterThan(1);
    expect(events.every(([n]) => n === 'clock:timescale')).toBe(true);
    expect(events.at(-1)[1]).toMatchObject({ scale: balance.slowMotionScale });
  });

  it('skala maleje monotonicznie podczas wejścia', () => {
    const { clock, slow } = setup();
    slow.enter();
    let last = clock.timeScale;
    for (let i = 0; i < 40; i++) {
      slow.update(mg.slowMotionTweenMs / 30);
      expect(clock.timeScale).toBeLessThanOrEqual(last);
      last = clock.timeScale;
    }
  });

  it('wyjście przywraca 1, także z przerwanego wejścia', () => {
    const { clock, slow } = setup();
    slow.enter();
    slow.update(mg.slowMotionTweenMs / 3);
    slow.exit();
    slow.update(mg.slowMotionTweenMs * 2);
    expect(clock.timeScale).toBe(1);
  });

  it('reset przywraca 1 natychmiast', () => {
    const { clock, slow } = setup();
    slow.enter();
    slow.update(mg.slowMotionTweenMs);
    slow.reset();
    expect(clock.timeScale).toBe(1);
  });
});

describe('MinigameRun: agregacja wyniku', () => {
  const run = (over = {}) =>
    new MinigameRun({
      type: 'dummy',
      incidentId: 'inc-1',
      durationSec: 20,
      penalties: mg.penalties,
      ...over,
    });

  it('zwycięstwo: success, score domyślnie 1, timeUsed z timera', () => {
    const r = run();
    r.tick(3500);
    const out = r.complete({ success: true, effects: { fireSuppress: 2 } });
    expect(out).toMatchObject({
      success: true,
      score: 1,
      timeUsed: 3.5,
      penalties: [],
      effects: { fireSuppress: 2 },
      reason: 'completed',
    });
  });

  it('sumuje kary i ogranicza score do 0-1', () => {
    const r = run();
    r.addPenalty('wrong-tile', 5);
    r.addPenalty('wrong-tile', 7);
    const out = r.complete({ success: false, score: 4 });
    expect(out.penalties).toEqual([
      { id: 'wrong-tile', points: 5 },
      { id: 'wrong-tile', points: 7 },
    ]);
    expect(out.penaltyTotal).toBe(12);
    expect(out.score).toBe(1);
  });

  it('upływ czasu: porażka z karą timeout i wynikiem częściowym', () => {
    const r = run();
    r.setPartial({ score: 0.4, effects: { fireSuppress: 1 } });
    expect(r.tick(19_000)).toBeNull();
    const out = r.tick(5000);
    expect(out).toMatchObject({ success: false, score: 0.4, timeUsed: 20, reason: 'timeout' });
    expect(out.penalties).toEqual([{ id: 'timeout', points: mg.penalties.timeout }]);
    expect(out.effects).toEqual({ fireSuppress: 1 });
  });

  it('Esc: porażka z karą abort, bez zasług częściowych', () => {
    const r = run();
    r.setPartial({ score: 0.9, effects: { fireSuppress: 3 } });
    const out = r.abort();
    expect(out).toMatchObject({ success: false, score: 0, reason: 'aborted' });
    expect(out.penalties).toEqual([{ id: 'aborted', points: mg.penalties.abort }]);
    expect(out.effects).toEqual({ outcome: 'failed' });
  });

  it('wynik powstaje jednorazowo', () => {
    const r = run();
    expect(r.complete({ success: true })).not.toBeNull();
    expect(r.abort()).toBeNull();
    expect(r.tick(99_000)).toBeNull();
  });

  it('czas minigry musi mieścić się w balance.minigameDurationSec', () => {
    const limits = balance.minigameDurationSec;
    expect(validateDuration('dummy', limits.min, limits)).toBe(limits.min);
    expect(() => validateDuration('dummy', limits.max + 1, limits)).toThrow(/poza zakresem/);
    expect(() => validateDuration('dummy', limits.min - 1, limits)).toThrow();
  });

  it('wszystkie minigry z balansu mieszczą się w limicie czasu', () => {
    for (const [type, cfg] of Object.entries(mg.types)) {
      expect(() =>
        validateDuration(type, cfg.durationSec, balance.minigameDurationSec),
      ).not.toThrow();
    }
  });
});

describe('MinigameManager', () => {
  const fireBalance = { ...balance.fire, baseSpreadChance: 0, growChance: 0 };
  // Testy frameworku używają atrapy; minigry właściwe mają własne testy.
  const managerBalance = structuredClone(balance);
  managerBalance.minigames.types.dummy.autoLaunch = true;
  managerBalance.minigames.types.firefight.autoLaunch = false;

  function setup({ service = 'fire', template = 'officeFire', intensity = 3 } = {}) {
    const map = asciiMap(['BBB']);
    const data = structuredClone(incidentData);
    data.templates[template].hiddenAttributes = [
      { id: 'a1', name: 'Atrybut', chance: 1, addsService: 'ambulance' },
    ];
    const sys = setupSystems(map, { rng: () => 0.5, data });
    const fire = new FireSystem({
      map,
      bus: sys.bus,
      clock: sys.clock,
      incidents: sys.incidents,
      balance: {
        ...fireBalance,
        initialIntensityBySeverity: [intensity, intensity, intensity, intensity, intensity],
      },
      rng: createSeededRng(1),
    });
    const slowMotion = new SlowMotion({ clock: sys.clock, balance });
    const opened = [];
    const closed = [];
    const fleet = { get: (id) => (id.startsWith('unit') ? { id, service } : null) };
    const manager = new MinigameManager({
      bus: sys.bus,
      incidents: sys.incidents,
      fleet,
      fire,
      slowMotion,
      balance: managerBalance,
      launcher: {
        open: (type, params) => opened.push([type, params]),
        close: (t) => closed.push(t),
      },
    });
    const inc = sys.incidents.spawn({ templateId: template, position: { x: 0, y: 0 } });
    // Jak w grze: jednostka przypisana i na miejscu (stan onScene), potem zdarzenie.
    const arrive = (unitId = 'unit-1', incidentId = inc.id) => {
      const target = sys.incidents.get(incidentId);
      if (target && !target.isClosed) {
        target.assignUnit(unitId, service);
        target.unitArrived(unitId);
      }
      sys.bus.emit('unit:arrived', { unitId, incidentId });
    };
    return { ...sys, fire, slowMotion, manager, opened, closed, inc, arrive };
  }

  it('po unit:arrived otwiera pasującą minigrę, zwalnia czas i emituje minigame:start', () => {
    const t = setup();
    t.arrive();
    expect(t.opened).toHaveLength(1);
    expect(t.opened[0][0]).toBe('dummy');
    expect(t.opened[0][1]).toMatchObject({
      incidentId: t.inc.id,
      unitId: 'unit-1',
      durationSec: mg.types.dummy.durationSec,
    });
    expect(names(t.events, 'minigame:start')).toEqual([
      {
        type: 'dummy',
        incidentId: t.inc.id,
        unitId: 'unit-1',
        durationSec: mg.types.dummy.durationSec,
      },
    ]);
    t.manager.update(mg.slowMotionTweenMs * 2);
    expect(t.clock.timeScale).toBe(balance.slowMotionScale);
    expect(t.manager.isActive).toBe(true);
  });

  it('ignoruje przyjazd bez zgłoszenia, do zamkniętego zgłoszenia i bez pasującej minigry', () => {
    const t = setup();
    t.arrive('unit-1', null);
    t.arrive('unit-1', 'inc-999');
    t.arrive('nieznany');
    t.incidents.close(t.inc, 'failed');
    t.arrive();
    expect(t.opened).toEqual([]);
  });

  it('sukces: koniec minigry przywraca czas i zamyka zgłoszenie jako opanowane', () => {
    const t = setup();
    t.arrive();
    t.manager.update(mg.slowMotionTweenMs);
    const res = t.opened[0][1].control.complete({ success: true, score: 0.8 });
    expect(res).toMatchObject({ success: true, score: 0.8, applied: { outcome: 'success' } });
    expect(t.inc.state).toBe('resolved');
    expect(t.manager.isActive).toBe(false);
    t.manager.update(mg.slowMotionTweenMs);
    expect(t.clock.timeScale).toBe(1);
    const [end] = names(t.events, 'minigame:end');
    expect(end).toMatchObject({
      type: 'dummy',
      incidentId: t.inc.id,
      unitId: 'unit-1',
      score: 0.8,
    });
    expect(end.result.success).toBe(true);
  });

  it('porażka: zgłoszenie kończy się jako failed', () => {
    const t = setup();
    t.arrive();
    t.opened[0][1].control.complete({ success: false });
    expect(t.inc.state).toBe('failed');
    expect(t.inc.outcome).toBe('failed');
  });

  it('effects: obniża ogień, ujawnia atrybuty, a outcome null zostawia zgłoszenie otwarte', () => {
    const t = setup({ intensity: 3 });
    t.arrive();
    const res = t.opened[0][1].control.complete({
      success: true,
      effects: { fireSuppress: 2, revealAttributes: ['a1', 'nieistniejacy'], outcome: null },
    });
    expect(res.applied).toEqual({
      outcome: null,
      suppressed: 2,
      boosted: 0,
      peopleSaved: 0,
      revealed: ['a1'],
    });
    expect(t.fire.intensityAt(0, 0)).toBe(1);
    expect(t.inc.hiddenAttributes[0].revealed).toBe(true);
    expect(t.inc.isClosed).toBe(false);
    expect(names(t.events, 'incident:attribute-revealed')).toEqual([
      { id: t.inc.id, attributeId: 'a1', source: 'dummy' },
    ]);
  });

  it('Esc (abort): porażka z karą, zgłoszenie failed, czas wraca do normy', () => {
    const t = setup();
    t.arrive();
    t.manager.update(mg.slowMotionTweenMs);
    const res = t.manager.abort();
    expect(res).toMatchObject({ success: false, score: 0, reason: 'aborted' });
    expect(res.penalties).toEqual([{ id: 'aborted', points: mg.penalties.abort }]);
    expect(t.inc.state).toBe('failed');
    t.manager.update(mg.slowMotionTweenMs);
    expect(t.clock.timeScale).toBe(1);
  });

  it('timeout: porażka z karą po upływie czasu minigry', () => {
    const t = setup();
    t.arrive();
    const { durationSec } = mg.types.dummy;
    expect(t.manager.tick((durationSec - 1) * 1000)).toBeNull();
    const res = t.manager.tick(2000);
    expect(res).toMatchObject({ success: false, reason: 'timeout', timeUsed: durationSec });
    expect(t.inc.state).toBe('failed');
  });

  it('w trakcie minigry zgłoszenie nie zamyka się samo po czasie na miejscu', () => {
    const t = setup();
    t.fire.suppress(t.inc.id, 3); // ogień zgaszony - bez minigry zamknęłoby się samo
    t.arrive();
    t.incidents.update((balance.incidents.onSceneResolveSec + 5) * 1000);
    expect(t.inc.isClosed).toBe(false);
    t.manager.complete({ success: true, effects: { outcome: null } });
    t.incidents.update(1000);
    expect(t.inc.state).toBe('resolved');
  });

  it('kolejne przyjazdy czekają w kolejce; zamknięte zgłoszenia są pomijane', () => {
    const t = setup();
    const second = t.incidents.spawn({ templateId: 'officeFire', position: { x: 1, y: 0 } });
    const third = t.incidents.spawn({ templateId: 'officeFire', position: { x: 2, y: 0 } });
    t.arrive('unit-1', t.inc.id);
    t.arrive('unit-2', second.id);
    t.arrive('unit-3', third.id);
    expect(t.opened).toHaveLength(1);
    t.incidents.close(second, 'failed');
    t.manager.complete({ success: true });
    expect(t.opened).toHaveLength(2);
    expect(t.opened[1][1].incidentId).toBe(third.id);
  });

  it('start wprost (panel debug) bez zgłoszenia działa i nie zmienia zgłoszeń', () => {
    const t = setup();
    t.manager.start({ type: 'dummy' });
    const res = t.manager.complete({ success: true });
    expect(res.applied).toEqual({
      outcome: null,
      suppressed: 0,
      boosted: 0,
      peopleSaved: 0,
      revealed: [],
    });
    expect(t.inc.isClosed).toBe(false);
    expect(() => t.manager.start({ type: 'brak' })).toThrow(/nieznana minigra/);
  });

  it('start przy aktywnej minigrze jest odrzucany', () => {
    const t = setup();
    t.manager.start({ type: 'dummy' });
    expect(t.manager.start({ type: 'dummy' })).toBeNull();
    expect(t.opened).toHaveLength(1);
  });

  it('destroy zamyka scenę i przywraca czas', () => {
    const t = setup();
    t.arrive();
    t.manager.update(mg.slowMotionTweenMs);
    t.manager.destroy();
    expect(t.closed).toEqual(['dummy']);
    expect(t.clock.timeScale).toBe(1);
  });
});
