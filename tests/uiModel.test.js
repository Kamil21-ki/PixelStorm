import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { UiBridge } from '../src/scenes/city/UiBridge.js';
import {
  DEFAULT_FILTERS,
  describeClock,
  filterIncidents,
  formatClock,
  hotkeyAction,
  narrate,
  sortIncidents,
  visibleIncidents,
} from '../src/ui/uiModel.js';

const inc = (id, severity, extra = {}) => ({
  id,
  severity,
  type: 'fire',
  isClosed: false,
  createdAtSec: 0,
  assigned: [],
  ...extra,
});

import { applyCommand } from '../src/systems/ReplayCommands.js';

describe('lista zgłoszeń', () => {
  it('sortuje po powadze malejąco, zamknięte na końcu, starsze wyżej', () => {
    const list = [
      inc('a', 2),
      inc('b', 5, { isClosed: true }),
      inc('c', 4, { createdAtSec: 9 }),
      inc('d', 4, { createdAtSec: 3 }),
    ];
    expect(sortIncidents(list).map((i) => i.id)).toEqual(['d', 'c', 'a', 'b']);
  });

  it('filtruje po typie, powadze i braku jednostek', () => {
    const list = [
      inc('a', 2),
      inc('b', 4, { type: 'collision' }),
      inc('c', 5, { assigned: [{ unitId: 'x' }] }),
    ];
    const ids = (f) => filterIncidents(list, { ...DEFAULT_FILTERS, ...f }).map((i) => i.id);
    expect(ids({})).toEqual(['a', 'b', 'c']);
    expect(ids({ types: ['collision'] })).toEqual(['b']);
    expect(ids({ minSeverity: 4 })).toEqual(['b', 'c']);
    expect(ids({ onlyUnassigned: true })).toEqual(['a', 'b']);
  });

  it('zamknięte zgłoszenie znika po czasie rzeczywistym', () => {
    const seen = new Map();
    const list = [inc('a', 1, { isClosed: true })];
    expect(visibleIncidents(list, seen, 1000, 500)).toHaveLength(1);
    expect(visibleIncidents(list, seen, 1400, 500)).toHaveLength(1);
    expect(visibleIncidents(list, seen, 1600, 500)).toHaveLength(0);
  });
});

describe('czas i skróty', () => {
  it('opisuje pauzę, slow-motion, normę i przyspieszenie ikoną i etykietą', () => {
    expect(describeClock(0).mode).toBe('paused');
    expect(describeClock(0.3)).toMatchObject({ mode: 'slow', label: 'Slow-motion ×0,30' });
    expect(describeClock(1).mode).toBe('normal');
    expect(describeClock(3).mode).toBe('fast');
    for (const s of [0, 0.3, 1, 3]) expect(describeClock(s).icon).toBeTruthy();
  });

  it('mapuje klawisze na akcje', () => {
    const speeds = [1, 2, 3];
    const b = {
      pause: 'Space',
      speed1: 'Digit1',
      speed2: 'Digit2',
      speed3: 'Digit3',
      close: 'Escape',
      heatmap: 'KeyH',
    };
    expect(hotkeyAction('Space', speeds, b)).toEqual({ type: 'pause' });
    expect(hotkeyAction('Escape', speeds, b)).toEqual({ type: 'close' });
    expect(hotkeyAction('Digit2', speeds, b)).toEqual({ type: 'speed', scale: 2 });
    expect(hotkeyAction('Digit4', speeds, b)).toBeNull();
    expect(hotkeyAction('KeyX', speeds, b)).toBeNull();
    expect(hotkeyAction('KeyP', speeds, { ...b, pause: 'KeyP' })).toEqual({ type: 'pause' });
  });

  it('formatuje zegar dyżuru', () => {
    expect(formatClock(75)).toBe('01:15');
    expect(formatClock(3725)).toBe('1:02:05');
  });
});

describe('komunikaty radiowe', () => {
  const ctx = { incidentName: (id) => `Zgł. ${id}`, unitName: (id) => `Wóz ${id}` };

  it('opisuje wysłanie jednostki i pomija zdarzenia bez komunikatu', () => {
    const m = narrate('unit:dispatched', { unitId: 'u1', incidentId: 'i1', etaSec: 65 }, ctx);
    expect(m.from).toBe('Wóz u1');
    expect(m.text).toContain('Zgł. i1');
    expect(m.text).toContain('1:05');
    expect(narrate('fire:spread', {}, ctx)).toBeNull();
  });

  it('powaga >= 4 daje priorytet krytyczny', () => {
    expect(narrate('incident:created', { id: 'a', severity: 4 }, ctx).priority).toBe('critical');
    expect(narrate('incident:created', { id: 'a', severity: 2 }, ctx).priority).toBe('normal');
  });
});

describe('UiBridge', () => {
  function setup({ minigameActive = false } = {}) {
    const bus = new EventEmitter();
    const calls = [];
    const clock = { timeScale: 1, setTimeScale: (s) => calls.push(s) };
    const dispatch = {
      getOptions: async () => [{ unitId: 'u1' }],
      dispatch: async () => ({ ok: true, etaSec: 30 }),
    };
    const driver = { submit: async (cmd) => applyCommand({ clock, dispatch }, cmd) };
    const bridge = new UiBridge({
      driver,
      bus,
      clock,
      incidents: { incidents: [], timeSec: 12 },
      fleet: { vehicles: [], get: () => null },
      dispatch,
      greenWave: {},
      map: { districts: [] },
      minigames: { isActive: minigameActive },
    });
    return { bus, bridge, calls };
  }

  it('wykonuje żądanie zmiany czasu, ale nie w trakcie minigry', () => {
    const a = setup();
    a.bus.emit('clock:request', { scale: 0 });
    expect(a.calls).toEqual([0]);
    const b = setup({ minigameActive: true });
    b.bus.emit('clock:request', { scale: 2 });
    expect(b.calls).toEqual([]);
  });

  it('odpowiada zdarzeniami na żądania wysłania i listy opcji', async () => {
    const { bus } = setup();
    const got = {};
    bus.on('ui:dispatch-result', (r) => (got.result = r));
    bus.on('ui:options', (o) => (got.options = o));
    bus.emit('ui:dispatch-request', { unitId: 'u1', incidentId: 'i1' });
    bus.emit('ui:options-request', { incidentId: 'i1' });
    await new Promise((r) => setTimeout(r, 0));
    expect(got.result).toEqual({ unitId: 'u1', incidentId: 'i1', ok: true, etaSec: 30 });
    expect(got.options.options).toEqual([{ unitId: 'u1' }]);
  });

  it('publikuje migawkę z czasem gry i skalą', () => {
    const { bus, bridge } = setup();
    let snap = null;
    bus.on('ui:snapshot', (s) => (snap = s));
    bridge.publish();
    expect(snap).toMatchObject({ timeSec: 12, timeScale: 1, incidents: [], units: [] });
  });
});
