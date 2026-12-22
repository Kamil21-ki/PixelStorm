// Rozkazy gracza jako dane. Gra i powtórka wykonują je tą samą funkcją, więc to jedyna droga,
// którą wejście gracza zmienia symulację (format: docs/replay-format.md). Czysta logika.

// Zielona Fala dla wozu: pierwsze wolne skrzyżowanie na trasie; odmowy zgłasza sam system.
function greenWaveForUnit({ fleet, greenWave, bus }, unitId) {
  const v = fleet.get(unitId);
  if (!v) return;
  const route = greenWave.routeIntersections(v);
  const target = route.find((c) => !greenWave.isActive(c.intersectionId)) ?? route[0];
  if (!target) {
    bus.emit('greenwave:rejected', { intersectionId: null, reason: 'notOnRoute' });
    return;
  }
  greenWave.activate(target.intersectionId);
}

// type -> (world, cmd) => wynik | Promise<wynik>
const COMMANDS = {
  clock: (w, c) => w.clock.setTimeScale(c.scale),
  dispatch: (w, c) => w.dispatch.dispatch(c.unitId, c.incidentId),
  transport: (w, c) => w.hospitals.choose(c.unitId, c.hospitalId),
  greenWave: (w, c) => greenWaveForUnit(w, c.unitId),
  greenWaveAt: (w, c) => w.greenWave.activate(c.intersectionId),
  patrol: (w, c) => w.analyst.sendPatrol(c.areaId),
  drone: (w, c) => w.drones.send(c.incidentId),
  warn: (w, c) => w.sensors.warn(c.incidentId),
  relay: (w, c) => {
    const result = w.comms.activate(c.relayId);
    if (!result.ok) w.bus.emit('relay:rejected', { relayId: c.relayId, reason: result.reason });
    return result;
  },
  lprWarn: (w, c) => {
    const result = w.lpr.warn(c.vehicleId);
    if (!result.ok) w.bus.emit('lpr:rejected', { vehicleId: c.vehicleId, reason: result.reason });
    return result;
  },
  minigameRequest: (w, c) => w.minigames.handleRequest(c.minigame, c.incidentId),
  minigameStart: (w, c) => w.minigames.start({ type: c.minigame, incidentId: c.incidentId }),
  minigameResult: (w, c) => w.minigames.finalize(c.outcome),
  startNext: (w) => w.minigames.startNext(),
  // Otwarte podglądy kamer: odsłaniają ukryte cechy zdarzeń (ReplayDriver).
  previews: () => {},
  debugDispatch: (w, c) => w.fleet.dispatch(c.unitId, c.target),
  debugBlock: (w, c) => w.pathfinder.unblockTile(c.x, c.y) || w.pathfinder.blockTile(c.x, c.y),
  debugSpawn: (w) => w.incidents.spawn(),
};

export const COMMAND_TYPES = Object.freeze(Object.keys(COMMANDS));

export function applyCommand(world, cmd) {
  const run = Object.hasOwn(COMMANDS, cmd.type) ? COMMANDS[cmd.type] : null;
  if (!run) throw new Error(`powtórka: nieznany rozkaz "${cmd.type}"`);
  return run(world, cmd);
}
