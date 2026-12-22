import Phaser from 'phaser';
import {
  ACCENT_COLOR,
  FONT_FAMILY,
  GAME_HEIGHT,
  GAME_WIDTH,
  MINIGAME_UI,
  TEXT_COLOR,
  minigameSceneKey,
} from '../core/config.js';
import { bindingLabel, onBinding } from '../scenes/keys.js';
import { eventBus } from '../core/EventBus.js';

// Baza minigry: scena-nakładka nad CityScene (mapa renderuje się w tle, wyciemniona).
// Cykl: init(params) -> create() -> onStart(params) -> klatki (timer biegnie w czasie
// rzeczywistym, poza GameClock) -> win() / lose() / timeout / Esc -> zamknięcie.
// Dziedziczący ustawia `type` (klucz z balance.minigames.types) i tytuł, nadpisuje
// onStart (budowa UI) oraz opcjonalnie onUpdate; wynik zgłasza przez win / lose.
// Wzór: DummyMinigame.
export class MinigameBase extends Phaser.Scene {
  constructor(type, title) {
    super(minigameSceneKey(type));
    this.type = type;
    this.title = title;
  }

  init(params) {
    this.params = params;
    this.control = params.control;
    this.done = false;
  }

  create() {
    const { depth } = MINIGAME_UI;
    // Pełnoekranowa, klikalna przesłona: wyciemnia mapę i blokuje klik w nią.
    this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, this.params.dimAlpha)
      .setOrigin(0)
      .setDepth(depth)
      .setInteractive();
    this.createHeader();
    onBinding(this, 'close', () => this.abort());
    this.onStart(this.params);
  }

  createHeader() {
    const { depth, timerBar } = MINIGAME_UI;
    const cx = GAME_WIDTH / 2;
    this.add
      .text(cx, timerBar.y - 24, this.title, {
        fontFamily: FONT_FAMILY,
        fontSize: MINIGAME_UI.titleFont,
        color: ACCENT_COLOR,
      })
      .setOrigin(0.5)
      .setDepth(depth + 1);
    this.add
      .rectangle(cx, timerBar.y + 8, timerBar.width, timerBar.height, timerBar.bg)
      .setDepth(depth + 1);
    this.timerFill = this.add
      .rectangle(
        cx - timerBar.width / 2,
        timerBar.y + 8,
        timerBar.width,
        timerBar.height,
        timerBar.fill,
      )
      .setOrigin(0, 0.5)
      .setDepth(depth + 2);
    this.timerText = this.add
      .text(cx, timerBar.y + 28, '', {
        fontFamily: FONT_FAMILY,
        fontSize: MINIGAME_UI.hintFont,
        color: TEXT_COLOR,
      })
      .setOrigin(0.5)
      .setDepth(depth + 1);
    this.add
      .text(cx, GAME_HEIGHT - 24, `${bindingLabel(this, 'close')} - ${MINIGAME_UI.hintText}`, {
        fontFamily: FONT_FAMILY,
        fontSize: MINIGAME_UI.hintFont,
        color: '#8a96b0',
      })
      .setOrigin(0.5)
      .setDepth(depth + 1);
    this.refreshTimer();
  }

  refreshTimer() {
    const { timerBar, warnRatio } = MINIGAME_UI;
    const { run } = this.control;
    const ratio = run.remainingSec / this.params.durationSec;
    this.timerFill.setScale(ratio, 1);
    this.timerFill.setFillStyle(ratio <= warnRatio ? timerBar.warn : timerBar.fill);
    this.timerText.setText(`${Math.ceil(run.remainingSec)} s`);
  }

  // Decyzja gracza do dziennika powtórki (ReplayDriver).
  logInput(action, value = null) {
    eventBus.emit('minigame:input', { type: this.type, action, value });
  }

  // Hooki dla minigry.
  onStart() {}
  onUpdate() {}

  update(_time, delta) {
    if (this.done) return;
    // delta: surowy czas klatki - minigra nie podlega slow-motion.
    if (this.control.tick(delta)) {
      this.close(); // koniec czasu: wynik policzył manager
      return;
    }
    this.refreshTimer();
    this.onUpdate(delta, this.control.run.remainingSec);
  }

  // Wynik częściowy, liczony przy upływie czasu (np. postęp gaszenia).
  report({ score, effects }) {
    this.control.run.setPartial({ score, effects });
  }

  win({ score = 1, effects = {} } = {}) {
    this.finish({ success: true, score, effects });
  }

  lose({ score = 0, effects = {} } = {}) {
    this.finish({ success: false, score, effects });
  }

  abort() {
    if (this.done) return;
    this.control.abort();
    this.close();
  }

  finish(result) {
    if (this.done) return;
    this.control.complete(result);
    this.close();
  }

  close() {
    this.done = true;
    this.scene.stop();
  }
}
