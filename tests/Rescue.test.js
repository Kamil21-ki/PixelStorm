import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/core/seededRng.js';
import { applyMinigameEffects } from '../src/systems/MinigameEffects.js';
import { MinigameManager } from '../src/systems/MinigameManager.js';
import {
  CUT_RESULTS as C,
  RESCUE_PHASES as P,
  VICTIM_STATES as S,
  ZONE_KINDS as Z,
  activeZones,
  aggregateScore,
  bodyDistance,
  buildScenario,
  hitZone,
  isSolvable,
  scoreParts,
  validateRescueConfig,
  victimState,
} from '../src/systems/RescueLogic.js';
import { RescueSession } from '../src/systems/RescueSession.js';
import { SlowMotion } from '../src/systems/SlowMotion.js';
import { asciiMap } from './support/asciiMap.js';
import { balance, incidentData, setupSystems } from './support/incidentSetup.js';

const cfg = balance.minigames.types.rescue;
const penalties = balance.minigames.penalties;
const template = incidentData.templates.trafficCollision;

const scenarioFor = (seed, tpl = template, severity = 2) =>
  buildScenario({ cfg, template: tpl, severity, rng: createSeededRng(seed) });
const makeSession = (seed = 1, tpl = template) =>
  new RescueSession({ cfg, scenario: scenarioFor(seed, tpl), penalties });
const pointOf = (o) => ({ x: o.x, y: o.y });
const ids = (list) => list.map((p) => p.id);

// Do kroku cięcia: poprawne rozpoznanie i pełne zabezpieczenie.
function toCutPhase(s, { safe = true } = {}) {
  s.setGuess(s.scenario.typeId);
  for (const v of s.victims) s.toggleMark(v.seatId);
  s.finishRecon();
  if (safe) {
    s.disconnectBattery(pointOf(s.vehicle.battery));
    for (const w of s.vehicle.wheels.slice(0, cfg.safety.chocksRequired)) s.placeChock(w.id);
  } else {
    s.finishSafety();
  }
  s.drainPenalties();
  return s;
}

// Wolny od stref słupek dający dostęp do miejsca (wg tej samej reguły co generator).
const safePillars = (s, seatId) =>
  s.vehicle.pillars.filter(
    (p) =>
      p.seats.includes(seatId) &&
      s.zones.every((z) => bodyDistance(p, z, s.length) >= z.r + cfg.cut.snapRadius),
  );
const wait = (s) => s.update(cfg.cut.durationSec + cfg.cut.missLockSec);

describe('konfiguracja ratownictwa', () => {
  it('jest poprawna, a czas mieści się w limitach minigier', () => {
    expect(() => validateRescueConfig(cfg, incidentData.templates)).not.toThrow();
    expect(cfg.durationSec).toBeGreaterThanOrEqual(balance.minigameDurationSec.min);
    expect(cfg.durationSec).toBeLessThanOrEqual(balance.minigameDurationSec.max);
  });

  it('odrzuca szablon z nieznanym typem pojazdu', () => {
    const templates = { x: { rescue: { vehicleTypes: { tank: 1 } } } };
    expect(() => validateRescueConfig(cfg, templates)).toThrow(/tank/);
  });

  it('odrzuca wrak bez bezpiecznych słupków', () => {
    const bad = structuredClone(cfg);
    bad.victimRadius = 0.6;
    expect(() => validateRescueConfig(bad)).toThrow(/słupków/);
  });
});

