const MS_PER_SEC = 1000;
const DIRECTIONS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const key = (x, y) => `${x},${y}`;

// Pożary jako automat komórkowy na kaflach budynków (czysta logika, bez Phasera).
// Intensywność 0-3. Co balance.tickSec czasu gry ogień może przeskoczyć na
// sąsiedni budynek (lub przez drogę o szerokości 1 kafla) i narastać; jednostki
// straży na miejscu go obniżają. Wodę i szersze drogi ogień omija.
// balance: balance.fire; incidents: IncidentSystem; rng: np. createSeededRng(seed).
export class FireSystem {
  constructor({ map, bus, clock, incidents, balance, rng }) {
    this.map = map;
    this.bus = bus;
    this.clock = clock;
    this.incidents = incidents;
    this.balance = balance;
    this.rng = rng;
    this.fires = new Map(); // klucz kafla -> { x, y, intensity, incidentId }
    this.burnedOut = new Set(); // kafle, na których ogień już wygasł
    this.sources = new Map(); // incidentId -> klucz kafla źródłowego
    this.suppressAcc = new Map(); // incidentId -> nagromadzone gaszenie
    this.tickAccSec = 0;

    this.onCreated = ({ id }) => this.handleCreated(id);
    this.onResolved = ({ id }) => this.extinguishIncident(id);
    this.onEscalated = ({ id }) => this.handleEscalated(id);
    bus.on('incident:created', this.onCreated);
    bus.on('incident:resolved', this.onResolved);
    bus.on('incident:escalated', this.onEscalated);
    // Pożar trzeba zgasić, zanim zgłoszenie można zamknąć jako opanowane.
    incidents.addResolveGuard((inc) => inc.type !== 'fire' || !this.isBurning(inc.id));
  }

  destroy() {
    this.bus.off('incident:created', this.onCreated);
    this.bus.off('incident:resolved', this.onResolved);
    this.bus.off('incident:escalated', this.onEscalated);
  }

  intensityAt(x, y) {
    return this.fires.get(key(x, y))?.intensity ?? 0;
  }

  burningTiles() {
    return [...this.fires.values()].map((f) => ({ ...f }));
  }

  tilesOf(incidentId) {
    return [...this.fires.values()].filter((f) => f.incidentId === incidentId);
  }

  isBurning(incidentId) {
    return this.tilesOf(incidentId).length > 0;
  }

  handleCreated(id) {
    const inc = this.incidents.get(id);
    if (!inc || inc.type !== 'fire' || !this.map.getBuilding(inc.position.x, inc.position.y)) {
      return;
    }
    const table = this.balance.initialIntensityBySeverity;
    const intensity = table[Math.min(inc.severity, table.length) - 1];
    this.sources.set(id, key(inc.position.x, inc.position.y));
    this.ignite(inc.position.x, inc.position.y, id, intensity);
  }

  // Eskalacja zgłoszenia podkręca ogień w źródle.
  handleEscalated(id) {
    const tile = this.fires.get(this.sources.get(id));
    if (tile) this.setIntensity(tile, tile.intensity + this.balance.escalationIntensityBoost);
  }

  ignite(x, y, incidentId, intensity) {
    const k = key(x, y);
    if (this.fires.has(k) || !this.map.getBuilding(x, y)) return false;
    const tile = { x, y, intensity: 0, incidentId };
    this.fires.set(k, tile);
    this.burnedOut.delete(k);
    this.setIntensity(tile, intensity);
    return true;
  }

  // Ustawia intensywność (0 = wygaszony kafel) i powiadamia nasłuchujących.
  setIntensity(tile, value) {
    const next = Math.max(0, Math.min(this.balance.maxIntensity, value));
    const previous = tile.intensity;
    if (next === previous) return;
    tile.intensity = next;
    if (next === 0) {
      const k = key(tile.x, tile.y);
      this.fires.delete(k);
      this.burnedOut.add(k);
    }
    this.bus.emit('fire:intensity', {
      tile: { x: tile.x, y: tile.y },
      intensity: next,
      previous,
      incidentId: tile.incidentId,
    });
  }

  // Obniża ogień zgłoszenia o `points` stopni, zaczynając od najsilniejszych kafli.
  // Używa tego gaszenie przez wozy i (docelowo) minigra gaszenia.
  suppress(incidentId, points = 1) {
    let done = 0;
    for (; done < points; done++) {
      const strongest = this.tilesOf(incidentId).reduce(
        (best, t) => (!best || t.intensity > best.intensity ? t : best),
        null,
      );
      if (!strongest) break;
      this.setIntensity(strongest, strongest.intensity - 1);
    }
    return done;
  }

