import Phaser from 'phaser';
import { ASSET_KEYS, SCENE_KEYS } from '../core/config.js';
import { dataLoader } from '../core/index.js';
import { getAssetUrl, getMapSource } from '../core/assetSources.js';
import { ATLAS_KEY } from './city/atlas.js';
import { CityMap } from '../world/CityMap.js';

async function loadCityMap(key) {
  const source = getMapSource(key);
  let json;
  try {
    json = await source.load();
  } catch (err) {
    throw new Error(`Mapa "${source.file}": nie udało się wczytać (${err.message})`, {
      cause: err,
    });
  }
  return CityMap.fromTiled(json, source.file);
}

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.BOOT);
  }

  preload() {
    // Grafika jest opcjonalna: bez plików gra rysuje placeholdery.
    const image = getAssetUrl('atlas.nexus.image');
    const data = getAssetUrl('atlas.nexus.data');
    if (image && data) this.load.atlas(ATLAS_KEY, image, data);
    for (const key of ['fx.fire', 'fx.smoke']) {
      const url = getAssetUrl(key);
      if (url) this.load.image(key, url);
    }
  }

  async create() {
    // Pixel art: bez wygładzania przy powiększaniu.
    for (const key of [ATLAS_KEY, 'fx.fire', 'fx.smoke']) {
      if (this.textures.exists(key))
        this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    try {
      this.registry.set('data', await dataLoader.loadAll());
      this.registry.set('cityMap', await loadCityMap(ASSET_KEYS.CITY_MAP));
    } catch (err) {
      console.error(err);
      this.add.text(20, 20, err.message, { color: '#ff5d5d', wordWrap: { width: 1200 } });
      return;
    }
    this.scene.start(SCENE_KEYS.MENU);
  }
}
