import Phaser from 'phaser';
import { MAP_COLORS as C } from '../../core/config.js';
import { assets } from '../../core/Assets.js';
import { ATLAS_KEY, NEIGHBORS, hasAtlas, hasFrame, tileHash } from './atlas.js';

const MAP_BAKE_MAX_TEXTURE_PX = 4096;
const WATER_FRAMES = 4;
const WATER_FRAME_MS = 450;
const TREE_CHANCE_PERCENT = 24;
const GLOW_COLOR = 0xffc878;
// Portal tunelu: [dx, dy, klatka]. (dx, dy) = kierunek od portalu do pierwszego kafla tunelu.
const PORTAL_FRAMES = [
  [0, 1, 'n'],
  [0, -1, 's'],
  [1, 0, 'w'],
  [-1, 0, 'e'],
];

// Rysuje mapę z atlasu grafik (pixel art); bez atlasu - zastępczo kształtami Graphics.
export class CityMapRenderer {
  // zones (ZoneMap, opcjonalnie): strefy z data/zones.json nadają wygląd kaflom mapy
  // (hale przemysłowe, tunel z portalami) bez zmiany formatu mapy.
  constructor(scene, map, { zones = null } = {}) {
    this.scene = scene;
    this.map = map;
    this.ts = map.tileSize;
    this.zones = zones;
  }

  zoneKindAt(x, y) {
    return this.zones?.zoneAt(x, y)?.kind ?? null;
  }

  // Pierwsza klatka, która istnieje w atlasie (brak grafiki strefy -> zwykły kafel).
  firstFrame(...frames) {
    return frames.find((f) => f && hasFrame(this.scene, f)) ?? frames.at(-1);
  }

  draw() {
    const { scene } = this;
    this.textured = hasAtlas(scene);
    if (this.textured) {
      this.drawTextured();
      this.base = scene.add.graphics();
    } else {
      this.base = scene.add.graphics();
      this.drawGround(this.base);
      this.drawRoads(this.base);
      this.drawBuildings(this.base);
    }
    this.drawDistrictBorders(this.base);
    // Teren gotowy: scena wstawia tu nakładkę trybu dyspozytorskiego (ikony będą ponad nią).
    this.onBaseDrawn?.();
    this.markers = scene.add.graphics();
    this.drawMarkers(this.markers);
    this.hover = scene.add.graphics();
  }

  tileImage(x, y, frame, { animated = false } = {}) {
    const ts = this.ts;
    const image = this.scene.add
      .image(x * ts, y * ts, ATLAS_KEY, frame)
      .setOrigin(0)
      .setDisplaySize(ts, ts);
    if (!animated) this.staticImages.push(image);
    return image;
  }

  // Statyczny teren (tysiąc kilkaset obrazów) trafia do jednej tekstury: każda dodatkowa
  // kamera (podglądy kamer AI) przetwarza wtedy kilka obiektów zamiast całej mapy.
  // Zmierzone: 4 kamery x 1636 obrazów = ok. 20 ms/klatkę na laptopie (docs/performance.md).
  bakeStaticTiles() {
    const w = this.map.width * this.ts;
    const h = this.map.height * this.ts;
    const images = this.staticImages;
    this.staticImages = [];
    if (w > MAP_BAKE_MAX_TEXTURE_PX || h > MAP_BAKE_MAX_TEXTURE_PX) return; // za duża: zostają obrazy
    const rt = this.scene.add.renderTexture(0, 0, w, h).setOrigin(0);
    rt.draw(images);
    rt.render();
    for (const img of images) img.destroy();
    // Warstwa wody (animowana) jest pod spodem, więc RT musi leżeć nad nią.
    this.baked = rt;
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.map.width && y < this.map.height;
  }

  // Maska sąsiadów (N=1, E=2, S=4, W=8), dla których test(nx, ny) jest prawdą.
  neighborMask(x, y, test) {
    let mask = 0;
    for (const [dx, dy, bit] of NEIGHBORS) {
      if (this.inBounds(x + dx, y + dy) && test(x + dx, y + dy)) mask |= bit;
    }
    return mask;
  }

