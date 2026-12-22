import Phaser from 'phaser';
import { ACCENT_COLOR, GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import { eventBus } from '../core/index.js';
import { MENU_COLORS, addButton, addConfirm, addText, starString } from './menuWidgets.js';
import { bindingLabel, onBinding } from './keys.js';

const ROW_HEIGHT = 52;
const ROW_WIDTH = 760;
const ROW_GAP = 6;
const LIST_TOP = 188; // środek pierwszego wiersza
const VISIBLE_ROWS = 7; // dłuższa lista (dyżury z edytora) się przewija
const BUTTON_WIDTH = 390;
const BUTTON_Y = GAME_HEIGHT - 90;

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
    this.first = 0;
    this.rows = shifts.map((s, i) => this.addRow(s, i, cx));
    this.more = addText(this, cx + ROW_WIDTH / 2 + 16, LIST_TOP, '', 18, MENU_COLORS.muted);
    this.refreshSelection();

    const button = (column, label, onClick, enabled = true) =>
      addButton(this, {
        x: cx + column * (BUTTON_WIDTH + ROW_GAP),
        y: BUTTON_Y,
        width: BUTTON_WIDTH,
        height: 48,
        label,
        size: 16,
        enabled,
        onClick,
      });
    button(-1, 'Ustawienia (O)', () => this.openSettings());
    button(0, campaign.tutorialDone ? 'Powtórz samouczek (T)' : 'Samouczek (T)', () =>
      this.startTutorial(tutorial.data.shiftId),
    );
    button(
      1,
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
    this.input.on('wheel', (_p, _over, _dx, dy) => this.scroll(Math.sign(dy)));
    kb.on('keydown-ENTER', () => this.start(this.selected));
    onBinding(this, 'close', () => this.back(), { once: true });
  }

  addRow(shift, i, cx) {
    const y = LIST_TOP;
    const open = this.unlocked[i];
    const { bg, text } = addButton(this, {
      x: cx,
      y,
      width: ROW_WIDTH,
      height: ROW_HEIGHT,
      label: '',
      enabled: open,
      onClick: () => this.start(i),
    });
    const color = open ? undefined : MENU_COLORS.muted;
    const left = cx - ROW_WIDTH / 2;
    const number = addText(this, left + 24, y, String(shift.order), 26, color).setOrigin(0, 0.5);
    const name = addText(this, left + 80, y, shift.name, 22, color).setOrigin(0, 0.5);
    const right = open ? starString(this.progress.stars(shift.id)) : 'Zablokowany';
    const status = addText(
      this,
      cx + ROW_WIDTH / 2 - 24,
      y,
      right,
      open ? 26 : 18,
      open ? ACCENT_COLOR : MENU_COLORS.muted,
    ).setOrigin(1, 0.5);
    return { bg, parts: [bg, text, number, name, status] };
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

  // Kółko myszy przewija sam widok (także po zablokowanych dyżurach).
  scroll(step) {
    if (this.modal) return;
    this.first += step;
    this.layoutRows();
  }

  layoutRows() {
    const last = Math.max(0, this.rows.length - VISIBLE_ROWS);
    this.first = Phaser.Math.Clamp(this.first, 0, last);
    this.rows.forEach(({ parts }, i) => {
      const slot = i - this.first;
      const visible = slot >= 0 && slot < VISIBLE_ROWS;
      const y = LIST_TOP + slot * (ROW_HEIGHT + ROW_GAP);
      for (const part of parts) part.setY(y).setVisible(visible);
    });
    this.more.setText([this.first > 0 ? '▲' : '', this.first < last ? '▼' : ''].join(' ').trim());
  }

  refreshSelection() {
    // Zaznaczony wiersz zawsze w widoku.
    this.first = Phaser.Math.Clamp(this.first, this.selected - VISIBLE_ROWS + 1, this.selected);
    this.layoutRows();
    this.rows.forEach(({ bg }, i) => {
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
