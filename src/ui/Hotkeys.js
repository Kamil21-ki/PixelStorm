import { hotkeyAction } from './uiModel.js';

const TEXT_TARGETS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

// Skróty: Spacja - pauza, 1/2/3 - prędkość, Esc - zamknięcie panelu.
// Wyłączone w minigrze (ma własną obsługę klawiszy).
export class Hotkeys {
  constructor({ bus, topBar, speeds, closeTopmost }) {
    this.speeds = speeds;
    this.topBar = topBar;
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
    const action = hotkeyAction(e.key, this.speeds);
    if (!action) return;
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
