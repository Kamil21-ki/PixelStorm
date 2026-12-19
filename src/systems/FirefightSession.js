import {
  DistressEvent,
  Evacuation,
  FirefightSim,
  agentScore,
  aggregateScore,
  buildEffects,
  distressPart,
  timePart,
  unitsScore,
} from './FirefightLogic.js';

export const FIREFIGHT_PHASES = Object.freeze({
  RECON: 'recon',
  AGENT: 'agent',
  UNITS: 'units',
  OPERATION: 'operation',
  DONE: 'done',
});
const P = FIREFIGHT_PHASES;

// Maszyna stanów minigry (rozpoznanie -> środek -> jednostki -> akcja). Czysta logika.
// Kary (zły środek, zła droga, przegapione zagrożenie) trafiają do `drainPenalties()`.
export class FirefightSession {
  // penalties: balance.minigames.penalties (punkty kar wg id).
  constructor({ cfg, scenario, rng, durationSec, penalties }) {
    this.cfg = cfg;
    this.penalties = penalties;
    this.scenario = scenario;
    this.rng = rng;
    this.durationSec = durationSec;
    this.phase = P.RECON;
    this.phaseSec = 0;
    this.elapsedSec = 0;
    this.operationSec = 0;
    this.finishedAtSec = null;
    this.agent = null;
    this.agentAuto = false;
    this.units = null;
    this.sim = null;
    this.evac = null;
    this.distress = null;
    this.pending = [];
    this.flags = { wrongAgent: false, distressMissed: false };
  }

  get phaseLimitSec() {
    return this.cfg.phaseSec[this.phase] ?? null;
  }

  get phaseRemainingSec() {
    return this.phaseLimitSec === null ? null : Math.max(0, this.phaseLimitSec - this.phaseSec);
  }

  get isDone() {
    return this.phase === P.DONE;
  }

  setPhase(phase) {
    this.phase = phase;
    this.phaseSec = 0;
  }

  advance() {
    if (this.phase === P.RECON) this.setPhase(P.AGENT);
  }

  chooseAgent(id) {
    if (this.phase !== P.AGENT || !this.cfg.agents[id]) return false;
    this.agent = id;
    this.setPhase(P.UNITS);
    return true;
  }

  chooseUnits(n) {
    if (this.phase !== P.UNITS) return false;
    const { min, max } = this.cfg.units;
    this.units = Math.min(max, Math.max(min, Math.round(n)));
    this.sim = new FirefightSim({
      cfg: this.cfg,
      scenario: this.scenario,
      agent: this.agent,
      units: this.units,
    });
    this.evac = new Evacuation({ cfg: this.cfg, scenario: this.scenario, rng: this.rng });
    this.distress = new DistressEvent({
      atSec: this.scenario.distressAtSec,
      limitSec: this.cfg.distress.respondLimitSec,
    });
    this.setPhase(P.OPERATION);
    return true;
  }

  aim(x, y, firing) {
    if (this.phase === P.OPERATION) this.sim.aim(x, y, firing);
  }

  sendGroup(exitId) {
    return this.phase === P.OPERATION && this.evac.send(exitId);
  }

  pressDistress() {
    return this.phase === P.OPERATION && this.distress.press();
  }

  penalize(id) {
    this.pending.push({ id, points: this.penalties[id] });
  }

  drainPenalties() {
    return this.pending.splice(0);
  }

  update(dt) {
    if (this.isDone) return;
    this.elapsedSec += dt;
    this.phaseSec += dt;
    if (this.phase === P.OPERATION) {
      this.updateOperation(dt);
      return;
    }
    // Brak decyzji w limicie czasu: automatyczny, zwykle gorszy wybór.
    if (this.phaseRemainingSec > 0) return;
    if (this.phase === P.RECON) this.advance();
    else if (this.phase === P.AGENT) {
      this.agentAuto = true;
      this.chooseAgent(this.cfg.defaultAgent);
    } else if (this.phase === P.UNITS) this.chooseUnits(this.cfg.units.default);
  }

  updateOperation(dt) {
    this.operationSec += dt;
    this.sim.update(dt);
    const wrong = this.evac.update(dt);
    for (let i = 0; i < wrong; i++) this.penalize('wrongExit');
    this.distress.update(dt);
    if (this.sim.wrongAgentHit && !this.flags.wrongAgent) {
      this.flags.wrongAgent = true;
      this.penalize('wrongAgent');
    }
    if (this.distress.state === 'missed' && !this.flags.distressMissed) {
      this.flags.distressMissed = true;
      this.penalize('distressMissed');
    }
    const fightOver = this.sim.extinguished || this.sim.outOfAgent;
    // Zagrożenie strażaka zawsze musi się rozstrzygnąć (reakcja albo przegapienie).
    const distressSettled = ['responded', 'missed'].includes(this.distress.state);
    if (fightOver && this.evac.done && distressSettled) {
      this.finishedAtSec = this.elapsedSec;
      this.setPhase(P.DONE);
    }
  }

  // Składowe oceny 0-1; przed wyborem środka/jednostek brakujące = 0.
  parts() {
    const { cfg, scenario } = this;
    const atSec = this.finishedAtSec ?? this.elapsedSec;
    const remaining = 1 - atSec / this.durationSec;
    return {
      agent: this.agent ? agentScore(cfg, this.agent, scenario.fireClass) : 0,
      units: this.units ? unitsScore(cfg, this.units, scenario.requiredUnits) : 0,
      time: this.sim ? timePart(cfg, this.sim.progress, remaining) : 0,
      saved: this.evac ? this.evac.saved / scenario.people : 0,
      mayday: this.distress ? distressPart(cfg, this.distress) : 0,
    };
  }

  // Wynik bieżący (częściowy przy timeoucie) albo końcowy. `final` = gracz doprowadził do końca.
  evaluate(final = this.isDone) {
    const parts = this.parts();
    const score = aggregateScore(this.cfg.scoring.weights, parts);
    const progress = this.sim?.progress ?? 0;
    const extinguished = Boolean(this.sim?.extinguished);
    const effects = buildEffects(this.cfg, {
      progress,
      fireTotal: this.scenario.fireTotal,
      peopleSaved: this.evac?.saved ?? 0,
    });
    // Wynik częściowy zostawia zgłoszenie otwarte; końcowy zamyka je wg win / lose.
    if (!final) effects.outcome = null;
    return {
      parts,
      score,
      effects,
      success: final && extinguished && score >= this.cfg.scoring.winScore,
    };
  }
}
