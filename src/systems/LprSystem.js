// LPR - rozpoznawanie tablic rejestracyjnych (czysta logika, bez Phasera).
// Odblokowywane ulepszeniem (feature "lpr"). Kamery AI odczytują tablice pojazdów w polu
// widzenia i budują ślad trasy. Pojazd z materiałami niebezpiecznymi zmierzający w rejon
// pożaru można przechwycić (warn) przed przybyciem; bez ostrzeżenia dojeżdża i wywołuje
// zdarzenie wtórne (cfg.consequenceTemplateId). Bez LPR gracz pojazdu nie widzi, ale skutek
// i tak następuje.
// cfg: balance.lpr; vehicles: [{ id, plate, label, cargo, startSec, from, to, route? }] z dyżuru;
// cameras: CameraSystem; findRoute: async (from, to) => [{x,y}] (domyślnie z `route`).
export class LprSystem {
  constructor({ incidents, bus, cfg, cameras, findRoute = null, vehicles = [], enabled = false }) {
    Object.assign(this, { incidents, bus, cfg, cameras, findRoute, enabled });
    this.fleet = vehicles.map((v) => ({
      ...v,
      status: 'waiting', // waiting | driving | arrived | diverted
      path: v.route ?? null,
      progress: 0,
      track: [],
      lastSeenSec: -Infinity,
      announcedFor: new Set(),
      impacted: false,
    }));
    this.lastAt = 0;
  }

  get(id) {
    return this.fleet.find((v) => v.id === id) ?? null;
  }

  // Zaplanowane pojazdy jeszcze nie ruszyły albo jadą (dyżur nie kończy się przed ich przejazdem).
  get hasPending() {
    return this.fleet.some((v) => v.status === 'waiting' || v.status === 'driving');
  }

  // Kafel pojazdu na trasie.
  tileOf(v) {
    if (!v.path) return null;
    return v.path[Math.min(v.path.length - 1, Math.floor(v.progress))];
  }

  // Pojazdy widoczne dla gracza: tylko z LPR i po pierwszym odczycie.
  visible() {
    return this.enabled
      ? this.fleet.filter((v) => v.track.length > 0 && v.status !== 'waiting')
      : [];
  }

  async start(v) {
    v.status = 'driving';
    if (!v.path && this.findRoute) v.path = await this.findRoute(v.from, v.to);
    if (!v.path?.length) v.status = 'diverted';
  }

  update() {
    const now = this.incidents.timeSec;
    const dt = Math.max(0, now - this.lastAt);
    this.lastAt = now;
    for (const v of this.fleet) {
      if (v.status === 'waiting' && now >= v.startSec) this.start(v);
      if (v.status !== 'driving' || !v.path) continue;
      v.progress = Math.min(v.path.length - 1, v.progress + dt * this.cfg.tilesPerSec);
      if (this.enabled) this.scan(v, now);
      if (v.cargo === 'hazmat') this.checkFires(v);
      if (v.progress >= v.path.length - 1 && v.status === 'driving') v.status = 'arrived';
    }
  }

  scan(v, now) {
    const tile = this.tileOf(v);
    if (now - v.lastSeenSec < this.cfg.sightingCooldownSec) return;
    const cam = this.cameras.cameraSeeing(tile);
    if (!cam) return;
    v.lastSeenSec = now;
    v.track.push({ x: tile.x, y: tile.y, atSec: now, cameraId: cam.id });
    if (v.track.length > this.cfg.trailLength) v.track.shift();
    this.bus.emit('lpr:sighted', {
      vehicleId: v.id,
      plate: v.plate,
      label: v.label,
      cargo: v.cargo,
      cameraId: cam.id,
      position: { x: tile.x, y: tile.y },
    });
  }

  activeFires() {
    return this.incidents.active().filter((i) => i.type === this.cfg.fireIncidentType);
  }

  // Pozostała droga pojazdu (kafle) od bieżącej pozycji.
  remaining(v) {
    return v.path.slice(Math.floor(v.progress));
  }

  checkFires(v) {
    const tile = this.tileOf(v);
    for (const fire of this.activeFires()) {
      const d = (t) => Math.hypot(t.x - fire.position.x, t.y - fire.position.y);
      if (d(tile) <= this.cfg.impactRadiusTiles) {
        this.impact(v, fire);
        return;
      }
      if (!this.enabled || v.track.length === 0 || v.announcedFor.has(fire.id)) continue;
      const path = this.remaining(v);
      const hit = path.findIndex((t) => d(t) <= this.cfg.impactRadiusTiles);
      if (hit < 0) continue;
      const etaSec = hit / this.cfg.tilesPerSec;
      if (etaSec > this.cfg.warnLeadSec) continue;
      v.announcedFor.add(fire.id);
      this.bus.emit('lpr:hazmat-approaching', {
        vehicleId: v.id,
        plate: v.plate,
        label: v.label,
        incidentId: fire.id,
        etaSec,
      });
    }
  }

  // Pojazd z ładunkiem dojechał do pożaru: wtórne zdarzenie (wybuch / skażenie).
  impact(v, fire) {
    v.status = 'arrived';
    v.impacted = true;
    const spawned = this.incidents.spawn({
      templateId: this.cfg.consequenceTemplateId,
      position: fire.position,
      parentId: fire.id,
    });
    this.bus.emit('lpr:hazmat-arrived', {
      vehicleId: v.id,
      plate: v.plate,
      incidentId: fire.id,
      consequenceId: spawned?.id ?? null,
    });
  }

  // Ostrzeżenie służb: pojazd zawraca. Wymaga LPR i wcześniejszego odczytu tablicy.
  // -> { ok: true } | { ok: false, reason }.
  warn(vehicleId) {
    const v = this.get(vehicleId);
    if (!v || !this.enabled) return { ok: false, reason: 'noLpr' };
    if (v.cargo !== 'hazmat') return { ok: false, reason: 'notHazmat' };
    if (v.track.length === 0) return { ok: false, reason: 'notTracked' };
    if (v.status !== 'driving') return { ok: false, reason: 'notDriving' };
    v.status = 'diverted';
    this.bus.emit('lpr:warned', { vehicleId, plate: v.plate, label: v.label });
    return { ok: true };
  }
}
