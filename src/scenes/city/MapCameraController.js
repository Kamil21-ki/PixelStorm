import Phaser from 'phaser';
import { MAP_CAMERA } from '../../core/config.js';

// Kamera mapy: WASD, przeciąganie myszą, zoom kółkiem w stronę kursora.
export class MapCameraController {
  constructor(scene, worldWidth, worldHeight, tileSize) {
    this.scene = scene;
    this.cam = scene.cameras.main;
    const margin = MAP_CAMERA.boundsMarginTiles * tileSize;
    this.cam.setBounds(-margin, -margin, worldWidth + 2 * margin, worldHeight + 2 * margin);

    const fit = Math.min(this.cam.width / worldWidth, this.cam.height / worldHeight);
    this.cam.setZoom(Phaser.Math.Clamp(fit, MAP_CAMERA.zoomMin, MAP_CAMERA.zoomMax));
    this.cam.centerOn(worldWidth / 2, worldHeight / 2);

    this.keys = scene.input.keyboard.addKeys('W,A,S,D');
    this.drag = null;
    this.isDragging = false;
    this.locked = false; // minigra nad mapą przejmuje wejście

    scene.input.on('pointerdown', (p) => {
      this.drag = { x: p.x, y: p.y, scrollX: this.cam.scrollX, scrollY: this.cam.scrollY };
      this.isDragging = false;
    });
    scene.input.on('pointerup', () => (this.drag = null));
    scene.input.on('pointermove', (p) => this.onPointerMove(p));
    scene.input.on('wheel', (p, _over, _dx, dy) => this.zoomAt(p, dy));
  }

  onPointerMove(p) {
    if (this.locked || !this.drag || !p.isDown) return;
    const dx = p.x - this.drag.x;
    const dy = p.y - this.drag.y;
    if (!this.isDragging && Math.hypot(dx, dy) < MAP_CAMERA.dragThresholdPx) return;
    this.isDragging = true;
    this.cam.setScroll(
      this.drag.scrollX - dx / this.cam.zoom,
      this.drag.scrollY - dy / this.cam.zoom,
    );
  }

  // Punkt świata pod kursorem pozostaje w miejscu.
  zoomAt(p, deltaY) {
    if (this.locked) return;
    const cam = this.cam;
    const factor = deltaY > 0 ? 1 / MAP_CAMERA.zoomStep : MAP_CAMERA.zoomStep;
    const zoom = Phaser.Math.Clamp(cam.zoom * factor, MAP_CAMERA.zoomMin, MAP_CAMERA.zoomMax);
    if (zoom === cam.zoom) return;
    const before = this.screenToWorld(p.x, p.y, cam.zoom);
    cam.setZoom(zoom);
    const after = this.screenToWorld(p.x, p.y, zoom);
    cam.setScroll(cam.scrollX + before.x - after.x, cam.scrollY + before.y - after.y);
  }

  // Liczone ręcznie, bo macierz kamery odświeża się dopiero przy renderze.
  screenToWorld(sx, sy, zoom = this.cam.zoom) {
    const cam = this.cam;
    return {
      x: cam.scrollX + cam.width / 2 + (sx - cam.x - cam.width / 2) / zoom,
      y: cam.scrollY + cam.height / 2 + (sy - cam.y - cam.height / 2) / zoom,
    };
  }

  update(deltaMs) {
    if (this.locked) return;
    const step = (MAP_CAMERA.panSpeedPx * deltaMs) / 1000 / this.cam.zoom;
    const k = this.keys;
    const dx = (k.D.isDown ? 1 : 0) - (k.A.isDown ? 1 : 0);
    const dy = (k.S.isDown ? 1 : 0) - (k.W.isDown ? 1 : 0);
    if (dx || dy) this.cam.setScroll(this.cam.scrollX + dx * step, this.cam.scrollY + dy * step);
  }
}
