import { VEHICLE_STATES, estimateTravelSec } from '../entities/Vehicle.js';

const MS_PER_SEC = 1000;
const S = VEHICLE_STATES;

// Dopasowanie specjalizacji szpitala do obrażeń pacjenta.
export const FIT = Object.freeze({ MATCH: 'match', PARTIAL: 'partial', MISMATCH: 'mismatch' });

// Powody odrzucenia wyboru szpitala (UI tłumaczy je na komunikaty).
export const TRANSPORT_ERRORS = Object.freeze({
  UNKNOWN_UNIT: 'unknownUnit',
  UNKNOWN_HOSPITAL: 'unknownHospital',
  NOT_LOADED: 'notLoaded',
  FULL: 'full',
  NO_ROUTE: 'noRoute',
});

// Ta sama specjalizacja = pełne dopasowanie; szpital ogólny lub pacjent bez
// szczególnych obrażeń = częściowe; reszta (np. oparzenia w szpitalu urazowym) = niedopasowane.
export function fitOf(need, specialty) {
  if (need === specialty) return FIT.MATCH;
  if (need === 'general' || specialty === 'general') return FIT.PARTIAL;
  return FIT.MISMATCH;
}

// Szpitale z ograniczoną pojemnością: przyjmowanie poszkodowanych dowiezionych karetkami,
// leczenie (zwalnianie łóżek z czasem) i wybór celu transportu przez gracza.
// hospitals: map.hospitals; cfg: balance.hospitals. Czysta logika, bez Phasera.
export class HospitalSystem {
  constructor({ hospitals, fleet, incidents, pathfinder, bus, clock, cfg }) {
    Object.assign(this, { fleet, incidents, pathfinder, bus, clock, cfg });
    this.hospitals = hospitals.map((h) => ({
      id: h.id,
      name: h.name,
      specialty: h.specialty,
      capacity: h.capacity,
      tile: h.tile,
      accessTile: h.accessTile,
      beds: this.initialBeds(h),
    }));
    fleet.onSceneComplete = (v) => this.tryLoad(v);
    this.onAtHospital = (e) => this.handleArrival(e);
    bus.on('unit:at-hospital', this.onAtHospital);
  }

  destroy() {
    this.bus.off('unit:at-hospital', this.onAtHospital);
    this.fleet.onSceneComplete = null;
  }

  // Część łóżek zajęta od początku dyżuru; pacjenci wypisywani kolejno, nie naraz.
  initialBeds(h) {
    const n = Math.min(h.capacity, Math.floor(h.capacity * this.cfg.initialOccupancy));
    const base = this.cfg.treatmentSec[h.specialty];
    return Array.from({ length: n }, (_, i) => ({
      remainingSec: (base * (i + 1)) / n,
      fit: FIT.MATCH,
    }));
  }

  get enabled() {
    return this.hospitals.length > 0;
  }

  get(id) {
    return this.hospitals.find((h) => h.id === id) ?? null;
  }

  free(h) {
    return h.capacity - h.beds.length;
  }

  // Dyżur nie kończy się, dopóki ktoś jedzie z poszkodowanymi (limit: dogrywka dyżuru).
  get hasPending() {
    return this.fleet.vehicles.some((v) => v.patients);
  }

  // Stan do wyświetlenia: { id, name, specialty, capacity, occupied, free, nextFreeSec }.
  status() {
    return this.hospitals.map((h) => ({
      id: h.id,
      name: h.name,
      specialty: h.specialty,
      capacity: h.capacity,
      occupied: h.beds.length,
      free: this.free(h),
      nextFreeSec: h.beds.length ? Math.min(...h.beds.map((b) => b.remainingSec)) : null,
    }));
  }

  // Karetka po akcji zabiera poszkodowanych czekających na miejscu zdarzenia.
  // -> true, gdy wóz zostaje z pacjentami (nie wraca jeszcze do bazy).
  tryLoad(v) {
    if (!this.enabled || v.patientCapacity <= 0 || v.patients || !v.incidentId) return false;
    const p = this.incidents.get(v.incidentId)?.patients;
    if (!p || p.waiting <= 0) return false;
    const count = Math.min(v.patientCapacity, p.waiting);
    p.waiting -= count;
    p.onBoard += count;
    v.patients = {
      count,
      need: p.need,
      incidentId: v.incidentId,
      loadedAtSec: this.incidents.timeSec,
      hospitalId: null,
    };
    v.setLoaded();
    this.bus.emit('unit:loaded', {
      unitId: v.id,
      incidentId: v.incidentId,
      count,
      need: p.need,
    });
    return true;
  }

  // Wozy czekające na wybór szpitala.
  loadedUnits() {
    return this.fleet.vehicles.filter((v) => v.state === S.LOADED && v.patients);
  }

