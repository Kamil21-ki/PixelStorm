// Mapa cieplna zdarzeń: agregacja do siatki kafli, wygładzanie, najgorętsze obszary
// i wykrywanie martwych stref kamer (czysta logika, bez Phasera).
// cfg: balance.heatmap; punkty: { x, y, type } (kafle).
import { coveredTiles, monitoredTiles } from './coverage.js';

// Siatka wartości: { width, height, cells: number[] } (indeks y * width + x).
export function emptyGrid(width, height) {
  return { width, height, cells: new Array(width * height).fill(0) };
}

// Zlicza punkty w kaflach (punkty poza mapą są pomijane). weightOf(point) -> waga.
export function aggregateToGrid(points, width, height, weightOf = () => 1) {
  const grid = emptyGrid(width, height);
  for (const p of points) {
    if (p.x < 0 || p.y < 0 || p.x >= width || p.y >= height) continue;
    grid.cells[p.y * width + p.x] += weightOf(p);
  }
  return grid;
}

export const gridTotal = (grid) => grid.cells.reduce((a, b) => a + b, 0);
export const gridMax = (grid) => grid.cells.reduce((a, b) => Math.max(a, b), 0);

// Jądro trójkątne o promieniu r: wagi 1 - |d| / (r + 1), d = -r..r.
function kernel(radius) {
  const k = [];
  for (let d = -radius; d <= radius; d++) k.push(1 - Math.abs(d) / (radius + 1));
  return k;
}

// Rozmycie rozdzielne (poziomo, potem pionowo). Każdy kafel rozdaje swoją wartość sąsiadom,
// a wagi przy krawędzi są renormalizowane, więc suma wartości siatki się nie zmienia.
export function blurGrid(grid, radius) {
  const r = Math.max(0, Math.floor(radius));
  if (r === 0) return { ...grid, cells: [...grid.cells] };
  const k = kernel(r);
  const { width, height } = grid;
  const pass = (src, horizontal) => {
    const out = new Array(src.length).fill(0);
    const len = horizontal ? width : height;
    const lines = horizontal ? height : width;
    for (let line = 0; line < lines; line++) {
      for (let i = 0; i < len; i++) {
        const idx = horizontal ? line * width + i : i * width + line;
        const value = src[idx];
        if (value === 0) continue;
        let sum = 0;
        for (let d = -r; d <= r; d++) if (i + d >= 0 && i + d < len) sum += k[d + r];
        for (let d = -r; d <= r; d++) {
          const j = i + d;
          if (j < 0 || j >= len) continue;
          out[horizontal ? line * width + j : j * width + line] += (value * k[d + r]) / sum;
        }
      }
    }
    return out;
  };
  return { width, height, cells: pass(pass(grid.cells, true), false) };
}

const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// Najgorętsze obszary: kolejno największy szczyt, potem wygaszenie okolicy (separation kafli).
// -> [{ x, y, value, incidents }]; incidents = ile surowych zgłoszeń w promieniu `radius` od szczytu.
export function topHotspots(smooth, raw, { count, separation, radius }) {
  const cells = [...smooth.cells];
  const spots = [];
  while (spots.length < count) {
    let best = -1;
    for (let i = 0; i < cells.length; i++)
      if (cells[i] > 0 && (best < 0 || cells[i] > cells[best])) best = i;
    if (best < 0) break;
    const x = best % smooth.width;
    const y = Math.floor(best / smooth.width);
    let incidents = 0;
    for (let j = 0; j < raw.cells.length; j++) {
      if (raw.cells[j] > 0 && dist(j % raw.width, Math.floor(j / raw.width), x, y) <= radius) {
        incidents += raw.cells[j];
      }
    }
    spots.push({ x, y, value: cells[best], incidents });
    for (let j = 0; j < cells.length; j++) {
      if (dist(j % smooth.width, Math.floor(j / smooth.width), x, y) < separation) cells[j] = 0;
    }
  }
  return spots;
}

