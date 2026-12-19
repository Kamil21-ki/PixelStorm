import Phaser from 'phaser';
import { ACCENT_COLOR, GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import { MENU_COLORS, addButton, addText, starString } from './menuWidgets.js';

// Ekran końcowy dyżuru: wynik, gwiazdki i dalsza droga (następny dyżur, powtórka, menu).
export class DebriefScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.DEBRIEF);
  }

  init({ result }) {
    this.result = result;
  }

  create() {
    const { result } = this;
    const cx = GAME_WIDTH / 2;
    const shifts = this.registry.get('shifts');
    const progress = this.registry.get('progress');
    const shift = shifts.find((s) => s.id === result.shiftId);
    const passed = result.stars >= 1;
    progress.record(shift.id, result.stars);
    const nextId = progress.next(shift, shifts);
    const campaignDone = passed && nextId === null;

    addText(
      this,
      cx,
      70,
      passed ? 'Dyżur zakończony' : 'Dyżur niezaliczony',
      40,
      passed ? ACCENT_COLOR : '#ff5d5d',
    ).setOrigin(0.5);
    addText(this, cx, 118, `Dyżur ${shift.order}: ${shift.name}`, 22, MENU_COLORS.muted).setOrigin(
      0.5,
    );
    addText(this, cx, 190, starString(result.stars), 64, ACCENT_COLOR).setOrigin(0.5);

    const { stats } = result;
    const avg = stats.avgReactionSec === null ? 'brak' : `${Math.round(stats.avgReactionSec)} s`;
    const lines = [
      `Zgłoszenia: ${stats.total}`,
      `Uratowane: ${stats.saved}`,
      `Straty: ${stats.lost}`,
      `Średni czas reakcji: ${avg}`,
      `Czas dyżuru: ${Math.round(result.elapsedSec)} s`,
    ];
    addText(this, cx, 290, lines.join('\n'), 24, undefined, {
      align: 'center',
      lineSpacing: 10,
    }).setOrigin(0.5, 0);

    if (campaignDone) {
      addText(this, cx, 520, 'Gratulacje! Ukończyłeś całą kampanię.', 26, ACCENT_COLOR).setOrigin(
        0.5,
      );
    } else if (!passed) {
      addText(
        this,
        cx,
        520,
        'Spróbuj ponownie: zmniejsz straty i skróć czas reakcji.',
        20,
        MENU_COLORS.muted,
      ).setOrigin(0.5);
    }

    const buttons = [];
    if (passed && nextId) {
      buttons.push({
        label: 'Następny dyżur (Enter)',
        go: () => this.go(SCENE_KEYS.BRIEFING, { shiftId: nextId }),
        key: 'ENTER',
      });
    }
    buttons.push({
      label: 'Powtórz (R)',
      go: () => this.go(SCENE_KEYS.BRIEFING, { shiftId: shift.id }),
      key: 'R',
    });
    buttons.push({ label: 'Menu (Esc)', go: () => this.go(SCENE_KEYS.MENU), key: 'ESC' });

    const width = 260;
    const gap = 20;
    const left = cx - (buttons.length * width + (buttons.length - 1) * gap) / 2 + width / 2;
    buttons.forEach((b, i) => {
      addButton(this, {
        x: left + i * (width + gap),
        y: GAME_HEIGHT - 80,
        width,
        height: 56,
        label: b.label,
        onClick: b.go,
      });
      this.input.keyboard.once(`keydown-${b.key}`, b.go);
    });
  }

  go(scene, data) {
    this.scene.start(scene, data);
  }
}
