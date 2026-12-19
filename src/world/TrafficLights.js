// Sygnalizacja świetlna: maszyna stanów na każde skrzyżowanie (czysta logika).
// Oś A = ruch poziomy (wschód-zachód), oś B = pionowy (północ-południe).
export const AXES = Object.freeze({ A: 'A', B: 'B' });
export const LIGHT = Object.freeze({ GREEN: 'green', YELLOW: 'yellow', RED: 'red', OFF: 'off' });

// Fazy cyklu: kto ma jakie światło.
const PHASES = [
  { id: 'aGreen', a: LIGHT.GREEN, b: LIGHT.RED, next: 1, long: true },
  { id: 'aYellow', a: LIGHT.YELLOW, b: LIGHT.RED, next: 2, long: false },
  { id: 'bGreen', a: LIGHT.RED, b: LIGHT.GREEN, next: 3, long: true },
  { id: 'bYellow', a: LIGHT.RED, b: LIGHT.YELLOW, next: 0, long: false },
];
const EPS = 1e-9;
const MAX_STEPS = 64;

// Oś jazdy po kroku z kafla `from` na kafel `to`.
export function axisOfStep(from, to) {
  return from.x !== to.x ? AXES.A : AXES.B;
}

export class TrafficLight {
  // cycle: { greenSec, yellowSec }; offsetSec przesuwa fazę względem innych skrzyżowań.
  constructor(id, { greenSec, yellowSec }, offsetSec = 0) {
    this.id = id;
    this.greenSec = greenSec;
    this.yellowSec = yellowSec;
    this.phase = 0;
    this.elapsed = 0; // czas w bieżącej fazie
    this.forcedAxis = null; // Zielona Fala: oś, która ma zielone
    this.forcedLeft = 0; // ile jeszcze trwa wymuszenie
    this.releaseLeft = 0; // żółte dla osi wymuszonej po zakończeniu
    this.powered = true; // awaria zasilania: światła nie świecą, skrzyżowanie jest bez priorytetu
    this.advanceSnap(this.snapshot(), offsetSec, true);
  }

  get cycleSec() {
    return 2 * (this.greenSec + this.yellowSec);
  }

  phaseSec(phase) {
    return PHASES[phase].long ? this.greenSec : this.yellowSec;
  }

  snapshot() {
    return {
      phase: this.phase,
      elapsed: this.elapsed,
      forcedAxis: this.forcedAxis,
      forcedLeft: this.forcedLeft,
      releaseLeft: this.releaseLeft,
    };
  }

  // Zmienia migawkę o dt s; zwraca ją. apply=true zapisuje wynik w świetle.
  advanceSnap(snap, dt, apply = false) {
    let left = dt;
    for (let i = 0; left > EPS && i < MAX_STEPS * 4; i++) {
      const step = Math.min(left, this.nextBoundary(snap));
      snap.elapsed += step;
      if (snap.forcedLeft > 0) snap.forcedLeft = Math.max(0, snap.forcedLeft - step);
      else if (snap.releaseLeft > 0) snap.releaseLeft = Math.max(0, snap.releaseLeft - step);
      if (snap.elapsed >= this.phaseSec(snap.phase) - EPS) {
        snap.phase = PHASES[snap.phase].next;
        snap.elapsed = 0;
      }
      left -= step;
    }
    if (snap.forcedLeft === 0 && snap.forcedAxis && snap.releaseLeft === 0) snap.forcedAxis = null;
    if (apply) {
      this.phase = snap.phase;
      this.elapsed = snap.elapsed;
      this.forcedAxis = snap.forcedAxis;
      this.forcedLeft = snap.forcedLeft;
      this.releaseLeft = snap.releaseLeft;
    }
    return snap;
  }

  // Czas do najbliższej zmiany czegokolwiek (faza cyklu, koniec wymuszenia).
  nextBoundary(snap) {
    let t = this.phaseSec(snap.phase) - snap.elapsed;
    if (snap.forcedLeft > 0) t = Math.min(t, snap.forcedLeft);
    else if (snap.releaseLeft > 0) t = Math.min(t, snap.releaseLeft);
    return Math.max(t, EPS);
  }

  update(dtSec) {
    if (dtSec > 0) this.advanceSnap(this.snapshot(), dtSec, true);
  }

  // Światło osi w migawce: wymuszenie ma pierwszeństwo przed cyklem.
  lightIn(snap, axis) {
    if (snap.forcedAxis) {
      if (snap.forcedLeft > 0) return axis === snap.forcedAxis ? LIGHT.GREEN : LIGHT.RED;
      return axis === snap.forcedAxis ? LIGHT.YELLOW : LIGHT.RED;
    }
    return PHASES[snap.phase][axis.toLowerCase()];
  }

  lightFor(axis) {
    if (!this.powered) return LIGHT.OFF;
    return this.lightIn(this.snapshot(), axis);
  }

  // Wymusza zielone dla osi na durationSec (potem krótkie żółte dla tej osi).
  forceGreen(axis, durationSec) {
    if (!this.powered) return false;
    this.forcedAxis = axis;
    this.forcedLeft = durationSec;
    this.releaseLeft = this.yellowSec;
    return true;
  }

  // Kończy wymuszenie od razu (przechodzi do żółtego dla osi wymuszonej).
  release() {
    if (this.forcedAxis && this.forcedLeft > 0) this.forcedLeft = 0;
  }

  // Ile sekund trzeba odczekać przed wjazdem na oś, jeśli pojazd dotrze za
  // inSec s (0 = można jechać). Przewidywanie bez zmiany stanu.
  waitFor(axis, inSec = 0) {
    if (!this.powered) return 0;
    const snap = this.advanceSnap(this.snapshot(), Math.max(0, inSec));
    let waited = 0;
    for (let i = 0; i < MAX_STEPS; i++) {
      if (this.lightIn(snap, axis) === LIGHT.GREEN) return waited;
      const step = this.nextBoundary(snap);
      this.advanceSnap(snap, step);
      waited += step;
    }
    return waited;
  }

  // Bez zasilania pojazd może wjechać (zwalnia - zob. PowerGrid), bez gwarancji pierwszeństwa.
  canEnter(axis) {
    return !this.powered || this.lightFor(axis) === LIGHT.GREEN;
  }
}

// Wszystkie skrzyżowania mapy. cycle: balance.traffic.lightCycle.
export class TrafficLights {
  constructor(intersections, cycle) {
    this.lights = new Map();
    const total = 2 * (cycle.greenSec + cycle.yellowSec);
    for (const n of intersections) {
      const offset = (n.id * cycle.offsetStepSec) % total;
      const light = new TrafficLight(n.id, cycle, offset);
      light.tile = { x: n.tile.x, y: n.tile.y };
      this.lights.set(n.id, light);
    }
    this.byTile = new Map(intersections.map((n) => [`${n.tile.x},${n.tile.y}`, n.id]));
  }

  get(id) {
    return this.lights.get(id) ?? null;
  }

  idAt(x, y) {
    return this.byTile.get(`${x},${y}`) ?? null;
  }

  update(dtSec) {
    for (const light of this.lights.values()) light.update(dtSec);
  }

  // Czy z kafla `from` wolno wjechać na kafel `to` (czerwone zatrzymuje).
  canEnter(from, to) {
    const id = this.idAt(to.x, to.y);
    if (id === null) return true;
    return this.lights.get(id).canEnter(axisOfStep(from, to));
  }
}
