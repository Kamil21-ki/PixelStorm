import { HEATMAP_UI } from '../../core/config.js';
import { analyzeHeat, heatColor } from '../../systems/heatmap.js';

// Warstwa ciepła na mapie miasta: półprzezroczyste plamy od chłodnych do gorących kolorów
// i pierścienie wokół najgorętszych obszarów (czerwony = martwa strefa kamer).
// Obliczenia robi czysty analyzeHeat; tu tylko rysunek i odświeżanie przy zmianie danych.
export class HeatOverlay {
  // below: obiekt, pod którym leży warstwa (ikony zgłoszeń zostają na wierzchu).
  constructor({ scene, below, map, cfg, getPoints, getCameras, onChange = () => {} }) {
    Object.assign(this, { map, cfg, getPoints, getCameras, onChange });
    this.gfx = scene.add.graphics().setVisible(false);
    scene.children.moveBelow(this.gfx, below);
    this.scope = null;
    this.key = '';
    this.analysis = null;
  }

  // scope: 'shift' | 'campaign' | null (wyłączona).
  setScope(scope) {
    this.scope = scope;
    this.key = '';
    this.gfx.setVisible(scope !== null);
    if (scope === null) this.gfx.clear();
    else this.sync();
  }

  sync() {
    if (!this.scope) return;
    const points = this.getPoints(this.scope);
    const cameras = this.getCameras();
    const key = `${this.scope}:${points.length}:${cameras.map((c) => `${c.version}${c.powered}`)}`;
    if (key === this.key) return;
    this.key = key;
    this.analysis = analyzeHeat({ points, map: this.map, cameras, cfg: this.cfg });
    this.draw();
    this.onChange(this.analysis);
  }

  draw() {
    const { grid, max, hotspots } = this.analysis;
    const ts = this.map.tileSize;
    const g = this.gfx.clear();
    if (max > 0) {
      grid.cells.forEach((v, i) => {
        const c = heatColor(v / max, HEATMAP_UI);
        if (!c) return;
        g.fillStyle(c.color, c.alpha);
        g.fillRect((i % grid.width) * ts, Math.floor(i / grid.width) * ts, ts, ts);
      });
    }
    for (const h of hotspots) {
      g.lineStyle(3, h.deadZone ? HEATMAP_UI.deadZoneColor : 0xffffff, 0.9);
      g.strokeCircle((h.x + 0.5) * ts, (h.y + 0.5) * ts, this.cfg.deadZoneRadiusTiles * ts);
    }
  }

  destroy() {
    this.gfx.destroy();
  }
}
