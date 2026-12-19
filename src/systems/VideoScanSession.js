import {
  SCAN_VERDICTS as V,
  buildScene,
  judgeClassification,
  recommendServices,
  scoreScan,
} from './VideoScanLogic.js';

// Przebieg skanowania: ramki pojawiają się w czasie, gracz je klasyfikuje.
// Kary trafiają do `drainPenalties()`. Czysta logika.
export class VideoScanSession {
  // attributes: [{ id, name, addsService }]; knownServices: służby znane dyspozytorowi.
  constructor({ cfg, attributes, knownServices, severity, rng, penalties }) {
    this.cfg = cfg;
    this.penalties = penalties;
    this.attributes = attributes;
    this.knownServices = knownServices;
    this.scene = buildScene({ cfg, attributes, severity, rng });
    this.elapsedSec = 0;
    this.lockSec = 0; // weryfikacja fałszywego alarmu blokuje klasyfikowanie
    this.results = new Map(); // id obiektu -> { chosen, verdict }
    this.revealed = [];
    this.pending = [];
    this.finished = false;
  }

  update(dtSec) {
    if (this.finished) return;
    this.elapsedSec += dtSec;
    this.lockSec = Math.max(0, this.lockSec - dtSec);
    if (this.isAllHandled()) this.finish();
  }

  get isLocked() {
    return this.lockSec > 0;
  }

  // Obiekty z już pojawioną ramką AI.
  get visibleObjects() {
    return this.scene.objects.filter((o) => o.appearSec <= this.elapsedSec);
  }

  isAllHandled() {
    return this.scene.objects.every((o) => this.results.has(o.id));
  }

  // -> { ok, verdict?, revealed?, reason? }
  classify(objectId, chosenClass) {
    if (this.finished) return { ok: false, reason: 'finished' };
    if (this.isLocked) return { ok: false, reason: 'locked' };
    const object = this.visibleObjects.find((o) => o.id === objectId);
    if (!object || !this.cfg.classes[chosenClass]) return { ok: false, reason: 'unknown' };
    if (this.results.has(objectId)) return { ok: false, reason: 'handled' };
    const verdict = judgeClassification(object, chosenClass);
    this.results.set(objectId, { chosen: chosenClass, verdict });
    let revealed = null;
    if (verdict === V.CORRECT && object.attributeId) {
      revealed = object.attributeId;
      this.revealed.push(revealed);
    } else if (verdict === V.WRONG) {
      this.pending.push({ id: 'scanWrong', points: this.penalties.scanWrong });
    } else if (verdict === V.FALSE_ALARM) {
      this.pending.push({ id: 'scanFalseAlarm', points: this.penalties.scanFalseAlarm });
      this.lockSec = this.cfg.falseAlarmLockSec;
    }
    return { ok: true, verdict, revealed };
  }

  drainPenalties() {
    return this.pending.splice(0);
  }

  // Koniec analizy: prawdziwe obiekty bez trafnej klasyfikacji to przeoczenia (kara).
  finish() {
    if (this.finished) return;
    this.finished = true;
    for (const o of this.scene.objects) {
      if (o.attributeId && this.results.get(o.id)?.verdict !== V.CORRECT) {
        this.pending.push({ id: 'scanMissed', points: this.penalties.scanMissed });
      }
    }
  }

  get recommendedUnits() {
    return recommendServices(this.knownServices, this.attributes, this.revealed);
  }

  count(verdict) {
    return [...this.results.values()].filter((r) => r.verdict === verdict).length;
  }

  // -> { score, success, effects }. Skutki nigdy nie zamykają zgłoszenia (outcome: null).
  evaluate() {
    const { score } = scoreScan({
      cfg: this.cfg,
      truths: this.scene.objects.filter((o) => o.attributeId).length,
      hits: this.count(V.CORRECT),
      wrongs: this.count(V.WRONG),
      falseAlarms: this.count(V.FALSE_ALARM),
      objectCount: this.scene.objects.length,
    });
    return {
      score,
      success: score >= this.cfg.scoring.winScore,
      effects: {
        outcome: null,
        revealedAttributes: [...this.revealed],
        recommendedUnits: this.recommendedUnits,
      },
    };
  }
}
