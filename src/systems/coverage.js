// Pokrycie mapy kamerami AI: które kafle budynków i dróg widzi zestaw kamer (czysta logika).
import { createCameraForSlot } from './CameraSystem.js';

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

// Kamery ze slotów mapy o podanych id (cameras.json + bonusy ulepszeń), do oceny pokrycia
// poza dyżurem (Debrief, mapa cieplna). bonus: { fovDeg, rangeTiles }.
export function camerasForSlots(map, cameraData, slotIds, bonus = null) {
  const ids = new Set(slotIds);
  return map.cameraSlots
    .map((slot, i) => ({ slot, number: i + 1 }))
    .filter(({ slot }) => ids.has(slot.id))
    .map(({ slot, number }) => createCameraForSlot(cameraData, slot, number, bonus));
}