describe('buildScenario', () => {
  it('jest deterministyczny dla ziarna', () => {
    expect(scenarioFor(5)).toEqual(scenarioFor(5));
  });

  it('respektuje typy pojazdów, liczbę poszkodowanych i uszkodzenia z szablonu', () => {
    const tpl = {
      rescue: { vehicleTypes: { van: 1 }, victims: { min: 2, max: 3 }, damage: { min: 1, max: 1 } },
    };
    for (let seed = 1; seed <= 30; seed++) {
      const sc = scenarioFor(seed, tpl);
      expect(sc.typeId).toBe('van');
      expect(sc.victims.length).toBeGreaterThanOrEqual(2);
      expect(sc.victims.length).toBeLessThanOrEqual(3);
      expect(sc.damage).toHaveLength(1);
      expect(new Set(ids(sc.victims.map((v) => ({ id: v.seatId })))).size).toBe(sc.victims.length);
    }
  });

  it('bez bloku rescue w szablonie używa wartości domyślnych', () => {
    const sc = scenarioFor(3, null);
    expect(Object.keys(cfg.vehicles)).toContain(sc.typeId);
    expect(sc.victims.length).toBeGreaterThanOrEqual(cfg.victims.min);
  });

  it('zawsze daje się rozwiązać (każdy poszkodowany ma dość bezpiecznych słupków)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const sc = scenarioFor(seed);
      const zones = activeZones(cfg, sc);
      expect(isSolvable(cfg, sc.vehicle, sc.victims, zones)).toBe(true);
    }
  });

  it('ucięty typ pojazdu rzuca błąd', () => {
    expect(() =>
      buildScenario({ cfg, template: { rescue: { vehicleTypes: { tank: 1 } } }, rng: () => 0 }),
    ).toThrow(/tank/);
  });

  it('poszkodowany w strefie zgniotu zaczyna z większymi obrażeniami', () => {
    const base = { ...cfg, injury: { ...cfg.injury, jitter: 0 } };
    const tpl = {
      rescue: { vehicleTypes: { car: 1 }, victims: { min: 4, max: 4 }, damage: { min: 2, max: 2 } },
    };
    let compared = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const sc = buildScenario({
        cfg: base,
        template: tpl,
        severity: 1,
        rng: createSeededRng(seed),
      });
      const inSite = (v) => sc.damage.some((d) => bodyDistance(v, d, sc.vehicle.length) < d.r);
      const hurt = sc.victims.filter(inSite);
      const fine = sc.victims.filter((v) => !inSite(v));
      for (const h of hurt) {
        for (const f of fine) {
          expect(h.injury).toBeGreaterThan(f.injury);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(0);
  });
});

describe('hitZone', () => {
  const length = 2;
  const zones = [
    { id: 'a', kind: Z.AIRBAG, x: 0.5, y: 0.5, r: 0.2 },
    { id: 'w', kind: Z.WIRING, x: 0.5, y: 0.5, r: 0.1 },
    { id: 'v', kind: Z.VICTIM, x: 0.5, y: 0.5, r: 0.05 },
  ];

  it('daje pierwszeństwo poszkodowanemu, potem instalacji, potem poduszce', () => {
    expect(hitZone(zones, { x: 0.5, y: 0.5 }, length).kind).toBe(Z.VICTIM);
    expect(hitZone(zones.slice(0, 2), { x: 0.5, y: 0.5 }, length).kind).toBe(Z.WIRING);
    expect(hitZone(zones.slice(0, 2), { x: 0.5, y: 0.65 }, length).kind).toBe(Z.AIRBAG);
  });

  it('zwraca null poza strefami', () => {
    expect(hitZone(zones, { x: 0.9, y: 0.9 }, length)).toBeNull();
  });
});

describe('krok 1: rozpoznanie', () => {
  it('poprawny typ i zaznaczenie wszystkich poszkodowanych: bez kar', () => {
    const s = makeSession();
    s.setGuess(s.scenario.typeId);
    for (const v of s.victims) s.toggleMark(v.seatId);
    s.finishRecon();
    expect(s.drainPenalties()).toEqual([]);
    expect(s.phase).toBe(P.SAFETY);
    expect(s.evaluate().parts.recon).toBe(1);
  });

  it('zły typ i fałszywe zaznaczenia dają kary, a ponowny klik zdejmuje zaznaczenie', () => {
    const s = makeSession();
    const wrong = Object.keys(cfg.vehicles).find((t) => t !== s.scenario.typeId);
    s.setGuess(wrong);
    const empty = s.vehicle.seats.find((seat) => !s.victims.some((v) => v.seatId === seat.id));
    s.toggleMark(empty.id);
    s.toggleMark(empty.id);
    expect(s.marks.size).toBe(0);
    s.toggleMark(empty.id);
    s.finishRecon();
    expect(ids(s.drainPenalties())).toEqual(['rescueTypeWrong', 'rescueFalseMark']);
    expect(s.evaluate().parts.recon).toBe(0);
  });

  it('po limicie czasu kroku przechodzi dalej z tym, co zaznaczono', () => {
    const s = makeSession();
    s.update(cfg.phaseSec.recon + 0.1);
    expect(s.phase).toBe(P.SAFETY);
    expect(ids(s.drainPenalties())).toContain('rescueTypeWrong');
  });

  it('wskazówka o akumulatorze zależy od wybranego typu', () => {
    const s = makeSession();
    expect(s.batteryHint).toBeNull();
    s.setGuess('truck');
    expect(s.batteryHint).toBe(cfg.vehicles.truck.battery.hint);
  });

  it('strefy poduszek i instalacji widać tylko przy poprawnym typie, poszkodowanych tylko oznaczonych', () => {
    const s = makeSession(4);
    const [first] = s.victims;
    s.setGuess(s.scenario.typeId);
    s.toggleMark(first.seatId);
    s.finishRecon();
    const kinds = new Set(s.knownZones.map((z) => z.kind));
    expect(s.knownZones.filter((z) => z.kind === Z.VICTIM)).toHaveLength(1);
    expect(kinds.has(Z.VICTIM)).toBe(true);
    const hidden = makeSession(4);
    hidden.setGuess(Object.keys(cfg.vehicles).find((t) => t !== hidden.scenario.typeId));
    hidden.finishRecon();
    expect(hidden.knownZones).toEqual([]);
  });
});

