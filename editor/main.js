// Formularz edytora. Stanem jest sam obiekt dyżuru: pola, których formularz nie dotyka, zostają.
import { buildShiftContext } from '../src/systems/shiftContext.js';
import { positionError } from '../src/systems/shiftValidation.js';
import { CityMap } from '../src/world/CityMap.js';
import { drawMap, tileAt } from './mapPreview.js';
import {
  checkShift,
  eventKind,
  formatTime,
  newEvent,
  newShift,
  parseShift,
  parseTime,
  suggestId,
} from './model.js';

const $ = (id) => document.getElementById(id);
const form = $('form');
const canvas = $('map');

let ctx;
let map;
let shifts = {};
let shift;
let loadedId = null; // plik, z którego pochodzi dyżur (zapis nadpisuje go bez pytania)
let autoId = false;
let dirty = false;
let picking = null; // zdarzenie, dla którego wybieramy miejsce na mapie
const badJson = new Map(); // ścieżka -> błąd składni w polach "zaawansowanych"

// --- budowanie elementów ---

function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== false));
  return el;
}

function changed(rerender = false) {
  dirty = true;
  if (rerender) render();
  else refresh();
}

// Ustawia obj[key]; pusta wartość usuwa pole.
function put(obj, key, value) {
  if (value === undefined || value === '') delete obj[key];
  else obj[key] = value;
}

function field(label, path, control, className = '') {
  control.dataset.path = path;
  return h('label', { className }, label, control);
}

function input(obj, key, path, label, { type = 'text', rerender = false, wide = false } = {}) {
  const time = type === 'time';
  const el = h('input', {
    type: type === 'number' ? 'number' : 'text',
    className: time ? 'time' : '',
    step: 'any',
    value: time ? formatTime(obj[key]) : (obj[key] ?? ''),
    placeholder: time ? 'm:ss' : '',
  });
  el.addEventListener('change', () => {
    if (time) put(obj, key, parseTime(el.value));
    else if (type === 'number') put(obj, key, el.value === '' ? undefined : Number(el.value));
    else put(obj, key, el.value);
    changed(rerender);
  });
  return field(label, path, el, wide ? 'wide' : '');
}

function select(value, options, path, label, onChange) {
  const all = options.some(([v]) => v === (value ?? ''))
    ? options
    : [...options, [value, `${value} (nieznane)`]];
  const el = h(
    'select',
    {},
    all.map(([v, text]) => h('option', { value: v }, text)),
  );
  el.value = value ?? '';
  el.addEventListener('change', () => onChange(el.value));
  return field(label, path, el);
}

function check(label, path, checked, onChange) {
  const el = h('input', { type: 'checkbox', checked });
  el.addEventListener('change', () => onChange(el.checked));
  el.dataset.path = path;
  return h('label', { className: 'check' }, el, label);
}

function lines(value, path, label, separator, onChange) {
  const el = h('textarea', { value: (value ?? []).join(separator) });
  el.addEventListener('change', () => {
    onChange(
      el.value
        .split(separator === '\n' ? /\n/ : /\n\s*\n/)
        .map((s) => s.trim())
        .filter(Boolean),
    );
    changed();
  });
  return field(label, path, el, 'wide');
}

function json(obj, key, path, label) {
  const el = h('textarea', {
    className: 'json',
    spellcheck: false,
    value: obj[key] === undefined ? '' : JSON.stringify(obj[key], null, 2),
  });
  el.addEventListener('change', () => {
    try {
      put(obj, key, el.value.trim() === '' ? undefined : JSON.parse(el.value));
      badJson.delete(path);
    } catch (err) {
      badJson.set(path, `niepoprawny JSON (${err.message})`);
    }
    changed();
  });
  return field(label, path, el, 'wide');
}

const button = (label, onClick, className = '') =>
  h('button', { type: 'button', className, onclick: onClick }, label);

const row = (...children) => h('div', { className: 'row' }, children);

function section(title, path, ...children) {
  const el = h('fieldset', {}, h('legend', {}, title), children);
  el.dataset.path = path;
  return el;
}

