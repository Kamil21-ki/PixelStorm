import { CAMERA_CONE_HIGHLIGHT as HL, CAMERA_RENDER, MAP_COLORS as C } from '../../core/config.js';
import { assets } from '../../core/Assets.js';
import { displayPrefs } from '../../core/palettes.js';

// Ikona kamery AI i podświetlony stożek widoczności (z przesłanianiem przez budynki).
// Kamera z otwartym podglądem ma stożek jaśniejszy, z grubszą krawędzią i pulsującą poświatą.
export class CameraMarker {
  constructor(scene, coneLayer, iconLayer, camera, map) {
    this.scene = scene;
    this.camera = camera;
    this.map = map;
    this.ts = map.tileSize;
    this.drawnVersion = -1;
    this.boost = 1;
    this.cone = scene.add.graphics();
    this.icon = scene.add.graphics();
    coneLayer.add(this.cone);
    iconLayer.add(this.icon);
    this.pin = assets.image(scene, 'icon.camera', this.ts);
    iconLayer.add(this.pin);
    this.pinWidth = this.pin.displayWidth;
    this.pinHeight = this.pin.displayHeight;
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
    const sel = this.selected;
    this.cone.clear();
    this.drawnVersion = cam.version;
    this.drawnSelected = sel;
    this.drawnPowered = cam.powered;
    this.pin.setAlpha(cam.powered ? 1 : C.cameraOfflineAlpha);
    this.drawIcon();
    if (!cam.powered) return; // bez zasilania: brak stożka
    this.cone.fillStyle(C.camera, sel ? HL.fillAlpha : C.cameraConeAlpha);
    this.cone.fillPoints(points, true);
    this.cone.lineStyle(
      sel ? HL.borderWidth : 1,
      C.camera,
      sel ? HL.borderAlpha : C.cameraConeBorderAlpha,
    );
    this.cone.strokePoints(points, true, true);
  }

  setSelected(selected) {
    this.selected = selected;
    if (!selected) this.cone.setAlpha(1);
    this.drawIcon();
  }

  setBoost(boost) {
    if (boost === this.boost) return;
    this.boost = boost;
    this.drawIcon();
  }

  drawIcon() {
    const { x, y } = this.worldPosition;
    this.pin
      .setPosition(x, y)
      .setDisplaySize(this.pinWidth * this.boost, this.pinHeight * this.boost);
    this.icon.clear();
    if (!this.camera.powered) {
      // Czerwony krzyżyk: kamera bez zasilania.
      const r = 0.3 * this.pinHeight * this.boost;
      const cy = y - 0.64 * this.pinHeight * this.boost;
      this.icon.lineStyle(3, C.cameraOffline, 1);
      this.icon.lineBetween(x - r, cy - r, x + r, cy + r);
      this.icon.lineBetween(x - r, cy + r, x + r, cy - r);
    }
    if (this.selected) {
      this.icon.lineStyle(2, C.cameraSelected, 1);
      this.icon.strokeCircle(
        x,
        y - 0.64 * this.pinHeight * this.boost,
        0.53 * this.pinHeight * this.boost,
      );
    }
  }

  hitTest(worldX, worldY) {
    const { x, y } = this.worldPosition;
    const cy = y - 0.4 * this.pinHeight * this.boost;
    return (
      Math.hypot(worldX - x, worldY - cy) <= CAMERA_RENDER.hitRadiusTiles * this.ts * this.boost
    );
  }

  sync(timeMs = 0) {
    if (
      this.drawnVersion !== this.camera.version ||
      this.drawnSelected !== this.selected ||
      this.drawnPowered !== this.camera.powered
    ) {
      this.drawCone();
    }
    if (this.selected) {
      const wave = displayPrefs.reduceFlicker
        ? 1
        : Math.abs(Math.sin((Math.PI * timeMs) / HL.pulseMs));
      this.cone.setAlpha(HL.pulseMin + (1 - HL.pulseMin) * wave);
    }
  }

  destroy() {
    this.cone.destroy();
    this.icon.destroy();
    this.pin.destroy();
  }
}
