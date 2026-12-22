import { INCIDENT_STATES, Incident } from '../entities/Incident.js';
import { VEHICLE_STATES } from '../entities/Vehicle.js';

// Migawka dyżuru w toku (czysta logika, bez Phasera): zapis stanu wszystkich systemów
// ShiftWorld i odtworzenie go w świeżo zbudowanym świecie tego samego dyżuru.
// Dane niezmienne (mapa, harmonogram, katalogi) nie są zapisywane - świat budujemy od nowa
// z pliku dyżuru, a migawka mówi tylko, co już się wydarzyło i w jakim stanie jest reszta.
// Dalsza rozgrywka jest deterministyczna: zapisujemy też pozycje generatorów losowych.
export const SHIFT_STATE_FORMAT = 1;

const S = VEHICLE_STATES;
const clone = (v) => structuredClone(v);
const entries = (map) => [...map.entries()];
const tileKey = (t) => `${t.x},${t.y}`;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);
const isTile = (t) => isObj(t) && Number.isFinite(t.x) && Number.isFinite(t.y);
const isArr = Array.isArray;
const isCount = (v) => Number.isInteger(v) && v >= 0;
const pick = (obj, fields) => Object.fromEntries(fields.map((f) => [f, obj[f]]));

// Pola zmieniające się w trakcie dyżuru (reszta wynika z danych i ulepszeń).
const VEHICLE_FIELDS = [
  'state',
  'position',
  'lastTile',
  'heading',
  'speed',
  'path',
  'pathIndex',
  'destination',
  'incidentId',
  'etaSec',
  'sceneTimerSec',
  'heldArrival',
  'waitingForRoute',
  'stoppedAtLight',
  'lostAtLightsSec',
  'patients',
  'fatigue',
  'resources',
  'refilling',
];
const RESOURCE_FIELDS = ['fatigue', 'resources', 'refilling'];
const LIGHT_FIELDS = ['phase', 'elapsed', 'forcedAxis', 'forcedLeft', 'releaseLeft', 'powered'];
const LPR_FIELDS = ['status', 'path', 'progress', 'track', 'lastSeenSec', 'impacted'];
const SENSOR_FIELDS = ['state', 'incidentId', 'redAtSec', 'warned', 'reacted'];

// Stan, którego nie da się bezpiecznie zapisać: trasa jest dopiero wyliczana (asynchronicznie).
// Zapis wtedy odkładamy o kilka klatek (autozapis) albo zostaje poprzedni.
export function isQuiescent(world) {
  for (const v of world.fleet.vehicles) {
    if (v.state === S.DISPATCHED) return false;
    if (v.isMoving && !v.path) return false;
  }
  return !world.lpr.fleet.some((v) => v.status === 'driving' && !v.path);
}

