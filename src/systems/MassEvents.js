// Zdarzenia masowe (koncert, mecz, awaria transportu): duże wydarzenie w strefie mapy,
// które generuje serię zgłoszeń w falach o rosnącej intensywności i korkuje drogi dojazdowe.
// Czysta logika, bez Phasera. Dane: data/mass-events.json, odwołanie z dyżuru: shift.massEvents.
//
// Plan fal liczymy raz, deterministycznie (ziarno dyżuru), przy budowie świata i oddajemy go
// IncidentSystem jako zwykły harmonogram zgłoszeń. Dzięki temu zapis dyżuru nie wymaga
// osobnego stanu: MassEventSystem tylko ogłasza fale i podaje korek jako funkcję czasu dyżuru.

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';

// Liczba zgłoszeń, które wygeneruje definicja (drobne + poważne we wszystkich falach).
export function countMassIncidents(def) {
  let total = 0;
  for (const wave of def?.waves ?? []) {
    for (const m of wave.minor ?? []) total += m.count;
    total += (wave.major ?? []).length;
  }
  return total;
}

// Kafle strefy pasujące do szablonu (budynek / droga, ewentualnie ograniczone do dzielnic szablonu).
export function zoneTiles(map, rect, template) {
  const has = template.placement === 'road' ? map.getRoad : map.getBuilding;
  const tiles = [];
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      if (!map.inBounds(x, y) || !has.call(map, x, y)) continue;
      if (template.districts && !template.districts.includes(map.districtAt?.(x, y)?.id)) continue;
      tiles.push({ x, y });
    }
  }
  return tiles;
}

// Plan jednego wydarzenia, które startuje w startSec dyżuru.
// -> { id, eventId, type, name, typeName, zoneName, rect, startSec, endSec, durationSec,
//      congestion, waves: [{ index, atSec, minor, major, count }],
//      incidents: [{ atSec, templateId, position, massEventId, massWave }] }
export function planMassEvent({ id, eventId, def, data, startSec, map, templates, rng }) {
  const rect = def.zone.rect;
  const tilesOf = new Map();
  const pickTile = (templateId) => {
    if (!tilesOf.has(templateId))
      tilesOf.set(templateId, zoneTiles(map, rect, templates[templateId]));
    const tiles = tilesOf.get(templateId);
    if (tiles.length === 0) {
      throw new Error(
        `MassEvents: strefa "${def.zone.name}" nie ma kafla dla szablonu "${templateId}"`,
      );
    }
    return tiles[Math.floor(rng() * tiles.length)];
  };

  const incidents = [];
  const waves = def.waves.map((wave, i) => {
    const waveStart = startSec + wave.offsetSec;
    const minorCount = (wave.minor ?? []).reduce((n, m) => n + m.count, 0);
    const major = wave.major ?? [];
    for (const m of wave.minor ?? []) {
      for (let k = 0; k < m.count; k++) {
        incidents.push({
          atSec: Math.round(waveStart + rng() * wave.spreadSec),
          templateId: m.templateId,
          position: { ...pickTile(m.templateId) },
          massEventId: id,
          massWave: i + 1,
        });
      }
    }
    // Poważne zgłoszenie w połowie fali, gdy tłum jest już największy.
    for (const templateId of major) {
      incidents.push({
        atSec: Math.round(waveStart + wave.spreadSec / 2),
        templateId,
        position: { ...pickTile(templateId) },
        massEventId: id,
        massWave: i + 1,
      });
    }
    return {
      index: i + 1,
      atSec: waveStart,
      minor: minorCount,
      major: major.length,
      count: minorCount + major.length,
    };
  });
  incidents.sort((a, b) => a.atSec - b.atSec);

  return {
    id,
    eventId,
    type: def.type,
    name: def.name,
    typeName: data.types[def.type]?.name ?? def.type,
    zoneName: def.zone.name,
    rect: { ...rect },
    startSec,
    endSec: startSec + def.durationSec,
    durationSec: def.durationSec,
    congestion: { ...def.congestion },
    waves,
    incidents,
  };
}

// Plany wszystkich wydarzeń dyżuru (shift.massEvents: [{ eventId, atSec }]).
export function planShiftMassEvents({ shift, data, map, templates, rng }) {
  return (shift.massEvents ?? []).map((ref, i) =>
    planMassEvent({
      id: `mass-${i + 1}`,
      eventId: ref.eventId,
      def: data.events[ref.eventId],
      data,
      startSec: ref.atSec,
      map,
      templates,
      rng,
    }),
  );
}

// Zgłoszenia wszystkich planów jako harmonogram dla IncidentSystem.
export const massSchedule = (plans) => plans.flatMap((p) => p.incidents);

// Poziom wydarzenia 0-1 w czasie dyżuru: narasta przed startem (dojazd tłumu), trzyma się do końca,
// potem opada (rozjazd).
export function massLevel(plan, timeSec) {
  const { rampSec, decaySec } = plan.congestion;
  if (timeSec < plan.startSec - rampSec) return 0;
  if (timeSec < plan.startSec) return (timeSec - (plan.startSec - rampSec)) / rampSec;
  if (timeSec <= plan.endSec) return 1;
  if (timeSec < plan.endSec + decaySec) return 1 - (timeSec - plan.endSec) / decaySec;
  return 0;
}

