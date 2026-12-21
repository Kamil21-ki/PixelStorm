import { GAME_WIDTH, HUD_UI } from '../core/config.js';
import { uiZoom } from './dom.js';

// Układ sceny: prawa kolumna HTML leży nad prawym brzegiem canvasu, a mapa Phasera
// dostaje resztę (viewport w pikselach gry). Przelicza się przy każdej zmianie rozmiaru.
export class StageLayout {
  constructor({ canvas, stage, column, bus }) {
    this.canvas = canvas;
    this.stage = stage;
    this.column = column;
    this.bus = bus;
    this.onChange = () => {};
    this.update = () => {
      this.apply();
      this.onChange(this.mapViewport());
      bus.emit('ui:layout', this.mapViewport());
    };
    this.observer = new ResizeObserver(this.update);
    this.observer.observe(canvas);
    this.observer.observe(stage);
    window.addEventListener('resize', this.update);
    this.apply();
  }

  columnWidth(canvasRect) {
    const { minPx, maxPx, vw, maxCanvasShare } = HUD_UI.rightColumn;
    const want = Math.min(maxPx, Math.max(minPx, window.innerWidth * vw));
    return Math.round(Math.min(want, canvasRect.width * maxCanvasShare));
  }

  apply() {
    const c = this.canvas.getBoundingClientRect();
    const s = this.stage.getBoundingClientRect();
    const w = this.columnWidth(c); // piksele ekranu
    const z = uiZoom();
    Object.assign(this.column.style, {
      top: `${(c.top - s.top) / z}px`,
      height: `${c.height / z}px`,
      width: `${w / z}px`,
      left: `${(c.right - s.left - w) / z}px`,
    });
    this.columnPx = w;
  }

  // Obszar mapy w pikselach gry: canvas bez prawej kolumny.
  mapViewport() {
    const c = this.canvas.getBoundingClientRect();
    const scale = c.width / GAME_WIDTH || 1;
    const width = Math.max(1, Math.round((c.width - this.columnPx) / scale));
    return { x: 0, y: 0, width, height: Math.round(c.height / scale) };
  }

  destroy() {
    this.observer.disconnect();
    window.removeEventListener('resize', this.update);
  }
}
