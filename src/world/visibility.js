// Widoczność kamer: czyste funkcje na siatce kafli (bez Phasera).
// Współrzędne w kaflach; (x, y) = środek kafla, kierunek w stopniach:
// 0 = wschód, 90 = południe (oś y rośnie w dół).
const DEG = Math.PI / 180;
const EPS = 1e-9;
const RAY_STEP_TILES = 0.1; // krok marszu promienia po siatce

// Różnica kątów w zakresie [-180, 180].
export function angleDiffDeg(a, b) {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

const tileOf = (v) => Math.round(v);

// Czy odcinek from -> to nie przecina budynku (kafel startu i celu nie przesłaniają).
// isBlocked(x, y): kafel przesłania widok (budynek).
export function hasLineOfSight(from, to, isBlocked) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const fx = tileOf(from.x);
  const fy = tileOf(from.y);
  const tx = tileOf(to.x);
  const ty = tileOf(to.y);
  const steps = Math.ceil(dist / RAY_STEP_TILES);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = tileOf(from.x + (to.x - from.x) * t);
    const y = tileOf(from.y + (to.y - from.y) * t);
    if (x === tx && y === ty) return true;
    if (x === fx && y === fy) continue;
    if (isBlocked(x, y)) return false;
  }
  return true;
}

// Czy punkt jest w stożku kamery: zasięg, kąt widzenia i (opcjonalnie)
// przesłanianie przez budynki. camera: { position, directionDeg, fov, range }.
export function isPointInCameraView(camera, point, isBlocked = null) {
  const dx = point.x - camera.position.x;
  const dy = point.y - camera.position.y;
  const dist = Math.hypot(dx, dy);
  if (dist > camera.range + EPS) return false;
  if (dist > EPS) {
    const angle = Math.atan2(dy, dx) / DEG;
    if (Math.abs(angleDiffDeg(angle, camera.directionDeg)) > camera.fov / 2 + EPS) return false;
  }
  return isBlocked ? hasLineOfSight(camera.position, point, isBlocked) : true;
}

// Zasięg promienia pod danym kątem: odległość do pierwszego budynku
// (krawędź kafla) albo pełny zasięg.
export function castRay(camera, angleDeg, isBlocked) {
  const dirX = Math.cos(angleDeg * DEG);
  const dirY = Math.sin(angleDeg * DEG);
  const { position, range } = camera;
  const startX = tileOf(position.x);
  const startY = tileOf(position.y);
  const steps = Math.ceil(range / RAY_STEP_TILES);
  let last = 0;
  for (let i = 1; i <= steps; i++) {
    const d = Math.min(range, i * RAY_STEP_TILES);
    const x = tileOf(position.x + dirX * d);
    const y = tileOf(position.y + dirY * d);
    if ((x !== startX || y !== startY) && isBlocked(x, y)) return last;
    last = d;
  }
  return range;
}

// Wielokąt widoczności (wachlarz): wierzchołek kamery + punkty na końcach promieni.
// rays: liczba promieni na całym kącie widzenia.
export function visibilityPolygon(camera, isBlocked, rays) {
  const points = [{ x: camera.position.x, y: camera.position.y }];
  const from = camera.directionDeg - camera.fov / 2;
  for (let i = 0; i <= rays; i++) {
    const angle = from + (camera.fov * i) / rays;
    const d = isBlocked ? castRay(camera, angle, isBlocked) : camera.range;
    points.push({
      x: camera.position.x + Math.cos(angle * DEG) * d,
      y: camera.position.y + Math.sin(angle * DEG) * d,
    });
  }
  return points;
}
