import Phaser from 'phaser';
import {
  DEBUG_BLOCK_KEY,
  DEBUG_KEY,
  FONT_FAMILY,
  MAP_COLORS,
  SCENE_KEYS,
  VEHICLE_RENDER,
} from '../core/config.js';
import { eventBus, gameClock } from '../core/index.js';
import { FleetSystem } from '../systems/FleetSystem.js';
import { MapHud } from '../ui/MapHud.js';
import { Pathfinder } from '../world/Pathfinder.js';
import { CityMapRenderer } from './city/CityMapRenderer.js';
import { MapCameraController } from './city/MapCameraController.js';
import { VehicleSprite } from './city/VehicleSprite.js';

export class CityScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.CITY);
  }

  create() {
    this.map = this.registry.get('cityMap');
    const ts = this.map.tileSize;
    this.cameras.main.setBackgroundColor(MAP_COLORS.background);

    this.mapRenderer = new CityMapRenderer(this, this.map);
    this.mapRenderer.draw();
    this.cameraCtl = new MapCameraController(this, this.map.width * ts, this.map.height * ts, ts);
    this.hud = new MapHud();
    this.createDebugLayer();
    this.createFleet();

    this.hoverDistrictId = undefined;
    this.hoverTile = null;
    this.input.on('pointermove', (p) => this.updateHover(p));
    this.input.on('gameout', () => this.setHover(null, null));
    this.input.on('pointerup', (p) => this.onPointerUp(p));

    this.input.keyboard.addKey(DEBUG_KEY, true).on('down', () => this.toggleDebug());
    this.input.keyboard.addKey(DEBUG_BLOCK_KEY).on('down', () => this.toggleBlockAtCursor());
    this.input.keyboard.once('keydown-ESC', () => this.scene.start(SCENE_KEYS.MENU));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.hud.destroy();
      this.fleet.destroy();
    });

    eventBus.emit('map:loaded', {
      width: this.map.width,
      height: this.map.height,
      districts: this.map.districts.map(({ id, name }) => ({ id, name })),
    });
  }

  createFleet() {
    const data = this.registry.get('data');
    this.pathfinder = new Pathfinder(this.map, eventBus);
    this.fleet = new FleetSystem({
      map: this.map,
      pathfinder: this.pathfinder,
      vehicleSpecs: data.vehicles,
      dispatchBalance: data.balance.dispatch,
      bus: eventBus,
      clock: gameClock,
    });
    this.vehicleSprites = this.fleet
      .spawnFromDepots()
      .map((v) => new VehicleSprite(this, v, this.map.tileSize));
    this.selectedUnitId = null;
  }

  update(time, delta) {
    this.cameraCtl.update(delta);
    this.fleet.update(delta);
    for (const s of this.vehicleSprites) s.sync(time, delta);
    if (this.debugOn) {
      this.drawDebugRoutes();
      this.refreshDebug();
    }
  }

  // Debug (F3): klik w pojazd zaznacza, klik w mapę wysyła zaznaczony pojazd.
  onPointerUp(pointer) {
    if (!this.debugOn || this.cameraCtl.isDragging) return;
    const world = this.cameraCtl.screenToWorld(pointer.x, pointer.y);
    const ts = this.map.tileSize;
    const hit = this.fleet.vehicleAt(
      world.x / ts - 0.5,
      world.y / ts - 0.5,
      VEHICLE_RENDER.selectRadiusTiles,
    );
    if (hit) {
      this.selectUnit(hit.id === this.selectedUnitId ? null : hit.id);
      return;
    }
    if (!this.selectedUnitId) return;
    const tile = this.map.worldToTile(world.x, world.y);
    const target = this.pathfinder.nearestRoadTile(tile.x, tile.y);
    if (target) this.fleet.dispatch(this.selectedUnitId, target);
  }

  selectUnit(unitId) {
    this.selectedUnitId = unitId;
    for (const s of this.vehicleSprites) s.setSelected(s.vehicle.id === unitId);
  }

  toggleBlockAtCursor() {
    const t = this.hoverTile;
    if (!this.debugOn || !t) return;
    if (!this.pathfinder.unblockTile(t.x, t.y)) this.pathfinder.blockTile(t.x, t.y);
  }

  drawDebugRoutes() {
    const g = this.debugRoutes;
    const ts = this.map.tileSize;
    const c = (v) => (v + 0.5) * ts;
    g.clear();
    g.fillStyle(MAP_COLORS.blockedTile, MAP_COLORS.blockedTileAlpha);
    for (const t of this.pathfinder.blockedTiles()) g.fillRect(t.x * ts, t.y * ts, ts, ts);
    for (const v of this.fleet.vehicles) {
      const rest = v.remainingPath();
      if (rest.length === 0) continue;
      g.lineStyle(
        VEHICLE_RENDER.pathLineWidth,
        MAP_COLORS.vehicle[v.service],
        MAP_COLORS.debugPathAlpha,
      );
      g.beginPath();
      g.moveTo(c(v.position.x), c(v.position.y));
      for (const t of rest) g.lineTo(c(t.x), c(t.y));
      g.strokePath();
    }
  }

  updateHover(pointer) {
    const world = this.cameraCtl.screenToWorld(pointer.x, pointer.y);
    const tile = this.map.worldToTile(world.x, world.y);
    this.setHover(tile, this.map.districtAt(tile.x, tile.y));
  }

  setHover(tile, district) {
    this.hoverTile = tile && this.map.inBounds(tile.x, tile.y) ? tile : null;
    const id = district?.id ?? null;
    if (id !== this.hoverDistrictId) {
      this.hoverDistrictId = id;
      this.mapRenderer.setHoverDistrict(district);
      this.hud.setDistrict(district);
      eventBus.emit('map:district-hover', { districtId: id });
    }
    if (this.debugOn) this.refreshDebug();
  }

  createDebugLayer() {
    const ts = this.map.tileSize;
    this.debugOn = false;
    this.debugLayer = this.add.container(0, 0).setVisible(false);

    const grid = this.add.graphics();
    grid.lineStyle(1, MAP_COLORS.debugGrid, MAP_COLORS.debugGridAlpha);
    for (let x = 0; x <= this.map.width; x++)
      grid.lineBetween(x * ts, 0, x * ts, this.map.height * ts);
    for (let y = 0; y <= this.map.height; y++)
      grid.lineBetween(0, y * ts, this.map.width * ts, y * ts);
    this.debugLayer.add(grid);

    for (const n of this.map.intersections) {
      const label = this.add
        .text((n.tile.x + 0.5) * ts, (n.tile.y + 0.5) * ts, `#${n.id}`, {
          fontFamily: FONT_FAMILY,
          fontSize: `${ts / 2}px`,
          color: MAP_COLORS.debugLabelText,
          backgroundColor: MAP_COLORS.debugLabelBg,
          padding: { x: 3, y: 1 },
        })
        .setOrigin(0.5);
      this.debugLayer.add(label);
    }

    this.debugRoutes = this.add.graphics();
    this.debugCursor = this.add.graphics();
    this.debugLayer.add([this.debugRoutes, this.debugCursor]);
  }

  toggleDebug() {
    this.debugOn = !this.debugOn;
    if (!this.debugOn) this.selectUnit(null);
    this.debugLayer.setVisible(this.debugOn);
    this.hud.setDebugVisible(this.debugOn);
    if (this.debugOn) this.refreshDebug();
  }

  refreshDebug() {
    const ts = this.map.tileSize;
    const t = this.hoverTile;
    this.debugCursor.clear();
    const lines = ['DEBUG (F3)'];
    if (t) {
      this.debugCursor.lineStyle(2, MAP_COLORS.debugCursor, 1);
      this.debugCursor.strokeRect(t.x * ts, t.y * ts, ts, ts);
      const road = this.map.getRoad(t.x, t.y);
      const building = this.map.getBuilding(t.x, t.y);
      const blocked = this.pathfinder.isBlocked(t.x, t.y) ? ' [BLOKADA]' : '';
      lines.push(
        `kafel: ${t.x}, ${t.y}`,
        `teren: ${this.map.getTerrain(t.x, t.y)}`,
        `droga: ${road ? `${road.roadType} x${road.speedFactor}${blocked}` : '-'}`,
        `budynek: ${building ? `${building.kind} (${building.flammability})` : '-'}`,
      );
    } else {
      lines.push('kafel: -');
    }
    lines.push(`zoom: ${this.cameras.main.zoom.toFixed(2)}`, '', 'Pojazdy:');
    for (const v of this.fleet.vehicles) {
      const mark = v.id === this.selectedUnitId ? '>' : ' ';
      const eta = v.isMoving ? ` ETA ${v.etaSec.toFixed(1)} s` : '';
      const wait = v.waitingForRoute ? ' (brak trasy)' : '';
      lines.push(`${mark} ${v.spec.name}: ${v.state}${eta}${wait}`);
    }
    lines.push('', 'klik pojazd -> klik cel: wyślij', `${DEBUG_BLOCK_KEY}: blokada kafla`);
    this.hud.setDebugText(lines.join('\n'));
  }
}