  drawTextured() {
    const { map } = this;
    const terrainAt = (x, y) => map.getTerrain(x, y);
    this.waterTiles = [];
    this.staticImages = [];
    this.eachTile((x, y) => {
      const t = terrainAt(x, y);
      if (t === 'water') {
        this.waterTiles.push(this.tileImage(x, y, 'ground.water.f0', { animated: true }));
      } else if (t === 'plaza') {
        this.tileImage(x, y, `ground.plaza.v${tileHash(x, y) % 2}`);
      } else {
        const shore = this.neighborMask(x, y, (nx, ny) => terrainAt(nx, ny) === 'water');
        this.tileImage(
          x,
          y,
          shore ? `ground.grass.s${shore}` : `ground.grass.v${tileHash(x, y) % 4}`,
        );
      }
    });
    this.eachTile((x, y) => {
      const road = map.getRoad(x, y);
      if (!road) return;
      const mask = this.neighborMask(x, y, (nx, ny) => Boolean(map.getRoad(nx, ny)));
      const tunnel = this.zoneKindAt(x, y) === 'tunnel' ? `road.tunnel.m${mask}` : null;
      this.tileImage(x, y, this.firstFrame(tunnel, `road.${road.roadType}.m${mask}`));
    });
    this.drawTunnelPortals();
    this.eachTile((x, y) => {
      const b = map.getBuilding(x, y);
      if (!b) return;
      const industrial = this.zoneKindAt(x, y) === 'industrial';
      const mask = this.neighborMask(x, y, (nx, ny) => {
        const nb = map.getBuilding(nx, ny);
        if (!nb) return false;
        return industrial
          ? this.zoneKindAt(nx, ny) === 'industrial'
          : nb.kind === b.kind && this.zoneKindAt(nx, ny) !== 'industrial';
      });
      const variant = tileHash(x, y) % 2;
      this.tileImage(
        x,
        y,
        this.firstFrame(
          industrial && `bld.industrial.m${mask}.v${variant}`,
          `bld.${b.kind}.m${mask}.v${variant}`,
        ),
      );
    });
    this.drawTrees();
    this.bakeStaticTiles();
    this.startWaterAnimation();
  }

  // Portale tunelu: nadproże na pierwszym kaflu tunelu od strony wjazdu.
  drawTunnelPortals() {
    for (const zone of this.zones?.zones ?? []) {
      if (zone.kind !== 'tunnel') continue;
      for (const portal of zone.portals ?? []) {
        for (const [dx, dy, dir] of PORTAL_FRAMES) {
          const x = portal.x + dx;
          const y = portal.y + dy;
          const frame = this.firstFrame(`deco.portal.${dir}`);
          if (frame && this.zones.zoneAt(x, y) === zone) this.tileImage(x, y, frame);
        }
      }
    }
  }

  drawTrees() {
    const { map, ts } = this;
    const reserved = new Set(
      [...map.depots, ...(map.hospitals ?? []), ...map.cameraSlots, ...map.intersections].map(
        (o) => `${o.tile.x},${o.tile.y}`,
      ),
    );
    this.eachTile((x, y) => {
      if (map.getTerrain(x, y) !== 'grass' || map.getRoad(x, y) || map.getBuilding(x, y)) return;
      if (reserved.has(`${x},${y}`) || tileHash(x, y) % 100 >= TREE_CHANCE_PERCENT) return;
      const jitter = (seed) => (tileHash(x + seed, y) % 9) - 4;
      const tree = this.scene.add
        .image(
          x * ts + jitter(5),
          y * ts + jitter(9),
          ATLAS_KEY,
          `deco.tree.v${tileHash(x + 7, y + 3) % 3}`,
        )
        .setOrigin(0)
        .setScale(ts / 32);
      this.staticImages.push(tree);
    });
  }

  // Woda faluje: wszystkie kafle wody zmieniają klatkę razem, co kilkaset ms.
  startWaterAnimation() {
    if (!this.waterTiles.length) return;
    let frame = 0;
    this.scene.time.addEvent({
      delay: WATER_FRAME_MS,
      loop: true,
      callback: () => {
        frame = (frame + 1) % WATER_FRAMES;
        for (const img of this.waterTiles) img.setFrame(`ground.water.f${frame}`);
      },
    });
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
      if (this.textured) {
        // Ciepła poświata latarni nad skrzyżowaniem (nocny klimat).
        assets
          .image(this.scene, 'fx.glow', ts, c.x, c.y)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(GLOW_COLOR)
          .setAlpha(0.35);
      }
      g.fillStyle(C.intersection, this.textured ? 0.25 : 0.8);
      g.fillCircle(c.x, c.y, ts / 8);
    }
    for (const s of this.map.cameraSlots) {
      const c = center(s.tile);
      g.lineStyle(1, C.cameraSlot, 0.7);
      g.strokeCircle(c.x, c.y, ts / 5);
    }
    // Ikony baz z manifestu (plik, atlas albo placeholder), ponad nakładką trybu dyspozytorskiego.
    this.depotIcons = [];
    for (const d of this.map.depots) {
      const c = center(d.tile);
      this.depotIcons.push(assets.image(this.scene, `icon.depot.${d.service}`, ts, c.x, c.y));
    }
    for (const h of this.map.hospitals ?? []) {
      const c = center(h.tile);
      this.depotIcons.push(assets.image(this.scene, 'icon.hospital', ts, c.x, c.y));
    }
  }

  // Powiększenie ikon baz przy oddalonej mapie.
  setIconBoost(boost) {
    for (const icon of this.depotIcons ?? []) {
      icon.baseSize ??= { w: icon.displayWidth, h: icon.displayHeight };
      icon.setDisplaySize(icon.baseSize.w * boost, icon.baseSize.h * boost);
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
