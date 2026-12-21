import { TUTORIAL_UI } from '../core/config.js';
import { button, el } from './dom.js';
import { padRect, placeBubble } from './tutorialModel.js';

// Nakładka samouczka: półprzezroczyste tło z podświetleniem elementu i dymek z tekstem.
// Tło nie przechwytuje myszy (klik przechodzi do podświetlonego elementu); klikalny jest
// tylko dymek. Stan dostaje z zdarzeń tutorial:*, żądania wysyła tutorial:*-request.
export class TutorialOverlay {
  constructor({ bus, parent = document.body }) {
    this.bus = bus;
    this.step = null;
    this.resolveMapTarget = null; // (nazwa) => prostokąt w pikselach okna albo null
    this.lastLayout = '';
    this.frame = 0;
    this.inMinigame = false;

    this.root = el('div', 'tutorial');
    this.root.hidden = true;
    this.spot = el('div', 'tutorial__spot');
    this.bubble = el('section', 'tutorial__bubble');
    this.bubble.setAttribute('role', 'dialog');
    this.bubble.setAttribute('aria-label', 'Samouczek');
    this.counter = el('p', 'tutorial__counter');
    this.text = el('p', 'tutorial__text');
    this.text.setAttribute('aria-live', 'polite');
    this.continueBtn = button('Rozumiem', 'btn tutorial__continue', () =>
      bus.emit('tutorial:continue-request', {}),
    );
    this.skipBtn = button('Pomiń samouczek', 'btn tutorial__skip', () =>
      bus.emit('tutorial:skip-request', {}),
    );
    const actions = el('div', 'tutorial__actions');
    actions.append(this.continueBtn, this.skipBtn);
    this.bubble.append(this.counter, this.text, actions);
    this.root.append(this.spot, this.bubble);
    parent.append(this.root);

    this.handlers = [
      ['tutorial:step', (s) => this.show(s)],
      ['tutorial:finished', () => this.hide()],
      ['minigame:start', () => this.setMinigame(true)],
      ['minigame:end', () => this.setMinigame(false)],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
    this.tick = () => this.layout();
  }

  // Scena miasta podaje, gdzie na ekranie jest cel z mapy (kamera, skrzyżowanie, zgłoszenie).
  setMapResolver(fn) {
    this.resolveMapTarget = fn;
  }

  setMinigame(on) {
    this.inMinigame = on;
    this.refreshVisibility();
  }

  show(step) {
    this.step = step;
    this.counter.textContent = `Krok ${step.index + 1} z ${step.total}`;
    this.text.textContent = step.text;
    this.continueBtn.hidden = !step.button;
    if (step.button) this.continueBtn.textContent = step.button;
    this.bubble.dataset.phase = step.phase;
    this.lastLayout = '';
    this.refreshVisibility();
    if (step.button && !this.root.hidden) this.continueBtn.focus({ preventScroll: true });
  }

  hide() {
    this.step = null;
    this.refreshVisibility();
  }

  refreshVisibility() {
    const visible = this.step !== null && this.step.phase !== 'waiting' && !this.inMinigame;
    this.root.hidden = !visible;
    cancelAnimationFrame(this.frame);
    if (visible) this.layout();
  }

  // Cel w pikselach okna: najpierw element mapy, potem selektor CSS; null = sam dymek w rogu.
  measureTarget() {
    const { mapTarget, highlight } = this.step;
    if (mapTarget && this.resolveMapTarget) {
      const rect = this.resolveMapTarget(mapTarget);
      if (rect) return rect;
    }
    const node = highlight ? document.querySelector(highlight) : null;
    const r = node?.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) return null;
    return padRect(r, TUTORIAL_UI.highlightPadPx);
  }

  // Co klatkę: cel mapy rusza się razem z kamerą, panele zmieniają rozmiar z oknem.
  layout() {
    if (!this.step || this.root.hidden) return;
    const target = this.measureTarget();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const size = { width: this.bubble.offsetWidth, height: this.bubble.offsetHeight };
    const key = JSON.stringify([target, viewport, size]);
    if (key !== this.lastLayout) {
      this.lastLayout = key;
      this.applyLayout(target, size, viewport);
    }
    this.frame = requestAnimationFrame(this.tick);
  }

  applyLayout(target, size, viewport) {
    this.spot.hidden = target === null;
    if (target) {
      Object.assign(this.spot.style, {
        left: `${target.left}px`,
        top: `${target.top}px`,
        width: `${target.width}px`,
        height: `${target.height}px`,
      });
    }
    const pos = placeBubble({
      target,
      size,
      viewport,
      anchor: this.step.anchor,
      gap: TUTORIAL_UI.bubbleGapPx,
      margin: TUTORIAL_UI.viewportMarginPx,
    });
    this.bubble.style.left = `${pos.left}px`;
    this.bubble.style.top = `${pos.top}px`;
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
    this.root.remove();
  }
}
