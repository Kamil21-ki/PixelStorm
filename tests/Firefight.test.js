import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/core/seededRng.js';
import { FireSystem } from '../src/systems/FireSystem.js';
import {
  Evacuation,
  agentEffect,
  agentScore,
  aggregateScore,
  buildEffects,
  buildScenario,
  distressPart,
  DistressEvent,
  requiredUnits,
  timePart,
  unitsScore,
  validateFirefightConfig,
} from '../src/systems/FirefightLogic.js';
import { FIREFIGHT_PHASES as P, FirefightSession } from '../src/systems/FirefightSession.js';
import { applyMinigameEffects } from '../src/systems/MinigameEffects.js';
import { asciiMap } from './support/asciiMap.js';
import { balance, incidentData, setupSystems } from './support/incidentSetup.js';

const cfg = balance.minigames.types.firefight;
const DT = 0.05;
const template = (fireClass) => ({ firefight: { fireClasses: { [fireClass]: 1 } } });

function scenarioFor(fireClass, seed = 1, severity = 3) {
  const rng = createSeededRng(seed);
  const scenario = buildScenario({
    cfg,
    fireBalance: balance.fire,
    template: template(fireClass),
    severity,
    rng,
  });
  return { scenario, rng };
}

function makeSession(fireClass, { agent, units, seed = 1, severity = 3 } = {}) {
  const { scenario, rng } = scenarioFor(fireClass, seed, severity);
  const s = new FirefightSession({
    cfg,
    scenario,
    rng,
    durationSec: cfg.durationSec,
    penalties: balance.minigames.penalties,
  });
  s.advance();
  if (agent) s.chooseAgent(agent);
  if (units !== undefined) s.chooseUnits(units === 'ok' ? scenario.requiredUnits : units);
  return s;
}

const BEST = { ordinary: 'water', liquid: 'foam', electrical: 'powder' };

// Gracz-bot: strzela w najsilniejsze ognisko, kieruje grupy na bezpieczne wyjście, reaguje na zagrożenie.
function playBot(s, { react = true, evacuate = true } = {}) {
  const safeExit = s.scenario.exits.find((e) => !e.blocked).id;
  for (let t = 0; t < cfg.durationSec / DT && !s.isDone; t += DT) {
    const target = s.sim.hotspots.filter((h) => h.hp > 0).sort((a, b) => b.hp - a.hp)[0];
    if (target) s.aim(target.x, target.y, true);
    if (evacuate) s.sendGroup(safeExit);
    if (react) s.pressDistress();
    s.update(DT);
  }
  return s;
}

describe('Gaszenie: konfiguracja', () => {
  it('jest spójna i mieści się w limitach czasu minigier', () => {
    expect(() => validateFirefightConfig(cfg)).not.toThrow();
    expect(cfg.durationSec).toBeGreaterThanOrEqual(balance.minigameDurationSec.min);
    expect(cfg.durationSec).toBeLessThanOrEqual(balance.minigameDurationSec.max);
  });

  it('odrzuca niepełną macierz', () => {
    const bad = structuredClone(cfg);
    delete bad.matrix.foam.liquid;
    expect(() => validateFirefightConfig(bad)).toThrow(/foam\/liquid/);
  });

  it('szablony pożarów wskazują znane typy ognia', () => {
    for (const t of Object.values(incidentData.templates)) {
      for (const c of Object.keys(t.firefight?.fireClasses ?? {}))
        expect(cfg.fireClasses[c]).toBeDefined();
    }
  });
});

describe('Gaszenie: macierz środek / ogień', () => {
  it('woda na paliwo i instalację elektryczną nasila ogień, bez gaszenia', () => {
    for (const fc of ['liquid', 'electrical']) {
      const e = agentEffect(cfg, 'water', fc);
      expect(e.efficacy).toBe(0);
      expect(e.worsen).toBeGreaterThan(0);
      expect(agentScore(cfg, 'water', fc)).toBe(0);
    }
  });

  it('dla każdego typu ognia jest środek o ocenie 1 i żaden nie ma efektu ujemnego', () => {
    for (const fc of Object.keys(cfg.fireClasses)) {
      expect(agentScore(cfg, BEST[fc], fc)).toBe(1);
      for (const a of Object.keys(cfg.agents)) {
        const score = agentScore(cfg, a, fc);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
      }
    }
  });

  it('środek słabszy, lecz bezpieczny, daje ocenę częściową', () => {
    const s = agentScore(cfg, 'powder', 'ordinary');
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThan(1);
  });
});

