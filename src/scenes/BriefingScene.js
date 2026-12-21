import Phaser from 'phaser';
import { ACCENT_COLOR, GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import { MENU_COLORS, addButton, addText } from './menuWidgets.js';
import { bindingLabel, onBinding } from './keys.js';

const MARGIN_X = 120;
const TEXT_WIDTH = GAME_WIDTH - 2 * MARGIN_X;

// Odprawa przed dyżurem: tekst narracyjny, cele i zasoby na starcie.
export class BriefingScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.BRIEFING);
  }

  init({ shiftId, tutorial = false, back = SCENE_KEYS.SHIFT_SELECT }) {
    this.shiftId = shiftId;
    this.tutorial = tutorial;
    this.backTo = back;
  }

  create() {
    const data = this.registry.get('data');
    const shift = this.registry.get('shifts').find((s) => s.id === this.shiftId);
    const wrap = { wordWrap: { width: TEXT_WIDTH } };

    addText(this, MARGIN_X, 36, `Dyżur ${shift.order}: ${shift.name}`, 18, MENU_COLORS.muted);
    addText(this, MARGIN_X, 66, shift.briefing.title, 34, ACCENT_COLOR, wrap);

    let y = 130;
    for (const p of shift.briefing.paragraphs) {
      const t = addText(this, MARGIN_X, y, p, 20, undefined, { ...wrap, lineSpacing: 6 });
      y += t.height + 16;
    }

    const objectives = shift.briefing.objectives ?? [];
    if (objectives.length) {
      addText(this, MARGIN_X, y + 6, 'Cele dyżuru', 22, ACCENT_COLOR);
      y += 40;
      for (const o of objectives) {
        const t = addText(this, MARGIN_X + 16, y, `• ${o}`, 19, undefined, wrap);
        y += t.height + 6;
      }
    }

    const units = Object.entries(shift.start.units)
      .filter(([, n]) => n > 0)
      .map(([type, n]) => `${data.vehicles[type].name} ×${n}`)
      .join(', ');
    const minutes = Math.round(shift.durationSec / 60);
    const campaign = this.registry.get('campaign');
    const cameras = new Set([...shift.start.cameras, ...campaign.cameraSlots]).size;
    const info = [
      `Jednostki: ${units}`,
      `Kamery AI: ${cameras}`,
      `Budżet centrum: ${campaign.budget.toLocaleString('pl-PL')} zł`,
      `Czas dyżuru: około ${minutes} min`,
    ];
    addText(this, MARGIN_X, GAME_HEIGHT - 190, info.join('\n'), 18, MENU_COLORS.muted, {
      lineSpacing: 6,
    });

    addButton(this, {
      x: GAME_WIDTH - MARGIN_X - 150,
      y: GAME_HEIGHT - 70,
      width: 300,
      height: 56,
      label: 'Rozpocznij dyżur (Enter)',
      onClick: () => this.begin(),
    });
    addButton(this, {
      x: MARGIN_X + 100,
      y: GAME_HEIGHT - 70,
      width: 200,
      height: 56,
      label: `Wróć (${bindingLabel(this, 'close')})`,
      onClick: () => this.back(),
    });
    this.input.keyboard.once('keydown-ENTER', () => this.begin());
    onBinding(this, 'close', () => this.back(), { once: true });
  }

  begin() {
    this.scene.start(SCENE_KEYS.CITY, { shiftId: this.shiftId, tutorial: this.tutorial });
  }

  back() {
    this.scene.start(this.backTo);
  }
}
