// Zasoby jednostek: paliwo, woda/środek gaśniczy lub materiały medyczne, zmęczenie załogi.
// Czysta logika (bez Phasera). Definicje zasobów: spec.resources (data/vehicles.json),
// parametry: balance.resources. Stan trzyma Vehicle (v.resources, v.fatigue).
import { VEHICLE_STATES } from '../entities/Vehicle.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Liniowo od 1 (poniżej startAt) do `floor` (przy maksymalnym zmęczeniu).
function fatigueScale(fatigue, { startAt }, floor, max) {
  if (fatigue <= startAt) return 1;
  return 1 - (1 - floor) * clamp((fatigue - startAt) / (max - startAt), 0, 1);
}

export function fatigueSpeedFactor(fatigue, cfg) {
  return fatigueScale(
    fatigue,
    cfg.fatigue.speed,
    1 - cfg.fatigue.speed.maxReduction,
    cfg.fatigue.max,
  );
}

// Mnożnik wyniku minigry dla zmęczonej załogi (1 = bez kary).
export function minigameMultiplier(fatigue, cfg) {
  const m = cfg.fatigue.minigame;
  return fatigueScale(fatigue, m, m.minMultiplier, cfg.fatigue.max);
}

export function resourcePct(r) {
  return r.capacity > 0 ? r.value / r.capacity : 0;
}

// Pierwszy zasób poniżej minimum wysłania albo null (wtedy jednostkę można wysłać).
export function dispatchBlock(v) {
  for (const def of v.spec.resources ?? []) {
    const r = v.resources[def.id];
    if (r && resourcePct(r) < def.minPct) return { resourceId: def.id, name: def.name };
  }
  return null;
}

export function isResourceLow(v, id, cfg) {
  const r = v.resources[id];
  return Boolean(r) && resourcePct(r) < cfg.lowPct;
}

// Dla UI: paski zasobów i zmęczenia.
export function resourceStatus(v, cfg) {
  const bars = (v.spec.resources ?? []).map((def) => {
    const r = v.resources[def.id];
    return {
      id: def.id,
      name: def.name,
      pct: Math.round(resourcePct(r) * 100),
      low: resourcePct(r) < cfg.lowPct,
      blocked: resourcePct(r) < def.minPct,
    };
  });
  return {
    resources: bars,
    fatigue: Math.round(v.fatigue),
    tired: v.fatigue >= cfg.fatigue.warnAt,
    refilling: v.refilling,
    ready: dispatchBlock(v) === null,
  };
}

// Dolicza zmęczenie za przybycie na miejsce akcji.
export function addArrivalFatigue(v, cfg) {
  v.fatigue = clamp(v.fatigue + cfg.fatigue.perArrival, 0, cfg.fatigue.max);
}

// Jeden krok czasu gry: zużycie w jeździe i na miejscu, uzupełnianie w bazie, zmęczenie.
// -> zdarzenia: { type: 'low', resourceId } | { type: 'refilled' }.
export function tickResources(v, dtSec, cfg) {
  const events = [];
  if (dtSec <= 0 || !v.spec.resources) return events;
  const max = cfg.fatigue.max;
  const moving = v.isMoving && !v.waitingForRoute;
  const working = v.state === VEHICLE_STATES.ON_SCENE && !v.heldArrival;

  if (moving || working) {
    for (const def of v.spec.resources) {
      const r = v.resources[def.id];
      const rate = moving ? def.drivePerSec : def.scenePerSec;
      r.value = Math.max(0, r.value - rate * dtSec);
    }
    const rate = moving ? cfg.fatigue.perDriveSec : cfg.fatigue.perSceneSec;
    v.fatigue = clamp(v.fatigue + rate * dtSec, 0, max);
    v.refilling = false;
  } else if (v.state === VEHICLE_STATES.IDLE) {
    // Baza: uzupełnianie w czasie refillSec (ulepszenia skracają), załoga odpoczywa.
    const refillMul = 1 + (v.spec.refillPct ?? 0) / 100;
    const recoverMul = 1 + (v.spec.recoveryPct ?? 0) / 100;
    let full = true;
    for (const def of v.spec.resources) {
      const r = v.resources[def.id];
      r.value = Math.min(r.capacity, r.value + (r.capacity / cfg.refillSec) * refillMul * dtSec);
      if (r.value < r.capacity) full = false;
    }
    v.fatigue = Math.max(0, v.fatigue - cfg.fatigue.recoverPerSec * recoverMul * dtSec);
    const done = full && v.fatigue <= 0;
    if (v.refilling && done) events.push({ type: 'refilled' });
    v.refilling = !done;
  }

  for (const def of v.spec.resources) {
    const low = isResourceLow(v, def.id, cfg);
    if (low && !v.lowWarned[def.id]) events.push({ type: 'low', resourceId: def.id });
    v.lowWarned[def.id] = low;
  }
  const fuelEmpty = v.resources.fuel && v.resources.fuel.value <= 0;
  v.speedModifier = fatigueSpeedFactor(v.fatigue, cfg) * (fuelEmpty ? cfg.emptyFuelSpeedFactor : 1);
  return events;
}

