import Phaser from 'phaser';
import { CIVILIAN_RENDER } from '../../core/config.js';
import { assets } from '../../core/Assets.js';

// Rysuje auta cywilne z puli CivilianTraffic: sprite'y z manifestu (civ.car.1..N, bez pliku -
// placeholder), obrót wygładzony, prawy pas oraz zjazd do krawędzi przed wozem na sygnałach.
// Sprite'y tworzone są leniwie i tylko dla aut, które kiedykolwiek ruszyły (koszt = max aktywnych).
export class CivilianTrafficRenderer {
  constructor({ scene, layer, civilian, tileSize }) {
    Object.assign(this, { scene, layer, civilian, tileSize });
    this.sprites = []; // indeks = id auta z puli
    this.angles = [];
    this.serials = [];
  }

  sprite(car) {
    let s = this.sprites[car.id];
    if (!s) {
      s = assets.image(this.scene, `civ.car.${car.style + 1}`, this.tileSize);
      this.layer.add(s);
      this.sprites[car.id] = s;
    }
    return s;
  }

  sync(deltaMs) {
    const { civilian, tileSize: ts } = this;
    const cfg = civilian.cfg;
    const turn = Math.min(1, (CIVILIAN_RENDER.turnRate * deltaMs) / 1000);
    const visible = new Set();
    for (const car of civilian.cars) {
      const s = this.sprite(car);
      visible.add(car.id);
      if (this.serials[car.id] !== car.serial) {
        // Obiekt z puli dostał nowe auto: właściwy kolor i bez obrotu od poprzedniego.
        this.serials[car.id] = car.serial;
        assets.apply(this.scene, s, `civ.car.${car.style + 1}`, ts);
        this.angles[car.id] = car.heading;
      }
      const prev = this.angles[car.id] ?? car.heading;
      const diff = Phaser.Math.Angle.Wrap(car.heading - prev);
      const angle = deltaMs > 0 ? prev + diff * turn : car.heading;
      this.angles[car.id] = angle;
      // Prawy pas (w układzie ekranu prawa strona jazdy to (-sin, cos)) + zjazd na bok.
      const side = (cfg.laneOffsetTiles + car.pull * cfg.yield.pullOverTiles) * ts;
      s.setPosition(
        (car.x + 0.5) * ts - Math.sin(angle) * side,
        (car.y + 0.5) * ts + Math.cos(angle) * side,
      );
      s.setRotation(angle);
      s.setAlpha(car.waitingAtLight ? CIVILIAN_RENDER.waitAlpha : 1);
      s.setVisible(true);
    }
    this.sprites.forEach((s, id) => {
      if (s && !visible.has(id)) s.setVisible(false);
    });
  }

  destroy() {
    for (const s of this.sprites) s?.destroy();
    this.sprites = [];
  }
}
