// Zegar gry ze skalą czasu. Używają go ruch pojazdów i timery zdarzeń, UI nie.
export class GameClock {
  constructor({ bus = null, timeScale = 1 } = {}) {
    this.bus = bus;
    this.timeScale = timeScale;
  }

  setTimeScale(scale) {
    if (!Number.isFinite(scale) || scale < 0) {
      throw new Error(`GameClock: nieprawidłowa timeScale: ${scale}`);
    }
    const previous = this.timeScale;
    this.timeScale = scale;
    if (this.bus && previous !== scale) this.bus.emit('clock:timescale', { scale, previous });
  }

  // Skorygowana delta (ms) dla surowej delty klatki.
  delta(rawDelta) {
    return rawDelta * this.timeScale;
  }
}