// Skutki minigry skalowane zmęczeniem załogi (wynik i tempo gaszenia/ratowania).
export function scaleOutcome(outcome, multiplier) {
  if (multiplier >= 1) return outcome;
  const effects = { ...outcome.effects };
  if (effects.fireSuppress > 0) effects.fireSuppress *= multiplier;
  if (effects.peopleSaved > 0) effects.peopleSaved = Math.round(effects.peopleSaved * multiplier);
  return { ...outcome, score: outcome.score * multiplier, effects, fatigueMultiplier: multiplier };
}

// Walidacja wpisów resources z vehicles.json i balance.resources (scripts/validate-data.js).
export function validateResources(vehicles, cfg) {
  const problems = [];
  const add = (path, detail) => problems.push(`data: ${path}: ${detail}`);
  const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  for (const k of ['lowPct', 'refillSec', 'emptyFuelSpeedFactor']) {
    if (!pos(cfg?.[k])) add(`balance.resources.${k}`, 'liczba > 0');
  }
  const f = cfg?.fatigue ?? {};
  for (const k of ['max', 'perDriveSec', 'perSceneSec', 'perArrival', 'recoverPerSec', 'warnAt']) {
    if (!pos(f[k])) add(`balance.resources.fatigue.${k}`, 'liczba > 0');
  }
  for (const [k, field] of [
    ['speed', 'maxReduction'],
    ['minigame', 'minMultiplier'],
  ]) {
    const s = f[k];
    if (!s || !(s.startAt >= 0 && s.startAt < f.max))
      add(`fatigue.${k}.startAt`, '0 <= startAt < max');
    else if (!(s[field] > 0 && s[field] < 1)) add(`fatigue.${k}.${field}`, 'liczba z (0, 1)');
  }
  for (const [typeId, spec] of Object.entries(vehicles)) {
    if (!Array.isArray(spec.resources) || spec.resources.length === 0) {
      add(`vehicles.${typeId}.resources`, 'oczekiwano niepustej listy');
      continue;
    }
    const ids = new Set();
    for (const r of spec.resources) {
      const at = (k, d) => add(`vehicles.${typeId}.resources.${r?.id}.${k}`, d);
      if (!r?.id || ids.has(r.id)) at('id', 'brak lub duplikat');
      ids.add(r?.id);
      if (!r?.name) at('name', 'oczekiwano tekstu');
      if (!pos(r?.capacity)) at('capacity', 'liczba > 0');
      for (const k of ['drivePerSec', 'scenePerSec']) {
        if (!(r?.[k] >= 0)) at(k, 'liczba >= 0');
      }
      if (!(r?.minPct >= 0 && r.minPct < cfg?.lowPct)) at('minPct', 'liczba z [0, lowPct)');
    }
    if (!ids.has('fuel')) add(`vehicles.${typeId}.resources`, 'brak zasobu "fuel"');
  }
  return problems;
}