function toggle(list, value, on) {
  const rest = (list ?? []).filter((v) => v !== value);
  return on ? [...rest, value] : rest;
}

// --- sekcje formularza ---

const templateOptions = () => Object.entries(ctx.templates).map(([id, t]) => [id, t.name]);
const districtOptions = () => [
  ['', 'dowolna z dyżuru'],
  ...map.districts.map((d) => [d.id, d.name]),
];

function basics() {
  const name = input(shift, 'name', 'name', 'Nazwa', { wide: true });
  name.querySelector('input').addEventListener('change', () => {
    if (!autoId) return;
    shift.id = suggestId(shift.order, shift.name);
    changed(true);
  });
  const id = input(shift, 'id', 'id', 'Identyfikator (= nazwa pliku)');
  id.querySelector('input').addEventListener('change', () => (autoId = false));

  const mode =
    shift.requires === undefined ? 'previous' : shift.requires.length === 0 ? 'open' : 'list';
  const others = Object.keys(shifts)
    .filter((k) => k !== shift.id)
    .sort();

  return section(
    'Dyżur',
    'requires',
    row(name),
    row(
      id,
      input(shift, 'order', 'order', 'Kolejność', { type: 'number' }),
      input(shift, 'durationSec', 'durationSec', 'Czas trwania', { type: 'time' }),
      input(shift, 'seed', 'seed', 'Ziarno losowania', { type: 'number' }),
      input(shift, 'startHour', 'startHour', 'Godzina startu (0-24)', { type: 'number' }),
    ),
    row(
      select(
        mode,
        [
          ['open', 'od razu dostępny'],
          ['previous', 'po ukończeniu poprzedniego'],
          ['list', 'po ukończeniu wybranych'],
        ],
        'requires',
        'Odblokowanie',
        (v) => {
          if (v === 'previous') delete shift.requires;
          else shift.requires = v === 'open' || !others.length ? [] : [others.at(-1)];
          changed(true);
        },
      ),
      mode === 'list' &&
        others.map((k) =>
          check(k, 'requires', shift.requires.includes(k), (on) => {
            shift.requires = toggle(shift.requires, k, on);
            changed(true);
          }),
        ),
    ),
    row(
      map.districts.map((d) =>
        check(d.name, 'districts', shift.districts?.includes(d.id), (on) => {
          shift.districts = toggle(shift.districts, d.id, on);
          changed();
        }),
      ),
    ),
  );
}

function briefing() {
  const b = (shift.briefing ??= {});
  return section(
    'Odprawa',
    'briefing',
    row(input(b, 'title', 'briefing.title', 'Tytuł', { wide: true })),
    lines(
      b.paragraphs,
      'briefing.paragraphs',
      'Akapity (oddziel pustą linią)',
      '\n\n',
      (v) => (b.paragraphs = v),
    ),
    lines(
      b.objectives,
      'briefing.objectives',
      'Cele (jeden w linii)',
      '\n',
      (v) => (b.objectives = v),
    ),
  );
}

function startSection() {
  const st = (shift.start ??= {});
  const units = (st.units ??= {});
  return section(
    'Jednostki, kamery i budżet',
    'start',
    row(
      Object.entries(ctx.vehicles).map(([type, spec]) =>
        input(units, type, `start.units.${type}`, spec.name, { type: 'number' }),
      ),
      input(st, 'budget', 'start.budget', 'Budżet (tryby wyzwań)', { type: 'number' }),
    ),
    row(
      h('span', {}, 'Kamery:'),
      ctx.cameraSlotIds
        .filter((id) => !ctx.reservedSlotIds.includes(id) || st.cameras?.includes(id))
        .map((id) =>
          check(`slot ${id}`, 'start.cameras', st.cameras?.includes(id), (on) => {
            st.cameras = toggle(st.cameras, id, on).sort((a, b) => a - b);
            changed();
          }),
        ),
    ),
  );
}

