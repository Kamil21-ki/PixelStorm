import Phaser from 'phaser';
import { ACCENT_COLOR, GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import { EventBus } from '../core/EventBus.js';
import { eventBus } from '../core/index.js';
import { dateKey } from '../core/dailySeed.js';
import { checkResume } from '../systems/ShiftResume.js';
import { importReplay } from '../ui/replayFiles.js';
import { MENU_IDS, continueTarget, mainMenuItems } from './mainMenuModel.js';
import { MENU_COLORS, addButton, addConfirm, addText } from './menuWidgets.js';

const BUTTON_WIDTH = 520;
const BUTTON_HEIGHT = 48;
const BUTTON_GAP = 2;
const LIST_TOP = 200;

// Menu główne: kampania, tryb bez końca, wyzwanie dnia, ustawienia, wyjście.
export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.MENU);
  }

  create() {
    this.modal = false;
    this.busy = false;
    this.campaign = this.registry.get('campaign');
    this.store = this.registry.get('shiftSaves');
    this.shifts = this.registry.get('shifts');
    const cx = GAME_WIDTH / 2;
    addText(this, cx, 80, 'NEXUS: Smart City Command', 44, ACCENT_COLOR).setOrigin(0.5);
    addText(
      this,
      cx,
      128,
      'Zintegrowane Centrum Zarządzania Kryzysowego',
      20,
      MENU_COLORS.muted,
    ).setOrigin(0.5);

    this.target = continueTarget({
      saveMeta: this.store.meta,
      shifts: this.shifts,
      progress: this.campaign.progress,
    });
    this.items = mainMenuItems({
      target: this.target,
      canQuit: true,
      today: dateKey(),
      lesson: this.registry.get('lesson').session.active,
    });
    this.buttons = this.items.map((item, i) => this.addItem(item, i, cx));
    this.selected = this.items.findIndex((i) => i.enabled);
    this.refreshSelection();

    this.notice = addText(
      this,
      cx,
      GAME_HEIGHT - 70,
      this.registry.get('menuNotice') ?? '',
      18,
      '#ffb454',
      {
        wordWrap: { width: GAME_WIDTH - 200 },
        align: 'center',
      },
    ).setOrigin(0.5);
    this.registry.remove('menuNotice');
    addText(
      this,
      cx,
      GAME_HEIGHT - 30,
      '↑/↓ wybór · Enter zatwierdź · O ustawienia',
      16,
      MENU_COLORS.muted,
    ).setOrigin(0.5);

    const onLesson = () => this.scene.restart();
    eventBus.on('lesson:changed', onLesson);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => eventBus.off('lesson:changed', onLesson));

    const kb = this.input.keyboard;
    kb.on('keydown-UP', () => this.move(-1));
    kb.on('keydown-DOWN', () => this.move(1));
    kb.on('keydown-ENTER', () => this.activate(this.items[this.selected]));
    kb.on('keydown-O', () => this.activate({ id: MENU_IDS.SETTINGS, enabled: true }));
  }

  addItem(item, i, cx) {
    const y = LIST_TOP + i * (BUTTON_HEIGHT + BUTTON_GAP);
    const { bg } = addButton(this, {
      x: cx,
      y,
      width: BUTTON_WIDTH,
      height: BUTTON_HEIGHT,
      label: '',
      enabled: item.enabled,
      onClick: () => this.activate(item),
    });
    const color = item.enabled ? undefined : MENU_COLORS.muted;
    const labelY = item.hint ? y - 10 : y;
    addText(this, cx, labelY, item.label, 24, color).setOrigin(0.5);
    if (item.hint) addText(this, cx, y + 14, item.hint, 14, MENU_COLORS.muted).setOrigin(0.5);
    return bg;
  }

  move(step) {
    if (this.modal || this.busy) return;
    let i = this.selected;
    do {
      i = Phaser.Math.Wrap(i + step, 0, this.items.length);
    } while (!this.items[i].enabled && i !== this.selected);
    this.selected = i;
    this.refreshSelection();
  }

  refreshSelection() {
    this.buttons.forEach((bg, i) => {
      const open = this.items[i].enabled;
      bg.setStrokeStyle(i === this.selected ? 4 : 2, open ? 0x3ddc97 : 0x2b3853);
    });
  }

  say(text) {
    this.notice.setText(text);
  }

  activate(item) {
    if (this.modal || this.busy || !item?.enabled) return;
    const handlers = {
      [MENU_IDS.CONTINUE]: () => this.continueGame(),
      [MENU_IDS.NEW_CAMPAIGN]: () => this.askNewCampaign(),
      [MENU_IDS.SHIFTS]: () => this.scene.start(SCENE_KEYS.SHIFT_SELECT),
      [MENU_IDS.ENDLESS]: () => this.startChallenge(MENU_IDS.ENDLESS),
      [MENU_IDS.DAILY]: () => this.startChallenge(MENU_IDS.DAILY),
      [MENU_IDS.LESSON]: () => eventBus.emit('lesson:open', { opener: this.game.canvas }),
      [MENU_IDS.REPLAY]: () => this.loadReplay(),
      [MENU_IDS.SETTINGS]: () => eventBus.emit('settings:open', { opener: this.game.canvas }),
      [MENU_IDS.CREDITS]: () => this.scene.start(SCENE_KEYS.CREDITS),
      [MENU_IDS.QUIT]: () => this.quit(),
    };
    handlers[item.id]();
  }

  // Wznowienie dyżuru z zapisu albo odprawa następnego dyżuru kampanii.
  async continueGame() {
    const { target } = this;
    if (target.kind === 'next') {
      this.scene.start(SCENE_KEYS.BRIEFING, { shiftId: target.shift.id, back: SCENE_KEYS.MENU });
      return;
    }
    this.busy = true;
    this.say('Wczytywanie zapisu…');
    const loaded = await this.store.load();
    let problem = null;
    if (loaded.status !== 'ok' && loaded.status !== 'migrated') {
      problem = loaded.status === 'recovered' ? 'zapis jest uszkodzony' : 'brak zapisu';
    } else {
      problem = checkResume({
        state: loaded.state,
        shift: target.shift,
        data: this.registry.get('data'),
        map: this.registry.get('cityMap'),
        campaign: this.campaign,
        createBus: () => new EventBus(),
      });
      if (problem) await this.store.reject(loaded.raw, { reason: 'invalid', detail: problem });
    }
    if (problem) {
      console.warn('Zapis dyżuru odrzucony:', problem);
      eventBus.emit('shift:save-rejected', { reason: problem });
      this.registry.set('menuNotice', 'Zapis dyżuru był uszkodzony i został odrzucony.');
      this.scene.restart();
      return;
    }
    this.scene.start(SCENE_KEYS.CITY, { shiftId: target.shift.id, resume: loaded.state });
  }

  async loadReplay() {
    const loaded = await importReplay({
      data: this.registry.get('data'),
      map: this.registry.get('cityMap'),
      createBus: () => new EventBus(),
    });
    // Okno wyboru mogło zostać otwarte, gdy gracz zdążył już przejść dalej.
    if (!loaded || !this.scene.isActive()) return;
    if (!loaded.ok) {
      this.say(`Nie można otworzyć powtórki: ${loaded.reason}`);
      return;
    }
    if (loaded.dataChanged) {
      console.warn('Powtórka nagrana na innych danych gry - wynik może się różnić.');
    }
    this.scene.start(SCENE_KEYS.CITY, { replay: loaded.replay });
  }

  startChallenge(challenge) {
    this.scene.start(SCENE_KEYS.CITY, { challenge });
  }

  askNewCampaign() {
    addConfirm(this, {
      title: 'Nowa kampania',
      text: 'Cały dotychczasowy postęp, budżet, ulepszenia i zapis dyżuru zostaną usunięte. Tej operacji nie można cofnąć.',
      yesLabel: 'Usuń i zacznij od zera',
      noLabel: 'Anuluj',
      onYes: () => this.startNewCampaign(),
    });
  }

  async startNewCampaign() {
    this.busy = true;
    await this.store.clear();
    this.campaign.reset();
    this.registry.set('menuNotice', 'Rozpoczęto nową kampanię.');
    this.scene.restart();
  }

  quit() {
    const quit = globalThis.nexus?.quit;
    if (quit) {
      quit();
      return;
    }
    globalThis.close?.();
    this.say('Zamknij kartę przeglądarki, aby wyjść z gry.');
  }
}
