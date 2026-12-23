import { describe, expect, it } from 'vitest';
import {
  SHIFT_SAVE_VERSION,
  ShiftSaveStore,
  checksum,
  decodeJson,
  encodeJson,
  parseShiftSave,
  serializeShiftSave,
} from '../src/core/ShiftSaveStore.js';
import { createLocalStorageAdapter, createMemoryAdapter } from '../src/platform/storage.js';
import { createSeededRng } from '../src/core/seededRng.js';
import { ShiftAutosave } from '../src/systems/ShiftAutosave.js';
import { checkResume } from '../src/systems/ShiftResume.js';
import {
  applyShiftState,
  captureShiftState,
  validateShiftState,
} from '../src/systems/ShiftSnapshot.js';
import { Campaign, newCampaignState } from '../src/systems/Campaign.js';
import { EventEmitter } from 'node:events';
import { buildWorld, flush, stepWorld } from './support/shiftHarness.js';

const meta = { shiftId: '02-rutyna', elapsedSec: 12.5 };
const sampleState = () => ({
  shiftId: '02-rutyna',
  big: Infinity,
  small: -Infinity,
  nested: { list: [1, 2, { a: 'zażółć' }] },
});

describe('kodowanie zapisu', () => {
  it('zachowuje Infinity, które zwykły JSON zamienia na null', () => {
    const back = decodeJson(encodeJson(sampleState()));
    expect(back).toEqual(sampleState());
    expect(back.big).toBe(Infinity);
    expect(JSON.stringify({ x: Infinity })).toBe('{"x":null}');
  });

  it('generator losowy wznawia ciąg od zapisanej pozycji', () => {
    const a = createSeededRng(7);
    for (let i = 0; i < 10; i++) a();
    const b = createSeededRng(999);
    b.setState(a.getState());
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('ShiftSaveStore: zapis, odczyt, odrzucenie', () => {
  it('round-trip: zapisany stan wraca bez zmian', async () => {
    const store = new ShiftSaveStore({ adapter: createMemoryAdapter() });
    await store.save(sampleState(), meta);
    expect(store.hasSave).toBe(true);
    const loaded = await store.load();
    expect(loaded.status).toBe('ok');
    expect(loaded.state).toEqual(sampleState());
    expect(loaded.meta).toMatchObject(meta);
  });

  it('bez zapisu: status "none"', async () => {
    const store = new ShiftSaveStore({ adapter: createMemoryAdapter() });
    expect((await store.load()).status).toBe('none');
    expect(store.hasSave).toBe(false);
  });

  it('clear usuwa zapis', async () => {
    const adapter = createMemoryAdapter();
    const store = new ShiftSaveStore({ adapter });
    await store.save(sampleState(), meta);
    await store.clear();
    expect(adapter.text).toBeNull();
    expect(store.hasSave).toBe(false);
  });

  const corrupt = {
    'ucięty plik': (t) => t.slice(0, t.length - 40),
    'śmieci zamiast JSON': () => 'to nie jest json {{{',
    'zmieniona treść (suma kontrolna)': (t) => t.replace('zażółć', 'zazolc'),
    'obcy plik JSON': () => '{"version":1,"campaign":{}}',
    'zbyt duży plik': () => 'x'.repeat(1_000_001),
  };
  for (const [name, damage] of Object.entries(corrupt)) {
    it(`uszkodzony zapis (${name}) idzie do kwarantanny i znika`, async () => {
      const adapter = createMemoryAdapter();
      const store = new ShiftSaveStore({ adapter });
      await store.save(sampleState(), meta);
      adapter.text = damage(adapter.text);
      const damaged = adapter.text;
      const result = await store.load();
      expect(result.status).toBe('recovered');
      expect(result.state).toBeUndefined();
      expect(store.hasSave).toBe(false);
      expect(adapter.text).toBeNull();
      if (damaged.length <= 1_000_000) expect(adapter.rejected).toEqual([damaged]);
      expect(store.lastError.message).toContain('odrzucony');
    });
  }

  it('zapis z nowszej wersji gry jest odrzucony, nie nadpisany po cichu', () => {
    const text = JSON.parse(serializeShiftSave(sampleState(), meta));
    text.version = SHIFT_SAVE_VERSION + 1;
    const parsed = parseShiftSave(JSON.stringify(text));
    expect(parsed).toMatchObject({ ok: false, reason: 'newer' });
  });

  it('migruje zapis ze starszej wersji', () => {
    const old = JSON.parse(serializeShiftSave({ shiftId: 'a', v: 1 }, meta));
    const parsed = parseShiftSave(JSON.stringify(old), {
      version: SHIFT_SAVE_VERSION + 1,
      migrations: { [SHIFT_SAVE_VERSION]: (s) => ({ ...s, v: 2 }) },
    });
    expect(parsed).toMatchObject({ ok: true, migrated: true, state: { v: 2 } });
    const noPath = parseShiftSave(JSON.stringify(old), { version: SHIFT_SAVE_VERSION + 1 });
    expect(noPath).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('suma kontrolna wykrywa zmianę pojedynczego znaku', () => {
    expect(checksum('abc')).not.toBe(checksum('abd'));
  });

  it('błąd zapisu nie przerywa gry', async () => {
    const adapter = createMemoryAdapter();
    adapter.write = async () => {
      throw new Error('brak miejsca');
    };
    const store = new ShiftSaveStore({ adapter });
    await expect(store.save(sampleState(), meta)).resolves.toBeUndefined();
    expect(store.lastError.message).toBe('brak miejsca');
  });

  it('localStorage: osobny klucz, clear usuwa wpis', async () => {
    const data = {};
    const storage = {
      getItem: (k) => data[k] ?? null,
      setItem: (k, v) => (data[k] = v),
      removeItem: (k) => delete data[k],
    };
    const store = new ShiftSaveStore({
      adapter: createLocalStorageAdapter(storage, 'nexus.shiftSave'),
    });
    await store.save(sampleState(), meta);
    expect(Object.keys(data)).toEqual(['nexus.shiftSave']);
    await store.clear();
    expect(data).toEqual({});
  });
});

const STEP_MS = 100;

// Prowadzi świat do kroku `until` (bez zakończenia dyżuru).
async function advance(h, from, until) {
  for (let i = from; i < until && !h.world.shiftRunner.ended; i++) {
    await stepWorld(h.world, h.ctx, STEP_MS, i);
  }
}

// Dokańcza dyżur; -> { events, state, result }.
async function finish(h, from) {
  h.ctx.log.length = 0;
  let i = from;
  while (!h.world.shiftRunner.ended && i < from + 20000)
    await stepWorld(h.world, h.ctx, STEP_MS, i++);
  await flush();
  return { events: [...h.ctx.log], result: h.world.shiftRunner.result, steps: i };
}

describe('wczytanie zapisu odtwarza dyżur i jego dalszy przebieg', () => {
  // [dyżur, krok świata w chwili zapisu, opis]; w dyżurze 04 w tym czasie płoną budynki.
  for (const [prefix, at, what] of [
    ['02', 1200, 'zgłoszenia i wozy w drodze'],
    ['04', 450, 'rozprzestrzeniające się pożary'],
    ['05', 1800, 'tunel, czujniki i LPR'],
  ]) {
    {
      it(`dyżur ${prefix}: zapis w kroku ${at} (${what}) daje identyczny dalszy przebieg`, async () => {
        const a = await buildWorld(prefix);
        a.world.start();
        await advance(a, 0, at);
        await flush();
        expect(a.world.shiftRunner.ended).toBe(false); // zapis w trakcie, nie po dyżurze
        const budget = 4321;
        const snapshot = captureShiftState(a.world, { budget });
        expect(snapshot).not.toBeNull();
        expect(a.world.incidents.incidents.length).toBeGreaterThan(0);
        if (prefix === '04') expect(a.world.fire.fires.size).toBeGreaterThan(0);

        // przez zapis na "dysk" i z powrotem
        const store = new ShiftSaveStore({ adapter: createMemoryAdapter() });
        await store.save(snapshot, { shiftId: snapshot.shiftId, elapsedSec: 0 });
        const loaded = await store.load();
        expect(loaded.status).toBe('ok');
        expect(loaded.state).toEqual(snapshot);

        const b = await buildWorld(prefix);
        const applied = applyShiftState(b.world, loaded.state);
        expect(applied.budget).toBe(budget);
        b.world.start();
        await flush();
        expect(captureShiftState(b.world, { budget })).toEqual(snapshot);

        const [rest, resumed] = [await finish(a, at), await finish(b, at)];
        expect(resumed.steps).toBe(rest.steps);
        expect(resumed.events.length).toBeGreaterThan(0);
        expect(resumed.events).toEqual(rest.events);
        expect(resumed.result).toEqual(rest.result);
        expect(captureShiftState(b.world, { budget })).toEqual(
          captureShiftState(a.world, { budget }),
        );
      }, 120000);
    }
  }

  it('stan pożarów i ziarno losowe są częścią zapisu', async () => {
    const a = await buildWorld('02');
    a.world.start();
    await advance(a, 0, 1800);
    await flush();
    const snap = captureShiftState(a.world);
    expect(snap.fire.rng).toBe(a.world.fire.rng.getState());
    expect(snap.incidents.rng).toBe(a.world.incidents.rng.getState());
    const b = await buildWorld('02');
    applyShiftState(b.world, snap);
    expect(b.world.fire.rng.getState()).toBe(snap.fire.rng);
    expect(b.world.fire.fires.size).toBe(a.world.fire.fires.size);
    expect(b.world.incidents.timeSec).toBe(a.world.incidents.timeSec);
    expect(b.world.fleet.vehicles.map((v) => [v.id, v.state, v.position])).toEqual(
      a.world.fleet.vehicles.map((v) => [v.id, v.state, v.position]),
    );
  }, 120000);

  it('trwająca minigra wraca w kolejce i startuje od nowa', async () => {
    const a = await buildWorld('02');
    a.world.start();
    for (let i = 0; i < 20000 && !a.world.minigames.isActive; i++) {
      if (i % 5 === 0) await (await import('./support/shiftHarness.js')).playerTick(a.world);
      a.world.update(STEP_MS);
      await flush();
    }
    expect(a.world.minigames.isActive).toBe(true);
    const incidentId = a.world.minigames.active.incidentId;
    const snap = captureShiftState(a.world);
    expect(snap.timeScale).toBe(1);
    const b = await buildWorld('02');
    applyShiftState(b.world, snap);
    b.world.start();
    expect(b.world.minigames.isActive).toBe(false);
    b.world.minigames.startNext();
    expect(b.world.minigames.active?.incidentId).toBe(incidentId);
  }, 120000);
});

describe('odrzucanie niepoprawnej migawki', { timeout: 60000 }, () => {
  async function snapshotAt() {
    const a = await buildWorld('02');
    a.world.start();
    await advance(a, 0, 900);
    await flush();
    return captureShiftState(a.world, { budget: 100 });
  }

  it('zapis innego dyżuru', async () => {
    const snap = await snapshotAt();
    const other = await buildWorld('03');
    expect(validateShiftState(snap, other.world)).toContain('innego dyżuru');
    expect(() => applyShiftState(other.world, snap)).toThrow(/odrzucony/);
  });

  it('brakujące sekcje, nieznane wozy i pozycje poza mapą', async () => {
    const snap = await snapshotAt();
    const fresh = async () => (await buildWorld('02')).world;
    const cases = {
      'brak sekcji': (s) => delete s.fire,
      'zła lista': (s) => (s.fleet.vehicles = 'nie lista'),
      'nieznany wóz': (s) => (s.fleet.vehicles[0].id = 'ufo-1'),
      'wóz poza mapą': (s) => (s.fleet.vehicles[0].position = { x: 9999, y: 0 }),
      'nieznany szablon': (s) =>
        s.incidents.items.length && (s.incidents.items[0].templateId = 'x'),
      'ujemny budżet': (s) => (s.budget = -5),
      'za dużo zaplanowanych': (s) => (s.incidents.scheduleLeft = 99999),
      'brak wyposażenia': (s) => delete s.loadout,
    };
    for (const [name, damage] of Object.entries(cases)) {
      const broken = structuredClone(snap);
      damage(broken);
      const problem = validateShiftState(broken, await fresh());
      expect(problem, name).toEqual(expect.any(String));
    }
  });

  it('checkResume odrzuca inne wyposażenie centrum i przyjmuje zgodne', async () => {
    const a = await buildWorld('02');
    a.world.start();
    await advance(a, 0, 600);
    await flush();
    const { data, map, shift } = a;
    const campaign = new Campaign({
      state: newCampaignState(data.balance.scoring.budget),
      catalog: data.upgrades,
      budgetCfg: data.balance.scoring.budget,
    });
    const loadout = { upgrades: [], cameras: [] };
    const snap = captureShiftState(a.world, { budget: campaign.budget, loadout });
    const args = { shift, data, map, campaign, createBus: () => new EventEmitter() };
    expect(checkResume({ ...args, state: snap })).toBeNull();
    const other = structuredClone(snap);
    other.loadout.upgrades = ['cam-install-1'];
    expect(checkResume({ ...args, state: other })).toContain('wyposażeniem');
    const broken = structuredClone(snap);
    broken.fleet.vehicles[0].position = { x: -4, y: 0 };
    expect(checkResume({ ...args, state: broken })).toContain('odrzucony');
  });
});

describe('autozapis', { timeout: 60000 }, () => {
  async function setup(overrides = {}) {
    const h = await buildWorld('02');
    h.world.start();
    const store = new ShiftSaveStore({ adapter: createMemoryAdapter() });
    const events = [];
    h.bus.on('shift:saved', (e) => events.push(e));
    const autosave = new ShiftAutosave({
      world: h.world,
      store,
      bus: h.bus,
      cfg: { autosaveIntervalSec: 30, settleAttempts: 3 },
      getBudget: () => 1000,
      getLoadout: () => ({ upgrades: [], cameras: [] }),
      ...overrides,
    });
    return { h, store, autosave, events };
  }

  it('zapisuje co interwał (czas rzeczywisty), nie częściej', async () => {
    const { h, store, autosave, events } = await setup();
    await advance(h, 0, 50);
    autosave.update(29_000);
    await flush();
    expect(store.hasSave).toBe(false);
    autosave.update(1_500);
    await flush();
    await store.queue;
    expect(store.hasSave).toBe(true);
    expect(events).toEqual([expect.objectContaining({ reason: 'auto', shiftId: '02-rutyna' })]);
  });

  it('zapis na wyjściu zawiera stan z tej chwili i nie dubluje identycznego', async () => {
    const { h, store, autosave, events } = await setup();
    await advance(h, 0, 120);
    expect(await autosave.save('exit')).toBe(true);
    expect((await store.load()).meta.elapsedSec).toBe(h.world.incidents.timeSec);
    expect(await autosave.save('exit')).toBe(true);
    expect(events).toHaveLength(1);
  });

  it('wyłączony (samouczek) nie zapisuje', async () => {
    const { h, store, autosave } = await setup({ enabled: () => false });
    await advance(h, 0, 50);
    expect(await autosave.save('exit')).toBe(false);
    expect(store.hasSave).toBe(false);
  });

  it('koniec dyżuru kasuje zapis', async () => {
    const { h, store, autosave } = await setup();
    await advance(h, 0, 50);
    await autosave.save('exit');
    expect(store.hasSave).toBe(true);
    h.bus.emit('shift:ended', { shiftId: '02-rutyna' });
    await store.queue;
    expect(store.hasSave).toBe(false);
  });

  it('błąd zapisu zgłasza shift:save-failed zamiast wyjątku', async () => {
    const adapter = createMemoryAdapter();
    adapter.write = async () => {
      throw new Error('dysk pełny');
    };
    const { h, autosave } = await setup({ store: new ShiftSaveStore({ adapter }) });
    const failed = [];
    h.bus.on('shift:save-failed', (e) => failed.push(e));
    await advance(h, 0, 50);
    expect(await autosave.save('exit')).toBe(false);
    expect(failed).toHaveLength(1);
  });
});
