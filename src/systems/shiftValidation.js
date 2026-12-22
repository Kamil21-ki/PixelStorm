// Walidacja data/shifts/*.json (czysta logika, bez Phasera).
// Zwraca listę problemów { path, message }; pusta lista = plik poprawny.

import { countMassIncidents } from './MassEvents.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const STAR_TIERS = ['1', '2', '3'];
const MAX_CHAIN_DEPTH = 4; // kolizja -> pożar -> wyciek -> ... nie głębiej
const MESSAGE_KINDS = { radio: 'shift:radio', witness: 'shift:witness' };
const EVENT_FIELDS = {
  incident: ['atSec', 'templateId', 'districtId', 'position', 'witnessCall', 'then'],
  pool: ['fromSec', 'toSec', 'count', 'pool'],
  message: ['atSec', 'message'],
};

// ctx: { templates, vehicles, districtIds[], cameraSlotIds[], radioEvents[], zones (data/zones.json),
//        massEvents (data/mass-events.json), reservedSlotIds?[], map? (CityMap) } - zob. shiftContext.js
export function validateShift(shift, ctx) {
  const issues = [];
  const add = (path, message) => issues.push({ path, message });
  const list = (v) => v.map((x) => `"${x}"`).join(', ');
  if (!isObj(shift)) return [{ path: '', message: 'oczekiwano obiektu JSON' }];

  if (!isText(shift.id)) add('id', 'brak identyfikatora (tekst)');
  if (!isInt(shift.order) || shift.order < 1) add('order', 'oczekiwano liczby całkowitej >= 1');
  if (!isText(shift.name)) add('name', 'brak nazwy dyżuru');
  if (!isNum(shift.durationSec) || shift.durationSec <= 0)
    add('durationSec', 'oczekiwano liczby sekund > 0');
  if (!isInt(shift.seed)) add('seed', 'oczekiwano liczby całkowitej (ziarno losowania)');
  if (
    shift.startHour !== undefined &&
    !(isNum(shift.startHour) && shift.startHour >= 0 && shift.startHour < 24)
  )
    add('startHour', 'oczekiwano godziny startu dyżuru 0-24 (Analityk AI)');

  const districts = Array.isArray(shift.districts) ? shift.districts : null;
  if (!districts || districts.length === 0) add('districts', 'oczekiwano niepustej listy dzielnic');
  else {
    districts.forEach((d, i) => {
      if (!ctx.districtIds.includes(d))
        add(`districts[${i}]`, `nieznana dzielnica "${d}" (dostępne: ${list(ctx.districtIds)})`);
    });
  }

  if (
    shift.requires !== undefined &&
    !(Array.isArray(shift.requires) && shift.requires.every(isText))
  )
    add('requires', 'oczekiwano listy id dyżurów');

  const b = shift.briefing;
  if (!isObj(b)) add('briefing', 'brak odprawy');
  else {
    if (!isText(b.title)) add('briefing.title', 'brak tytułu odprawy');
    if (!Array.isArray(b.paragraphs) || b.paragraphs.length === 0 || !b.paragraphs.every(isText))
      add('briefing.paragraphs', 'oczekiwano niepustej listy akapitów (tekst)');
    if (b.objectives !== undefined && !(Array.isArray(b.objectives) && b.objectives.every(isText)))
      add('briefing.objectives', 'oczekiwano listy tekstów');
  }

  const st = shift.start;
  if (!isObj(st)) add('start', 'brak sekcji startowej');
  else {
    if (!isObj(st.units) || Object.keys(st.units).length === 0)
      add('start.units', 'oczekiwano obiektu { typWozu: liczba }');
    else {
      for (const [type, n] of Object.entries(st.units)) {
        if (!ctx.vehicles[type])
          add(
            `start.units.${type}`,
            `nieznany typ wozu (dostępne: ${list(Object.keys(ctx.vehicles))})`,
          );
        else if (!isInt(n) || n < 0)
          add(`start.units.${type}`, 'oczekiwano liczby całkowitej >= 0');
      }
    }
    if (!Array.isArray(st.cameras)) add('start.cameras', 'oczekiwano listy slotów kamer');
    else {
      st.cameras.forEach((c, i) => {
        if (!ctx.cameraSlotIds.includes(c))
          add(`start.cameras[${i}]`, `nieznany slot kamery ${c} (dostępne: ${ctx.cameraSlotIds})`);
        else if (ctx.reservedSlotIds?.includes(c))
          add(`start.cameras[${i}]`, `slot ${c} jest zarezerwowany na rozbudowę centrum`);
      });
    }
    if (!isNum(st.budget) || st.budget < 0) add('start.budget', 'oczekiwano liczby >= 0');
  }

  if (shift.weather !== undefined) {
    if (!Array.isArray(shift.weather)) add('weather', 'oczekiwano listy zmian pogody');
    else {
      shift.weather.forEach((w, i) => {
        const p = `weather[${i}]`;
        if (!isObj(w)) return add(p, 'oczekiwano obiektu');
        if (!isNum(w.atSec) || w.atSec < 0) add(`${p}.atSec`, 'oczekiwano liczby >= 0');
        for (const k of ['rain', 'fog'])
          if (w[k] !== undefined && typeof w[k] !== 'boolean')
            add(`${p}.${k}`, 'oczekiwano true / false');
      });
    }
  }

  validateOutages(shift, ctx, add);
  validateZoneFields(shift, ctx, add);
  const massTotal = validateMassRefs(shift, ctx, add);
  const total = validateEvents(shift, ctx, add);
  validateStars(
    shift,
    total + massTotal + (Array.isArray(shift.sensorEvents) ? shift.sensorEvents.length : 0),
    add,
  );
  return issues;
}

