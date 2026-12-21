// Zapis dyżuru w toku: osobny plik od zapisu kampanii (SaveStore). Koperta z wersją, sumą kontrolną
// i migracjami; uszkodzony albo nowszy zapis trafia do kwarantanny i nie blokuje gry.
// Adapter pamięci jak w SaveStore: { read, write, quarantine?, clear? }.
export const SHIFT_SAVE_VERSION = 1;
export const SHIFT_SAVE_MAGIC = 'nexus-shift-save';
const MAX_SAVE_BYTES = 1_000_000;

// MIGRATIONS[n] zamienia migawkę wersji n na n + 1. Kolejne zmiany formatu dopisz tutaj
// (i podnieś SHIFT_SAVE_VERSION).
export const SHIFT_MIGRATIONS = {};

const NON_FINITE = '$num';

// JSON zachowujący Infinity / -Infinity / NaN (zwykły JSON.stringify zamienia je na null).
export function encodeJson(value) {
  return JSON.stringify(value, (_key, v) =>
    typeof v === 'number' && !Number.isFinite(v) ? { [NON_FINITE]: String(v) } : v,
  );
}

export function decodeJson(text) {
  return JSON.parse(text, (_key, v) =>
    v !== null && typeof v === 'object' && !Array.isArray(v) && NON_FINITE in v
      ? Number(v[NON_FINITE])
      : v,
  );
}

// FNV-1a 32 bity: wystarcza do wykrycia ucięcia i przypadkowych uszkodzeń pliku.
export function checksum(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// meta: { shiftId, elapsedSec } do menu (bez parsowania całej migawki).
export function serializeShiftSave(state, { shiftId, elapsedSec, now = Date.now() }) {
  const payload = encodeJson(state);
  return JSON.stringify({
    magic: SHIFT_SAVE_MAGIC,
    version: SHIFT_SAVE_VERSION,
    savedAt: now,
    shiftId,
    elapsedSec,
    checksum: checksum(payload),
    payload,
  });
}

// -> { ok: true, state, meta, migrated }
//  | { ok: false, reason: 'tooBig' | 'corrupt' | 'checksum' | 'newer' | 'invalid', detail }
export function parseShiftSave(
  text,
  { version = SHIFT_SAVE_VERSION, migrations = SHIFT_MIGRATIONS } = {},
) {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_SAVE_BYTES) {
    return { ok: false, reason: 'tooBig', detail: 'zapis jest pusty lub zbyt duży' };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, reason: 'corrupt', detail: err.message };
  }
  if (data === null || typeof data !== 'object' || data.magic !== SHIFT_SAVE_MAGIC) {
    return { ok: false, reason: 'corrupt', detail: 'to nie jest zapis dyżuru' };
  }
  if (!Number.isInteger(data.version) || data.version < 1) {
    return { ok: false, reason: 'corrupt', detail: 'nieznana wersja zapisu' };
  }
  if (data.version > version) {
    return { ok: false, reason: 'newer', detail: `zapis z nowszej wersji gry (${data.version})` };
  }
  if (typeof data.payload !== 'string' || checksum(data.payload) !== data.checksum) {
    return {
      ok: false,
      reason: 'checksum',
      detail: 'suma kontrolna nie zgadza się (plik uszkodzony)',
    };
  }
  let state;
  try {
    state = decodeJson(data.payload);
    for (let v = data.version; v < version; v++) {
      if (!migrations[v]) throw new Error(`brak migracji z wersji ${v}`);
      state = migrations[v](state);
    }
  } catch (err) {
    return { ok: false, reason: 'invalid', detail: err.message };
  }
  if (state === null || typeof state !== 'object' || typeof state.shiftId !== 'string') {
    return { ok: false, reason: 'invalid', detail: 'brak identyfikatora dyżuru' };
  }
  return {
    ok: true,
    state,
    migrated: data.version < version,
    meta: {
      shiftId: data.shiftId,
      elapsedSec: data.elapsedSec,
      savedAt: data.savedAt,
      version: data.version,
    },
  };
}

export class ShiftSaveStore {
  constructor({ adapter }) {
    this.adapter = adapter;
    this.queue = Promise.resolve();
    this.lastError = null;
    this.meta = null; // { shiftId, elapsedSec, savedAt } ostatniego dobrego zapisu (dla menu)
  }

  get hasSave() {
    return this.meta !== null;
  }

  // -> { status: 'none' | 'ok' | 'migrated' | 'recovered', state?, meta?, reason? }.
  // Uszkodzony zapis idzie do kwarantanny i znika z miejsca zapisu: gra wraca do menu.
  async load() {
    let text = null;
    try {
      text = await this.adapter.read();
    } catch (err) {
      this.lastError = err;
    }
    if (text === null || text === undefined) {
      this.meta = null;
      return { status: 'none' };
    }
    const parsed = parseShiftSave(text);
    if (parsed.ok) {
      this.meta = parsed.meta;
      return {
        status: parsed.migrated ? 'migrated' : 'ok',
        state: parsed.state,
        meta: parsed.meta,
        raw: text,
      };
    }
    await this.reject(text, parsed);
    return { status: 'recovered', reason: parsed.reason };
  }

  // Zapis odrzucony (np. migawka nie pasuje do dyżuru po wczytaniu): do kwarantanny i usunięty.
  async reject(text, { reason, detail }) {
    this.lastError = new Error(`zapis dyżuru odrzucony (${reason}): ${detail}`);
    this.meta = null;
    try {
      if (typeof text === 'string') await this.adapter.quarantine?.(text);
      await this.adapter.clear?.();
    } catch {
      // kwarantanna jest dodatkiem; brak miejsca nie może blokować gry
    }
  }

  // Zapisy idą po kolei; błąd zapisu nie przerywa gry (lastError).
  save(state, { shiftId, elapsedSec }) {
    const now = Date.now();
    const text = serializeShiftSave(state, { shiftId, elapsedSec, now });
    this.meta = { shiftId, elapsedSec, savedAt: now };
    return this.enqueue(() => this.adapter.write(text));
  }

  // Dyżur zakończony albo porzucony: zapis znika.
  clear() {
    this.meta = null;
    return this.enqueue(() => this.adapter.clear?.());
  }

  enqueue(task) {
    this.queue = this.queue.then(task).catch((err) => {
      this.lastError = err;
    });
    return this.queue;
  }
}
