import { describe, expect, it } from 'vitest';
import { headlessSession, runReplay } from '../src/sim/replayRun.js';
import { upgradeEffects } from '../src/sim/nodeData.js';
import { challengeShift } from '../src/systems/challengeShift.js';
import { captureShiftState } from '../src/systems/ShiftSnapshot.js';
import { ReplayPlayer } from '../src/systems/ReplayPlayer.js';
import {
  buildReplay,
  fingerprint,
  parseReplay,
  matchesRecording,
  serializeReplay,
} from '../src/systems/replayFile.js';
import { gameData } from './support/shiftHarness.js';

const DECIDE_EVERY = 45; // kroki między decyzjami "gracza"
const MAX_TICKS = 100_000;

async function setupFor(shiftPrefix, extra = {}) {
  const { data, map, shifts } = await gameData();
  const shift = shifts.find((s) => s.id.startsWith(shiftPrefix));
  const setup = {
    shift,
    upgrades: upgradeEffects(data),
    cameraSlots: [],
    challenge: null,
    initialState: null,
    budget: 0,
    ...extra,
  };
  return { data, map, setup };
}

// Zastępczy gracz: korzysta wyłącznie z tego, z czego korzysta interfejs gry.
async function decide({ world, driver }, turn) {
  const { incidents, dispatch, fleet, minigames, hospitals, clock } = world;
  if (minigames.isActive) {
    if (turn % 3 === 0) minigames.abort();
    else minigames.complete({ success: true, score: 0.8, effects: { outcome: 'resolved' } });
    return;
  }
  if (turn % 17 === 5) clock.setTimeScale(0);
  else if (turn % 17 === 7) clock.setTimeScale(2);
  else if (turn % 17 === 11) clock.setTimeScale(1);
  if (turn === 4) {
    const ids = world.cameraSystem.cameras.map((c) => c.id);
    void driver.submit({ type: 'previews', ids: ids.slice(0, 2) });
  }
  for (const inc of incidents.active()) {
    if (!inc.canDispatch || inc.assignedUnits.length > 0) continue;
    const options = await dispatch.getOptions(inc.id);
    const pick = options.find((o) => !o.blocked && o.etaSec !== null);
    if (pick) void driver.submit({ type: 'dispatch', unitId: pick.unitId, incidentId: inc.id });
    if (turn % 5 === 0) {
      void driver.submit({ type: 'minigameRequest', minigame: 'videoscan', incidentId: inc.id });
    }
  }
  for (const v of fleet.vehicles) {
    if (v.state === 'enRoute') void driver.submit({ type: 'greenWave', unitId: v.id });
    if (v.state === 'loaded') {
      const [best] = await hospitals.getOptions(v.id);
      if (best) void driver.submit({ type: 'transport', unitId: v.id, hospitalId: best.id });
    }
  }
}

// Rozgrywa dyżur z nierównymi klatkami i nagrywa go.
async function record(shiftPrefix, extra) {
  const { data, map, setup } = await setupFor(shiftPrefix, extra);
  const session = headlessSession({ data, map, setup });
  const { driver } = session;
  const frames = [16.7, 7, 33, 16.7, 120, 2];
  let turn = 0;
  let nextDecision = 0;
  for (let i = 0; !session.result && driver.tick < MAX_TICKS; i++) {
    if (driver.tick >= nextDecision) {
      await decide(session, turn++);
      nextDecision = driver.tick + DECIDE_EVERY;
    }
    await driver.advance(frames[i % frames.length]);
  }
  expect(session.result).not.toBeNull();
  const replay = buildReplay({ driver, setup, result: session.result, data });
  return { data, map, replay, session };
}

const positions = (s) => s.world.fleet.vehicles.map((v) => [v.id, v.state, v.position]);

