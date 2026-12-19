import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { Campaign, newCampaignState } from '../src/systems/Campaign.js';
import {
  ScoringSystem,
  VERDICTS,
  budgetReward,
  buildReport,
  dispatchScore,
  reactionScore,
} from '../src/systems/ScoringSystem.js';
import { balance } from './support/incidentSetup.js';

const cfg = balance.scoring;

const record = (over = {}) => ({
  id: 'inc-1',
  name: 'Pożar',
  templateId: 'officeFire',
  outcome: 'success',
  createdAtSec: 0,
  arrivedAtSec: 30,
  requiredServices: ['fire'],
  sentServices: ['fire'],
  peopleSaved: 0,
  infrastructureLoss: 0,
  ...over,
});

describe('reactionScore / dispatchScore', () => {
  it('reakcja: pełne punkty do progu, liniowy spadek, zero po progu i bez przybycia', () => {
    const { fastSec, slowSec } = cfg.reaction;
    expect(reactionScore(fastSec, cfg.reaction)).toBe(1);
    expect(reactionScore(slowSec, cfg.reaction)).toBe(0);
    expect(reactionScore((fastSec + slowSec) / 2, cfg.reaction)).toBeCloseTo(0.5);
    expect(reactionScore(null, cfg.reaction)).toBe(0);
  });

  it('dobór: pokrycie wymaganych służb minus kara za zbędny wóz', () => {
    const d = cfg.dispatch;
    expect(dispatchScore(['fire', 'ambulance'], ['fire', 'ambulance'], d)).toBe(1);
    expect(dispatchScore(['fire', 'ambulance'], ['fire'], d)).toBe(0.5);
    expect(dispatchScore(['fire'], ['fire', 'police'], d)).toBeCloseTo(1 - d.wrongUnitPenalty);
    expect(dispatchScore(['fire'], ['police'], d)).toBe(0);
    expect(dispatchScore(['fire'], [], d)).toBe(0);
  });
});

describe('buildReport: scenariusze dyżuru', () => {
  it('dyżur wzorowy: pełne kategorie, maksymalny wynik, werdykt "wzorowo"', () => {
    const report = buildReport(
      [record({ arrivedAtSec: 20, peopleSaved: 3 }), record({ id: 'inc-2', arrivedAtSec: 40 })],
      cfg,
    );
    expect(report.rows.map((r) => r.verdict)).toEqual([VERDICTS.EXCELLENT, VERDICTS.EXCELLENT]);
    for (const c of Object.values(report.categories)) expect(c.score).toBe(1);
    expect(report.peopleSaved).toBe(3);
    expect(report.score).toBe(cfg.maxScore + 3 * cfg.pointsPerPersonSaved);
  });

  it('dyżur przegrany: nieudane i niezakończone zgłoszenia nie dają punktów', () => {
    const report = buildReport(
      [
        record({ outcome: 'timeout', arrivedAtSec: null, sentServices: [] }),
        record({ id: 'inc-2', outcome: 'unresolved', arrivedAtSec: null, sentServices: [] }),
      ],
      cfg,
    );
    expect(report.rows.map((r) => r.verdict)).toEqual([VERDICTS.FAILED, VERDICTS.UNRESOLVED]);
    expect(report.categories.reaction.score).toBe(0);
    expect(report.categories.rescue.score).toBe(0);
    expect(report.categories.dispatch.score).toBe(0);
    expect(report.score).toBe(Math.round((cfg.maxScore * cfg.weights.infrastructure) / 1));
  });

  it('wolna reakcja i błędny dobór obniżają wynik oraz dają właściwe werdykty', () => {
    const report = buildReport(
      [
        record({ arrivedAtSec: 100 }), // dobrze (<= goodReactionSec)
        record({ id: 'inc-2', arrivedAtSec: 200 }), // za wolno
        record({ id: 'inc-3', sentServices: ['police'], arrivedAtSec: 30 }), // błędny dobór
      ],
      cfg,
    );
    expect(report.rows.map((r) => r.verdict)).toEqual([
      VERDICTS.GOOD,
      VERDICTS.SLOW,
      VERDICTS.WRONG_UNITS,
    ]);
    expect(report.categories.rescue.score).toBe(1);
    expect(report.categories.reaction.score).toBeLessThan(1);
    expect(report.categories.dispatch.score).toBeCloseTo(2 / 3);
  });

  it('straty w infrastrukturze: spadek kategorii proporcjonalnie do limitu', () => {
    const cap = cfg.infrastructure.lossCap;
    const half = buildReport([record({ infrastructureLoss: cap / 2 })], cfg);
    expect(half.categories.infrastructure.score).toBeCloseTo(0.5);
    const over = buildReport([record({ infrastructureLoss: cap * 3 })], cfg);
    expect(over.categories.infrastructure.score).toBe(0);
    expect(over.infrastructureLoss).toBe(cap * 3);
  });

  it('czas reakcji liczony od zgłoszenia do przybycia, nie ujemny', () => {
    const [row] = buildReport([record({ createdAtSec: 50, arrivedAtSec: 95 })], cfg).rows;
    expect(row.reactionSec).toBe(45);
  });

  it('pusty dyżur: zero punktów', () => {
    expect(buildReport([], cfg).score).toBe(0);
  });
});

