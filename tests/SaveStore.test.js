import { describe, expect, it } from 'vitest';
import {
  MIGRATIONS,
  SAVE_VERSION,
  SaveStore,
  migrateLegacyProgress,
  parseSave,
  serializeSave,
} from '../src/core/SaveStore.js';
import {
  createLocalStorageAdapter,
  createMemoryAdapter,
  createSaveAdapter,
} from '../src/platform/storage.js';
import { newCampaignState, validateCampaignState } from '../src/systems/Campaign.js';
import { balance } from './support/incidentSetup.js';

const budgetCfg = balance.scoring.budget;
const fresh = () => newCampaignState(budgetCfg);
const sample = () => ({
  budget: 4200,
  progress: { '01-szkolenie': 3, '02-rutyna': 1 },
  upgrades: ['cam-install-1', 'cam-fov-1'],
  cameras: [12],
});
const storageOf = (init = {}) => {
  const data = { ...init };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
};
const makeStore = (adapter, extra = {}) => new SaveStore({ adapter, freshState: fresh, ...extra });

describe('zapis i odczyt', () => {
  it('round-trip: zapisany stan wraca bez zmian', async () => {
    const adapter = createMemoryAdapter();
    const store = makeStore(adapter);
    await store.save(sample());
    const loaded = await makeStore(adapter).load();
    expect(loaded.status).toBe('loaded');
    expect(loaded.state).toEqual(sample());
    expect(JSON.parse(adapter.text).version).toBe(SAVE_VERSION);
  });

  it('brak zapisu: nowa kampania z budżetem startowym', async () => {
    const { state, status } = await makeStore(createMemoryAdapter()).load();
    expect(status).toBe('new');
    expect(state).toEqual(fresh());
    expect(state.budget).toBe(budgetCfg.startingBudget);
  });

  it('localStorage: zapis pod kluczem, błąd zapisu nie przerywa gry', async () => {
    const storage = storageOf();
    const adapter = createLocalStorageAdapter(storage, 'k');
    await makeStore(adapter).save(sample());
    expect(JSON.parse(storage.data.k).campaign.budget).toBe(4200);
    const broken = createLocalStorageAdapter(
      {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota');
        },
      },
      'k',
    );
    const store = makeStore(broken);
    await expect(store.save(sample())).resolves.toBeUndefined();
    expect(store.lastError.message).toBe('quota');
  });

  it('zapisy są wykonywane po kolei (ostatni wygrywa)', async () => {
    const adapter = createMemoryAdapter();
    const store = makeStore(adapter);
    const a = { ...sample(), budget: 1 };
    const b = { ...sample(), budget: 2 };
    store.save(a);
    await store.save(b);
    expect(JSON.parse(adapter.text).campaign.budget).toBe(2);
  });

  it('createSaveAdapter: most Electrona ma pierwszeństwo, potem localStorage, potem pamięć', () => {
    const bridge = { read: () => {}, write: () => {}, quarantine: () => {} };
    expect(
      createSaveAdapter({ nexus: { save: bridge }, localStorage: storageOf() }, 'campaign').kind,
    ).toBe('file');
    expect(createSaveAdapter({ localStorage: storageOf() }, 'campaign').kind).toBe('localStorage');
    expect(createSaveAdapter({}, 'campaign').kind).toBe('memory');
  });
});

