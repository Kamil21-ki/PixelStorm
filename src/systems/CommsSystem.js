// Łączność radiowa w tunelach (czysta logika, bez Phasera).
// W głębi tunelu zasięg zanika; przekaźnik (aktywowany przez gracza, po czasie uruchomienia)
// przywraca łączność w promieniu relayRadiusTiles. Jednostka bez łączności nie przyjmuje
// rozkazów i nie melduje przybycia (FleetSystem wstrzymuje unit:arrived do powrotu zasięgu).
// cfg: balance.comms; zones: ZoneMap; incidents: IncidentSystem (zegar gry);
// relays: { available, active: [id] } z dyżuru.
export class CommsSystem {
  constructor({ zones, incidents, bus, cfg, fleet = null, relays = {} }) {
    Object.assign(this, { zones, incidents, bus, cfg, fleet });
    this.available = relays.available ?? cfg.defaultRelaysAvailable;
    this.state = new Map(); // relayId -> { status: 'activating'|'active', readyAtSec }
    for (const id of relays.active ?? []) this.state.set(id, { status: 'active', readyAtSec: 0 });
    this.linked = new Map(); // unitId -> ostatni stan łączności
  }

  relayStatus(id) {
    return this.state.get(id)?.status ?? 'idle';
  }

  // Aktywacja przekaźnika. -> { ok: true, readyAtSec } | { ok: false, reason }.
  activate(relayId) {
    const relay = this.zones.relay(relayId);
    if (!relay) return { ok: false, reason: 'unknownRelay' };
    if (this.state.has(relayId)) return { ok: false, reason: 'alreadyActive' };
    if (this.available <= 0) return { ok: false, reason: 'noRelays' };
    this.available -= 1;
    const readyAtSec = this.incidents.timeSec + this.cfg.relayActivationSec;
    this.state.set(relayId, { status: 'activating', readyAtSec });
    this.bus.emit('relay:activating', { relayId, zoneName: relay.zoneName, readyAtSec });
    return { ok: true, readyAtSec };
  }

  // Czy kafel ma zasięg: poza tunelem zawsze; w tunelu płytko albo w zasięgu aktywnego przekaźnika.
  isLinkedAt(x, y) {
    const depth = this.zones.tunnelDepth(x, y);
    if (depth < this.cfg.deadDepthTiles) return true;
    return this.zones.relays.some((r) => {
      if (this.relayStatus(r.id) !== 'active') return false;
      return Math.hypot(r.tile.x - x, r.tile.y - y) <= this.cfg.relayRadiusTiles;
    });
  }

  isUnitLinked(unit) {
    return this.isLinkedAt(Math.round(unit.position.x), Math.round(unit.position.y));
  }

  // Wywołuj co klatkę po zegarze zgłoszeń: kończy uruchamianie, zgłasza zmiany zasięgu jednostek.
  update() {
    const now = this.incidents.timeSec;
    for (const [relayId, s] of this.state) {
      if (s.status !== 'activating' || s.readyAtSec > now) continue;
      s.status = 'active';
      this.bus.emit('relay:activated', {
        relayId,
        zoneName: this.zones.relay(relayId).zoneName,
      });
    }
    for (const v of this.fleet?.vehicles ?? []) {
      const linked = this.isUnitLinked(v);
      const was = this.linked.get(v.id) ?? true;
      if (linked === was) continue;
      this.linked.set(v.id, linked);
      this.bus.emit(linked ? 'comms:restored' : 'comms:lost', {
        unitId: v.id,
        incidentId: v.incidentId,
      });
    }
  }
}