describe('Gaszenie: liczba jednostek', () => {
  it('zapotrzebowanie rośnie z intensywnością i mieści się w zakresie', () => {
    const need = [1, 2, 3].map((i) => requiredUnits(cfg, i, 1));
    expect(need[0]).toBeLessThan(need[2]);
    for (const n of need) {
      expect(n).toBeGreaterThanOrEqual(cfg.units.min);
      expect(n).toBeLessThanOrEqual(cfg.units.max);
    }
    expect(requiredUnits(cfg, 3, 20)).toBe(cfg.units.max);
  });

  it('błąd w obie strony zmniejsza wynik tak samo', () => {
    expect(unitsScore(cfg, 4, 4)).toBe(1);
    expect(unitsScore(cfg, 2, 4)).toBeLessThan(1);
    expect(unitsScore(cfg, 6, 4)).toBeLessThan(1);
    expect(unitsScore(cfg, 2, 4)).toBeCloseTo(unitsScore(cfg, 6, 4));
    expect(unitsScore(cfg, 4, 1)).toBeLessThan(unitsScore(cfg, 3, 1));
    expect(unitsScore(cfg, 100, 1)).toBe(0);
  });
});

describe('Gaszenie: scenariusz', () => {
  it('jest deterministyczny dla ziarna i ma bezpieczne wyjście', () => {
    const a = scenarioFor('ordinary', 5).scenario;
    const b = scenarioFor('ordinary', 5).scenario;
    expect(a).toEqual(b);
    expect(a.exits.some((e) => !e.blocked)).toBe(true);
    expect(a.exits.filter((e) => e.blocked)).toHaveLength(cfg.evacuation.blockedExits);
    expect(a.people).toBeGreaterThanOrEqual(cfg.people.min);
    expect(a.hotspots).toHaveLength(cfg.fight.hotspotsPerIntensity * a.intensity);
  });

  it('bierze intensywność i sumę ognia z kafli na mapie', () => {
    const rng = createSeededRng(1);
    const sc = buildScenario({
      cfg,
      fireBalance: balance.fire,
      template: template('liquid'),
      severity: 1,
      fireTiles: [{ intensity: 2 }, { intensity: 3 }, { intensity: 1 }],
      rng,
    });
    expect(sc.intensity).toBe(3);
    expect(sc.fireTotal).toBe(6);
    expect(sc.fireClass).toBe('liquid');
  });
});

describe('Gaszenie: ewakuacja i zagrożenie strażaka', () => {
  it('dobre wyjście ratuje, złe opóźnia i kosztuje ofiary', () => {
    const { scenario } = scenarioFor('ordinary');
    const good = scenario.exits.find((e) => !e.blocked).id;
    const bad = scenario.exits.find((e) => e.blocked).id;
    scenario.people = cfg.people.max;
    const ev = new Evacuation({ cfg, scenario, rng: () => 0 }); // rng 0: każda strata trafia
    expect(ev.send(bad)).toBe(true);
    ev.update(cfg.evacuation.wrongExitDelaySec + 0.01);
    expect(ev.wrongExits).toBe(1);
    expect(ev.lost).toBeGreaterThan(0);
    expect(ev.exits.find((e) => e.id === bad).discovered).toBe(true);
    ev.update(cfg.evacuation.dispatchCooldownSec);
    expect(ev.send(good)).toBe(true);
    ev.update(cfg.evacuation.travelSec + 0.01);
    expect(ev.saved).toBeGreaterThan(0);
  });

  it('wysyłka respektuje pauzę między grupami', () => {
    const { scenario } = scenarioFor('ordinary');
    const ev = new Evacuation({ cfg, scenario, rng: () => 1 });
    const good = scenario.exits.find((e) => !e.blocked).id;
    expect(ev.send(good)).toBe(true);
    expect(ev.send(good)).toBe(false);
  });

  it('zagrożenie: reakcja w limicie unika kary, spóźniona nie', () => {
    const ok = new DistressEvent({ atSec: 5, limitSec: 4 });
    ok.update(4);
    expect(ok.press()).toBe(false);
    ok.update(2);
    expect(ok.state).toBe('active');
    expect(ok.press()).toBe(true);
    expect(distressPart(cfg, ok)).toBeGreaterThan(0.5);

    const late = new DistressEvent({ atSec: 5, limitSec: 4 });
    late.update(9.1);
    expect(late.state).toBe('missed');
    expect(late.press()).toBe(false);
    expect(distressPart(cfg, late)).toBe(0);
  });
});

