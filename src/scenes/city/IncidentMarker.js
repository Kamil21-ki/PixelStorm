import Phaser from 'phaser';
import { INCIDENT_RENDER, severityColor } from '../../core/config.js';
import { INCIDENT_STATES, LOCATION_ACCURACY } from '../../entities/Incident.js';
import { ATLAS_KEY, hasFrame } from './atlas.js';

const toColor = (css) => Phaser.Display.Color.HexStringToColor(css).color;
const PULSING = new Set([INCIDENT_STATES.REPORTED, INCIDENT_STATES.DETECTED]);

// Placeholder ikony zgłoszenia: kształt wg typu (pożar - trójkąt, kolizja -
// romb, zagrożenie - kwadrat) w kolorze powagi; dla lokalizacji przybliżonej
// półprzezroczysty obszar poszukiwań.
export class IncidentMarker {
  constructor(scene, layer, incident, tileSize) {
    this.incident = incident;
    this.tileSize = tileSize;
    this.color = toColor(severityColor(incident.severity));
    this.area = scene.add.graphics();
    this.icon = scene.add.graphics();
    this.outline = scene.add.graphics();
    const frame = `icon.pin.${incident.type}`;
    this.pinScale = tileSize / 32;
    // Pinezka z atlasu (czubek = pozycja zgłoszenia), tonowana kolorem powagi.
    this.pin = hasFrame(scene, frame)
      ? scene.add.image(0, 0, ATLAS_KEY, frame).setOrigin(0.5, 1).setScale(this.pinScale)
      : null;
    this.iconBox = scene.add.container(0, 0, [
      this.outline,
      this.icon,
      ...(this.pin ? [this.pin] : []),
    ]);
    layer.add([this.area, this.iconBox]);
    this.drawIcon();
    this.accuracy = null;
    this.setSelected(false);
    this.sync(0);
  }

  // Środek znanej pozycji w pikselach świata.
  get worldPosition() {
    const p = this.incident.knownPosition;
    return { x: (p.x + 0.5) * this.tileSize, y: (p.y + 0.5) * this.tileSize };
  }

  drawShape(g, half) {
    const type = this.incident.type;
    if (type === 'fire') g.fillTriangle(0, -half, half, half, -half, half);
    else if (type === 'collision') {
      g.fillPoints([
        { x: 0, y: -half },
        { x: half, y: 0 },
        { x: 0, y: half },
        { x: -half, y: 0 },
      ]);
    } else g.fillRect(-half * 0.8, -half * 0.8, half * 1.6, half * 1.6);
  }

  drawIcon() {
    if (this.pin) {
      this.pin.setTint(this.color);
      this.icon.clear();
      this.outline.clear();
      this.outline.lineStyle(2, INCIDENT_RENDER.selectedColor, 1);
      this.outline.strokeCircle(0, -23 * this.pinScale, 19 * this.pinScale);
      return;
    }
    const half = (INCIDENT_RENDER.markerTiles * this.tileSize) / 2;
    this.icon.clear();
    this.icon.fillStyle(INCIDENT_RENDER.edgeColor, 1);
    this.drawShape(this.icon, half + 2);
    this.icon.fillStyle(this.color, 1);
    this.drawShape(this.icon, half);
    this.outline.clear();
    this.outline.fillStyle(INCIDENT_RENDER.selectedColor, 1);
    this.drawShape(this.outline, half + 5);
  }

  drawArea() {
    const inc = this.incident;
    this.area.clear();
    this.accuracy = inc.accuracy;
    if (inc.accuracy !== LOCATION_ACCURACY.APPROXIMATE) return;
    const { x, y } = this.worldPosition;
    const r = (inc.radiusTiles + 0.5) * this.tileSize;
    this.area.fillStyle(this.color, INCIDENT_RENDER.areaFillAlpha);
    this.area.fillCircle(x, y, r);
    this.area.lineStyle(1, this.color, INCIDENT_RENDER.areaBorderAlpha);
    this.area.strokeCircle(x, y, r);
  }

  setSelected(selected) {
    this.outline.setVisible(selected);
  }

  hitTest(worldX, worldY) {
    const { x, y } = this.worldPosition;
    const cy = this.pin ? y - 14 * this.pinScale : y; // główka pinezki jest nad punktem
    return Math.hypot(worldX - x, worldY - cy) <= INCIDENT_RENDER.hitRadiusTiles * this.tileSize;
  }

  sync(timeMs) {
    if (this.severity !== this.incident.severity) {
      this.severity = this.incident.severity; // eskalacja zmienia kolor
      this.color = toColor(severityColor(this.severity));
      this.drawIcon();
      this.drawArea();
    }
    if (this.accuracy !== this.incident.accuracy) this.drawArea();
    const { x, y } = this.worldPosition;
    this.iconBox.setPosition(x, y);
    const pulse = PULSING.has(this.incident.state)
      ? 1 +
        INCIDENT_RENDER.pulseScale *
          Math.abs(Math.sin((Math.PI * timeMs) / INCIDENT_RENDER.pulseMs))
      : 1;
    this.iconBox.setScale(pulse);
  }

  destroy() {
    this.area.destroy();
    this.iconBox.destroy();
  }
}
