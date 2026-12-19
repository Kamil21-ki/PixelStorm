// Pokrycie mapy kamerami AI: które kafle budynków i dróg widzi zestaw kamer (czysta logika).

// Kafle, na których mogą powstać zgłoszenia: budynki i drogi.
export function monitoredTiles(map) {
  const tiles = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const building = Boolean(map.getBuilding(x, y));
      if (building || map.getRoad(x, y)) tiles.push({ x, y, building });
    }
  }
  return tiles;
}

// Zbiór kluczy "x,y" kafli widzianych przez co najmniej jedną kamerę.
export function coveredTiles(map, cameras, tiles = monitoredTiles(map)) {
  const isBlocked = (x, y) => Boolean(map.getBuilding(x, y));
  const seen = new Set();
  for (const t of tiles) {
    if (cameras.some((c) => c.sees(t, isBlocked))) seen.add(`${t.x},${t.y}`);
  }
  return seen;
}

// Ile nowych budynków (martwa strefa) widzi kamera ponad już pokryte kafle.
export function newBuildingsSeen(map, camera, covered, tiles = monitoredTiles(map)) {
  const isBlocked = (x, y) => Boolean(map.getBuilding(x, y));
  return tiles.filter(
    (t) => t.building && !covered.has(`${t.x},${t.y}`) && camera.sees(t, isBlocked),
  ).length;
}
