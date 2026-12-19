import {
  CUT_RESULTS as C,
  RESCUE_PHASES as P,
  ZONE_KINDS as Z,
  activeZones,
  aggregateScore,
  bodyDistance,
  buildEffects,
  hitZone,
  nearestOf,
  scoreParts,
  victimState,
} from './RescueLogic.js';

// Przebieg: rozpoznanie -> zabezpieczenie -> cięcie. Kary trafiają do `drainPenalties()`.
// Czysta logika; scena tylko rysuje i przekazuje kliknięcia.
export class RescueSession {
  // scenario: wynik buildScenario; penalties: balance.minigames.penalties.
  constructor({ cfg, scenario, penalties }) {
    this.cfg = cfg;
    this.penalties = penalties;
    this.scenario = scenario;
    this.vehicle = scenario.vehicle;
    this.victims = scenario.victims.map((v) => ({ ...v }));
    this.zones = activeZones(cfg, { ...scenario, victims: this.victims });
    this.phase = P.RECON;
    this.elapsedSec = 0;
    this.phaseSec = 0;
    this.lockSec = 0;
    this.pending = [];
    // rozpoznanie
    this.guess = null;
    this.marks = new Set();
    this.reconDone = false;
    this.typeOk = false;
    this.markHits = 0;
    this.markFalse = 0;
    // zabezpieczenie
    this.powerOff = false;
    this.batteryMisses = 0;
    this.chocks = new Set();
    // cięcie
    this.cutPillars = new Set();
    this.cleanCuts = 0;
    this.hazardCuts = 0;
    this.missCuts = 0;
    this.lastCut = null; // { x, y, result } do animacji
    this.extractionSec = null;
  }

  get length() {
    return this.vehicle.length;
  }

  get isDone() {
    return this.phase === P.DONE;
  }

  get isLocked() {
    return this.lockSec > 0;
  }

  get stabilized() {
    return this.chocks.size >= this.cfg.safety.chocksRequired;
  }

  get trapped() {
    return this.victims.filter((v) => !v.freed && v.injury < 1);
  }

  get victimStates() {
    return this.victims.map((v) => ({
      seatId: v.seatId,
      name: v.name,
      freed: v.freed,
      injury: v.injury,
      state: victimState(this.cfg, v.injury),
    }));
  }

  addPenalty(id) {
    this.pending.push({ id, points: this.penalties[id] });
  }

  drainPenalties() {
    return this.pending.splice(0);
  }

  update(dtSec) {
    if (this.isDone) return;
    this.elapsedSec += dtSec;
    this.phaseSec += dtSec;
    this.lockSec = Math.max(0, this.lockSec - dtSec);
    for (const v of this.trapped) v.injury += this.cfg.injury.perSec * dtSec;
    // Brak decyzji w limicie czasu fazy: przejście dalej z tym, co zrobiono.
    const limit = this.cfg.phaseSec[this.phase];
    if (limit !== undefined && this.phaseSec >= limit) {
      if (this.phase === P.RECON) this.finishRecon();
      else this.finishSafety();
    }
    this.checkEnd();
  }

  checkEnd() {
    if (this.isDone) return;
    if (this.trapped.length === 0) {
      this.phase = P.DONE;
      const freed = this.victims.filter((v) => v.freed);
      if (freed.length === this.victims.length) {
        this.extractionSec = Math.max(...freed.map((v) => v.freedAtSec));
      }
    }
  }

  // ---- krok 1: rozpoznanie ----
  setGuess(typeId) {
    if (this.phase === P.RECON && this.cfg.vehicles[typeId]) this.guess = typeId;
  }

  toggleMark(seatId) {
    if (this.phase !== P.RECON || !this.vehicle.seats.some((s) => s.id === seatId)) return;
    if (!this.marks.delete(seatId)) this.marks.add(seatId);
  }

  finishRecon() {
    if (this.phase !== P.RECON) return;
    this.typeOk = this.guess === this.scenario.typeId;
    const real = new Set(this.victims.map((v) => v.seatId));
    this.markHits = [...this.marks].filter((id) => real.has(id)).length;
    this.markFalse = this.marks.size - this.markHits;
    if (!this.typeOk) this.addPenalty('rescueTypeWrong');
    for (let i = 0; i < this.markFalse; i++) this.addPenalty('rescueFalseMark');
    this.reconDone = true;
    this.phase = P.SAFETY;
    this.phaseSec = 0;
  }

  // Wskazówka o akumulatorze zależy od rozpoznanego typu: błędny typ myli gracza.
  get batteryHint() {
    return this.cfg.vehicles[this.guess]?.battery.hint ?? null;
  }

  // Strefy widoczne dla gracza w kroku cięcia: poszkodowani tylko oznaczeni, poduszki i
  // instalacja tylko przy poprawnie rozpoznanym typie pojazdu.
  get knownZones() {
    return this.zones.filter((z) =>
      z.kind === Z.VICTIM ? this.marks.has(z.seatId) : this.reconDone && this.typeOk,
    );
  }

