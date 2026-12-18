import { MapError } from './MapError.js';

const key = (x, y) => `${x},${y}`;

// Buduje odcinki dróg między skrzyżowaniami. Drogi mają szerokość 1 kafla;
// każde rozwidlenie musi być oznaczone jako skrzyżowanie.
// intersections: [{ id, tile: { x, y } }] -> { intersections, segments }
export function buildRoadNetwork(grid, intersectionPoints, file) {
  const byTile = new Map(intersectionPoints.map((p) => [key(p.tile.x, p.tile.y), p.id]));
  const segments = [];
  const seen = new Map(); // klucz odcinka -> segment
  const intersections = intersectionPoints.map((p) => ({
    id: p.id,
    tile: p.tile,
    segments: [],
    neighbors: [],
  }));
  const byId = new Map(intersections.map((n) => [n.id, n]));

  for (const node of intersections) {
    for (const [sx, sy] of grid.neighbors(node.tile.x, node.tile.y)) {
      const walk = walkSegment(grid, byTile, node.tile, sx, sy, file);
      const first = key(node.tile.x, node.tile.y);
      const last = walk.endTile ? key(walk.endTile.x, walk.endTile.y) : `end:${walk.lastKey}`;
      const segKey = [first, last].sort().join('|') + '|' + walk.middleKey;
      let segment = seen.get(segKey);
      if (!segment) {
        segment = {
          id: segments.length + 1,
          from: node.id,
          to: walk.to,
          tiles: walk.tiles,
          length: walk.tiles.length + 1,
        };
        segments.push(segment);
        seen.set(segKey, segment);
      }
      node.segments.push(segment.id);
      const other = segment.from === node.id ? segment.to : segment.from;
      if (other !== null && other !== node.id && !node.neighbors.includes(other)) {
        node.neighbors.push(other);
      }
    }
  }
  for (const node of intersections) node.neighbors.sort((a, b) => a - b);
  return { intersections, segments, intersectionById: byId };
}

// Idzie po drodze od kafla startowego do skrzyżowania albo ślepego końca.
function walkSegment(grid, byTile, start, sx, sy, file) {
  const tiles = [];
  let prev = start;
  let cur = { x: sx, y: sy };
  for (;;) {
    const curKey = key(cur.x, cur.y);
    if (byTile.has(curKey)) {
      return {
        tiles,
        to: byTile.get(curKey),
        endTile: cur,
        lastKey: curKey,
        middleKey: middleKey(tiles),
      };
    }
    tiles.push({ x: cur.x, y: cur.y });
    const next = grid
      .neighbors(cur.x, cur.y)
      .filter(([nx, ny]) => !(nx === prev.x && ny === prev.y));
    if (next.length === 0) {
      return { tiles, to: null, endTile: null, lastKey: curKey, middleKey: middleKey(tiles) };
    }
    if (next.length > 1) {
      throw new MapError(
        file,
        { layer: 'intersections', where: `kafel (${cur.x}, ${cur.y})` },
        'rozwidlenie drogi bez skrzyżowania - dodaj punkt w warstwie "intersections" albo zwęź drogę do 1 kafla',
      );
    }
    if (tiles.length > grid.width * grid.height) {
      throw new MapError(file, { layer: 'roads' }, 'pętla drogi bez skrzyżowania');
    }
    prev = cur;
    cur = { x: next[0][0], y: next[0][1] };
  }
}

// Odróżnia dwa różne odcinki między tymi samymi skrzyżowaniami.
function middleKey(tiles) {
  if (tiles.length === 0) return '-';
  const keys = tiles.map((t) => key(t.x, t.y)).sort();
  return keys[0];
}
