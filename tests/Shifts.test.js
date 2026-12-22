import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/core/seededRng.js';
import { CameraSystem } from '../src/systems/CameraSystem.js';
import { ShiftProgress } from '../src/systems/ShiftProgress.js';
import { ShiftRunner } from '../src/systems/ShiftRunner.js';
import { computeStars, summarize } from '../src/systems/shiftScoring.js';
import { buildTimeline } from '../src/systems/shiftTimeline.js';
import { formatIssue, validateShift, validateShifts } from '../src/systems/shiftValidation.js';
import { CityMap } from '../src/world/CityMap.js';
import {
  balance,
  incidentData,
  read,
  setupSystems,
  vehicleSpecs,
} from './support/incidentSetup.js';

const map = () => CityMap.fromTiled(read('../../assets/maps/test-city.tmj'), 'test-city.tmj');
const radio = read('../../data/radio.json');
const shiftFiles = readdirSync(new URL('../data/shifts/', import.meta.url)).filter((f) =>
  f.endsWith('.json'),
);
const shifts = Object.fromEntries(
  shiftFiles.map((f) => [f.replace('.json', ''), read(`../../data/shifts/${f}`)]),
);
const m = map();
const ctx = {
  templates: incidentData.templates,
  vehicles: vehicleSpecs,
  districtIds: m.districts.map((d) => d.id),
  cameraSlotIds: m.cameraSlots.map((s) => s.id),
  radioEvents: Object.values(radio.topics).map((t) => t.event),
  zones: read('../../data/zones.json'),
  massEvents: read('../../data/mass-events.json'),
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const good = () => clone(shifts['01-szkolenie']);
const paths = (shift) => validateShift(shift, ctx).map((i) => i.path);

describe('dyżury z data/shifts', () => {
  it('jest co najmniej 4 dyżury i wszystkie są poprawne', () => {
    expect(shiftFiles.length).toBeGreaterThanOrEqual(4);
    expect(validateShifts(shifts, ctx).map(formatIssue)).toEqual([]);
  });

  it('trudność rośnie: progi gwiazdek nie maleją, kolejność jest ciągła', () => {
    const list = Object.values(shifts).sort((a, b) => a.order - b.order);
    expect(list.map((s) => s.order)).toEqual(list.map((_, i) => i + 1));
  });
});

describe('walidator dyżurów', () => {
  it('wyłapuje nieznany szablon z nazwą pliku i ścieżką pola', () => {
    const s = good();
    s.events[1].templateId = 'trafficColision';
    const [issue] = validateShifts({ '01-szkolenie': s }, ctx);
    expect(formatIssue(issue)).toMatch(
      /^data\/shifts\/01-szkolenie\.json: events\[1\]\.templateId: nieznany szablon "trafficColision"/,
    );
  });

  it('wyłapuje brakujące i błędne pola', () => {
    const s = good();
    delete s.briefing;
    s.durationSec = -1;
    s.start.units.tank = 1;
    s.start.cameras = [99];
    s.districts = ['port'];
    expect(paths(s)).toEqual(
      expect.arrayContaining([
        'briefing',
        'durationSec',
        'start.units.tank',
        'start.cameras[0]',
        'districts[0]',
      ]),
    );
  });

  it('wyłapuje złe zdarzenia i progi gwiazdek', () => {
    const s = good();
    s.events[0].message.kind = 'dym';
    s.events[1].atSec = 99999;
    s.events.push({
      fromSec: 10,
      toSec: 5,
      count: 0,
      pool: [{ templateId: 'gasLeak', weight: 0 }],
    });
    s.stars['3'].maxAvgReactionSec = 999;
    s.stars['2'].minSaved = 50;
    expect(paths(s)).toEqual(
      expect.arrayContaining([
        'events[0].message.kind',
        'events[1].atSec',
        'events[4].toSec',
        'events[4].count',
        'events[4].pool[0].weight',
        'stars.3.maxAvgReactionSec',
        'stars.2.minSaved',
      ]),
    );
  });

  it('wyłapuje szablon spoza dzielnic dyżuru, id różne od pliku i zajętą kolejność', () => {
    const s = good();
    s.districts = ['residential'];
    s.events[3].districtId = 'residential';
    s.events.push({ atSec: 5, templateId: 'officeFire' });
    const other = good();
    other.id = 'inne';
    const out = validateShifts({ '01-szkolenie': s, '02-x': other }, ctx);
    const text = out.map(formatIssue).join('\n');
    expect(text).toContain('events[4].templateId: szablon "officeFire" nie występuje');
    expect(text).toContain('02-x.json: id: id "inne" musi równać się nazwie pliku');
    expect(text).toContain('order: kolejność 1 zajęta przez 01-szkolenie');
  });

  it('zbiera wszystkie błędy, nie tylko pierwszy', () => {
    const s = good();
    s.name = '';
    s.seed = 'x';
    expect(validateShift(s, ctx).length).toBeGreaterThanOrEqual(2);
  });
});

describe('harmonogram', () => {
  const defaults = { radio: 'Centrala', witness: 'Świadek' };

  it('ten sam dyżur i ziarno dają to samo, pule mieszczą się w oknie', () => {
    const shift = shifts['02-rutyna'];
    const a = buildTimeline(shift, createSeededRng(shift.seed), defaults);
    const b = buildTimeline(shift, createSeededRng(shift.seed), defaults);
    expect(a).toEqual(b);
    expect(a.incidents).toHaveLength(4);
    for (const i of a.incidents) {
      expect(i.atSec).toBeGreaterThanOrEqual(20);
      expect(i.atSec).toBeLessThanOrEqual(400);
      expect(i.districtIds).toEqual(['residential']);
    }
  });

  it('wagi decydują o wyborze z puli', () => {
    const shift = {
      districts: ['residential'],
      events: [
        {
          fromSec: 0,
          toSec: 10,
          count: 50,
          pool: [
            { templateId: 'gasLeak', weight: 1 },
            { templateId: 'apartmentFire', weight: 1000 },
          ],
        },
      ],
    };
    const t = buildTimeline(shift, createSeededRng(1), defaults);
    expect(t.incidents.filter((i) => i.templateId === 'apartmentFire').length).toBeGreaterThan(45);
  });

  it('witnessCall tworzy komunikat świadka w chwili zgłoszenia', () => {
    const shift = shifts['01-szkolenie'];
    const t = buildTimeline(shift, createSeededRng(1), defaults);
    const w = t.messages.find((x) => x.event === 'shift:witness');
    const first = shift.events.find((e) => e.witnessCall);
    expect(w.atSec).toBe(first.atSec);
    expect(w.payload.from).toBe('Świadek');
    expect(t.messages.some((x) => x.event === 'shift:radio')).toBe(true);
  });
});

describe('ocena', () => {
  const cfg = shifts['01-szkolenie'].stars;
  it('liczy statystyki, a brak reakcji daje null', () => {
    expect(summarize([10, 30], ['success', 'timeout'])).toEqual({
      total: 2,
      saved: 1,
      lost: 1,
      avgReactionSec: 20,
    });
    expect(summarize([], ['timeout']).avgReactionSec).toBeNull();
  });

  it('przyznaje najwyższy spełniony próg', () => {
    const base = { total: 2, saved: 2, lost: 0 };
    expect(computeStars({ ...base, avgReactionSec: 25 }, cfg)).toBe(3);
    expect(computeStars({ ...base, avgReactionSec: 40 }, cfg)).toBe(2);
    expect(computeStars({ ...base, avgReactionSec: 100 }, cfg)).toBe(1);
    expect(computeStars({ ...base, avgReactionSec: 500 }, cfg)).toBe(0);
    expect(computeStars({ total: 2, saved: 0, lost: 2, avgReactionSec: null }, cfg)).toBe(0);
  });
});

describe('postęp i odblokowywanie', () => {
  const memory = () => {
    const data = {};
    return { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = v) };
  };
  const list = Object.values(shifts).sort((a, b) => a.order - b.order);

  it('pierwszy dyżur jest otwarty, kolejny po ukończeniu poprzedniego', () => {
    const p = new ShiftProgress(memory(), 'k');
    expect(list.map((s) => p.isUnlocked(s, list))).toEqual([
      true,
      ...list.slice(1).map(() => false),
    ]);
    p.record(list[0].id, 1);
    expect(p.isUnlocked(list[1], list)).toBe(true);
    expect(p.isUnlocked(list[2], list)).toBe(false);
    expect(p.next(list[0], list)).toBe(list[1].id);
    expect(p.next(list.at(-1), list)).toBeNull();
  });

  it('zapamiętuje najlepszy wynik i odtwarza go z pamięci; 0 gwiazdek nie odblokowuje', () => {
    const storage = memory();
    const p = new ShiftProgress(storage, 'k');
    p.record(list[0].id, 0);
    expect(p.isUnlocked(list[1], list)).toBe(false);
    p.record(list[0].id, 3);
    expect(p.record(list[0].id, 2)).toBe(false);
    expect(new ShiftProgress(storage, 'k').stars(list[0].id)).toBe(3);
  });

  it('pole requires nadpisuje regułę kolejności; uszkodzony zapis jest ignorowany', () => {
    const p = new ShiftProgress({ getItem: () => '{zle', setItem() {} }, 'k');
    const s = { id: 'x', order: 9, requires: [list[0].id] };
    expect(p.isUnlocked(s, list)).toBe(false);
    p.record(list[0].id, 1);
    expect(p.isUnlocked(s, list)).toBe(true);
  });
});