  // ---- krok 2: zabezpieczenie ----
  disconnectBattery(point) {
    if (this.phase !== P.SAFETY || this.powerOff) return { ok: false };
    const { battery } = this.vehicle;
    if (bodyDistance(point, battery, this.length) > battery.r) {
      this.batteryMisses++;
      this.addPenalty('rescueBatteryWrong');
      return { ok: false, reason: 'miss' };
    }
    this.powerOff = true;
    this.checkSafetyDone();
    return { ok: true };
  }

  placeChock(wheelId) {
    if (this.phase !== P.SAFETY || !this.vehicle.wheels.some((w) => w.id === wheelId)) {
      return { ok: false };
    }
    this.chocks.add(wheelId);
    this.checkSafetyDone();
    return { ok: true };
  }

  checkSafetyDone() {
    if (this.powerOff && this.stabilized) this.finishSafety();
  }

  // Pominięcie zabezpieczenia jest dozwolone, ale kosztuje i podnosi ryzyko cięcia.
  finishSafety() {
    if (this.phase !== P.SAFETY) return;
    if (!this.powerOff) this.addPenalty('rescueSafetySkipped');
    if (!this.stabilized) this.addPenalty('rescueSafetySkipped');
    this.phase = P.CUT;
    this.phaseSec = 0;
  }

  // ---- krok 3: cięcie ----
  // point: { x, y } w układzie nadwozia. -> { ok, result, zone?, pillar?, freed? }
  cut(point) {
    if (this.phase !== P.CUT) return { ok: false, reason: 'phase' };
    if (this.isLocked) return { ok: false, reason: 'locked' };
    const { injury, cut } = this.cfg;
    this.lockSec = cut.durationSec;
    const out = { ok: true, freed: [] };

    // Niestabilny pojazd przesuwa się przy każdym cięciu.
    if (!this.stabilized) {
      this.addPenalty('rescueUnstable');
      for (const v of this.trapped) v.injury += injury.unstableCut;
    }

    const zone = hitZone(this.zones, point, this.length);
    if (zone) {
      this.hazardCuts++;
      this.applyHazard(zone);
      Object.assign(out, { result: C.HAZARD, zone });
    } else {
      const { item } = nearestOf(
        this.vehicle.pillars.filter((p) => !this.cutPillars.has(p.id)),
        point,
        this.length,
      );
      if (item && bodyDistance(point, item, this.length) <= cut.snapRadius) {
        this.cleanCuts++;
        this.cutPillars.add(item.id);
        out.freed = this.releaseVictims();
        Object.assign(out, { result: C.CLEAN, pillar: item });
      } else {
        this.missCuts++;
        this.lockSec = Math.max(this.lockSec, cut.missLockSec);
        out.result = C.MISS;
      }
    }
    this.lastCut = { ...point, result: out.result };
    this.checkEnd();
    return out;
  }

  applyHazard(zone) {
    const { injury } = this.cfg;
    if (zone.kind === Z.VICTIM) {
      this.addPenalty('rescueCutVictim');
      const v = this.victims.find((x) => x.seatId === zone.seatId);
      if (v && !v.freed) v.injury += injury.victimHit;
    } else if (zone.kind === Z.WIRING) {
      this.addPenalty('rescueCutWiring');
      if (!this.powerOff) {
        // Przecięta instalacja pod napięciem rani wszystkich uwięzionych.
        this.addPenalty('rescueLiveWire');
        for (const v of this.trapped) v.injury += injury.liveWire;
      }
    } else {
      this.addPenalty('rescueCutAirbag');
      const nearest = nearestOf(this.trapped, zone, this.length).item;
      if (nearest) nearest.injury += injury.airbagHit;
    }
  }

  // Poszkodowany jest wolny, gdy przecięto dość słupków dających dostęp do jego miejsca.
  releaseVictims() {
    const freed = [];
    for (const v of this.trapped) {
      const done = this.vehicle.pillars.filter(
        (p) => this.cutPillars.has(p.id) && p.seats.includes(v.seatId),
      ).length;
      if (done >= this.cfg.cut.perVictim) {
        v.freed = true;
        v.freedAtSec = this.elapsedSec;
        freed.push(v.seatId);
      }
    }
    return freed;
  }

  // ---- ocena ----
  // final = koniec rozgrywki; wynik częściowy zostawia zgłoszenie otwarte (outcome: null).
  evaluate(final = this.isDone) {
    const parts = scoreParts(this.cfg, {
      reconDone: this.reconDone,
      typeOk: this.typeOk,
      markHits: this.markHits,
      markFalse: this.markFalse,
      victims: this.victims.length,
      victimList: this.victims,
      powerOff: this.powerOff,
      stabilized: this.stabilized,
      cleanCuts: this.cleanCuts,
      hazardCuts: this.hazardCuts,
      missCuts: this.missCuts,
      extractionSec: this.extractionSec,
    });
    const score = aggregateScore(this.cfg.scoring.weights, parts);
    const effects = buildEffects(this.cfg, {
      victimList: this.victims,
      extractionSec: this.extractionSec,
      foundVictims: this.markHits,
    });
    if (!final) effects.outcome = null;
    const allSaved = this.victims.length > 0 && this.victims.every((v) => v.freed && v.injury < 1);
    return {
      parts,
      score,
      effects,
      success: final && allSaved && score >= this.cfg.scoring.winScore,
    };
  }
}
