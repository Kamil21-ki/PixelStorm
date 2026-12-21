// Zgłoszenie (zdarzenie kryzysowe): czysta logika stanu, bez Phasera.
export const INCIDENT_STATES = Object.freeze({
  REPORTED: 'reported',
  DETECTED: 'detected',
  DISPATCHED: 'dispatched',
  ON_SCENE: 'onScene',
  RESOLVED: 'resolved',
  FAILED: 'failed',
});

export const INCIDENT_TYPES = Object.freeze(['fire', 'collision', 'hazard', 'technical']);
export const SEVERITY_LIMITS = Object.freeze({ min: 1, max: 5 });
export const LOCATION_ACCURACY = Object.freeze({ EXACT: 'exact', APPROXIMATE: 'approximate' });
export const PLACEMENTS = Object.freeze(['building', 'road']);
// Rodzaj obrażeń poszkodowanych = specjalizacja szpitala, która leczy je najlepiej.
export const PATIENT_NEEDS = Object.freeze(['general', 'trauma', 'burn']);
const SERVICES = ['fire', 'ambulance', 'police'];
const SEVERITY_MIN = 1;
const SEVERITY_MAX = 5;

const S = INCIDENT_STATES;
const TRANSITIONS = {
  [S.REPORTED]: [S.DETECTED, S.DISPATCHED, S.FAILED],
  [S.DETECTED]: [S.DISPATCHED, S.FAILED],
  [S.DISPATCHED]: [S.ON_SCENE, S.FAILED],
  [S.ON_SCENE]: [S.RESOLVED, S.FAILED],
  [S.RESOLVED]: [],
  [S.FAILED]: [],
};
const DISPATCHABLE = new Set([S.REPORTED, S.DETECTED, S.DISPATCHED, S.ON_SCENE]);

const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));

// Sprawdza szablony z data/incidents.json; błąd wskazuje szablon i pole.
export function validateTemplates(data) {
  const fail = (id, field, detail) => {
    throw new Error(`data/incidents.json, szablon "${id}", pole "${field}": ${detail}`);
  };
  for (const [id, t] of Object.entries(data.templates ?? {})) {
    if (!INCIDENT_TYPES.includes(t.type)) fail(id, 'type', `dozwolone: ${INCIDENT_TYPES}`);
    if (!data.types?.[t.type]) fail(id, 'type', `brak opisu typu "${t.type}" w "types"`);
    if (typeof t.name !== 'string') fail(id, 'name', 'oczekiwano tekstu');
    if (!PLACEMENTS.includes(t.placement)) fail(id, 'placement', `dozwolone: ${PLACEMENTS}`);
    if (!(t.weight > 0)) fail(id, 'weight', 'oczekiwano liczby > 0');
    const sv = t.severity ?? {};
    if (
      !Number.isInteger(sv.min) ||
      !Number.isInteger(sv.max) ||
      sv.min < SEVERITY_MIN ||
      sv.max > SEVERITY_MAX ||
      sv.min > sv.max
    ) {
      fail(id, 'severity', `oczekiwano { min, max } w zakresie ${SEVERITY_MIN}-${SEVERITY_MAX}`);
    }
    const req = t.requiredServices;
    if (!Array.isArray(req) || req.length === 0 || req.some((s) => !SERVICES.includes(s))) {
      fail(id, 'requiredServices', `oczekiwano niepustej listy z: ${SERVICES}`);
    }
    const loc = t.location ?? {};
    if (!Object.values(LOCATION_ACCURACY).includes(loc.accuracy)) {
      fail(id, 'location.accuracy', 'dozwolone: exact, approximate');
    }
    if (loc.accuracy === LOCATION_ACCURACY.APPROXIMATE && !(loc.radiusTiles > 0)) {
      fail(id, 'location.radiusTiles', 'oczekiwano liczby > 0');
    }
    if (t.casualties !== undefined) {
      const c = t.casualties;
      if (!PATIENT_NEEDS.includes(c?.need))
        fail(id, 'casualties.need', `dozwolone: ${PATIENT_NEEDS}`);
      if (!(c.perSeverity > 0)) fail(id, 'casualties.perSeverity', 'oczekiwano liczby > 0');
    }
    if (!(t.timeLimitSec > 0)) fail(id, 'timeLimitSec', 'oczekiwano liczby > 0');
    for (const a of t.hiddenAttributes ?? []) {
      if (!a.id || !a.name || !(a.chance >= 0 && a.chance <= 1)) {
        fail(id, 'hiddenAttributes', 'każdy atrybut: { id, name, chance 0-1 }');
      }
      if (a.addsService !== undefined && !SERVICES.includes(a.addsService)) {
        fail(id, 'hiddenAttributes.addsService', `dozwolone: ${SERVICES}`);
      }
    }
    const th = t.escalation?.thresholdsSec;
    if (!Array.isArray(th) || th.some((v, i) => !(v > 0) || (i > 0 && v <= th[i - 1]))) {
      fail(id, 'escalation.thresholdsSec', 'oczekiwano rosnącej listy liczb > 0');
    }
    if (t.blocksRoad !== undefined && typeof t.blocksRoad !== 'boolean') {
      fail(id, 'blocksRoad', 'oczekiwano true / false');
    }
    if (t.blocksRoad && t.placement !== 'road') fail(id, 'blocksRoad', 'wymaga placement "road"');
  }
  return data;
}

