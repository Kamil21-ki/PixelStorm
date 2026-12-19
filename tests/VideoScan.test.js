import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/core/seededRng.js';
import { applyMinigameEffects } from '../src/systems/MinigameEffects.js';
import {
  NO_THREAT,
  SCAN_VERDICTS as V,
  buildScene,
  classOfAttribute,
  judgeClassification,
  recommendServices,
  validateVideoScanConfig,
} from '../src/systems/VideoScanLogic.js';
import { VideoScanSession } from '../src/systems/VideoScanSession.js';
import { asciiMap } from './support/asciiMap.js';
import { balance, setupSystems } from './support/incidentSetup.js';

const cfg = balance.minigames.types.videoscan;
const penalties = balance.minigames.penalties;
const ATTRS = [
  { id: 'trappedDriver', name: 'Uwięziony kierowca', addsService: 'ambulance' },
  { id: 'fuelLeak', name: 'Wyciek paliwa', addsService: 'fire' },
];

const makeSession = (seed = 1, attributes = ATTRS) =>
  new VideoScanSession({
    cfg,
    attributes,
    knownServices: ['police'],
    severity: 3,
    rng: createSeededRng(seed),
    penalties,
  });
// Przewija czas, aż pojawią się wszystkie ramki.
const reveal = (s) => s.update(cfg.appearWindowSec.max + 1);

describe('konfiguracja skanera', () => {
  it('jest poprawna, a czas mieści się w limitach minigier', () => {
    expect(() => validateVideoScanConfig(cfg)).not.toThrow();
    expect(cfg.durationSec).toBeGreaterThanOrEqual(balance.minigameDurationSec.min);
    expect(cfg.durationSec).toBeLessThanOrEqual(balance.minigameDurationSec.max);
  });

  it('odrzuca atrybut zmapowany na nieznaną klasę', () => {
    expect(() =>
      validateVideoScanConfig({ ...cfg, attributeClasses: { x: 'nieznana' } }),
    ).toThrow();
  });
});

describe('buildScene', () => {
  const scene = (seed, attributes = ATTRS) =>
    buildScene({ cfg, attributes, severity: 3, rng: createSeededRng(seed) });

  it('jest deterministyczna dla ziarna i różna dla innego', () => {
    expect(scene(5)).toEqual(scene(5));
    expect(scene(5)).not.toEqual(scene(6));
  });

  it('tworzy obiekt dla każdego atrybutu i fałszywe alarmy w zadanym zakresie', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { objects } = scene(seed);
      const real = objects.filter((o) => o.attributeId);
      const decoys = objects.filter((o) => !o.attributeId);
      expect(real.map((o) => o.attributeId).sort()).toEqual(['fuelLeak', 'trappedDriver']);
      expect(decoys.length).toBeGreaterThanOrEqual(cfg.decoys.min);
      expect(decoys.length).toBeLessThanOrEqual(cfg.decoys.max);
      expect(decoys.every((o) => o.trueClass === NO_THREAT && o.lookalike !== NO_THREAT)).toBe(
        true,
      );
    }
  });

  it('klasy prawdziwych obiektów wynikają z mapowania atrybutów', () => {
    const { objects } = scene(3);
    for (const o of objects.filter((x) => x.attributeId)) {
      expect(o.trueClass).toBe(classOfAttribute(cfg, o.attributeId));
    }
  });

  it('bez atrybutów zostają same fałszywe alarmy', () => {
    const { objects } = scene(2, []);
    expect(objects.length).toBeGreaterThanOrEqual(cfg.decoys.min);
    expect(objects.every((o) => !o.attributeId)).toBe(true);
  });

  it('ramki pojawiają się w oknie czasowym, posortowane, z pewnością 0-1', () => {
    const { objects } = scene(4);
    const times = objects.map((o) => o.appearSec);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.every((t) => t >= cfg.appearWindowSec.min && t <= cfg.appearWindowSec.max)).toBe(
      true,
    );
    expect(objects.every((o) => o.confidence > 0 && o.confidence <= 1)).toBe(true);
  });

  it('pozycje mieszczą się w obszarze sceny', () => {
    for (const o of scene(7).objects) {
      expect(o.x).toBeGreaterThanOrEqual(cfg.scene.area.x[0]);
      expect(o.x).toBeLessThanOrEqual(cfg.scene.area.x[1]);
      expect(o.y).toBeGreaterThanOrEqual(cfg.scene.area.y[0]);
      expect(o.y).toBeLessThanOrEqual(cfg.scene.area.y[1]);
    }
  });
});

