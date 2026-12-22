import { createSeededRng } from '../core/seededRng.js';
import { VEHICLE_STATES } from '../entities/Vehicle.js';
import { FpsGovernor, ObjectPool, segmentCapacity, yieldResponse } from './CivilianLogic.js';

const key = (x, y) => `${x},${y}`;
// Kierunek kroku: 0 = wschód, 1 = południe, 2 = zachód, 3 = północ.
const dirOf = (a, b) => (b.x > a.x ? 0 : b.y > a.y ? 1 : b.x < a.x ? 2 : 3);

// Wozy z włączonymi sygnałami (ustępują im auta cywilne): w drodze do zdarzenia i z pacjentami.
const SIREN_STATES = new Set([VEHICLE_STATES.EN_ROUTE, VEHICLE_STATES.TRANSPORTING]);
export const sirenVehicles = (vehicles) => vehicles.filter((v) => SIREN_STATES.has(v.state));

function makeCar(id) {
  return {
    id,
    serial: 0, // numer kolejnego użycia obiektu z puli (renderer resetuje obrót)
    active: false,
    style: 0,
    x: 0,
    y: 0,
    heading: 0,
    speed: 0,
    pull: 0, // 0-1: jak bardzo zjechał do krawędzi
    cur: null,
    path: null,
    idx: 1,
    progress: 0,
    claims: [],
    enteringSeg: null,
    stuckSec: 0,
    waitingAtLight: false,
    yielding: false,
  };
}