  // Podnosi ogień zgłoszenia o `points` stopni (zły środek gaśniczy), zaczynając od najsłabszych kafli.
  intensify(incidentId, points = 1) {
    let done = 0;
    for (; done < points; done++) {
      const weakest = this.tilesOf(incidentId)
        .filter((t) => t.intensity < this.balance.maxIntensity)
        .reduce((best, t) => (!best || t.intensity < best.intensity ? t : best), null);
      if (!weakest) break;
      this.setIntensity(weakest, weakest.intensity + 1);
    }
    return done;
  }

  extinguishIncident(incidentId) {
    for (const tile of this.tilesOf(incidentId)) this.setIntensity(tile, 0);
    this.suppressAcc.delete(incidentId);
  }

  // rawDeltaMs: surowa delta klatki; skalę czasu nakłada GameClock.
  update(rawDeltaMs) {
    this.tickAccSec += this.clock.delta(rawDeltaMs) / MS_PER_SEC;
    const { tickSec } = this.balance;
    while (this.tickAccSec >= tickSec) {
      this.tickAccSec -= tickSec;
      this.tick(tickSec);
    }
  }

  tick(dtSec) {
    this.applyUnitSuppression(dtSec);
    this.accumulateLosses(dtSec);
    this.spreadAndGrow();
  }

  applyUnitSuppression(dtSec) {
    const ids = new Set([...this.fires.values()].map((t) => t.incidentId));
    for (const id of ids) {
      const inc = this.incidents.get(id);
      if (!inc) continue;
      const units = inc.assignedUnits.filter(
        (u) => u.service === 'fire' && inc.unitsOnScene.includes(u.unitId),
      ).length;
      if (units === 0) continue;
      const acc =
        (this.suppressAcc.get(id) ?? 0) + units * this.balance.suppressPerSecPerUnit * dtSec;
      const points = Math.floor(acc);
      if (points > 0) this.suppress(id, points);
      this.suppressAcc.set(id, acc - points);
    }
  }

  // Liczniki do oceny (P15): zagrożone osoby i straty rosną z intensywnością.
  accumulateLosses(dtSec) {
    const total = new Map();
    for (const t of this.fires.values()) {
      total.set(t.incidentId, (total.get(t.incidentId) ?? 0) + t.intensity);
    }
    for (const [id, sum] of total) {
      const inc = this.incidents.get(id);
      if (!inc) continue;
      inc.peopleAtRisk += sum * this.balance.peopleAtRiskPerIntensitySec * dtSec;
      inc.infrastructureLoss += sum * this.balance.infrastructureLossPerIntensitySec * dtSec;
    }
  }

  // Cele przeniesienia: sąsiedni budynek albo budynek za drogą o szerokości 1 kafla.
  spreadTargets(x, y) {
    const targets = [];
    for (const [dx, dy] of DIRECTIONS) {
      const [ax, ay] = [x + dx, y + dy];
      if (this.map.getBuilding(ax, ay)) {
        targets.push({ x: ax, y: ay, factor: 1 });
      } else if (this.map.getRoad(ax, ay) && this.map.getTerrain?.(ax, ay) !== 'water') {
        const [bx, by] = [ax + dx, ay + dy];
        if (this.map.getBuilding(bx, by)) {
          targets.push({ x: bx, y: by, factor: this.balance.roadJumpFactor });
        }
      }
    }
    return targets;
  }

  spreadAndGrow() {
    const { baseSpreadChance, intensityFactor, reignitionFactor, growChance } = this.balance;
    const ignitions = [];
    for (const tile of [...this.fires.values()]) {
      for (const t of this.spreadTargets(tile.x, tile.y)) {
        const k = key(t.x, t.y);
        if (this.fires.has(k) || ignitions.some((i) => i.key === k)) continue;
        const flammability = this.map.getBuilding(t.x, t.y).flammability;
        const relight = this.burnedOut.has(k) ? reignitionFactor : 1;
        const chance =
          baseSpreadChance * flammability * intensityFactor[tile.intensity] * t.factor * relight;
        if (this.rng() < chance) ignitions.push({ key: k, x: t.x, y: t.y, from: tile });
      }
      if (this.rng() < growChance) this.setIntensity(tile, tile.intensity + 1);
    }
    for (const { x, y, from } of ignitions) {
      if (this.ignite(x, y, from.incidentId, 1)) {
        this.bus.emit('fire:spread', {
          incidentId: from.incidentId,
          from: { x: from.x, y: from.y },
          to: { x, y },
          intensity: 1,
        });
      }
    }
  }
}