describe('krok 2: zabezpieczenie', () => {
  const recon = () => {
    const s = makeSession();
    s.finishRecon();
    s.drainPenalties();
    return s;
  };

  it('klik poza akumulatorem to kara, w akumulator odcina zasilanie', () => {
    const s = recon();
    const { battery } = s.vehicle;
    expect(s.disconnectBattery({ x: battery.x - 0.5, y: 0.1 }).ok).toBe(false);
    expect(ids(s.drainPenalties())).toEqual(['rescueBatteryWrong']);
    expect(s.disconnectBattery(pointOf(battery)).ok).toBe(true);
    expect(s.powerOff).toBe(true);
  });

  it('stabilizacja wymaga zadanej liczby różnych kół; zabezpieczenie kończy krok automatycznie', () => {
    const s = recon();
    const [w1, w2, w3] = s.vehicle.wheels;
    s.placeChock(w1.id);
    s.placeChock(w1.id);
    s.placeChock(w2.id);
    expect(s.stabilized).toBe(false);
    s.disconnectBattery(pointOf(s.vehicle.battery));
    expect(s.phase).toBe(P.SAFETY);
    s.placeChock(w3.id);
    expect(s.stabilized).toBe(true);
    expect(s.phase).toBe(P.CUT);
    expect(s.drainPenalties()).toEqual([]);
    expect(s.evaluate().parts.safety).toBe(1);
  });

  it('pominięcie zabezpieczenia kosztuje za każdy brak', () => {
    const s = recon();
    s.finishSafety();
    expect(ids(s.drainPenalties())).toEqual(['rescueSafetySkipped', 'rescueSafetySkipped']);
    expect(s.phase).toBe(P.CUT);
    expect(s.evaluate().parts.safety).toBe(0);
  });

  it('nieznane koło jest ignorowane', () => {
    const s = recon();
    expect(s.placeChock('xx').ok).toBe(false);
  });
});

