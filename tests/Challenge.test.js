import { describe, expect, it } from 'vitest';
import { dateKey, seedFromText } from '../src/core/dailySeed.js';
import { Leaderboard, parseLeaderboard } from '../src/core/Leaderboard.js';
import { createMemoryAdapter } from '../src/platform/storage.js';
import { compareWithBest } from '../src/scenes/challengeResultModel.js';
import { challengeShift } from '../src/systems/challengeShift.js';
import { difficultyAt, hardenTemplate, validateEndless } from '../src/systems/EndlessGenerator.js';
import { createShiftWorld } from '../src/systems/ShiftWorld.js';
import { GameClock } from '../src/core/GameClock.js';
import { upgradeEffects } from '../src/sim/nodeData.js';
import { EventEmitter } from 'node:events';
import { flush, gameData, playerTick } from './support/shiftHarness.js';

// Rozgrywa wyzwanie przez `seconds` sekund gry; zwraca przebieg zgłoszeń i wynik.
async function run({ now, seconds, stepMs = 100, play = false, type = 'daily', limit = 1e9 }) {
  const game = await gameData();
  const { map } = game;
  const endless = {
    ...game.data.balance.endless,
    loss: { ...game.data.balance.endless.loss, limit },
  };
  const data = { ...game.data, balance: { ...game.data.balance, endless } };
  const bus = new EventEmitter();
  bus.setMaxListeners(0);
  const world = createShiftWorld({
    data,
    map,
    shift: challengeShift({
      type,
      cfg: data.balance.endless,
      districtIds: map.districts.map((d) => d.id),
      now,
    }),
    upgrades: upgradeEffects(data),
    bus,
    clock: new GameClock({ bus }),
    launcher: { open: () => {}, close: () => {} },
  });
  const events = [];
  let result = null;
  bus.on('incident:created', (e) => {
    const inc = world.incidents.get(e.id);
    events.push({
      ...e,
      atSec: inc.createdAtSec,
      timeLimitSec: inc.timeLimitSec,
      hidden: inc.hiddenAttributes.map((a) => a.id),
      reported: inc.reportedPosition,
    });
  });
  bus.on('shift:ended', (r) => (result = r));
  world.start();
  for (let i = 0; world.incidents.timeSec < seconds && !result; i++) {
    if (play && i % 5 === 0) {
      await playerTick(world);
      await flush();
    }
    world.update(stepMs);
    // Minigry kończą się od razu, żeby nie spowalniały czasu.
    if (world.minigames.isActive) world.minigames.complete({ success: true, effects: {} });
  }
  world.destroy();
  return { events, result, world };
}

const today = new Date(2026, 11, 22, 9, 0);