describe('Gaszenie: agregacja wyniku', () => {
  it('średnia ważona składowych, przycięta do 0-1', () => {
    const w = { a: 1, b: 3 };
    expect(aggregateScore(w, { a: 1, b: 0 })).toBeCloseTo(0.25);
    expect(aggregateScore(w, { a: 2, b: 1 })).toBe(1);
    expect(aggregateScore(w, {})).toBe(0);
  });

  it('wagi z konfiguracji: komplet 1 daje 1, komplet 0 daje 0', () => {
    const keys = Object.keys(cfg.scoring.weights);
    expect(
      aggregateScore(cfg.scoring.weights, Object.fromEntries(keys.map((k) => [k, 1]))),
    ).toBeCloseTo(1);
    expect(aggregateScore(cfg.scoring.weights, Object.fromEntries(keys.map((k) => [k, 0])))).toBe(
      0,
    );
  });

  it('czas: szybciej i skuteczniej znaczy więcej', () => {
    expect(timePart(cfg, 1, 1)).toBe(1);
    expect(timePart(cfg, 1, 0)).toBeCloseTo(cfg.scoring.timeFloor);
    expect(timePart(cfg, 0.5, 1)).toBeLessThan(timePart(cfg, 1, 1));
    expect(timePart(cfg, 0, 1)).toBe(0);
  });

  it('skutki: gaszenie proporcjonalne do postępu, wzrost ognia przy ujemnym', () => {
    expect(buildEffects(cfg, { progress: 1, fireTotal: 5, peopleSaved: 3 })).toEqual({
      fireSuppress: 5,
      fireBoost: 0,
      peopleSaved: 3,
    });
    const worse = buildEffects(cfg, { progress: -0.5, fireTotal: 4, peopleSaved: 0 });
    expect(worse.fireSuppress).toBe(0);
    expect(worse.fireBoost).toBe(2);
  });
});

describe('Gaszenie: cały przebieg', () => {
  it('poprawna decyzja i dobra gra = wygrana z wysokim wynikiem', () => {
    for (const fc of Object.keys(cfg.fireClasses)) {
      const s = playBot(makeSession(fc, { agent: BEST[fc], units: 'ok' }));
      const r = s.evaluate(true);
      expect(s.phase, fc).toBe(P.DONE);
      expect(r.success, fc).toBe(true);
      expect(r.score).toBeGreaterThan(cfg.scoring.winScore);
      expect(r.effects.fireSuppress).toBe(s.scenario.fireTotal);
      expect(r.effects.peopleSaved).toBe(s.evac.saved);
    }
  });

  it('zły środek: kara, ogień rośnie, porażka', () => {
    const s = playBot(makeSession('liquid', { agent: 'water', units: 'ok' }));
    const r = s.evaluate(true);
    expect(s.sim.progress).toBeLessThan(0);
    expect(r.success).toBe(false);
    expect(r.effects.fireSuppress).toBe(0);
    expect(r.effects.fireBoost).toBeGreaterThan(0);
    expect(s.drainPenalties().map((p) => p.id)).toContain('wrongAgent');
  });

  it('zła liczba jednostek obniża wynik w obie strony, za mało może przegrać', () => {
    const full = playBot(makeSession('ordinary', { agent: 'water', units: 'ok' })).evaluate(true);
    const need = scenarioFor('ordinary').scenario.requiredUnits;
    const few = playBot(makeSession('ordinary', { agent: 'water', units: 1 })).evaluate(true);
    const many = playBot(
      makeSession('ordinary', { agent: 'water', units: cfg.units.max }),
    ).evaluate(true);
    expect(few.parts.units).toBeLessThan(1);
    expect(few.score).toBeLessThan(full.score);
    if (need < cfg.units.max) {
      expect(many.parts.units).toBeLessThan(1);
      expect(many.score).toBeLessThan(full.score);
    }
  });

  it('przegapione zagrożenie strażaka: kara i niższy wynik', () => {
    const ok = playBot(makeSession('ordinary', { agent: 'water', units: 'ok' }));
    const missed = playBot(makeSession('ordinary', { agent: 'water', units: 'ok' }), {
      react: false,
    });
    expect(missed.drainPenalties().map((p) => p.id)).toContain('distressMissed');
    expect(ok.drainPenalties().map((p) => p.id)).not.toContain('distressMissed');
    expect(missed.evaluate(true).parts.mayday).toBe(0);
    expect(missed.evaluate(true).score).toBeLessThan(ok.evaluate(true).score);
  });

  it('bez ewakuacji cywile nie są uratowani, wynik niższy', () => {
    const s = makeSession('ordinary', { agent: 'water', units: 'ok' });
    for (let t = 0; t < cfg.durationSec / DT; t += DT) {
      const target = s.sim.hotspots.find((h) => h.hp > 0);
      if (target) s.aim(target.x, target.y, true);
      s.pressDistress();
      s.update(DT);
    }
    expect(s.evac.saved).toBe(0);
    expect(s.evaluate(false).parts.saved).toBe(0);
    expect(s.evaluate(false).effects.outcome).toBeNull();
  });

  it('brak decyzji w limicie czasu wybiera domyślnie i idzie dalej', () => {
    const { scenario, rng } = scenarioFor('liquid');
    const s = new FirefightSession({
      cfg,
      scenario,
      rng,
      durationSec: cfg.durationSec,
      penalties: balance.minigames.penalties,
    });
    const total = cfg.phaseSec.recon + cfg.phaseSec.agent + cfg.phaseSec.units + 0.5;
    for (let t = 0; t < total; t += DT) s.update(DT);
    expect(s.phase).toBe(P.OPERATION);
    expect(s.agent).toBe(cfg.defaultAgent);
    expect(s.agentAuto).toBe(true);
    expect(s.units).toBe(cfg.units.default);
  });

  it('wynik częściowy bez wyboru środka to zero', () => {
    const { scenario, rng } = scenarioFor('ordinary');
    const s = new FirefightSession({
      cfg,
      scenario,
      rng,
      durationSec: cfg.durationSec,
      penalties: balance.minigames.penalties,
    });
    expect(s.evaluate(false).score).toBe(0);
  });
});