// Losowy kafel w kole o promieniu r wokół p, w granicach mapy.
function scatter(p, r, rng, bounds) {
  const angle = rng() * 2 * Math.PI;
  const dist = Math.sqrt(rng()) * r;
  const clamp = (v, max) => Math.min(max - 1, Math.max(0, v));
  return {
    x: clamp(Math.round(p.x + Math.cos(angle) * dist), bounds.width),
    y: clamp(Math.round(p.y + Math.sin(angle) * dist), bounds.height),
  };
}

// Poszkodowani wymagający transportu do szpitala (bez losowania: zależą od powagi).
// -> { need, total, waiting, onBoard, deliveries[] } albo null, gdy szablon nie ma ofiar.
// waiting: czekają na miejscu; onBoard: w karetkach; deliveries: { count, fit, deliverySec, hospitalId }.
export function patientsFor(template, severity) {
  const c = template.casualties;
  if (!c) return null;
  const total = Math.floor(severity * c.perSeverity);
  if (total <= 0) return null;
  return { need: c.need, total, waiting: total, onBoard: 0, deliveries: [] };
}

export class Incident {
  // Zgłoszenie z szablonu: losuje powagę, atrybuty ukryte i (dla approximate)
  // zgłoszony środek obszaru poszukiwań. bounds: { width, height } mapy.
  static fromTemplate({ id, templateId, template, position, districtId, nowSec, rng, bounds }) {
    const loc = template.location;
    const approximate = loc.accuracy === LOCATION_ACCURACY.APPROXIMATE;
    const severity = randInt(rng, template.severity.min, template.severity.max);
    return new Incident({
      id,
      templateId,
      type: template.type,
      name: template.name,
      position,
      districtId,
      severity,
      requiredServices: template.requiredServices,
      accuracy: loc.accuracy,
      radiusTiles: approximate ? loc.radiusTiles : 0,
      reportedPosition: approximate ? scatter(position, loc.radiusTiles, rng, bounds) : position,
      hiddenAttributes: (template.hiddenAttributes ?? [])
        .filter((a) => rng() < a.chance)
        .map(({ id: attrId, name, addsService }) => ({
          id: attrId,
          name,
          addsService: addsService ?? null,
          revealed: false,
        })),
      timeLimitSec: template.timeLimitSec,
      createdAtSec: nowSec,
      patients: patientsFor(template, severity),
    });
  }

