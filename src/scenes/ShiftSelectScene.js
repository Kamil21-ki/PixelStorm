import Phaser from 'phaser';
import { ACCENT_COLOR, GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import { eventBus } from '../core/index.js';
import { MENU_COLORS, addButton, addConfirm, addText, starString } from './menuWidgets.js';
import { bindingLabel, onBinding } from './keys.js';

const ROW_HEIGHT = 64;
const ROW_WIDTH = 760;
const ROW_GAP = 8;
const LIST_TOP = 190;

// Wybór dyżuru (zablokowane do ukończenia poprzedniego), samouczek i rozwój centrum.
// Zapis dyżuru w toku: start innego dyżuru go usuwa (po potwierdzeniu), a rozwój centrum
// jest zablokowany - zapis pasuje tylko do wyposażenia, z którym powstał.
export class ShiftSelectScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.SHIFT_SELECT);
  }

  create() {
    this.modal = false;
    const cx = GAME_WIDTH / 2;
    const shifts = this.registry.get('shifts');
    this.progress = this.registry.get('progress');
    this.store = this.registry.get('shiftSaves');
    this.shifts = shifts;
    this.unlocked = shifts.map((s) => this.progress.isUnlocked(s, shifts));
    const campaign = this.registry.get('campaign');
    const tutorial = this.registry.get('tutorial');
    const saved = this.store.hasSave;

    addText(this, cx, 70, 'NEXUS: Smart City Command', 44, ACCENT_COLOR).setOrigin(0.5);
    addText(this, cx, 125, 'Wybierz dyżur', 24).setOrigin(0.5);

    // Domyślnie: pierwszy nieukończony odblokowany dyżur.
    const firstOpen = shifts.findIndex(
      (s, i) => this.unlocked[i] && !this.progress.isCompleted(s.id),
    );
    this.selected = firstOpen >= 0 ? firstOpen : 0;
    this.rows = shifts.map((s, i) => this.addRow(s, i, cx));
    this.refreshSelection();

    const button = (y, label, onClick, enabled = true) =>
      addButton(this, { x: cx, y, width: 460, height: 48, label, size: 18, enabled, onClick });
    button(GAME_HEIGHT - 220, 'Ustawienia (O)', () => this.openSettings());
    button(
      GAME_HEIGHT - 160,
      campaign.tutorialDone ? 'Powtórz samouczek (T)' : 'Samouczek (T)',
      () => this.startTutorial(tutorial.data.shiftId),
    );
    button(
      GAME_HEIGHT - 100,
      saved
        ? 'Rozwój centrum zablokowany: dyżur w toku'
        : `Rozwój centrum (U) · ${campaign.budget.toLocaleString('pl-PL')} zł`,
      () => this.openUpgrades(),
      !saved,
    );

    const close = bindingLabel(this, 'close');
    addText(
      this,
      cx,
      GAME_HEIGHT - 40,
      `↑/↓ wybór · Enter start · T samouczek · U rozwój centrum · O ustawienia · ${close} wróć`,
      16,
      MENU_COLORS.muted,
    ).setOrigin(0.5);

    const kb = this.input.keyboard;
    this.tutorialShiftId = tutorial.data.shiftId;
    this.saved = saved;
    kb.on('keydown-T', () => this.startTutorial(this.tutorialShiftId));
    kb.on('keydown-U', () => this.openUpgrades());
    kb.on('keydown-O', () => this.openSettings());
    kb.on('keydown-UP', () => this.move(-1));
    kb.on('keydown-DOWN', () => this.move(1));
    kb.on('keydown-ENTER', () => this.start(this.selected));
    onBinding(this, 'close', () => this.back(), { once: true });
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
    if (this.modal) return;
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

  back() {
    if (this.modal) {
      onBinding(this, 'close', () => this.back(), { once: true });
      return;
    }
    this.scene.start(SCENE_KEYS.MENU);
  }

  openSettings() {
    if (!this.modal) eventBus.emit('settings:open', { opener: this.game.canvas });
  }

  openUpgrades() {
    if (this.modal || this.saved) return;
    this.scene.start(SCENE_KEYS.UPGRADES);
  }

  // Rozpoczęcie dyżuru kasuje zapis dyżuru w toku - najpierw pytamy.
  guardSave(go) {
    if (this.modal) return;
    if (!this.store.hasSave) {
      go();
      return;
    }
    addConfirm(this, {
      title: 'Dyżur w toku',
      text: 'Masz zapisany niedokończony dyżur. Rozpoczęcie innego usunie ten zapis.',
      yesLabel: 'Usuń zapis i zacznij',
      noLabel: 'Anuluj',
      onYes: async () => {
        await this.store.clear();
        go();
      },
    });
  }

  // Samouczek to prowadzony dyżur 1: odprawa i miasto dostają flagę `tutorial`.
  startTutorial(shiftId) {
    this.guardSave(() => this.scene.start(SCENE_KEYS.BRIEFING, { shiftId, tutorial: true }));
  }

  start(i) {
    if (!this.unlocked[i]) return;
    this.guardSave(() => this.scene.start(SCENE_KEYS.BRIEFING, { shiftId: this.shifts[i].id }));
  }
}
