import { DEUTERANOPIA_CSS, displayPrefs } from '../core/palettes.js';
import { createFullscreen } from '../platform/fullscreen.js';

// Stosuje ustawienia do działającej gry: preferencje wyglądu (mapa), klasy i zmienne CSS,
// skalę interfejsu i pełny ekran. Działa od razu po zmianie i przy starcie gry.
export class SettingsApplier {
  constructor({
    bus,
    settings,
    doc = document,
    prefs = displayPrefs,
    fullscreen = createFullscreen(doc),
  }) {
    Object.assign(this, { bus, settings, doc, prefs, fullscreen });
    this.onChange = ({ settings: s }) => this.apply(s);
    this.onFullscreenChange = () => this.syncFromFullscreen();
    this.retry = () => this.enterFullscreen();
    bus.on('settings:changed', this.onChange);
    this.unsubscribe = fullscreen.subscribe(this.onFullscreenChange);
    this.apply(settings.snapshot());
  }

  apply(s) {
    const { doc, prefs } = this;
    prefs.colorblind = s.colorblind;
    prefs.reduceFlicker = s.reduceFlicker;
    const root = doc.documentElement;
    doc.body.classList.toggle('reduce-flicker', s.reduceFlicker);
    doc.body.classList.toggle('colorblind', s.colorblind);
    for (const [name, value] of Object.entries(DEUTERANOPIA_CSS)) {
      if (s.colorblind) root.style.setProperty(name, value);
      else root.style.removeProperty(name);
    }
    root.style.setProperty('--ui-scale', String(s.uiScale / 100));
    this.applyFullscreen(s.fullscreen);
  }

  applyFullscreen(wanted) {
    if (wanted === this.fullscreen.isActive()) return this.disarm();
    if (!wanted) return void this.fullscreen.exit()?.catch?.(() => {});
    this.enterFullscreen();
  }

  // Przeglądarka wymaga gestu użytkownika: przy odmowie ponawiamy po pierwszym kliknięciu / klawiszu.
  enterFullscreen() {
    const request = this.fullscreen.enter();
    if (!request?.then) return;
    request.then(
      () => this.disarm(),
      () => this.arm(),
    );
  }

  arm() {
    if (this.armed || !this.doc.addEventListener) return;
    this.armed = true;
    for (const type of ['pointerdown', 'keydown']) this.doc.addEventListener(type, this.retry);
  }

  disarm() {
    if (!this.armed) return;
    this.armed = false;
    for (const type of ['pointerdown', 'keydown']) this.doc.removeEventListener(type, this.retry);
  }

  // Wyjście z pełnego ekranu klawiszem systemowym (F11 / Esc) aktualizuje przełącznik.
  syncFromFullscreen() {
    this.settings.set('fullscreen', this.fullscreen.isActive());
  }

  destroy() {
    this.bus.off('settings:changed', this.onChange);
    this.unsubscribe();
    this.disarm();
  }
}