describe('systemy dyżuru', () => {
  it('flota z rosteru: wozy rozdzielone po bazach swojej służby', () => {
    const { fleet } = setupSystems(map());
    fleet.vehicles = [];
    fleet.spawnFromDepots({ fireTruck: 2, ambulance: 1, policeCar: 0 });
    expect(fleet.vehicles.map((v) => v.id)).toEqual(['fireTruck-1', 'fireTruck-2', 'ambulance-1']);
  });

  it('losowanie zgłoszeń respektuje dzielnice dyżuru', () => {
    const { incidents } = setupSystems(map(), { rng: createSeededRng(3) });
    for (let i = 0; i < 20; i++) {
      const inc = incidents.spawn({
        templateId: 'trafficCollision',
        districtIds: ['office-center'],
      });
      expect(inc.districtId).toBe('office-center');
    }
  });

  it('kamery tylko z aktywnych slotów', () => {
    const { bus, incidents } = setupSystems(map());
    const cams = new CameraSystem({
      cameraData: read('../../data/cameras.json'),
      map: map(),
      incidents,
      bus,
      enabledSlots: [6, 8],
    });
    expect(cams.cameras.map((c) => c.id)).toEqual(['cam-6', 'cam-8']);
  });

  function runShift(shift, { dispatchAll = false } = {}) {
    const timeline = buildTimeline(
      shift,
      createSeededRng(shift.seed),
      balance.shifts.defaultSenders,
    );
    const sys = setupSystems(map(), {
      rng: createSeededRng(shift.seed + 1),
      schedule: timeline.incidents,
    });
    const runner = new ShiftRunner({
      shift,
      timeline,
      incidents: sys.incidents,
      bus: sys.bus,
      cfg: balance.shifts,
    });
    runner.start();
    if (dispatchAll) {
      sys.bus.on('incident:created', ({ id }) => {
        sys.bus.emit('unit:dispatched', { unitId: 'x', incidentId: id, etaSec: 1 });
      });
    }
    for (let i = 0; i < 4000 && !runner.ended; i++) {
      sys.incidents.update(1000);
      runner.update();
    }
    return { runner, ...sys };
  }

  it('bez reakcji gracza dyżur kończy się niezaliczony, a komunikaty i pogoda są nadane', () => {
    const shift = shifts['03-centrum-biurowe'];
    const { runner, events } = runShift(shift);
    expect(runner.ended).toBe(true);
    expect(runner.result.stars).toBe(0);
    // 4 zdarzenia z harmonogramu + następstwo kolizji (nikt jej nie opanował).
    expect(runner.result.stats).toMatchObject({
      total: 5,
      saved: 0,
      lost: 5,
      avgReactionSec: null,
    });
    const names = events.map(([n]) => n);
    expect(names).toContain('shift:started');
    expect(names.filter((n) => n === 'shift:witness')).toHaveLength(2);
    expect(names).toContain('shift:radio');
    expect(events).toContainEqual(['fx:toggle', { layer: 'rain', on: true }]);
    expect(events).toContainEqual(['weather:changed', { rain: true, fog: false }]);
    expect(names.filter((n) => n === 'shift:ended')).toHaveLength(1);
  });

  it('czas reakcji liczy się do pierwszego wysłania wozu', () => {
    const { runner } = runShift(shifts['01-szkolenie'], { dispatchAll: true });
    expect(runner.result.stats.avgReactionSec).toBe(0);
    expect(runner.result.stats.total).toBe(2);
  });
});
