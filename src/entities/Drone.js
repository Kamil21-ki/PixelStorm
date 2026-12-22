// Dron zwiadowczy: lot w linii prostej (nie po drogach), bateria i własny stożek widzenia.
// Czysta logika; specyfikacja z data/drones.json. Pozycje w kaflach, czas w sekundach gry.
import { Camera } from './Camera.js';

export const DRONE_STATES = Object.freeze({
  READY: 'ready',
  OUTBOUND: 'outbound',
  WATCHING: 'watching',
  RETURNING: 'returning',
  CHARGING: 'charging',
});

const RAD = 180 / Math.PI;
const EPS = 1e-9;

export class Drone {
  constructor({ id, label, baseTile, spec }) {
    this.id = id;
    this.label = label;
    this.spec = spec;
    this.base = { x: baseTile.x, y: baseTile.y };
    this.state = DRONE_STATES.READY;
    this.battery = spec.batterySec; // pozostały czas lotu
    this.target = null;
    this.incidentId = null;
    // Stożek jak w kamerze AI; budynki nie przesłaniają widoku z góry.
    this.eye = new Camera({
      id,
      label,
      slot: { id, tile: this.base },
      directionDeg: 0,
      fovDeg: spec.fovDeg,
      rangeTiles: spec.visionRangeTiles,
    });
  }

  get position() {
    return this.eye.position;
  }

  get airborne() {
    return this.state !== DRONE_STATES.READY && this.state !== DRONE_STATES.CHARGING;
  }

  get batteryPct() {
    return Math.round((100 * this.battery) / this.spec.batterySec);
  }

  flightSec(from, to) {
    return Math.hypot(to.x - from.x, to.y - from.y) / this.spec.speedTilesPerSec;
  }

  get etaSec() {
    if (this.state === DRONE_STATES.OUTBOUND) return this.flightSec(this.position, this.target);
    if (this.state === DRONE_STATES.RETURNING) return this.flightSec(this.position, this.base);
    return null;
  }

  // Powód odmowy startu albo null. W locie można zmienić cel, jeśli starczy baterii.
  refusal(target) {
    if (this.state === DRONE_STATES.CHARGING) return 'charging';
    const need = this.flightSec(this.position, target) + this.flightSec(target, this.base);
    return need > this.battery + EPS ? 'outOfRange' : null;
  }

  sendTo(target, incidentId = null) {
    if (this.refusal(target)) return false;
    this.target = { x: target.x, y: target.y };
    this.incidentId = incidentId;
    this.state = DRONE_STATES.OUTBOUND;
    this.face(this.target);
    return true;
  }

  sees(point) {
    return this.airborne && this.eye.sees(point);
  }

  face(point) {
    const dx = point.x - this.position.x;
    const dy = point.y - this.position.y;
    if (Math.hypot(dx, dy) > EPS) this.turn(Math.atan2(dy, dx) * RAD);
  }

  turn(deg) {
    this.eye.directionDeg = ((deg % 360) + 360) % 360;
    this.eye.touch();
  }

  // Ruch w stronę punktu przez dt sekund. -> true po dotarciu.
  moveTowards(point, dt) {
    const dx = point.x - this.position.x;
    const dy = point.y - this.position.y;
    const dist = Math.hypot(dx, dy);
    const step = this.spec.speedTilesPerSec * dt;
    const arrived = dist <= step + EPS;
    this.position.x = arrived ? point.x : this.position.x + (dx / dist) * step;
    this.position.y = arrived ? point.y : this.position.y + (dy / dist) * step;
    this.eye.touch();
    return arrived;
  }

  returnHome() {
    this.state = DRONE_STATES.RETURNING;
    this.incidentId = null;
    this.face(this.base);
  }

  // Jeden krok symulacji. -> 'arrived' | 'returning' | 'landed' | 'ready' | null
  update(dt) {
    const S = DRONE_STATES;
    if (dt <= 0 || this.state === S.READY) return null;
    if (this.state === S.CHARGING) {
      const rate = this.spec.batterySec / this.spec.rechargeSec;
      this.battery = Math.min(this.spec.batterySec, this.battery + rate * dt);
      if (this.battery < this.spec.batterySec) return null;
      this.state = S.READY;
      return 'ready';
    }
    this.battery = Math.max(0, this.battery - dt);
    if (this.state === S.RETURNING) {
      if (!this.moveTowards(this.base, dt)) return null;
      this.state = S.CHARGING;
      this.target = null;
      return 'landed';
    }
    // Automatyczny powrót, gdy baterii zostało tylko na drogę do bazy.
    if (this.battery <= this.flightSec(this.position, this.base) + EPS) {
      this.returnHome();
      return 'returning';
    }
    if (this.state === S.WATCHING) {
      this.turn(this.eye.directionDeg + this.spec.scanDegPerSec * dt); // rozglądanie w zawisie
      return null;
    }
    if (!this.moveTowards(this.target, dt)) return null;
    this.state = S.WATCHING;
    return 'arrived';
  }
}