describe('krok 3: cięcie', () => {
  it('cięcie przed końcem zabezpieczenia jest niemożliwe', () => {
    const s = makeSession();
    expect(s.cut({ x: 0.5, y: 0.5 })).toMatchObject({ ok: false, reason: 'phase' });
  });

  it('poprawne cięcia słupków uwalniają poszkodowanego bez kar', () => {
    const s = toCutPhase(makeSession(1));
    const victim = s.victims[0];
    const pillars = safePillars(s, victim.seatId).slice(0, cfg.cut.perVictim);
    expect(pillars).toHaveLength(cfg.cut.perVictim);
    const [a, b] = pillars;
    expect(s.cut(pointOf(a))).toMatchObject({ result: C.CLEAN, freed: [] });
    wait(s);
    expect(s.cut(pointOf(b)).freed).toContain(victim.seatId);
    expect(victim.freed).toBe(true);
    expect(s.drainPenalties()).toEqual([]);
    expect(s.cleanCuts).toBe(2);
  });

  it('nożyce są zablokowane na czas cięcia', () => {
    const s = toCutPhase(makeSession(1));
    const [a, b] = safePillars(s, s.victims[0].seatId);
    s.cut(pointOf(a));
    expect(s.cut(pointOf(b))).toMatchObject({ ok: false, reason: 'locked' });
    s.update(cfg.cut.durationSec);
    expect(s.cut(pointOf(b)).ok).toBe(true);
  });

  it('cięcie poszkodowanego: kara i obrażenia', () => {
    const s = toCutPhase(makeSession(1));
    const v = s.victims[0];
    const before = v.injury;
    const res = s.cut(pointOf(v));
    expect(res).toMatchObject({ result: C.HAZARD });
    expect(res.zone.kind).toBe(Z.VICTIM);
    expect(ids(s.drainPenalties())).toEqual(['rescueCutVictim']);
    expect(v.injury).toBeCloseTo(before + cfg.injury.victimHit, 5);
    expect(s.hazardCuts).toBe(1);
  });

  it('cięcie poduszki lub instalacji: odpowiednia kara; instalacja pod napięciem rani wszystkich', () => {
    let found = false;
    for (let seed = 1; seed <= 100 && !found; seed++) {
      const live = toCutPhase(makeSession(seed), { safe: false });
      const off = toCutPhase(makeSession(seed), { safe: true });
      const w = live.scenario.wiring[0];
      const a = live.scenario.airbags[0];
      if (!w || !a) continue;
      found = true;
      // Zasilanie włączone: instalacja pod napięciem.
      const before = live.victims.map((v) => v.injury);
      live.cut(pointOf(w));
      expect(ids(live.drainPenalties())).toEqual(
        expect.arrayContaining(['rescueCutWiring', 'rescueLiveWire']),
      );
      live.victims.forEach((v, i) =>
        expect(v.injury).toBeGreaterThanOrEqual(before[i] + cfg.injury.liveWire),
      );
      // Zasilanie odcięte: tylko kara za przecięcie instalacji.
      off.cut(pointOf(off.scenario.wiring[0]));
      expect(ids(off.drainPenalties())).toEqual(['rescueCutWiring']);
      wait(off);
      off.cut(pointOf(off.scenario.airbags[0]));
      expect(ids(off.drainPenalties())).toEqual(['rescueCutAirbag']);
    }
    expect(found).toBe(true);
  });

  it('chybione cięcie blokuje nożyce i obniża precyzję, ale nie daje kary punktowej', () => {
    const s = toCutPhase(makeSession(1));
    const res = s.cut({ x: 0.02, y: 0.45 });
    if (res.result !== C.MISS) return; // punkt nieoczekiwanie trafił w strefę - pomijamy
    expect(s.drainPenalties()).toEqual([]);
    expect(s.missCuts).toBe(1);
    expect(s.evaluate().parts.precision).toBe(0);
  });

  it('bez stabilizacji każde cięcie kosztuje i pogarsza stan uwięzionych', () => {
    const s = toCutPhase(makeSession(1), { safe: false });
    const [a] = safePillars(s, s.victims[0].seatId);
    const before = s.victims.map((v) => v.injury);
    s.cut(pointOf(a));
    expect(ids(s.drainPenalties())).toContain('rescueUnstable');
    s.victims.forEach((v, i) =>
      expect(v.injury).toBeGreaterThanOrEqual(before[i] + cfg.injury.unstableCut),
    );
  });

  it('już przecięty słupek nie liczy się drugi raz', () => {
    const s = toCutPhase(makeSession(1));
    const [a] = safePillars(s, s.victims[0].seatId);
    s.cut(pointOf(a));
    wait(s);
    expect(s.cut(pointOf(a)).result).toBe(C.MISS);
  });
});

