// Tactical Slow-Motion: płynna zmiana GameClock.timeScale przy wejściu w minigrę
// i powrót do 1 po wyjściu. Czysta logika; update() wołane z klatki sceny.
const NORMAL_SCALE = 1;

export class SlowMotion {
  // balance: { slowMotionScale, minigames: { slowMotionTweenMs } }
  constructor({ clock, balance }) {
    this.clock = clock;
    this.targetScale = balance.slowMotionScale;
    this.tweenMs = balance.minigames.slowMotionTweenMs;
    this.tween = null; // { from, to, elapsedMs }
  }

  get isTweening() {
    return this.tween !== null;
  }

  enter() {
    this.startTween(this.targetScale);
  }

  exit() {
    this.startTween(NORMAL_SCALE);
  }

  // Natychmiastowy powrót do normy (zamknięcie sceny).
  reset() {
    this.tween = null;
    this.clock.setTimeScale(NORMAL_SCALE);
  }

  startTween(to) {
    const from = this.clock.timeScale;
    if (from === to) {
      this.tween = null;
      return;
    }
    this.tween = { from, to, elapsedMs: 0 };
  }

  // rawDeltaMs: surowa delta klatki (nie przez GameClock).
  update(rawDeltaMs) {
    const t = this.tween;
    if (!t) return;
    t.elapsedMs += rawDeltaMs;
    const k = Math.min(1, this.tweenMs > 0 ? t.elapsedMs / this.tweenMs : 1);
    const eased = k * k * (3 - 2 * k); // smoothstep
    this.clock.setTimeScale(k >= 1 ? t.to : t.from + (t.to - t.from) * eased);
    if (k >= 1) this.tween = null;
  }
}
