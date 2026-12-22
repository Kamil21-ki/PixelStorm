import { INCIDENT_STATES, Incident, validateTemplates } from '../entities/Incident.js';
import { hardenTemplate } from './EndlessGenerator.js';

const MS_PER_SEC = 1000;
const S = INCIDENT_STATES;

// Zgłoszenia: powstawanie (harmonogram dyżuru lub losowo), limity czasu,
// zamykanie. incidentData: data/incidents.json; balance: balance.incidents.
// schedule: [{ atSec, templateId, position?, districtId?, then? }] (np. z shifts/*.json).
// then: zdarzenia złożone [{ afterSec, templateId, radiusTiles?, unlessResolved?, then? }] -
// następstwo powstaje afterSec po zgłoszeniu nadrzędnym, w pobliżu jego miejsca
// (balance.chainRadiusTiles); unlessResolved: odwołane, jeśli nadrzędne opanowano wcześniej.
// massEventId / massWave: zgłoszenie z fali zdarzenia masowego (MassEventSystem).
// generator: źródło zgłoszeń trybu bez końca (EndlessGenerator), przypisywane po utworzeniu.
export class IncidentSystem {
  constructor({ incidentData, balance, map, bus, clock, rng = Math.random, schedule = [] }) {
    this.data = validateTemplates(incidentData);
    this.templates = incidentData.templates;
    this.balance = balance;
    this.map = map;
    this.bus = bus;
    this.clock = clock;
    this.rng = rng;
    this.schedule = [...schedule].sort((a, b) => a.atSec - b.atSec);
    this.incidents = [];
    this.generator = null;
    this.followUps = []; // oczekujące następstwa łańcuchów zdarzeń
    this.timeSec = 0;
    this.counter = 0;
    this.nextRandomAtSec = balance.randomSpawn ? this.rollInterval() : Infinity;
    this.candidateCache = new Map();
    this.resolveGuards = []; // (incident) => bool; false wstrzymuje zamknięcie "success"
    this.suspendTimeouts = false; // god-mode (DebugTools): zgłoszenia nie przepadają po czasie
  }

  // Inne systemy (np. pożary) mogą wstrzymać opanowanie zdarzenia na miejscu.
  addResolveGuard(guard) {
    this.resolveGuards.push(guard);
  }

  // Odkrycie ukrytego atrybutu (kamera, skaner) -> true, gdy coś się zmieniło.
  revealAttribute(incidentId, attrId, source) {
    const inc = this.get(incidentId);
    if (!inc || inc.isClosed || !inc.revealAttribute(attrId)) return false;
    this.bus.emit('incident:attribute-revealed', { id: inc.id, attributeId: attrId, source });
    return true;
  }

  get(id) {
    return this.incidents.find((i) => i.id === id) ?? null;
  }

  active() {
    return this.incidents.filter((i) => !i.isClosed);
  }

  typeName(type) {
    return this.data.types[type]?.name ?? type;
  }

  rollInterval() {
    const { spawnIntervalSec, spawnIntervalJitterSec } = this.balance;
    return spawnIntervalSec + (this.rng() * 2 - 1) * spawnIntervalJitterSec;
  }

  pickTemplateId() {
    const entries = Object.entries(this.templates);
    let r = this.rng() * entries.reduce((sum, [, t]) => sum + t.weight, 0);
    for (const [id, t] of entries) {
      r -= t.weight;
      if (r < 0) return id;
    }
    return entries.at(-1)[0];
  }

