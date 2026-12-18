const key = (x, y) => `${x},${y}`;

// Zdarzenia blokujące drogę (kolizje): kafle drogi są zablokowane w Pathfinderze
// od utworzenia zgłoszenia do jego zamknięcia. Blokady są liczone referencyjnie,
// więc dwa zgłoszenia na jednym kaflu nie zdejmują sobie nawzajem blokady.
// balance: balance.collision ({ blockRadiusTiles }).
export class HazardSystem {
  constructor({ incidents, pathfinder, map, bus, balance }) {
    this.incidents = incidents;
    this.pathfinder = pathfinder;
    this.map = map;
    this.bus = bus;
    this.balance = balance;
    this.refs = new Map(); // klucz kafla -> liczba zgłoszeń blokujących
    this.byIncident = new Map(); // incidentId -> [{ x, y }]
    this.onCreated = ({ id }) => this.block(id);
    this.onResolved = ({ id }) => this.release(id);
    bus.on('incident:created', this.onCreated);
    bus.on('incident:resolved', this.onResolved);
  }

  destroy() {
    this.bus.off('incident:created', this.onCreated);
    this.bus.off('incident:resolved', this.onResolved);
  }

  tilesAround(p) {
    const r = this.balance.blockRadiusTiles;
    const tiles = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > r) continue;
        const [x, y] = [p.x + dx, p.y + dy];
        if (this.map.getRoad(x, y)) tiles.push({ x, y });
      }
    }
    return tiles;
  }

  block(id) {
    const inc = this.incidents.get(id);
    if (!inc || !this.incidents.templates[inc.templateId].blocksRoad) return;
    const tiles = this.tilesAround(inc.position);
    for (const t of tiles) {
      const k = key(t.x, t.y);
      this.refs.set(k, (this.refs.get(k) ?? 0) + 1);
      this.pathfinder.blockTile(t.x, t.y);
    }
    this.byIncident.set(id, tiles);
  }

  release(id) {
    for (const t of this.byIncident.get(id) ?? []) {
      const k = key(t.x, t.y);
      const left = (this.refs.get(k) ?? 1) - 1;
      if (left > 0) this.refs.set(k, left);
      else {
        this.refs.delete(k);
        this.pathfinder.unblockTile(t.x, t.y);
      }
    }
    this.byIncident.delete(id);
  }
}
