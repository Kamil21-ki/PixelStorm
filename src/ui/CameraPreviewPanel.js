import { GAME_WIDTH } from '../core/config.js';
import { el } from './dom.js';

// Miejsca na podglądy kamer w prawej kolumnie (HTML). Obraz rysuje kamera Phasera
// w prostokącie miejsca (slotRect, w pikselach gry); tu: obramowanie, etykieta,
// "NA ŻYWO" i przycisk zamknięcia. Puste miejsce pokazuje podpowiedź.
export class CameraPreviewPanel {
  constructor({ canvas, parent, slots }) {
    this.canvas = canvas;
    this.root = el('section', 'camera-slots');
    this.root.setAttribute('aria-label', 'Podglądy kamer AI');
    this.root.append(el('h2', 'panel-title', 'Kamery AI'));
    this.slots = Array.from({ length: slots }, (_, i) => this.createSlot(i));
    this.root.append(...this.slots.map((s) => s.node));
    parent.append(this.root);
    this.frames = new Map(); // id -> { index, onClose }
    this.onLayout = () => {};
  }

  createSlot(index) {
    const node = el('div', 'camera-slot is-empty');
    const view = el('div', 'camera-slot__view');
    const hint = el(
      'span',
      'camera-slot__hint',
      `Wolny podgląd ${index + 1}\nKliknij kamerę na mapie`,
    );
    const tag = el('span', 'camera-frame__label');
    const live = el('span', 'camera-frame__live', '● NA ŻYWO');
    const close = el('button', 'camera-frame__close', '×');
    close.type = 'button';
    close.title = 'Zamknij podgląd';
    close.setAttribute('aria-label', 'Zamknij podgląd kamery');
    view.append(hint, live);
    node.append(tag, close, view);
    return { node, view, tag, close };
  }

  // Prostokąt miejsca nr index w pikselach gry (wg bieżącego skalowania canvasu).
  slotRect(index) {
    const c = this.canvas.getBoundingClientRect();
    const r = this.slots[index].view.getBoundingClientRect();
    const s = c.width / GAME_WIDTH;
    return {
      x: Math.round((r.left - c.left) / s),
      y: Math.round((r.top - c.top) / s),
      width: Math.max(1, Math.round(r.width / s)),
      height: Math.max(1, Math.round(r.height / s)),
    };
  }

  get size() {
    return this.slots.length;
  }

  open(id, label, index, onClose) {
    const slot = this.slots[index];
    slot.tag.textContent = label;
    slot.node.classList.remove('is-empty');
    slot.close.onclick = onClose;
    this.frames.set(id, { index, onClose });
  }

  close(id) {
    const frame = this.frames.get(id);
    if (!frame) return;
    const slot = this.slots[frame.index];
    slot.node.classList.add('is-empty');
    slot.close.onclick = null;
    this.frames.delete(id);
  }

  // Zamyka ostatnio otwarty podgląd (Esc); true, gdy coś zamknięto.
  closeLast() {
    const last = [...this.frames.values()].pop();
    if (!last) return false;
    last.onClose();
    return true;
  }

  layout() {
    this.onLayout();
  }

  destroy() {
    this.root.remove();
    this.frames.clear();
  }
}
