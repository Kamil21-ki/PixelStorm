// Analityk AI: uproszczony, deterministyczny model ryzyka (SYMULACJA, bez uczenia maszynowego
// i bez zewnętrznego API). Mapa jest dzielona na kwartały (bloki kafli); dla każdego liczymy
// ważoną sumę pięciu cech 0-1: historia zgłoszeń, pogoda, godzina dyżuru, czujniki IoT oraz
// wiek i palność zabudowy. Wagi i progi: balance.riskModel. Czysta logika, bez Phasera.
//
// Losowy komponent ("model myli się czasem") to szum zależny tylko od (ziarno, kwartał, okres
// odświeżenia), więc nie ma stanu generatora do zapisu, a wynik nie zależy od kolejności wywołań.
import { createSeededRng } from '../core/seededRng.js';

export const RISK_FACTORS = Object.freeze(['history', 'weather', 'hour', 'sensors', 'building']);

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const COLUMN_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Godzina w oknie [from, to) z przejściem przez północ (np. 18-6).
function inWindow(hour, from, to) {
  return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
}

// Etykieta kwartału: litera kolumny + numer wiersza, np. "C2".
const blockLabel = (col, row) => `${COLUMN_LETTERS[col % COLUMN_LETTERS.length]}${row + 1}`;

// Dzieli mapę na kwartały cfg.blockTiles x cfg.blockTiles i liczy cechy niezmienne w czasie.
// districtIds: dzielnice dyżuru (null = wszystkie); kwartały poza dzielnicami są pomijane.
// -> [{ id, name, districtId, districtName, rect, center, dominantKind, buildingFactor,
//       roadShare, avgAgeYears, avgFlammability }]; kwartały bez zabudowy i dróg są pomijane.
export function buildRiskAreas(map, cfg, districtIds = null) {
  const size = cfg.blockTiles;
  const areas = [];
  const fullCount = size * size * cfg.fullDensity;
  const mix = cfg.buildingMix;
  for (let by = 0; by * size < map.height; by++) {
    for (let bx = 0; bx * size < map.width; bx++) {
      const rect = {
        x: bx * size,
        y: by * size,
        w: Math.min(size, map.width - bx * size),
        h: Math.min(size, map.height - by * size),
      };
      let roads = 0;
      let buildings = 0;
      let flammability = 0;
      let ageYears = 0;
      let ageNorm = 0;
      const kinds = new Map();
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        for (let x = rect.x; x < rect.x + rect.w; x++) {
          if (map.getRoad(x, y)) roads++;
          const b = map.getBuilding(x, y);
          if (!b) continue;
          const age = cfg.buildingAgeYears[b.kind] ?? cfg.defaultAgeYears;
          buildings++;
          flammability += b.flammability;
          ageYears += age;
          ageNorm += clamp01(age / cfg.maxAgeYears);
          kinds.set(b.kind, (kinds.get(b.kind) ?? 0) + 1);
        }
      }
      if (buildings === 0 && roads === 0) continue;
      const cx = rect.x + (rect.w - 1) / 2;
      const cy = rect.y + (rect.h - 1) / 2;
      const district = map.districtAt(Math.round(cx), Math.round(cy));
      if (!district || (districtIds && !districtIds.includes(district.id))) continue;
      const dominantKind =
        [...kinds.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ??
        null;
      const flam = buildings ? flammability / buildings : 0;
      const age = buildings ? ageNorm / buildings : 0;
      areas.push({
        id: `blk-${bx}-${by}`,
        name: `${district.name}, kwartał ${blockLabel(bx, by)}`,
        districtId: district.id,
        districtName: district.name,
        rect,
        center: { x: Math.round(cx), y: Math.round(cy) },
        dominantKind,
        buildingFactor: clamp01(
          (flam * mix.flammability + age * mix.age) * clamp01(buildings / fullCount),
        ),
        roadShare: clamp01(roads / (rect.w * rect.h)),
        avgAgeYears: buildings ? Math.round(ageYears / buildings) : 0,
        avgFlammability: flam,
      });
    }
  }
  return areas;
}

export function areaOfTile(areas, size, x, y) {
  const bx = Math.floor(x / size);
  const by = Math.floor(y / size);
  return areas.find((a) => a.rect.x === bx * size && a.rect.y === by * size) ?? null;
}

// Szum -1..1 zależny od ziarna, indeksu kwartału i okresu odświeżenia.
export function riskNoise(seed, areaIndex, epoch) {
  const mixed =
    (seed ^ Math.imul(areaIndex + 1, 0x9e3779b1) ^ Math.imul(epoch + 1, 0x85ebca6b)) >>> 0;
  const rng = createSeededRng(mixed);
  rng(); // pierwsza wartość mulberry32 jest zbyt skorelowana z ziarnem
  return rng() * 2 - 1;
}