function weather() {
  const list = shift.weather ?? [];
  return section(
    'Pogoda (zmiany w czasie)',
    'weather',
    list.map((w, i) =>
      row(
        input(w, 'atSec', `weather[${i}].atSec`, 'Od', { type: 'time' }),
        ['rain', 'fog'].map((k) =>
          check(k === 'rain' ? 'ulewa' : 'mgła', `weather[${i}].${k}`, w[k] === true, (on) => {
            w[k] = on;
            changed();
          }),
        ),
        button('Usuń', () => {
          list.splice(i, 1);
          changed(true);
        }),
      ),
    ),
    button('+ zmiana pogody', () => {
      (shift.weather ??= []).push({ atSec: 0, rain: false, fog: false });
      changed(true);
    }),
  );
}

function incidentFields(ev, p) {
  const where = ev.position ? `(${ev.position.x}, ${ev.position.y})` : 'losowe';
  const pick = button(
    picking === ev ? 'Kliknij na mapie…' : 'Wskaż na mapie',
    () => {
      picking = picking === ev ? null : ev;
      render();
    },
    picking === ev ? 'active' : '',
  );
  pick.dataset.path = `${p}.position`;
  return [
    row(
      input(ev, 'atSec', `${p}.atSec`, 'Godzina', { type: 'time' }),
      select(ev.templateId, templateOptions(), `${p}.templateId`, 'Typ', (v) => {
        ev.templateId = v;
        changed(true);
      }),
      select(ev.districtId, districtOptions(), `${p}.districtId`, 'Dzielnica', (v) => {
        put(ev, 'districtId', v);
        changed();
      }),
    ),
    row(
      h('span', {}, `Lokalizacja: ${where}`),
      pick,
      ev.position &&
        button('Losowa', () => {
          delete ev.position;
          changed(true);
        }),
    ),
    row(
      input(ev, 'witnessCall', `${p}.witnessCall`, 'Zgłoszenie świadka (opcjonalnie)', {
        wide: true,
      }),
    ),
    h(
      'details',
      { open: ev.then !== undefined },
      h('summary', {}, 'Następstwa (łańcuch zdarzeń, JSON)'),
      json(ev, 'then', `${p}.then`, 'np. [{ "afterSec": 60, "templateId": "gasLeak" }]'),
    ),
  ];
}

function messageFields(ev, p) {
  const m = ev.message;
  return [
    row(
      input(ev, 'atSec', `${p}.atSec`, 'Godzina', { type: 'time' }),
      select(
        m.kind,
        [
          ['radio', 'radio'],
          ['witness', 'świadek'],
        ],
        `${p}.message.kind`,
        'Rodzaj',
        (v) => {
          m.kind = v;
          changed();
        },
      ),
      input(m, 'from', `${p}.message.from`, 'Nadawca (opcjonalnie)'),
    ),
    row(input(m, 'text', `${p}.message.text`, 'Treść', { wide: true })),
  ];
}

function poolFields(ev, p) {
  const pool = Array.isArray(ev.pool) ? ev.pool : (ev.pool = []);
  return [
    row(
      input(ev, 'fromSec', `${p}.fromSec`, 'Od', { type: 'time' }),
      input(ev, 'toSec', `${p}.toSec`, 'Do', { type: 'time' }),
      input(ev, 'count', `${p}.count`, 'Liczba zgłoszeń', { type: 'number' }),
    ),
    pool.map((e, j) =>
      row(
        select(e.templateId, templateOptions(), `${p}.pool[${j}].templateId`, 'Typ', (v) => {
          e.templateId = v;
          changed();
        }),
        select(e.districtId, districtOptions(), `${p}.pool[${j}].districtId`, 'Dzielnica', (v) => {
          put(e, 'districtId', v);
          changed();
        }),
        input(e, 'weight', `${p}.pool[${j}].weight`, 'Waga', { type: 'number' }),
        button('Usuń', () => {
          pool.splice(j, 1);
          changed(true);
        }),
      ),
    ),
    button('+ pozycja puli', () => {
      pool.push({ templateId: Object.keys(ctx.templates)[0], weight: 1 });
      changed(true);
    }),
  ];
}

const KINDS = {
  incident: ['Zgłoszenie', incidentFields],
  message: ['Komunikat', messageFields],
  pool: ['Losowa pula', poolFields],
};
const startOf = (ev) => ev.atSec ?? ev.fromSec ?? 0;

