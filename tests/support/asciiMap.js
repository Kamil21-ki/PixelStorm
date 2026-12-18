import { CityGrid } from '../../src/world/CityGrid.js';

const ROAD_CHARS = {
  s: { roadType: 'street', speedFactor: 1 },
  a: { roadType: 'avenue', speedFactor: 1.3 },
  b: { roadType: 'bridge', speedFactor: 0.8 },
};

// Minimalna mapa do testów z rysunku ASCII ('.' = brak drogi).
export function asciiMap(rows, { depots = [], intersections = [] } = {}) {
  const height = rows.length;
  const width = rows[0].length;
  const grid = new CityGrid(width, height);
  const roads = new Array(width * height).fill(null);
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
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
    getRoad: (x, y) => (grid.inBounds(x, y) ? roads[y * width + x] : null),
  };
}
