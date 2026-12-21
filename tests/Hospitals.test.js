import { describe, expect, it } from 'vitest';
import { VEHICLE_STATES } from '../src/entities/Vehicle.js';
import { FIT, HospitalSystem, TRANSPORT_ERRORS, fitOf } from '../src/systems/HospitalSystem.js';
import { ScoringSystem, buildReport, transportScore } from '../src/systems/ScoringSystem.js';
import { applyShiftState, captureShiftState } from '../src/systems/ShiftSnapshot.js';
import { asciiMap } from './support/asciiMap.js';
import { FRAME_MS, balance, depot, flush, setupSystems } from './support/incidentSetup.js';
import { buildWorld } from './support/shiftHarness.js';

const S = VEHICLE_STATES;
const hospital = (id, name, specialty, capacity, x) => ({
  id,
  name,
  specialty,
  capacity,
  tile: { x, y: 0 },
  accessTile: { x, y: 0 },
});

// Droga 0..30: karetka na 0, szpital ogólny (3 łóżka) na 8, urazowy (4 łóżka) na 20.
// Bez wstępnego obłożenia - łóżka zajmujemy w testach ręcznie.
function setup({ occupied = {} } = {}) {
  const map = {
    ...asciiMap(['s'.repeat(31)], { depots: [depot('ambulance', 0, 0, 1)] }),
    hospitals: [
      hospital(11, 'Szpital Miejski', 'general', 3, 8),
      hospital(12, 'Centrum Urazowe', 'trauma', 4, 20),
    ],
  };
  // rng 0.99: powaga 3 -> kolizja z trzema poszkodowanymi (potrzebują leczenia urazowego)
  const sys = setupSystems(map, { rng: () => 0.99 });
  const hospitals = new HospitalSystem({
    hospitals: map.hospitals,
    fleet: sys.fleet,
    incidents: sys.incidents,
    pathfinder: sys.pathfinder,
    bus: sys.bus,
    clock: sys.clock,
    cfg: { ...balance.hospitals, initialOccupancy: 0 },
  });
  for (const [id, n] of Object.entries(occupied)) {
    const h = hospitals.get(Number(id));
    h.beds = Array.from({ length: n }, () => ({ remainingSec: 1000, fit: FIT.MATCH }));
  }
  return { ...sys, hospitals, map };
}

function tick(sys, ms = FRAME_MS) {
  sys.fleet.update(ms);
  sys.incidents.update(ms);
  sys.hospitals.update(ms);
}

async function runUntil(sys, done, maxFrames = 200000) {
  for (let i = 0; i < maxFrames; i++) {
    tick(sys);
    if (done()) return;
    if (i % 20 === 0) await flush(); // trasy powrotu liczone asynchronicznie
  }
  throw new Error('warunek niespełniony');
}

// Kolizja z 3 poszkodowanymi; karetka jedzie, kończy akcję i zabiera ich na pokład.
async function loadAmbulance(sys, { x = 4 } = {}) {
  const inc = sys.incidents.spawn({ templateId: 'trafficCollision', position: { x, y: 0 } });
  inc.detect();
  const res = await sys.dispatch.dispatch('ambulance-1', inc.id);
  expect(res.ok).toBe(true);
  const v = sys.fleet.get('ambulance-1');
  await runUntil(sys, () => v.state === S.LOADED);
  return { inc, v };
}

const events = (sys, name) => sys.events.filter(([n]) => n === name).map(([, p]) => p);

describe('dopasowanie specjalizacji', () => {
  it('ta sama = pełne, ogólna po którejś stronie = częściowe, reszta = niedopasowane', () => {
    expect(fitOf('trauma', 'trauma')).toBe(FIT.MATCH);
    expect(fitOf('burn', 'general')).toBe(FIT.PARTIAL);
    expect(fitOf('general', 'burn')).toBe(FIT.PARTIAL);
    expect(fitOf('burn', 'trauma')).toBe(FIT.MISMATCH);
    expect(fitOf('trauma', 'burn')).toBe(FIT.MISMATCH);
  });
});

