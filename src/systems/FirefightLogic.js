// Czysta logika minigry "Taktyczne gaszenie": scenariusz, macierz środek/ogień,
// symulacja strumienia, ewakuacja, zagrożenie strażaka, ocena. Bez Phasera.
// Wszystkie liczby pochodzą z cfg = balance.minigames.types.firefight.
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);
const randRange = (rng, min, max) => min + rng() * (max - min);
const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));

// Wybór z wagami { klucz: waga }.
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

// Liczba jednostek potrzebnych przy danej intensywności (1-3) i liczbie palących się kafli.
export function requiredUnits(cfg, intensity, tileCount = 1) {
  const { perIntensity, perExtraTile, min, max } = cfg.units;
  const raw = intensity * perIntensity + Math.max(0, tileCount - 1) * perExtraTile;
  return clamp(Math.round(raw), min, max);
}

// Błąd w obie strony zmniejsza wynik (0-1).
export function unitsScore(cfg, chosen, required) {
  return clamp01(1 - Math.abs(chosen - required) * cfg.units.errorPenaltyPerUnit);
}

// -> { efficacy, worsen } dla pary środek/typ ognia.
export function agentEffect(cfg, agent, fireClass) {
  const entry = cfg.matrix[agent]?.[fireClass];
  if (!entry) throw new Error(`Gaszenie: brak wpisu macierzy dla ${agent}/${fireClass}`);
  return { efficacy: entry.efficacy, worsen: entry.worsen };
}

// Jakość wyboru środka 0-1, względem najlepszego środka na dany typ ognia.
export function agentScore(cfg, agent, fireClass) {
  const best = Math.max(
    ...Object.keys(cfg.agents).map((a) => agentEffect(cfg, a, fireClass).efficacy),
  );
  const { efficacy, worsen } = agentEffect(cfg, agent, fireClass);
  return worsen > 0 ? 0 : clamp01(efficacy / best);
}

// Dane zgłoszenia -> scenariusz. fireTiles: [{ intensity }] z FireSystem (może być puste).
export function buildScenario({ cfg, fireBalance, template, severity, fireTiles = [], rng }) {
  const spec = template?.firefight ?? {};
  const fireClass = pickWeighted(spec.fireClasses ?? { [cfg.defaultFireClass]: 1 }, rng);
  const tileIntensity = fireTiles.map((t) => t.intensity);
  const fallback = fireBalance.initialIntensityBySeverity;
  const intensity = clamp(
    tileIntensity.length > 0
      ? Math.max(...tileIntensity)
      : fallback[clamp(severity, 1, fallback.length) - 1],
    1,
    fireBalance.maxIntensity,
  );
  const fireTotal = tileIntensity.length > 0 ? tileIntensity.reduce((a, b) => a + b, 0) : intensity;
  const tileCount = Math.max(1, tileIntensity.length);
  const peopleRange = spec.people ?? cfg.people;
  const people = randInt(rng, peopleRange.min, peopleRange.max);

  const { hotspotsPerIntensity, hotspotHp, area } = cfg.fight;
  const hotspots = Array.from({ length: hotspotsPerIntensity * intensity }, () => ({
    x: randRange(rng, area.x[0], area.x[1]),
    y: randRange(rng, area.y[0], area.y[1]),
    hp: hotspotHp,
    maxHp: hotspotHp,
  }));

  const ev = cfg.evacuation;
  const exits = Array.from({ length: ev.exits }, (_, i) => ({
    id: String.fromCharCode(65 + i),
    blocked: false,
    smoke: false,
  }));
  for (let n = 0; n < Math.min(ev.blockedExits, ev.exits - 1);) {
    const exit = exits[Math.floor(rng() * exits.length)];
    if (exit.blocked) continue;
    exit.blocked = true;
    exit.smoke = rng() < ev.smokeHintChance;
    n++;
  }

  const { windowSec } = cfg.distress;
  return {
    fireClass,
    intensity,
    fireTotal,
    tileCount,
    people,
    requiredUnits: requiredUnits(cfg, intensity, tileCount),
    hotspots,
    exits,
    distressAtSec: randRange(rng, windowSec.min, windowSec.max),
  };
}

