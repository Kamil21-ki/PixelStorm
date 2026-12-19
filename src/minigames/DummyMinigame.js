import { FONT_FAMILY, GAME_HEIGHT, GAME_WIDTH, MINIGAME_UI } from '../core/config.js';
import { MinigameBase } from './MinigameBase.js';

// Atrapa i wzór dla kolejnych minigier: dwa przyciski, każdy zgłasza wynik.
export class DummyMinigame extends MinigameBase {
  static TYPE = 'dummy';

  constructor() {
    super(DummyMinigame.TYPE, 'Minigra testowa');
  }

  onStart() {
    const y = GAME_HEIGHT / 2;
    this.addButton(GAME_WIDTH / 2 - 120, y, 'Wygraj', MINIGAME_UI.buttonWin, () =>
      this.win({ score: 1, effects: { fireSuppress: 1 } }),
    );
    this.addButton(GAME_WIDTH / 2 + 120, y, 'Przegraj', MINIGAME_UI.buttonLose, () => this.lose());
  }

  addButton(x, y, label, color, onClick) {
    const { buttonPad, buttonFont, depth } = MINIGAME_UI;
    this.add
      .text(x, y, label, {
        fontFamily: FONT_FAMILY,
        fontSize: buttonFont,
        color: '#0b0f1a',
        backgroundColor: color,
        padding: { x: buttonPad.x, y: buttonPad.y },
      })
      .setOrigin(0.5)
      .setDepth(depth + 1)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', onClick);
  }
}
