import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { GameClock } from '../src/core/GameClock.js';
import { loadGameData, upgradeEffects } from '../src/sim/nodeData.js';
import { createShiftWorld } from '../src/systems/ShiftWorld.js';

async function world(shiftIndex = 0) {
  const { data, map, shifts } = await loadGameData();
  const bus = new EventEmitter();
  const clock = new GameClock({ bus });
  const w = createShiftWorld({
    data,
    map,
    shift: shifts[shiftIndex],
    upgrades: upgradeEffects(data),
    bus,
    clock,
    launcher: { open() {}, close() {} },
  });
  w.start();
  return w;
}

describe('DebugTools', () => {
  it('przyspiesza czas tylko do wartości z balance.debug', async () => {
    const w = await world();
    expect(w.debug.setSpeed(7)).toBe(false);
    expect(w.debug.setSpeed(30)).toBe(true);
    expect(w.clock.timeScale).toBe(30);
    expect(w.debug.used).toBe(true);
  });

  it('klatka przy dużej skali jest dzielona na kroki (czas gry zgodny ze skalą)', async () => {
    const w = await world();
    w.debug.setSpeed(30);
    w.update(100); // 100 ms * 30 = 3 s czasu gry
    expect(w.incidents.timeSec).toBeCloseTo(3, 1);
  });

  it('god-mode wstrzymuje przepadanie zgłoszeń i eskalację', async () => {
    const w = await world();
    w.debug.setGodMode(true);
    const inc = w.debug.forceIncident('apartmentFire');
    const severity = inc.severity;
    w.debug.setSpeed(30);
    for (let i = 0; i < 400; i++) w.update(100); // ~20 min czasu gry
    expect(inc.isClosed).toBe(false);
    expect(inc.severity).toBe(severity);
  });

  it('wynik dyżuru z użyciem narzędzi jest oznaczony jako debug', async () => {
    const w = await world();
    let result = null;
    w.bus.on('shift:ended', (r) => (result = r));
    w.debug.endShift();
    expect(result.debug).toBe(true);
  });

  it('bez użycia narzędzi wynik nie jest oznaczony', async () => {
    const w = await world();
    let result = null;
    w.bus.on('shift:ended', (r) => (result = r));
    w.shiftRunner.finish();
    expect(result.debug).toBe(false);
  });
});
