import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/core/seededRng.js';
import { simulateShift } from '../src/sim/ShiftSimulation.js';
import { loadGameData, upgradeEffects } from '../src/sim/nodeData.js';
import {
  MassEventSystem,
  countMassIncidents,
  massCongestion,
  massLevel,
  massSchedule,
  planMassEvent,
  planShiftMassEvents,
  validateMassEvents,
} from '../src/systems/MassEvents.js';
import { applyShiftState, captureShiftState } from '../src/systems/ShiftSnapshot.js';
import { validateShift } from '../src/systems/shiftValidation.js';
import { groupIncidents, massBannerView, sortIncidents } from '../src/ui/uiModel.js';
import { buildWorld, flush, gameData } from './support/shiftHarness.js';

const SHIFT = '06';
const clone = (o) => JSON.parse(JSON.stringify(o));

async function plan(eventId = 'concert-plac', startSec = 60, seed = 1) {
  const { data, map } = await gameData();
  const massData = data['mass-events'];
  return planMassEvent({
    id: 'mass-1',
    eventId,
    def: massData.events[eventId],
    data: massData,
    startSec,
    map,
    templates: data.incidents.templates,
    rng: createSeededRng(seed),
  });
}

describe('dane zdarzeń masowych', () => {
  it('data/mass-events.json jest poprawny (typy, strefy, fale)', async () => {
    const { data, map } = await gameData();
    const problems = validateMassEvents(data['mass-events'], {
      templates: data.incidents.templates,
      map,
    });
    expect(problems).toEqual([]);
    const types = new Set(Object.values(data['mass-events'].events).map((e) => e.type));
    expect(types).toEqual(new Set(['concert', 'match', 'transportFailure']));
  });

  it('odrzuca malejącą intensywność, złą liczbę poważnych i nieznane szablony', async () => {
    const { data, map } = await gameData();
    const bad = clone(data['mass-events']);
    const ev = bad.events['concert-plac'];
    ev.waves[1].minor = [{ templateId: 'crowdFaint', count: 1 }];
    ev.waves[2].major = ['crowdCrush', 'stageFire', 'crowdCrush'];
    ev.waves[0].minor.push({ templateId: 'brak', count: 1 });
    const text = validateMassEvents(bad, { templates: data.incidents.templates, map }).join('\n');
    expect(text).toContain('intensywność fal nie może maleć');
    expect(text).toContain('1-2 poważnych');
    expect(text).toContain('nieznany szablon');
  });

  it('odrzuca strefę poza mapą', async () => {
    const { data, map } = await gameData();
    const bad = clone(data['mass-events']);
    bad.events['mecz-stadion'].zone.rect = { x: 35, y: 25, w: 20, h: 10 };
    const text = validateMassEvents(bad, { templates: data.incidents.templates, map }).join('\n');
    expect(text).toContain('poza mapę');
  });
});

