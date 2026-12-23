import { EventEmitter } from 'node:events';
import { GameClock } from '../core/GameClock.js';
import { ReplayDriver } from '../systems/ReplayDriver.js';
import { applyShiftState } from '../systems/ShiftSnapshot.js';
import { createShiftWorld } from '../systems/ShiftWorld.js';

// Świat dyżuru z kierowcą powtórki, bez grafiki (testy i analiza balansu).
export function headlessSession({ data, map, setup, replay = null }) {
  const bus = new EventEmitter();
  bus.setMaxListeners(0);
  const clock = new GameClock({ bus });
  const world = createShiftWorld({
    data,
    map,
    shift: setup.shift,
    upgrades: setup.upgrades,
    cameraSlots: setup.cameraSlots,
    bus,
    clock,
    launcher: { open: () => {}, close: () => {} },
  });
  const driver = new ReplayDriver({ world, cfg: data.balance.replay, replay });
  const session = { bus, clock, world, driver, result: null, telemetry: null };
  bus.on('shift:ended', (r) => (session.result = r));
  bus.on('telemetry:ready', (t) => (session.telemetry = t.csv));
  if (setup.initialState) applyShiftState(world, setup.initialState);
  world.start();
  driver.begin();
  return session;
}

// Odtwarza całą powtórkę. -> sesja z polami result i telemetry.
export async function runReplay({ data, map, replay, chunk = 600 }) {
  const session = headlessSession({ data, map, setup: replay, replay });
  const { driver } = session;
  while (driver.canStep && driver.tick < replay.ticks) {
    await driver.runTicks(Math.min(chunk, replay.ticks - driver.tick));
  }
  return session;
}
