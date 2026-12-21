import Phaser from 'phaser';
import { FONT_FAMILY, INCIDENT_RENDER, SEVERITY_BADGE, severityColor } from '../../core/config.js';
import { displayPrefs } from '../../core/palettes.js';
import { assets } from '../../core/Assets.js';
import { INCIDENT_STATES, LOCATION_ACCURACY } from '../../entities/Incident.js';

const toColor = (css) => Phaser.Display.Color.HexStringToColor(css).color;
const PULSING = new Set([INCIDENT_STATES.REPORTED, INCIDENT_STATES.DETECTED]);

// Ikona zgłoszenia: pinezka wg typu (pożar / kolizja / zagrożenie - różne piktogramy)
// tonowana kolorem powagi + odznaka z cyfrą powagi 1-5 (czytelna bez rozróżniania barw);
// dla lokalizacji przybliżonej półprzezroczysty obszar poszukiwań.
export class IncidentMarker {
  constructor(scene, layer, incident, tileSize) {
    this.scene = scene;
    this.incident = incident;
    this.tileSize = tileSize;
    this.boost = 1;
    this.color = toColor(severityColor(incident.severity));
    this.area = scene.add.graphics();
    this.outline = scene.add.graphics();
    // Czubek pinezki (punkt zaczepienia) = pozycja zgłoszenia.
    this.pin = assets.image(scene, `icon.pin.${incident.type}`, tileSize);
    this.badge = assets.image(scene, this.badgeKey(incident.severity), tileSize);
    this.badge.setPosition(
      SEVERITY_BADGE.offsetX * this.pin.displayWidth,
      SEVERITY_BADGE.offsetY * this.pin.displayHeight,
    );
    this.stateLabel = scene.add
      .text(0, INCIDENT_RENDER.stateLabelOffsetPx, '', {
        fontFamily: FONT_FAMILY,
        fontSize: `${INCIDENT_RENDER.stateLabelFontPx}px`,
        fontStyle: 'bold',
        color: '#0b0f1a',
        backgroundColor: '#e6edf7',
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5, 0)
      .setVisible(false);
    this.iconBox = scene.add.container(0, 0, [this.outline, this.pin, this.badge, this.stateLabel]);
    layer.add([this.area, this.iconBox]);
    this.drawIcon();
    this.accuracy = null;
    this.setSelected(false);
    this.sync(0);
  }

  badgeKey(severity) {
    return `icon.severity.${Math.min(5, Math.max(1, severity))}`;
  }

  // Środek znanej pozycji w pikselach świata.
  get worldPosition() {
    const p = this.incident.knownPosition;
    return { x: (p.x + 0.5) * this.tileSize, y: (p.y + 0.5) * this.tileSize };
  }

  // Środek główki pinezki względem punktu zgłoszenia (do obrysu zaznaczenia i trafiania).
  get headOffsetY() {
    return -0.55 * this.pin.displayHeight * this.boost;
  }

  drawIcon() {
    this.pin.setTint(this.color);
    assets.apply(this.scene, this.badge, this.badgeKey(this.incident.severity), this.tileSize);
    this.badge.setPosition(
      SEVERITY_BADGE.offsetX * this.pin.displayWidth,
      SEVERITY_BADGE.offsetY * this.pin.displayHeight,
    );
    const head = -0.64 * this.pin.displayHeight;
    this.outline.clear();
    this.outline.lineStyle(2, INCIDENT_RENDER.selectedColor, 1);
    this.outline.strokeCircle(0, head, 0.53 * this.pin.displayHeight);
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

  // Powiększenie przy oddalonej mapie (czytelność przy 50% zoomu).
  setBoost(boost) {
    this.boost = boost;
  }

  hitTest(worldX, worldY) {
    const { x, y } = this.worldPosition;
    return (
      Math.hypot(worldX - x, worldY - (y + this.headOffsetY)) <=
      INCIDENT_RENDER.hitRadiusTiles * this.tileSize * this.boost
    );
  }

  sync(timeMs) {
    const colorblind = displayPrefs.colorblind;
    if (this.severity !== this.incident.severity || this.colorblind !== colorblind) {
      this.severity = this.incident.severity; // eskalacja lub zmiana palety zmienia kolor
      this.colorblind = colorblind;
      this.color = toColor(severityColor(this.severity));
      this.drawIcon();
      this.drawArea();
    }
    if (this.accuracy !== this.incident.accuracy) this.drawArea();
    const { x, y } = this.worldPosition;
    this.iconBox.setPosition(x, y);
    this.syncStateLabel(colorblind);
    const pulse =
      PULSING.has(this.incident.state) && !displayPrefs.reduceFlicker
        ? 1 +
          INCIDENT_RENDER.pulseScale *
            Math.abs(Math.sin((Math.PI * timeMs) / INCIDENT_RENDER.pulseMs))
        : 1;
    this.iconBox.setScale(pulse * this.boost);
  }

  // Podpis stanu tylko w trybie dla zaburzeń widzenia barw.
  syncStateLabel(visible) {
    this.stateLabel.setVisible(visible);
    if (!visible || this.labelState === this.incident.state) return;
    this.labelState = this.incident.state;
    this.stateLabel.setText(INCIDENT_RENDER.stateLabels[this.incident.state] ?? '');
  }

  destroy() {
    this.area.destroy();
    this.iconBox.destroy();
  }
}