// Zdarzenia masowe dyżuru: [{ eventId, atSec }] z data/mass-events.json. -> liczba ich zgłoszeń.
function validateMassRefs(shift, ctx, add) {
  if (shift.massEvents === undefined) return 0;
  if (!Array.isArray(shift.massEvents)) {
    add('massEvents', 'oczekiwano listy { eventId, atSec }');
    return 0;
  }
  const list = (v) => v.map((x) => `"${x}"`).join(', ');
  const defs = ctx.massEvents?.events ?? {};
  const dur = isNum(shift.durationSec) ? shift.durationSec : Infinity;
  let total = 0;
  shift.massEvents.forEach((m, i) => {
    const p = `massEvents[${i}]`;
    if (!isObj(m)) return add(p, 'oczekiwano obiektu');
    const def = defs[m.eventId];
    if (!def)
      return add(
        `${p}.eventId`,
        `nieznane wydarzenie "${m.eventId}" (dostępne: ${list(Object.keys(defs))})`,
      );
    if (!isNum(m.atSec) || m.atSec < 0 || m.atSec > dur)
      add(`${p}.atSec`, 'oczekiwano liczby od 0 do durationSec');
    else if (m.atSec + def.durationSec > dur)
      add(`${p}.atSec`, `wydarzenie (${def.durationSec} s) nie mieści się w czasie dyżuru`);
    total += countMassIncidents(def);
  });
  return total;
}

const CHAIN_FIELDS = ['afterSec', 'templateId', 'radiusTiles', 'unlessResolved', 'then'];

// Awarie zasilania: [{ atSec, districtIds }] - dzielnice muszą należeć do dyżuru.
function validateOutages(shift, ctx, add) {
  if (shift.outages === undefined) return;
  if (!Array.isArray(shift.outages)) return add('outages', 'oczekiwano listy awarii zasilania');
  const dur = isNum(shift.durationSec) ? shift.durationSec : Infinity;
  const shiftDistricts = Array.isArray(shift.districts) ? shift.districts : [];
  shift.outages.forEach((o, i) => {
    const p = `outages[${i}]`;
    if (!isObj(o)) return add(p, 'oczekiwano obiektu');
    if (!isNum(o.atSec) || o.atSec < 0 || o.atSec > dur)
      add(`${p}.atSec`, 'oczekiwano liczby od 0 do durationSec');
    if (!Array.isArray(o.districtIds) || o.districtIds.length === 0)
      return add(`${p}.districtIds`, 'oczekiwano niepustej listy dzielnic');
    o.districtIds.forEach((d, j) => {
      if (!shiftDistricts.includes(d))
        add(`${p}.districtIds[${j}]`, `dzielnica "${d}" nie należy do dyżuru`);
    });
  });
}