function timeline() {
  const events = Array.isArray(shift.events) ? shift.events : (shift.events = []);
  // Widok po czasie; numer i ścieżka pola odpowiadają pozycji w pliku.
  const order = events.map((ev, i) => [ev, i]).sort((a, b) => startOf(a[0]) - startOf(b[0]));
  return section(
    'Oś czasu',
    'events',
    order.map(([ev, i]) => {
      const [title, fields] = KINDS[eventKind(ev)];
      const el = h(
        'div',
        { className: `event${picking === ev ? ' selected' : ''}` },
        row(
          h('strong', {}, `#${i + 1} ${title} · ${formatTime(startOf(ev))}`),
          button('Usuń', () => {
            events.splice(i, 1);
            if (picking === ev) picking = null;
            badJson.clear();
            changed(true);
          }),
        ),
        fields(ev, `events[${i}]`),
      );
      el.dataset.path = `events[${i}]`;
      return el;
    }),
    row(
      Object.entries(KINDS).map(([kind, [title]]) =>
        button(`+ ${title.toLowerCase()}`, () => {
          events.push(newEvent(kind, ctx, Math.max(0, ...events.map(startOf)) + 30));
          changed(true);
        }),
      ),
    ),
  );
}

function stars() {
  const s = (shift.stars ??= {});
  return section(
    'Progi gwiazdek',
    'stars',
    ['1', '2', '3'].map((k) => {
      const t = (s[k] ??= {});
      return row(
        h('strong', {}, '★'.repeat(Number(k)).padEnd(3, '☆')),
        input(t, 'maxAvgReactionSec', `stars.${k}.maxAvgReactionSec`, 'Śr. reakcja ≤ (s)', {
          type: 'number',
        }),
        input(t, 'minSaved', `stars.${k}.minSaved`, 'Uratowane ≥', { type: 'number' }),
        input(t, 'maxLost', `stars.${k}.maxLost`, 'Straty ≤', { type: 'number' }),
      );
    }),
  );
}

function advanced() {
  const zones = Object.values(ctx.zones.zones);
  const ids = (key) => zones.flatMap((z) => (z[key] ?? []).map((x) => x.id)).join(', ');
  const keys = {
    outages: 'Awarie zasilania: [{ "atSec", "districtIds" }]',
    sensorEvents: `Czujniki: [{ "atSec", "sensorId", "level" }] - ${ids('sensors')}`,
    comms: `Tunel: { "relaysAvailable", "active" } - ${ids('relays')}`,
    lpr: 'Pojazdy LPR: { "vehicles": [...] } (opis w docs/shifts.md)',
    massEvents: `Zdarzenia masowe: [{ "eventId", "atSec" }] - ${Object.keys(ctx.massEvents.events).join(', ')}`,
  };
  return h(
    'details',
    { open: Object.keys(keys).some((k) => shift[k] !== undefined) },
    h('summary', {}, 'Zaawansowane (JSON)'),
    Object.entries(keys).map(([k, label]) => json(shift, k, k, label)),
  );
}

// --- widok ---

function render() {
  const top = form.scrollTop;
  form.replaceChildren(
    basics(),
    briefing(),
    startSection(),
    weather(),
    timeline(),
    stars(),
    advanced(),
  );
  form.scrollTop = top;
  refresh();
}

function issues() {
  const syntax = [...badJson].map(([path, message]) => ({ path, message }));
  return [...syntax, ...checkShift(shift, shifts, ctx)];
}

function refresh() {
  const found = issues();
  form.querySelectorAll('.bad').forEach((el) => el.classList.remove('bad'));
  const items = found.map(({ path, message }) => {
    // Najbliższy element formularza: dokładna ścieżka albo jej rodzic.
    let p = path;
    let el = null;
    while (p && !(el = form.querySelector(`[data-path="${CSS.escape(p)}"]`)))
      p = p.replace(/(\.[^.[\]]+|\[\d+\])$|^[^.[\]]+$/, '');
    el?.classList.add('bad');
    return h(
      'li',
      {
        onclick: () => {
          el?.closest('details')?.setAttribute('open', '');
          el?.scrollIntoView({ block: 'center' });
          el?.focus();
        },
      },
      `${path || 'plik'}: ${message}`,
    );
  });
  $('issues').replaceChildren(
    ...(items.length ? items : [h('li', { className: 'ok' }, 'Brak błędów - można zapisać.')]),
  );
  $('save').disabled = found.length > 0;

  const markers = (shift.events ?? []).flatMap((ev, i) =>
    ev.position ? [{ position: ev.position, label: i + 1, selected: ev === picking }] : [],
  );
  drawMap(canvas, map, {
    cameras: shift.start?.cameras,
    reserved: ctx.reservedSlotIds,
    markers,
  });
}