// -> migawka (zwykły obiekt, może zawierać Infinity) albo null, gdy świat nie jest w spoczynku.
// budget: budżet kampanii w chwili zapisu; loadout: { upgrades, cameras } - wyposażenie centrum
// (zapis pasuje tylko do kampanii z tym samym wyposażeniem).
export function captureShiftState(
  world,
  { budget = 0, loadout = { upgrades: [], cameras: [] } } = {},
) {
  if (!isQuiescent(world)) return null;
  const { incidents, fleet, fire, minigames, shiftRunner: runner } = world;
  const active = minigames.active;
  // Trwająca minigra startuje od nowa po wczytaniu (razem z kolejką oczekujących).
  const minigameQueue = [
    ...(active?.incidentId
      ? [
          {
            unitId: active.unitId,
            incidentId: active.incidentId,
            type: active.unitId ? null : active.type,
          },
        ]
      : []),
    ...minigames.queue.map((q) => ({
      unitId: q.unitId,
      incidentId: q.incidentId,
      type: q.type ?? null,
    })),
  ];

  return clone({
    format: SHIFT_STATE_FORMAT,
    shiftId: world.shift.id,
    timeScale: active ? 1 : world.clock.timeScale,
    budget,
    loadout,
    debugUsed: world.debug.used,
    incidents: {
      timeSec: incidents.timeSec,
      counter: incidents.counter,
      rng: incidents.rng.getState?.() ?? null,
      scheduleLeft: incidents.schedule.length,
      followUps: incidents.followUps.map(({ parent, ...f }) => ({ ...f, parentId: parent.id })),
      items: incidents.incidents.map((i) => ({ ...i })),
    },
    fleet: {
      routeTokens: entries(fleet.routeTokens),
      vehicles: fleet.vehicles.map((v) => ({ id: v.id, ...pick(v, VEHICLE_FIELDS) })),
    },
    hospitals: world.hospitals.captureState(),
    fire: {
      rng: fire.rng.getState?.() ?? null,
      tickAccSec: fire.tickAccSec,
      tiles: [...fire.fires.values()],
      burnedOut: [...fire.burnedOut],
      sources: entries(fire.sources),
      suppressAcc: entries(fire.suppressAcc),
    },
    traffic: {
      relief: entries(world.traffic.relief),
      lights: [...world.traffic.lights.lights.values()].map((l) => ({
        id: l.id,
        ...pick(l, LIGHT_FIELDS),
      })),
    },
    greenWave: {
      active: entries(world.greenWave.active),
      cooldowns: entries(world.greenWave.cooldowns),
    },
    weather: { ...world.weatherSystem.state },
    power: {
      dark: [...world.power.dark],
      repairs: entries(world.power.repairs),
      pendingLeft: world.power.pending.length,
    },
    comms: {
      available: world.comms.available,
      relays: entries(world.comms.state),
      linked: entries(world.comms.linked),
    },
    sensors: {
      pendingLeft: world.sensors.pending.length,
      items: [...world.sensors.sensors.values()].map((s) => ({
        id: s.id,
        ...pick(s, SENSOR_FIELDS),
      })),
    },
    lpr: {
      lastAt: world.lpr.lastAt,
      vehicles: world.lpr.fleet.map((v) => ({
        id: v.id,
        ...pick(v, LPR_FIELDS),
        announcedFor: [...v.announcedFor],
      })),
    },
    scoring: {
      created: entries(world.scoring.created),
      arrived: entries(world.scoring.arrived),
      closed: entries(world.scoring.closed),
    },
    runner: {
      messagesLeft: runner.messages.length,
      weatherLeft: runner.weather.length,
      createdAt: entries(runner.createdAt),
      reactions: entries(runner.reactions),
      outcomes: [...runner.outcomes],
    },
    telemetry: {
      rows: entries(world.telemetry.incidents),
      minigames: world.telemetry.minigames,
      open: entries(world.telemetry.open),
    },
    analyst: world.analyst.captureState(),
    drones: world.drones.captureState(),
    minigameQueue,
  });
}