  // -> Promise<[{ hospitalId, name, specialty, capacity, free, full, fit, etaSec }]>
  // Kolejność: wolne miejsca, lepsze dopasowanie, krótszy dojazd. etaSec null = brak trasy.
  async getOptions(unitId) {
    const v = this.fleet.get(unitId);
    if (!v?.patients) return [];
    const rows = await Promise.all(
      this.hospitals.map(async (h) => {
        const route = await this.pathfinder.findPath(v.routeOrigin(), h.accessTile);
        const free = this.free(h);
        return {
          hospitalId: h.id,
          name: h.name,
          specialty: h.specialty,
          capacity: h.capacity,
          free,
          full: free <= 0,
          fit: fitOf(v.patients.need, h.specialty),
          etaSec: route
            ? (this.fleet.estimateEta(v, route.path) ??
              estimateTravelSec(route.cost, v.topSpeed, v.acceleration))
            : null,
        };
      }),
    );
    const fitRank = { [FIT.MATCH]: 0, [FIT.PARTIAL]: 1, [FIT.MISMATCH]: 2 };
    return rows.sort(
      (a, b) =>
        Number(a.full) - Number(b.full) ||
        fitRank[a.fit] - fitRank[b.fit] ||
        (a.etaSec ?? Infinity) - (b.etaSec ?? Infinity),
    );
  }

  // Gracz wybiera cel transportu. Przepełniony szpital odrzuca od razu.
  // -> Promise<{ ok: true, etaSec, fit } | { ok: false, reason }>
  async choose(unitId, hospitalId) {
    const v = this.fleet.get(unitId);
    if (!v) return { ok: false, reason: TRANSPORT_ERRORS.UNKNOWN_UNIT };
    const h = this.get(hospitalId);
    if (!h) return { ok: false, reason: TRANSPORT_ERRORS.UNKNOWN_HOSPITAL };
    if (v.state !== S.LOADED || !v.patients) {
      return { ok: false, reason: TRANSPORT_ERRORS.NOT_LOADED };
    }
    if (this.free(h) <= 0) {
      this.reject(h, v, 'choice');
      return { ok: false, reason: TRANSPORT_ERRORS.FULL };
    }
    const sent = await this.fleet.transport(unitId, h.accessTile, h.id);
    if (!sent) return { ok: false, reason: TRANSPORT_ERRORS.NO_ROUTE };
    const fit = fitOf(v.patients.need, h.specialty);
    this.bus.emit('transport:started', {
      unitId,
      hospitalId: h.id,
      incidentId: v.patients.incidentId,
      count: v.patients.count,
      fit,
      etaSec: v.etaSec,
    });
    return { ok: true, etaSec: v.etaSec, fit };
  }

  reject(h, v, stage) {
    this.bus.emit('hospital:rejected', {
      hospitalId: h.id,
      unitId: v.id,
      incidentId: v.patients?.incidentId ?? null,
      reason: TRANSPORT_ERRORS.FULL,
      stage, // choice: gracz wybrał pełny szpital; arrival: miejsca zajęto w czasie dojazdu
    });
  }

  // Wóz dojechał: szpital przyjmuje tylu pacjentów, ile ma wolnych łóżek; reszta zostaje na pokładzie.
  handleArrival({ unitId, hospitalId }) {
    const v = this.fleet.get(unitId);
    const h = this.get(hospitalId);
    if (!v?.patients || !h) return;
    const p = v.patients;
    const admitted = Math.min(p.count, this.free(h));
    if (admitted <= 0) {
      this.reject(h, v, 'arrival');
      return;
    }
    const fit = fitOf(p.need, h.specialty);
    const treatmentSec = this.cfg.treatmentSec[p.need] * this.cfg.fit[fit].treatmentFactor;
    for (let i = 0; i < admitted; i++) h.beds.push({ remainingSec: treatmentSec, fit });
    const deliverySec = Math.max(0, this.incidents.timeSec - p.loadedAtSec);
    const incident = this.incidents.get(p.incidentId);
    if (incident?.patients) {
      incident.patients.onBoard = Math.max(0, incident.patients.onBoard - admitted);
      incident.patients.deliveries.push({ count: admitted, fit, deliverySec, hospitalId: h.id });
    }
    p.count -= admitted;
    this.bus.emit('hospital:admitted', {
      hospitalId: h.id,
      unitId,
      incidentId: p.incidentId,
      count: admitted,
      fit,
      deliverySec,
      treatmentSec,
      free: this.free(h),
    });
    if (p.count > 0) return; // reszta czeka na wybór kolejnego szpitala
    v.patients = null;
    this.fleet.returnToBase(v);
  }

  // rawDeltaMs: surowa delta klatki; skalę czasu nakłada GameClock.
  update(rawDeltaMs) {
    const dtSec = this.clock.delta(rawDeltaMs) / MS_PER_SEC;
    if (dtSec <= 0) return;
    for (const h of this.hospitals) {
      for (const b of h.beds) b.remainingSec -= dtSec;
      const before = h.beds.length;
      h.beds = h.beds.filter((b) => b.remainingSec > 0);
      const freed = before - h.beds.length;
      if (freed > 0) {
        this.bus.emit('hospital:discharged', {
          hospitalId: h.id,
          count: freed,
          free: this.free(h),
        });
      }
    }
  }

  // Zapis dyżuru w toku (zob. ShiftSnapshot): tylko to, co zmienia się w trakcie dyżuru.
  captureState() {
    return this.hospitals.map((h) => ({ id: h.id, beds: h.beds.map((b) => ({ ...b })) }));
  }

  restoreState(saved) {
    for (const s of saved) {
      const h = this.get(s.id);
      if (h) h.beds = s.beds.slice(0, h.capacity).map((b) => ({ ...b }));
    }
  }
}
