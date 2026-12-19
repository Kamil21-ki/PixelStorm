import { FX_LAYERS } from '../../core/config.js';

// Tryb dyspozytorski/nocny jako filtr mapy: ciemna nakładka tłumi teren i budynki,
// a ikony (zgłoszenia, wozy, kamery, bazy) leżą ponad nią i zachowują pełny kontrast.
// Nakładkę wstawia się w stosie rysowania tuż po terenie (patrz CityMapRenderer.onBaseDrawn).
export class DispatcherFilter {
  constructor(scene, bounds) {
    const { color, alpha } = FX_LAYERS.dispatcherOverlay;
    this.overlay = scene.add
      .rectangle(bounds.x, bounds.y, bounds.width, bounds.height, color, alpha)
      .setOrigin(0)
      .setVisible(false);
  }

  setEnabled(on) {
    this.overlay.setVisible(on);
  }

  destroy() {
    this.overlay.destroy();
  }
}