describe('ScoringSystem (zdarzenia)', () => {
  function setup() {
    const bus = new EventEmitter();
    const incidents = {
      timeSec: 0,
      list: new Map(),
      get: (id) => incidents.list.get(id) ?? null,
      active: () => [...incidents.list.values()].filter((i) => !i.closed),
    };
    const add = (id, extra = {}) => {
      incidents.list.set(id, {
        id,
        name: `Zgłoszenie ${id}`,
        templateId: 't',
        createdAtSec: incidents.timeSec,
        requiredServices: ['fire'],
        assignedUnits: [{ unitId: 'u1', service: 'fire' }],
        peopleSaved: 2,
        infrastructureLoss: 10,
        closed: false,
        ...extra,
      });
      bus.emit('incident:created', { id });
    };
    const scoring = new ScoringSystem({ incidents, bus, cfg });
    return { bus, incidents, add, scoring };
  }

  it('zbiera czas przybycia pierwszego wozu i wynik zamknięcia', () => {
    const { bus, incidents, add, scoring } = setup();
    incidents.timeSec = 10;
    add('a');
    incidents.timeSec = 40;
    bus.emit('unit:arrived', { unitId: 'u1', incidentId: 'a' });
    incidents.timeSec = 90;
    bus.emit('unit:arrived', { unitId: 'u2', incidentId: 'a' }); // drugi wóz nie zmienia czasu
    incidents.get('a').closed = true;
    bus.emit('incident:resolved', { id: 'a', outcome: 'success' });
    const report = scoring.report();
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0].reactionSec).toBe(30);
    expect(report.rows[0].verdict).toBe(VERDICTS.EXCELLENT);
    expect(report.peopleSaved).toBe(2);
  });

  it('niezakończone zgłoszenie trafia do raportu jako "unresolved"', () => {
    const { add, scoring } = setup();
    add('a', { assignedUnits: [] });
    const [row] = scoring.report().rows;
    expect(row.outcome).toBe('unresolved');
    expect(row.verdict).toBe(VERDICTS.UNRESOLVED);
  });

  it('destroy odpina nasłuch', () => {
    const { bus, add, scoring } = setup();
    scoring.destroy();
    add('a');
    bus.emit('unit:arrived', { unitId: 'u1', incidentId: 'a' });
    expect(scoring.arrived.size).toBe(0);
  });
});

describe('budżet za dyżur', () => {
  const report = buildReport([record({ peopleSaved: 2 })], cfg);

  it('gwiazdki + punkty; powtórka płaci ułamek', () => {
    const full = budgetReward(report, 3, cfg.budget);
    expect(full).toBe(Math.round(cfg.budget.perStar[3] + report.score * cfg.budget.perScorePoint));
    expect(budgetReward(report, 3, cfg.budget, { replay: true })).toBe(
      Math.round(full * cfg.budget.replayFraction),
    );
    expect(budgetReward(report, 1, cfg.budget)).toBeLessThan(full);
  });

  it('Campaign.awardShift: pierwsze ukończenie pełne, powtórka i niezaliczony obniżone', () => {
    const state = newCampaignState(cfg.budget);
    const catalog = { nodes: {}, placementSlots: [] };
    const campaign = new Campaign({ state, catalog, budgetCfg: cfg.budget });
    const start = campaign.budget;
    const first = campaign.awardShift({ shiftId: 's1', stars: 3, report });
    expect(first.reduced).toBe(false);
    expect(campaign.budget).toBe(start + first.earned);
    const again = campaign.awardShift({ shiftId: 's1', stars: 3, report });
    expect(again.reduced).toBe(true);
    expect(again.earned).toBeLessThan(first.earned);
    const failed = campaign.awardShift({ shiftId: 's2', stars: 0, report });
    expect(failed.reduced).toBe(true);
    expect(campaign.progress.stars('s1')).toBe(3);
    expect(campaign.progress.isCompleted('s2')).toBe(false);
  });
});