describe('uszkodzony zapis', () => {
  const cases = {
    'niepoprawny JSON': '{"version": 1, "campaign": ',
    'brak wersji': JSON.stringify({ campaign: sample() }),
    'zła wersja': JSON.stringify({ version: 'x', campaign: sample() }),
    'ujemny budżet': JSON.stringify({ version: 1, campaign: { ...sample(), budget: -5 } }),
    'zła liczba gwiazdek': JSON.stringify({
      version: 1,
      campaign: { ...sample(), progress: { a: 9 } },
    }),
    'złe ulepszenia': JSON.stringify({ version: 1, campaign: { ...sample(), upgrades: [1] } }),
    'nie obiekt': '[]',
    null: 'null',
  };
  for (const [name, text] of Object.entries(cases)) {
    it(`odrzuca: ${name}, odkłada do kwarantanny i zaczyna od nowa`, async () => {
      const adapter = createMemoryAdapter(text);
      const store = makeStore(adapter);
      const { state, status } = await store.load();
      expect(status).toBe('recovered');
      expect(state).toEqual(fresh());
      expect(adapter.rejected).toEqual([text]);
      expect(store.lastError.message).toContain('zapis odrzucony');
    });
  }

  it('zapis z nowszej wersji gry jest odrzucony, ale zachowany w kwarantannie', async () => {
    const text = JSON.stringify({ version: SAVE_VERSION + 1, campaign: sample() });
    const adapter = createMemoryAdapter(text);
    const { status, reason } = await makeStore(adapter).load();
    expect(status).toBe('recovered');
    expect(reason).toBe('newer');
    expect(adapter.rejected).toEqual([text]);
  });

  it('błąd odczytu pliku nie przerywa gry', async () => {
    const adapter = {
      read: async () => {
        throw new Error('EACCES');
      },
      write: async () => {},
    };
    const store = makeStore(adapter);
    expect((await store.load()).status).toBe('new');
    expect(store.lastError.message).toBe('EACCES');
  });

  it('błąd kwarantanny nie blokuje wczytania', async () => {
    const adapter = {
      read: async () => 'śmieci',
      write: async () => {},
      quarantine: async () => {
        throw new Error('dysk pełny');
      },
    };
    expect((await makeStore(adapter).load()).status).toBe('recovered');
  });
});

describe('migracje', () => {
  it('stary postęp (przed P20) przenosi gwiazdki do nowej kampanii', async () => {
    const legacy = storageOf({ 'old.key': JSON.stringify({ a: 3, b: 2, c: 99, d: 'x' }) });
    const store = makeStore(createMemoryAdapter(), { legacyStorage: legacy, legacyKey: 'old.key' });
    const { state, status } = await store.load();
    expect(status).toBe('legacy');
    expect(state.progress).toEqual({ a: 3, b: 2 });
    expect(state.budget).toBe(budgetCfg.startingBudget);
    expect(validateCampaignState(state)).toBeNull();
  });

  it('uszkodzony stary postęp jest ignorowany', () => {
    expect(migrateLegacyProgress('{zepsute', fresh())).toBeNull();
    expect(migrateLegacyProgress('[1]', fresh())).toBeNull();
  });

  it('łańcuch migracji podnosi starszy zapis do bieżącej wersji', () => {
    const migrations = {
      1: (c) => ({ ...c, cameras: [] }), // v1 -> v2: doszła lista kamer
      2: (c) => ({ ...c, budget: c.budget * 2 }), // v2 -> v3
    };
    const old = JSON.stringify({
      version: 1,
      campaign: { budget: 10, progress: {}, upgrades: [] },
    });
    const parsed = parseSave(old, { version: 3, migrations });
    expect(parsed).toMatchObject({ ok: true, migrated: true });
    expect(parsed.state).toEqual({ budget: 20, progress: {}, upgrades: [], cameras: [] });
  });

  it('brak migracji albo jej błąd = odrzucenie zapisu', () => {
    const text = serializeSave(sample());
    expect(parseSave(text, { version: 2, migrations: {} })).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
    const throwing = {
      1: () => {
        throw new Error('boom');
      },
    };
    expect(parseSave(text, { version: 2, migrations: throwing }).detail).toBe('boom');
  });

  it('bieżąca wersja nie wymaga migracji', () => {
    expect(Object.keys(MIGRATIONS)).toHaveLength(SAVE_VERSION - 1);
    expect(parseSave(serializeSave(sample()))).toMatchObject({ ok: true, migrated: false });
  });
});
