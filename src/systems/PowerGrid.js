// Sieć energetyczna miasta (czysta logika, bez Phasera).
// Awaria w dzielnicy: gasną światła na jej skrzyżowaniach (Zielona Fala przestaje tam działać,
// pojazdy zwalniają, a trasy omijają ciemne skrzyżowania), kamery tracą zasilanie,
// a dyspozytor dostaje zgłoszenie techniczne. Zasilanie wraca po jego opanowaniu (success).
// cfg: balance.power; outages: [{ atSec, districtIds }] z dyżuru.
// Opcjonalni wykonawcy: lights (TrafficLights), cameras (CameraSystem), pathfinder, fleet.
export class PowerGrid {
  constructor({
    map,
    incidents,
    bus,
    cfg,
    outages = [],
    lights = null,
    cameras = null,
    pathfinder = null,
    fleet = null,
  }) {
    Object.assign(this, { map, incidents, bus, cfg, lights, cameras, pathfinder, fleet });
    this.pending = [...outages].sort((a, b) => a.atSec - b.atSec);
    this.dark = new Set(); // districtId
    this.repairs = new Map(); // incidentId -> districtId
    this.darkZone = new Set(); // "x,y" kafli przy ciemnych skrzyżowaniach (cache)
    this.intersectionDistrict = new Map(); // intersectionId -> districtId
    for (const n of map.intersections ?? []) {
      this.intersectionDistrict.set(n.id, map.districtAt?.(n.tile.x, n.tile.y)?.id ?? null);
    }
    this.onResolved = ({ id, outcome }) => {
      const districtId = this.repairs.get(id);
      if (districtId === undefined) return;
      this.repairs.delete(id);
      if (outcome === 'success') this.restore(districtId);
    };
    bus.on('incident:resolved', this.onResolved);
  }

  destroy() {
    this.bus.off('incident:resolved', this.onResolved);
  }

  // Czekają jeszcze awarie z harmonogramu (dyżur nie może się zakończyć).
  get hasPending() {
    return this.pending.length > 0;
  }

  isDistrictPowered(districtId) {
    return !this.dark.has(districtId);
  }

  isIntersectionPowered(intersectionId) {
    const districtId = this.intersectionDistrict.get(intersectionId);
    return districtId === undefined || this.isDistrictPowered(districtId);
  }

  darkIntersections() {
    return [...this.intersectionDistrict]
      .filter(([, districtId]) => this.dark.has(districtId))
      .map(([id]) => id);
  }

  // Modyfikator prędkości dla TrafficModel: ciemne skrzyżowanie i jego okolica.
  speedMultiplier(x, y) {
    return this.darkZone.has(`${x},${y}`) ? this.cfg.darkIntersectionSpeedMultiplier : 1;
  }

  rebuildDarkZone() {
    const r = this.cfg.darkZoneRadiusTiles;
    this.darkZone.clear();
    for (const id of this.darkIntersections()) {
      const t = this.map.getIntersection(id).tile;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) this.darkZone.add(`${t.x + dx},${t.y + dy}`);
    }
  }

  // Wywoływane co klatkę po zegarze zgłoszeń (jak ShiftRunner).
  update() {
    const t = this.incidents.timeSec;
    while (this.pending.length && this.pending[0].atSec <= t) {
      const outage = this.pending.shift();
      for (const districtId of outage.districtIds) this.fail(districtId);
    }
  }

  // Awaria zasilania w dzielnicy. -> id zgłoszenia technicznego albo null.
  fail(districtId) {
    if (this.dark.has(districtId)) return null;
    this.dark.add(districtId);
    this.rebuildDarkZone();
    const intersectionIds = this.intersectionsOf(districtId);
    for (const id of intersectionIds) this.setLight(id, false);
    const cameraIds = this.cameras?.setDistrictPowered(districtId, false) ?? [];
    this.reroute(intersectionIds);
    const repair = this.incidents.spawn({
      templateId: this.cfg.repairTemplateId,
      districtIds: [districtId],
      districtId,
    });
    if (repair) this.repairs.set(repair.id, districtId);
    this.bus.emit('power:outage', {
      districtId,
      districtName: this.districtName(districtId),
      incidentId: repair?.id ?? null,
      cameraIds,
      intersectionIds,
    });
    return repair?.id ?? null;
  }

  // Przywrócenie zasilania (naprawa albo wywołanie z testu / debugu).
  restore(districtId) {
    if (!this.dark.delete(districtId)) return false;
    this.rebuildDarkZone();
    const intersectionIds = this.intersectionsOf(districtId);
    for (const id of intersectionIds) this.setLight(id, true);
    const cameraIds = this.cameras?.setDistrictPowered(districtId, true) ?? [];
    this.bus.emit('power:restored', {
      districtId,
      districtName: this.districtName(districtId),
      cameraIds,
      intersectionIds,
    });
    return true;
  }

  intersectionsOf(districtId) {
    return [...this.intersectionDistrict].filter(([, d]) => d === districtId).map(([id]) => id);
  }

  districtName(districtId) {
    return this.map.districts?.find((d) => d.id === districtId)?.name ?? districtId;
  }

  // Światło + kara trasowania: ciemne skrzyżowanie jest drogie, więc trasy je omijają.
  setLight(intersectionId, powered) {
    const light = this.lights?.get(intersectionId);
    if (light) light.powered = powered;
    const tile = this.map.getIntersection(intersectionId)?.tile;
    if (!tile || !this.pathfinder) return;
    if (powered) this.pathfinder.clearTilePenalty(tile.x, tile.y);
    else this.pathfinder.setTilePenalty(tile.x, tile.y, this.cfg.darkRoutePenalty);
  }

  // Pojazdy w drodze przez ciemne skrzyżowanie szukają objazdu.
  reroute(intersectionIds) {
    if (!this.fleet) return;
    for (const id of intersectionIds) {
      const tile = this.map.getIntersection(id)?.tile;
      if (tile) this.fleet.rerouteThrough(tile);
    }
  }
}