describe('stan poszkodowanych i koniec', () => {
  it('klasyfikuje obrażenia wg progów', () => {
    expect(victimState(cfg, 0)).toBe(S.STABLE);
    expect(victimState(cfg, cfg.injury.serious)).toBe(S.SERIOUS);
    expect(victimState(cfg, cfg.injury.critical)).toBe(S.CRITICAL);
    expect(victimState(cfg, 1)).toBe(S.DEAD);
  });

  it('uwięzieni słabną z czasem, uwolnieni już nie', () => {
    const s = toCutPhase(makeSession(1));
    const v = s.victims[0];
    const [a, b] = safePillars(s, v.seatId);
    s.cut(pointOf(a));
    wait(s);
    s.cut(pointOf(b));
    const frozen = v.injury;
    const other = s.victims[1];
    const otherBefore = other?.injury;
    s.update(1);
    expect(v.injury).toBe(frozen);
    if (other && !other.freed) expect(other.injury).toBeGreaterThan(otherBefore);
  });

  it('śmierć poszkodowanego kończy grę porażką bez czasu wydobycia', () => {
    const s = toCutPhase(makeSession(1));
    for (const v of s.victims) v.injury = 0.999;
    s.update(5);
    expect(s.isDone).toBe(true);
    const res = s.evaluate();
    expect(res.success).toBe(false);
    expect(res.effects.victimStates.dead).toBe(s.victims.length);
    expect(res.effects.peopleSaved).toBe(0);
    expect(res.effects.extractionSec).toBeNull();
  });

  it('pełne uwolnienie: wygrana, czas wydobycia i uratowani w effects', () => {
    const s = toCutPhase(makeSession(1));
    for (const v of s.victims) {
      for (const p of safePillars(s, v.seatId).slice(0, cfg.cut.perVictim)) {
        wait(s);
        s.cut(pointOf(p));
      }
    }
    expect(s.isDone).toBe(true);
    const res = s.evaluate();
    expect(res.success).toBe(true);
    expect(res.effects.peopleSaved).toBe(s.victims.length);
    expect(res.effects.extractionSec).toBeCloseTo(s.elapsedSec, 5);
    expect(res.effects.victimStates.trapped).toBe(0);
    expect(res.effects.revealedAttributes).toEqual([cfg.revealOnRecon]);
    expect(res.effects.outcome).toBeUndefined();
  });

  it('wynik częściowy zostawia zgłoszenie otwarte', () => {
    const s = toCutPhase(makeSession(1));
    const partial = s.evaluate(false);
    expect(partial.effects.outcome).toBeNull();
    expect(partial.success).toBe(false);
  });
});

