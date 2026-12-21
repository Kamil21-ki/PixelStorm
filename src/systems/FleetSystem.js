import { VEHICLE_STATES, Vehicle } from '../entities/Vehicle.js';
import { addArrivalFatigue, dispatchBlock, tickResources } from './ResourceLogic.js';

const MS_PER_SEC = 1000;
const S = VEHICLE_STATES;

// Flota: pojazdy w bazach, dysponowanie, ruch, przeliczanie tras po blokadach.
// bus: { emit, on, off }; clock: GameClock; vehicleSpecs: data/vehicles.json;
// dispatchBalance: balance.dispatch; resources: balance.resources (null = bez zasobów);
// traffic: TrafficModel (opcjonalnie) - korki i światła,
// FleetSystem przesuwa jego czas razem z ruchem pojazdów.
export class FleetSystem {
  constructor({
    map,
    pathfinder,
    vehicleSpecs,
    dispatchBalance,
    resources = null,
    bus,
    clock,
    traffic = null,
  }) {
    this.map = map;
    this.pathfinder = pathfinder;
    this.specs = vehicleSpecs;
    this.balance = dispatchBalance;
    this.resourcesCfg = resources;
    this.bus = bus;
    this.clock = clock;
    this.traffic = traffic;
    this.vehicles = [];
    this.routeTokens = new Map(); // unitId -> numer ostatniego zapytania o trasę
    this.comms = null; // CommsSystem (opcjonalnie): bez zasięgu brak meldunku o przybyciu
    // (v) => bool; HospitalSystem: true = wóz zabrał poszkodowanych i nie wraca jeszcze do bazy.
    this.onSceneComplete = null;

    this.onTileBlocked = (tile) => this.rerouteThrough(tile);
    this.onTileUnblocked = () => this.retryWaiting();
    bus.on('map:tile-blocked', this.onTileBlocked);
    bus.on('map:tile-unblocked', this.onTileUnblocked);
  }

  destroy() {
    this.bus.off('map:tile-blocked', this.onTileBlocked);
    this.bus.off('map:tile-unblocked', this.onTileUnblocked);
  }

  // Domyślnie jeden pojazd danego typu na każdą bazę z mapy. roster ({ typ: liczba },
  // z dyżuru) zastępuje to: wozy danego typu rozdzielane po bazach swojej służby.
  spawnFromDepots(roster = null) {
    const counters = {};
    const slots = roster ? this.rosterSlots(roster) : this.defaultSlots();
    for (const { depot, typeId, spec } of slots) {
      counters[typeId] = (counters[typeId] ?? 0) + 1;
      this.vehicles.push(
        new Vehicle({
          id: `${typeId}-${counters[typeId]}`,
          typeId,
          spec,
          homeTile: depot.accessTile,
          depotId: depot.id,
          speedScale: this.balance.baseVehicleSpeed,
        }),
      );
    }
    return this.vehicles;
  }

  defaultSlots() {
    return this.map.depots.flatMap((depot) => {
      const entry = Object.entries(this.specs).find(([, s]) => s.service === depot.service);
      return entry ? [{ depot, typeId: entry[0], spec: entry[1] }] : [];
    });
  }

  rosterSlots(roster) {
    const slots = [];
    for (const [typeId, count] of Object.entries(roster)) {
      const spec = this.specs[typeId];
      const depots = this.map.depots.filter((d) => d.service === spec?.service);
      if (!depots.length) continue;
      for (let i = 0; i < count; i++)
        slots.push({ depot: depots[i % depots.length], typeId, spec });
    }
    return slots;
  }

  get(unitId) {
    return this.vehicles.find((v) => v.id === unitId) ?? null;
  }