describe('harmonogram fal', () => {
  it('fale mają rosnącą liczbę zgłoszeń, a poważnych jest 1-2', async () => {
    const p = await plan();
    const { data } = await gameData();
    const minors = p.waves.map((w) => w.minor);
    expect(minors).toEqual([...minors].sort((a, b) => a - b));
    expect(minors.at(-1)).toBeGreaterThan(minors[0]);
    const majors = p.waves.reduce((n, w) => n + w.major, 0);
    expect(majors).toBeGreaterThanOrEqual(1);
    expect(majors).toBeLessThanOrEqual(2);
    expect(p.incidents).toHaveLength(
      countMassIncidents(data['mass-events'].events['concert-plac']),
    );
    expect(p.waves.reduce((n, w) => n + w.count, 0)).toBe(p.incidents.length);
  });

  it('zgłoszenia leżą w strefie i w oknie swojej fali (czas względem startu)', async () => {
    const p = await plan('concert-plac', 100);
    const { data } = await gameData();
    const def = data['mass-events'].events['concert-plac'];
    for (const inc of p.incidents) {
      const { rect } = p;
      expect(inc.position.x).toBeGreaterThanOrEqual(rect.x);
      expect(inc.position.x).toBeLessThan(rect.x + rect.w);
      expect(inc.position.y).toBeGreaterThanOrEqual(rect.y);
      expect(inc.position.y).toBeLessThan(rect.y + rect.h);
      const wave = def.waves[inc.massWave - 1];
      expect(inc.atSec).toBeGreaterThanOrEqual(100 + wave.offsetSec);
      expect(inc.atSec).toBeLessThanOrEqual(100 + wave.offsetSec + wave.spreadSec);
      expect(inc.massEventId).toBe('mass-1');
    }
    const times = p.incidents.map((i) => i.atSec);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('ten sam seed daje ten sam plan, inny seed inne pozycje', async () => {
    const a = await plan('concert-plac', 60, 5);
    const b = await plan('concert-plac', 60, 5);
    const c = await plan('concert-plac', 60, 6);
    expect(b.incidents).toEqual(a.incidents);
    expect(c.incidents).not.toEqual(a.incidents);
  });

  it('każdy z trzech typów da się zaplanować na mapie', async () => {
    for (const id of ['concert-plac', 'mecz-stadion', 'awaria-tramwajowa']) {
      const p = await plan(id);
      expect(p.incidents.length).toBeGreaterThan(5);
    }
  });

  it('dyżur 06 trafia do harmonogramu zgłoszeń świata', async () => {
    const { world, shift } = await buildWorld(SHIFT);
    const { data, map } = await gameData();
    const plans = planShiftMassEvents({
      shift,
      data: data['mass-events'],
      map,
      templates: data.incidents.templates,
      rng: createSeededRng(shift.seed + 2),
    });
    const scheduled = world.incidents.schedule.filter((s) => s.massEventId);
    expect(scheduled).toHaveLength(massSchedule(plans).length);
    expect(scheduled).toHaveLength(25);
  });
});

describe('zdarzenia na szynie', () => {
  it('mass:start, kolejne mass:wave i mass:end padają po razie, w kolejności', async () => {
    const { world, bus } = await buildWorld(SHIFT);
    const seen = [];
    for (const name of ['mass:start', 'mass:wave', 'mass:end'])
      bus.on(name, (p) => seen.push([name, p]));
    world.start();
    let guard = 0;
    while (world.incidents.timeSec < 340 && guard++ < 10000) world.step(100);
    expect(seen.map(([n]) => n)).toEqual([
      'mass:start',
      'mass:wave',
      'mass:wave',
      'mass:wave',
      'mass:wave',
      'mass:end',
    ]);
    const waves = seen.filter(([n]) => n === 'mass:wave').map(([, p]) => p);
    expect(waves.map((w) => w.wave)).toEqual([1, 2, 3, 4]);
    expect(waves.map((w) => w.count)).toEqual([4, 5, 7, 9]);
    expect(waves[3].major).toBe(1);
    expect(seen[0][1]).toMatchObject({ id: 'mass-1', waves: 4, incidents: 25 });
    await flush();
  });

  it('zgłoszenia z fal niosą massEventId w incident:created', async () => {
    const { world, bus } = await buildWorld(SHIFT);
    const created = [];
    bus.on('incident:created', (p) => created.push(p));
    world.start();
    while (world.incidents.timeSec < 150) world.step(100);
    const mass = created.filter((c) => c.massEventId === 'mass-1');
    expect(mass.length).toBeGreaterThan(8);
    expect(created.some((c) => c.massEventId === null)).toBe(false); // dyżur zaczyna się od fali
    for (const inc of world.incidents.incidents.filter((i) => i.massEventId))
      expect(inc.massWave).toBeGreaterThan(0);
    await flush();
  });
});

describe('wpływ na zatłoczenie dróg', () => {
  const NEAR = { x: 30, y: 8 }; // aleja przy placu
  const FAR = { x: 9, y: 20 }; // druga strona miasta (poza promieniem)

  it('korek rośnie przed startem, trzyma się w trakcie i opada po końcu', async () => {
    const { world } = await buildWorld(SHIFT);
    const at = (t) => {
      world.incidents.timeSec = t;
      world.massEvents.refresh();
      return world.traffic.congestionAt(NEAR.x, NEAR.y);
    };
    const base = at(0);
    const ramp = at(40); // 20 s po początku narastania (start 60, rampSec 40)
    const live = at(120);
    const after = at(60 + 240 + 30);
    const done = at(60 + 240 + 61);
    expect(ramp).toBeGreaterThan(base);
    expect(live).toBeGreaterThan(ramp);
    expect(after).toBeLessThan(live);
    expect(after).toBeGreaterThan(done);
    expect(done).toBeCloseTo(base, 10);
    const peak = world.massEvents.plans[0].congestion.peak;
    expect(live - base).toBeLessThanOrEqual(peak + 1e-9);
    expect(live - base).toBeGreaterThan(0.2);
  });

  it('daleka droga nie zmienia zatłoczenia, a ETA do strefy rośnie', async () => {
    const { world } = await buildWorld(SHIFT);
    const far = () => world.traffic.congestionAt(FAR.x, FAR.y);
    world.incidents.timeSec = 0;
    world.massEvents.refresh();
    const farBase = far();
    const speedBase = world.traffic.speedMultiplier(NEAR.x, NEAR.y);
    world.incidents.timeSec = 120;
    world.massEvents.refresh();
    expect(far()).toBe(farBase);
    expect(world.traffic.speedMultiplier(NEAR.x, NEAR.y)).toBeLessThan(speedBase);
  });

  it('Zielona Fala zdejmuje część korka także z dodatkowego zatłoczenia', async () => {
    const { world } = await buildWorld(SHIFT);
    world.incidents.timeSec = 120;
    world.massEvents.refresh();
    const seg = world.traffic.segmentOfTile.get(`${NEAR.x},${NEAR.y}`);
    const jam = world.traffic.congestionAt(NEAR.x, NEAR.y);
    world.traffic.setRelief(seg.from, true);
    expect(world.traffic.congestionAt(NEAR.x, NEAR.y)).toBeLessThan(jam);
    world.traffic.setRelief(seg.from, false);
    expect(world.traffic.congestionAt(NEAR.x, NEAR.y)).toBe(jam);
  });

  it('funkcje czyste: poziom i spadek z odległością od strefy', async () => {
    const p = await plan('concert-plac', 100);
    expect(massLevel(p, 0)).toBe(0);
    expect(massLevel(p, 100 - p.congestion.rampSec / 2)).toBeCloseTo(0.5);
    expect(massLevel(p, 150)).toBe(1);
    expect(massLevel(p, p.endSec + p.congestion.decaySec)).toBe(0);
    const inside = massCongestion(p, 1, p.rect.x, p.rect.y);
    const edge = massCongestion(p, 1, p.rect.x - 3, p.rect.y);
    expect(inside).toBeCloseTo(p.congestion.peak);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(inside);
    expect(massCongestion(p, 1, p.rect.x - p.congestion.radiusTiles, p.rect.y)).toBe(0);
  });
});

describe('grupowanie na liście i baner', () => {
  const inc = (id, severity, massEventId = null, extra = {}) => ({
    id,
    severity,
    massEventId,
    isClosed: false,
    createdAtSec: Number(id.slice(1)),
    ...extra,
  });

  it('zgłoszenia z jednego wydarzenia trafiają pod wspólny nagłówek', () => {
    const list = sortIncidents([
      inc('a1', 2),
      inc('m2', 1, 'mass-1'),
      inc('m3', 4, 'mass-1'),
      inc('a4', 3),
      inc('m5', 2, 'mass-1', { isClosed: true }),
    ]);
    const out = groupIncidents(list, [{ id: 'mass-1', name: 'Koncert' }]);
    expect(out.map((e) => e.kind)).toEqual(['group', 'incident', 'incident']);
    const group = out[0];
    expect(group.name).toBe('Koncert');
    expect(group.items.map((i) => i.id)).toEqual(['m3', 'm2', 'm5']); // priorytet, zamknięte na końcu
    expect(group.active).toBe(2);
    expect(group.maxSeverity).toBe(4);
    expect(out.slice(1).map((e) => e.incident.id)).toEqual(['a4', 'a1']);
  });

  it('bez zdarzenia masowego lista zostaje płaska', () => {
    const list = sortIncidents([inc('a1', 2), inc('a2', 5)]);
    expect(groupIncidents(list).every((e) => e.kind === 'incident')).toBe(true);
  });

  it('migawka UI oznacza zgłoszenia i podaje stan wydarzenia (odliczanie, liczniki)', async () => {
    const { world } = await buildWorld(SHIFT);
    world.start();
    world.incidents.timeSec = 40;
    world.massEvents.refresh();
    expect(world.massEvents.status()[0]).toMatchObject({ phase: 'upcoming', countdownSec: 20 });
    while (world.incidents.timeSec < 130) world.step(100);
    const [ev] = world.massEvents.status();
    expect(ev.phase).toBe('live');
    expect(ev.countdownSec).toBeCloseTo(60 + 240 - world.incidents.timeSec, 0);
    expect(ev.active).toBe(world.incidents.active().filter((i) => i.massEventId).length);
    expect(ev.wave).toBe(2); // fale w 60 s i 100 s, trzecia dopiero w 140 s
    const view = massBannerView(ev);
    expect(view.label).toBe('Do końca');
    expect(view.active).toBe(`Aktywne zgłoszenia: ${ev.active}`);
    expect(view.wave).toBe('Fala 2/4');
    expect(view.countdown).toMatch(/^\d+:\d{2}$/);
    await flush();
  });

  it('baner pojawia się dopiero w oknie zapowiedzi', async () => {
    const { world } = await buildWorld(SHIFT);
    world.incidents.timeSec = 0;
    expect(world.massEvents.status()).toEqual([]);
    world.incidents.timeSec = 60 - world.massEvents.announceLeadSec;
    expect(world.massEvents.status()).toHaveLength(1);
    world.incidents.timeSec = 60 + 240 + 1; // po końcu, ale zgłoszenia jeszcze trwają
    expect(world.massEvents.status()).toEqual([]);
  });
});

describe('zapis dyżuru', () => {
  it('po wczytaniu zostaje przypisanie do wydarzenia i nie ma powtórnego mass:start', async () => {
    const a = await buildWorld(SHIFT);
    a.world.start();
    while (a.world.incidents.timeSec < 110) a.world.step(100);
    const state = captureShiftState(a.world);
    expect(state).not.toBeNull();
    const savedMass = a.world.incidents.incidents.filter((i) => i.massEventId);
    expect(savedMass.length).toBeGreaterThan(0);

    const b = await buildWorld(SHIFT);
    const events = [];
    for (const name of ['mass:start', 'mass:wave'])
      b.bus.on(name, (p) => events.push([name, p.wave]));
    applyShiftState(b.world, state);
    b.world.start();
    b.world.step(100);
    expect(b.world.incidents.incidents.filter((i) => i.massEventId)).toHaveLength(savedMass.length);
    expect(b.world.incidents.get(savedMass[0].id).massWave).toBe(savedMass[0].massWave);
    expect(events).toEqual([]); // wszystko do 110 s już ogłoszone
    while (b.world.incidents.timeSec < 135) b.world.step(100);
    expect(events).toEqual([]); // następna fala dopiero w 140 s
    while (b.world.incidents.timeSec < 145) b.world.step(100);
    expect(events).toEqual([['mass:wave', 3]]);
    await flush();
  });
});

describe('dyżur 06: wydarzenie masowe', () => {
  it('ma najwyższy numer w kampanii i przechodzi walidację', async () => {
    const { data, map, shifts } = await loadGameData();
    expect(shifts.at(-1).id).toBe('06-wydarzenie-masowe');
    expect(shifts.at(-1).massEvents).toEqual([{ eventId: 'concert-plac', atSec: 60 }]);
    const ctx = {
      templates: data.incidents.templates,
      vehicles: data.vehicles,
      districtIds: map.districts.map((d) => d.id),
      cameraSlotIds: map.cameraSlots.map((s) => s.id),
      radioEvents: Object.values(data.radio.topics).map((t) => t.event),
      zones: data.zones,
      massEvents: data['mass-events'],
    };
    expect(validateShift(shifts.at(-1), ctx)).toEqual([]);
    const bad = clone(shifts.at(-1));
    bad.massEvents = [{ eventId: 'nie-ma', atSec: 10 }];
    expect(validateShift(bad, ctx).map((i) => i.path)).toContain('massEvents[0].eventId');
    const late = clone(shifts.at(-1));
    late.massEvents = [{ eventId: 'concert-plac', atSec: 500 }];
    expect(validateShift(late, ctx).map((i) => i.path)).toContain('massEvents[0].atSec');
  });

  it('zgłoszeń naraz jest więcej niż jednostek, więc trzeba wybierać i rozkładać wozy', async () => {
    const { world, shift } = await buildWorld(SHIFT);
    const units = world.fleet.vehicles.length;
    expect(units).toBe(7);
    world.start();
    let peak = 0;
    while (world.incidents.timeSec < 240) {
      world.step(100);
      peak = Math.max(peak, world.incidents.active().length);
    }
    expect(peak).toBeGreaterThan(units); // bez reakcji gracza zalega więcej niż wozów
    expect(
      shift.start.units.fireTruck + shift.start.units.ambulance + shift.start.units.policeCar,
    ).toBe(units);
    await flush();
  });

  it('wymaga priorytetyzacji: ekspert zalicza dyżur, początkujący nie', async () => {
    const { data, map, shifts } = await loadGameData();
    const shift = shifts.at(-1);
    const run = (skill, seed) =>
      simulateShift({
        data,
        map,
        shift,
        upgrades: upgradeEffects(data),
        skill: data.balance.sim.skills[skill],
        seed,
      });
    const expert = await run('expert', 1);
    const novice = await run('novice', 1);
    expect(expert.stars).toBeGreaterThanOrEqual(2);
    expect(novice.stars).toBe(0);
    expect(expert.stats.saved).toBeGreaterThan(novice.stats.saved + 5);
    expect(expert.stats.total).toBe(26);
  });
});

describe('MassEventSystem bez wydarzeń', () => {
  it('nic nie emituje i nie zmienia korka', async () => {
    const { world } = await buildWorld('01');
    expect(world.massEvents.hasEvents).toBe(false);
    expect(world.massEvents.status()).toEqual([]);
    expect(world.massEvents.congestionAt(30, 8)).toBe(0);
    expect(world.massEvents).toBeInstanceOf(MassEventSystem);
  });
});
