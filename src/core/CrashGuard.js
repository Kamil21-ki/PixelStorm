import { SCENE_KEYS } from './config.js';
import { formatCrashReport, isIgnorable, normalizeError } from './crashReport.js';
import { eventBus } from './EventBus.js';
import { gameClock } from './index.js';

// Globalny handler błędów: zamiast zawieszonej gry pokazuje ekran "Awaria systemu".
// Zapis kampanii nie jest ruszany (zapisuje się tylko przy zmianach w kampanii), a powrót
// do menu zatrzymuje scenę; gdy sprzątanie samo się wysypie, strona ładuje się od nowa.

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export class CrashGuard {
  constructor({ game, doc = document, win = window }) {
    Object.assign(this, { game, doc, win });
    this.overlay = null;
    this.suppressed = 0; // kolejne błędy, gdy ekran awarii już jest
    this.onError = (e) => this.handle(e.error ?? e.message);
    this.onRejection = (e) => this.handle(e.reason);
    win.addEventListener('error', this.onError);
    win.addEventListener('unhandledrejection', this.onRejection);
  }

  get active() {
    return this.overlay !== null;
  }

  handle(value) {
    const err = normalizeError(value);
    if (isIgnorable(err.message)) return;
    if (this.active) {
      this.suppressed += 1;
      return;
    }
    console.error('Awaria systemu:', value);
    try {
      this.game.loop.sleep(); // zatrzymuje powtarzanie tego samego błędu co klatkę
    } catch {
      /* gra mogła się nie zdążyć uruchomić */
    }
    const report = formatCrashReport(err, {
      scenes: this.activeScenes(),
      version: this.win.nexus?.version,
    });
    this.win.nexus?.logCrash?.(report).catch(() => {});
    this.show(err, report);
  }

  activeScenes() {
    try {
      return this.game.scene.getScenes(true).map((s) => s.scene.key);
    } catch {
      return [];
    }
  }

  show(err, report) {
    const root = el('div', 'crash');
    root.setAttribute('role', 'alertdialog');
    root.setAttribute('aria-labelledby', 'crash-title');
    const box = el('div', 'crash__box');
    const title = el('h1', 'crash__title', 'Awaria systemu');
    title.id = 'crash-title';
    const msg = el(
      'p',
      'crash__text',
      'Wystąpił nieoczekiwany błąd. Twój zapis kampanii jest bezpieczny. Możesz wrócić do menu i spróbować ponownie.',
    );
    const detail = el('pre', 'crash__detail', err.message);
    const menu = el('button', 'crash__btn crash__btn--main', 'Wróć do menu');
    const copy = el('button', 'crash__btn', 'Skopiuj raport');
    menu.type = copy.type = 'button';
    menu.addEventListener('click', () => this.backToMenu());
    copy.addEventListener('click', async () => {
      try {
        await this.win.navigator.clipboard.writeText(report);
        copy.textContent = 'Skopiowano';
      } catch {
        copy.textContent = 'Nie udało się skopiować';
      }
    });
    box.append(title, msg, detail, el('div', 'crash__actions'));
    box.lastChild.append(menu, copy);
    root.append(box);
    this.doc.body.append(root);
    this.overlay = root;
    menu.focus();
  }

  backToMenu() {
    try {
      const { game } = this;
      gameClock.setTimeScale(1);
      for (const scene of game.scene.getScenes(true)) game.scene.stop(scene.scene.key);
      eventBus.removeAllListeners();
      game.loop.wake();
      game.scene.start(SCENE_KEYS.MENU);
      this.overlay.remove();
      this.overlay = null;
      this.suppressed = 0;
    } catch (err) {
      console.error('Powrót do menu nie powiódł się, przeładowanie:', err);
      this.win.location.reload(); // zapis jest w pliku / localStorage, więc nic nie przepada
    }
  }

  destroy() {
    this.win.removeEventListener('error', this.onError);
    this.win.removeEventListener('unhandledrejection', this.onRejection);
    this.overlay?.remove();
  }
}

export function installCrashGuard(opts) {
  return new CrashGuard(opts);
}
