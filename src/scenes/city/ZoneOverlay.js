import { ZONE_RENDER as Z } from '../../core/config.js';
import { activePalette, displayPrefs } from '../../core/palettes.js';

// Strefy przemysłowe i tunele na mapie: obrys, martwa strefa łączności, czujniki IoT,
// przekaźniki i (po odblokowaniu LPR) wykryte pojazdy z śladem. Tylko rysunek - logika
// w SensorSystem / CommsSystem / LprSystem.
export class ZoneOverlay {
  constructor({ scene, layer, zones, sensors, comms, lpr, tileSize }) {
    Object.assign(this, { scene, zones, sensors, comms, lpr, ts: tileSize });
    this.g = scene.add.graphics();
    layer.add(this.g);
    this.labels = zones.zones.map((z) => {
      const t = scene.add
        .text((z.rect.x + z.rect.w / 2) * tileSize, (z.rect.y - 0.15) * tileSize, z.name, {
          fontSize: '11px',
          color: '#ffffff',
          backgroundColor: '#00000080',
        })
        .setOrigin(0.5, 1);
      layer.add(t);
      return t;
    });
    this.destroy = () => {
      this.g.destroy();
      for (const t of this.labels) t.destroy();
    };
  }

  center(tile) {
    return { x: (tile.x + 0.5) * this.ts, y: (tile.y + 0.5) * this.ts };
  }

  sync(time) {
    const { g, ts } = this;
    const palette = activePalette();
    const pulse = displayPrefs.reduceFlicker
      ? 1
      : 0.55 + 0.45 * Math.sin((time / Z.pulseMs) * Math.PI);
    g.clear();
    for (const z of this.zones.zones) {
      const color = Z.colors[z.kind];
      g.fillStyle(color, Z.zoneFillAlpha);
      g.fillRect(z.rect.x * ts, z.rect.y * ts, z.rect.w * ts, z.rect.h * ts);
      g.lineStyle(1, color, 0.8);
      g.strokeRect(z.rect.x * ts, z.rect.y * ts, z.rect.w * ts, z.rect.h * ts);
      if (z.kind !== 'tunnel') continue;
      for (let y = z.rect.y; y < z.rect.y + z.rect.h; y++) {
        for (let x = z.rect.x; x < z.rect.x + z.rect.w; x++) {
          if (this.comms.isLinkedAt(x, y)) continue;
          g.fillStyle(Z.colors.dead, Z.deadAlpha);
          g.fillRect(x * ts, y * ts, ts, ts);
        }
      }
    }
    for (const r of this.zones.relays) {
      const status = this.comms.relayStatus(r.id);
      const { x, y } = this.center(r.tile);
      const color =
        status === 'active'
          ? palette.relay.on
          : status === 'activating'
            ? palette.relay.busy
            : palette.relay.idle;
      g.fillStyle(color, status === 'activating' ? pulse : 1);
      g.fillTriangle(
        x,
        y - Z.relayRadiusTiles * ts,
        x - Z.relayRadiusTiles * ts,
        y + Z.relayRadiusTiles * ts,
        x + Z.relayRadiusTiles * ts,
        y + Z.relayRadiusTiles * ts,
      );
      if (status === 'active') {
        g.lineStyle(1, color, 0.6);
        g.strokeCircle(x, y, this.comms.cfg.relayRadiusTiles * ts);
      } else if (status === 'activating' && displayPrefs.colorblind) {
        g.lineStyle(2, color, 1); // obrys zamiast samego koloru: trwa aktywacja
        g.strokeCircle(x, y, Z.relayRadiusTiles * ts * 1.4);
      }
    }
    for (const s of this.sensors.sensors.values()) {
      const { x, y } = this.center(s.tile);
      const r = Z.sensorRadiusTiles * ts;
      g.fillStyle(palette.signal[s.state], s.state === 'green' ? 0.9 : pulse);
      g.lineStyle(1, 0xffffff, 0.9);
      if (!displayPrefs.colorblind || s.state === 'green') {
        g.fillCircle(x, y, r);
        g.strokeCircle(x, y, r);
      } else if (s.state === 'yellow') {
        // romb: żółty; kwadrat: czerwony (kształt zamiast samego koloru)
        const rhombus = [
          { x, y: y - r * 1.3 },
          { x: x + r * 1.3, y },
          { x, y: y + r * 1.3 },
          { x: x - r * 1.3, y },
        ];
        g.fillPoints(rhombus, true);
        g.strokePoints(rhombus, true);
      } else {
        g.fillRect(x - r, y - r, 2 * r, 2 * r);
        g.strokeRect(x - r, y - r, 2 * r, 2 * r);
      }
    }
    for (const v of this.lpr.visible()) {
      g.lineStyle(1, Z.colors.lpr, 0.7);
      v.track.forEach((p, i) => {
        const c = this.center(p);
        if (i === 0) g.moveTo(c.x, c.y);
        else g.lineTo(c.x, c.y);
      });
      g.strokePath();
      if (v.status !== 'driving') continue;
      const c = this.center(this.lpr.tileOf(v));
      g.fillStyle(Z.colors.lpr, 1);
      g.fillCircle(c.x, c.y, Z.lprRadiusTiles * ts);
    }
  }

  relayAt(wx, wy) {
    const r = Z.hitRadiusTiles * this.ts;
    return (
      this.zones.relays.find((rl) => {
        const c = this.center(rl.tile);
        return Math.hypot(c.x - wx, c.y - wy) <= r;
      }) ?? null
    );
  }

  lprVehicleAt(wx, wy) {
    const r = Z.hitRadiusTiles * this.ts;
    return (
      this.lpr.visible().find((v) => {
        if (v.status !== 'driving') return false;
        const c = this.center(this.lpr.tileOf(v));
        return Math.hypot(c.x - wx, c.y - wy) <= r;
      }) ?? null
    );
  }
}
