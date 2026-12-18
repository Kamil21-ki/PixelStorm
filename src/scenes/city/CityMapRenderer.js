import { MAP_COLORS as C } from '../../core/config.js';

// Rysuje mapę zastępczo (kształty Graphics) - do czasu tilesetu graficznego.
export class CityMapRenderer {
  constructor(scene, map) {
    this.scene = scene;
    this.map = map;
    this.ts = map.tileSize;
  }

  draw() {
    const { scene } = this;
    this.base = scene.add.graphics();
    this.drawGround(this.base);
    this.drawRoads(this.base);
    this.drawBuildings(this.base);
    this.drawDistrictBorders(this.base);
    this.markers = scene.add.graphics();
    this.drawMarkers(this.markers);
    this.hover = scene.add.graphics();
  }

  eachTile(fn) {
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) fn(x, y);
    }
  }

  drawGround(g) {
    this.eachTile((x, y) => {
      g.fillStyle(C.terrain[this.map.getTerrain(x, y)], 1);
      g.fillRect(x * this.ts, y * this.ts, this.ts, this.ts);
    });
  }

  drawRoads(g) {
    const ts = this.ts;
    const inset = ts / 8;
    this.eachTile((x, y) => {
      const road = this.map.getRoad(x, y);
      if (!road) return;
      const px = x * ts;
      const py = y * ts;
      g.fillStyle(C.roadEdge, 1);
      g.fillRect(px, py, ts, ts);
      // Jezdnia zwężona od strony, gdzie nie ma sąsiedniej drogi.
      const has = (dx, dy) => this.map.grid.isPassable(x + dx, y + dy);
      const left = has(-1, 0) ? 0 : inset;
      const right = has(1, 0) ? 0 : inset;
      const top = has(0, -1) ? 0 : inset;
      const bottom = has(0, 1) ? 0 : inset;
      g.fillStyle(C.road[road.roadType], 1);
      g.fillRect(px + left, py + top, ts - left - right, ts - top - bottom);
      if (road.roadType === 'bridge') {
        g.lineStyle(2, C.bridgeRail, 1);
        if (!has(0, -1)) g.lineBetween(px, py + top, px + ts, py + top);
        if (!has(0, 1)) g.lineBetween(px, py + ts - bottom, px + ts, py + ts - bottom);
        if (!has(-1, 0)) g.lineBetween(px + left, py, px + left, py + ts);
        if (!has(1, 0)) g.lineBetween(px + ts - right, py, px + ts - right, py + ts);
      }
    });
  }

  drawBuildings(g) {
    const ts = this.ts;
    const gap = ts / 16;
    this.eachTile((x, y) => {
      const b = this.map.getBuilding(x, y);
      if (!b) return;
      const same = (dx, dy) => this.map.getBuilding(x + dx, y + dy)?.kind === b.kind;
      // Sąsiednie kafle tego samego rodzaju tworzą jeden blok.
      const l = same(-1, 0) ? 0 : gap;
      const r = same(1, 0) ? 0 : gap;
      const t = same(0, -1) ? 0 : gap;
      const bt = same(0, 1) ? 0 : gap;
      const px = x * ts + l;
      const py = y * ts + t;
      const w = ts - l - r;
      const h = ts - t - bt;
      g.fillStyle(C.building[b.kind], 1);
      g.fillRect(px, py, w, h);
      g.lineStyle(1, C.buildingEdge, 1);
      if (l) g.lineBetween(px, py, px, py + h);
      if (r) g.lineBetween(px + w, py, px + w, py + h);
      if (t) g.lineBetween(px, py, px + w, py);
      if (bt) g.lineBetween(px, py + h, px + w, py + h);
    });
  }

  drawDistrictBorders(g) {
    g.lineStyle(2, C.districtBorder, C.districtBorderAlpha);
    for (const d of this.map.districts) g.strokePoints(d.polygon, true, true);
  }

  drawMarkers(g) {
    const ts = this.ts;
    const center = (t) => ({ x: (t.x + 0.5) * ts, y: (t.y + 0.5) * ts });
    for (const n of this.map.intersections) {
      const c = center(n.tile);
      g.fillStyle(C.intersection, 0.8);
      g.fillCircle(c.x, c.y, ts / 8);
    }
    for (const s of this.map.cameraSlots) {
      const c = center(s.tile);
      g.lineStyle(1, C.cameraSlot, 0.7);
      g.strokeCircle(c.x, c.y, ts / 5);
    }
    // Tymczasowe znaczniki baz; docelowe ikony w osobnym zadaniu.
    for (const d of this.map.depots) {
      const c = center(d.tile);
      g.fillStyle(C.depot[d.service], 1);
      g.fillRect(c.x - ts / 4, c.y - ts / 4, ts / 2, ts / 2);
      g.lineStyle(2, C.background, 1);
      g.strokeRect(c.x - ts / 4, c.y - ts / 4, ts / 2, ts / 2);
    }
  }

  setHoverDistrict(district) {
    this.hover.clear();
    if (!district) return;
    this.hover.fillStyle(C.districtHoverFill, C.districtHoverAlpha);
    this.hover.fillPoints(district.polygon, true);
    this.hover.lineStyle(2, C.districtBorder, C.districtHoverBorderAlpha);
    this.hover.strokePoints(district.polygon, true, true);
  }
}