// Strumień gaśniczy: celowanie we współrzędnych 0-1 budynku, zużycie środka, słabnięcie ognisk.
export class FirefightSim {
  constructor({ cfg, scenario, agent, units }) {
    this.cfg = cfg.fight;
    this.hotspots = scenario.hotspots.map((h) => ({ ...h }));
    this.initialHp = this.hotspots.reduce((s, h) => s + h.maxHp, 0);
    this.intensity = scenario.intensity;
    this.units = units;
    this.effect = agentEffect(cfg, agent, scenario.fireClass);
    this.tankMax = units * this.cfg.agentPerUnit;
    this.tank = this.tankMax;
    this.aimPoint = { x: 0.5, y: 0.5 };
    this.firing = false;
    this.wrongAgentHit = false;
  }

  aim(x, y, firing) {
    this.aimPoint = { x: clamp01(x), y: clamp01(y) };
    this.firing = firing;
  }

  get hpSum() {
    return this.hotspots.reduce((s, h) => s + h.hp, 0);
  }

  // 1 = ogień zgaszony, 0 = bez zmian, < 0 = ogień urósł (zły środek).
  get progress() {
    return 1 - this.hpSum / this.initialHp;
  }

  get extinguished() {
    return this.hotspots.every((h) => h.hp <= 0);
  }

  get outOfAgent() {
    return this.tank <= 0;
  }

  get tankRatio() {
    return this.tankMax > 0 ? this.tank / this.tankMax : 0;
  }

  update(dt) {
    const c = this.cfg;
    const spraying = this.firing && this.tank > 0 && !this.extinguished;
    if (spraying) this.tank = Math.max(0, this.tank - this.units * c.consumePerSecPerUnit * dt);
    const power = this.units * c.damagePerSecPerUnit * this.effect.efficacy;
    for (const h of this.hotspots) {
      if (h.hp <= 0) continue;
      const dx = h.x - this.aimPoint.x;
      const dy = h.y - this.aimPoint.y;
      const hit = spraying && dx * dx + dy * dy <= c.streamRadius * c.streamRadius;
      if (hit) {
        if (this.effect.worsen > 0) {
          this.wrongAgentHit = true;
          h.hp = Math.min(h.maxHp * c.worsenCap, h.hp + this.effect.worsen * c.worsenPerSec * dt);
        } else {
          h.hp = Math.max(0, h.hp - power * dt);
        }
      } else {
        h.hp = Math.min(h.maxHp, h.hp + c.regrowPerSecPerIntensity * this.intensity * dt);
      }
    }
  }
}

// Ewakuacja: grupy cywilów czekają, gracz wskazuje wyjście; zablokowane opóźnia i kosztuje ofiary.
export class Evacuation {
  constructor({ cfg, scenario, rng }) {
    this.cfg = cfg.evacuation;
    this.rng = rng;
    this.exits = scenario.exits.map((e) => ({ ...e, discovered: false }));
    this.total = scenario.people;
    this.waiting = [];
    for (let left = this.total; left > 0; left -= this.cfg.groupSize) {
      this.waiting.push(Math.min(this.cfg.groupSize, left));
    }
    this.transit = []; // { exitId, size, ok, remaining }
    this.saved = 0;
    this.lost = 0;
    this.wrongExits = 0;
    this.cooldown = 0;
  }

  get done() {
    return this.waiting.length === 0 && this.transit.length === 0;
  }

  // -> true, gdy grupa wyszła (po kliknięciu wyjścia).
  send(exitId) {
    const exit = this.exits.find((e) => e.id === exitId);
    if (!exit || this.waiting.length === 0 || this.cooldown > 0) return false;
    const size = this.waiting.shift();
    const ok = !exit.blocked;
    this.cooldown = this.cfg.dispatchCooldownSec;
    this.transit.push({
      exitId,
      size,
      ok,
      remaining: ok ? this.cfg.travelSec : this.cfg.wrongExitDelaySec,
    });
    return true;
  }

