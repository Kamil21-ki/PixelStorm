// Ratownictwo techniczne: czysta logika (bez Phasera). Scenariusz wraku z parametrów
// zgłoszenia, strefy niebezpieczne, ocena cięcia, stan poszkodowanych, wynik i skutki.
// Wszystkie liczby w balance.minigames.types.rescue. Współrzędne: 0-1 w obrębie nadwozia
// (x wzdłuż długości, y w poprzek); odległości liczone w "szerokościach nadwozia".
export const RESCUE_PHASES = Object.freeze({
  RECON: 'recon',
  SAFETY: 'safety',
  CUT: 'cut',
  DONE: 'done',
});

export const ZONE_KINDS = Object.freeze({ VICTIM: 'victim', WIRING: 'wiring', AIRBAG: 'airbag' });
export const CUT_RESULTS = Object.freeze({ CLEAN: 'clean', HAZARD: 'hazard', MISS: 'miss' });
export const VICTIM_STATES = Object.freeze({
  STABLE: 'stable',
  SERIOUS: 'serious',
  CRITICAL: 'critical',
  DEAD: 'dead',
});

const Z = ZONE_KINDS;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);
const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));

// Odległość w szerokościach nadwozia; length = długość / szerokość nadwozia.
export const bodyDistance = (a, b, length) => Math.hypot((a.x - b.x) * length, a.y - b.y);

export function pickWeighted(weights, rng) {
  const entries = Object.entries(weights);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let roll = rng() * total;
  for (const [key, w] of entries) {
    roll -= w;
    if (roll < 0) return key;
  }
  return entries.at(-1)[0];
}

// Strefy niebezpieczne danego scenariusza: poszkodowani, aktywne poduszki i instalacja.
export function activeZones(cfg, scenario) {
  return [
    ...scenario.victims.map((v) => ({
      id: `victim:${v.seatId}`,
      kind: Z.VICTIM,
      x: v.x,
      y: v.y,
      r: cfg.victimRadius,
      seatId: v.seatId,
    })),
    ...scenario.wiring.map((w) => ({ ...w, kind: Z.WIRING })),
    ...scenario.airbags.map((a) => ({ ...a, kind: Z.AIRBAG })),
  ];
}

// Słupek jest wyraźnie bezpieczny, gdy leży poza strefami także na skraju zasięgu przyciągania.
export const isPillarClear = (cfg, pillar, zones, length) =>
  zones.every((z) => bodyDistance(pillar, z, length) >= z.r + cfg.cut.snapRadius);

// Czy każdy poszkodowany ma dość bezpiecznych słupków do uwolnienia.
export function isSolvable(cfg, vehicle, victims, zones) {
  return victims.every(
    (v) =>
      vehicle.pillars.filter(
        (p) => p.seats.includes(v.seatId) && isPillarClear(cfg, p, zones, vehicle.length),
      ).length >= cfg.cut.perVictim,
  );
}

export function validateRescueConfig(cfg, templates = {}) {
  const fail = (detail) => {
    throw new Error(`balance.json, minigames.types.rescue: ${detail}`);
  };
  if (cfg.phaseSec.recon + cfg.phaseSec.safety >= cfg.durationSec) fail('phaseSec >= durationSec');
  if (!(Object.values(cfg.scoring.weights).reduce((a, b) => a + b, 0) > 0)) fail('scoring.weights');
  if (cfg.victims.min < 1 || cfg.victims.min > cfg.victims.max) fail('victims.min/max');
  for (const [typeId, v] of Object.entries(cfg.vehicles)) {
    const seatIds = v.seats.map((s) => s.id);
    if (cfg.victims.max > seatIds.length) fail(`${typeId}: za mało miejsc na victims.max`);
    for (const p of v.pillars) {
      if (p.seats.some((s) => !seatIds.includes(s))) fail(`${typeId}/${p.id}: nieznane miejsce`);
    }
    if (v.wheels.length < cfg.safety.chocksRequired) fail(`${typeId}: za mało kół`);
    // Przy pełnym obłożeniu i bez poduszek / instalacji wrak musi dać się uwolnić.
    const victims = v.seats.map((s) => ({ seatId: s.id, x: s.x, y: s.y }));
    const zones = victims.map((s) => ({ ...s, r: cfg.victimRadius }));
    if (!isSolvable(cfg, v, victims, zones)) fail(`${typeId}: brak bezpiecznych słupków`);
  }
  for (const [id, t] of Object.entries(templates)) {
    for (const typeId of Object.keys(t.rescue?.vehicleTypes ?? {})) {
      if (!cfg.vehicles[typeId]) fail(`szablon ${id}: nieznany typ pojazdu "${typeId}"`);
    }
  }
  return cfg;
}

