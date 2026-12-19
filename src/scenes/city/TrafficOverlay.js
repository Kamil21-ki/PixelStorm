import { FONT_FAMILY, GREEN_WAVE_MESSAGES, MAP_COLORS, TRAFFIC_RENDER } from '../../core/config.js';
import { VEHICLE_STATES } from '../../entities/Vehicle.js';
import { LIGHT } from '../../world/TrafficLights.js';

const R = TRAFFIC_RENDER;
const C = MAP_COLORS;
const AXIS_A = 'A';
const AXIS_B = 'B';

// Sygnalizacja na mapie: znaczniki świateł (ramię poziome = oś A, pionowe = B),
// czerwona przerywana trasa jadących wozów z ETA, podświetlone skrzyżowania
// do kliknięcia i zielone ikony aktywnych fal.
export class TrafficOverlay {
  constructor({ scene, map, fleet, greenWave, bus }) {
    this.scene = scene;
    this.map = map;
    this.ts = map.tileSize;
    this.fleet = fleet;
    this.greenWave = greenWave;
    this.lights = greenWave.traffic.lights;
    this.bus = bus;
    this.routes = scene.add.graphics().setDepth(R.depth);
    this.signals = scene.add.graphics().setDepth(R.overlayDepth);
    this.etaLabels = new Map(); // unitId -> Text
    this.candidates = [];

    this.onActivated = (e) => this.toastWave(e);
    this.onRejected = ({ intersectionId, reason }) =>
      this.toast(intersectionId, GREEN_WAVE_MESSAGES[reason] ?? reason, C.routeLine);
    bus.on('greenwave:activated', this.onActivated);
    bus.on('greenwave:rejected', this.onRejected);
  }

  center(tile) {
    return { x: (tile.x + 0.5) * this.ts, y: (tile.y + 0.5) * this.ts };
  }

  // Id skrzyżowania do kliknięcia pod punktem świata albo null.
  intersectionAt(worldX, worldY) {
    const radius = R.hitRadiusTiles * this.ts;
    let best = null;
    let bestDist = radius;
    for (const c of this.candidates) {
      const p = this.center(this.lights.get(c.intersectionId).tile);
      const d = Math.hypot(p.x - worldX, p.y - worldY);
      if (d <= bestDist) {
        best = c.intersectionId;
        bestDist = d;
      }
    }
    return best;
  }

  sync(timeMs) {
    this.candidates = this.greenWave.candidates();
    this.drawRoutes();
    this.drawSignals(timeMs);
  }

  drawRoutes() {
    const g = this.routes;
    g.clear();
    const live = new Set();
    for (const v of this.fleet.vehicles) {
      if (v.state !== VEHICLE_STATES.EN_ROUTE || !v.nextTile) continue;
      live.add(v.id);
      const pts = [this.center(v.position), ...v.remainingPath().map((t) => this.center(t))];
      g.lineStyle(R.routeLineWidth, C.routeLine, R.routeAlpha);
      this.dashedLine(g, pts);
      this.updateEtaLabel(v);
    }
    for (const [id, label] of this.etaLabels) {
      if (live.has(id)) continue;
      label.destroy();
      this.etaLabels.delete(id);
    }
  }

  dashedLine(g, pts) {
    const dash = R.dashTiles * this.ts;
    const gap = R.gapTiles * this.ts;
    let draw = true;
    let left = dash;
    for (let i = 1; i < pts.length; i++) {
      let [ax, ay] = [pts[i - 1].x, pts[i - 1].y];
      const [bx, by] = [pts[i].x, pts[i].y];
      let seg = Math.hypot(bx - ax, by - ay);
      while (seg > 0) {
        const step = Math.min(left, seg);
        const nx = ax + ((bx - ax) / seg) * step;
        const ny = ay + ((by - ay) / seg) * step;
        if (draw) g.lineBetween(ax, ay, nx, ny);
        [ax, ay] = [nx, ny];
        seg -= step;
        left -= step;
        if (left <= 1e-6) {
          draw = !draw;
          left = draw ? dash : gap;
        }
      }
    }
  }

