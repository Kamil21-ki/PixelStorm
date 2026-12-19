import Phaser from 'phaser';
import { ASSET_KEYS, SCENE_KEYS, SHIFT_PROGRESS_KEY } from '../core/config.js';
import { dataLoader } from '../core/index.js';
import { loadShifts } from '../core/shiftSources.js';
import { ShiftProgress } from '../systems/ShiftProgress.js';
import { getMapSource } from '../core/assetSources.js';
import { assets } from '../core/Assets.js';
import { startAudio } from '../audio.js';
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
    // Grafika jest opcjonalna: bez plików Assets generuje placeholdery.
    assets.preload(this);
  }

  async create() {
    assets.create(this);
    try {
      const data = await dataLoader.loadAll();
      this.registry.set('data', data);
      this.registry.set('shifts', loadShifts());
      this.registry.set('progress', new ShiftProgress(globalThis.localStorage, SHIFT_PROGRESS_KEY));
      startAudio(data.balance);
      this.registry.set('cityMap', await loadCityMap(ASSET_KEYS.CITY_MAP));
    } catch (err) {
      console.error(err);
      this.add.text(20, 20, err.message, { color: '#ff5d5d', wordWrap: { width: 1200 } });
      return;
    }
    this.scene.start(SCENE_KEYS.MENU);
  }
}
