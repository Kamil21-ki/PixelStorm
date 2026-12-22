import { createSeededRng } from '../core/seededRng.js';
import { TrafficLights, axisOfStep } from './TrafficLights.js';

const key = (x, y) => `${x},${y}`;

// Ruch drogowy: światła + zatłoczenie odcinków (czysta logika, bez Phasera).
// Zatłoczenie odcinka = bazowe dzielnicy x mnożnik pory dyżuru x losowe
// odchylenie odcinka; prędkość na kaflu odcinka dzielona przez (1 + zatłoczenie).
// Zielona Fala zdejmuje korek z odcinków przylegających do skrzyżowania.
// map: CityMap (segments, intersections, districtAt); trafficBalance: balance.traffic;
// reliefFraction: balance.greenWave.congestionRelief (0-1, część korka, która znika).
export class TrafficModel {
  constructor({
    map,
    trafficBalance,
    reliefFraction = 1,
    periodId = trafficBalance.defaultPeriod,
    modifiers = [],
  }) {
    this.map = map;
    this.balance = trafficBalance;
    this.reliefFraction = reliefFraction;
    this.modifiers = [...modifiers];
    this.congestionSources = []; // dodatkowy korek (zdarzenia masowe): { congestionAt(x, y) }
    this.segments = map.segments ?? [];
    this.lights = new TrafficLights(map.intersections ?? [], trafficBalance.lightCycle);
    this.segmentOfTile = new Map();
    for (const seg of this.segments) {
      for (const t of seg.tiles) this.segmentOfTile.set(key(t.x, t.y), seg);
    }
    this.relief = new Map(); // intersectionId -> liczba aktywnych fal
    this.variation = this.segments.map(() => 0);
    const rng = createSeededRng(trafficBalance.seed);
    for (let i = 0; i < this.segments.length; i++) this.variation[i] = rng() * 2 - 1;
    this.setPeriod(periodId);
  }

  // Pora dyżuru z balance.traffic.periodMultiplier (np. "morningRush").
  setPeriod(periodId) {
    const mult = this.balance.periodMultiplier[periodId];
    if (mult === undefined) throw new Error(`TrafficModel: nieznana pora dyżuru "${periodId}"`);
    this.periodId = periodId;
    this.baseCongestion = this.segments.map((seg, i) => {
      const mid =
        seg.tiles[Math.floor(seg.tiles.length / 2)] ?? this.map.getIntersection?.(seg.from)?.tile;
      const districtId = mid ? (this.map.districtAt?.(mid.x, mid.y)?.id ?? null) : null;
      const district =
        this.balance.districtCongestion[districtId] ?? this.balance.defaultCongestion;
      const spread = 1 + this.balance.segmentVariation * this.variation[i];
      return Math.min(this.balance.maxCongestion, Math.max(0, district * mult * spread));
    });
  }

  update(dtSec) {
    this.lights.update(dtSec);
  }

  setRelief(intersectionId, on) {
    const n = (this.relief.get(intersectionId) ?? 0) + (on ? 1 : -1);
    if (n > 0) this.relief.set(intersectionId, n);
    else this.relief.delete(intersectionId);
  }

  isRelieved(segment) {
    return this.relief.has(segment.from) || (segment.to !== null && this.relief.has(segment.to));
  }

  // Dodatkowe źródło korka (np. zdarzenie masowe): { congestionAt(x, y) } -> wartość >= 0 dodawana do bazy.
  addCongestionSource(source) {
    this.congestionSources.push(source);
  }

  // Bieżące zatłoczenie (0 = swobodnie) na kaflu drogi; Zielona Fala zdejmuje część całości.
  congestionAt(x, y) {
    const seg = this.segmentOfTile.get(key(x, y));
    if (!seg) return 0;
    let congestion = this.baseCongestion[seg.id - 1];
    for (const source of this.congestionSources) congestion += source.congestionAt(x, y);
    return this.isRelieved(seg) ? congestion * (1 - this.reliefFraction) : congestion;
  }

  // Dodatkowe mnożniki prędkości na kaflu (pogoda, awaria zasilania): { speedMultiplier(x, y) }.
  addModifier(modifier) {
    this.modifiers.push(modifier);
  }

  // Mnożnik prędkości od zatłoczenia i modyfikatorów (pogoda, zasilanie).
  speedMultiplier(x, y) {
    let m = 1 / (1 + this.congestionAt(x, y));
    for (const mod of this.modifiers) m *= mod.speedMultiplier(x, y);
    return m;
  }

  // Czy pojazd stojący na środku kafla `from` może wjechać na `to` (światła).
  canEnter(from, to) {
    return this.lights.canEnter(from, to);
  }

  // Przewidywany czas dojazdu (s) po trasie: korki, czerwone światła, rozpędzanie.
  // position: { x, y } w kaflach (może być między kaflami), tiles: kafle do pokonania,
  // atCenter: pojazd stoi na środku kafla `lastTile` (wtedy światła liczą się na pierwszym kroku).
  // speedFactorAt(x, y): mnożnik drogi z siatki.
  estimateSec({
    position,
    lastTile,
    tiles,
    topSpeed,
    acceleration,
    startSpeed = 0,
    speedFactorAt,
  }) {
    let t = 0;
    let from = position;
    let fromTile =
      position.x === lastTile.x && position.y === lastTile.y
        ? { x: lastTile.x, y: lastTile.y }
        : null;
    const lose = (v0) => Math.max(0, topSpeed * topSpeed - v0 * v0) / (2 * acceleration * topSpeed);
    t += lose(startSpeed);
    for (const tile of tiles) {
      const len = Math.hypot(tile.x - from.x, tile.y - from.y);
      if (len > 0) {
        if (fromTile) {
          const wait = this.lights
            .get(this.lights.idAt(tile.x, tile.y))
            ?.waitFor(axisOfStep(fromTile, tile), t);
          if (wait) t += wait + lose(0);
        }
        const v =
          topSpeed * (speedFactorAt(tile.x, tile.y) || 1) * this.speedMultiplier(tile.x, tile.y);
        t += len / v;
      }
      from = tile;
      fromTile = tile;
    }
    return t;
  }
}
