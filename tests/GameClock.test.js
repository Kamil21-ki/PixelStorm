import { describe, expect, it, vi } from 'vitest';
import { GameClock } from '../src/core/GameClock.js';

describe('GameClock', () => {
  it('domyślnie nie zmienia delty', () => {
    expect(new GameClock().delta(16)).toBe(16);
  });

  it('skaluje deltę przez timeScale', () => {
    const clock = new GameClock();
    clock.setTimeScale(0.5);
    expect(clock.delta(20)).toBe(10);
  });

  it('odrzuca nieprawidłową skalę', () => {
    expect(() => new GameClock().setTimeScale(-1)).toThrow();
  });

  it('emituje clock:timescale', () => {
    const bus = { emit: vi.fn() };
    new GameClock({ bus }).setTimeScale(0.3);
    expect(bus.emit).toHaveBeenCalledWith('clock:timescale', { scale: 0.3, previous: 1 });
  });
});
