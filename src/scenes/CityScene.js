import Phaser from 'phaser';
import { FONT_FAMILY, GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS, TEXT_COLOR } from '../core/config.js';

export class CityScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.CITY);
  }

  create() {
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'CITY', {
        fontFamily: FONT_FAMILY,
        fontSize: '64px',
        color: TEXT_COLOR,
      })
      .setOrigin(0.5);

    this.input.keyboard.once('keydown-ESC', () => this.scene.start(SCENE_KEYS.MENU));
  }
}
