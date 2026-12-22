// Czysta logika ruchu cywilnego (bez Phasera): gęstość od zatłoczenia, ustępowanie
// pojazdom służb, pula obiektów i ochrona wydajności. Parametry: balance.civilianTraffic.

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Docelowa liczba aut na kafel odcinka: rośnie liniowo z zatłoczeniem do maxDensity.
export function densityFor(congestion, cfg, maxCongestion) {
  const t = maxCongestion > 0 ? clamp01(congestion / maxCongestion) : 0;
  return cfg.minDensity + (cfg.maxDensity - cfg.minDensity) * t;
}

// Pojemność odcinka (liczba aut obu kierunków naraz).
export function segmentCapacity(tileCount, congestion, cfg, maxCongestion) {
  const cap = Math.round(densityFor(congestion, cfg, maxCongestion) * tileCount);
  return Math.max(cfg.minSegmentCapacity, cap);
}

// Mnożnik prędkości auta wobec wozu na sygnałach.
// carToSiren: wektor od wozu do auta (kafle); sirenHeading: kierunek wozu (rad).
// -> { factor (0 = stoi), intensity (0-1, siła zjeżdżania na bok) }.
export function yieldResponse(dx, dy, sirenHeading, cfg) {
  const d = Math.hypot(dx, dy);
  const y = cfg.yield;
  if (d >= y.radiusTiles) return { factor: 1, intensity: 0 };
  // Auta daleko za wozem (już minął) wracają do jazdy.
  const along = dx * Math.cos(sirenHeading) + dy * Math.sin(sirenHeading);
  if (along < -y.behindToleranceTiles) return { factor: 1, intensity: 0 };
  if (d <= y.stopRadiusTiles) return { factor: 0, intensity: 1 };
  const t = (d - y.stopRadiusTiles) / (y.radiusTiles - y.stopRadiusTiles); // 0 blisko, 1 daleko
  return { factor: y.minSpeedFactor + (1 - y.minSpeedFactor) * t, intensity: 1 - t };
}

// Pula obiektów: stała liczba, bez alokacji w trakcie gry.
export class ObjectPool {
  constructor(size, create) {
    this.items = Array.from({ length: size }, (_, i) => create(i));
    this.free = this.items.map((_, i) => size - 1 - i); // stos wolnych indeksów
  }

  get size() {
    return this.items.length;
  }

  get inUse() {
    return this.items.length - this.free.length;
  }

  // -> obiekt albo null, gdy pula wyczerpana.
  acquire() {
    const i = this.free.pop();
    return i === undefined ? null : this.items[i];
  }

  release(item) {
    if (!this.free.includes(item.id)) this.free.push(item.id);
  }
}

// Kontrola wydajności: średni FPS z okna sampleSec zmniejsza limit aut, a przy krytycznie
// niskim (albo długo niskim przy minimum) wyłącza ruch do czasu reset().
export class FpsGovernor {
  constructor(cfg, maxCars) {
    this.cfg = cfg.fps;
    this.maxCars = maxCars;
    this.reset();
  }

  reset() {
    this.limit = this.maxCars;
    this.disabled = false;
    this.windowSec = 0;
    this.frames = 0;
    this.lowWindows = 0;
    this.lastFps = null;
  }

  // frameMs: czas rzeczywisty klatki. -> null albo { limit, reason, fps } przy zmianie limitu.
  sample(frameMs) {
    const c = this.cfg;
    if (this.disabled || !(frameMs > 0) || frameMs > c.ignoreFrameMs) return null;
    this.windowSec += frameMs / 1000;
    this.frames++;
    if (this.windowSec < c.sampleSec) return null;
    const fps = this.frames / this.windowSec;
    this.windowSec = 0;
    this.frames = 0;
    this.lastFps = fps;
    return this.evaluate(fps);
  }

  evaluate(fps) {
    const c = this.cfg;
    const before = this.limit;
    if (fps < c.criticalFps) return this.disable(fps, 'critical');
    if (fps < c.lowFps) {
      this.lowWindows++;
      if (this.limit <= c.minCars) {
        return this.lowWindows >= c.disableAfterWindows ? this.disable(fps, 'sustained') : null;
      }
      this.limit = Math.max(c.minCars, Math.floor(this.limit * c.shrinkFactor));
    } else {
      this.lowWindows = 0;
      if (fps >= c.recoverFps && this.limit < this.maxCars) {
        this.limit = Math.min(this.maxCars, Math.ceil(this.limit * c.growFactor));
      }
    }
    return this.limit === before
      ? null
      : { limit: this.limit, reason: fps < c.lowFps ? 'lowFps' : 'recovered', fps };
  }

  disable(fps, reason) {
    this.disabled = true;
    this.limit = 0;
    return { limit: 0, reason, fps };
  }
}

// Walidacja sekcji balance.civilianTraffic (używa jej npm run validate:data).
export function validateCivilianTraffic(cfg) {
  const where = 'data/balance.json: civilianTraffic';
  if (!cfg || typeof cfg !== 'object') return [`${where}: brak sekcji`];
  const problems = [];
  const num = (path, v, min = 0) => {
    if (!Number.isFinite(v) || v < min)
      problems.push(`${where}.${path}: oczekiwano liczby >= ${min}`);
  };
  for (const key of [
    'maxCars',
    'minSegmentCapacity',
    'colorVariants',
    'speedTilesPerSec',
    'accelerationTilesPerSec2',
    'brakingTilesPerSec2',
    'spawnPerSec',
    'initialBurst',
    'maxPendingPaths',
    'minTripTiles',
    'tripTries',
    'laneOffsetTiles',
    'patienceSec',
    'densityRefreshSec',
    'maxStepSec',
    'maxStepsPerFrame',
  ]) {
    num(key, cfg[key]);
  }
  num('minDensity', cfg.minDensity);
  num('maxDensity', cfg.maxDensity, cfg.minDensity);
  const y = cfg.yield ?? {};
  for (const key of [
    'radiusTiles',
    'stopRadiusTiles',
    'behindToleranceTiles',
    'pullOverTiles',
    'pullRatePerSec',
  ]) {
    num(`yield.${key}`, y[key]);
  }
  if (!(y.minSpeedFactor >= 0 && y.minSpeedFactor <= 1)) {
    problems.push(`${where}.yield.minSpeedFactor: oczekiwano 0-1`);
  }
  if (!(y.stopRadiusTiles < y.radiusTiles)) {
    problems.push(`${where}.yield: stopRadiusTiles musi być mniejszy niż radiusTiles`);
  }
  const f = cfg.fps ?? {};
  for (const key of [
    'sampleSec',
    'ignoreFrameMs',
    'lowFps',
    'criticalFps',
    'recoverFps',
    'minCars',
    'disableAfterWindows',
  ]) {
    num(`fps.${key}`, f[key]);
  }
  if (!(f.criticalFps < f.lowFps && f.lowFps < f.recoverFps)) {
    problems.push(`${where}.fps: wymagane criticalFps < lowFps < recoverFps`);
  }
  if (!(f.shrinkFactor > 0 && f.shrinkFactor < 1))
    problems.push(`${where}.fps.shrinkFactor: oczekiwano (0, 1)`);
  if (!(f.growFactor > 1)) problems.push(`${where}.fps.growFactor: oczekiwano > 1`);
  if (f.minCars > cfg.maxCars) problems.push(`${where}.fps.minCars: większe niż maxCars`);
  return problems;
}
