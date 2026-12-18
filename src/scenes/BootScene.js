import Phaser from 'phaser';
import { SCENE_KEYS } from '../core/config.js';
import { dataLoader } from '../core/index.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.BOOT);
  }

  async create() {
    try {
      this.registry.set('data', await dataLoader.loadAll());
    } catch (err) {
      console.error(err);
      this.add.text(20, 20, err.message, { color: '#ff5d5d', wordWrap: { width: 1200 } });
      return;
    }
    this.scene.start(SCENE_KEYS.MENU);
  }
}
