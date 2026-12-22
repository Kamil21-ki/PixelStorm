// Zapis kampanii: wersjonowanie, migracje i bezpieczne odrzucanie uszkodzonych plików.
// Adapter pamięci: { read(): Promise<string|null>, write(text): Promise<void>,
// quarantine?(text): Promise<void> } - localStorage w przeglądarce, plik w Electronie.
import { validateCampaignState } from '../systems/Campaign.js';

export const SAVE_VERSION = 1;
export const LEGACY_PROGRESS_KEY = 'nexus.shiftProgress.v1';
const MAX_SAVE_BYTES = 1_000_000;

// Migracje zapisu: MIGRATIONS[n] zamienia dane wersji n na n + 1 (obiekt `campaign`).
// Zapis w wersji 1 jest aktualny; kolejne zmiany formatu dopisz tutaj (i podnieś SAVE_VERSION).
export const MIGRATIONS = {};

// Stary format (przed P20): sam słownik gwiazdek { shiftId: stars } pod osobnym kluczem.
export function migrateLegacyProgress(raw, freshState) {
  let progress;
  try {
    progress = JSON.parse(raw);
  } catch {
    return null;
  }
  if (progress === null || typeof progress !== 'object' || Array.isArray(progress)) return null;
  const clean = {};
  for (const [id, stars] of Object.entries(progress)) {
    if (Number.isInteger(stars) && stars >= 0 && stars <= 3) clean[id] = stars;
  }
  return { ...freshState, progress: clean };
}

export function serializeSave(campaignState, now = Date.now()) {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: now, campaign: campaignState });
}

// -> { ok: true, state, migrated } | { ok: false, reason: 'corrupt' | 'tooBig' | 'newer' | 'invalid', detail }
export function parseSave(text, { version = SAVE_VERSION, migrations = MIGRATIONS } = {}) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_BYTES) {
    return { ok: false, reason: 'tooBig', detail: 'zapis jest pusty lub zbyt duży' };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, reason: 'corrupt', detail: err.message };
  }
  if (data === null || typeof data !== 'object' || !Number.isInteger(data.version)) {
    return { ok: false, reason: 'corrupt', detail: 'brak numeru wersji zapisu' };
  }
  if (data.version > version) {
    return { ok: false, reason: 'newer', detail: `zapis z nowszej wersji gry (${data.version})` };
  }
  if (data.version < 1) return { ok: false, reason: 'corrupt', detail: 'nieznana wersja zapisu' };
  let campaign = data.campaign;
  try {
    for (let v = data.version; v < version; v++) {
      if (!migrations[v]) throw new Error(`brak migracji z wersji ${v}`);
      campaign = migrations[v](campaign);
    }
  } catch (err) {
    return { ok: false, reason: 'invalid', detail: err.message };
  }
  const problem = validateCampaignState(campaign);
  if (problem) return { ok: false, reason: 'invalid', detail: problem };
  return { ok: true, state: campaign, migrated: data.version < version };
}

export function createLocalStorageAdapter(storage, key) {
  return {
    kind: 'localStorage',
    read: async () => storage.getItem(key),
    write: async (text) => storage.setItem(key, text),
    quarantine: async (text) => storage.setItem(`${key}.rejected`, text),
    clear: async () => storage.removeItem(key),
  };
}

// bridge: window.nexus.save z preload.cjs (IPC do pliku w katalogu danych użytkownika);
// slot: nazwa pliku zapisu ('campaign' domyślnie, 'shift' dla dyżuru w toku).
export function createBridgeAdapter(bridge, slot) {
  return {
    kind: 'file',
    read: () => bridge.read(slot),
    write: (text) => bridge.write(text, slot),
    quarantine: (text) => bridge.quarantine(text, slot),
    clear: () => bridge.clear?.(slot),
  };
}

export function createMemoryAdapter(initial = null) {
  const adapter = {
    kind: 'memory',
    text: initial,
    rejected: [],
    read: async () => adapter.text,
    write: async (text) => {
      adapter.text = text;
    },
    quarantine: async (text) => {
      adapter.rejected.push(text);
    },
    clear: async () => {
      adapter.text = null;
    },
  };
  return adapter;
}

// Electron (plik) albo localStorage albo pamięć (gdy nic nie jest dostępne).
export function detectAdapter(env, key = 'nexus.campaign') {
  if (env.nexus?.save) return createBridgeAdapter(env.nexus.save);
  if (env.localStorage) return createLocalStorageAdapter(env.localStorage, key);
  return createMemoryAdapter();
}

// Adapter zapisu dyżuru w toku (osobny plik / klucz niż kampania).
export function detectShiftAdapter(env, key = 'nexus.shiftSave') {
  if (env.nexus?.save) return createBridgeAdapter(env.nexus.save, 'shift');
  if (env.localStorage) return createLocalStorageAdapter(env.localStorage, key);
  return createMemoryAdapter();
}

// Adapter tabel wyników (tryb bez końca, wyzwanie dnia).
export function detectScoreAdapter(env, key = 'nexus.scores') {
  if (env.nexus?.save) return createBridgeAdapter(env.nexus.save, 'scores');
  if (env.localStorage) return createLocalStorageAdapter(env.localStorage, key);
  return createMemoryAdapter();
}

export class SaveStore {
  // freshState(): stan nowej kampanii; legacyStorage: { getItem } ze starym postępem.
  constructor({ adapter, freshState, legacyStorage = null, legacyKey = LEGACY_PROGRESS_KEY }) {
    this.adapter = adapter;
    this.freshState = freshState;
    this.legacyStorage = legacyStorage;
    this.legacyKey = legacyKey;
    this.queue = Promise.resolve();
    this.lastError = null;
  }

  // -> { state, status } (status: new | loaded | migrated | legacy | recovered).
  // Uszkodzony zapis trafia do kwarantanny (nie jest kasowany) i zaczynamy od nowa.
  async load() {
    let text = null;
    try {
      text = await this.adapter.read();
    } catch (err) {
      this.lastError = err;
    }
    if (text === null || text === undefined) return this.fromLegacy();
    const parsed = parseSave(text);
    if (parsed.ok) {
      return { state: parsed.state, status: parsed.migrated ? 'migrated' : 'loaded' };
    }
    this.lastError = new Error(`zapis odrzucony (${parsed.reason}): ${parsed.detail}`);
    try {
      await this.adapter.quarantine?.(text);
    } catch {
      // kwarantanna jest dodatkiem; brak miejsca nie może blokować gry
    }
    return { state: this.freshState(), status: 'recovered', reason: parsed.reason };
  }

  fromLegacy() {
    try {
      const raw = this.legacyStorage?.getItem(this.legacyKey);
      const state = raw ? migrateLegacyProgress(raw, this.freshState()) : null;
      if (state) return { state, status: 'legacy' };
    } catch {
      // brak dostępu do starego zapisu - nowa kampania
    }
    return { state: this.freshState(), status: 'new' };
  }

  // Zapisy idą po kolei; błąd zapisu nie przerywa gry (lastError).
  save(state) {
    const text = serializeSave(state);
    this.queue = this.queue
      .then(() => this.adapter.write(text))
      .catch((err) => {
        this.lastError = err;
      });
    return this.queue;
  }
}
