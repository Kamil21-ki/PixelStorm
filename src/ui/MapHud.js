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
    this.root.append(this.district, this.debug);
    parent.append(this.root);
    this.setDistrict(null);
  }

  setDistrict(district) {
    this.district.textContent = district ? district.name : 'Poza dzielnicą';
    this.district.classList.toggle('is-empty', !district);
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
