// Kamera AI: pozycja (kafel), kierunek, kąt widzenia i zasięg - czysta logika.
// fov i range = wartość bazowa z data/cameras.json + modyfikatory ulepszeń.
import { isPointInCameraView, visibilityPolygon } from '../world/visibility.js';

export class Camera {
  // slot: { id, tile }; config: wpis z cameras.json (po scaleniu z defaults).
  constructor({ id, label, slot, directionDeg, fovDeg, rangeTiles }) {
    this.id = id;
    this.label = label;
    this.slotId = slot.id;
    this.tile = { ...slot.tile };
    this.position = { x: slot.tile.x, y: slot.tile.y };
    this.directionDeg = directionDeg;
    this.baseFov = fovDeg;
    this.baseRange = rangeTiles;
    this.fovBonus = 0;
    this.rangeBonus = 0;
    this.rangeMultiplier = 1; // pogoda (mgła, deszcz) skraca zasięg
    this.powered = true; // awaria zasilania wyłącza kamerę
    this.version = 0; // rośnie przy zmianie fov / range (odświeżanie rysunku)
    this.polygonCache = null;
  }

  get fov() {
    return Math.min(360, this.baseFov + this.fovBonus);
  }

  get range() {
    return (this.baseRange + this.rangeBonus) * this.rangeMultiplier;
  }

  setRangeMultiplier(multiplier) {
    if (multiplier === this.rangeMultiplier) return false;
    this.rangeMultiplier = multiplier;
    this.touch();
    return true;
  }

  setPowered(powered) {
    if (powered === this.powered) return false;
    this.powered = powered;
    this.touch();
    return true;
  }

  touch() {
    this.version++;
    this.polygonCache = null;
  }

  // API pod ulepszenia: dodaje stopnie / kafle do wartości bazowych.
  upgrade({ fovDeg = 0, rangeTiles = 0 } = {}) {
    this.fovBonus += fovDeg;
    this.rangeBonus += rangeTiles;
    this.touch();
  }

  sees(point, isBlocked = null) {
    return this.powered && isPointInCameraView(this, point, isBlocked);
  }

  // Wielokąt widoczności (cache do zmiany parametrów); rays: promienie na fov.
  polygon(isBlocked, rays) {
    this.polygonCache ??= visibilityPolygon(this, isBlocked, rays);
    return this.polygonCache;
  }
}