describe('przydział pacjentów', () => {
  it('zgłoszenie ma poszkodowanych zależnych od powagi, karetka zabiera ich na pokład', async () => {
    const sys = setup();
    const { inc, v } = await loadAmbulance(sys);
    expect(inc.patients).toMatchObject({ need: 'trauma', total: 3, waiting: 0, onBoard: 3 });
    expect(v.patients).toMatchObject({ count: 3, need: 'trauma', incidentId: inc.id });
    expect(events(sys, 'unit:loaded')).toEqual([
      { unitId: 'ambulance-1', incidentId: inc.id, count: 3, need: 'trauma' },
    ]);
    expect(sys.hospitals.hasPending).toBe(true);
    // karetka stoi i czeka na decyzję, nie wraca sama do bazy
    expect(v.isMoving).toBe(false);
  });

  it('opcje: wolne szpitale przed pełnymi, lepsze dopasowanie, ETA', async () => {
    const sys = setup({ occupied: { 11: 3 } }); // ogólny pełny
    const { v } = await loadAmbulance(sys);
    const options = await sys.hospitals.getOptions(v.id);
    expect(options.map((o) => o.hospitalId)).toEqual([12, 11]);
    expect(options[0]).toMatchObject({ fit: FIT.MATCH, free: 4, full: false });
    expect(options[1]).toMatchObject({ fit: FIT.PARTIAL, free: 0, full: true });
    expect(options[0].etaSec).toBeGreaterThan(0);
  });

  it('przyjęcie: pacjenci zajmują łóżka, zgłoszenie dostaje dostawę, karetka wraca do bazy', async () => {
    const sys = setup();
    const { inc, v } = await loadAmbulance(sys);
    const res = await sys.hospitals.choose(v.id, 12);
    expect(res).toMatchObject({ ok: true, fit: FIT.MATCH });
    expect(v.state).toBe(S.TRANSPORTING);
    await runUntil(sys, () => events(sys, 'hospital:admitted').length > 0);
    const [adm] = events(sys, 'hospital:admitted');
    expect(adm).toMatchObject({ hospitalId: 12, count: 3, fit: FIT.MATCH, free: 1 });
    expect(adm.deliverySec).toBeGreaterThan(0);
    expect(inc.patients.onBoard).toBe(0);
    expect(inc.patients.deliveries).toEqual([
      expect.objectContaining({ count: 3, fit: FIT.MATCH, hospitalId: 12 }),
    ]);
    expect(v.patients).toBeNull();
    await runUntil(sys, () => v.state === S.IDLE);
    expect(sys.hospitals.hasPending).toBe(false);
  });
});

describe('odrzucenie przy pełnym szpitalu', () => {
  it('wybór pełnego szpitala jest odrzucony, karetka dalej czeka na decyzję', async () => {
    const sys = setup({ occupied: { 11: 3 } });
    const { v } = await loadAmbulance(sys);
    const res = await sys.hospitals.choose(v.id, 11);
    expect(res).toEqual({ ok: false, reason: TRANSPORT_ERRORS.FULL });
    expect(v.state).toBe(S.LOADED);
    expect(v.patients.count).toBe(3);
    expect(events(sys, 'hospital:rejected')).toEqual([
      expect.objectContaining({ hospitalId: 11, unitId: v.id, reason: 'full', stage: 'choice' }),
    ]);
  });

  it('miejsca zajęte w czasie dojazdu: szpital odrzuca przy przyjeździe', async () => {
    const sys = setup();
    const { v } = await loadAmbulance(sys);
    await sys.hospitals.choose(v.id, 12);
    sys.hospitals.get(12).beds = Array.from({ length: 4 }, () => ({
      remainingSec: 1000,
      fit: FIT.MATCH,
    }));
    await runUntil(sys, () => events(sys, 'hospital:rejected').length > 0);
    expect(events(sys, 'hospital:rejected')[0]).toMatchObject({ hospitalId: 12, stage: 'arrival' });
    expect(v.state).toBe(S.LOADED);
    expect(v.patients.count).toBe(3);
    expect(events(sys, 'hospital:admitted')).toHaveLength(0);
  });

  it('3 rannych i jedno wolne miejsce: gracz musi wybrać kolejny szpital dla reszty', async () => {
    const sys = setup({ occupied: { 11: 2, 12: 4 } }); // ogólny: 1 wolne, urazowy: pełny
    const { inc, v } = await loadAmbulance(sys);
    const options = await sys.hospitals.getOptions(v.id);
    expect(options.find((o) => o.hospitalId === 11)).toMatchObject({ free: 1, full: false });
    expect(options.find((o) => o.hospitalId === 12)).toMatchObject({ free: 0, full: true });

    // Jedyne wolne miejsce: pierwszy szpital przyjmuje jednego, dwóch zostaje w karetce.
    await sys.hospitals.choose(v.id, 11);
    await runUntil(sys, () => events(sys, 'hospital:admitted').length > 0);
    expect(events(sys, 'hospital:admitted')[0]).toMatchObject({ count: 1, fit: FIT.PARTIAL });
    expect(v.state).toBe(S.LOADED);
    expect(v.patients.count).toBe(2);
    expect(inc.patients.onBoard).toBe(2);
    expect(sys.hospitals.hasPending).toBe(true);

    // Pełny szpital nadal odrzuca; po zwolnieniu miejsc gracz wybiera cel dla pozostałych.
    expect((await sys.hospitals.choose(v.id, 12)).reason).toBe(TRANSPORT_ERRORS.FULL);
    sys.hospitals.get(12).beds = [];
    expect((await sys.hospitals.choose(v.id, 12)).ok).toBe(true);
    await runUntil(sys, () => events(sys, 'hospital:admitted').length === 2);
    expect(events(sys, 'hospital:admitted')[1]).toMatchObject({ hospitalId: 12, count: 2 });
    expect(inc.patients.deliveries.reduce((n, d) => n + d.count, 0)).toBe(3);
    expect(v.patients).toBeNull();
  });
});

