import { seedFromText } from '../core/dailySeed.js';
import { createSeededRng } from '../core/seededRng.js';
import { SEVERITY_LIMITS } from '../entities/Incident.js';

// Generator zgłoszeń trybu bez końca i wyzwania dnia (czysta logika).
// cfg: balance.endless. Zgłoszenie nr n zależy tylko od ziarna, numeru i czasu poprzedniego,
// więc działania gracza (i inne losowania w grze) nie zmieniają przebiegu.

// Krzywa trudności w chwili timeSec.
export function difficultyAt(timeSec, curve) {
  const { intervalStartSec, intervalMinSec, intervalHalfLifeSec } = curve;
  const decay = 0.5 ** (timeSec / intervalHalfLifeSec);
  const limitProgress = Math.min(1, timeSec / curve.timeLimitRampSec);
  return {
    intervalSec: intervalMinSec + (intervalStartSec - intervalMinSec) * decay,
    severityBonus: Math.min(curve.severityBonusMax, Math.floor(timeSec / curve.severityStepSec)),
    timeLimitScale: 1 - (1 - curve.timeLimitScaleMin) * limitProgress,
  };
}

// Szablon podniesiony o bonus powagi i ze skróconym limitem czasu.
export function hardenTemplate(template, { severityBonus = 0, timeLimitScale = 1 }) {
  const raise = (v) => Math.min(SEVERITY_LIMITS.max, v + severityBonus);
  return {
    ...template,
    severity: { min: raise(template.severity.min), max: raise(template.severity.max) },
    timeLimitSec: Math.round(template.timeLimitSec * timeLimitScale),
  };
}

// candidates(templateId) -> kafle, na których szablon może powstać.
export function createEndlessGenerator({ cfg, templates, candidates, seed }) {
  let index = 0;
  let previousSec = 0;
  let pending = null;

  function build() {
    const rng = createSeededRng(seedFromText(`${seed}:${index}`));
    const gap =
      index === 0
        ? cfg.firstSpawnSec
        : difficultyAt(previousSec, cfg.curve).intervalSec *
          (1 + cfg.curve.intervalJitter * (rng() * 2 - 1));
    const atSec = previousSec + gap;
    const unlocked = cfg.pool.filter(
      (e) => e.fromSec <= atSec && templates[e.templateId] && candidates(e.templateId).length,
    );
    if (unlocked.length === 0) throw new Error('EndlessGenerator: pusta pula zgłoszeń');
    let r = rng() * unlocked.reduce((sum, e) => sum + e.weight, 0);
    const { templateId } = unlocked.find((e) => (r -= e.weight) < 0) ?? unlocked.at(-1);
    const tiles = candidates(templateId);
    const position = tiles[Math.floor(rng() * tiles.length)];
    const { severityBonus, timeLimitScale } = difficultyAt(atSec, cfg.curve);
    // Ten sam rng losuje potem powagę i atrybuty ukryte zgłoszenia.
    return { atSec, templateId, position, severityBonus, timeLimitScale, rng };
  }

  return {
    peek() {
      pending ??= build();
      return pending;
    },
    take() {
      const item = this.peek();
      pending = null;
      previousSec = item.atSec;
      index += 1;
      return item;
    },
  };
}

// Błędy konfiguracji balance.endless -> lista komunikatów.
export function validateEndless(cfg, templates) {
  if (!cfg) return ['data/balance.json: brak sekcji "endless"'];
  const problems = [];
  const fail = (msg) => problems.push(`data/balance.json, endless: ${msg}`);
  if (!cfg.pool?.some((e) => e.fromSec <= cfg.firstSpawnSec)) {
    fail('pool: brak szablonu dostępnego od pierwszego zgłoszenia');
  }
  for (const e of cfg.pool ?? []) {
    if (!templates[e.templateId]) fail(`pool: nieznany szablon "${e.templateId}"`);
    if (!(e.weight > 0 && e.fromSec >= 0)) {
      fail(`pool "${e.templateId}": weight > 0, fromSec >= 0`);
    }
  }
  const c = cfg.curve ?? {};
  const positive = [
    'intervalStartSec',
    'intervalMinSec',
    'intervalHalfLifeSec',
    'severityStepSec',
    'timeLimitRampSec',
  ];
  for (const key of positive) if (!(c[key] > 0)) fail(`curve.${key}: oczekiwano liczby > 0`);
  if (!(c.intervalMinSec <= c.intervalStartSec)) fail('curve: intervalMinSec <= intervalStartSec');
  if (!(c.intervalJitter >= 0 && c.intervalJitter < 1)) fail('curve.intervalJitter: 0-1');
  if (!(c.timeLimitScaleMin > 0 && c.timeLimitScaleMin <= 1)) fail('curve.timeLimitScaleMin: 0-1');
  if (!(cfg.loss?.limit > 0)) fail('loss.limit: oczekiwano liczby > 0');
  return problems;
}
