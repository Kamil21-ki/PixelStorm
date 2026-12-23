import { GameClock } from '../core/GameClock.js';
import { checksum, decodeJson, encodeJson } from '../core/ShiftSaveStore.js';
import { COMMAND_TYPES } from './ReplayCommands.js';
import { applyShiftState } from './ShiftSnapshot.js';
import { createShiftWorld } from './ShiftWorld.js';

// Plik powtórki: budowanie, zapis, odczyt i porównanie wyniku (docs/replay-format.md).
export const REPLAY_MAGIC = 'nexus-replay';
export const REPLAY_VERSION = 1;

// Dane, od których zależy przebieg symulacji (teksty radiowe, quiz itp. nie wpływają).
const SIM_DATA = [
  'balance',
  'incidents',
  'vehicles',
  'cameras',
  'drones',
  'mass-events',
  'zones',
  'upgrades',
];

export const dataHash = (data) => checksum(JSON.stringify(SIM_DATA.map((n) => data[n] ?? null)));

// Pola wyniku dyżuru, które muszą się zgadzać po odtworzeniu.
export function fingerprint(result) {
  const { stars, stats, elapsedSec, timeSec, peopleSaved, losses, report } = result;
  return JSON.parse(
    JSON.stringify({
      stars,
      stats,
      elapsedSec,
      timeSec,
      peopleSaved,
      losses,
      score: report?.score,
      reportSaved: report?.peopleSaved,
      infrastructureLoss: report?.infrastructureLoss,
    }),
  );
}

// result: świeży wynik dyżuru; replay.result to już gotowy odcisk.
export const matchesRecording = (result, replay) =>
  JSON.stringify(fingerprint(result)) === JSON.stringify(replay.result);

// driver: ReplayDriver po zakończonym dyżurze; setup: to, z czego zbudowano świat.
export function buildReplay({ driver, setup, result, data, now = new Date() }) {
  return {
    magic: REPLAY_MAGIC,
    version: REPLAY_VERSION,
    createdAt: now.toISOString(),
    tickHz: driver.cfg.tickHz,
    dataHash: dataHash(data),
    shift: setup.shift,
    seed: setup.shift.seed,
    upgrades: setup.upgrades,
    cameraSlots: setup.cameraSlots,
    challenge: setup.challenge,
    initialState: setup.initialState,
    budget: setup.budget,
    debug: driver.world.debug.used,
    // Krok, w którym dyżur się skończył, jeszcze trwa - stąd +1.
    ticks: driver.tick + 1,
    events: driver.events,
    markers: driver.markers,
    result: fingerprint(result),
  };
}

export const serializeReplay = (replay) => encodeJson(replay);

export const replayFileName = (replay) =>
  `powtorka-${replay.shift.id}-${replay.createdAt.replace(/[:.]/g, '-')}.nexus-replay.json`;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTick = (v) => Number.isInteger(v) && v >= 0;

function problemIn(r, tickHz) {
  if (!isObj(r) || r.magic !== REPLAY_MAGIC) return 'to nie jest plik powtórki';
  if (r.version !== REPLAY_VERSION) return `nieobsługiwana wersja powtórki (${r.version})`;
  if (r.tickHz !== tickHz) return 'powtórka nagrana z innym krokiem symulacji';
  if (!isObj(r.shift) || typeof r.shift.id !== 'string' || !isObj(r.shift.start)) {
    return 'brak opisu dyżuru';
  }
  if (!isObj(r.upgrades) || !Array.isArray(r.cameraSlots)) return 'brak wyposażenia centrum';
  if (r.initialState !== null && !isObj(r.initialState)) return 'błędny stan początkowy';
  if (!isTick(r.ticks) || !isObj(r.result)) return 'brak długości albo wyniku';
  if (!Array.isArray(r.events) || !Array.isArray(r.markers)) return 'brak listy zdarzeń';
  let last = 0;
  for (const e of r.events) {
    if (!isObj(e) || !isTick(e.t) || e.t < last) return 'zdarzenia: błędna kolejność';
    last = e.t;
    if (e.cmd ? !COMMAND_TYPES.includes(e.cmd.type) : !isObj(e.note)) return 'nieznany rozkaz';
    if (e.cmd?.type === 'previews' && !Array.isArray(e.cmd.ids)) return 'błędne podglądy';
  }
  if (!r.markers.every((m) => isObj(m) && isTick(m.t))) return 'błędne znaczniki';
  return null;
}

// -> { ok: true, replay, dataChanged } | { ok: false, reason }
export function parseReplay(text, { data }) {
  const cfg = data.balance.replay;
  if (typeof text !== 'string' || text.length > cfg.maxFileBytes) {
    return { ok: false, reason: 'plik jest zbyt duży' };
  }
  let replay;
  try {
    replay = decodeJson(text);
  } catch {
    return { ok: false, reason: 'plik jest uszkodzony' };
  }
  const reason = problemIn(replay, cfg.tickHz);
  if (reason) return { ok: false, reason };
  return { ok: true, replay, dataChanged: replay.dataHash !== dataHash(data) };
}

// Próbne zbudowanie świata przed wejściem do powtórki: plik z zewnątrz może mieć błędny dyżur.
// createBus: () => osobna szyna zdarzeń. -> komunikat błędu albo null.
export function checkReplay({ replay, data, map, createBus }) {
  let world = null;
  try {
    const bus = createBus();
    world = createShiftWorld({
      data,
      map,
      shift: replay.shift,
      upgrades: replay.upgrades,
      cameraSlots: replay.cameraSlots,
      bus,
      clock: new GameClock({ bus }),
      launcher: { open: () => {}, close: () => {} },
    });
    if (replay.initialState) applyShiftState(world, replay.initialState);
    return null;
  } catch (err) {
    return err.message;
  } finally {
    world?.destroy();
  }
}
