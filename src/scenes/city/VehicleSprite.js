import Phaser from 'phaser';
import {
  BEACON_GLOW,
  FONT_FAMILY,
  ICON_PALETTE,
  MAP_COLORS,
  VEHICLE_RENDER,
} from '../../core/config.js';
import { displayPrefs } from '../../core/palettes.js';
import { UNIT_STATUS } from '../../ui/uiModel.js';
import { assets } from '../../core/Assets.js';
import { VEHICLE_STATES } from '../../entities/Vehicle.js';

const BEACON_STATES = new Set([
  VEHICLE_STATES.DISPATCHED,
  VEHICLE_STATES.EN_ROUTE,
  VEHICLE_STATES.ON_SCENE,
  VEHICLE_STATES.TRANSPORTING,
]);
const [RED, BLUE] = [ICON_PALETTE['signal.red'], ICON_PALETTE['signal.blue']];

// Wóz: sprite z manifestu (klucze unit.<służba>.off/a/b; bez pliku - placeholder),
// przodem na wschód, obracany razem z kontenerem. Migające światła to klatki a/b
// plus pulsująca poświata w kolorze aktualnego sygnału (czerwony / niebieski).
export class VehicleSprite {
  constructor(scene, vehicle, tileSize) {
    this.scene = scene;
    this.vehicle = vehicle;
    this.tileSize = tileSize;
    this.rotation = vehicle.heading;
    this.selected = false;
    this.boost = 1;
    this.spriteKey = `unit.${vehicle.service}`;
    this.frameKey = `${this.spriteKey}.off`;

    this.glow = assets
      .image(scene, 'fx.glow', tileSize)
      .setDisplaySize(BEACON_GLOW.tiles * tileSize, BEACON_GLOW.tiles * tileSize)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
    this.body = assets.image(scene, this.frameKey, tileSize);

    const len = this.body.displayWidth;
    const wid = this.body.displayHeight;
    this.outline = scene.add.graphics();
    this.outline.lineStyle(2, MAP_COLORS.vehicleSelected, 1);
    this.outline.strokeRect(-len / 2 - 2, -wid / 2 - 2, len + 4, wid + 4);
    this.outline.setVisible(false);

    this.tag = scene.add
      .text(0, 0, '', {
        fontFamily: FONT_FAMILY,
        fontSize: `${VEHICLE_RENDER.stateLabelFontPx}px`,
        fontStyle: 'bold',
        color: '#0b0f1a',
        backgroundColor: '#e6edf7',
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5)
      .setVisible(false);
    this.container = scene.add.container(0, 0, [this.glow, this.outline, this.body, this.tag]);
    this.sync(0, 0);
  }

  setSelected(selected) {
    this.selected = selected;
    this.outline.setVisible(selected);
  }

  // Powiększenie przy oddalonej mapie (czytelność przy 50% zoomu).
  setBoost(boost) {
    if (boost === this.boost) return;
    this.boost = boost;
    this.container.setScale(boost);
  }

  // Najkrótszy obrót do kierunku pojazdu, wygładzony w czasie rzeczywistym.
  sync(timeMs, deltaMs) {
    const v = this.vehicle;
    const ts = this.tileSize;
    this.container.setPosition((v.position.x + 0.5) * ts, (v.position.y + 0.5) * ts);
    const diff = Phaser.Math.Angle.Wrap(v.heading - this.rotation);
    const t = Math.min(1, (VEHICLE_RENDER.turnRate * deltaMs) / 1000);
    this.rotation = deltaMs > 0 ? this.rotation + diff * t : v.heading;
    this.container.setRotation(this.rotation);
    this.drawBeacon(timeMs);
    this.drawTag();
  }

  // Podpis stanu wozu (tryb dla zaburzeń widzenia barw); tekst nie obraca się z wozem.
  drawTag() {
    const show = displayPrefs.colorblind;
    this.tag.setVisible(show);
    if (!show) return;
    const text = UNIT_STATUS[this.vehicle.state]?.label ?? this.vehicle.state;
    if (this.tag.text !== text) this.tag.setText(text);
    const d = VEHICLE_RENDER.stateLabelOffsetPx;
    this.tag.setRotation(-this.rotation);
    this.tag.setPosition(-d * Math.sin(this.rotation), -d * Math.cos(this.rotation));
  }

  drawBeacon(timeMs) {
    const active = BEACON_STATES.has(this.vehicle.state);
    const steady = displayPrefs.reduceFlicker; // bez migania: światła świecą ciągle
    const phase = steady ? 1 : Math.floor(timeMs / VEHICLE_RENDER.beaconBlinkMs) % 2;
    const frameKey = `${this.spriteKey}.${active ? (phase ? 'a' : 'b') : 'off'}`;
    if (frameKey !== this.frameKey) {
      this.frameKey = frameKey;
      assets.apply(this.scene, this.body, frameKey, this.tileSize);
    }
    this.glow.setVisible(active);
    if (!active) return;
    // Każdy kolor błyska: zero na granicy fazy, maksimum w jej połowie.
    const pulse = steady
      ? 0.5
      : Math.abs(Math.sin((Math.PI * timeMs) / VEHICLE_RENDER.beaconBlinkMs));
    this.glow.setTint(phase ? RED : BLUE);
    this.glow.setAlpha(
      BEACON_GLOW.minAlpha + (BEACON_GLOW.maxAlpha - BEACON_GLOW.minAlpha) * pulse,
    );
  }

  destroy() {
    this.container.destroy();
  }
}