// Godzina doby (0-24) w chwili timeSec dyżuru.
export function shiftHour(cfg, startHour, timeSec) {
  const h = startHour + timeSec / cfg.secondsPerGameHour;
  return ((h % 24) + 24) % 24;
}

// Wartość profilu godzinowego 0-1 dla rodzaju zabudowy (szczyt aktywności albo poza szczytem).
export function hourValue(cfg, kind, hour) {
  const p = cfg.hourProfile[kind] ?? cfg.hourProfile.default;
  return inWindow(hour, p.peakFrom, p.peakTo) ? p.peak : p.off;
}

// Wylicza ryzyko wszystkich kwartałów.
// ctx: { timeSec, startHour, weather: { rain, fog }, history: [{ x, y, atSec }],
//        sensors: [{ id, name, tile, state }], patrols: Map(areaId -> true) }
// opts: { seed, accuracyPct } -> [{ areaId, name, score, raw, factors, reasons }] (bez sortowania)
export function assessRisk(areas, ctx, cfg, { seed = 0, accuracyPct = 0 } = {}) {
  const hour = shiftHour(cfg, ctx.startHour, ctx.timeSec);
  const epoch = Math.floor(ctx.timeSec / cfg.refreshSec);
  const noiseAmp = cfg.noiseAmplitude * Math.max(0, 1 - accuracyPct / 100);
  const weatherKinds = ['rain', 'fog'].filter((k) => ctx.weather?.[k]);
  const weatherLevel = Math.max(0, ...weatherKinds.map((k) => cfg.weatherLevel[k]));
  const weightSum = RISK_FACTORS.reduce((s, f) => s + cfg.weights[f], 0);
  const size = cfg.blockTiles;

  // Historia zgłoszeń z zanikiem wykładniczym (półokres cfg.historyHalfLifeSec).
  const history = new Map();
  for (const h of ctx.history ?? []) {
    const a = areaOfTile(areas, size, Math.round(h.x), Math.round(h.y));
    if (!a) continue;
    const age = Math.max(0, ctx.timeSec - h.atSec);
    const cur = history.get(a.id) ?? { weight: 0, count: 0 };
    cur.weight += 0.5 ** (age / cfg.historyHalfLifeSec);
    if (age <= cfg.historyHalfLifeSec * 2) cur.count++;
    history.set(a.id, cur);
  }

  const sensors = new Map();
  for (const s of ctx.sensors ?? []) {
    const a = areaOfTile(areas, size, s.tile.x, s.tile.y);
    const level = cfg.sensorLevel[s.state] ?? 0;
    if (!a || level <= 0) continue;
    const cur = sensors.get(a.id);
    if (!cur || level > cur.level) sensors.set(a.id, { level, name: s.name, state: s.state });
  }

  return areas.map((a, index) => {
    const hs = history.get(a.id);
    const sensor = sensors.get(a.id);
    const factors = {
      history: clamp01((hs?.weight ?? 0) / cfg.historyCap),
      weather: clamp01(
        weatherLevel * (cfg.weatherRoadBase + (1 - cfg.weatherRoadBase) * a.roadShare),
      ),
      hour: a.dominantKind ? hourValue(cfg, a.dominantKind, hour) : cfg.hourProfile.default.off,
      sensors: sensor?.level ?? 0,
      building: a.buildingFactor,
    };
    const base = RISK_FACTORS.reduce((s, f) => s + cfg.weights[f] * factors[f], 0) / weightSum;
    const patrol = ctx.patrols?.has(a.id) ? 1 - cfg.patrol.riskReduction : 1;
    const raw = base * patrol;
    const score = clamp01(raw + noiseAmp * riskNoise(seed, index, epoch));
    return {
      areaId: a.id,
      name: a.name,
      score,
      raw,
      patrolled: patrol < 1,
      factors,
      reasons: explainRisk(a, factors, {
        hour,
        weatherKinds,
        historyCount: hs?.count ?? 0,
        sensor,
        cfg,
      }),
    };
  });
}

const WEATHER_NAMES = { rain: 'ulewa', fog: 'mgła' };
const KIND_NAMES = { office: 'biurowej', residential: 'mieszkalnej', public: 'publicznej' };

