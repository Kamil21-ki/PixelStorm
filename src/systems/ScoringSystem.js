// Ocena dyżuru: czas reakcji, uratowani, dobór jednostek, straty (czysta logika, bez Phasera).
// Parametry z balance.scoring; rekordy zgłoszeń zbiera ScoringSystem z EventBusa.

export const VERDICTS = Object.freeze({
  EXCELLENT: 'excellent',
  GOOD: 'good',
  SLOW: 'slow',
  WRONG_UNITS: 'wrongUnits',
  FAILED: 'failed',
  UNRESOLVED: 'unresolved',
});

export const CATEGORIES = Object.freeze(['reaction', 'rescue', 'dispatch', 'infrastructure']);
// Kategoria dodatkowa: liczy się tylko, gdy w dyżurze byli poszkodowani do przewiezienia.
export const TRANSPORT_CATEGORY = 'transport';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Czas reakcji (s) -> 0-1: do fastSec pełne punkty, od slowSec zero; brak przybycia = 0.
export function reactionScore(reactionSec, { fastSec, slowSec }) {
  if (reactionSec === null || reactionSec === undefined) return 0;
  if (reactionSec <= fastSec) return 1;
  return clamp01(1 - (reactionSec - fastSec) / (slowSec - fastSec));
}

// Dobór jednostek -> 0-1: odsetek pokrytych wymaganych służb minus kara za każdy zbędny wóz.
export function dispatchScore(requiredServices, sentServices, { wrongUnitPenalty }) {
  if (requiredServices.length === 0) return 1;
  if (sentServices.length === 0) return 0;
  const required = new Set(requiredServices);
  const covered = [...required].filter((s) => sentServices.includes(s)).length / required.size;
  const extra = sentServices.filter((s) => !required.has(s)).length;
  return clamp01(covered - extra * wrongUnitPenalty);
}

// Transport poszkodowanych -> { total, delivered, correctness, timing, score } (0-1) albo null.
// patients: { total, deliveries: [{ count, fit, deliverySec }] }; nieprzewiezieni liczą się jako 0.
// Poprawność: dopasowanie szpitala (cfg.fitCredit); czas: dowóz od załadunku do przyjęcia.
export function transportScore(patients, cfg) {
  if (!patients || !(patients.total > 0)) return null;
  const { total } = patients;
  const delivered = patients.deliveries.reduce((sum, d) => sum + d.count, 0);
  const sumOver = (pick) => patients.deliveries.reduce((sum, d) => sum + d.count * pick(d), 0);
  const correctness = sumOver((d) => cfg.fitCredit[d.fit] ?? 0) / total;
  const timing = sumOver((d) => reactionScore(d.deliverySec, cfg.delivery)) / total;
  return {
    total,
    delivered,
    correctness,
    timing,
    score: clamp01((1 - cfg.timeWeight) * correctness + cfg.timeWeight * timing),
  };
}

export function verdictFor(row, cfg) {
  const v = cfg.verdicts;
  if (row.outcome === 'unresolved') return VERDICTS.UNRESOLVED;
  if (row.outcome !== 'success') return VERDICTS.FAILED;
  if (row.dispatchScore < v.minDispatchScore) return VERDICTS.WRONG_UNITS;
  if (row.reactionSec === null || row.reactionSec > v.goodReactionSec) return VERDICTS.SLOW;
  if (row.reactionSec <= v.excellentReactionSec && row.dispatchScore >= 1) {
    return VERDICTS.EXCELLENT;
  }
  return VERDICTS.GOOD;
}

