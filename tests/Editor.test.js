import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkShift, newShift, parseShift, parseTime, serializeShift } from '../editor/model.js';
import { loadEditorData, readShifts, saveShift } from '../editor/shiftStore.js';
import { createSeededRng } from '../src/core/seededRng.js';
import { buildShiftContext } from '../src/systems/shiftContext.js';
import { ShiftProgress } from '../src/systems/ShiftProgress.js';
import { buildTimeline } from '../src/systems/shiftTimeline.js';
import { CityMap } from '../src/world/CityMap.js';

const SHIFTS = fileURLToPath(new URL('../data/shifts/', import.meta.url));
let dir;
let ctx;
let shifts;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nexus-editor-'));
  cpSync(SHIFTS, dir, { recursive: true });
  const loaded = await loadEditorData(dir);
  ctx = buildShiftContext({ data: loaded.data, map: CityMap.fromTiled(loaded.mapJson) });
  shifts = loaded.shifts;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

// Dyżur wypełniony tak, jak zrobiłby to autor w formularzu.
function authored() {
  const s = newShift(shifts, ctx);
  Object.assign(s, { id: '07-test', name: 'Test' });
  s.briefing = { title: 'Odprawa', paragraphs: ['Zaczynamy.'], objectives: [] };
  return s;
}
const paths = (s) => checkShift(s, shifts, ctx).map((i) => i.path);

describe('walidacja w edytorze', () => {
  it('istniejące dyżury i nowo wypełniony przechodzą bez błędów', () => {
    for (const s of Object.values(shifts)) expect(checkShift(s, shifts, ctx)).toEqual([]);
    expect(checkShift(authored(), shifts, ctx)).toEqual([]);
  });

  it('pusty formularz wskazuje brakujące pola po nazwie', () => {
    expect(paths(newShift(shifts, ctx))).toEqual(
      expect.arrayContaining(['id', 'name', 'briefing.title', 'briefing.paragraphs']),
    );
  });

  it('łapie zajętą kolejność, złe id, miejsce i zarezerwowaną kamerę', () => {
    const s = authored();
    s.id = 'Zły Id';
    s.order = 1;
    s.start.cameras = [ctx.reservedSlotIds[0]];
    s.events[0].position = { x: 999, y: 0 };
    expect(paths(s)).toEqual(
      expect.arrayContaining(['id', 'order', 'start.cameras[0]', 'events[0].position']),
    );
  });

  it('miejsce musi pasować do szablonu (kolizja tylko na drodze)', () => {
    const s = authored();
    const incident = ctx.map.getBuilding;
    let tile;
    for (let x = 0; !tile; x++)
      for (let y = 0; y < ctx.map.height; y++) if (incident.call(ctx.map, x, y)) tile = { x, y };
    s.events[0].position = tile;
    expect(checkShift(s, shifts, ctx)[0].message).toContain('wymaga kafla drogi');
  });
});

describe('eksport i import', () => {
  it('każdy dyżur z gry przechodzi import -> eksport bez utraty danych', async () => {
    for (const [id, original] of Object.entries(shifts)) {
      expect(parseShift(serializeShift(original))).toEqual(original);
      expect(await saveShift(dir, original, { overwrite: true })).toMatchObject({ status: 200 });
      expect(readShifts(dir).shifts[id]).toEqual(original);
    }
  });

  it('nowy dyżur trafia do pliku, gra go odblokowuje i układa harmonogram', async () => {
    const s = authored();
    expect(await saveShift(dir, s)).toEqual({ status: 200, file: 'data/shifts/07-test.json' });
    const saved = parseShift(readFileSync(join(dir, '07-test.json'), 'utf8'));
    expect(saved).toEqual(s);
    const list = Object.values(readShifts(dir).shifts);
    const progress = new ShiftProgress({ getItem: () => null, setItem() {} }, 'k');
    expect(progress.isUnlocked(saved, list)).toBe(true);
    expect(buildTimeline(saved, createSeededRng(saved.seed), {}).incidents).toHaveLength(1);
  });

  it('nie nadpisuje bez zgody i nie zapisuje błędnych ani poza katalog', async () => {
    const s = authored();
    await saveShift(dir, s);
    expect(await saveShift(dir, s)).toEqual({ status: 409 });
    expect((await saveShift(dir, { ...s, name: '' }, { overwrite: true })).status).toBe(422);
    expect((await saveShift(dir, { ...s, id: '../x' })).status).toBe(422);
    expect(readShifts(dir).shifts['07-test'].name).toBe('Test');
  });

  it('czas w formacie m:ss i plik z BOM', () => {
    expect([parseTime('2:30'), parseTime('150'), parseTime('x')]).toEqual([150, 150, undefined]);
    expect(parseShift('\uFEFF{"id":"a"}')).toEqual({ id: 'a' });
    expect(() => parseShift('[]')).toThrow();
  });
});
