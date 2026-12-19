// Skaner wideo AI: czysta logika (bez Phasera). Scena z ukrytych atrybutów zgłoszenia,
// ocena klasyfikacji, ujawnianie atrybutów i zalecane jednostki. Liczby w balance.json.
export const SCAN_VERDICTS = Object.freeze({
  CORRECT: 'correct', // trafna klasyfikacja prawdziwego obiektu
  WRONG: 'wrong', // prawdziwy obiekt, zła klasa
  FALSE_ALARM: 'falseAlarm', // fałszywy alarm uznany za zagrożenie
  DISMISSED: 'dismissed', // fałszywy alarm trafnie odrzucony
});

export const NO_THREAT = 'none';
const V = SCAN_VERDICTS;

const randRange = (rng, [min, max]) => min + rng() * (max - min);
const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));
const lerpRange = (rng, { min, max }) => min + rng() * (max - min);

export function validateVideoScanConfig(cfg) {
  const fail = (detail) => {
    throw new Error(`balance.json, minigames.types.videoscan: ${detail}`);
  };
  if (!cfg.classes?.[NO_THREAT]) fail(`brak klasy "${NO_THREAT}"`);
  for (const [attr, cls] of Object.entries(cfg.attributeClasses)) {
    if (!cfg.classes[cls] || cls === NO_THREAT) fail(`atrybut ${attr}: nieznana klasa ${cls}`);
  }
  if (!cfg.classes[cfg.defaultAttributeClass]) fail('defaultAttributeClass spoza classes');
  if (cfg.decoys.min > cfg.decoys.max) fail('decoys.min > decoys.max');
  if (cfg.appearWindowSec.max >= cfg.durationSec) fail('appearWindowSec.max >= durationSec');
  if (!(Object.values(cfg.scoring.weights).reduce((a, b) => a + b, 0) > 0)) fail('scoring.weights');
  return cfg;
}

export const classOfAttribute = (cfg, attributeId) =>
  cfg.attributeClasses[attributeId] ?? cfg.defaultAttributeClass;

// Klasy zagrożeń (bez "brak zagrożenia"), z których wybiera się sobowtóry fałszywych alarmów.
export const threatClasses = (cfg) => Object.keys(cfg.classes).filter((c) => c !== NO_THREAT);

// Losuje pozycje obiektów z minimalnym odstępem (współrzędne znormalizowane 0-1).
function placePoints(count, { area, minDistance }, rng, avoid = []) {
  const points = [];
  for (let i = 0; i < count; i++) {
    let best = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      const p = { x: randRange(rng, area.x), y: randRange(rng, area.y) };
      const clear = [...points, ...avoid].every(
        (q) => Math.hypot(p.x - q.x, p.y - q.y) >= minDistance,
      );
      best = p;
      if (clear) break;
    }
    points.push(best);
  }
  return points;
}

// Scena z ukrytych atrybutów. Deterministyczna dla ziarna (rng).
// attributes: [{ id, name, addsService }]; -> { vehicles, objects } (współrzędne 0-1).
// Obiekt: { id, x, y, attributeId|null, trueClass, lookalike, suggested, confidence, appearSec }.
export function buildScene({ cfg, attributes, severity, rng }) {
  const { scene } = cfg;
  const vehicleCount = Math.min(
    scene.vehicles.max,
    scene.vehicles.base +
      severity * scene.vehicles.perSeverity +
      randInt(rng, 0, scene.vehicles.jitter),
  );
  const vehicles = placePoints(
    vehicleCount,
    { area: scene.vehicleArea, minDistance: scene.vehicleGap },
    rng,
  ).map((p) => ({ ...p, horizontal: rng() < 0.5 }));

  const decoyCount = randInt(rng, cfg.decoys.min, cfg.decoys.max);
  const total = attributes.length + decoyCount;
  const points = placePoints(total, scene, rng);
  const threats = threatClasses(cfg);
  const raw = [
    ...attributes.map((a) => ({
      attributeId: a.id,
      trueClass: classOfAttribute(cfg, a.id),
      confidence: lerpRange(rng, cfg.confidence.real),
    })),
    ...Array.from({ length: decoyCount }, () => ({
      attributeId: null,
      trueClass: NO_THREAT,
      lookalike: threats[Math.floor(rng() * threats.length)],
      confidence: lerpRange(rng, cfg.confidence.decoy),
    })),
  ];
  // Kolejność pojawiania się ramek jest niezależna od kolejności generowania.
  const times = raw.map(() => randRange(rng, [cfg.appearWindowSec.min, cfg.appearWindowSec.max]));
  const objects = raw.map((o, i) => ({
    id: `obj-${i + 1}`,
    x: points[i].x,
    y: points[i].y,
    attributeId: o.attributeId,
    trueClass: o.trueClass,
    lookalike: o.lookalike ?? o.trueClass,
    // Ramka AI sugeruje to, co widać (sobowtór) - nie zawsze prawdę.
    suggested: o.lookalike ?? o.trueClass,
    confidence: Math.round(o.confidence * 100) / 100,
    appearSec: Math.round(times[i] * 10) / 10,
  }));
  objects.sort((a, b) => a.appearSec - b.appearSec);
  return { vehicles, objects };
}

// Ocena jednej klasyfikacji obiektu.
export function judgeClassification(object, chosenClass) {
  if (object.trueClass === NO_THREAT)
    return chosenClass === NO_THREAT ? V.DISMISSED : V.FALSE_ALARM;
  return chosenClass === object.trueClass ? V.CORRECT : V.WRONG;
}

// Zalecane służby: wiedza dyspozytora + służby z ujawnionych atrybutów.
export function recommendServices(knownServices, attributes, revealedIds) {
  const set = new Set(knownServices);
  for (const a of attributes)
    if (revealedIds.includes(a.id) && a.addsService) set.add(a.addsService);
  return [...set];
}

// Wynik końcowy: wykrycie (trafione / prawdziwe) i dyscyplina (błędy / obiekty).
export function scoreScan({ cfg, truths, hits, wrongs, falseAlarms, objectCount }) {
  const { weights } = cfg.scoring;
  const detection = truths === 0 ? 1 : hits / truths;
  const discipline = objectCount === 0 ? 1 : 1 - Math.min(1, (wrongs + falseAlarms) / objectCount);
  const sum = weights.detection + weights.discipline;
  const score = (weights.detection * detection + weights.discipline * discipline) / sum;
  return { score, detection, discipline };
}
