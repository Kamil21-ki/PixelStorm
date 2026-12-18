import { CityGrid } from '../../src/world/CityGrid.js';

const ROAD_CHARS = {
  s: { roadType: 'street', speedFactor: 1 },
  a: { roadType: 'avenue', speedFactor: 1.3 },
  b: { roadType: 'bridge', speedFactor: 0.8 },
};

// Minimalna mapa do testów z rysunku ASCII: s/a/b = drogi, 'B' = budynek
// (flammability 1), cyfra 1-9 = budynek (flammability cyfra/10), 'w' = woda,
// '.' = trawa.
export function asciiMap(rows, { depots = [], intersections = [] } = {}) {
  const height = rows.length;
  const width = rows[0].length;
  const grid = new CityGrid(width, height);
  const roads = new Array(width * height).fill(null);
  const buildings = new Array(width * height).fill(null);
  const terrain = new Array(width * height).fill('grass');
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === 'w') terrain[y * width + x] = 'water';
      if (ch === 'B' || /[1-9]/.test(ch)) {
        buildings[y * width + x] = {
          kind: 'residential',
          flammability: ch === 'B' ? 1 : Number(ch) / 10,
        };
      }
      const road = ROAD_CHARS[ch];
      if (!road) return;
      roads[y * width + x] = road;
      grid.setRoad(x, y, road.speedFactor);
    }),
  );
  return {
    width,
    height,
    tileSize: 32,
    grid,
    depots,
    intersections,
    getTerrain: (x, y) => (grid.inBounds(x, y) ? terrain[y * width + x] : null),
    getBuilding: (x, y) => (grid.inBounds(x, y) ? buildings[y * width + x] : null),
    getRoad: (x, y) => (grid.inBounds(x, y) ? roads[y * width + x] : null),
  };
}
