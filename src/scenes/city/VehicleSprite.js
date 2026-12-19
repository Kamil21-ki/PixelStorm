import Phaser from 'phaser';
import { MAP_COLORS, VEHICLE_RENDER } from '../../core/config.js';
import { VEHICLE_STATES } from '../../entities/Vehicle.js';
import { ATLAS_KEY, hasFrame } from './atlas.js';

const BEACON_STATES = new Set([
  VEHICLE_STATES.DISPATCHED,
  VEHICLE_STATES.EN_ROUTE,
  VEHICLE_STATES.ON_SCENE,
]);

// Placeholder pojazdu: prostokąt w kolorze służby, nos w kierunku jazdy,
// migający "kogut" na dachu. Rysowany przodem na wschód (rotation 0).
export class VehicleSprite {
  constructor(scene, vehicle, tileSize) {
    this.scene = scene;
    this.vehicle = vehicle;
    this.tileSize = tileSize;
    this.rotation = vehicle.heading;
    this.selected = false;

    const len = VEHICLE_RENDER.lengthTiles * tileSize;
    const wid = VEHICLE_RENDER.widthTiles * tileSize;
    this.spriteFrame = `unit.${vehicle.service}`;
    this.textured = hasFrame(scene, `${this.spriteFrame}.off`);
    let body;
    if (this.textured) {
      // Sprite narysowany przodem na wschód, obracany razem z kontenerem.
      body = scene.add.image(0, 0, ATLAS_KEY, `${this.spriteFrame}.off`);
      body.setScale((len * 1.15) / body.width);
    } else {
      body = scene.add.graphics();
      body.fillStyle(MAP_COLORS.vehicle[vehicle.service] ?? MAP_COLORS.vehicleSelected, 1);
      body.lineStyle(1, MAP_COLORS.vehicleEdge, 1);
      body.fillRect(-len / 2, -wid / 2, len, wid);
      body.strokeRect(-len / 2, -wid / 2, len, wid);
      body.fillStyle(MAP_COLORS.vehicleNose, 1);
      body.fillTriangle(len / 2, 0, len / 4, -wid / 3, len / 4, wid / 3);
    }
    this.body = body;

    this.beacon = scene.add.graphics();
    this.outline = scene.add.graphics();
    this.outline.lineStyle(2, MAP_COLORS.vehicleSelected, 1);
    this.outline.strokeRect(-len / 2 - 2, -wid / 2 - 2, len + 4, wid + 4);
    this.outline.setVisible(false);

    this.container = scene.add.container(0, 0, [this.outline, body, this.beacon]);
    this.sync(0, 0);
  }

  setSelected(selected) {
    this.selected = selected;
    this.outline.setVisible(selected);
  }

  // Najkrótszy obrót do kierunku pojazdu, wygładzony w czasie rzeczywistym.
  sync(timeMs, deltaMs) {
    const v = this.vehicle;
    const ts = this.tileSize;
    this.container.setPosition((v.position.x + 0.5) * ts, (v.position.y + 0.5) * ts);
    const diff = Phaser.Math.Angle.Wrap(v.heading - this.rotation);
    const t = Math.min(1, (VEHICLE_RENDER.turnRate * deltaMs) / 1000);
    this.rotation = deltaMs > 0 ? this.rotation + diff * t : v.heading;
    this.container.setRotation(this.rotation);
    this.drawBeacon(timeMs);
  }

  drawBeacon(timeMs) {
    if (this.textured) {
      // Migające światła są częścią sprite'a: klatki off / a / b.
      let suffix = 'off';
      if (BEACON_STATES.has(this.vehicle.state)) {
        suffix = Math.floor(timeMs / VEHICLE_RENDER.beaconBlinkMs) % 2 ? 'a' : 'b';
      }
      const frame = `${this.spriteFrame}.${suffix}`;
      if (this.frameName !== frame) {
        this.frameName = frame;
        this.body.setFrame(frame);
      }
      return;
    }
    const g = this.beacon;
    g.clear();
    if (!BEACON_STATES.has(this.vehicle.state)) return;
    const s = VEHICLE_RENDER.beaconTiles * this.tileSize;
    const phase = Math.floor(timeMs / VEHICLE_RENDER.beaconBlinkMs) % 2;
    const [a, b] = MAP_COLORS.beacon;
    g.fillStyle(phase ? a : b, 1);
    g.fillRect(-s / 2, -s, s, s);
    g.fillStyle(phase ? b : a, 1);
    g.fillRect(-s / 2, 0, s, s);
  }

  destroy() {
    this.container.destroy();
  }
}