// Krótkie uzasadnienia po polsku, od najsilniejszego wkładu (waga x wartość).
function explainRisk(area, factors, { hour, weatherKinds, historyCount, sensor, cfg }) {
  const hh = String(Math.floor(hour)).padStart(2, '0');
  const text = {
    history: `${historyCount} zgł. w ostatnich minutach w tym rejonie`,
    weather: `${weatherKinds.map((k) => WEATHER_NAMES[k]).join(' i ')} utrudnia ruch na drogach kwartału`,
    hour: `godz. ${hh}:00 to szczyt aktywności w zabudowie ${KIND_NAMES[area.dominantKind] ?? 'tej'}`,
    sensors: sensor
      ? `czujnik „${sensor.name}” w stanie ${sensor.state === 'red' ? 'alarmowym' : 'ostrzegawczym'}`
      : '',
    building: `palna zabudowa (palność ${Math.round(area.avgFlammability * 100)}%, wiek śr. ${area.avgAgeYears} lat)`,
  };
  return RISK_FACTORS.filter((f) => factors[f] > 0 && cfg.weights[f] > 0)
    .sort((a, b) => cfg.weights[b] * factors[b] - cfg.weights[a] * factors[a])
    .slice(0, cfg.reasonCount)
    .filter((f) => factors[f] >= cfg.reasonMinFactor)
    .map((f) => text[f]);
}

// Ranking: top N kwartałów od najwyższego ryzyka (remis: nazwa, żeby wynik był stały).
export function rankRisk(assessments, count) {
  return [...assessments]
    .sort((a, b) => b.score - a.score || a.areaId.localeCompare(b.areaId))
    .slice(0, count);
}

// Poziom słowny do UI.
export function riskLevel(score, cfg) {
  if (score >= cfg.levels.high) return 'high';
  if (score >= cfg.levels.medium) return 'medium';
  return 'low';
}

// Sprawdza balance.riskModel. -> lista komunikatów (pusta = poprawne).
export function validateRiskModel(cfg) {
  const out = [];
  const bad = (path, msg) => out.push(`data/balance.json: riskModel.${path}: ${msg}`);
  const num = (path, v, min = 0) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min)
      bad(path, `oczekiwano liczby >= ${min}`);
  };
  if (!cfg || typeof cfg !== 'object') return ['data/balance.json: riskModel: brak sekcji'];
  for (const k of ['blockTiles', 'topCount', 'reasonCount']) {
    if (!Number.isInteger(cfg[k]) || cfg[k] < 1) bad(k, 'oczekiwano liczby całkowitej >= 1');
  }
  for (const k of [
    'refreshSec',
    'secondsPerGameHour',
    'historyHalfLifeSec',
    'historyCap',
    'maxAgeYears',
    'defaultAgeYears',
    'fullDensity',
  ]) {
    num(k, cfg[k], k === 'defaultAgeYears' ? 0 : Number.MIN_VALUE);
  }
  for (const k of ['noiseAmplitude', 'weatherRoadBase', 'reasonMinFactor']) num(k, cfg[k]);
  for (const f of RISK_FACTORS) num(`weights.${f}`, cfg.weights?.[f]);
  if (RISK_FACTORS.every((f) => !(cfg.weights?.[f] > 0)))
    bad('weights', 'co najmniej jedna waga > 0');
  for (const k of ['flammability', 'age']) num(`buildingMix.${k}`, cfg.buildingMix?.[k]);
  for (const k of ['rain', 'fog']) num(`weatherLevel.${k}`, cfg.weatherLevel?.[k]);
  for (const k of ['green', 'yellow', 'red']) num(`sensorLevel.${k}`, cfg.sensorLevel?.[k]);
  for (const k of ['medium', 'high']) num(`levels.${k}`, cfg.levels?.[k]);
  if (!cfg.hourProfile?.default) bad('hourProfile.default', 'brak profilu domyślnego');
  for (const [kind, p] of Object.entries(cfg.hourProfile ?? {})) {
    for (const k of ['peakFrom', 'peakTo']) {
      if (!(p?.[k] >= 0 && p[k] <= 24)) bad(`hourProfile.${kind}.${k}`, 'oczekiwano godziny 0-24');
    }
    for (const k of ['peak', 'off']) {
      if (!(p?.[k] >= 0 && p[k] <= 1)) bad(`hourProfile.${kind}.${k}`, 'oczekiwano liczby 0-1');
    }
  }
  const p = cfg.patrol ?? {};
  if (!(p.riskReduction > 0 && p.riskReduction < 1))
    bad('patrol.riskReduction', 'oczekiwano liczby z (0, 1)');
  for (const k of ['stationSec', 'maxActive', 'timeLimitMultiplier'])
    num(`patrol.${k}`, p[k], Number.MIN_VALUE);
  if (!Array.isArray(p.services) || p.services.length === 0)
    bad('patrol.services', 'oczekiwano niepustej listy służb');
  return out;
}