  constructor(props) {
    this.id = props.id;
    this.templateId = props.templateId;
    this.type = props.type;
    this.name = props.name;
    this.position = { ...props.position }; // rzeczywisty kafel zdarzenia
    this.districtId = props.districtId ?? null;
    this.severity = props.severity;
    // Służby znane dyspozytorowi (szacunek); pełna lista wynika z ukrytych atrybutów.
    this.estimatedServices = [...props.requiredServices];
    this.hiddenAttributes = props.hiddenAttributes ?? [];
    this.requiredServices = this.computeRequired(props.requiredServices);
    this.accuracy = props.accuracy;
    this.radiusTiles = props.radiusTiles ?? 0;
    this.reportedPosition = { ...(props.reportedPosition ?? props.position) };
    this.timeLimitSec = props.timeLimitSec;
    this.createdAtSec = props.createdAtSec ?? 0;
    this.state = S.REPORTED;
    this.assignedUnits = []; // { unitId, service }
    this.unitsOnScene = [];
    this.onSceneSec = 0;
    this.closedAtSec = null;
    this.outcome = null;
    this.escalationLevel = 0; // ile progów czasowych już przekroczono
    this.escalationScale = 1; // mnożnik progów eskalacji (<1 = szybciej; np. czujnik czerwony)
    this.sensorId = null; // czujnik IoT, który wywołał zgłoszenie
    this.peopleAtRisk = 0; // liczniki do oceny (P15)
    this.infrastructureLoss = 0;
    this.peopleSaved = 0; // uratowani w minigrach (effects.peopleSaved)
    this.recommendedUnits = null; // zalecane służby po skanie wideo AI (effects.recommendedUnits)
    this.scanned = false; // skaner wideo AI już użyty
    this.patients = props.patients ?? null; // poszkodowani do transportu (patrz patientsFor)
    this.rescueReport = null; // raport z ratownictwa technicznego: { extractionSec, victimStates }
  }

  // Wymagane służby = bazowe + dodane przez ukryte atrybuty (obecne, nie tylko odkryte).
  computeRequired(base) {
    const all = new Set(base);
    for (const a of this.hiddenAttributes) if (a.addsService) all.add(a.addsService);
    return [...all];
  }

  // UI pokazuje tylko szacunek, dopóki są nieodkryte atrybuty.
  get servicesAreEstimate() {
    return this.hiddenAttributes.some((a) => !a.revealed);
  }

  // Służby widoczne dla gracza: szacunek + dodane przez odkryte atrybuty.
  get knownServices() {
    const known = new Set(this.estimatedServices);
    for (const a of this.hiddenAttributes)
      if (a.revealed && a.addsService) known.add(a.addsService);
    return [...known];
  }

  // Powaga +1 do limitu. -> true, gdy się zmieniła.
  escalate() {
    if (this.severity >= SEVERITY_LIMITS.max) return false;
    this.severity += 1;
    return true;
  }

  get isClosed() {
    return this.state === S.RESOLVED || this.state === S.FAILED;
  }

  get canDispatch() {
    return DISPATCHABLE.has(this.state);
  }

  // Pozycja znana dyspozytorowi (dla approximate - środek obszaru).
  get knownPosition() {
    return this.accuracy === LOCATION_ACCURACY.EXACT ? this.position : this.reportedPosition;
  }

  canTransition(to) {
    return TRANSITIONS[this.state].includes(to);
  }

  transition(to) {
    if (!this.canTransition(to)) return false;
    this.state = to;
    return true;
  }

  needsService(service) {
    return this.requiredServices.includes(service);
  }

  // Potwierdzenie (kamera AI, czujnik) - lokalizacja staje się dokładna.
  detect() {
    if (!this.transition(S.DETECTED)) return false;
    this.pinpoint();
    return true;
  }

  // Dokładna lokalizacja bez zmiany stanu (np. kamera widzi już wysłane zdarzenie).
  pinpoint() {
    this.accuracy = LOCATION_ACCURACY.EXACT;
    this.radiusTiles = 0;
  }

  assignUnit(unitId, service) {
    if (!this.canDispatch || this.assignedUnits.some((u) => u.unitId === unitId)) return false;
    this.assignedUnits.push({ unitId, service });
    if (this.state === S.REPORTED || this.state === S.DETECTED) this.transition(S.DISPATCHED);
    return true;
  }

  unitArrived(unitId) {
    const unit = this.assignedUnits.find((u) => u.unitId === unitId);
    if (!unit || this.isClosed) return false;
    if (!this.unitsOnScene.includes(unitId)) this.unitsOnScene.push(unitId);
    if (this.state === S.DISPATCHED) this.transition(S.ON_SCENE);
    return true;
  }

  // outcome: 'success' -> resolved; 'failed' / 'timeout' -> failed.
  close(outcome, nowSec) {
    const to = outcome === 'success' ? S.RESOLVED : S.FAILED;
    if (!this.transition(to)) return false;
    this.outcome = outcome;
    this.closedAtSec = nowSec;
    return true;
  }

  revealAttribute(attrId) {
    const attr = this.hiddenAttributes.find((a) => a.id === attrId);
    if (!attr || attr.revealed) return false;
    attr.revealed = true;
    return true;
  }
}
