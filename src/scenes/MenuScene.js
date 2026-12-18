import Phaser from 'phaser';
import {
  ACCENT_COLOR,
  FONT_FAMILY,
  GAME_HEIGHT,
  GAME_WIDTH,
  SCENE_KEYS,
  TEXT_COLOR,
} from '../core/config.js';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.MENU);
  }

  create() {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    this.add
      .text(cx, cy - 40, 'NEXUS: Smart City Command', {
        fontFamily: FONT_FAMILY,
        fontSize: '48px',
        color: ACCENT_COLOR,
      })
      .setOrigin(0.5);
    this.add
      .text(cx, cy + 40, 'Naciśnij Enter, aby rozpocząć', {
        fontFamily: FONT_FAMILY,
        fontSize: '24px',
        color: TEXT_COLOR,
      })
      .setOrigin(0.5);

    this.input.keyboard.once('keydown-ENTER', () => this.scene.start(SCENE_KEYS.CITY));
  }
}
