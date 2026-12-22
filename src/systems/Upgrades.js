// Drzewko ulepszeń centrum: walidacja katalogu, wymagania i efekty (czysta logika).
// Katalog = data/upgrades.json; stan = lista kupionych id.

export const FEATURE_IDS = Object.freeze(['lpr', 'drone']);
const EFFECT_TYPES = [
  'cameraSlots',
  'cameraFov',
  'cameraRange',
  'vehicle',
  'feature',
  'analystAccuracy',
];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isPos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

function checkEffect(e, ctx, add) {
  const vehicleIds = ctx.vehicleIds ?? [];
  if (!isObj(e) || !EFFECT_TYPES.includes(e.type)) {
    return add(`efekt: nieznany typ (dozwolone: ${EFFECT_TYPES.join(', ')})`);
  }
  if (e.type === 'cameraSlots' && !isPosInt(e.count))
    add('cameraSlots.count: liczba całkowita > 0');
  if (e.type === 'cameraFov' && !isPos(e.deg)) add('cameraFov.deg: liczba > 0');
  if (e.type === 'cameraRange' && !isPos(e.tiles)) add('cameraRange.tiles: liczba > 0');
  if (e.type === 'analystAccuracy' && !(isPos(e.pct) && e.pct <= 100))
    add('analystAccuracy.pct: liczba z (0, 100]');
  if (e.type === 'feature' && !FEATURE_IDS.includes(e.id)) {
    add(`feature.id: dozwolone ${FEATURE_IDS.join(', ')}`);
  }
  if (e.type === 'vehicle') {
    if (!vehicleIds.includes(e.vehicle)) add(`vehicle.vehicle: nieznany wóz "${e.vehicle}"`);
    for (const k of ['speedPct', 'accelerationPct', 'capacityPct', 'refillPct', 'recoveryPct']) {
      if (e[k] !== undefined && !isPos(e[k])) add(`vehicle.${k}: liczba > 0`);
    }
    if (e.capabilities !== undefined && !Array.isArray(e.capabilities)) {
      add('vehicle.capabilities: oczekiwano listy');
    }
  }
}

// ctx: { vehicleIds, slotIds (sloty mapy), baseSlotIds (kamery startowe dyżurów) }.
// -> lista komunikatów "ścieżka: opis" (pusta = poprawne).
export function validateUpgrades(data, ctx = {}) {
  const problems = [];
  const add = (path, detail) => problems.push(`data/upgrades.json: ${path}: ${detail}`);
  const branches = data.branches;
  const nodes = data.nodes;
  if (!isObj(branches) || Object.keys(branches).length === 0) add('branches', 'brak gałęzi');
  if (!isObj(nodes) || Object.keys(nodes).length === 0) {
    add('nodes', 'brak ulepszeń');
    return problems;
  }
  const placement = data.placementSlots;
  if (!Array.isArray(placement) || new Set(placement).size !== placement.length) {
    add('placementSlots', 'oczekiwano listy unikalnych id slotów');
  } else {
    for (const id of placement) {
      if (ctx.slotIds && !ctx.slotIds.includes(id))
        add('placementSlots', `slot ${id} nie istnieje na mapie`);
      if (ctx.baseSlotIds?.includes(id))
        add('placementSlots', `slot ${id} jest już kamerą startową`);
    }
  }

  let credits = 0;
  for (const [id, n] of Object.entries(nodes)) {
    const at = (field, detail) => add(`nodes.${id}.${field}`, detail);
    if (!isObj(branches) || !branches[n.branch]) at('branch', 'nieznana gałąź');
    if (!isPosInt(n.tier)) at('tier', 'liczba całkowita > 0');
    if (typeof n.name !== 'string' || !n.name) at('name', 'oczekiwano tekstu');
    if (typeof n.description !== 'string' || !n.description) at('description', 'oczekiwano tekstu');
    if (!isPosInt(n.cost)) at('cost', 'liczba całkowita > 0');
    if (n.minStars !== undefined && !(Number.isInteger(n.minStars) && n.minStars >= 0)) {
      at('minStars', 'liczba całkowita >= 0');
    }
    if (!Array.isArray(n.requires)) at('requires', 'oczekiwano listy id');
    else {
      for (const r of n.requires) {
        if (r === id) at('requires', 'ulepszenie nie może wymagać samego siebie');
        else if (!nodes[r]) at('requires', `nieznane ulepszenie "${r}"`);
        else if (nodes[r].tier >= n.tier) at('requires', `"${r}" musi mieć niższy tier`);
      }
    }
    if (!Array.isArray(n.effects) || n.effects.length === 0)
      at('effects', 'oczekiwano listy efektów');
    else {
      for (const e of n.effects) {
        checkEffect(e, ctx, (d) => at('effects', d));
        if (e?.type === 'cameraSlots' && isPosInt(e.count)) credits += e.count;
      }
    }
  }
  if (Array.isArray(placement) && credits > placement.length) {
    add('placementSlots', `za mało slotów (${placement.length}) na ${credits} kamer z ulepszeń`);
  }
  return problems;
}