describe('zwalnianie miejsc i leczenie', () => {
  it('miejsce zwalnia się po czasie leczenia (z zegara gry)', async () => {
    const sys = setup();
    const { v } = await loadAmbulance(sys);
    await sys.hospitals.choose(v.id, 12);
    await runUntil(sys, () => events(sys, 'hospital:admitted').length > 0);
    const h = sys.hospitals.get(12);
    expect(sys.hospitals.free(h)).toBe(1);
    const sec = balance.hospitals.treatmentSec.trauma * balance.hospitals.fit.match.treatmentFactor;
    sys.hospitals.update((sec - 1) * 1000);
    expect(sys.hospitals.free(h)).toBe(1);
    sys.hospitals.update(2000);
    expect(sys.hospitals.free(h)).toBe(4);
    expect(events(sys, 'hospital:discharged')).toEqual([{ hospitalId: 12, count: 3, free: 4 }]);
  });

  it('skala czasu gry przyspiesza zwalnianie miejsc', () => {
    const sys = setup({ occupied: { 11: 3 } });
    sys.hospitals.get(11).beds.forEach((b) => (b.remainingSec = 10));
    sys.clock.setTimeScale(2);
    sys.hospitals.update(5000); // 5 s * 2
    expect(sys.hospitals.free(sys.hospitals.get(11))).toBe(3);
  });

  it('niedopasowana specjalizacja wydłuża leczenie', async () => {
    const sys = setup();
    sys.hospitals.hospitals.push({
      ...hospital(13, 'Oddział Oparzeń', 'burn', 4, 28),
      beds: [],
    });
    const { v } = await loadAmbulance(sys); // potrzeba: urazy
    await sys.hospitals.choose(v.id, 13);
    await runUntil(sys, () => events(sys, 'hospital:admitted').length > 0);
    const [adm] = events(sys, 'hospital:admitted');
    expect(adm.fit).toBe(FIT.MISMATCH);
    expect(adm.treatmentSec).toBeCloseTo(
      balance.hospitals.treatmentSec.trauma * balance.hospitals.fit.mismatch.treatmentFactor,
    );
    expect(adm.treatmentSec).toBeGreaterThan(
      balance.hospitals.treatmentSec.trauma * balance.hospitals.fit.match.treatmentFactor,
    );
  });

  it('wstępne obłożenie zwalnia łóżka stopniowo', () => {
    const map = {
      ...asciiMap(['s'.repeat(10)], { depots: [depot('ambulance', 0, 0, 1)] }),
      hospitals: [hospital(11, 'Szpital', 'general', 6, 8)],
    };
    const sys = setupSystems(map);
    const h = new HospitalSystem({
      hospitals: map.hospitals,
      fleet: sys.fleet,
      incidents: sys.incidents,
      pathfinder: sys.pathfinder,
      bus: sys.bus,
      clock: sys.clock,
      cfg: balance.hospitals,
    });
    const initial = Math.floor(6 * balance.hospitals.initialOccupancy);
    expect(h.status()[0]).toMatchObject({ occupied: initial, free: 6 - initial });
    expect(h.status()[0].nextFreeSec).toBeGreaterThan(0);
  });
});