// Ruch cywilny (czysta logika): auta jadą po sieci dróg między losowymi punktami (Pathfinder),
// stoją na czerwonym (TrafficModel.canEnter), trzymają pas (jedno auto na pas i kafel),
// ich liczba na odcinku zależy od zatłoczenia, a przed wozami na sygnałach zwalniają i zjeżdżają.
// Nie używa RNG dyżuru ani nie wpływa na jego przebieg (deterministyczna symulacja zostaje).
// emergencies: () => [{ position: {x, y}, heading }] wozy z sygnałami.
export class CivilianTraffic {
  constructor({
    map,
    pathfinder,
    traffic,
    cfg,
    bus = null,
    emergencies = () => [],
    seed = cfg.seed,
  }) {
    this.map = map;
    this.pathfinder = pathfinder;
    this.traffic = traffic;
    this.cfg = cfg;
    this.bus = bus;
    this.emergencies = emergencies;
    this.rng = createSeededRng(seed);
    this.maxCongestion = traffic.balance.maxCongestion;
    this.segments = traffic.segments;
    this.pool = new ObjectPool(cfg.maxCars, makeCar);
    this.cars = []; // aktywne
    this.governor = new FpsGovernor(cfg, cfg.maxCars);
    this.lanes = new Map(); // klucz pasa -> auto
    this.nodes = new Set((map.intersections ?? []).map((n) => key(n.tile.x, n.tile.y)));
    this.roadTiles = [];
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++)
        if (map.grid.isPassable(x, y)) this.roadTiles.push({ x, y });
    }
    this.capacity = this.segments.map(() => cfg.minSegmentCapacity);
    this.count = new Array(this.segments.length + 1).fill(0); // indeks = id odcinka
    this.pending = 0;
    this.serial = 0;
    this.spawnAcc = cfg.initialBurst;
    this.densityAcc = Infinity; // pierwsze przeliczenie od razu
    this.enabled = true;
    this.refreshDensity();
  }

  get limit() {
    return this.governor.limit;
  }

  get activeCount() {
    return this.cars.length;
  }

  setEnabled(on) {
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) {
      this.governor.reset();
      this.spawnAcc = this.cfg.initialBurst;
    } else this.clear();
  }

  clear() {
    for (let i = this.cars.length - 1; i >= 0; i--) this.finish(this.cars[i], i);
  }

  // rawMs: czas rzeczywisty klatki (ochrona FPS); scaledMs: czas gry (0 przy pauzie).
  update(rawMs, scaledMs) {
    if (!this.enabled) return;
    const change = this.governor.sample(rawMs);
    if (change) this.applyLimit(change);
    if (!(scaledMs > 0)) return;
    let left = scaledMs / 1000;
    while (left > 1e-9) {
      const dt = Math.min(left, this.cfg.maxStepSec);
      this.step(dt);
      left -= dt;
    }
  }

  applyLimit(change) {
    while (this.cars.length > change.limit) this.finish(this.cars.at(-1), this.cars.length - 1);
    this.bus?.emit('traffic:civilian-throttled', change);
  }

  step(dt) {
    this.densityAcc += dt;
    if (this.densityAcc >= this.cfg.densityRefreshSec) this.refreshDensity();
    const sirens = this.emergencies();
    for (let i = this.cars.length - 1; i >= 0; i--) this.updateCar(this.cars[i], i, dt, sirens);
    this.spawn(dt);
  }

  // Pojemność odcinków wg bieżącego zatłoczenia (Zielona Fala i zdarzenia masowe zmieniają ją na żywo).
  refreshDensity() {
    this.densityAcc = 0;
    for (const seg of this.segments) {
      const mid = seg.tiles[Math.floor(seg.tiles.length / 2)];
      const congestion = mid ? this.traffic.congestionAt(mid.x, mid.y) : 0;
      this.capacity[seg.id - 1] = segmentCapacity(
        seg.tiles.length,
        congestion,
        this.cfg,
        this.maxCongestion,
      );
    }
  }

  // --- pojawianie się ---

  spawn(dt) {
    const c = this.cfg;
    this.spawnAcc = Math.min(this.spawnAcc + dt * c.spawnPerSec, c.initialBurst + 1);
    while (
      this.spawnAcc >= 1 &&
      this.cars.length + this.pending < this.limit &&
      this.pending < c.maxPendingPaths
    ) {
      this.spawnAcc--;
      if (!this.requestCar()) {
        this.spawnAcc = 0; // brak wolnych odcinków: spróbuj za chwilę
        break;
      }
    }
  }

  totalCapacity() {
    return this.capacity.reduce((a, b) => a + b, 0);
  }

  // Odcinek wybierany losowo z wagą = brak aut do docelowej gęstości.
  pickSegment() {
    if (this.cars.length + this.pending >= this.totalCapacity()) return null; // łączny cel gęstości
    let total = 0;
    const weights = this.segments.map((seg) => {
      const deficit = seg.tiles.length ? this.capacity[seg.id - 1] - this.count[seg.id] : 0;
      const w = Math.max(0, deficit);
      total += w;
      return w;
    });
    if (total <= 0) return null;
    let r = this.rng() * total;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r < 0) return this.segments[i];
    }
    return null;
  }

  requestCar() {
    const seg = this.pickSegment();
    if (!seg) return false;
    const start = seg.tiles[Math.floor(this.rng() * seg.tiles.length)];
    const end = this.pickDestination(start);
    if (!end || !this.pathfinder.isDrivable(start.x, start.y)) return false;
    this.pending++;
    this.pathfinder
      .findPath(start, end)
      .then((route) => this.addCar(route))
      .catch(() => {})
      .finally(() => {
        this.pending--;
      });
    return true;
  }

  pickDestination(from) {
    const { minTripTiles, tripTries } = this.cfg;
    for (let i = 0; i < tripTries; i++) {
      const t = this.roadTiles[Math.floor(this.rng() * this.roadTiles.length)];
      if (Math.abs(t.x - from.x) + Math.abs(t.y - from.y) < minTripTiles) continue;
      if (this.pathfinder.isDrivable(t.x, t.y)) return t;
    }
    return null;
  }

  addCar(route) {
    if (!this.enabled || !route || route.path.length < 2) return;
    if (this.cars.length >= this.limit) return;
    const [a, b] = route.path;
    const lane = this.laneKey(a, dirOf(a, b));
    if (this.lanes.has(lane)) return;
    const car = this.pool.acquire();
    if (!car) return;
    Object.assign(car, {
      serial: ++this.serial,
      active: true,
      style: Math.floor(this.rng() * this.cfg.colorVariants),
      cur: { x: a.x, y: a.y },
      path: route.path,
      idx: 1,
      progress: 0,
      speed: 0,
      pull: 0,
      claims: [lane],
      enteringSeg: null,
      stuckSec: 0,
      waitingAtLight: false,
      yielding: false,
      x: a.x,
      y: a.y,
      heading: Math.atan2(b.y - a.y, b.x - a.x),
    });
    this.lanes.set(lane, car);
    this.bump(this.segOf(a), 1);
    this.cars.push(car);
  }

  // --- pasy i odcinki ---

  segOf(tile) {
    return this.traffic.segmentOfTile.get(key(tile.x, tile.y))?.id ?? null;
  }

  bump(segId, delta) {
    if (segId !== null) this.count[segId] += delta;
  }

  isNode(tile) {
    return this.nodes.has(key(tile.x, tile.y));
  }

  // Skrzyżowanie mieści jedno auto naraz; na zwykłym kaflu każdy kierunek ma własny pas.
  laneKey(tile, dir) {
    return this.isNode(tile) ? `n${key(tile.x, tile.y)}` : `${key(tile.x, tile.y)},${dir}`;
  }

  laneFree(tile, dir, car) {
    const owner = this.lanes.get(this.laneKey(tile, dir));
    return !owner || owner === car;
  }

  // --- ruch ---

  // Czemu auto nie może ruszyć z środka kafla: 'road' | 'light' | 'yield' | 'lane' | null.
  blockReason(car, next, yieldFactor) {
    if (!this.pathfinder.isDrivable(next.x, next.y)) return 'road';
    if (!this.traffic.canEnter(car.cur, next)) return 'light';
    if (yieldFactor === 0) return 'yield';
    const dir = dirOf(car.cur, next);
    if (!this.laneFree(next, dir, car)) return 'lane';
    if (this.isNode(next)) {
      // Nie wjeżdżaj na skrzyżowanie, jeśli za nim nie ma miejsca (blokowanie skrzyżowań).
      const after = car.path[car.idx + 1];
      if (after) {
        if (!this.laneFree(after, dirOf(next, after), car)) return 'lane';
      }
    }
    return null;
  }

  // Najsilniejsza reakcja na wozy z sygnałami: { factor, intensity }.
  yieldState(car, sirens) {
    let factor = 1;
    let intensity = 0;
    for (const s of sirens) {
      const r = yieldResponse(car.x - s.position.x, car.y - s.position.y, s.heading, this.cfg);
      factor = Math.min(factor, r.factor);
      intensity = Math.max(intensity, r.intensity);
    }
    // Nie zatrzymuj się na samym skrzyżowaniu (zablokowałbyś je): tam tylko zwalniaj.
    const next = car.path[car.idx];
    const onNode = this.isNode(car.cur) || (car.progress > 0 && next && this.isNode(next));
    if (onNode && factor === 0) factor = this.cfg.yield.minSpeedFactor;
    return { factor, intensity };
  }

  updateCar(car, index, dt, sirens) {
    const c = this.cfg;
    const { factor, intensity } = this.yieldState(car, sirens);
    car.yielding = intensity > 0;
    const pullStep = c.yield.pullRatePerSec * dt;
    const pullTarget = car.yielding ? 1 : 0;
    car.pull += Math.max(-pullStep, Math.min(pullStep, pullTarget - car.pull));

    const first = car.path[car.idx];
    if (!first) return this.finish(car, index);
    const speedFactor = this.map.grid.getSpeedFactor(first.x, first.y) || 1;
    const target =
      c.speedTilesPerSec * speedFactor * this.traffic.speedMultiplier(first.x, first.y) * factor;
    const v0 = car.speed;
    const rate = (v0 < target ? c.accelerationTilesPerSec2 : c.brakingTilesPerSec2) * dt;
    car.speed = v0 < target ? Math.min(target, v0 + rate) : Math.max(target, v0 - rate);
    let dist = ((v0 + car.speed) / 2) * dt;
    car.waitingAtLight = false;
    let blocked = false;

    for (let guard = 0; dist > 1e-9 || car.progress === 0; guard++) {
      if (guard > c.maxStepsPerFrame) break;
      if (car.progress === 0) {
        const next = car.path[car.idx];
        if (!next) return this.finish(car, index);
        const why = this.blockReason(car, next, factor);
        if (why) {
          car.speed = 0;
          car.waitingAtLight = why === 'light';
          blocked = why === 'road' || why === 'lane';
          break;
        }
        if (dist <= 1e-9) break;
        this.beginStep(car, next);
      }
      const need = 1 - car.progress;
      if (dist >= need) {
        dist -= need;
        if (this.arrive(car)) return this.finish(car, index);
      } else {
        car.progress += dist;
        dist = 0;
      }
    }

    car.stuckSec = blocked ? car.stuckSec + dt : 0;
    if (car.stuckSec > c.patienceSec) return this.finish(car, index);
    this.place(car);
  }

  beginStep(car, next) {
    const lane = this.laneKey(next, dirOf(car.cur, next));
    this.lanes.set(lane, car);
    car.claims.push(lane);
    car.heading = Math.atan2(next.y - car.cur.y, next.x - car.cur.x);
    const seg = this.segOf(next);
    if (seg !== null && seg !== this.segOf(car.cur)) {
      this.bump(seg, 1);
      car.enteringSeg = seg;
    }
  }

  // Dojazd do środka kolejnego kafla; true = koniec trasy.
  arrive(car) {
    const old = car.cur;
    const next = car.path[car.idx];
    const lane = car.claims.shift();
    if (this.lanes.get(lane) === car) this.lanes.delete(lane);
    const oldSeg = this.segOf(old);
    if (oldSeg !== null && oldSeg !== this.segOf(next)) this.bump(oldSeg, -1);
    car.enteringSeg = null;
    car.cur = { x: next.x, y: next.y };
    car.idx++;
    car.progress = 0;
    return car.idx >= car.path.length;
  }

  place(car) {
    const next = car.path[car.idx];
    if (car.progress > 0 && next) {
      car.x = car.cur.x + (next.x - car.cur.x) * car.progress;
      car.y = car.cur.y + (next.y - car.cur.y) * car.progress;
    } else {
      car.x = car.cur.x;
      car.y = car.cur.y;
    }
  }

  finish(car, index) {
    for (const lane of car.claims) if (this.lanes.get(lane) === car) this.lanes.delete(lane);
    car.claims = [];
    this.bump(this.segOf(car.cur), -1);
    if (car.enteringSeg !== null) this.bump(car.enteringSeg, -1);
    car.enteringSeg = null;
    car.active = false;
    car.path = null;
    this.cars.splice(index, 1);
    this.pool.release(car);
  }
}
