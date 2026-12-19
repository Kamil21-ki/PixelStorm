import { CAMERA_RENDER, MAP_COLORS as C } from '../../core/config.js';
import { ATLAS_KEY, hasFrame } from './atlas.js';

// Ikona kamery AI i podświetlony stożek widoczności (z przesłanianiem przez budynki).
export class CameraMarker {
  constructor(scene, coneLayer, iconLayer, camera, map) {
    this.camera = camera;
    this.map = map;
    this.ts = map.tileSize;
    this.drawnVersion = -1;
    this.cone = scene.add.graphics();
    this.icon = scene.add.graphics();
    coneLayer.add(this.cone);
    iconLayer.add(this.icon);
    this.pinScale = this.ts / 32;
    this.pin = hasFrame(scene, 'icon.camera')
      ? scene.add.image(0, 0, ATLAS_KEY, 'icon.camera').setOrigin(0.5, 1).setScale(this.pinScale)
      : null;
    if (this.pin) iconLayer.add(this.pin);
    this.setSelected(false);
  }

  get worldPosition() {
    const { x, y } = this.camera.position;
    return { x: (x + 0.5) * this.ts, y: (y + 0.5) * this.ts };
  }

  drawCone() {
    const cam = this.camera;
    const isBlocked = (x, y) => Boolean(this.map.getBuilding(x, y));
    const points = cam
      .polygon(isBlocked, CAMERA_RENDER.coneRays)
      .map((p) => ({ x: (p.x + 0.5) * this.ts, y: (p.y + 0.5) * this.ts }));
    this.cone.clear();
    this.cone.fillStyle(C.camera, C.cameraConeAlpha);
    this.cone.fillPoints(points, true);
    this.cone.lineStyle(1, C.camera, C.cameraConeBorderAlpha);
    this.cone.strokePoints(points, true, true);
    this.drawnVersion = cam.version;
  }

  setSelected(selected) {
    this.selected = selected;
    this.drawIcon();
  }

  drawIcon() {
    const { x, y } = this.worldPosition;
    if (this.pin) {
      this.pin.setPosition(x, y);
      this.icon.clear();
      if (this.selected) {
        this.icon.lineStyle(2, C.cameraSelected, 1);
        this.icon.strokeCircle(x, y - 23 * this.pinScale, 19 * this.pinScale);
      }
      return;
    }
    const r = (CAMERA_RENDER.iconTiles * this.ts) / 2;
    const dir = (this.camera.directionDeg * Math.PI) / 180;
    const g = this.icon;
    g.clear();
    if (this.selected) {
      g.lineStyle(2, C.cameraSelected, 1);
      g.strokeCircle(x, y, r + 4);
    }
    g.fillStyle(C.cameraEdge, 1);
    g.fillCircle(x, y, r + 2);
    g.fillStyle(C.camera, 1);
    g.fillCircle(x, y, r);
    // Obiektyw wskazuje kierunek patrzenia.
    g.fillStyle(C.cameraEdge, 1);
    g.fillCircle(x + Math.cos(dir) * r * 0.6, y + Math.sin(dir) * r * 0.6, r * 0.35);
  }

  hitTest(worldX, worldY) {
    const { x, y } = this.worldPosition;
    const cy = this.pin ? y - 14 * this.pinScale : y;
    return Math.hypot(worldX - x, worldY - cy) <= CAMERA_RENDER.hitRadiusTiles * this.ts;
  }

  sync() {
    if (this.drawnVersion !== this.camera.version) this.drawCone();
  }

  destroy() {
    this.cone.destroy();
    this.icon.destroy();
    this.pin?.destroy();
  }
}
