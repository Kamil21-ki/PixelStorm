import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import { ACCENT_COLOR } from '../core/config.js';
import { eventBus } from '../core/index.js';
import { MENU_COLORS, addButton, addText, starString } from './menuWidgets.js';

const ROW_HEIGHT = 64;
const ROW_WIDTH = 760;
const ROW_GAP = 8;
const LIST_TOP = 190;

// Menu główne: wybór dyżuru (zablokowane do ukończenia poprzedniego).
export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.MENU);
  }

  create() {
    const cx = GAME_WIDTH / 2;
    const shifts = this.registry.get('shifts');
    this.progress = this.registry.get('progress');
    this.shifts = shifts;
    this.unlocked = shifts.map((s) => this.progress.isUnlocked(s, shifts));

    addText(this, cx, 70, 'NEXUS: Smart City Command', 44, ACCENT_COLOR).setOrigin(0.5);
    addText(this, cx, 125, 'Wybierz dyżur', 24).setOrigin(0.5);

    // Domyślnie: pierwszy nieukończony odblokowany dyżur.
    const firstOpen = shifts.findIndex(
      (s, i) => this.unlocked[i] && !this.progress.isCompleted(s.id),
    );
    this.selected = firstOpen >= 0 ? firstOpen : 0;
    this.rows = shifts.map((s, i) => this.addRow(s, i, cx));
    this.refreshSelection();

    addText(
      this,
      cx,
      GAME_HEIGHT - 40,
      '↑/↓ wybór · Enter start · U rozwój centrum · T samouczek · O ustawienia',
      16,
      MENU_COLORS.muted,
    ).setOrigin(0.5);

    const campaign = this.registry.get('campaign');
    addButton(this, {
      x: cx,
      y: GAME_HEIGHT - 100,
      width: 360,
      height: 48,
      label: `Rozwój centrum (U) · ${campaign.budget.toLocaleString('pl-PL')} zł`,
      size: 18,
      onClick: () => this.openUpgrades(),
    });

    const tutorial = this.registry.get('tutorial');
    addButton(this, {
      x: cx,
      y: GAME_HEIGHT - 160,
      width: 360,
      height: 48,
      label: campaign.tutorialDone ? 'Powtórz samouczek (T)' : 'Samouczek (T)',
      size: 18,
      onClick: () => this.startTutorial(tutorial.data.shiftId),
    });

    addButton(this, {
      x: cx,
      y: GAME_HEIGHT - 220,
      width: 360,
      height: 48,
      label: 'Ustawienia (O)',
      size: 18,
      onClick: () => this.openSettings(),
    });

    const kb = this.input.keyboard;
    kb.on('keydown-T', () => this.startTutorial(tutorial.data.shiftId));
    kb.on('keydown-U', () => this.openUpgrades());
    kb.on('keydown-O', () => this.openSettings());
    kb.on('keydown-UP', () => this.move(-1));
    kb.on('keydown-DOWN', () => this.move(1));
    kb.on('keydown-ENTER', () => this.start(this.selected));
  }

  addRow(shift, i, cx) {
    const y = LIST_TOP + i * (ROW_HEIGHT + ROW_GAP);
    const open = this.unlocked[i];
    const { bg } = addButton(this, {
      x: cx,
      y,
      width: ROW_WIDTH,
      height: ROW_HEIGHT,
      label: '',
      enabled: open,
      onClick: () => this.start(i),
    });
    const color = open ? undefined : MENU_COLORS.muted;
    addText(this, cx - ROW_WIDTH / 2 + 24, y, String(shift.order), 28, color).setOrigin(0, 0.5);
    addText(this, cx - ROW_WIDTH / 2 + 80, y, shift.name, 24, color).setOrigin(0, 0.5);
    const right = open ? starString(this.progress.stars(shift.id)) : 'Zablokowany';
    addText(
      this,
      cx + ROW_WIDTH / 2 - 24,
      y,
      right,
      open ? 28 : 18,
      open ? ACCENT_COLOR : MENU_COLORS.muted,
    ).setOrigin(1, 0.5);
    return bg;
  }

  move(step) {
    let i = this.selected;
    do {
      i = Phaser.Math.Wrap(i + step, 0, this.shifts.length);
    } while (!this.unlocked[i] && i !== this.selected);
    this.selected = i;
    this.refreshSelection();
  }

  refreshSelection() {
    this.rows.forEach((bg, i) => {
      const open = this.unlocked[i];
      bg.setStrokeStyle(i === this.selected ? 4 : 2, open ? 0x3ddc97 : 0x2b3853);
    });
  }

  openSettings() {
    eventBus.emit('settings:open', { opener: this.game.canvas });
  }

  openUpgrades() {
    this.scene.start(SCENE_KEYS.UPGRADES);
  }

  // Samouczek to prowadzony dyżur 1: odprawa i miasto dostają flagę `tutorial`.
  startTutorial(shiftId) {
    this.scene.start(SCENE_KEYS.BRIEFING, { shiftId, tutorial: true });
  }

  start(i) {
    if (!this.unlocked[i]) return;
    this.scene.start(SCENE_KEYS.BRIEFING, { shiftId: this.shifts[i].id });
  }
}
