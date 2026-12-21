import { EventEmitter } from 'node:events';
import { GameClock } from '../../src/core/GameClock.js';
import { createShiftWorld } from '../../src/systems/ShiftWorld.js';
import { loadGameData, upgradeEffects } from '../../src/sim/nodeData.js';

export const flush = () => new Promise((r) => setTimeout(r, 0));

let cached = null;
export async function gameData() {
  cached ??= await loadGameData();
  return cached;
}

// Świat dyżuru bez grafiki + zapis zdarzeń z szyny (do porównania przebiegów).
// Minigry kończą się od razu sukcesem (po kroku świata), żeby przebieg był deterministyczny.
export async function buildWorld(shiftPrefix) {
  const { data, map, shifts } = await gameData();
  const shift = shifts.find((s) => s.id.startsWith(shiftPrefix));
  const bus = new EventEmitter();
  bus.setMaxListeners(0);
  const log = [];
  const emit = bus.emit.bind(bus);
  bus.emit = (name, payload) => {
    log.push(`${name} ${JSON.stringify(payload)}`);
    return emit(name, payload);
  };
  const clock = new GameClock({ bus });
  const ctx = { pending: [], log };
  const launcher = {
    open: (type, params) => ctx.pending.push(params),
    close: () => {},
  };
  const world = createShiftWorld({
    data,
    map,
    shift,
    upgrades: upgradeEffects(data),
    bus,
    clock,
    launcher,
  });
  return { world, bus, ctx, data, map, shift };
}

// Stały "gracz": wysyła brakujące służby, włącza Zieloną Falę i przekaźniki. Bez własnego stanu,
// więc ten sam kod prowadzi świat oryginalny i wczytany z zapisu.
export async function playerTick(world) {
  for (const relay of world.zones.relays ?? []) {
    if (world.shift.comms) world.comms.activate(relay.id);
  }
  const open = world.incidents.active().filter((i) => i.canDispatch);
  for (const inc of open) {
    const covered = new Set(inc.assignedUnits.map((u) => u.service));
    const missing = inc.knownServices.filter((s) => !covered.has(s));
    if (missing.length === 0) continue;
    const options = await world.dispatch.getOptions(inc.id);
    for (const service of missing) {
      const pick = options.find((o) => o.service === service && o.etaSec !== null);
      if (!pick) continue;
      const res = await world.dispatch.dispatch(pick.unitId, inc.id);
      if (res.ok) options.splice(options.indexOf(pick), 1);
    }
  }
  for (const v of world.hospitals.loadedUnits()) {
    const open = (await world.hospitals.getOptions(v.id)).filter(
      (o) => !o.full && o.etaSec !== null,
    );
    if (open.length) await world.hospitals.choose(v.id, open[0].hospitalId);
  }
  const waves = world.greenWave.candidates().sort((a, b) => a.tilesAhead - b.tilesAhead);
  for (const c of waves) world.greenWave.activate(c.intersectionId);
}

export const PLAYER_EVERY = 5; // kroków świata między decyzjami gracza

// Jeden krok pętli gry: decyzja gracza co PLAYER_EVERY kroków, krok świata, dokończenie minigier.
export async function stepWorld(world, ctx, stepMs, i) {
  if (i % PLAYER_EVERY === 0) await playerTick(world);
  world.update(stepMs);
  while (ctx.pending.length && world.minigames.isActive) {
    const { control } = ctx.pending.shift();
    control.complete({ success: true, score: 80, effects: {} });
  }
  if (i % PLAYER_EVERY === 0) await flush(); // trasy liczone asynchronicznie
}