  // -> liczba nowych błędnych wskazań w tej klatce.
  update(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    let wrong = 0;
    this.transit = this.transit.filter((g) => {
      g.remaining -= dt;
      if (g.remaining > 0) return true;
      if (g.ok) {
        this.saved += g.size;
        return false;
      }
      wrong++;
      this.exits.find((e) => e.id === g.exitId).discovered = true;
      let casualties = 0;
      for (let i = 0; i < g.size; i++) if (this.rng() < this.cfg.wrongExitLossRate) casualties++;
      this.lost += casualties;
      if (g.size - casualties > 0) this.waiting.unshift(g.size - casualties);
      return false;
    });
    this.wrongExits += wrong;
    return wrong;
  }
}

// Zagrożenie strażaka: po `atSec` operacji pojawia się przycisk; limit czasu na reakcję.
export class DistressEvent {
  constructor({ atSec, limitSec }) {
    this.atSec = atSec;
    this.limitSec = limitSec;
    this.clockSec = 0;
    this.state = 'pending'; // pending | active | responded | missed
    this.reactionSec = null;
  }

  get remainingSec() {
    return this.state === 'active' ? Math.max(0, this.atSec + this.limitSec - this.clockSec) : 0;
  }

  update(dt) {
    this.clockSec += dt;
    if (this.state === 'pending' && this.clockSec >= this.atSec) this.state = 'active';
    if (this.state === 'active' && this.clockSec >= this.atSec + this.limitSec)
      this.state = 'missed';
  }

  press() {
    if (this.state !== 'active') return false;
    this.state = 'responded';
    this.reactionSec = this.clockSec - this.atSec;
    return true;
  }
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

export function timePart(cfg, progress, remainingRatio) {
  const floor = cfg.scoring.timeFloor;
  return clamp01(progress) * (floor + (1 - floor) * clamp01(remainingRatio));
}

export function distressPart(cfg, distress) {
  if (distress?.state === 'missed') return 0;
  if (distress?.state === 'responded') {
    return clamp01(1 - cfg.scoring.slowReactionLoss * (distress.reactionSec / distress.limitSec));
  }
  return 1; // zdarzenie nie nastąpiło (koniec wcześniej): brak kary
}

// Skutki dla mapy i zgłoszenia (format: docs/minigames.md).
export function buildEffects(cfg, { progress, fireTotal, peopleSaved }) {
  const scale = fireTotal;
  return {
    fireSuppress: Math.max(0, Math.round(clamp01(progress) * scale)),
    fireBoost: Math.max(0, Math.round(clamp01(-progress) * scale * cfg.effects.boostFactor)),
    peopleSaved,
  };
}

// Spójność konfiguracji: pełna macierz środek x typ ognia, wagi, zakres jednostek.
export function validateFirefightConfig(cfg) {
  const fail = (detail) => {
    throw new Error(`balance.json, minigames.types.firefight: ${detail}`);
  };
  for (const agent of Object.keys(cfg.agents)) {
    for (const fireClass of Object.keys(cfg.fireClasses)) {
      if (!cfg.matrix[agent]?.[fireClass]) fail(`brak macierzy ${agent}/${fireClass}`);
    }
  }
  if (!cfg.agents[cfg.defaultAgent]) fail('defaultAgent spoza agents');
  if (!cfg.fireClasses[cfg.defaultFireClass]) fail('defaultFireClass spoza fireClasses');
  if (cfg.units.min > cfg.units.max) fail('units.min > units.max');
  if (!(cfg.people.min >= 1 && cfg.people.min <= cfg.people.max))
    fail('people: min >= 1, min <= max');
  const phases = Object.values(cfg.phaseSec).reduce((a, b) => a + b, 0);
  if (phases + cfg.distress.windowSec.max + cfg.distress.respondLimitSec >= cfg.durationSec) {
    fail('fazy + okno zagrożenia nie mieszczą się w durationSec');
  }
  if (cfg.evacuation.blockedExits >= cfg.evacuation.exits) fail('blockedExits musi być < exits');
  if (!(Object.values(cfg.scoring.weights).reduce((a, b) => a + b, 0) > 0)) fail('scoring.weights');
  return cfg;
}