// Kształt migawki przed odtworzeniem: błąd ma wskazać pole, a nie wywrócić grę w pół wczytywania.
// -> komunikat albo null.
export function validateShiftState(state, world) {
  if (!isObj(state)) return 'migawka: oczekiwano obiektu';
  if (state.format !== SHIFT_STATE_FORMAT) return `migawka: nieznany format (${state.format})`;
  if (state.shiftId !== world.shift.id) return `migawka: zapis innego dyżuru (${state.shiftId})`;
  if (!isNum(state.timeScale) || state.timeScale < 0) return 'timeScale: oczekiwano liczby >= 0';
  if (!Number.isFinite(state.budget) || state.budget < 0) return 'budget: oczekiwano liczby >= 0';

  const shape = {
    incidents: {
      timeSec: isNum,
      counter: isCount,
      scheduleLeft: isCount,
      followUps: isArr,
      items: isArr,
    },
    fleet: { vehicles: isArr, routeTokens: isArr },
    fire: { tiles: isArr, burnedOut: isArr, sources: isArr, suppressAcc: isArr },
    traffic: { lights: isArr, relief: isArr },
    greenWave: { active: isArr, cooldowns: isArr },
    power: { dark: isArr, repairs: isArr, pendingLeft: isCount },
    comms: { relays: isArr, linked: isArr },
    sensors: { items: isArr, pendingLeft: isCount },
    lpr: { vehicles: isArr },
    scoring: { created: isArr, arrived: isArr, closed: isArr },
    runner: {
      messagesLeft: isCount,
      weatherLeft: isCount,
      createdAt: isArr,
      reactions: isArr,
      outcomes: isArr,
    },
    telemetry: { rows: isArr, minigames: isArr, open: isArr },
  };
  for (const [section, fields] of Object.entries(shape)) {
    if (!isObj(state[section])) return `${section}: oczekiwano obiektu`;
    for (const [field, check] of Object.entries(fields)) {
      if (!check(state[section][field])) return `${section}.${field}: błędna wartość`;
    }
  }
  if (!isObj(state.weather)) return 'weather: oczekiwano obiektu';
  // Starsze zapisy nie mają szpitali (wtedy łóżka startują od nowa).
  if (state.hospitals !== undefined) {
    if (!isArr(state.hospitals)) return 'hospitals: oczekiwano listy';
    for (const h of state.hospitals) {
      const known = world.hospitals.get(h?.id);
      if (!known) return `szpital ${h?.id}: nieznany`;
      const bedsOk =
        isArr(h.beds) && h.beds.every((b) => isObj(b) && Number.isFinite(b.remainingSec));
      if (!bedsOk || h.beds.length > known.capacity) return `szpital ${h.id}: błędne łóżka`;
    }
  }
  if (!isObj(state.loadout) || !isArr(state.loadout.upgrades) || !isArr(state.loadout.cameras)) {
    return 'loadout: oczekiwano { upgrades, cameras }';
  }
  if (state.analyst !== undefined && !(isObj(state.analyst) && isArr(state.analyst.patrols))) {
    return 'analyst: oczekiwano { patrols, stats }';
  }
  if (state.drones !== undefined) {
    const ok = (d) => isObj(d) && isTile(d.position) && Number.isFinite(d.battery);
    if (!isArr(state.drones) || !state.drones.every(ok)) return 'drones: błędna lista';
  }
  if (!isArr(state.minigameQueue)) return 'minigameQueue: oczekiwano listy';
  if (!(state.incidents.timeSec >= 0)) return 'incidents.timeSec: oczekiwano liczby >= 0';
  if (state.incidents.scheduleLeft > world.incidents.schedule.length) {
    return 'incidents.scheduleLeft: więcej niż w harmonogramie dyżuru';
  }
  const lefts = [
    [state.power.pendingLeft, world.power.pending.length, 'power.pendingLeft'],
    [state.sensors.pendingLeft, world.sensors.pending.length, 'sensors.pendingLeft'],
    [state.runner.messagesLeft, world.shiftRunner.messages.length, 'runner.messagesLeft'],
    [state.runner.weatherLeft, world.shiftRunner.weather.length, 'runner.weatherLeft'],
  ];
  for (const [saved, total, label] of lefts) {
    if (saved > total) return `${label}: więcej niż w harmonogramie dyżuru`;
  }

  const { map } = world;
  const onMap = (t) => isTile(t) && map.inBounds(Math.round(t.x), Math.round(t.y));
  const ids = new Set(world.fleet.vehicles.map((v) => v.id));
  const { vehicles } = state.fleet;
  if (vehicles.length !== ids.size) return 'fleet.vehicles: inna liczba wozów niż w dyżurze';
  for (const v of vehicles) {
    if (!isObj(v) || !ids.has(v.id)) return `fleet.vehicles: nieznany wóz "${v?.id}"`;
    if (!Object.values(S).includes(v.state)) return `wóz ${v.id}: nieznany stan "${v.state}"`;
    if (!onMap(v.position) || !onMap(v.lastTile)) return `wóz ${v.id}: pozycja poza mapą`;
    if (v.path !== null && !(isArr(v.path) && v.path.every(onMap))) {
      return `wóz ${v.id}: błędna trasa`;
    }
    if (!isCount(v.pathIndex) || (v.path && v.pathIndex > v.path.length)) {
      return `wóz ${v.id}: błędny pathIndex`;
    }
    if (!Number.isFinite(v.speed) || !Number.isFinite(v.etaSec)) {
      return `wóz ${v.id}: błędna prędkość`;
    }
  }
  const states = Object.values(INCIDENT_STATES);
  const seen = new Set();
  for (const i of state.incidents.items) {
    if (!isObj(i) || typeof i.id !== 'string' || seen.has(i.id))
      return 'incidents.items: błędne id';
    seen.add(i.id);
    if (!world.incidents.templates[i.templateId]) return `zgłoszenie ${i.id}: nieznany szablon`;
    if (!states.includes(i.state)) return `zgłoszenie ${i.id}: nieznany stan "${i.state}"`;
    if (!onMap(i.position) || !onMap(i.reportedPosition)) return `zgłoszenie ${i.id}: poza mapą`;
    if (!isArr(i.assignedUnits) || !isArr(i.unitsOnScene) || !isArr(i.hiddenAttributes)) {
      return `zgłoszenie ${i.id}: błędne listy`;
    }
    if (!Number.isInteger(i.severity) || i.severity < 1) return `zgłoszenie ${i.id}: błędna powaga`;
    if (!isNum(i.createdAtSec) || !isNum(i.timeLimitSec)) return `zgłoszenie ${i.id}: błędny czas`;
  }
  for (const f of state.incidents.followUps) {
    if (!isObj(f) || !seen.has(f.parentId) || !world.incidents.templates[f.templateId]) {
      return 'incidents.followUps: błędne następstwo';
    }
  }
  for (const l of state.traffic.lights) {
    if (!world.traffic.lights.get(l?.id)) return `światło ${l?.id}: nieznane`;
  }
  for (const t of state.fire.tiles) {
    if (!onMap(t) || !isCount(t.intensity)) return 'fire.tiles: błędny kafel';
  }
  for (const v of state.lpr.vehicles) {
    if (!world.lpr.get(v?.id)) return `lpr ${v?.id}: nieznany pojazd`;
  }
  for (const s of state.sensors.items) {
    if (!world.sensors.get(s?.id)) return `czujnik ${s?.id}: nieznany`;
  }
  return null;
}