// Czujniki IoT, przekaźniki tunelu i pojazdy LPR: id muszą istnieć w data/zones.json (ctx.zones).
function validateZoneFields(shift, ctx, add) {
  const list = (v) => v.map((x) => `"${x}"`).join(', ');
  const zones = Object.values(ctx.zones?.zones ?? {});
  const sensorIds = zones.flatMap((z) => (z.sensors ?? []).map((s) => s.id));
  const relayIds = zones.flatMap((z) => (z.relays ?? []).map((r) => r.id));
  const dur = isNum(shift.durationSec) ? shift.durationSec : Infinity;
  const tile = (v) => isObj(v) && isInt(v.x) && isInt(v.y);

  if (shift.sensorEvents !== undefined) {
    if (!Array.isArray(shift.sensorEvents)) add('sensorEvents', 'oczekiwano listy odczytów');
    else
      shift.sensorEvents.forEach((e, i) => {
        const p = `sensorEvents[${i}]`;
        if (!isObj(e)) return add(p, 'oczekiwano obiektu');
        if (!isNum(e.atSec) || e.atSec < 0 || e.atSec > dur)
          add(`${p}.atSec`, 'oczekiwano liczby od 0 do durationSec');
        if (!sensorIds.includes(e.sensorId))
          add(`${p}.sensorId`, `nieznany czujnik "${e.sensorId}" (dostępne: ${list(sensorIds)})`);
        if (!['yellow', 'red'].includes(e.level)) add(`${p}.level`, 'oczekiwano: yellow / red');
      });
  }

  const c = shift.comms;
  if (c !== undefined) {
    if (!isObj(c)) add('comms', 'oczekiwano obiektu { relaysAvailable, active }');
    else {
      if (c.relaysAvailable !== undefined && !(isInt(c.relaysAvailable) && c.relaysAvailable >= 0))
        add('comms.relaysAvailable', 'oczekiwano liczby całkowitej >= 0');
      if (c.active !== undefined) {
        if (!Array.isArray(c.active)) add('comms.active', 'oczekiwano listy przekaźników');
        else
          c.active.forEach((id, i) => {
            if (!relayIds.includes(id))
              add(
                `comms.active[${i}]`,
                `nieznany przekaźnik "${id}" (dostępne: ${list(relayIds)})`,
              );
          });
      }
    }
  }

  const l = shift.lpr;
  if (l === undefined) return;
  if (!isObj(l) || !Array.isArray(l.vehicles)) return add('lpr', 'oczekiwano { vehicles: [...] }');
  const seen = new Set();
  l.vehicles.forEach((v, i) => {
    const p = `lpr.vehicles[${i}]`;
    if (!isObj(v)) return add(p, 'oczekiwano obiektu');
    if (!isText(v.id) || seen.has(v.id)) add(`${p}.id`, 'oczekiwano unikalnego identyfikatora');
    seen.add(v.id);
    if (!isText(v.plate)) add(`${p}.plate`, 'brak numeru rejestracyjnego');
    if (!isText(v.label)) add(`${p}.label`, 'brak opisu pojazdu');
    if (!['hazmat', 'civil'].includes(v.cargo)) add(`${p}.cargo`, 'oczekiwano: hazmat / civil');
    if (!isNum(v.startSec) || v.startSec < 0 || v.startSec > dur)
      add(`${p}.startSec`, 'oczekiwano liczby od 0 do durationSec');
    for (const k of ['from', 'to'])
      if (!tile(v[k])) add(`${p}.${k}`, 'oczekiwano { x, y } (kafle)');
    if (
      v.route !== undefined &&
      !(Array.isArray(v.route) && v.route.length > 1 && v.route.every(tile))
    )
      add(`${p}.route`, 'oczekiwano listy kafli { x, y }');
  });
}

