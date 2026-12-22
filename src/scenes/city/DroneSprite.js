import { CAMERA_RENDER, DRONE_RENDER, MAP_COLORS as C } from '../../core/config.js';
import { assets } from '../../core/Assets.js';
import { displayPrefs } from '../../core/palettes.js';

// Dron na mapie: sprite (unit.drone.a/b), stożek widzenia i linia do celu.
export class DroneSprite {
  constructor(scene, coneLayer, iconLayer, drone, tileSize) {
    this.scene = scene;
    this.drone = drone;
    this.ts = tileSize;
    this.boost = 1;
    this.frameKey = 'unit.drone.a';
    this.cone = scene.add.graphics();
    coneLayer.add(this.cone);
    this.body = assets.image(scene, this.frameKey, tileSize);
    iconLayer.add(this.body);
    this.size = { w: this.body.displayWidth, h: this.body.displayHeight };
  }

  setBoost(boost) {
    this.boost = boost;
  }

  toWorld(p) {
    return { x: (p.x + 0.5) * this.ts, y: (p.y + 0.5) * this.ts };
  }

  sync(timeMs) {
    const d = this.drone;
    this.cone.clear();
    this.body.setVisible(d.airborne);
    if (!d.airborne) return;
    const phase = displayPrefs.reduceFlicker
      ? 0
      : Math.floor(timeMs / DRONE_RENDER.rotorBlinkMs) % 2;
    const frameKey = `unit.drone.${phase ? 'b' : 'a'}`;
    if (frameKey !== this.frameKey) {
      this.frameKey = frameKey;
      assets.apply(this.scene, this.body, frameKey, this.ts);
    }
    const { x, y } = this.toWorld(d.position);
    this.body.setPosition(x, y).setDisplaySize(this.size.w * this.boost, this.size.h * this.boost);
    const points = d.eye.polygon(null, CAMERA_RENDER.coneRays).map((p) => this.toWorld(p));
    this.cone.fillStyle(C.camera, C.cameraConeAlpha);
    this.cone.fillPoints(points, true);
    this.cone.lineStyle(1, C.camera, C.cameraConeBorderAlpha);
    this.cone.strokePoints(points, true, true);
    if (d.etaSec === null) return;
    const to = this.toWorld(d.incidentId ? d.target : d.base);
    this.cone.lineStyle(1, C.camera, DRONE_RENDER.routeAlpha);
    this.cone.lineBetween(x, y, to.x, to.y);
  }

  destroy() {
    this.cone.destroy();
    this.body.destroy();
  }
}
