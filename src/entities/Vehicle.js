// Pojazd służb: czysta logika ruchu po ścieżce kafli (bez Phasera).
// Pozycja w jednostkach kafli: (x, y) = środek kafla (x, y).
export const VEHICLE_STATES = Object.freeze({
  IDLE: 'idle',
  DISPATCHED: 'dispatched',
  EN_ROUTE: 'enRoute',
  ON_SCENE: 'onScene',
  RETURNING: 'returning',
  LOADED: 'loaded', // pacjenci na pokładzie, stoi i czeka na wybór szpitala
  TRANSPORTING: 'transporting', // jedzie do szpitala
});

// Przybliżony czas przejazdu: koszt trasy przy prędkości maksymalnej
// plus strata na rozpędzanie od zera (v / 2a).
export function estimateTravelSec(cost, topSpeed, acceleration) {
  if (cost <= 0) return 0;
  return cost / topSpeed + topSpeed / (2 * acceleration);
}

export class Vehicle {
  // spec: wpis z data/vehicles.json; speedScale: balance.dispatch.baseVehicleSpeed.
  constructor({ id, typeId, spec, homeTile, depotId = null, speedScale = 1 }) {
    this.id = id;
    this.typeId = typeId;
    this.spec = spec;
    this.service = spec.service;
    this.depotId = depotId;
    this.homeTile = { ...homeTile };
    this.baseTopSpeed = spec.speed * speedScale; // kafle/s przy speedFactor = 1
    this.speedModifier = 1; // zmęczenie załogi i pusty bak (ResourceLogic)
    this.acceleration = spec.acceleration * speedScale;

    this.state = VEHICLE_STATES.IDLE;
    this.position = { x: homeTile.x, y: homeTile.y };
    this.lastTile = { ...homeTile };
    this.heading = 0; // radiany, 0 = wschód
    this.speed = 0;
    this.path = null;
    this.pathIndex = 0; // indeks kolejnego kafla do osiągnięcia
    this.destination = null;
    this.incidentId = null;
    this.etaSec = 0;
    this.sceneTimerSec = 0;
    this.heldArrival = null; // przybycie wstrzymane do czasu odzyskania łączności
    this.waitingForRoute = false;
    this.stoppedAtLight = false; // stoi na czerwonym
    this.lostAtLightsSec = 0; // suma czasu straconego na światłach
    // Zasoby: { id: { value, capacity } }; zmęczenie 0-100 (ResourceLogic).
    this.resources = Object.fromEntries(
      (spec.resources ?? []).map((r) => [r.id, { value: r.capacity, capacity: r.capacity }]),
    );
    this.fatigue = 0;
    this.refilling = false;
    this.lowWarned = {};
    this.patientCapacity = spec.patientCapacity ?? 0;
    // Pacjenci na pokładzie: { count, need, incidentId, loadedAtSec, hospitalId } albo null.
    this.patients = null;
  }

  get topSpeed() {
    return this.baseTopSpeed * this.speedModifier;
  }

  get isMoving() {
    return (
      this.state === VEHICLE_STATES.EN_ROUTE ||
      this.state === VEHICLE_STATES.RETURNING ||
      this.state === VEHICLE_STATES.TRANSPORTING
    );
  }

  get nextTile() {
    return this.path && this.pathIndex < this.path.length ? this.path[this.pathIndex] : null;
  }

  // Pozostała trasa (od kolejnego kafla do celu).
  remainingPath() {
    return this.path ? this.path.slice(this.pathIndex) : [];
  }

  // Kafel, od którego liczy się nową trasę bez zawracania w pół kafla.
  routeOrigin() {
    return this.nextTile ?? this.lastTile;
  }

  setRoute(state, route, destination) {
    this.state = state;
    this.path = route.path;
    this.pathIndex = 0;
    this.destination = { ...destination };
    this.waitingForRoute = false;
    this.etaSec = estimateTravelSec(route.cost, this.topSpeed, this.acceleration);
  }

  // Stoi i czeka na odblokowanie drogi; dojeżdża tylko do środka bieżącego kafla.
  waitForRoute(stopTile = this.lastTile) {
    this.path = [{ ...stopTile }];
    this.pathIndex = 0;
    this.waitingForRoute = true;
  }

  setOnScene(durationSec) {
    this.state = VEHICLE_STATES.ON_SCENE;
    this.sceneTimerSec = durationSec;
    this.clearPath();
  }

  // Stoi z pacjentami na pokładzie (po załadunku albo odrzuceniu w szpitalu).
  setLoaded() {
    this.state = VEHICLE_STATES.LOADED;
    this.destination = null;
    this.clearPath();
  }

  setIdle() {
    this.state = VEHICLE_STATES.IDLE;
    this.incidentId = null;
    this.destination = null;
    this.clearPath();
  }

  clearPath() {
    this.path = null;
    this.pathIndex = 0;
    this.speed = 0;
    this.etaSec = 0;
    this.waitingForRoute = false;
  }

  // Pojazd stoi na środku kafla i następny kafel to skrzyżowanie z czerwonym.
  blockedByLight(canEnter) {
    const t = this.nextTile;
    if (!canEnter || !t) return false;
    const atCenter = this.position.x === this.lastTile.x && this.position.y === this.lastTile.y;
    if (!atCenter || (t.x === this.lastTile.x && t.y === this.lastTile.y)) return false;
    return !canEnter(this.lastTile, t);
  }

  stopAtLight(dtSec) {
    this.speed = 0;
    this.stoppedAtLight = true;
    this.lostAtLightsSec += dtSec;
  }

  // dtSec: czas gry (po GameClock). speedFactorAt(x, y) -> mnożnik kafla.
  // canEnter(from, to) -> false = czerwone: pojazd staje na środku kafla `from`.
  // Zwraca 'arrived', 'sceneDone' albo null.
  update(dtSec, speedFactorAt, canEnter = null) {
    if (dtSec <= 0) return null;
    if (this.state === VEHICLE_STATES.ON_SCENE) {
      this.sceneTimerSec -= dtSec;
      return this.sceneTimerSec <= 0 ? 'sceneDone' : null;
    }
    if (!this.isMoving || !this.nextTile) return null;
    this.stoppedAtLight = false;
    if (this.blockedByLight(canEnter)) {
      this.stopAtLight(dtSec);
      return null;
    }

    const next = this.nextTile;
    const target = this.topSpeed * (speedFactorAt(next.x, next.y) || 1);
    const v0 = this.speed;
    const v1 =
      v0 < target
        ? Math.min(target, v0 + this.acceleration * dtSec)
        : Math.max(target, v0 - this.acceleration * dtSec);
    this.speed = v1;
    let dist = ((v0 + v1) / 2) * dtSec;
    this.etaSec = Math.max(0, this.etaSec - dtSec);

    while (dist > 0 && this.nextTile) {
      if (this.blockedByLight(canEnter)) {
        this.speed = 0;
        this.stoppedAtLight = true;
        break;
      }
      const t = this.nextTile;
      const dx = t.x - this.position.x;
      const dy = t.y - this.position.y;
      const d = Math.hypot(dx, dy);
      if (d > 0) this.heading = Math.atan2(dy, dx);
      if (dist >= d) {
        this.position = { x: t.x, y: t.y };
        this.lastTile = { x: t.x, y: t.y };
        this.pathIndex++;
        dist -= d;
      } else {
        this.position = {
          x: this.position.x + (dx / d) * dist,
          y: this.position.y + (dy / d) * dist,
        };
        dist = 0;
      }
    }
    if (this.nextTile) return null;
    this.speed = 0;
    return this.waitingForRoute ? null : 'arrived';
  }
}
