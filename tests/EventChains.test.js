import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/core/seededRng.js';
import { ShiftRunner } from '../src/systems/ShiftRunner.js';
import { buildTimeline } from '../src/systems/shiftTimeline.js';
import { validateShift } from '../src/systems/shiftValidation.js';
import { CityMap } from '../src/world/CityMap.js';
import {
  balance,
  incidentData,
  read,
  setupSystems,
  vehicleSpecs,
} from './support/incidentSetup.js';

const map = CityMap.fromTiled(
  JSON.parse(readFileSync(new URL('../assets/maps/test-city.tmj', import.meta.url), 'utf8')),
  'test-city.tmj',
);
const OFFICE = 'office-center';

// Kolizja w centrum biurowym -> pożar biura (po 30 s) -> wyciek / rozlew (po kolejnych 20 s).
const collisionAt = { x: 10, y: 14 };
const chain = (extra = {}) => [
  {
    atSec: 10,
    templateId: 'trafficCollision',
    districtIds: [OFFICE],
    position: collisionAt,
    then: [
      {
        afterSec: 30,
        templateId: 'officeFire',
        radiusTiles: 6,
        ...extra,
        then: [{ afterSec: 20, templateId: 'chemicalSpill', radiusTiles: 8 }],
      },
    ],
  },
];

function run(schedule) {
  const sys = setupSystems(map, { schedule, rng: createSeededRng(11) });
  const secs = (n) => {
    for (let i = 0; i < n; i++) sys.incidents.update(1000);
  };
  const created = () => sys.incidents.incidents.map((i) => i.templateId);
  return { ...sys, secs, created };
}

describe('zdarzenia złożone (łańcuchy)', () => {
  it('zgłoszenie nadrzędne generuje kolejne po czasie, a to następne', () => {
    const { secs, created, incidents } = run(chain());
    secs(9);
    expect(created()).toEqual([]);
    secs(1); // t = 10
    expect(created()).toEqual(['trafficCollision']);
    secs(29); // t = 39
    expect(created()).toEqual(['trafficCollision']);
    secs(1); // t = 40 = 10 + 30
    expect(created()).toEqual(['trafficCollision', 'officeFire']);
    secs(19);
    expect(created()).toHaveLength(2);
    secs(1); // t = 60 = 40 + 20
    expect(created()).toEqual(['trafficCollision', 'officeFire', 'chemicalSpill']);
    expect(incidents.followUps).toHaveLength(0);
  });

  it('następstwo wskazuje zgłoszenie nadrzędne i powstaje w jego pobliżu', () => {
    const { secs, incidents, events } = run(chain());
    secs(60);
    const [collision, fire, spill] = incidents.incidents;
    expect(collision.parentId).toBeNull();
    expect(fire.parentId).toBe(collision.id);
    expect(spill.parentId).toBe(fire.id);
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    expect(dist(fire.position, collision.position)).toBeLessThanOrEqual(6);
    expect(dist(spill.position, fire.position)).toBeLessThanOrEqual(8);
    expect(map.getBuilding(fire.position.x, fire.position.y)).toBeTruthy();
    expect(events.filter(([n]) => n === 'incident:chained').map(([, p]) => p)).toEqual([
      { id: fire.id, parentId: collision.id },
      { id: spill.id, parentId: fire.id },
    ]);
    const created = events.filter(([n]) => n === 'incident:created').map(([, p]) => p);
    expect(created.map((p) => p.parentId)).toEqual([null, collision.id, fire.id]);
  });

  it('ten sam harmonogram i ziarno dają te same miejsca zdarzeń', () => {
    const positions = () => {
      const r = run(chain());
      r.secs(60);
      return r.incidents.incidents.map((i) => i.position);
    };
    expect(positions()).toEqual(positions());
  });

  it('unlessResolved: szybkie opanowanie zdarzenia odwołuje następstwo', () => {
    const quick = run(chain({ unlessResolved: true }));
    quick.secs(15);
    const parent = quick.incidents.incidents[0];
    parent.assignUnit('u1', 'police');
    parent.unitArrived('u1');
    quick.incidents.close(parent, 'success');
    quick.secs(60);
    expect(quick.created()).toEqual(['trafficCollision']);
    expect(quick.incidents.followUps).toHaveLength(0);
  });

  it('unlessResolved: nieopanowane zdarzenie rodzi następstwo, a bez flagi - zawsze', () => {
    const slow = run(chain({ unlessResolved: true }));
    slow.secs(45);
    expect(slow.created()).toContain('officeFire');

    const always = run(chain());
    always.secs(15);
    const parent = always.incidents.incidents[0];
    parent.assignUnit('u1', 'police');
    parent.unitArrived('u1');
    always.incidents.close(parent, 'success');
    always.secs(30);
    expect(always.created()).toContain('officeFire');
  });

  it('poza promieniem następstwo trafia w najbliższe pasujące miejsce', () => {
    const { secs, created } = run([
      {
        atSec: 1,
        templateId: 'trafficCollision',
        districtIds: [OFFICE],
        position: collisionAt,
        then: [{ afterSec: 5, templateId: 'gasLeak', radiusTiles: 3 }],
      },
    ]);
    secs(10); // gasLeak występuje tylko w dzielnicy mieszkalnej - najbliższy kafel jest dalej niż promień
    expect(created()).toContain('gasLeak'); // znajduje najbliższy dostępny kafel
  });

  it('domyślny promień następstwa pochodzi z balance.incidents', () => {
    expect(balance.incidents.chainRadiusTiles).toBeGreaterThan(0);
    const { secs, incidents } = run([
      {
        atSec: 1,
        templateId: 'trafficCollision',
        districtIds: [OFFICE],
        position: collisionAt,
        then: [{ afterSec: 5, templateId: 'officeFire' }],
      },
    ]);
    secs(10);
    const [parent, child] = incidents.incidents;
    expect(
      Math.hypot(child.position.x - parent.position.x, child.position.y - parent.position.y),
    ).toBeLessThanOrEqual(balance.incidents.chainRadiusTiles);
  });
});

