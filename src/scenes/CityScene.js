import Phaser from 'phaser';
import { DEBUG_KEY, FONT_FAMILY, MAP_COLORS, SCENE_KEYS } from '../core/config.js';
import { eventBus } from '../core/index.js';
import { MapHud } from '../ui/MapHud.js';
import { CityMapRenderer } from './city/CityMapRenderer.js';
import { MapCameraController } from './city/MapCameraController.js';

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

    this.hoverDistrictId = undefined;
    this.hoverTile = null;
    this.input.on('pointermove', (p) => this.updateHover(p));
    this.input.on('gameout', () => this.setHover(null, null));

    this.input.keyboard.addKey(DEBUG_KEY, true).on('down', () => this.toggleDebug());
    this.input.keyboard.once('keydown-ESC', () => this.scene.start(SCENE_KEYS.MENU));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.hud.destroy());

    eventBus.emit('map:loaded', {
      width: this.map.width,
      height: this.map.height,
      districts: this.map.districts.map(({ id, name }) => ({ id, name })),
    });
  }

  update(_time, delta) {
    this.cameraCtl.update(delta);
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

    this.debugCursor = this.add.graphics();
    this.debugLayer.add(this.debugCursor);
  }

  toggleDebug() {
    this.debugOn = !this.debugOn;
    this.debugLayer.setVisible(this.debugOn);
    this.hud.setDebugVisible(this.debugOn);
    if (this.debugOn) this.refreshDebug();
  }

  refreshDebug() {
    const ts = this.map.tileSize;
    const t = this.hoverTile;
    this.debugCursor.clear();
    if (!t) {
      this.hud.setDebugText('DEBUG (F3)\nkafel: -');
      return;
    }
    this.debugCursor.lineStyle(2, MAP_COLORS.debugCursor, 1);
    this.debugCursor.strokeRect(t.x * ts, t.y * ts, ts, ts);

    const road = this.map.getRoad(t.x, t.y);
    const building = this.map.getBuilding(t.x, t.y);
    const lines = [
      'DEBUG (F3)',
      `kafel: ${t.x}, ${t.y}`,
      `teren: ${this.map.getTerrain(t.x, t.y)}`,
      `droga: ${road ? `${road.roadType} x${road.speedFactor}` : '-'}`,
      `budynek: ${building ? `${building.kind} (${building.flammability})` : '-'}`,
      `zoom: ${this.cameras.main.zoom.toFixed(2)}`,
    ];
    this.hud.setDebugText(lines.join('\n'));
  }
}