describe('ocena klasyfikacji', () => {
  const real = { attributeId: 'fuelLeak', trueClass: 'fuelLeak' };
  const decoy = { attributeId: null, trueClass: NO_THREAT };

  it('rozróżnia trafienie, pomyłkę, fałszywy alarm i odrzucenie', () => {
    expect(judgeClassification(real, 'fuelLeak')).toBe(V.CORRECT);
    expect(judgeClassification(real, 'fire')).toBe(V.WRONG);
    expect(judgeClassification(real, NO_THREAT)).toBe(V.WRONG);
    expect(judgeClassification(decoy, 'fire')).toBe(V.FALSE_ALARM);
    expect(judgeClassification(decoy, NO_THREAT)).toBe(V.DISMISSED);
  });
});

describe('VideoScanSession', () => {
  const realOf = (s, attrId) => s.scene.objects.find((o) => o.attributeId === attrId);
  const decoyOf = (s) => s.scene.objects.find((o) => !o.attributeId);

  it('nie pozwala klasyfikować ramki, która jeszcze się nie pojawiła', () => {
    const s = makeSession();
    const late = s.scene.objects.at(-1);
    expect(s.classify(late.id, 'fire')).toEqual({ ok: false, reason: 'unknown' });
  });

  it('trafna klasyfikacja ujawnia atrybut i dopisuje służbę', () => {
    const s = makeSession();
    reveal(s);
    const res = s.classify(realOf(s, 'trappedDriver').id, 'victim');
    expect(res).toMatchObject({ ok: true, verdict: V.CORRECT, revealed: 'trappedDriver' });
    expect(s.revealed).toEqual(['trappedDriver']);
    expect(s.recommendedUnits.sort()).toEqual(['ambulance', 'police']);
    expect(s.drainPenalties()).toEqual([]);
  });

  it('zła klasa daje karę i nie ujawnia atrybutu; obiektu nie da się poprawić', () => {
    const s = makeSession();
    reveal(s);
    const o = realOf(s, 'fuelLeak');
    expect(s.classify(o.id, 'sparks').verdict).toBe(V.WRONG);
    expect(s.revealed).toEqual([]);
    expect(s.drainPenalties()).toEqual([{ id: 'scanWrong', points: penalties.scanWrong }]);
    expect(s.classify(o.id, 'fuelLeak')).toEqual({ ok: false, reason: 'handled' });
  });

  it('fałszywy alarm kosztuje karę i czas (blokada), potem klasyfikowanie wraca', () => {
    const s = makeSession();
    reveal(s);
    const d = decoyOf(s);
    expect(s.classify(d.id, 'fire').verdict).toBe(V.FALSE_ALARM);
    expect(s.drainPenalties()).toEqual([
      { id: 'scanFalseAlarm', points: penalties.scanFalseAlarm },
    ]);
    expect(s.isLocked).toBe(true);
    expect(s.classify(realOf(s, 'fuelLeak').id, 'fuelLeak')).toEqual({
      ok: false,
      reason: 'locked',
    });
    s.update(cfg.falseAlarmLockSec + 0.1);
    expect(s.classify(realOf(s, 'fuelLeak').id, 'fuelLeak').ok).toBe(true);
  });

  it('odrzucenie fałszywego alarmu jest bez kary', () => {
    const s = makeSession();
    reveal(s);
    expect(s.classify(decoyOf(s).id, NO_THREAT).verdict).toBe(V.DISMISSED);
    expect(s.drainPenalties()).toEqual([]);
    expect(s.isLocked).toBe(false);
  });

  it('przeoczone prawdziwe obiekty dostają karę przy zakończeniu', () => {
    const s = makeSession();
    reveal(s);
    s.classify(realOf(s, 'trappedDriver').id, 'victim');
    s.finish();
    expect(s.drainPenalties()).toEqual([{ id: 'scanMissed', points: penalties.scanMissed }]);
  });

  it('idealny gracz: pełny wynik, efekty z ujawnionymi atrybutami i zaleceniami', () => {
    const s = makeSession();
    reveal(s);
    for (const o of s.scene.objects) {
      s.update(cfg.falseAlarmLockSec);
      s.classify(o.id, o.trueClass);
    }
    s.update(0);
    expect(s.finished).toBe(true); // wszystkie obiekty obsłużone
    const { score, success, effects } = s.evaluate();
    expect(score).toBe(1);
    expect(success).toBe(true);
    expect(effects.outcome).toBeNull();
    expect(effects.revealedAttributes.sort()).toEqual(['fuelLeak', 'trappedDriver']);
    expect(effects.recommendedUnits.sort()).toEqual(['ambulance', 'fire', 'police']);
  });

  it('gracz, który nic nie zrobił: niski wynik, brak ujawnień', () => {
    const s = makeSession();
    reveal(s);
    s.finish();
    const { score, success, effects } = s.evaluate();
    expect(score).toBeLessThan(cfg.scoring.winScore);
    expect(success).toBe(false);
    expect(effects.revealedAttributes).toEqual([]);
    expect(effects.recommendedUnits).toEqual(['police']);
  });
});