describe('ocena transportu', () => {
  const cfg = balance.scoring;
  const delivery = (over) => ({ count: 1, fit: FIT.MATCH, deliverySec: 20, ...over });

  it('poprawność: pełne dopasowanie 1, częściowe i niedopasowane mniej, nieprzewiezieni 0', () => {
    const score = (deliveries, total = deliveries.reduce((n, d) => n + d.count, 0)) =>
      transportScore({ total, deliveries }, cfg.transport);
    expect(score([delivery()]).score).toBe(1);
    const partial = score([delivery({ fit: FIT.PARTIAL })]);
    const mismatch = score([delivery({ fit: FIT.MISMATCH })]);
    expect(partial.correctness).toBeCloseTo(cfg.transport.fitCredit.partial);
    expect(mismatch.correctness).toBeCloseTo(cfg.transport.fitCredit.mismatch);
    expect(partial.score).toBeGreaterThan(mismatch.score);
    expect(score([delivery()], 2)).toMatchObject({ delivered: 1, total: 2 });
    expect(score([delivery()], 2).score).toBeCloseTo(0.5);
    expect(score([], 3).score).toBe(0);
  });

  it('czas dowozu: szybki dowóz pełne punkty, wolny zero', () => {
    const { fastSec, slowSec } = cfg.transport.delivery;
    const at = (deliverySec) =>
      transportScore({ total: 1, deliveries: [delivery({ deliverySec })] }, cfg.transport);
    expect(at(fastSec).timing).toBe(1);
    expect(at(slowSec).timing).toBe(0);
    expect(at(fastSec).score).toBeGreaterThan(at(slowSec).score);
    expect(at((fastSec + slowSec) / 2).timing).toBeCloseTo(0.5);
  });

  it('brak poszkodowanych: raport bez kategorii transportu i bez zmiany punktów', () => {
    const base = {
      id: 'inc-1',
      name: 'Pożar',
      templateId: 'officeFire',
      outcome: 'success',
      createdAtSec: 0,
      arrivedAtSec: 20,
      requiredServices: ['fire'],
      sentServices: ['fire'],
      peopleSaved: 0,
      infrastructureLoss: 0,
    };
    const report = buildReport([base], cfg);
    expect(report.categories.transport).toBeUndefined();
    expect(report.score).toBe(cfg.maxScore);
    expect(report.patientsTotal).toBe(0);
  });

  it('kategoria transportu wchodzi do raportu i obniża wynik za zły szpital', () => {
    const row = (patients) => ({
      id: 'inc-1',
      name: 'Kolizja',
      templateId: 'trafficCollision',
      outcome: 'success',
      createdAtSec: 0,
      arrivedAtSec: 20,
      requiredServices: ['ambulance'],
      sentServices: ['ambulance'],
      peopleSaved: 0,
      infrastructureLoss: 0,
      patients,
    });
    const good = buildReport([row({ total: 2, deliveries: [delivery({ count: 2 })] })], cfg);
    const bad = buildReport(
      [row({ total: 2, deliveries: [delivery({ count: 2, fit: FIT.MISMATCH })] })],
      cfg,
    );
    expect(good.categories.transport.score).toBe(1);
    expect(good.patientsTotal).toBe(2);
    expect(good.patientsDelivered).toBe(2);
    expect(good.score).toBe(cfg.maxScore);
    expect(bad.categories.transport.score).toBeLessThan(good.categories.transport.score);
    expect(bad.score).toBeLessThan(good.score);
  });

  it('ScoringSystem liczy dostawy także po zamknięciu zgłoszenia', async () => {
    const sys = setup();
    const scoring = new ScoringSystem({
      incidents: sys.incidents,
      bus: sys.bus,
      cfg,
      transport: true,
    });
    const { inc, v } = await loadAmbulance(sys);
    await runUntil(sys, () => inc.isClosed);
    let report = scoring.report();
    expect(report.categories.transport.score).toBe(0); // jeszcze nikogo nie dowieziono
    expect(report.patientsDelivered).toBe(0);
    await sys.hospitals.choose(v.id, 12);
    await runUntil(sys, () => v.state === S.IDLE);
    report = scoring.report();
    expect(report.patientsDelivered).toBe(3);
    expect(report.categories.transport.score).toBeGreaterThan(0.9);
    scoring.destroy();
  });

  it('mapa bez szpitali: poszkodowani nie wchodzą do oceny', () => {
    const sys = setup();
    const scoring = new ScoringSystem({ incidents: sys.incidents, bus: sys.bus, cfg });
    const inc = sys.incidents.spawn({ templateId: 'trafficCollision', position: { x: 4, y: 0 } });
    sys.incidents.close(inc, 'success');
    expect(scoring.report().categories.transport).toBeUndefined();
    scoring.destroy();
  });
});

describe('zapis dyżuru ze szpitalami', () => {
  it('łóżka i pacjenci na pokładzie wracają po wczytaniu migawki', async () => {
    const a = await buildWorld('02');
    const h = a.world.hospitals.hospitals[0];
    h.beds = [{ remainingSec: 12.5, fit: FIT.PARTIAL }];
    const state = captureShiftState(a.world);
    expect(state.hospitals.find((x) => x.id === h.id).beds).toEqual([
      { remainingSec: 12.5, fit: FIT.PARTIAL },
    ]);
    const b = await buildWorld('02');
    applyShiftState(b.world, state);
    expect(b.world.hospitals.hospitals[0].beds).toEqual([{ remainingSec: 12.5, fit: FIT.PARTIAL }]);
    await flush();
  });

  it('stary zapis bez szpitali nadal się wczytuje', async () => {
    const a = await buildWorld('02');
    const state = captureShiftState(a.world);
    delete state.hospitals;
    const b = await buildWorld('02');
    expect(() => applyShiftState(b.world, state)).not.toThrow();
    expect(b.world.fleet.vehicles.every((v) => v.patients === null)).toBe(true);
  });
});
