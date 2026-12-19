// Przebieg jednej minigry: timer, kary, wynik. Czysta logika, bez Phasera.
const MS_PER_SEC = 1000;

export const FINISH_REASONS = Object.freeze({
  COMPLETED: 'completed',
  TIMEOUT: 'timeout',
  ABORTED: 'aborted',
});

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

// durationSec musi mieścić się w balance.minigameDurationSec; penalties: balance.minigames.
export function validateDuration(type, durationSec, limits) {
  if (!(durationSec >= limits.min && durationSec <= limits.max)) {
    throw new Error(
      `Minigra "${type}": czas ${durationSec} s poza zakresem ${limits.min}-${limits.max} s`,
    );
  }
  return durationSec;
}

export class MinigameRun {
  // penalties: { abort, timeout } - punkty kary z balance.minigames.
  constructor({ type, incidentId = null, durationSec, penalties }) {
    this.type = type;
    this.incidentId = incidentId;
    this.durationSec = durationSec;
    this.penaltyTable = penalties;
    this.elapsedSec = 0;
    this.penalties = [];
    this.partialScore = 0;
    this.partialEffects = {};
    this.finished = false;
    this.outcome = null;
  }

  get remainingSec() {
    return Math.max(0, this.durationSec - this.elapsedSec);
  }

  // Minigra raportuje postęp; liczy się przy upływie czasu.
  setPartial({ score, effects }) {
    if (score !== undefined) this.partialScore = clamp01(score);
    if (effects !== undefined) this.partialEffects = effects;
  }

  addPenalty(id, points) {
    if (!this.finished) this.penalties.push({ id, points });
  }

  // rawDeltaMs: czas rzeczywisty (minigra nie podlega skali GameClock).
  tick(rawDeltaMs) {
    if (this.finished) return null;
    this.elapsedSec = Math.min(this.durationSec, this.elapsedSec + rawDeltaMs / MS_PER_SEC);
    if (this.elapsedSec < this.durationSec) return null;
    return this.finish({
      success: false,
      score: this.partialScore,
      effects: this.partialEffects,
      reason: FINISH_REASONS.TIMEOUT,
      penalty: ['timeout', this.penaltyTable.timeout],
    });
  }

  complete({ success, score, effects = {} }) {
    return this.finish({
      success: Boolean(success),
      score: success && score === undefined ? 1 : score,
      effects,
      reason: FINISH_REASONS.COMPLETED,
    });
  }

  // Esc: porażka z karą, bez zasług częściowych.
  abort() {
    return this.finish({
      success: false,
      score: 0,
      effects: { outcome: 'failed' },
      reason: FINISH_REASONS.ABORTED,
      penalty: ['aborted', this.penaltyTable.abort],
    });
  }

  // Jednorazowo; kolejne wywołania zwracają null.
  finish({ success, score, effects, reason, penalty }) {
    if (this.finished) return null;
    if (penalty) this.penalties.push({ id: penalty[0], points: penalty[1] });
    this.finished = true;
    this.outcome = {
      type: this.type,
      incidentId: this.incidentId,
      success,
      score: clamp01(score),
      timeUsed: this.elapsedSec,
      penalties: this.penalties.map((p) => ({ ...p })),
      penaltyTotal: this.penalties.reduce((sum, p) => sum + p.points, 0),
      effects,
      reason,
    };
    return this.outcome;
  }
}