describe('recommendServices', () => {
  it('dodaje służby tylko z ujawnionych atrybutów', () => {
    expect(recommendServices(['police'], ATTRS, ['fuelLeak']).sort()).toEqual(['fire', 'police']);
    expect(recommendServices(['police'], ATTRS, [])).toEqual(['police']);
  });
});

describe('efekty skanera na zgłoszeniu', () => {
  function setup() {
    const sys = setupSystems(asciiMap(['sssss']), { rng: () => 0 });
    const inc = sys.incidents.spawn({ templateId: 'trafficCollision', position: { x: 2, y: 0 } });
    return { ...sys, inc };
  }
  const scanEffects = (s) => s.evaluate().effects;

  it('ujawnia atrybuty, zapisuje zalecenia i nie zamyka zgłoszenia', () => {
    const { inc, incidents, events } = setup();
    expect(inc.knownServices.sort()).toEqual(['ambulance', 'police']);
    const attrs = inc.hiddenAttributes.map(({ id, name, addsService }) => ({
      id,
      name,
      addsService,
    }));
    const s = new VideoScanSession({
      cfg,
      attributes: attrs,
      knownServices: inc.knownServices,
      severity: inc.severity,
      rng: createSeededRng(9),
      penalties,
    });
    reveal(s);
    for (const o of s.scene.objects) {
      s.update(cfg.falseAlarmLockSec);
      s.classify(o.id, o.trueClass);
    }
    const applied = applyMinigameEffects({
      effects: scanEffects(s),
      success: true,
      incident: inc,
      incidents,
      source: 'videoscan',
    });
    expect(applied.revealed.sort()).toEqual(['fuelLeak', 'trappedDriver']);
    expect(applied.outcome).toBeNull();
    expect(inc.isClosed).toBe(false);
    expect(inc.servicesAreEstimate).toBe(false);
    expect(inc.knownServices.sort()).toEqual(['ambulance', 'fire', 'police']);
    expect(inc.recommendedUnits.sort()).toEqual(['ambulance', 'fire', 'police']);
    expect(events.filter(([n]) => n === 'incident:attribute-revealed')).toHaveLength(2);
  });

  it('wynik częściowy ujawnia tylko trafione atrybuty', () => {
    const { inc, incidents } = setup();
    const attrs = inc.hiddenAttributes.map(({ id, name, addsService }) => ({
      id,
      name,
      addsService,
    }));
    const s = new VideoScanSession({
      cfg,
      attributes: attrs,
      knownServices: inc.knownServices,
      severity: inc.severity,
      rng: createSeededRng(9),
      penalties,
    });
    reveal(s);
    s.classify(s.scene.objects.find((o) => o.attributeId === 'fuelLeak').id, 'fuelLeak');
    applyMinigameEffects({ effects: scanEffects(s), success: false, incident: inc, incidents });
    expect(inc.knownServices).toContain('fire');
    expect(inc.servicesAreEstimate).toBe(true);
  });
});
