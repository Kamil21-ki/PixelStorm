import { FX_LAYERS } from '../../core/config.js';
import { assets } from '../../core/Assets.js';

// Deszcz i mgła jako przełączane warstwy: kafelkowane tekstury (fx.rain, fx.fog z manifestu)
// przesuwane po ekranie. Wzór jest stały względem ekranu (kompensacja zoomu), więc krople
// wyglądają tak samo przy 50% i 100%.
export class WeatherLayers {
  constructor(scene, tileSize) {
    this.scene = scene;
    this.ts = tileSize;
    this.layers = {
      rain: this.create(
        'fx.rain',
        FX_LAYERS.depth.rain,
        FX_LAYERS.rainAlpha,
        FX_LAYERS.rainSpeedPxPerSec,
      ),
      fog: this.create(
        'fx.fog',
        FX_LAYERS.depth.fog,
        FX_LAYERS.fogAlpha,
        FX_LAYERS.fogSpeedPxPerSec,
      ),
    };
  }

  create(key, depth, alpha, speed) {
    const { texture, frame } = assets.resolve(this.scene, key);
    const sprite = this.scene.add
      .tileSprite(0, 0, 1, 1, texture, frame === '__BASE' ? undefined : frame)
      .setOrigin(0.5)
      .setDepth(depth)
      .setAlpha(alpha)
      .setVisible(false);
    const tex = this.scene.textures.getFrame(texture, frame);
    const screenPx = (assets.entry(key).tiles * this.ts) / tex.realWidth; // px ekranu na px tekstury
    return { sprite, speed, screenPx, offset: { x: 0, y: 0 } };
  }

  // Obiekty niewidoczne w podglądach kamer (podgląd pokazuje czysty obraz).
  get objects() {
    return Object.values(this.layers).map((l) => l.sprite);
  }

  setEnabled(layer, on) {
    this.layers[layer]?.sprite.setVisible(on);
  }

  sync(deltaMs) {
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    for (const l of Object.values(this.layers)) {
      if (!l.sprite.visible) continue;
      const scale = l.screenPx / cam.zoom;
      l.offset.x += (l.speed.x * deltaMs) / 1000 / l.screenPx;
      l.offset.y += (l.speed.y * deltaMs) / 1000 / l.screenPx;
      l.sprite
        .setPosition(view.centerX, view.centerY)
        .setSize(view.width, view.height)
        .setTileScale(scale, scale);
      l.sprite.tilePositionX = l.offset.x;
      l.sprite.tilePositionY = l.offset.y;
    }
  }

  destroy() {
    for (const l of Object.values(this.layers)) l.sprite.destroy();
  }
}
