// Nakładka HTML nad mapą: nazwa dzielnicy pod kursorem i panel debug.
export class MapHud {
  constructor(parent = document.getElementById('game')) {
    this.root = document.createElement('div');
    this.root.className = 'map-hud';
    this.district = document.createElement('div');
    this.district.className = 'map-hud__district';
    this.debug = document.createElement('pre');
    this.debug.className = 'map-hud__debug';
    this.debug.hidden = true;
    this.heat = document.createElement('div');
    this.heat.className = 'map-hud__heat';
    this.heat.hidden = true;
    this.root.append(this.district, this.heat, this.debug);
    parent.append(this.root);
    this.setDistrict(null);
  }

  setDistrict(district) {
    this.district.textContent = district ? district.name : 'Poza dzielnicą';
    this.district.classList.toggle('is-empty', !district);
  }

  // Legenda mapy cieplnej; info === null ukrywa ją.
  // info: { title, cold, hot, gradient (CSS), summary }
  setHeat(info) {
    this.heat.hidden = info === null;
    if (info === null) return;
    const el = (tag, cls, text) => {
      const node = document.createElement(tag);
      node.className = cls;
      node.textContent = text ?? '';
      return node;
    };
    const bar = el('div', 'map-hud__heat-bar');
    bar.style.background = info.gradient;
    const scale = el('div', 'map-hud__heat-scale');
    scale.append(el('span', '', info.cold), el('span', '', info.hot));
    this.heat.replaceChildren(
      el('div', 'map-hud__heat-title', info.title),
      bar,
      scale,
      el('div', 'map-hud__heat-note', info.summary),
    );
  }

  setDebugVisible(visible) {
    this.debug.hidden = !visible;
  }

  setDebugText(text) {
    this.debug.textContent = text;
  }

  destroy() {
    this.root.remove();
  }
}