const hint = (text) => ($('map-hint').textContent = text);
const status = (text) => ($('status').textContent = text);

canvas.addEventListener('click', (e) => {
  const tile = tileAt(canvas, e);
  if (!picking) return hint(`Kafel (${tile.x}, ${tile.y}). Wybierz zdarzenie: "Wskaż na mapie".`);
  const error = positionError(ctx, picking.templateId, tile, shift.districts ?? []);
  if (error) return hint(error);
  picking.position = tile;
  picking.districtId = map.districtAt(tile.x, tile.y).id;
  picking = null;
  hint(`Ustawiono miejsce (${tile.x}, ${tile.y}).`);
  changed(true);
});

// --- pliki ---

function open(next, id = null) {
  shift = next;
  loadedId = id;
  autoId = !next.id;
  dirty = false;
  picking = null;
  badJson.clear();
  form.scrollTop = 0;
  render();
}

const mayDiscard = () => !dirty || window.confirm('Porzucić niezapisane zmiany?');

function listExisting() {
  const sorted = Object.entries(shifts).sort((a, b) => a[1].order - b[1].order);
  $('existing').replaceChildren(
    h('option', { value: '' }, 'Otwórz dyżur z gry…'),
    ...sorted.map(([id, s]) => h('option', { value: id }, `${s.order}. ${s.name}`)),
  );
}

$('new').addEventListener('click', () => {
  if (mayDiscard()) open(newShift(shifts, ctx));
});

$('existing').addEventListener('change', (e) => {
  const id = e.target.value;
  e.target.value = '';
  if (id && mayDiscard()) open(structuredClone(shifts[id]), id);
});

$('import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || !mayDiscard()) return;
  try {
    open(parseShift(await file.text()));
    status(`Zaimportowano ${file.name}.`);
  } catch (err) {
    status(`Nie udało się zaimportować ${file.name}: ${err.message}`);
  }
});

async function save(overwrite) {
  const res = await fetch('/__editor/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shift, overwrite }),
  });
  const body = await res.json();
  if (res.status === 409) {
    if (window.confirm(`Plik data/shifts/${shift.id}.json już istnieje. Nadpisać?`))
      return save(true);
    return status('Nie zapisano.');
  }
  if (!res.ok) {
    const reason = body.error ?? body.issues.map((i) => `${i.path}: ${i.message}`).join('; ');
    return status(`Nie zapisano: ${reason}`);
  }
  shifts[shift.id] = structuredClone(shift);
  loadedId = shift.id;
  autoId = false;
  dirty = false;
  listExisting();
  status(`Zapisano ${body.file}. Uruchom grę (npm run dev) - dyżur jest na liście.`);
}

$('save').addEventListener('click', () =>
  save(loadedId === shift.id).catch((err) => status(`Nie zapisano: ${err.message}`)),
);
form.addEventListener('submit', (e) => e.preventDefault());
window.addEventListener('beforeunload', (e) => {
  if (dirty) e.preventDefault();
});

async function boot() {
  const res = await fetch('/__editor/data');
  if (!res.ok) throw new Error('brak serwera edytora - uruchom: npm run editor');
  const loaded = await res.json();
  map = CityMap.fromTiled(loaded.mapJson);
  ctx = buildShiftContext({ data: loaded.data, map });
  shifts = loaded.shifts;
  if (loaded.problems.length) status(`Uszkodzone pliki: ${loaded.problems.join('; ')}`);
  listExisting();
  open(newShift(shifts, ctx));
}

boot().catch((err) => status(err.message));
