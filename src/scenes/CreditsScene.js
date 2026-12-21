import Phaser from 'phaser';
import creditsMarkdown from '../../CREDITS.md?raw';
import { ACCENT_COLOR, GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import { creditsLines, parseCreditsAssets } from '../core/credits.js';
import { MENU_COLORS, addButton, addText } from './menuWidgets.js';
import { bindingLabel, onBinding } from './keys.js';

const TEXT_WIDTH = 820;
const GAP = 14;

// Napisy końcowe: zespół i role (data/credits.json) oraz informacja o użyciu AI zgodna z CREDITS.md.
export class CreditsScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.CREDITS);
  }

  create() {
    const cx = GAME_WIDTH / 2;
    const { credits } = this.registry.get('data');
    const lines = creditsLines(credits, parseCreditsAssets(creditsMarkdown));
    let y = 50;
    for (const line of lines) {
      const text = this.addLine(line, cx, y);
      y += text.height + GAP + (line.kind === 'heading' ? 4 : 0);
    }

    addButton(this, {
      x: cx,
      y: GAME_HEIGHT - 50,
      width: 260,
      height: 48,
      label: `Wróć (${bindingLabel(this, 'close')})`,
      onClick: () => this.back(),
    });
    this.input.keyboard.once('keydown-ENTER', () => this.back());
    onBinding(this, 'close', () => this.back(), { once: true });
  }

  addLine({ kind, text, role }, cx, y) {
    const wrap = { wordWrap: { width: TEXT_WIDTH }, align: 'center' };
    switch (kind) {
      case 'title':
        return addText(this, cx, y, text, 40, ACCENT_COLOR, wrap).setOrigin(0.5, 0);
      case 'heading':
        return addText(this, cx, y + 10, text, 24, ACCENT_COLOR, wrap).setOrigin(0.5, 0);
      case 'person':
        return addText(this, cx, y, `${text}  —  ${role}`, 22, undefined, wrap).setOrigin(0.5, 0);
      default:
        return addText(this, cx, y, text, 18, MENU_COLORS.muted, {
          ...wrap,
          lineSpacing: 4,
        }).setOrigin(0.5, 0);
    }
  }

  back() {
    this.scene.start(SCENE_KEYS.MENU);
  }
}