// Jaka część kafli budynków i dróg w promieniu od środka jest widziana przez kamery (0..1).
// Brak kafli do monitorowania liczy się jako 0 (nic tam nie widać).
export function coverageAround(center, radius, tiles, covered) {
  let total = 0;
  let seen = 0;
  for (const t of tiles) {
    if (dist(t.x, t.y, center.x, center.y) > radius) continue;
    total += 1;
    if (covered.has(`${t.x},${t.y}`)) seen += 1;
  }
  return total === 0 ? 0 : seen / total;
}

export const isDeadZone = (coverage, maxCoverage) => coverage <= maxCoverage;

// Pełna analiza: siatka rozmyta, maksimum i lista gorących obszarów z oceną pokrycia kamer.
// cameras: obiekty z sees(point, isBlocked); map: CityMap (width, height, getBuilding, getRoad).
export function analyzeHeat({ points, map, cameras, cfg }) {
  const raw = aggregateToGrid(points, map.width, map.height);
  const smooth = blurGrid(raw, cfg.blurRadiusTiles);
  const tiles = monitoredTiles(map);
  const covered = coveredTiles(map, cameras, tiles);
  const hotspots = topHotspots(smooth, raw, {
    count: cfg.hotspotCount,
    separation: cfg.hotspotSeparationTiles,
    radius: cfg.deadZoneRadiusTiles,
  }).map((h) => {
    const coverage = coverageAround(h, cfg.deadZoneRadiusTiles, tiles, covered);
    return { ...h, coverage, deadZone: isDeadZone(coverage, cfg.deadZoneMaxCoverage) };
  });
  return { grid: smooth, max: gridMax(smooth), total: points.length, hotspots, covered };
}

// Kolor i przezroczystość plamy dla wartości względnej t (0..1) wg rampy z config.js
// (stops: [{ at, color }] rosnąco po `at`). Poniżej minShare plama jest niewidoczna.
export function heatColor(t, { stops, minAlpha, maxAlpha, minShare }) {
  if (!(t > minShare)) return null;
  const clamped = Math.min(1, t);
  let i = 1;
  while (i < stops.length - 1 && clamped > stops[i].at) i++;
  const a = stops[i - 1];
  const b = stops[i];
  const f = Math.min(1, Math.max(0, (clamped - a.at) / (b.at - a.at)));
  const ch = (shift) => {
    const from = (a.color >> shift) & 255;
    const to = (b.color >> shift) & 255;
    return Math.round(from + (to - from) * f);
  };
  return {
    color: (ch(16) << 16) | (ch(8) << 8) | ch(0),
    alpha: minAlpha + (maxAlpha - minAlpha) * clamped,
  };
}

// Zapis w kampanii: zwarte krotki [x, y, typ]; limit na dyżur z balance.heatmap.maxStoredPerShift.
export const packPoints = (points, limit) =>
  points.slice(0, limit).map((p) => [p.x, p.y, String(p.type ?? '')]);

export const unpackPoints = (packed) => packed.map(([x, y, type]) => ({ x, y, type }));

// Punkty ze wszystkich zapisanych dyżurów (kampania) -> lista { x, y, type }.
export const campaignPoints = (heatmapState = {}) =>
  Object.values(heatmapState).flatMap((packed) => unpackPoints(packed));

// Kształt zapisu: { [shiftId]: [[x, y, typ], ...] } -> komunikat błędu albo null.
export function validateHeatmapState(h) {
  if (h === null || typeof h !== 'object' || Array.isArray(h)) return 'heatmap: oczekiwano obiektu';
  for (const [id, list] of Object.entries(h)) {
    const ok =
      Array.isArray(list) &&
      list.every(
        (p) =>
          Array.isArray(p) &&
          p.length === 3 &&
          Number.isInteger(p[0]) &&
          Number.isInteger(p[1]) &&
          typeof p[2] === 'string',
      );
    if (!ok) return `heatmap.${id}: oczekiwano listy [x, y, typ]`;
  }
  return null;
}
