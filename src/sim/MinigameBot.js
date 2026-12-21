import { agentScore, buildScenario } from '../systems/FirefightLogic.js';
import { FIREFIGHT_PHASES as P, FirefightSession } from '../systems/FirefightSession.js';

const clampInt = (v, min, max) => Math.min(max, Math.max(min, Math.round(v)));

// Bot grający w minigry bez grafiki. Taktyczne gaszenie rozgrywa prawdziwa sesja
// (FirefightSession) sterowana prostą strategią i umiejętnością `skill` (balance.sim.skills);
// pozostałe minigi (ratownictwo) są modelowane prawdopodobieństwem sukcesu z `skill`,
// bo ich sesja wymaga sterowania myszą (patrz docs/balance-notes.md, ograniczenia).
export class MinigameBot {
  constructor({ balance, skill, rng }) {
    this.balance = balance;
    this.skill = skill;
    this.rng = rng;
  }

  // params: argument launcher.open (type, durationSec, extra). -> { durationSec, final, result, penalties }
  play(params) {
    if (params.type === 'firefight') return this.playFirefight(params);
    return this.playModel(params);
  }

  playFirefight({ durationSec, extra }) {
    const { balance } = this;
    const { rng } = this;
    const cfg = balance.minigames.types.firefight;
    const scenario = buildScenario({
      cfg,
      fireBalance: balance.fire,
      template: extra.template,
      severity: extra.incident?.severity ?? cfg.debugSeverity,
      fireTiles: extra.fireTiles,
      rng,
    });
    const session = new FirefightSession({
      cfg,
      scenario,
      rng,
      durationSec,
      penalties: balance.minigames.penalties,
    });
    const dt = balance.sim.minigameStepSec;
    const penalties = [];
    let t = 0;
    while (!session.isDone && t < durationSec) {
      this.steer(session, cfg, scenario, t);
      session.update(dt);
      penalties.push(...session.drainPenalties());
      t += dt;
    }
    const final = session.isDone;
    const evaluation = session.evaluate(final);
    return { durationSec: Math.min(t, durationSec), final, result: evaluation, penalties };
  }

  // Jeden krok decyzji gracza w danej fazie.
  steer(session, cfg, scenario, t) {
    const { skill, rng } = this;
    if (session.phase === P.RECON) {
      if (session.phaseSec >= skill.reconSec) session.advance();
    } else if (session.phase === P.AGENT) {
      if (session.phaseSec < skill.decisionSec) return;
      const agents = Object.keys(cfg.agents);
      const best = agents.reduce((a, b) =>
        agentScore(cfg, b, scenario.fireClass) > agentScore(cfg, a, scenario.fireClass) ? b : a,
      );
      session.chooseAgent(rng() < skill.agentAccuracy ? best : cfg.defaultAgent);
    } else if (session.phase === P.UNITS) {
      if (session.phaseSec < skill.decisionSec) return;
      const error = Math.round((rng() * 2 - 1) * skill.unitsError);
      const { min, max } = cfg.units;
      session.chooseUnits(clampInt(scenario.requiredUnits + error, min, max));
    } else if (session.phase === P.OPERATION) {
      this.operate(session, t);
    }
  }

  operate(session, t) {
    const { skill, rng } = this;
    const alive = session.sim.hotspots.filter((h) => h.hp > 0);
    const target = alive.sort((a, b) => b.hp - a.hp)[0];
    if (target) session.aim(target.x, target.y, true);
    else session.aim(0.5, 0.5, false);
    // Ewakuacja: poprawne wyjście z prawdopodobieństwem exitAccuracy.
    const { exits } = session.evac;
    if (session.evac.waiting.length > 0 && session.evac.cooldown <= 0) {
      const good = exits.filter((e) => !e.blocked);
      const pool = rng() < skill.exitAccuracy && good.length > 0 ? good : exits;
      session.sendGroup(pool[Math.floor(rng() * pool.length)].id);
    }
    const d = session.distress;
    if (d.state === 'active' && d.clockSec - d.atSec >= skill.reactionSec) session.pressDistress();
    void t;
  }

  // Modelowana minigra: sukces z prawdopodobieństwem rescueSuccess, czas = ułamek limitu.
  playModel({ durationSec }) {
    const { skill, rng } = this;
    const success = rng() < skill.rescueSuccess;
    const used = durationSec * skill.rescueTimeFraction;
    return {
      durationSec: used,
      final: true,
      result: {
        success,
        score: success ? 1 : 0,
        effects: { outcome: success ? 'success' : 'failed' },
      },
      penalties: [],
    };
  }
}