function validateEvents(shift, ctx, add) {
  if (!Array.isArray(shift.events) || shift.events.length === 0) {
    add('events', 'oczekiwano niepustego harmonogramu zdarzeń');
    return 0;
  }
  const dur = isNum(shift.durationSec) ? shift.durationSec : Infinity;
  const shiftDistricts = Array.isArray(shift.districts) ? shift.districts : [];
  let total = 0;

  const checkTemplate = (path, templateId, districtId) => {
    const t = ctx.templates[templateId];
    if (!t)
      return add(
        `${path}.templateId`,
        `nieznany szablon "${templateId}" (dostępne: ${Object.keys(ctx.templates).join(', ')})`,
      );
    if (districtId !== undefined && !shiftDistricts.includes(districtId))
      add(`${path}.districtId`, `dzielnica "${districtId}" nie należy do dyżuru`);
    const allowed = districtId !== undefined ? [districtId] : shiftDistricts;
    if (t.districts && !allowed.some((d) => t.districts.includes(d)))
      add(
        `${path}.templateId`,
        `szablon "${templateId}" nie występuje w dzielnicach dyżuru (wymaga: ${t.districts.join(', ')})`,
      );
  };

  // Zdarzenia złożone: lista następstw (afterSec od zgłoszenia nadrzędnego). -> liczba zgłoszeń.
  const checkChain = (path, then, parentAtSec, depth) => {
    if (!Array.isArray(then) || then.length === 0) {
      add(path, 'oczekiwano niepustej listy następstw');
      return 0;
    }
    if (depth > MAX_CHAIN_DEPTH) {
      add(path, `łańcuch głębszy niż ${MAX_CHAIN_DEPTH} poziomy`);
      return 0;
    }
    let count = 0;
    then.forEach((f, j) => {
      const pp = `${path}[${j}]`;
      if (!isObj(f)) return add(pp, 'oczekiwano obiektu');
      for (const key of Object.keys(f))
        if (!CHAIN_FIELDS.includes(key)) add(`${pp}.${key}`, 'nieznane pole następstwa');
      count += 1;
      if (!isNum(f.afterSec) || f.afterSec <= 0) add(`${pp}.afterSec`, 'oczekiwano liczby > 0');
      const at = parentAtSec + (isNum(f.afterSec) ? f.afterSec : 0);
      if (at > dur) add(`${pp}.afterSec`, 'następstwo wypada po końcu dyżuru');
      checkTemplate(pp, f.templateId, undefined);
      if (f.radiusTiles !== undefined && !(isNum(f.radiusTiles) && f.radiusTiles > 0))
        add(`${pp}.radiusTiles`, 'oczekiwano liczby > 0');
      if (f.unlessResolved !== undefined && typeof f.unlessResolved !== 'boolean')
        add(`${pp}.unlessResolved`, 'oczekiwano true / false');
      if (f.then !== undefined) count += checkChain(`${pp}.then`, f.then, at, depth + 1);
    });
    return count;
  };

  shift.events.forEach((ev, i) => {
    const p = `events[${i}]`;
    if (!isObj(ev)) return add(p, 'oczekiwano obiektu');
    const kind = ev.pool !== undefined ? 'pool' : ev.message !== undefined ? 'message' : 'incident';
    for (const key of Object.keys(ev))
      if (!EVENT_FIELDS[kind].includes(key)) add(`${p}.${key}`, `nieznane pole (typ: ${kind})`);

    if (kind === 'pool') {
      if (!isNum(ev.fromSec) || ev.fromSec < 0) add(`${p}.fromSec`, 'oczekiwano liczby >= 0');
      if (!isNum(ev.toSec) || ev.toSec <= (ev.fromSec ?? 0) || ev.toSec > dur)
        add(`${p}.toSec`, 'oczekiwano liczby większej niż fromSec i nie większej niż durationSec');
      if (!isInt(ev.count) || ev.count < 1) add(`${p}.count`, 'oczekiwano liczby całkowitej >= 1');
      else total += ev.count;
      if (!Array.isArray(ev.pool) || ev.pool.length === 0)
        return add(`${p}.pool`, 'oczekiwano niepustej listy { templateId, weight }');
      ev.pool.forEach((e, j) => {
        const pp = `${p}.pool[${j}]`;
        if (!isObj(e)) return add(pp, 'oczekiwano obiektu');
        if (!isNum(e.weight) || e.weight <= 0) add(`${pp}.weight`, 'oczekiwano wagi > 0');
        checkTemplate(pp, e.templateId, e.districtId);
      });
      return;
    }

    if (!isNum(ev.atSec) || ev.atSec < 0 || ev.atSec > dur)
      add(`${p}.atSec`, 'oczekiwano liczby od 0 do durationSec');

    if (kind === 'message') {
      const m = ev.message;
      if (!isObj(m)) return add(`${p}.message`, 'oczekiwano obiektu { kind, text }');
      if (!MESSAGE_KINDS[m.kind])
        add(`${p}.message.kind`, `oczekiwano: ${Object.keys(MESSAGE_KINDS).join(' / ')}`);
      else if (!ctx.radioEvents.includes(MESSAGE_KINDS[m.kind]))
        add(`${p}.message.kind`, `radio.json nie ma tematu dla "${MESSAGE_KINDS[m.kind]}"`);
      if (!isText(m.text)) add(`${p}.message.text`, 'brak treści komunikatu');
      return;
    }

    total += 1;
    checkTemplate(p, ev.templateId, ev.districtId);
    if (ev.then !== undefined) total += checkChain(`${p}.then`, ev.then, ev.atSec, 1);
    if (ev.witnessCall !== undefined && !isText(ev.witnessCall))
      add(`${p}.witnessCall`, 'oczekiwano tekstu zgłoszenia świadka');
    if (
      ev.position !== undefined &&
      !(isObj(ev.position) && isInt(ev.position.x) && isInt(ev.position.y))
    )
      add(`${p}.position`, 'oczekiwano { x, y } (kafle, liczby całkowite)');
    else if (ev.position !== undefined && ctx.map) {
      const allowed = ev.districtId !== undefined ? [ev.districtId] : shiftDistricts;
      const error = positionError(ctx, ev.templateId, ev.position, allowed);
      if (error) add(`${p}.position`, error);
    }
  });
  return total;
}