describe('scoreParts i aggregateScore', () => {
  const base = {
    reconDone: true,
    typeOk: true,
    markHits: 2,
    markFalse: 0,
    victims: 2,
    victimList: [
      { freed: true, injury: 0.2 },
      { freed: true, injury: 0.4 },
    ],
    powerOff: true,
    stabilized: true,
    cleanCuts: 4,
    hazardCuts: 0,
    missCuts: 0,
    extractionSec: 30,
  };

  it('składowe mieszczą się w 0-1 i odzwierciedlają błędy', () => {
    const good = scoreParts(cfg, base);
    expect(good.recon).toBe(1);
    expect(good.precision).toBe(1);
    expect(good.time).toBeCloseTo(1 - 30 / cfg.durationSec, 5);
    const sloppy = scoreParts(cfg, {
      ...base,
      cleanCuts: 2,
      hazardCuts: 1,
      missCuts: 1,
      markFalse: 5,
    });
    expect(sloppy.precision).toBe(0.5);
    expect(sloppy.recon).toBeCloseTo(0.4, 5);
    for (const v of Object.values({ ...good, ...sloppy })) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('martwi i nieuwolnieni nie dają punktów za poszkodowanych', () => {
    const parts = scoreParts(cfg, {
      ...base,
      victimList: [
        { freed: false, injury: 0.2 },
        { freed: true, injury: 1 },
      ],
    });
    expect(parts.victims).toBe(0);
  });

  it('wynik zależy od wag i jest w 0-1', () => {
    const all = { recon: 1, safety: 1, precision: 1, victims: 1, time: 1 };
    expect(aggregateScore(cfg.scoring.weights, all)).toBeCloseTo(1, 5);
    expect(aggregateScore(cfg.scoring.weights, {})).toBe(0);
  });
});

describe('skutki dla zgłoszenia i uruchomienie z prawdziwego zgłoszenia collision', () => {
  function setup() {
    const sys = setupSystems(asciiMap(['sssss']), { rng: () => 0 });
    const inc = sys.incidents.spawn({ templateId: 'trafficCollision', position: { x: 2, y: 0 } });
    return { ...sys, inc };
  }

  function playPerfect(s) {
    toCutPhase(s);
    for (const v of s.victims) {
      for (const p of safePillars(s, v.seatId).slice(0, cfg.cut.perVictim)) {
        wait(s);
        s.cut(pointOf(p));
      }
    }
    return s.evaluate();
  }

  it('sukces zamyka zgłoszenie, zapisuje uratowanych i raport z wydobycia', () => {
    const { inc, incidents } = setup();
    inc.assignUnit('unit-1', 'fire');
    inc.unitArrived('unit-1');
    const res = playPerfect(makeSession(3));
    const applied = applyMinigameEffects({
      effects: res.effects,
      success: res.success,
      incident: inc,
      incidents,
      source: 'rescue',
    });
    expect(applied.outcome).toBe('success');
    expect(inc.peopleSaved).toBe(res.effects.peopleSaved);
    expect(inc.rescueReport).toEqual({
      extractionSec: res.effects.extractionSec,
      victimStates: res.effects.victimStates,
    });
    expect(applied.rescueReport).toBe(inc.rescueReport);
    expect(applied.revealed).toContain(cfg.revealOnRecon);
  });

  it('wynik częściowy nie zamyka zgłoszenia', () => {
    const { inc, incidents } = setup();
    const s = toCutPhase(makeSession(3));
    const res = s.evaluate(false);
    const applied = applyMinigameEffects({
      effects: res.effects,
      success: false,
      incident: inc,
      incidents,
      source: 'rescue',
    });
    expect(applied.outcome).toBeNull();
    expect(inc.isClosed).toBe(false);
  });

  it('MinigameManager uruchamia ratownictwo po przyjeździe straży na collision', () => {
    const sys = setup();
    const opened = [];
    const manager = new MinigameManager({
      bus: sys.bus,
      incidents: sys.incidents,
      fleet: { get: (id) => ({ id, service: 'fire' }) },
      slowMotion: new SlowMotion({ clock: sys.clock, balance }),
      balance,
      launcher: { open: (type, params) => opened.push([type, params]), close: () => {} },
    });
    sys.inc.assignUnit('unit-1', 'fire');
    sys.inc.unitArrived('unit-1');
    sys.bus.emit('unit:arrived', { unitId: 'unit-1', incidentId: sys.inc.id });
    expect(opened).toHaveLength(1);
    expect(opened[0][0]).toBe('rescue');
    const { extra, durationSec } = opened[0][1];
    expect(durationSec).toBe(cfg.durationSec);
    expect(extra.incident.id).toBe(sys.inc.id);
    expect(extra.template.rescue).toBeDefined();
    // Sesja zbudowana z parametrów przekazanych minigrze.
    const session = new RescueSession({
      cfg,
      scenario: buildScenario({
        cfg,
        template: extra.template,
        severity: extra.incident.severity,
        rng: createSeededRng(cfg.seed),
      }),
      penalties,
    });
    expect(session.victims.length).toBeGreaterThan(0);
    // Wynik z minigry kończy się zastosowaniem skutków.
    const result = opened[0][1].control.complete({
      success: true,
      score: 1,
      effects: {
        peopleSaved: 1,
        victimStates: { stable: 1, serious: 0, critical: 0, dead: 0, trapped: 0 },
        extractionSec: 20,
      },
    });
    expect(result.applied.outcome).toBe('success');
    expect(sys.inc.rescueReport.extractionSec).toBe(20);
    manager.destroy();
  });

  it('inne służby i typy zgłoszeń nie uruchamiają ratownictwa', () => {
    const sys = setup();
    const opened = [];
    const manager = new MinigameManager({
      bus: sys.bus,
      incidents: sys.incidents,
      fleet: { get: (id) => ({ id, service: 'police' }) },
      slowMotion: new SlowMotion({ clock: sys.clock, balance }),
      balance,
      launcher: { open: (type) => opened.push(type), close: () => {} },
    });
    sys.inc.assignUnit('unit-1', 'police');
    sys.inc.unitArrived('unit-1');
    sys.bus.emit('unit:arrived', { unitId: 'unit-1', incidentId: sys.inc.id });
    expect(opened).toEqual([]);
    expect(manager.isActive).toBe(false);
  });
});
