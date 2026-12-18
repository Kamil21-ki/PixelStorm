import Phaser from 'phaser';
import { FIRE_RENDER as R } from '../../core/config.js';

const FIRE_TEXTURE = 'fx.fire';
const SMOKE_TEXTURE = 'fx.smoke';

// Ogień i dym jako emitery cząsteczek Phasera. Pula emiterów o stałym rozmiarze
// (balance.fire.maxEmitters): najsilniejsze kafle dostają emiter, reszta -
// tani półprzezroczysty kwadrat. Intensywność 1-3 steruje liczbą cząsteczek.
// Tekstury powstają w kodzie (placeholder), bez plików graficznych.
export class FireRenderer {
  constructor({ scene, layer, fire, tileSize, maxEmitters, bus }) {
    this.scene = scene;
    this.fire = fire;
    this.ts = tileSize;
    this.bus = bus;
    this.dirty = true;
    this.assigned = new Map(); // klucz kafla -> slot
    this.makeTextures();
    this.overflow = scene.add.graphics().setDepth(R.depth);
    layer.add(this.overflow);
    this.slots = Array.from({ length: maxEmitters }, () => this.createSlot(layer));
    this.onChange = () => (this.dirty = true);
    bus.on('fire:intensity', this.onChange);
  }

  makeTextures() {
    const { textures } = this.scene;
    const r = R.textureRadiusPx;
    const make = (key, color, core) => {
      if (textures.exists(key)) return;
      const g = this.scene.add.graphics();
      g.fillStyle(color, 0.35).fillCircle(r, r, r);
      g.fillStyle(color, 0.7).fillCircle(r, r, r * 0.66);
      if (core) g.fillStyle(core, 1).fillCircle(r, r, r * 0.33);
      g.generateTexture(key, r * 2, r * 2);
      g.destroy();
    };
    make(FIRE_TEXTURE, R.fireColor, R.fireCoreColor);
    make(SMOKE_TEXTURE, R.smokeColor, null);
  }

  createSlot(layer) {
    const side = this.ts * R.zoneTiles;
    const zone = {
      type: 'random',
      source: new Phaser.Geom.Rectangle(-side / 2, -side / 2, side, side),
    };
    const make = (texture, c) =>
      this.scene.add.particles(0, 0, texture, {
        lifespan: c.lifespan,
        speedY: { min: -c.rise.max, max: -c.rise.min },
        speedX: { min: -R.driftPx, max: R.driftPx },
        scale: c.scale,
        alpha: c.alpha,
        blendMode: c.blend,
        frequency: 1000,
        emitZone: zone,
        emitting: false,
      });
    const fire = make(FIRE_TEXTURE, {
      lifespan: R.fireLifespanMs,
      rise: R.fireRisePx,
      scale: R.fireScale,
      alpha: R.fireAlpha,
      blend: 'ADD',
    }).setDepth(R.depth);
    const smoke = make(SMOKE_TEXTURE, {
      lifespan: R.smokeLifespanMs,
      rise: R.smokeRisePx,
      scale: R.smokeScale,
      alpha: R.smokeAlpha,
      blend: 'NORMAL',
    }).setDepth(R.smokeDepth);
    layer.add([fire, smoke]);
    return { fire, smoke, key: null };
  }

  // Dopasowuje emitery do aktualnych pożarów (tylko po zmianie).
  sync() {
    if (!this.dirty) return;
    this.dirty = false;
    const tiles = this.fire
      .burningTiles()
      .sort((a, b) => b.intensity - a.intensity)
      .map((t) => ({ ...t, key: `${t.x},${t.y}` }));
    const wanted = new Map(tiles.slice(0, this.slots.length).map((t) => [t.key, t]));

    for (const [key, slot] of this.assigned) {
      if (wanted.has(key)) continue;
      this.stop(slot);
      this.assigned.delete(key);
    }
    for (const [key, tile] of wanted) {
      const slot = this.assigned.get(key) ?? this.takeFreeSlot(key, tile);
      this.setIntensity(slot, tile.intensity);
    }
    this.drawOverflow(tiles.slice(this.slots.length));
  }

  takeFreeSlot(key, tile) {
    const slot = this.slots.find((s) => s.key === null);
    slot.key = key;
    for (const e of [slot.fire, slot.smoke]) {
      e.setPosition((tile.x + 0.5) * this.ts, (tile.y + 0.5) * this.ts);
    }
    this.assigned.set(key, slot);
    return slot;
  }

  setIntensity(slot, level) {
    this.apply(slot.fire, R.fireFrequencyMs[level], R.fireQuantity[level]);
    this.apply(slot.smoke, R.smokeFrequencyMs[level], R.smokeQuantity[level]);
  }

  apply(emitter, frequencyMs, quantity) {
    if (!frequencyMs) {
      emitter.stop();
      return;
    }
    emitter.setFrequency(frequencyMs, quantity);
    emitter.start();
  }

  stop(slot) {
    slot.fire.stop();
    slot.smoke.stop();
    slot.key = null;
  }

  drawOverflow(tiles) {
    const g = this.overflow.clear();
    for (const t of tiles) {
      g.fillStyle(R.overflowColor, R.overflowAlphaPerLevel * t.intensity);
      g.fillRect(t.x * this.ts, t.y * this.ts, this.ts, this.ts);
    }
  }

  destroy() {
    this.bus.off('fire:intensity', this.onChange);
    for (const s of this.slots) {
      s.fire.destroy();
      s.smoke.destroy();
    }
    this.overflow.destroy();
  }
}
