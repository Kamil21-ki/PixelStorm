// Przełączane warstwy efektów wizualnych (czysty stan, bez Phasera):
// deszcz, mgła i tryb dyspozytorski/nocny mapy. Renderery nasłuchują `fx:changed`.
export const FX_LAYER_NAMES = ['rain', 'fog', 'dispatcher'];

export class FxLayers {
  constructor({ bus, initial = {} }) {
    this.bus = bus;
    this.state = Object.fromEntries(FX_LAYER_NAMES.map((n) => [n, initial[n] === true]));
    this.onToggle = ({ layer, on }) => this.set(layer, on ?? !this.state[layer]);
    bus.on('fx:toggle', this.onToggle);
  }

  isOn(layer) {
    return this.state[layer] === true;
  }

  // Zwraca true, gdy stan się zmienił. Nieznana warstwa jest ignorowana.
  set(layer, on) {
    if (!FX_LAYER_NAMES.includes(layer) || this.state[layer] === Boolean(on)) return false;
    this.state[layer] = Boolean(on);
    this.bus.emit('fx:changed', { layer, on: this.state[layer], state: { ...this.state } });
    return true;
  }

  toggle(layer) {
    return this.set(layer, !this.state[layer]);
  }

  destroy() {
    this.bus.off('fx:toggle', this.onToggle);
  }
}
