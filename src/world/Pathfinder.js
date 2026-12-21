import EasyStar from 'easystarjs';

const NO_ROAD = 0;
const key = (x, y) => `${x},${y}`;

// Wyszukiwanie tras po drogach (EasyStar, tryb synchroniczny).
// map: { width, height, grid: CityGrid, getRoad(x, y), intersections }.
// Blokady emitują map:tile-blocked / map:tile-unblocked na szynie.
export class Pathfinder {
  constructor(map, bus = null) {
    this.map = map;
    this.grid = map.grid;
    this.bus = bus;
    this.blocked = new Set();
    this.penalties = new Map(); // klucz kafla -> mnożnik kosztu (np. ciemne skrzyżowanie)
    this.intersectionAt = new Map(
      (map.intersections ?? []).map((n) => [key(n.tile.x, n.tile.y), n.id]),
    );
    this.easystar = new EasyStar.js();
    this.easystar.enableSync();
    this.buildTileTypes();
  }

  // Typ kafla EasyStar = para (roadType, speedFactor). Koszty skalowane tak,
  // żeby najtańszy kafel kosztował 1 - heurystyka Manhattan zostaje dopuszczalna.
  buildTileTypes() {
    const { width, height } = this.map;
    const types = new Map(); // klucz -> { id, speedFactor }
    const matrix = [];
    for (let y = 0; y < height; y++) {
      const row = [];
      for (let x = 0; x < width; x++) {
        if (!this.grid.isPassable(x, y)) {
          row.push(NO_ROAD);
          continue;
        }
        const speedFactor = this.grid.getSpeedFactor(x, y);
        const typeKey = `${this.map.getRoad(x, y)?.roadType ?? 'road'}|${speedFactor}`;
        if (!types.has(typeKey)) types.set(typeKey, { id: types.size + 1, speedFactor });
        row.push(types.get(typeKey).id);
      }
      matrix.push(row);
    }
    const maxFactor = Math.max(1, ...[...types.values()].map((t) => t.speedFactor));
    this.maxFactor = maxFactor;
    this.easystar.setGrid(matrix);
    this.easystar.setAcceptableTiles([...types.values()].map((t) => t.id));
    for (const t of types.values()) this.easystar.setTileCost(t.id, maxFactor / t.speedFactor);
  }

  // Kara dla kafla: trasa omija go, jeśli objazd kosztuje mniej (mult >= 1; brak blokady).
  setTilePenalty(x, y, mult) {
    if (!this.isRoad(x, y) || !(mult >= 1)) return false;
    this.penalties.set(key(x, y), mult);
    this.easystar.setAdditionalPointCost(
      x,
      y,
      (this.maxFactor / this.grid.getSpeedFactor(x, y)) * mult,
    );
    return true;
  }

  clearTilePenalty(x, y) {
    if (!this.penalties.delete(key(x, y))) return false;
    this.easystar.removeAdditionalPointCost(x, y);
    return true;
  }

  isRoad(x, y) {
    return this.grid.isPassable(x, y);
  }

  isBlocked(x, y) {
    return this.blocked.has(key(x, y));
  }

  isDrivable(x, y) {
    return this.isRoad(x, y) && !this.isBlocked(x, y);
  }

  blockedTiles() {
    return [...this.blocked].map((k) => {
      const [x, y] = k.split(',').map(Number);
      return { x, y };
    });
  }

  blockTile(x, y) {
    if (!this.isRoad(x, y) || this.isBlocked(x, y)) return false;
    this.blocked.add(key(x, y));
    this.easystar.avoidAdditionalPoint(x, y);
    this.bus?.emit('map:tile-blocked', { x, y });
    return true;
  }

  unblockTile(x, y) {
    if (!this.blocked.delete(key(x, y))) return false;
    this.easystar.stopAvoidingAdditionalPoint(x, y);
    this.bus?.emit('map:tile-unblocked', { x, y });
    return true;
  }

  // -> Promise<{ path, intersections, cost } | null>; path zawiera start i cel.
  // cost = suma 1/speedFactor kafli, na które się wjeżdża (jak w map-format.md).
  findPath(from, to) {
    return new Promise((resolve) => {
      if (!this.isRoad(from.x, from.y) || !this.isDrivable(to.x, to.y)) {
        resolve(null);
        return;
      }
      if (from.x === to.x && from.y === to.y) {
        resolve(this.describe([{ x: from.x, y: from.y }]));
        return;
      }
      this.easystar.findPath(from.x, from.y, to.x, to.y, (path) =>
        resolve(path ? this.describe(path.map(({ x, y }) => ({ x, y }))) : null),
      );
      this.easystar.calculate();
    });
  }

  describe(path) {
    const intersections = [];
    let cost = 0;
    path.forEach((t, i) => {
      if (i > 0) cost += this.grid.getCost(t.x, t.y);
      const id = this.intersectionAt.get(key(t.x, t.y));
      if (id !== undefined && intersections.at(-1) !== id) intersections.push(id);
    });
    return { path, intersections, cost };
  }

  // Najbliższy przejezdny kafel drogi (BFS w 4 kierunkach) albo null.
  // Do `limit` przejezdnych kafli najbliżej (x, y), nie dalej niż `radius` kroków, w kolejności odległości.
  nearbyRoadTiles(x, y, limit, radius = Infinity) {
    const { width, height } = this.map;
    const found = [];
    if (x < 0 || y < 0 || x >= width || y >= height) return found;
    const seen = new Set([key(x, y)]);
    const queue = [{ x, y, d: 0 }];
    for (let i = 0; i < queue.length && found.length < limit; i++) {
      const t = queue[i];
      if (t.d > radius && found.length > 0) break; // dalej tylko, dopóki nic nie znaleziono
      if (this.isDrivable(t.x, t.y)) found.push({ x: t.x, y: t.y });
      for (const [nx, ny] of [
        [t.x, t.y - 1],
        [t.x + 1, t.y],
        [t.x, t.y + 1],
        [t.x - 1, t.y],
      ]) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen.has(key(nx, ny))) continue;
        seen.add(key(nx, ny));
        queue.push({ x: nx, y: ny, d: t.d + 1 });
      }
    }
    return found;
  }

  nearestRoadTile(x, y) {
    const { width, height } = this.map;
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    const seen = new Set([key(x, y)]);
    const queue = [{ x, y }];
    for (let i = 0; i < queue.length; i++) {
      const t = queue[i];
      if (this.isDrivable(t.x, t.y)) return t;
      for (const [nx, ny] of [
        [t.x, t.y - 1],
        [t.x + 1, t.y],
        [t.x, t.y + 1],
        [t.x - 1, t.y],
      ]) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen.has(key(nx, ny))) continue;
        seen.add(key(nx, ny));
        queue.push({ x: nx, y: ny });
      }
    }
    return null;
  }
}