// Dodatkowe zatłoczenie kafla: szczyt x poziom x malejące z odległością od strefy (0 poza promieniem).
export function massCongestion(plan, level, x, y) {
  if (level <= 0) return 0;
  const { rect, congestion } = plan;
  const dx = Math.max(rect.x - x, 0, x - (rect.x + rect.w - 1));
  const dy = Math.max(rect.y - y, 0, y - (rect.y + rect.h - 1));
  const falloff = 1 - Math.hypot(dx, dy) / congestion.radiusTiles;
  return falloff > 0 ? congestion.peak * level * falloff : 0;
}

// Ogłasza start, fale i koniec wydarzeń oraz zwiększa zatłoczenie dróg dojazdowych.
// plans: planShiftMassEvents; incidents: IncidentSystem (zegar dyżuru); traffic: TrafficModel.
export class MassEventSystem {
  constructor({ plans, incidents, traffic = null, bus, announceLeadSec }) {
    this.plans = plans.map((p) => ({ ...p, started: false, wavesDone: 0, ended: false, level: 0 }));
    this.incidents = incidents;
    this.bus = bus;
    this.announceLeadSec = announceLeadSec;
    traffic?.addCongestionSource(this);
    this.refresh();
  }

  get hasEvents() {
    return this.plans.length > 0;
  }

  // Poziom korka zależy tylko od czasu dyżuru, więc po wczytaniu zapisu wystarczy syncTo().
  refresh() {
    const t = this.incidents.timeSec;
    for (const p of this.plans) p.level = massLevel(p, t);
  }

  congestionAt(x, y) {
    let sum = 0;
    for (const p of this.plans) sum += massCongestion(p, p.level, x, y);
    return sum;
  }

  // Po odtworzeniu zapisu: uznaje za ogłoszone wszystko, co wydarzyło się do timeSec (bez zdarzeń).
  syncTo(timeSec) {
    for (const p of this.plans) {
      p.started = timeSec >= p.startSec;
      p.wavesDone = p.waves.filter((w) => w.atSec <= timeSec).length;
      p.ended = timeSec >= p.endSec;
    }
    this.refresh();
  }

  activeIncidents(plan) {
    return this.incidents.active().filter((i) => i.massEventId === plan.id);
  }

  update() {
    const t = this.incidents.timeSec;
    for (const p of this.plans) {
      if (!p.started && t >= p.startSec) {
        p.started = true;
        this.bus.emit('mass:start', {
          id: p.id,
          eventId: p.eventId,
          type: p.type,
          name: p.name,
          zoneName: p.zoneName,
          startSec: p.startSec,
          endSec: p.endSec,
          waves: p.waves.length,
          incidents: p.incidents.length,
        });
      }
      while (p.wavesDone < p.waves.length && p.waves[p.wavesDone].atSec <= t) {
        const w = p.waves[p.wavesDone++];
        this.bus.emit('mass:wave', {
          id: p.id,
          eventId: p.eventId,
          name: p.name,
          wave: w.index,
          waves: p.waves.length,
          count: w.count,
          minor: w.minor,
          major: w.major,
        });
      }
      if (!p.ended && t >= p.endSec) {
        p.ended = true;
        this.bus.emit('mass:end', {
          id: p.id,
          eventId: p.eventId,
          name: p.name,
          active: this.activeIncidents(p).length,
        });
      }
    }
    this.refresh();
  }

  // Stan do banera (UiBridge): wydarzenia zapowiedziane (w oknie announceLeadSec), trwające
  // i zakończone, dopóki zostają po nich aktywne zgłoszenia.
  status() {
    const t = this.incidents.timeSec;
    const out = [];
    for (const p of this.plans) {
      const group = this.incidents.incidents.filter((i) => i.massEventId === p.id);
      const active = group.filter((i) => !i.isClosed).length;
      const phase = t < p.startSec ? 'upcoming' : t < p.endSec ? 'live' : 'ended';
      if (phase === 'upcoming' && p.startSec - t > this.announceLeadSec) continue;
      if (phase === 'ended' && active === 0) continue;
      out.push({
        id: p.id,
        name: p.name,
        type: p.type,
        typeName: p.typeName,
        zoneName: p.zoneName,
        phase,
        countdownSec: Math.max(0, (phase === 'upcoming' ? p.startSec : p.endSec) - t),
        wave: p.wavesDone,
        waves: p.waves.length,
        active,
        total: p.incidents.length,
        created: group.length,
        resolved: group.filter((i) => i.state === 'resolved').length,
      });
    }
    return out;
  }
}