// Odtwarza migawkę w świeżo zbudowanym świecie (przed `world.start()`). Zgłasza wyjątek przy błędzie:
// świat jest wtedy w stanie niepewnym i trzeba go zbudować od nowa.
// -> { budget, loadout, timeSec, timeScale }
export function applyShiftState(world, state) {
  const problem = validateShiftState(state, world);
  if (problem) throw new Error(`zapis dyżuru odrzucony: ${problem}`);
  const s = clone(state);
  const { incidents, fleet, fire } = world;
  const tail = (list, left) => list.slice(list.length - left);

  // Zgłoszenia i generator losowy.
  incidents.timeSec = s.incidents.timeSec;
  incidents.counter = s.incidents.counter;
  if (s.incidents.rng !== null) incidents.rng.setState?.(s.incidents.rng);
  incidents.schedule = tail(incidents.schedule, s.incidents.scheduleLeft);
  incidents.incidents = s.incidents.items.map((i) =>
    Object.assign(Object.create(Incident.prototype), i),
  );
  incidents.followUps = s.incidents.followUps.map(({ parentId, ...f }) => ({
    ...f,
    parent: incidents.get(parentId),
  }));

  // Blokady dróg (wozy jeszcze stoją w bazach, więc nic się nie przelicza).
  for (const i of incidents.active()) world.hazards.block(i.id);

  // Flota.
  fleet.routeTokens = new Map(s.fleet.routeTokens);
  for (const saved of s.fleet.vehicles) {
    const v = fleet.get(saved.id);
    for (const f of VEHICLE_FIELDS) if (!RESOURCE_FIELDS.includes(f)) v[f] = saved[f];
    v.patients ??= null; // starsze zapisy nie znają pacjentów
    // Zasoby: pojemność z bieżących ulepszeń, stan ze zapisu (starsze zapisy: pełne zasoby).
    const fresh = v.resources;
    for (const [id, r] of Object.entries(saved.resources ?? {})) {
      if (fresh[id]) fresh[id].value = Math.min(r.value, fresh[id].capacity);
    }
    v.fatigue = saved.fatigue ?? 0;
    v.refilling = saved.refilling ?? false;
  }

  // Szpitale: zajęte łóżka z czasami do wypisu.
  if (s.hospitals) world.hospitals.restoreState(s.hospitals);

  // Pożary.
  if (s.fire.rng !== null) fire.rng.setState?.(s.fire.rng);
  fire.tickAccSec = s.fire.tickAccSec;
  fire.fires = new Map(s.fire.tiles.map((t) => [tileKey(t), t]));
  fire.burnedOut = new Set(s.fire.burnedOut);
  fire.sources = new Map(s.fire.sources);
  fire.suppressAcc = new Map(s.fire.suppressAcc);

  // Zasilanie (światła i kamery), potem sygnalizacja i Zielona Fala.
  const { power } = world;
  power.pending = tail(power.pending, s.power.pendingLeft);
  power.dark = new Set(s.power.dark);
  power.rebuildDarkZone();
  for (const districtId of power.dark) {
    for (const id of power.intersectionsOf(districtId)) power.setLight(id, false);
    power.cameras?.setDistrictPowered(districtId, false);
  }
  power.repairs = new Map(s.power.repairs);
  for (const saved of s.traffic.lights) {
    const light = world.traffic.lights.get(saved.id);
    for (const f of LIGHT_FIELDS) light[f] = saved[f];
  }
  world.traffic.relief = new Map(s.traffic.relief);
  world.greenWave.active = new Map(s.greenWave.active);
  world.greenWave.cooldowns = new Map(s.greenWave.cooldowns);

  // Pogoda: stan systemu i warstwy efektów (deszcz, mgła).
  world.weatherSystem.set(s.weather);
  world.applyWeather();
  for (const [layer, on] of Object.entries(s.weather)) {
    if (on) world.bus.emit('fx:toggle', { layer, on });
  }

  // Łączność, czujniki IoT, LPR.
  world.comms.available = s.comms.available;
  world.comms.state = new Map(s.comms.relays);
  world.comms.linked = new Map(s.comms.linked);
  world.sensors.pending = tail(world.sensors.pending, s.sensors.pendingLeft);
  for (const saved of s.sensors.items) {
    const sensor = world.sensors.get(saved.id);
    for (const f of SENSOR_FIELDS) sensor[f] = saved[f];
  }
  world.lpr.lastAt = s.lpr.lastAt;
  for (const saved of s.lpr.vehicles) {
    const v = world.lpr.get(saved.id);
    for (const f of LPR_FIELDS) v[f] = saved[f];
    v.announcedFor = new Set(saved.announcedFor);
  }

  // Ocena, przebieg dyżuru, telemetria.
  world.scoring.created = new Map(s.scoring.created);
  world.scoring.arrived = new Map(s.scoring.arrived);
  world.scoring.closed = new Map(s.scoring.closed);
  const runner = world.shiftRunner;
  runner.messages = tail(runner.messages, s.runner.messagesLeft);
  runner.weather = tail(runner.weather, s.runner.weatherLeft);
  runner.createdAt = new Map(s.runner.createdAt);
  runner.reactions = new Map(s.runner.reactions);
  runner.outcomes = s.runner.outcomes;
  world.telemetry.incidents = new Map(s.telemetry.rows);
  world.telemetry.minigames = s.telemetry.minigames;
  world.telemetry.open = new Map(s.telemetry.open);
  world.debug.used = s.debugUsed === true;
  // Zdarzenia masowe: stan wynika z czasu dyżuru (plan fal jest deterministyczny).
  world.massEvents.syncTo(s.incidents.timeSec);

  // Analityk AI: patrole w toku i statystyka (starsze zapisy ich nie mają).
  world.analyst.restoreState(s.analyst);

  world.drones.restoreState(s.drones); // starsze zapisy nie mają dronów

  // Minigry przerwane zapisem startują od nowa (`startNext` woła scena po zbudowaniu widoku).
  world.minigames.queue = s.minigameQueue;
  world.clock.setTimeScale(s.timeScale);
  return {
    budget: s.budget,
    loadout: s.loadout,
    timeSec: s.incidents.timeSec,
    timeScale: s.timeScale,
  };
}