// Rekord zgłoszenia: { id, name, templateId, outcome, createdAtSec, arrivedAtSec|null,
// requiredServices[], sentServices[], peopleSaved, infrastructureLoss, patients? }.
// patients (opcjonalnie): { total, deliveries: [{ count, fit, deliverySec }] } - zob. transportScore.
// -> raport: wiersze tabeli, kategorie (0-1), punkty dyżuru.
export function buildReport(records, cfg) {
  const rows = records.map((r) => {
    const reactionSec =
      r.arrivedAtSec === null ? null : Math.max(0, r.arrivedAtSec - r.createdAtSec);
    const row = {
      id: r.id,
      name: r.name,
      templateId: r.templateId,
      outcome: r.outcome,
      reactionSec,
      requiredServices: r.requiredServices,
      sentServices: r.sentServices,
      reactionScore: reactionScore(reactionSec, cfg.reaction),
      dispatchScore: dispatchScore(r.requiredServices, r.sentServices, cfg.dispatch),
      peopleSaved: r.peopleSaved,
      infrastructureLoss: r.infrastructureLoss,
      transport: transportScore(r.patients, cfg.transport),
    };
    return { ...row, verdict: verdictFor(row, cfg) };
  });

  const total = rows.length;
  const mean = (pick) => (total ? rows.reduce((sum, r) => sum + pick(r), 0) / total : 0);
  const peopleSaved = rows.reduce((sum, r) => sum + r.peopleSaved, 0);
  const infrastructureLoss = rows.reduce((sum, r) => sum + r.infrastructureLoss, 0);
  const values = {
    reaction: mean((r) => r.reactionScore),
    rescue: mean((r) => (r.outcome === 'success' ? 1 : 0)),
    dispatch: mean((r) => r.dispatchScore),
    infrastructure: total ? clamp01(1 - infrastructureLoss / cfg.infrastructure.lossCap) : 0,
  };
  const withPatients = rows.filter((r) => r.transport);
  if (withPatients.length) {
    values[TRANSPORT_CATEGORY] =
      withPatients.reduce((sum, r) => sum + r.transport.score, 0) / withPatients.length;
  }
  const ids = Object.keys(values);
  const weights = { ...cfg.weights, [TRANSPORT_CATEGORY]: cfg.transport?.weight };
  const weightSum = ids.reduce((sum, c) => sum + weights[c], 0);
  const categories = Object.fromEntries(
    ids.map((c) => [
      c,
      {
        score: values[c],
        weight: weights[c],
        points: Math.round((cfg.maxScore * weights[c] * values[c]) / weightSum),
      },
    ]),
  );
  const categoryPoints = ids.reduce((sum, c) => sum + categories[c].points, 0);
  const patientsTotal = withPatients.reduce((sum, r) => sum + r.transport.total, 0);
  const patientsDelivered = withPatients.reduce((sum, r) => sum + r.transport.delivered, 0);
  const peoplePoints = peopleSaved * cfg.pointsPerPersonSaved;
  return {
    rows,
    categories,
    peopleSaved,
    patientsTotal,
    patientsDelivered,
    peoplePoints,
    infrastructureLoss,
    score: categoryPoints + peoplePoints,
    maxScore: cfg.maxScore,
  };
}

// Budżet do wydania na rozwój: gwiazdki + punkty; powtórka ukończonego dyżuru = ułamek.
export function budgetReward(report, stars, budgetCfg, { replay = false } = {}) {
  const base = budgetCfg.perStar[stars] + report.score * budgetCfg.perScorePoint;
  return Math.round(replay ? base * budgetCfg.replayFraction : base);
}

// Zbiera dane o zgłoszeniach z EventBusa. incidents: IncidentSystem (timeSec, get, active).
export class ScoringSystem {
  // transport: czy mapa ma szpitale (bez nich poszkodowani nie wchodzą do oceny).
  constructor({ incidents, bus, cfg, transport = false }) {
    Object.assign(this, { incidents, bus, cfg, transport });
    this.created = new Map(); // id -> sekunda zgłoszenia (= wykrycia)
    this.arrived = new Map(); // id -> sekunda przybycia pierwszego wozu
    this.closed = new Map(); // id -> rekord zamkniętego zgłoszenia
    this.handlers = [
      ['incident:created', ({ id }) => this.created.set(id, this.incidents.timeSec)],
      ['unit:arrived', (e) => this.onArrived(e)],
      ['incident:resolved', ({ id, outcome }) => this.onClosed(id, outcome)],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
  }

  onArrived({ incidentId }) {
    if (!incidentId || this.arrived.has(incidentId) || !this.created.has(incidentId)) return;
    this.arrived.set(incidentId, this.incidents.timeSec);
  }

  onClosed(id, outcome) {
    const incident = this.incidents.get(id);
    if (incident) this.closed.set(id, this.record(incident, outcome));
  }

  record(incident, outcome) {
    return {
      id: incident.id,
      name: incident.name,
      templateId: incident.templateId,
      outcome,
      createdAtSec: this.created.get(incident.id) ?? incident.createdAtSec,
      arrivedAtSec: this.arrived.get(incident.id) ?? null,
      requiredServices: [...incident.requiredServices],
      sentServices: incident.assignedUnits.map((u) => u.service),
      peopleSaved: incident.peopleSaved,
      infrastructureLoss: incident.infrastructureLoss,
    };
  }

  // Poszkodowani liczeni na bieżąco: karetki dowożą ich także po zamknięciu zgłoszenia.
  patientsOf(id) {
    const p = this.transport ? this.incidents.get(id)?.patients : null;
    return p ? { total: p.total, deliveries: p.deliveries.map((d) => ({ ...d })) } : null;
  }

  // Raport z zamkniętych zgłoszeń i niedokończonych (outcome "unresolved").
  report() {
    const open = this.incidents.active().map((i) => this.record(i, 'unresolved'));
    const records = [...this.closed.values(), ...open].map((r) => ({
      ...r,
      patients: this.patientsOf(r.id),
    }));
    records.sort((a, b) => a.createdAtSec - b.createdAtSec);
    return buildReport(records, this.cfg);
  }
}