// Sumuje efekty kupionych ulepszeń.
export function aggregateEffects(catalog, ownedIds) {
  const total = {
    cameraSlots: 0,
    cameraFovDeg: 0,
    cameraRangeTiles: 0,
    analystAccuracyPct: 0,
    vehicles: {},
    features: [],
  };
  for (const id of ownedIds) {
    for (const e of catalog.nodes[id]?.effects ?? []) {
      if (e.type === 'cameraSlots') total.cameraSlots += e.count;
      else if (e.type === 'cameraFov') total.cameraFovDeg += e.deg;
      else if (e.type === 'cameraRange') total.cameraRangeTiles += e.tiles;
      else if (e.type === 'analystAccuracy') total.analystAccuracyPct += e.pct;
      else if (e.type === 'feature') total.features.push(e.id);
      else if (e.type === 'vehicle') {
        const v = (total.vehicles[e.vehicle] ??= {
          speedPct: 0,
          accelerationPct: 0,
          capabilities: [],
        });
        v.speedPct += e.speedPct ?? 0;
        v.accelerationPct += e.accelerationPct ?? 0;
        for (const k of RESOURCE_BONUSES) if (e[k]) v[k] = (v[k] ?? 0) + e[k];
        v.capabilities.push(...(e.capabilities ?? []));
      }
    }
  }
  return total;
}

// Bonusy zasobów (pojemność, tempo uzupełniania, odpoczynek załogi) w % - patrz ResourceLogic.
const RESOURCE_BONUSES = ['capacityPct', 'refillPct', 'recoveryPct'];
const round3 = (v) => Math.round(v * 1000) / 1000;

// Kopia vehicles.json z bonusami floty (prędkość, przyspieszenie, wyposażenie).
export function applyVehicleEffects(vehicleSpecs, effects) {
  return Object.fromEntries(
    Object.entries(vehicleSpecs).map(([typeId, spec]) => {
      const bonus = effects.vehicles[typeId];
      if (!bonus) return [typeId, spec];
      return [
        typeId,
        {
          ...spec,
          speed: round3(spec.speed * (1 + bonus.speedPct / 100)),
          acceleration: round3(spec.acceleration * (1 + bonus.accelerationPct / 100)),
          capabilities: [...new Set([...spec.capabilities, ...bonus.capabilities])],
          ...(spec.resources && {
            resources: spec.resources.map((r) => ({
              ...r,
              capacity: round3(r.capacity * (1 + (bonus.capacityPct ?? 0) / 100)),
            })),
            refillPct: bonus.refillPct ?? 0,
            recoveryPct: bonus.recoveryPct ?? 0,
          }),
        },
      ];
    }),
  );
}

// Czy ulepszenie można kupić. -> { ok: true } | { ok: false, reason, missing? }.
// reason: unknown | owned | locked (brak wymaganych ulepszeń) | stars | funds.
export function checkPurchase(catalog, node, { owned, budget, totalStars }) {
  const n = catalog.nodes[node];
  if (!n) return { ok: false, reason: 'unknown' };
  if (owned.includes(node)) return { ok: false, reason: 'owned' };
  const missing = n.requires.filter((r) => !owned.includes(r));
  if (missing.length) return { ok: false, reason: 'locked', missing };
  const needStars = n.minStars ?? 0;
  if (totalStars < needStars) return { ok: false, reason: 'stars', needStars };
  if (budget < n.cost) return { ok: false, reason: 'funds', needBudget: n.cost - budget };
  return { ok: true };
}