  // Najbliższy pojazd w promieniu (kafle) od punktu (kafle) albo null.
  vehicleAt(x, y, radius) {
    let best = null;
    let bestDist = radius;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.position.x - x, v.position.y - y);
      if (d <= bestDist) {
        best = v;
        bestDist = d;
      }
    }
    return best;
  }

  nextToken(unitId) {
    const token = (this.routeTokens.get(unitId) ?? 0) + 1;
    this.routeTokens.set(unitId, token);
    return token;
  }

  isStale(unitId, token) {
    return this.routeTokens.get(unitId) !== token;
  }

  // -> Promise<boolean>; incidentId null = wysłanie z trybu debug.
  async dispatch(unitId, target, incidentId = null) {
    const v = this.get(unitId);
    if (!v) return false;
    const token = this.nextToken(unitId);
    const previous = v.state;
    v.state = S.DISPATCHED;
    v.incidentId = incidentId;
    const route = await this.pathfinder.findPath(v.routeOrigin(), target);
    if (this.isStale(unitId, token)) return false;
    if (!route) {
      v.state = previous; // brak trasy - pojazd robi dalej to, co wcześniej
      if (previous === S.IDLE) v.incidentId = null;
      return false;
    }
    v.setRoute(S.EN_ROUTE, route, target);
    this.refreshEta(v);
    this.bus.emit('unit:dispatched', {
      unitId,
      incidentId,
      etaSec: v.etaSec,
      target: { x: target.x, y: target.y },
    });
    return true;
  }

  async returnToBase(v) {
    const token = this.nextToken(v.id);
    v.state = S.RETURNING;
    v.destination = { ...v.homeTile };
    const route = await this.pathfinder.findPath(v.routeOrigin(), v.homeTile);
    if (this.isStale(v.id, token)) return;
    if (route) {
      v.setRoute(S.RETURNING, route, v.homeTile);
      this.refreshEta(v);
    } else v.waitForRoute();
  }

  // Wóz z pacjentami jedzie do szpitala (target: kafel wjazdu). -> Promise<boolean>
  async transport(unitId, target, hospitalId) {
    const v = this.get(unitId);
    if (!v || v.state !== S.LOADED || !v.patients) return false;
    const token = this.nextToken(unitId);
    const route = await this.pathfinder.findPath(v.routeOrigin(), target);
    if (this.isStale(unitId, token) || v.state !== S.LOADED) return false;
    if (!route) return false;
    v.patients.hospitalId = hospitalId;
    v.setRoute(S.TRANSPORTING, route, target);
    this.refreshEta(v);
    return true;
  }

  // Pojazdy, których pozostała trasa przechodzi przez zablokowany kafel.
  rerouteThrough(tile) {
    const hit = this.vehicles.filter(
      (v) =>
        v.isMoving &&
        !v.waitingForRoute &&
        v.remainingPath().some((t) => t.x === tile.x && t.y === tile.y),
    );
    return Promise.all(hit.map((v) => this.reroute(v)));
  }

  retryWaiting() {
    return Promise.all(this.vehicles.filter((v) => v.waitingForRoute).map((v) => this.reroute(v)));
  }

  async reroute(v) {
    const next = v.nextTile;
    // Kolejny kafel zablokowany -> zawracamy do środka ostatniego.
    const origin =
      next && !this.pathfinder.isBlocked(next.x, next.y) && !v.waitingForRoute ? next : v.lastTile;
    const token = this.nextToken(v.id);
    const route = await this.pathfinder.findPath(origin, v.destination);
    if (this.isStale(v.id, token) || !v.isMoving) return;
    if (!route) {
      v.waitForRoute(origin);
      return;
    }
    const speed = v.speed;
    v.setRoute(v.state, route, v.destination);
    v.speed = speed;
    this.refreshEta(v);
    this.bus.emit('unit:rerouted', { unitId: v.id, etaSec: v.etaSec });
  }

  // rawDeltaMs: surowa delta klatki; skalę czasu nakłada GameClock.
  update(rawDeltaMs) {
    const dtSec = this.clock.delta(rawDeltaMs) / MS_PER_SEC;
    const gridFactor = (x, y) => this.map.grid.getSpeedFactor(x, y);
    const traffic = this.traffic;
    const speedFactorAt = traffic
      ? (x, y) => gridFactor(x, y) * traffic.speedMultiplier(x, y)
      : gridFactor;
    const canEnter = traffic ? (from, to) => traffic.canEnter(from, to) : null;
    traffic?.update(dtSec);
    for (const v of this.vehicles) {
      if (this.resourcesCfg) this.tickResources(v, dtSec);
      const result = v.update(dtSec, speedFactorAt, canEnter);
      if (traffic && v.isMoving && v.nextTile) this.refreshEta(v);
      if (result === 'arrived') this.onArrived(v);
      else if (result === 'sceneDone') this.onSceneDone(v);
    }
    this.releaseHeldArrivals();
  }

  tickResources(v, dtSec) {
    for (const e of tickResources(v, dtSec, this.resourcesCfg)) {
      if (e.type === 'low')
        this.bus.emit('unit:resource-low', { unitId: v.id, resourceId: e.resourceId });
      else this.bus.emit('unit:refilled', { unitId: v.id });
    }
  }

  // Powód, dla którego jednostki nie wolno wysłać (za mało zasobów) albo null.
  dispatchBlock(v) {
    return this.resourcesCfg ? dispatchBlock(v) : null;
  }

  // ETA z uwzględnieniem korków i świateł (bez ruchu: koszt trasy ze stałą prędkością).
  estimateEta(v, tiles = v.remainingPath()) {
    if (!this.traffic) return null;
    return this.traffic.estimateSec({
      position: v.position,
      lastTile: v.lastTile,
      tiles,
      topSpeed: v.topSpeed,
      acceleration: v.acceleration,
      startSpeed: v.speed,
      speedFactorAt: (x, y) => this.map.grid.getSpeedFactor(x, y),
    });
  }

  refreshEta(v) {
    const eta = this.estimateEta(v);
    if (eta !== null && !v.waitingForRoute) v.etaSec = eta;
  }

  // Wóz, który dojechał poza zasięgiem, czeka na łączność; dopiero wtedy melduje przybycie.
  releaseHeldArrivals() {
    for (const v of this.vehicles) {
      if (!v.heldArrival || !this.comms.isUnitLinked(v)) continue;
      const { incidentId } = v.heldArrival;
      v.heldArrival = null;
      v.sceneTimerSec = this.balance.unitReturnDelaySec;
      this.bus.emit('unit:arrived', { unitId: v.id, incidentId });
    }
  }

  onSceneDone(v) {
    if (this.onSceneComplete?.(v)) return;
    this.returnToBase(v);
  }

  onArrived(v) {
    if (v.state === S.EN_ROUTE) {
      if (this.resourcesCfg) addArrivalFatigue(v, this.resourcesCfg);
      const incidentId = v.incidentId;
      if (this.comms && !this.comms.isUnitLinked(v)) {
        v.setOnScene(Number.POSITIVE_INFINITY);
        v.heldArrival = { incidentId };
        return;
      }
      v.setOnScene(this.balance.unitReturnDelaySec);
      this.bus.emit('unit:arrived', { unitId: v.id, incidentId });
    } else if (v.state === S.TRANSPORTING) {
      const hospitalId = v.patients?.hospitalId ?? null;
      v.setLoaded();
      this.bus.emit('unit:at-hospital', { unitId: v.id, hospitalId });
    } else if (v.state === S.RETURNING) {
      v.setIdle();
      this.bus.emit('unit:returned', { unitId: v.id });
    }
  }
}
