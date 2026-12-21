import { eventCode } from '../core/keybindings.js';
import { hotkeyAction } from './uiModel.js';

const TEXT_TARGETS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

// Skróty (domyślnie: Spacja - pauza, 1/2/3 - prędkość, Esc - zamknięcie panelu) z ustawień gracza.
// Wyłączone w minigrze (ma własną obsługę klawiszy). Mapa ciepła (H) żyje w scenie miasta.
export class Hotkeys {
  constructor({ bus, topBar, speeds, settings, closeTopmost }) {
    this.speeds = speeds;
    this.topBar = topBar;
    this.settings = settings;
    this.closeTopmost = closeTopmost;
    this.minigame = false;
    this.bus = bus;
    this.onDown = (e) => this.handle(e);
    this.onUp = (e) => {
      // Spacja na aktywnym przycisku nie może dodatkowo go "kliknąć".
      if (e.key === ' ' && !TEXT_TARGETS.has(e.target?.tagName)) e.preventDefault();
    };
    this.onStart = () => (this.minigame = true);
    this.onEnd = () => (this.minigame = false);
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
    bus.on('minigame:start', this.onStart);
    bus.on('minigame:end', this.onEnd);
  }

  handle(e) {
    if (this.minigame || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (TEXT_TARGETS.has(e.target?.tagName)) return;
    const action = hotkeyAction(eventCode(e), this.speeds, this.settings.bindings());
    if (!action || action.type === 'heatmap') return;
    e.preventDefault();
    if (action.type === 'pause') this.topBar.togglePause();
    else if (action.type === 'speed') this.topBar.setSpeed(action.scale);
    else this.closeTopmost();
  }

  destroy() {
    window.removeEventListener('keydown', this.onDown);
    window.removeEventListener('keyup', this.onUp);
    this.bus.off('minigame:start', this.onStart);
    this.bus.off('minigame:end', this.onEnd);
  }
}
