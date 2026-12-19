import Phaser from 'phaser';
import { rawManifest, getAssetUrl } from './assetSources.js';
import { displayTiles, normalizeManifest } from './assetManifest.js';
import { drawPlaceholder } from './placeholderArt.js';
import { PLACEHOLDER_RENDER } from './config.js';

const BASE_FRAME = '__BASE';
const UNKNOWN_ENTRY = {
  file: null,
  standalone: true,
  frame: { w: 32, h: 32 },
  anchor: { x: 0.5, y: 0.5 },
  tiles: 1,
  placeholder: { shape: 'box', color: 'sensor.alarm' },
};

// Ładowanie grafik wg assets/manifest.json. Dla każdego klucza obowiązuje kolejność:
//   1. osobny plik ("file" w manifeście) - tekstura o nazwie klucza,
//   2. klatka atlasu (domyślnie o nazwie klucza, chyba że "standalone"),
//   3. placeholder generowany w kodzie (kolorowa figura z etykietą klucza).
// Brak pliku nigdy nie blokuje gry (zasada 4 z CLAUDE.md).
export class Assets {
  constructor({ manifest = normalizeManifest(rawManifest), urlOf = getAssetUrl } = {}) {
    this.manifest = manifest;
    this.urlOf = urlOf;
    this.warned = new Set();
  }

  warnOnce(message) {
    if (this.warned.has(message)) return;
    this.warned.add(message);
    console.warn(message);
  }

  // Wywołaj w Scene.preload.
  preload(scene) {
    for (const [key, atlas] of Object.entries(this.manifest.atlases)) {
      const image = this.urlOf(atlas.image);
      const data = this.urlOf(atlas.data);
      if (image && data) scene.load.atlas(key, image, data);
      else this.warnOnce(`Grafika: brak atlasu "${key}" (${atlas.image}) - działają placeholdery`);
    }
    for (const entry of this.manifest.sprites.values()) {
      if (!entry.file) continue;
      const url = this.urlOf(entry.file);
      if (url) scene.load.image(entry.key, url);
      else this.warnOnce(`Grafika: brak pliku "${entry.file}" dla "${entry.key}" - placeholder`);
    }
    // Plik, który się nie wczytał, zostaje placeholderem (nie przerywa ładowania).
    scene.load.on('loaderror', (file) =>
      this.warnOnce(`Grafika: nie wczytano "${file.key}" (${file.url}) - placeholder`),
    );
  }

  // Wywołaj w Scene.create (po załadowaniu): filtr pikseli i placeholdery dla braków.
  create(scene) {
    const { textures } = scene;
    for (const key of [...Object.keys(this.manifest.atlases), ...this.manifest.sprites.keys()]) {
      if (textures.exists(key)) textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    for (const key of this.manifest.sprites.keys()) this.resolve(scene, key);
  }

  entry(key) {
    const entry = this.manifest.sprites.get(key);
    if (!entry) this.warnOnce(`Grafika: klucz "${key}" nie występuje w assets/manifest.json`);
    return entry ?? { ...UNKNOWN_ENTRY, key };
  }

  // -> { texture, frame, source: 'file' | 'atlas' | 'placeholder' }
  resolve(scene, key) {
    const entry = this.entry(key);
    const { textures } = scene;
    if (textures.exists(key) && !this.isPlaceholder(textures.get(key))) {
      return { texture: key, frame: BASE_FRAME, source: 'file' };
    }
    if (!entry.standalone) {
      for (const atlasKey of Object.keys(this.manifest.atlases)) {
        if (textures.exists(atlasKey) && textures.get(atlasKey).has(entry.atlasFrame)) {
          return { texture: atlasKey, frame: entry.atlasFrame, source: 'atlas' };
        }
      }
    }
    if (!textures.exists(key)) this.makePlaceholder(scene, key, entry);
    return { texture: key, frame: BASE_FRAME, source: 'placeholder' };
  }

  isPlaceholder(texture) {
    return texture.customData?.placeholder === true;
  }

  makePlaceholder(scene, key, entry) {
    const scale = entry.placeholder.resolution ?? PLACEHOLDER_RENDER.scale;
    const canvas = scene.textures.createCanvas(key, entry.frame.w * scale, entry.frame.h * scale);
    canvas.customData.placeholder = true;
    drawPlaceholder(canvas.context, canvas.width, canvas.height, key, entry.placeholder);
    canvas.refresh();
    canvas.setFilter(Phaser.Textures.FilterMode.LINEAR);
    return canvas;
  }

  // Rozmiar na mapie w kaflach (proporcje z faktycznej klatki).
  sizeTiles(scene, key) {
    const entry = this.entry(key);
    const { texture, frame } = this.resolve(scene, key);
    const f = scene.textures.getFrame(texture, frame);
    return displayTiles(entry, f ? { w: f.realWidth, h: f.realHeight } : entry.frame);
  }

  // Ustawia na obrazie grafikę klucza: klatka, punkt zaczepienia, rozmiar w kaflach.
  apply(scene, image, key, tileSize) {
    const entry = this.entry(key);
    const { texture, frame } = this.resolve(scene, key);
    image.setTexture(texture, frame);
    image.setOrigin(entry.anchor.x, entry.anchor.y);
    const size = this.sizeTiles(scene, key);
    image.setDisplaySize(size.w * tileSize, size.h * tileSize);
    return image;
  }

  // Nowy obraz z grafiką klucza (punkt (x, y) = punkt zaczepienia).
  image(scene, key, tileSize, x = 0, y = 0) {
    const image = scene.add.image(x, y, '__DEFAULT');
    return this.apply(scene, image, key, tileSize).setPosition(x, y);
  }
}

export const assets = new Assets();