// Zgłoszenie -> scenariusz wraku. Deterministyczny dla ziarna (rng).
// template.rescue (opcjonalnie): { vehicleTypes: {id: waga}, victims: {min,max}, damage: {min,max} }.
export function buildScenario({ cfg, template, severity = 1, rng }) {
  const spec = template?.rescue ?? {};
  const typeId = pickWeighted(
    spec.vehicleTypes ?? Object.fromEntries(Object.keys(cfg.vehicles).map((k) => [k, 1])),
    rng,
  );
  const vehicle = cfg.vehicles[typeId];
  if (!vehicle) throw new Error(`Ratownictwo: nieznany typ pojazdu "${typeId}"`);

  const range = spec.victims ?? cfg.victims;
  const count = clamp(randInt(rng, range.min, range.max), 1, vehicle.seats.length);
  const shuffled = [...vehicle.seats]
    .map((seat) => ({ seat, k: rng() }))
    .sort((a, b) => a.k - b.k)
    .map(({ seat }) => seat);

  const dmgRange = spec.damage ?? cfg.damage;
  const damage = [...vehicle.damageSites]
    .map((site) => ({ site, k: rng() }))
    .sort((a, b) => a.k - b.k)
    .slice(0, clamp(randInt(rng, dmgRange.min, dmgRange.max), 0, vehicle.damageSites.length))
    .map(({ site }) => ({ ...site }));

  const { injury } = cfg;
  const victims = shuffled.slice(0, count).map((seat) => {
    const hurt = damage.some((d) => bodyDistance(seat, d, vehicle.length) < d.r);
    const start =
      injury.base +
      severity * injury.perSeverity +
      (rng() * 2 - 1) * injury.jitter +
      (hurt ? injury.damageBonus : 0);
    return {
      seatId: seat.id,
      name: seat.name,
      x: seat.x,
      y: seat.y,
      injury: clamp(start, 0, injury.critical - 0.01),
      freed: false,
      freedAtSec: null,
    };
  });

  // Poduszki i instalacja losowo, ale scenariusz musi się dać rozwiązać.
  const { hazards } = cfg;
  let airbags = [];
  let wiring = [];
  for (let attempt = 0; attempt < hazards.maxAttempts; attempt++) {
    airbags = vehicle.airbags.filter(() => rng() < hazards.airbagChance).map((a) => ({ ...a }));
    wiring = vehicle.wiring.filter(() => rng() < hazards.wiringChance).map((w) => ({ ...w }));
    const zones = activeZones(cfg, { victims, airbags, wiring });
    if (isSolvable(cfg, vehicle, victims, zones)) break;
    airbags = [];
    wiring = [];
  }
  return { typeId, vehicle, victims, damage, airbags, wiring };
}

// Który obiekt z listy zostanie trafiony punktem cięcia: najpierw poszkodowany, potem
// instalacja, potem poduszka. -> strefa albo null.
export function hitZone(zones, point, length) {
  const order = [Z.VICTIM, Z.WIRING, Z.AIRBAG];
  for (const kind of order) {
    const hit = zones.find((z) => z.kind === kind && bodyDistance(point, z, length) <= z.r);
    if (hit) return hit;
  }
  return null;
}

export const nearestOf = (items, point, length) =>
  items.reduce(
    (best, it) => {
      const d = bodyDistance(point, it, length);
      return d < best.d ? { item: it, d } : best;
    },
    { item: null, d: Infinity },
  );

export function victimState(cfg, injury) {
  if (injury >= 1) return VICTIM_STATES.DEAD;
  if (injury >= cfg.injury.critical) return VICTIM_STATES.CRITICAL;
  if (injury >= cfg.injury.serious) return VICTIM_STATES.SERIOUS;
  return VICTIM_STATES.STABLE;
}

// Średnia ważona składowych 0-1 (wagi z cfg.scoring.weights).
export function aggregateScore(weights, parts) {
  let sum = 0;
  let total = 0;
  for (const [key, w] of Object.entries(weights)) {
    sum += w * clamp01(parts[key] ?? 0);
    total += w;
  }
  return total > 0 ? sum / total : 0;
}

// Składowe oceny 0-1. Wejście: liczniki z sesji.
export function scoreParts(cfg, s) {
  const markScore = s.victims === 0 ? 1 : clamp01((s.markHits - s.markFalse) / s.victims);
  const recon = s.reconDone ? 0.4 * (s.typeOk ? 1 : 0) + 0.6 * markScore : 0;
  const safety = 0.5 * (s.powerOff ? 1 : 0) + 0.5 * (s.stabilized ? 1 : 0);
  const attempts = s.cleanCuts + s.hazardCuts + s.missCuts;
  const precision = attempts === 0 ? 0 : s.cleanCuts / attempts;
  const victims =
    s.victims === 0
      ? 1
      : s.victimList.reduce(
          (sum, v) => sum + (v.freed && v.injury < 1 ? 1 - v.injury * cfg.scoring.injuryFactor : 0),
          0,
        ) / s.victims;
  const time = s.extractionSec === null ? 0 : clamp01(1 - s.extractionSec / cfg.durationSec);
  return { recon, safety, precision, victims, time };
}

// Skutki dla zgłoszenia (format: docs/minigames.md).
export function buildEffects(cfg, { victimList, extractionSec, foundVictims }) {
  const states = { stable: 0, serious: 0, critical: 0, dead: 0, trapped: 0 };
  for (const v of victimList) {
    if (v.injury >= 1) states.dead++;
    else if (!v.freed) states.trapped++;
    else states[victimState(cfg, v.injury)]++;
  }
  return {
    peopleSaved: victimList.filter((v) => v.freed && v.injury < 1).length,
    extractionSec,
    victimStates: states,
    revealedAttributes: foundVictims > 0 && cfg.revealOnRecon ? [cfg.revealOnRecon] : [],
  };
}