  updateEtaLabel(v) {
    let label = this.etaLabels.get(v.id);
    if (!label) {
      label = this.scene.add
        .text(0, 0, '', {
          fontFamily: FONT_FAMILY,
          fontSize: R.etaLabelFont,
          color: '#e6edf7',
          backgroundColor: '#0b0f1acc',
          padding: { x: 4, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(R.overlayDepth);
      this.etaLabels.set(v.id, label);
    }
    const p = this.center(v.position);
    label.setPosition(p.x, p.y + R.etaLabelOffsetPx);
    label.setText(`ETA ${Math.ceil(v.etaSec)} s`);
  }

  lightColor(state) {
    const names = {
      [LIGHT.GREEN]: 'green',
      [LIGHT.YELLOW]: 'yellow',
      [LIGHT.OFF]: 'off',
    };
    return C.trafficLight[names[state] ?? 'red'];
  }

  drawSignals(timeMs) {
    const g = this.signals;
    g.clear();
    const arm = R.armLengthTiles * this.ts;
    const width = R.armWidthTiles * this.ts;
    const candidateIds = new Set(this.candidates.map((c) => c.intersectionId));
    const pulse = 0.5 + 0.5 * Math.sin((timeMs / R.candidatePulseMs) * Math.PI * 2);
    for (const light of this.lights.lights.values()) {
      const c = this.center(light.tile);
      g.fillStyle(this.lightColor(light.lightFor(AXIS_A)), 1);
      g.fillRect(c.x - arm, c.y - width / 2, 2 * arm, width);
      g.fillStyle(this.lightColor(light.lightFor(AXIS_B)), 1);
      g.fillRect(c.x - width / 2, c.y - arm, width, 2 * arm);
      if (this.greenWave.isActive(light.id)) this.drawWaveIcon(g, c);
      else if (candidateIds.has(light.id)) {
        g.lineStyle(2, C.intersection, 0.4 + 0.6 * pulse);
        g.strokeCircle(c.x, c.y, R.candidateRingTiles * this.ts);
      }
    }
  }

  // Zielona ikona fali: wypełnione koło z obwódką i znakiem "fala" (trzy łuki → dwie linie).
  drawWaveIcon(g, c) {
    const r = R.waveIconRadiusTiles * this.ts;
    g.fillStyle(C.greenWave, 0.9);
    g.fillCircle(c.x, c.y - this.ts * 0.55, r);
    g.lineStyle(2, C.background, 1);
    g.strokeCircle(c.x, c.y - this.ts * 0.55, r);
    g.lineStyle(2, C.background, 1);
    const y = c.y - this.ts * 0.55;
    g.lineBetween(c.x - r * 0.5, y + r * 0.1, c.x - r * 0.1, y + r * 0.45);
    g.lineBetween(c.x - r * 0.1, y + r * 0.45, c.x + r * 0.55, y - r * 0.45);
  }

  toastWave({ intersectionId, etaBeforeSec, etaAfterSec }) {
    const gain = Math.round(etaBeforeSec - etaAfterSec);
    this.toast(intersectionId, gain > 0 ? `Zielona Fala: -${gain} s` : 'Zielona Fala', C.greenWave);
  }

  toast(intersectionId, text, color) {
    const light = this.lights.get(intersectionId);
    if (!light) return;
    const p = this.center(light.tile);
    const label = this.scene.add
      .text(p.x, p.y - this.ts, text, {
        fontFamily: FONT_FAMILY,
        fontSize: R.etaLabelFont,
        color: `#${color.toString(16).padStart(6, '0')}`,
        backgroundColor: '#0b0f1acc',
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(R.overlayDepth);
    this.scene.tweens.add({
      targets: label,
      y: label.y - R.toastRisePx,
      alpha: 0,
      duration: R.toastMs,
      onComplete: () => label.destroy(),
    });
  }

  destroy() {
    this.bus.off('greenwave:activated', this.onActivated);
    this.bus.off('greenwave:rejected', this.onRejected);
    this.routes.destroy();
    this.signals.destroy();
    for (const label of this.etaLabels.values()) label.destroy();
    this.etaLabels.clear();
  }
}