// Wskazane miejsce musi pasować do szablonu tak samo jak losowane (IncidentSystem.candidates).
export function positionError({ map, templates }, templateId, { x, y }, districtIds) {
  if (!map.inBounds(x, y)) return `kafel (${x}, ${y}) leży poza mapą`;
  const t = templates[templateId];
  if (!t) return null;
  if (t.placement === 'road' ? !map.getRoad(x, y) : !map.getBuilding(x, y))
    return `szablon "${templateId}" wymaga kafla ${t.placement === 'road' ? 'drogi' : 'budynku'}`;
  const district = map.districtAt(x, y)?.id;
  if (!districtIds.includes(district))
    return `kafel (${x}, ${y}) leży poza dzielnicą zdarzenia (${districtIds.join(', ')})`;
  if (t.districts && !t.districts.includes(district))
    return `szablon "${templateId}" nie występuje w tej dzielnicy`;
  return null;
}

function validateStars(shift, total, add) {
  const stars = shift.stars;
  if (!isObj(stars)) return add('stars', 'brak warunków gwiazdek (klucze "1", "2", "3")');
  for (const k of Object.keys(stars))
    if (!STAR_TIERS.includes(k)) add(`stars.${k}`, 'nieznany próg (dozwolone: 1, 2, 3)');
  for (const k of STAR_TIERS) {
    const s = stars[k];
    if (!isObj(s)) {
      add(`stars.${k}`, 'brak progu gwiazdki');
      continue;
    }
    if (!isNum(s.maxAvgReactionSec) || s.maxAvgReactionSec <= 0)
      add(`stars.${k}.maxAvgReactionSec`, 'oczekiwano liczby sekund > 0');
    if (!isInt(s.minSaved) || s.minSaved < 0)
      add(`stars.${k}.minSaved`, 'oczekiwano liczby całkowitej >= 0');
    else if (s.minSaved > total)
      add(`stars.${k}.minSaved`, `większe niż liczba zdarzeń w dyżurze (${total})`);
    if (!isInt(s.maxLost) || s.maxLost < 0)
      add(`stars.${k}.maxLost`, 'oczekiwano liczby całkowitej >= 0');
  }
  for (const [lo, hi] of [
    ['1', '2'],
    ['2', '3'],
  ]) {
    const a = stars[lo];
    const b = stars[hi];
    if (!isObj(a) || !isObj(b)) continue;
    if (
      isNum(a.maxAvgReactionSec) &&
      isNum(b.maxAvgReactionSec) &&
      b.maxAvgReactionSec > a.maxAvgReactionSec
    )
      add(`stars.${hi}.maxAvgReactionSec`, `próg ${hi} gwiazdek nie może być łatwiejszy niż ${lo}`);
    if (isInt(a.minSaved) && isInt(b.minSaved) && b.minSaved < a.minSaved)
      add(`stars.${hi}.minSaved`, `próg ${hi} gwiazdek nie może być łatwiejszy niż ${lo}`);
    if (isInt(a.maxLost) && isInt(b.maxLost) && b.maxLost > a.maxLost)
      add(`stars.${hi}.maxLost`, `próg ${hi} gwiazdek nie może być łatwiejszy niż ${lo}`);
  }
}

// shifts: { [nazwaPliku]: obiekt }. -> [{ file, path, message }]
export function validateShifts(shifts, ctx) {
  const out = [];
  const orders = new Map();
  for (const [name, shift] of Object.entries(shifts)) {
    const file = `data/shifts/${name}.json`;
    for (const i of validateShift(shift, ctx)) out.push({ file, ...i });
    if (isObj(shift)) {
      if (isText(shift.id) && shift.id !== name)
        out.push({
          file,
          path: 'id',
          message: `id "${shift.id}" musi równać się nazwie pliku "${name}"`,
        });
      for (const [i, id] of (Array.isArray(shift.requires) ? shift.requires : []).entries()) {
        if (!Object.hasOwn(shifts, id))
          out.push({ file, path: `requires[${i}]`, message: `nieznany dyżur "${id}"` });
      }
      if (isInt(shift.order)) {
        if (orders.has(shift.order))
          out.push({
            file,
            path: 'order',
            message: `kolejność ${shift.order} zajęta przez ${orders.get(shift.order)}`,
          });
        else orders.set(shift.order, name);
      }
    }
  }
  return out;
}

export const formatIssue = ({ file, path, message }) =>
  `${file}: ${path ? `${path}: ` : ''}${message}`;
