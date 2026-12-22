// Czysta logika edytora dyżurów (bez DOM) - testowana w tests/Editor.test.js.
import { validateShifts } from '../src/systems/shiftValidation.js';

export const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const PL = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };

// Domyślne id = kolejność i nazwa, np. "07-noc-w-porcie".
export function suggestId(order, name) {
  const slug = String(name ?? '')
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => PL[c])
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug ? `${String(order).padStart(2, '0')}-${slug}` : '';
}

export const eventKind = (ev) =>
  ev?.pool !== undefined ? 'pool' : ev?.message !== undefined ? 'message' : 'incident';

export function newEvent(kind, ctx, atSec = 30) {
  const templateId = Object.keys(ctx.templates)[0];
  if (kind === 'message') return { atSec, message: { kind: 'radio', text: '' } };
  if (kind === 'pool')
    return { fromSec: atSec, toSec: atSec + 60, count: 2, pool: [{ templateId, weight: 1 }] };
  return { atSec, templateId };
}

// Nowy dyżur: wartości startowe formularza (nie balans gry). requires: [] = dostępny od razu.
export function newShift(shifts, ctx) {
  const order = 1 + Math.max(0, ...Object.values(shifts).map((s) => s.order ?? 0));
  return {
    id: '',
    order,
    name: '',
    districts: [...ctx.districtIds],
    durationSec: 420,
    seed: order * 101,
    requires: [],
    briefing: { title: '', paragraphs: [], objectives: [] },
    start: {
      units: Object.fromEntries(Object.keys(ctx.vehicles).map((t) => [t, 1])),
      cameras: ctx.cameraSlotIds.filter((id) => !ctx.reservedSlotIds.includes(id)),
      budget: 8000,
    },
    weather: [],
    events: [newEvent('incident', { templates: { trafficCollision: true } })],
    stars: {
      1: { maxAvgReactionSec: 90, minSaved: 1, maxLost: 1 },
      2: { maxAvgReactionSec: 60, minSaved: 1, maxLost: 0 },
      3: { maxAvgReactionSec: 30, minSaved: 1, maxLost: 0 },
    },
  };
}

// shifts: { [nazwaPliku]: obiekt } z dysku. -> [{ path, message }] dla edytowanego dyżuru.
export function checkShift(shift, shifts, ctx) {
  const name = shift.id || '(nowy)';
  const others = { ...shifts };
  delete others[name];
  const file = `data/shifts/${name}.json`;
  // Edytowany na końcu: konflikt kolejności jest przypisany jemu.
  const issues = validateShifts({ ...others, [name]: shift }, ctx)
    .filter((i) => i.file === file)
    .map(({ path, message }) => ({ path, message }));
  if (shift.id && !ID_PATTERN.test(shift.id))
    issues.unshift({ path: 'id', message: 'dozwolone małe litery bez polskich znaków, cyfry i -' });
  return issues;
}

export const serializeShift = (shift) => `${JSON.stringify(shift, null, 2)}\n`;

export function parseShift(text) {
  const shift = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (shift === null || typeof shift !== 'object' || Array.isArray(shift))
    throw new Error('plik nie zawiera obiektu dyżuru');
  return shift;
}

export function formatTime(sec) {
  if (!Number.isFinite(sec)) return '';
  const rest = sec % 60;
  return `${Math.floor(sec / 60)}:${rest < 10 ? '0' : ''}${rest}`;
}

// "2:30" albo "150" -> sekundy; puste lub błędne -> undefined.
export function parseTime(text) {
  const m = /^\s*(?:(\d+):([0-5]?\d)|(\d+))\s*$/.exec(text);
  if (!m) return undefined;
  return m[3] !== undefined ? Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
}