// Sprawdza data/mass-events.json. ctx: { templates, map? }. -> lista komunikatów (pusta = poprawne).
export function validateMassEvents(data, { templates, map = null }) {
  const problems = [];
  const bad = (path, msg) => problems.push(`data/mass-events.json: ${path}: ${msg}`);
  if (!isObj(data?.types) || Object.keys(data.types).length === 0)
    bad('types', 'oczekiwano obiektu { typ: { name } }');
  else
    for (const [k, v] of Object.entries(data.types))
      if (!isText(v?.name)) bad(`types.${k}.name`, 'brak nazwy typu');
  if (!isNum(data?.announceLeadSec) || data.announceLeadSec < 0)
    bad('announceLeadSec', 'oczekiwano liczby sekund >= 0');
  if (!isObj(data?.events) || Object.keys(data.events).length === 0)
    return [...problems, 'data/mass-events.json: events: oczekiwano niepustego obiektu'];

  for (const [id, def] of Object.entries(data.events)) {
    const p = `events.${id}`;
    if (!isObj(def)) {
      bad(p, 'oczekiwano obiektu');
      continue;
    }
    if (!data.types?.[def.type])
      bad(`${p}.type`, `nieznany typ "${def.type}" (dostępne: ${Object.keys(data.types ?? {})})`);
    if (!isText(def.name)) bad(`${p}.name`, 'brak nazwy wydarzenia');
    if (!isNum(def.durationSec) || def.durationSec <= 0)
      bad(`${p}.durationSec`, 'oczekiwano liczby sekund > 0');
    const r = def.zone?.rect;
    if (!isText(def.zone?.name)) bad(`${p}.zone.name`, 'brak nazwy strefy');
    const rectOk =
      isObj(r) && [r.x, r.y, r.w, r.h].every(isInt) && r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0;
    if (!rectOk) bad(`${p}.zone.rect`, 'oczekiwano { x, y, w, h } (kafle, liczby całkowite)');
    else if (map && !(map.inBounds(r.x, r.y) && map.inBounds(r.x + r.w - 1, r.y + r.h - 1)))
      bad(`${p}.zone.rect`, 'strefa wychodzi poza mapę');
    const c = def.congestion;
    if (!isObj(c) || !isNum(c.peak) || c.peak < 0)
      bad(`${p}.congestion.peak`, 'oczekiwano liczby >= 0');
    if (!isObj(c) || !isNum(c.radiusTiles) || c.radiusTiles <= 0)
      bad(`${p}.congestion.radiusTiles`, 'oczekiwano liczby > 0');
    for (const k of ['rampSec', 'decaySec'])
      if (!isObj(c) || !isNum(c[k]) || c[k] <= 0)
        bad(`${p}.congestion.${k}`, 'oczekiwano liczby > 0');

    if (!Array.isArray(def.waves) || def.waves.length < 2) {
      bad(`${p}.waves`, 'oczekiwano co najmniej 2 fal');
      continue;
    }
    let majors = 0;
    let prevMinor = 0;
    let prevOffset = -1;
    def.waves.forEach((w, i) => {
      const wp = `${p}.waves[${i}]`;
      if (!isNum(w?.offsetSec) || w.offsetSec < 0 || w.offsetSec <= prevOffset)
        bad(`${wp}.offsetSec`, 'oczekiwano rosnących czasów fal (sekundy od startu, >= 0)');
      else prevOffset = w.offsetSec;
      if (!isNum(w?.spreadSec) || w.spreadSec <= 0)
        bad(`${wp}.spreadSec`, 'oczekiwano liczby sekund > 0');
      if (isNum(w?.offsetSec) && isNum(w?.spreadSec) && w.offsetSec + w.spreadSec > def.durationSec)
        bad(`${wp}`, 'fala kończy się po czasie trwania wydarzenia');
      const minorList = w?.minor ?? [];
      let minor = 0;
      if (!Array.isArray(minorList)) bad(`${wp}.minor`, 'oczekiwano listy { templateId, count }');
      else
        for (const [k, m] of minorList.entries()) {
          if (!templates[m?.templateId]) bad(`${wp}.minor[${k}].templateId`, 'nieznany szablon');
          if (!isInt(m?.count) || m.count < 1)
            bad(`${wp}.minor[${k}].count`, 'oczekiwano liczby całkowitej >= 1');
          else minor += m.count;
        }
      if (minor < prevMinor) bad(`${wp}.minor`, 'intensywność fal nie może maleć');
      prevMinor = Math.max(prevMinor, minor);
      const majorList = w?.major ?? [];
      if (!Array.isArray(majorList)) bad(`${wp}.major`, 'oczekiwano listy szablonów');
      else
        for (const [k, t] of majorList.entries()) {
          if (!templates[t]) bad(`${wp}.major[${k}]`, `nieznany szablon "${t}"`);
          majors++;
        }
      if (map && rectOk) {
        const ids = [...minorList.map((m) => m?.templateId), ...majorList];
        for (const t of ids)
          if (templates[t] && zoneTiles(map, r, templates[t]).length === 0)
            bad(wp, `strefa nie ma kafla dla szablonu "${t}"`);
      }
    });
    if (majors < 1 || majors > 2)
      bad(`${p}.waves`, `oczekiwano 1-2 poważnych zgłoszeń (jest ${majors})`);
  }
  return problems;
}