describe('harmonogram dyżuru z łańcuchami i awariami', () => {
  const shift = (patch = {}) => ({
    id: 'x',
    order: 1,
    name: 'x',
    districts: [OFFICE],
    durationSec: 300,
    seed: 1,
    briefing: { title: 't', paragraphs: ['p'] },
    start: { units: { fireTruck: 1 }, cameras: [6], budget: 0 },
    events: [
      {
        atSec: 10,
        templateId: 'trafficCollision',
        then: [{ afterSec: 30, templateId: 'officeFire' }],
      },
    ],
    stars: {
      1: { maxAvgReactionSec: 100, minSaved: 1, maxLost: 2 },
      2: { maxAvgReactionSec: 80, minSaved: 1, maxLost: 1 },
      3: { maxAvgReactionSec: 60, minSaved: 2, maxLost: 0 },
    },
    ...patch,
  });
  const ctx = {
    templates: incidentData.templates,
    vehicles: vehicleSpecs,
    districtIds: map.districts.map((d) => d.id),
    cameraSlotIds: map.cameraSlots.map((s) => s.id),
    radioEvents: ['shift:radio', 'shift:witness'],
  };
  const paths = (s) => validateShift(s, ctx).map((i) => i.path);

  it('buildTimeline przekazuje then i outages (posortowane)', () => {
    const s = shift({
      outages: [
        { atSec: 90, districtIds: [OFFICE] },
        { atSec: 20, districtIds: [OFFICE] },
      ],
    });
    const t = buildTimeline(s, createSeededRng(1), {});
    expect(t.incidents[0].then).toEqual(s.events[0].then);
    expect(t.outages.map((o) => o.atSec)).toEqual([20, 90]);
    expect(buildTimeline(shift(), createSeededRng(1), {}).outages).toEqual([]);
  });

  it('poprawny łańcuch i awaria przechodzą walidację', () => {
    expect(validateShift(shift({ outages: [{ atSec: 5, districtIds: [OFFICE] }] }), ctx)).toEqual(
      [],
    );
  });

  it('łańcuch: błędy w następstwach są zgłaszane ze ścieżką', () => {
    const bad = (then) =>
      paths(shift({ events: [{ atSec: 10, templateId: 'trafficCollision', then }] }));
    expect(bad([])).toContain('events[0].then');
    expect(bad([{ afterSec: 0, templateId: 'officeFire' }])).toContain(
      'events[0].then[0].afterSec',
    );
    expect(bad([{ afterSec: 5, templateId: 'nieMa' }])).toContain('events[0].then[0].templateId');
    expect(bad([{ afterSec: 5, templateId: 'gasLeak' }])).toContain('events[0].then[0].templateId');
    expect(bad([{ afterSec: 5, templateId: 'officeFire', foo: 1 }])).toContain(
      'events[0].then[0].foo',
    );
    expect(bad([{ afterSec: 500, templateId: 'officeFire' }])).toContain(
      'events[0].then[0].afterSec',
    );
    expect(bad([{ afterSec: 5, templateId: 'officeFire', unlessResolved: 'tak' }])).toContain(
      'events[0].then[0].unlessResolved',
    );
    expect(bad([{ afterSec: 5, templateId: 'officeFire', radiusTiles: -1 }])).toContain(
      'events[0].then[0].radiusTiles',
    );
  });

  it('łańcuch zbyt głęboki jest odrzucany', () => {
    let then = [{ afterSec: 1, templateId: 'trafficCollision' }];
    for (let i = 0; i < 5; i++) then = [{ afterSec: 1, templateId: 'trafficCollision', then }];
    const s = shift({ events: [{ atSec: 1, templateId: 'trafficCollision', then }] });
    expect(paths(s).some((p) => p.endsWith('.then'))).toBe(true);
  });

  it('następstwa liczą się do liczby zdarzeń w progach gwiazdek', () => {
    const s = shift();
    s.stars[3].minSaved = 2; // kolizja + pożar = 2 zdarzenia
    expect(validateShift(s, ctx)).toEqual([]);
    s.stars[3].minSaved = 3;
    expect(paths(s)).toContain('stars.3.minSaved');
  });

  it('awarie: dzielnica spoza dyżuru i zły czas są odrzucane', () => {
    const p = (outages) => paths(shift({ outages }));
    expect(p([{ atSec: 5, districtIds: ['residential'] }])).toContain('outages[0].districtIds[0]');
    expect(p([{ atSec: 5, districtIds: [] }])).toContain('outages[0].districtIds');
    expect(p([{ atSec: 999, districtIds: [OFFICE] }])).toContain('outages[0].atSec');
    expect(p('x')).toContain('outages');
  });

  it('dyżury z data/shifts: jest łańcuch i awaria zasilania', () => {
    const s04 = read('../../data/shifts/04-wieloetapowy.json');
    expect(s04.outages.length).toBeGreaterThan(0);
    expect(s04.events.some((e) => e.then?.length)).toBe(true);
    const s03 = read('../../data/shifts/03-centrum-biurowe.json');
    expect(s03.events.some((e) => e.then?.[0]?.unlessResolved)).toBe(true);
  });
});

describe('ShiftRunner a łańcuchy', () => {
  it('dyżur nie kończy się, dopóki czeka następstwo zdarzenia', () => {
    const sys = setupSystems(map, { schedule: chain(), rng: createSeededRng(3) });
    const runner = new ShiftRunner({
      shift: { id: 'x', name: 'x', durationSec: 500, start: { budget: 0 }, stars: {} },
      timeline: { messages: [], weather: [] },
      incidents: sys.incidents,
      bus: sys.bus,
      cfg: balance.shifts,
    });
    runner.start();
    sys.incidents.update(11000);
    const first = sys.incidents.incidents[0];
    first.assignUnit('u1', 'police');
    first.unitArrived('u1');
    sys.incidents.close(first, 'success');
    runner.update();
    expect(sys.incidents.active()).toHaveLength(0);
    expect(runner.ended).toBe(false); // pożar jeszcze nie wybuchł
    sys.incidents.update(30000);
    runner.update();
    expect(sys.incidents.active().map((i) => i.templateId)).toEqual(['officeFire']);
  });
});
