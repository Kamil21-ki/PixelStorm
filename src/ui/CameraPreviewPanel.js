import { CAMERA_PREVIEW, GAME_HEIGHT, GAME_WIDTH } from '../core/config.js';

// Ramki podglądów kamer (HTML nad canvasem). Obraz rysuje kamera Phasera
// w obszarze ramki; tu tylko obramowanie, etykieta "CAM 01" i przycisk zamknięcia.
export class CameraPreviewPanel {
  constructor({ canvas, parent = document.getElementById('game') }) {
    this.canvas = canvas;
    this.parent = parent;
    this.root = document.createElement('div');
    this.root.className = 'camera-previews';
    parent.append(this.root);
    this.frames = new Map(); // id -> { node, index }
  }

  // Prostokąt miejsca nr index w pikselach gry: od prawego dolnego rogu w górę.
  static slotRect(index) {
    const { width, height, margin, gap } = CAMERA_PREVIEW;
    return {
      x: GAME_WIDTH - margin - width,
      y: GAME_HEIGHT - margin - (index + 1) * height - index * gap,
      width,
      height,
    };
  }

  open(id, label, index, onClose) {
    const node = document.createElement('div');
    node.className = 'camera-frame';
    const tag = document.createElement('span');
    tag.className = 'camera-frame__label';
    tag.textContent = label;
    const live = document.createElement('span');
    live.className = 'camera-frame__live';
    live.textContent = 'NA ŻYWO';
    const close = document.createElement('button');
    close.className = 'camera-frame__close';
    close.textContent = '×';
    close.title = 'Zamknij podgląd';
    close.addEventListener('click', onClose);
    node.append(tag, live, close);
    this.root.append(node);
    this.frames.set(id, { node, index });
    this.layout();
  }

  close(id) {
    this.frames.get(id)?.node.remove();
    this.frames.delete(id);
  }

  // Ramki w układzie ekranu, z uwzględnieniem skalowania (FIT) i marginesów canvasu.
  layout() {
    const c = this.canvas.getBoundingClientRect();
    const p = this.parent.getBoundingClientRect();
    const sx = c.width / GAME_WIDTH;
    const sy = c.height / GAME_HEIGHT;
    for (const { node, index } of this.frames.values()) {
      const r = CameraPreviewPanel.slotRect(index);
      Object.assign(node.style, {
        left: `${c.left - p.left + r.x * sx}px`,
        top: `${c.top - p.top + r.y * sy}px`,
        width: `${r.width * sx}px`,
        height: `${r.height * sy}px`,
      });
    }
  }

  destroy() {
    this.root.remove();
    this.frames.clear();
  }
}