describe('wyzwanie dnia: determinizm', { timeout: 60_000 }, () => {
  it('data i ziarno', () => {
    expect(dateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(seedFromText('2026-12-22')).toBe(seedFromText('2026-12-22'));
    expect(seedFromText('2026-12-22')).not.toBe(seedFromText('2026-12-23'));
  });

  it('dwa uruchomienia tego samego dnia dają identyczny przebieg zdarzeń', async () => {
    const a = await run({ now: today, seconds: 400 });
    const b = await run({ now: new Date(2026, 11, 22, 21, 30), seconds: 400 });
    expect(a.events.length).toBeGreaterThan(8);
    expect(b.events).toEqual(a.events);
  });

  it('przebieg nie zależy od działań gracza ani długości klatki', async () => {
    const idle = await run({ now: today, seconds: 250 });
    const active = await run({ now: today, seconds: 250, stepMs: 37, play: true });
    const n = Math.min(idle.events.length, active.events.length);
    expect(n).toBeGreaterThan(5);
    expect(active.events.slice(0, n)).toEqual(idle.events.slice(0, n));
  });

  it('inny dzień daje inny scenariusz', async () => {
    const a = await run({ now: today, seconds: 200 });
    const b = await run({ now: new Date(2026, 11, 23), seconds: 200 });
    expect(b.events).not.toEqual(a.events);
  });

  it('bez reakcji gra kończy się po przekroczeniu progu strat', async () => {
    const { data } = await gameData();
    const { result } = await run({
      now: today,
      seconds: 3600,
      stepMs: 500,
      type: 'endless',
      limit: 1000,
    });
    expect(result.mode).toBe('endless');
    expect(result.losses).toBeGreaterThanOrEqual(data.balance.endless.loss.limit);
    expect(result.timeSec).toBeGreaterThan(0);
    expect(result.peopleSaved).toBe(0);
  });
});

describe('krzywa trudności', () => {
  it('odstępy maleją do minimum, powaga rośnie, limit czasu się skraca', async () => {
    const { data } = await gameData();
    const { curve } = data.balance.endless;
    const points = [0, 120, 300, 600, 1200, 3600].map((t) => difficultyAt(t, curve));
    for (let i = 1; i < points.length; i++) {
      expect(points[i].intervalSec).toBeLessThan(points[i - 1].intervalSec);
      expect(points[i].severityBonus).toBeGreaterThanOrEqual(points[i - 1].severityBonus);
      expect(points[i].timeLimitScale).toBeLessThanOrEqual(points[i - 1].timeLimitScale);
    }
    expect(points[0]).toEqual({
      intervalSec: curve.intervalStartSec,
      severityBonus: 0,
      timeLimitScale: 1,
    });
    const late = difficultyAt(1e6, curve);
    expect(late.intervalSec).toBeCloseTo(curve.intervalMinSec);
    expect(late.severityBonus).toBe(curve.severityBonusMax);
    expect(late.timeLimitScale).toBeCloseTo(curve.timeLimitScaleMin);
  });

  it('powaga nie przekracza 5; konfiguracja przechodzi walidację', async () => {
    const { data } = await gameData();
    const t = { severity: { min: 3, max: 5 }, timeLimitSec: 200 };
    const hard = hardenTemplate(t, { severityBonus: 2, timeLimitScale: 0.5 });
    expect(hard).toMatchObject({ severity: { min: 5, max: 5 }, timeLimitSec: 100 });
    expect(validateEndless(data.balance.endless, data.incidents.templates)).toEqual([]);
  });
});

describe('tabela wyników', () => {
  const cfg = { size: 10, nameMaxLength: 16, defaultName: 'Dyspozytor' };
  const score = (timeSec, peopleSaved = 0) => ({ date: '2026-12-22', timeSec, peopleSaved });

  it('trzyma 10 najlepszych i przetrwa ponowne wczytanie', async () => {
    const adapter = createMemoryAdapter();
    const table = new Leaderboard({ adapter, cfg });
    for (let i = 1; i <= 12; i++) table.add('daily', score(i * 10));
    expect(table.add('daily', score(5)).rank).toBeNull();
    const top = table.add('daily', score(500, 3));
    expect(top.rank).toBe(1);
    expect(top.previousBest.timeSec).toBe(120);
    table.rename('daily', top.entry.id, '  Ola  ');
    await table.queue;

    const loaded = await new Leaderboard({ adapter, cfg }).load();
    expect(loaded.entries('daily')).toHaveLength(10);
    expect(loaded.best('daily')).toMatchObject({ name: 'Ola', date: '2026-12-22', timeSec: 500 });
    expect(loaded.entries('endless')).toEqual([]);
    expect(loaded.playerName).toBe('Ola');
  });

  it('przy równym czasie decydują uratowani; pusta nazwa -> domyślna', () => {
    const table = new Leaderboard({ adapter: createMemoryAdapter(), cfg });
    table.add('endless', score(100, 1));
    const better = table.add('endless', score(100, 4));
    expect(better.rank).toBe(1);
    expect(table.rename('endless', better.entry.id, '   ')).toBe('Dyspozytor');
  });

  it('uszkodzony zapis trafia do kwarantanny', async () => {
    const adapter = createMemoryAdapter('{zepsute');
    const table = await new Leaderboard({ adapter, cfg }).load();
    expect(table.entries('daily')).toEqual([]);
    expect(adapter.rejected).toEqual(['{zepsute']);
    expect(parseLeaderboard('{"version":99}')).toBeNull();
  });

  it('porównanie z najlepszym', () => {
    const best = { ...score(100, 2), name: 'Ola' };
    expect(compareWithBest(score(90, 9), best).record).toBe(false);
    expect(compareWithBest(score(90, 9), best).text).toContain('−0:10');
    expect(compareWithBest(score(130), best).record).toBe(true);
    expect(compareWithBest(score(1), null).record).toBe(true);
  });
});
