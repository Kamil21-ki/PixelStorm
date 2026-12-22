// Sterowanie odtwarzaniem: pauza, prędkość, przewijanie do zdarzeń. Czysta logika.
export class ReplayPlayer {
  constructor({ driver, cfg }) {
    Object.assign(this, { driver, cfg });
    this.speed = cfg.speeds[0];
    this.paused = false;
    this.target = null; // krok, do którego przewijamy
    this.backlogMs = 0;
  }

  get replay() {
    return this.driver.replay;
  }

  get finished() {
    return !this.driver.canStep || this.driver.tick >= this.replay.ticks;
  }

  setSpeed(speed) {
    if (!this.cfg.speeds.includes(speed)) return;
    this.speed = speed;
    this.paused = false;
  }

  togglePause() {
    this.paused = !this.paused;
  }

  // -> false, gdy cel jest w przeszłości (trzeba zacząć odtwarzanie od nowa).
  seek(tick) {
    if (tick < this.driver.tick) return false;
    this.target = Math.min(tick, this.replay.ticks);
    return true;
  }

  // Krok, od którego warto oglądać sąsiedni znacznik (z wyprzedzeniem jumpLeadSec) albo null.
  markerTick(direction) {
    const lead = Math.round(this.cfg.jumpLeadSec * this.cfg.tickHz);
    const starts = this.replay.markers.map((m) => Math.max(0, m.t - lead));
    const from = this.target ?? this.driver.tick;
    // Cofając się, pomijamy znacznik, przed którym właśnie stoimy.
    const margin = Math.round(this.cfg.tickHz);
    const found =
      direction > 0 ? starts.find((t) => t > from) : starts.findLast((t) => t < from - margin);
    return found ?? (direction > 0 ? null : 0);
  }

  update(rawDeltaMs) {
    if (this.finished) return Promise.resolve();
    const { driver, cfg } = this;
    if (this.target !== null) {
      if (driver.tick >= this.target) this.target = null;
      else return driver.runTicks(Math.min(cfg.seekTicksPerFrame, this.target - driver.tick));
    }
    if (this.paused) return Promise.resolve();
    // Pauzę nagraną przez gracza (skala 0) przeskakujemy do następnego rozkazu.
    if (driver.world.clock.timeScale === 0 && !driver.world.minigames.isActive) {
      return driver.runTicks(cfg.seekTicksPerFrame, () => driver.world.clock.timeScale === 0);
    }
    const max = cfg.maxTicksPerFrame;
    this.backlogMs = Math.min(this.backlogMs + rawDeltaMs * this.speed, max * driver.tickMs);
    const ticks = Math.floor(this.backlogMs / driver.tickMs);
    this.backlogMs -= ticks * driver.tickMs;
    return ticks > 0 ? driver.runTicks(ticks) : Promise.resolve();
  }
}