  // Kafle pasujące do szablonu (budynek / droga w dozwolonych dzielnicach).
  // districtIds: opcjonalne zawężenie do dzielnic dyżuru.
  candidates(templateId, districtIds = null) {
    const cacheKey = districtIds ? `${templateId}|${districtIds.join(',')}` : templateId;
    if (this.candidateCache.has(cacheKey)) return this.candidateCache.get(cacheKey);
    const t = this.templates[templateId];
    const has = t.placement === 'road' ? this.map.getRoad : this.map.getBuilding;
    const tiles = [];
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        if (!has.call(this.map, x, y)) continue;
        const district = this.map.districtAt?.(x, y);
        if (t.districts && !t.districts.includes(district?.id)) continue;
        if (districtIds && !districtIds.includes(district?.id)) continue;
        tiles.push({ x, y });
      }
    }
    this.candidateCache.set(cacheKey, tiles);
    return tiles;
  }

  // Najbliższy w promieniu kafel pasujący do szablonu (poza promieniem: najbliższy w ogóle).
  nearTile(templateId, origin, radius, districtIds = null) {
    const tiles = this.candidates(templateId, districtIds);
    if (tiles.length === 0) return null;
    const dist = (t) => Math.hypot(t.x - origin.x, t.y - origin.y);
    const near = tiles.filter((t) => dist(t) <= radius);
    if (near.length) return near[Math.floor(this.rng() * near.length)];
    return tiles.reduce((best, t) => (dist(t) < dist(best) ? t : best));
  }

  planFollowUps(parent, list) {
    for (const f of list) this.followUps.push({ ...f, atSec: this.timeSec + f.afterSec, parent });
    this.followUps.sort((a, b) => a.atSec - b.atSec);
  }

  spawnFollowUp(f) {
    if (f.unlessResolved && f.parent.outcome === 'success') return null;
    const radius = f.radiusTiles ?? this.balance.chainRadiusTiles;
    const position = this.nearTile(f.templateId, f.parent.position, radius);
    if (!position) return null;
    return this.spawn({
      templateId: f.templateId,
      position,
      then: f.then,
      parentId: f.parent.id,
    });
  }

  // Tworzy zgłoszenie; bez templateId / position losuje. -> Incident | null.
  // then / parentId: łańcuch zdarzeń złożonych (zob. konstruktor).
  spawn({
    templateId = this.pickTemplateId(),
    position = null,
    districtId,
    districtIds = null,
    then = null,
    parentId = null,
    massEventId = null,
    massWave = null,
    rng = this.rng,
    atSec = this.timeSec,
    severityBonus = 0,
    timeLimitScale = 1,
  } = {}) {
    const base = this.templates[templateId];
    if (!base) throw new Error(`IncidentSystem: nieznany szablon "${templateId}"`);
    const template = hardenTemplate(base, { severityBonus, timeLimitScale });
    let pos = position;
    if (!pos) {
      const tiles = this.candidates(templateId, districtIds);
      if (tiles.length === 0) return null;
      pos = tiles[Math.floor(this.rng() * tiles.length)];
    }
    const incident = Incident.fromTemplate({
      id: `inc-${++this.counter}`,
      templateId,
      template,
      position: pos,
      districtId: districtId ?? this.map.districtAt?.(pos.x, pos.y)?.id ?? null,
      nowSec: atSec,
      rng,
      bounds: this.map,
    });
    incident.parentId = parentId;
    incident.massEventId = massEventId; // zdarzenie masowe, z którego pochodzi zgłoszenie
    incident.massWave = massWave;
    this.incidents.push(incident);
    this.bus.emit('incident:created', {
      id: incident.id,
      type: incident.type,
      templateId,
      position: { ...incident.position },
      districtId: incident.districtId,
      severity: incident.severity,
      parentId,
      massEventId,
    });
    if (parentId) this.bus.emit('incident:chained', { id: incident.id, parentId });
    if (then?.length) this.planFollowUps(incident, then);
    return incident;
  }

  // Zmiana stanu przez inne systemy (dysponowanie) - powiadamia UI.
  notifyChanged(incident, previous) {
    if (incident.state !== previous) {
      this.bus.emit('incident:updated', { id: incident.id, state: incident.state, previous });
    }
  }

  close(incident, outcome) {
    const previous = incident.state;
    if (!incident.close(outcome, this.timeSec)) return false;
    this.notifyChanged(incident, previous);
    this.bus.emit('incident:resolved', {
      id: incident.id,
      outcome,
      elapsedSec: this.timeSec - incident.createdAtSec,
    });
    return true;
  }

  // rawDeltaMs: surowa delta klatki; skalę czasu nakłada GameClock.
  update(rawDeltaMs) {
    const dtSec = this.clock.delta(rawDeltaMs) / MS_PER_SEC;
    this.timeSec += dtSec;

    while (this.schedule.length && this.schedule[0].atSec <= this.timeSec) {
      this.spawn(this.schedule.shift());
    }
    while (this.generator && this.generator.peek().atSec <= this.timeSec) {
      this.spawn(this.generator.take());
    }
    while (this.followUps.length && this.followUps[0].atSec <= this.timeSec) {
      this.spawnFollowUp(this.followUps.shift());
    }
    if (this.timeSec >= this.nextRandomAtSec) {
      if (this.active().length < this.balance.maxActive) this.spawn();
      this.nextRandomAtSec = this.timeSec + this.rollInterval();
    }

    for (const inc of this.active()) {
      if (inc.state === S.ON_SCENE) {
        // Zastępczo, do czasu minigier: zdarzenie opanowane po czasie na miejscu.
        inc.onSceneSec += dtSec;
        const canResolve = this.resolveGuards.every((guard) => guard(inc));
        if (canResolve && inc.onSceneSec >= this.balance.onSceneResolveSec) {
          this.close(inc, 'success');
        }
      } else if (!this.suspendTimeouts && this.timeSec - inc.createdAtSec >= inc.timeLimitSec) {
        this.close(inc, 'timeout');
      }
    }
  }
}