describe('powtórka dyżuru', () => {
  it.each(['01', '02', '03', '04', '05', '06'])(
    'dyżur %s: ten sam wynik, telemetria i stan końcowy po eksporcie i imporcie',
    async (prefix) => {
      const original = await record(prefix);
      const parsed = parseReplay(serializeReplay(original.replay), { data: original.data });
      expect(parsed).toMatchObject({ ok: true, dataChanged: false });
      const again = await runReplay({
        data: original.data,
        map: original.map,
        replay: parsed.replay,
      });
      expect(again.result).not.toBeNull();
      expect(fingerprint(again.result)).toEqual(original.replay.result);
      expect(matchesRecording(again.result, parsed.replay)).toBe(true);
      expect(matchesRecording({ ...again.result, stars: -1 }, parsed.replay)).toBe(false);
      expect(again.result.report).toEqual(original.session.result.report);
      expect(again.telemetry).toEqual(original.session.telemetry);
      expect(positions(again)).toEqual(positions(original.session));
      expect(again.driver.tick).toBe(original.session.driver.tick);
    },
    60_000,
  );

  it('tryb bez końca: zgłoszenia z generatora odtwarzają się tak samo', async () => {
    const { data, map } = await gameData();
    const shift = challengeShift({
      type: 'endless',
      cfg: data.balance.endless,
      districtIds: map.districts.map((d) => d.id),
    });
    const original = await record('01', { shift, challenge: 'endless' });
    const parsed = parseReplay(serializeReplay(original.replay), { data });
    const again = await runReplay({ data, map, replay: parsed.replay });
    expect(matchesRecording(again.result, parsed.replay)).toBe(true);
    expect(again.telemetry).toEqual(original.session.telemetry);
  }, 120_000);

  it('zapisuje rozkazy z krokiem gry i ziarnem, a bez nich przebieg jest inny', async () => {
    const { data, map, replay, session } = await record('02');
    expect(replay.seed).toBe(replay.shift.seed);
    const types = new Set(replay.events.map((e) => e.cmd?.type));
    for (const t of ['dispatch', 'clock', 'previews', 'minigameResult']) expect(types).toContain(t);
    expect(replay.markers.some((m) => m.kind === 'incident')).toBe(true);

    const events = replay.events.filter((e) => e.cmd?.type !== 'dispatch');
    const idle = await runReplay({ data, map, replay: { ...replay, events } });
    expect(idle.telemetry).not.toEqual(session.telemetry);
  }, 60_000);

  it('nagranie od wczytanego zapisu odtwarza się z tym samym wynikiem', async () => {
    const { data, map, setup } = await setupFor('03');
    const first = headlessSession({ data, map, setup });
    await decide(first, 1);
    let state = null;
    while (!state && first.driver.tick < MAX_TICKS) {
      await first.driver.runTicks(600);
      state = captureShiftState(first.world);
    }
    const resumed = await record('03', { initialState: state });
    const again = await runReplay({
      data,
      map,
      replay: parseReplay(serializeReplay(resumed.replay), { data }).replay,
    });
    expect(fingerprint(again.result)).toEqual(resumed.replay.result);
    expect(again.telemetry).toEqual(resumed.session.telemetry);
  }, 60_000);

  it('odtwarzacz: prędkości, pauza, przewijanie do zdarzeń i ignorowanie wejść', async () => {
    const { data, map, replay } = await record('01');
    const session = headlessSession({ data, map, setup: replay, replay });
    const { driver } = session;
    const player = new ReplayPlayer({ driver, cfg: data.balance.replay });

    await player.update(100);
    const slow = driver.tick;
    player.setSpeed(4);
    await player.update(100);
    expect(driver.tick - slow).toBeGreaterThanOrEqual(3 * slow);

    player.togglePause();
    const paused = driver.tick;
    await player.update(100);
    expect(driver.tick).toBe(paused);
    await expect(driver.submit({ type: 'debugSpawn' })).resolves.toBeNull();

    const marker = player.markerTick(1);
    expect(marker).toBeGreaterThan(driver.tick);
    expect(player.seek(marker)).toBe(true);
    while (player.target !== null) await player.update(16);
    expect(driver.tick).toBe(marker);
    expect(player.seek(0)).toBe(false);

    player.seek(replay.ticks);
    while (!player.finished) await player.update(16);
    expect(fingerprint(session.result)).toEqual(replay.result);
  }, 60_000);

  it('odrzuca pliki uszkodzone i obce, ostrzega o innych danych', async () => {
    const { data, replay } = await record('01');
    const parse = (value) =>
      parseReplay(typeof value === 'string' ? value : serializeReplay(value), { data });
    expect(parse('{').ok).toBe(false);
    expect(parse({ magic: 'inny' }).ok).toBe(false);
    expect(parse({ ...replay, version: 99 }).ok).toBe(false);
    expect(parse({ ...replay, events: [{ t: 1, cmd: { type: 'constructor' } }] }).ok).toBe(false);
    expect(parse({ ...replay, dataHash: '00000000' })).toMatchObject({
      ok: true,
      dataChanged: true,
    });
  }, 60_000);
});
