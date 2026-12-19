import { VEHICLE_STATES } from '../entities/Vehicle.js';
import { axisOfStep } from '../world/TrafficLights.js';

const MS_PER_SEC = 1000;

// Powody odrzucenia aktywacji (UI tłumaczy je na komunikaty).
export const GREEN_WAVE_ERRORS = Object.freeze({
  UNKNOWN_INTERSECTION: 'unknownIntersection',
  NOT_ON_ROUTE: 'notOnRoute',
  ALREADY_ACTIVE: 'alreadyActive',
  COOLDOWN: 'cooldown',
  LIMIT: 'limit',
  BLACKOUT: 'blackout',
});

// Zielona Fala: gracz wymusza zielone na skrzyżowaniu z trasy jadącego wozu.
// Skrzyżowanie daje zielone dla kierunku jazdy, czerwone dla poprzecznego,
// a z przylegających odcinków znika korek. Limit równoległych fal i cooldown
// na skrzyżowanie wynikają z balance.greenWave.
// fleet: FleetSystem z traffic; bus: EventBus; clock: GameClock.
export class GreenWaveSystem {
  // power: PowerGrid (opcjonalnie) - bez zasilania sygnalizacji fala nie działa.
  constructor({ fleet, balance, bus, clock, power = null }) {
    this.power = power;
    this.fleet = fleet;
    this.traffic = fleet.traffic;
    this.balance = balance;
    this.bus = bus;
    this.clock = clock;
    this.active = new Map(); // intersectionId -> { unitId, axis, remainingSec, passed, tailSec }
    this.cooldowns = new Map(); // intersectionId -> pozostały cooldown (s)
  }

  // Skrzyżowania na pozostałej trasie wozu jadącego do zdarzenia:
  // [{ intersectionId, unitId, axis, tilesAhead }] w kolejności przejazdu.
  routeIntersections(vehicle) {
    if (vehicle.state !== VEHICLE_STATES.EN_ROUTE) return [];
    const out = [];
    const rest = vehicle.remainingPath();
    let prev = vehicle.lastTile;
    rest.forEach((tile, i) => {
      const id = this.traffic.lights.idAt(tile.x, tile.y);
      if (id !== null && (tile.x !== prev.x || tile.y !== prev.y)) {
        out.push({
          intersectionId: id,
          unitId: vehicle.id,
          axis: axisOfStep(prev, tile),
          tilesAhead: i + 1,
        });
      }
      prev = tile;
    });
    return out;
  }

  // Wszystkie skrzyżowania, które można teraz kliknąć (jeden wpis na skrzyżowanie:
  // wóz, który dojedzie tam pierwszy).
  candidates() {
    const best = new Map();
    for (const v of this.fleet.vehicles) {
      for (const c of this.routeIntersections(v)) {
        if (this.power && !this.power.isIntersectionPowered(c.intersectionId)) continue;
        const old = best.get(c.intersectionId);
        if (!old || c.tilesAhead < old.tilesAhead) best.set(c.intersectionId, c);
      }
    }
    return [...best.values()];
  }

  isActive(intersectionId) {
    return this.active.has(intersectionId);
  }

  cooldownLeft(intersectionId) {
    return this.cooldowns.get(intersectionId) ?? 0;
  }

  get activeCount() {
    return this.active.size;
  }

  // -> { ok: true, axis, durationSec } | { ok: false, reason }
  activate(intersectionId) {
    const light = this.traffic.lights.get(intersectionId);
    const fail = (reason) => {
      this.bus.emit('greenwave:rejected', { intersectionId, reason });
      return { ok: false, reason };
    };
    if (!light) return fail(GREEN_WAVE_ERRORS.UNKNOWN_INTERSECTION);
    if (this.power && !this.power.isIntersectionPowered(intersectionId))
      return fail(GREEN_WAVE_ERRORS.BLACKOUT);
    if (this.active.has(intersectionId)) return fail(GREEN_WAVE_ERRORS.ALREADY_ACTIVE);
    const target = this.candidates().find((c) => c.intersectionId === intersectionId);
    if (!target) return fail(GREEN_WAVE_ERRORS.NOT_ON_ROUTE);
    if (this.cooldownLeft(intersectionId) > 0) return fail(GREEN_WAVE_ERRORS.COOLDOWN);
    if (this.active.size >= this.balance.maxActive) return fail(GREEN_WAVE_ERRORS.LIMIT);

    const durationSec = this.balance.durationSec;
    const vehicle = this.fleet.get(target.unitId);
    const etaBeforeSec = vehicle.etaSec;
    light.forceGreen(target.axis, durationSec);
    this.traffic.setRelief(intersectionId, true);
    this.active.set(intersectionId, {
      unitId: target.unitId,
      axis: target.axis,
      remainingSec: durationSec,
      passedAtSec: null,
    });
    this.refreshEtas();
    this.bus.emit('greenwave:activated', {
      intersectionId,
      unitId: target.unitId,
      axis: target.axis,
      durationSec,
      etaBeforeSec,
      etaAfterSec: vehicle.etaSec,
    });
    return { ok: true, axis: target.axis, durationSec };
  }

  // rawDeltaMs: surowa delta klatki; skalę czasu nakłada GameClock.
  update(rawDeltaMs) {
    const dtSec = this.clock.delta(rawDeltaMs) / MS_PER_SEC;
    if (dtSec <= 0) return;
    for (const [id, left] of this.cooldowns) {
      if (left - dtSec <= 0) this.cooldowns.delete(id);
      else this.cooldowns.set(id, left - dtSec);
    }
    for (const [id, wave] of [...this.active]) {
      if (this.power && !this.power.isIntersectionPowered(id)) {
        this.end(id, 'blackout');
        continue;
      }
      wave.remainingSec -= dtSec;
      if (wave.passedAtSec !== null) wave.passedAtSec += dtSec;
      else if (this.hasPassed(id, wave)) wave.passedAtSec = 0;
      if (wave.remainingSec <= 0) this.end(id, 'expired');
      else if (wave.passedAtSec !== null && wave.passedAtSec >= this.balance.releaseAfterPassSec) {
        this.end(id, 'passed');
      }
    }
  }

  // Wóz minął skrzyżowanie (nie ma go już na jego pozostałej trasie) albo zakończył trasę.
  hasPassed(intersectionId, wave) {
    const v = this.fleet.get(wave.unitId);
    if (!v || v.state !== VEHICLE_STATES.EN_ROUTE) return true;
    return !this.routeIntersections(v).some((c) => c.intersectionId === intersectionId);
  }

  end(intersectionId, reason) {
    if (!this.active.delete(intersectionId)) return;
    this.traffic.lights.get(intersectionId)?.release();
    this.traffic.setRelief(intersectionId, false);
    this.cooldowns.set(intersectionId, this.balance.cooldownSec);
    this.bus.emit('greenwave:ended', { intersectionId, reason });
    this.refreshEtas();
  }

  refreshEtas() {
    for (const v of this.fleet.vehicles) if (v.isMoving) this.fleet.refreshEta(v);
  }
}