describe('Gaszenie: wpływ na pożar na mapie', () => {
  function burningIncident(severity = 3) {
    const map = asciiMap(['BBBBBBBBBB', 'BBBBBBBBBB', 'BBBBBBBBBB']);
    const data = structuredClone(incidentData);
    data.templates.officeFire.severity = { min: severity, max: severity };
    data.templates.officeFire.hiddenAttributes = [];
    const sys = setupSystems(map, { rng: () => 0.5, data });
    const fire = new FireSystem({
      map,
      bus: sys.bus,
      clock: sys.clock,
      incidents: sys.incidents,
      balance: balance.fire,
      rng: createSeededRng(1),
    });
    const incident = sys.incidents.spawn({ templateId: 'officeFire', position: { x: 0, y: 0 } });
    return { sys, fire, incident };
  }
  const total = (fire, id) => fire.tilesOf(id).reduce((s, t) => s + t.intensity, 0);

  it('wygrana obniża intensywność pożaru i dopisuje uratowanych', () => {
    const { sys, fire, incident } = burningIncident();
    const before = total(fire, incident.id);
    const s = playBot(makeSession('ordinary', { agent: 'water', units: 'ok', severity: 3 }));
    const { effects } = s.evaluate(true);
    const applied = applyMinigameEffects({
      effects: { ...effects, fireSuppress: Math.min(effects.fireSuppress, before - 1) },
      success: true,
      incident,
      incidents: sys.incidents,
      fire,
      source: 'firefight',
    });
    expect(applied.suppressed).toBeGreaterThan(0);
    expect(total(fire, incident.id)).toBeLessThan(before);
    expect(incident.peopleSaved).toBe(effects.peopleSaved);
    expect(applied.peopleSaved).toBe(effects.peopleSaved);
  });

  it('zły środek podnosi intensywność pożaru', () => {
    const { sys, fire, incident } = burningIncident(1);
    const before = total(fire, incident.id);
    const applied = applyMinigameEffects({
      effects: { fireBoost: 1, outcome: null },
      success: false,
      incident,
      incidents: sys.incidents,
      fire,
      source: 'firefight',
    });
    expect(applied.boosted).toBe(1);
    expect(total(fire, incident.id)).toBe(before + 1);
  });
});
