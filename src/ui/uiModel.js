// Czysta logika interfejsu dyspozytorskiego (bez DOM): etykiety, sortowanie, filtry,
// opis prędkości czasu i skróty klawiszowe. Testowane w Vitest.
import { actionForCode, keyLabel } from '../core/keybindings.js';

export const SEVERITY_LABELS = ['Niska', 'Umiarkowana', 'Podwyższona', 'Wysoka', 'Krytyczna'];
export const STATE_LABELS = {
  reported: 'Zgłoszone',
  detected: 'Potwierdzone',
  dispatched: 'Jednostki w drodze',
  onScene: 'Działania na miejscu',
  resolved: 'Zakończone',
  failed: 'Niepowodzenie',
};
// Ikona + etykieta: stan nie jest przekazywany samym kolorem.
export const STATE_ICONS = {
  reported: '❗',
  detected: '👁',
  dispatched: '➜',
  onScene: '●',
  resolved: '✔',
  failed: '✖',
};
export const TYPE_ICONS = { fire: '🔥', collision: '💥', hazard: '☣', technical: '🔧' };
export const SERVICE_LABELS = { fire: 'Straż pożarna', ambulance: 'Pogotowie', police: 'Policja' };
export const SERVICE_ICONS = { fire: '🚒', ambulance: '🚑', police: '🚓' };

export const UNIT_STATUS = {
  idle: { label: 'Wolna', icon: '✔' },
  dispatched: { label: 'Wysłana', icon: '➜' },
  enRoute: { label: 'W drodze', icon: '➜' },
  onScene: { label: 'Na miejscu', icon: '●' },
  returning: { label: 'Powrót do bazy', icon: '↩' },
  waiting: { label: 'Czeka na trasę', icon: '⚠' },
  loaded: { label: 'Z poszkodowanymi - wybierz szpital', icon: '✚' },
  transporting: { label: 'Transport do szpitala', icon: '✚' },
};

export const DRONE_STATUS = {
  ready: { label: 'Gotowy w bazie', icon: '✔' },
  outbound: { label: 'Leci do celu', icon: '➜' },
  watching: { label: 'Obserwuje', icon: '◉' },
  returning: { label: 'Powrót do bazy', icon: '↩' },
  charging: { label: 'Ładowanie baterii', icon: '⚡' },
};

export const DRONE_ERROR_LABELS = {
  noDrone: 'Brak drona.',
  incidentClosed: 'Zgłoszenie jest już zamknięte.',
  charging: 'Dron się ładuje.',
  outOfRange: 'Za daleko: bateria nie starczy na lot i powrót.',
};

export const DISPATCH_ERROR_LABELS = {
  unitBusy: 'Jednostka jest zajęta.',
  incidentClosed: 'Zgłoszenie jest już zamknięte.',
  noRoute: 'Brak przejazdu do miejsca zdarzenia.',
  lowResources: 'Za mało zasobów - jednostka musi wrócić do bazy i się uzupełnić.',
  noComms: 'Jednostka poza zasięgiem łączności - nie przyjmuje rozkazów.',
  unknownUnit: 'Nieznana jednostka.',
  unknownIncident: 'Nieznane zgłoszenie.',
};
export const SPECIALTY_LABELS = { general: 'ogólny', trauma: 'urazowy', burn: 'oparzeniowy' };
export const NEED_LABELS = { general: 'ogólne', trauma: 'urazy', burn: 'oparzenia' };
export const FIT_LABELS = {
  match: { icon: '✔', label: 'pasuje' },
  partial: { icon: '≈', label: 'częściowo pasuje' },
  mismatch: { icon: '✖', label: 'nie pasuje - dłuższe leczenie' },
};
export const TRANSPORT_ERROR_LABELS = {
  full: 'Szpital jest przepełniony i nie przyjmie poszkodowanych.',
  noRoute: 'Brak przejazdu do szpitala.',
  notLoaded: 'Karetka nie wiezie poszkodowanych.',
  unknownUnit: 'Nieznana jednostka.',
  unknownHospital: 'Nieznany szpital.',
};
export const PATROL_ERROR_LABELS = {
  unknownArea: 'Nieznany kwartał.',
  alreadyPatrolled: 'Ten kwartał ma już patrol.',
  tooMany: 'Osiągnięto limit patroli prewencyjnych.',
  noUnit: 'Brak wolnego radiowozu.',
  noRoute: 'Brak przejazdu na miejsce.',
};
export const RISK_LEVEL_LABELS = {
  high: { icon: '▲▲', label: 'wysokie' },
  medium: { icon: '▲', label: 'podwyższone' },
  low: { icon: '●', label: 'niskie' },
};
export const GREEN_WAVE_ERROR_LABELS = {
  unknownIntersection: 'Nieznane skrzyżowanie.',
  notOnRoute: 'Skrzyżowanie nie leży na trasie wozu.',
  blackout: 'Brak zasilania - Zielona Fala nie działa na tym skrzyżowaniu.',
  alreadyActive: 'Zielona Fala już działa na tym skrzyżowaniu.',
  cooldown: 'Skrzyżowanie odpoczywa po poprzedniej fali.',
  limit: 'Osiągnięto limit jednocześnie aktywnych fal.',
};

// Wiersze paska skrótów u dołu: aktualne klawisze z ustawień + stałe sterowanie mapą.
export function shortcutRows(b) {
  return [
    { keys: [keyLabel(b.pause)], label: 'Pauza' },
    { keys: [b.speed1, b.speed2, b.speed3].map(keyLabel), label: 'Prędkość czasu' },
    { keys: [keyLabel(b.close)], label: 'Zamknij panel' },
    { keys: [keyLabel(b.heatmap)], label: 'Mapa ciepła' },
    { keys: ['W', 'A', 'S', 'D'], label: 'Przesuń mapę' },
    { keys: ['Kółko'], label: 'Przybliż mapę' },
  ];
}

export const severityLabel = (severity) => SEVERITY_LABELS[Math.min(5, Math.max(1, severity)) - 1];
// Wskaźnik powagi bez koloru: np. "■■■□□".
export const severityBars = (severity) => '■'.repeat(severity) + '□'.repeat(5 - severity);

export function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatCountdown(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const formatNumber = (n) => Math.round(n).toLocaleString('pl-PL');

// Zgłoszenia: aktywne przed zamkniętymi, potem powaga malejąco, potem starsze wyżej.
export function sortIncidents(list) {
  return [...list].sort(
    (a, b) =>
      Number(a.isClosed) - Number(b.isClosed) ||
      b.severity - a.severity ||
      a.createdAtSec - b.createdAtSec,
  );
}

export const DEFAULT_FILTERS = Object.freeze({ types: [], onlyUnassigned: false, minSeverity: 1 });

// types: puste = wszystkie typy.
export function filterIncidents(list, filters = DEFAULT_FILTERS) {
  return list.filter(
    (i) =>
      (filters.types.length === 0 || filters.types.includes(i.type)) &&
      i.severity >= filters.minSeverity &&
      (!filters.onlyUnassigned || i.isClosed || i.assigned.length === 0),
  );
}

// Zamknięte zgłoszenia zostają na liście przez keepMs (czas rzeczywisty).
export function visibleIncidents(snapshotIncidents, closedSeenAt, nowMs, keepMs) {
  return snapshotIncidents.filter((inc) => {
    if (!inc.isClosed) return true;
    if (!closedSeenAt.has(inc.id)) closedSeenAt.set(inc.id, nowMs);
    return nowMs - closedSeenAt.get(inc.id) < keepMs;
  });
}

// Grupuje posortowane zgłoszenia: te z jednego zdarzenia masowego trafiają pod wspólny nagłówek.
// Grupa stoi na miejscu swojego najpilniejszego zgłoszenia, wewnątrz zostaje kolejność priorytetu.
// -> [{ kind: 'incident', incident } | { kind: 'group', id, name, items[], active, maxSeverity }]
export function groupIncidents(sorted, massEvents = []) {
  const groups = new Map();
  const out = [];
  for (const inc of sorted) {
    const gid = inc.massEventId ?? null;
    if (!gid) {
      out.push({ kind: 'incident', incident: inc });
      continue;
    }
    let group = groups.get(gid);
    if (!group) {
      const ev = massEvents.find((e) => e.id === gid);
      group = { kind: 'group', id: gid, name: ev?.name ?? 'Zdarzenie masowe', items: [] };
      groups.set(gid, group);
      out.push(group);
    }
    group.items.push(inc);
  }
  for (const g of groups.values()) {
    const open = g.items.filter((i) => !i.isClosed);
    g.active = open.length;
    g.maxSeverity = open.reduce((m, i) => Math.max(m, i.severity), 0);
  }
  return out;
}

// Baner zdarzenia masowego: odliczanie (do startu albo do końca), fala i liczba aktywnych zgłoszeń.
export function massBannerView(ev) {
  const upcoming = ev.phase === 'upcoming';
  return {
    title: `${ev.typeName}: ${ev.name}`,
    zone: ev.zoneName,
    label: upcoming ? 'Start za' : ev.phase === 'live' ? 'Do końca' : 'Zakończone',
    countdown: ev.phase === 'ended' ? '' : formatCountdown(ev.countdownSec),
    wave: upcoming ? 'Zapowiedź' : `Fala ${ev.wave}/${ev.waves}`,
    active: `Aktywne zgłoszenia: ${ev.active}`,
    done: `obsłużone ${ev.resolved}/${ev.total}`,
    urgent: ev.active > 0 && ev.phase === 'live',
  };
}

// Opis aktualnej skali czasu do wskaźnika (ikona + etykieta, nie sam kolor).
export function describeClock(scale) {
  if (scale === 0) return { mode: 'paused', icon: '⏸', label: 'Pauza' };
  if (scale < 1) {
    return {
      mode: 'slow',
      icon: '🐢',
      label: `Slow-motion ×${scale.toFixed(2).replace('.', ',')}`,
    };
  }
  if (scale > 1) return { mode: 'fast', icon: '⏩', label: `Przyspieszenie ×${scale}` };
  return { mode: 'normal', icon: '▶', label: 'Czas rzeczywisty ×1' };
}

// Kod klawisza (KeyboardEvent.code) -> akcja interfejsu albo null. speeds: balance.timeSpeeds.
export function hotkeyAction(code, speeds, bindings) {
  return actionForCode(code, bindings, speeds);
}

// Zmiana pogody -> komunikat albo null (tylko pogorszenie).
function weatherNarration({ rain, fog }) {
  const parts = [];
  if (fog === true) parts.push('mgła skraca zasięg kamer AI');
  if (rain === true) parts.push('ulewa wydłuża drogę hamowania');
  if (!parts.length) return null; // ustąpienie pogody nie wymaga komunikatu
  return {
    from: 'Pogoda',
    priority: 'high',
    text: `Zmiana pogody: ${parts.join(', ')}.`,
  };
}

// Komunikat radiowy z zdarzenia gry albo null. ctx: { incidentName(id), unitName(id) }.
export function narrate(event, p, ctx) {
  const inc = (id) => ctx.incidentName(id);
  const unit = (id) => ctx.unitName(id);
  switch (event) {
    case 'incident:created':
      return {
        from: 'Zgłoszenia',
        priority: p.severity >= 4 ? 'critical' : 'normal',
        text: `Nowe zgłoszenie: ${inc(p.id)} (powaga ${p.severity}/5).`,
      };
    case 'incident:detected':
      return {
        from: String(p.source).startsWith('drone-') ? 'Dron zwiadowczy' : 'Kamery AI',
        priority: 'normal',
        text: `Potwierdzono zdarzenie: ${inc(p.id)} (źródło: ${p.source}).`,
      };
    case 'incident:escalated':
      return {
        from: 'Dyspozytornia',
        priority: 'high',
        text: `Eskalacja: ${inc(p.id)} - powaga ${p.severity}/5, brak jednostki na miejscu.`,
      };
    case 'unit:dispatched':
      return {
        from: unit(p.unitId),
        priority: 'normal',
        text: p.incidentId
          ? `Przyjęto, jedziemy do: ${inc(p.incidentId)} (ETA ${formatCountdown(p.etaSec)}).`
          : `Wyjazd, ETA ${formatCountdown(p.etaSec)}.`,
      };
    case 'unit:arrived':
      return {
        from: unit(p.unitId),
        priority: 'normal',
        text: p.incidentId ? `Na miejscu: ${inc(p.incidentId)}.` : 'Na miejscu.',
      };
    case 'unit:returned':
      return {
        from: unit(p.unitId),
        priority: 'normal',
        text: 'Wróciliśmy do bazy, gotowi do wyjazdu.',
      };
    case 'unit:rerouted':
      return {
        from: unit(p.unitId),
        priority: 'normal',
        text: `Droga zablokowana, nowa trasa (ETA ${formatCountdown(p.etaSec)}).`,
      };
    case 'incident:resolved':
      return {
        from: 'Dyspozytornia',
        priority: p.outcome === 'success' ? 'normal' : 'high',
        text: `${p.outcome === 'success' ? 'Zakończono' : 'Niepowodzenie'}: ${inc(p.id)} (${formatCountdown(p.elapsedSec)}).`,
      };
    case 'greenwave:activated':
      return {
        from: 'Sygnalizacja',
        priority: 'normal',
        text: `Zielona Fala na skrzyżowaniu #${p.intersectionId} dla ${unit(p.unitId)}: ETA ${formatCountdown(p.etaBeforeSec)} → ${formatCountdown(p.etaAfterSec)}.`,
      };
    case 'greenwave:rejected':
      return {
        from: 'Sygnalizacja',
        priority: 'high',
        text: GREEN_WAVE_ERROR_LABELS[p.reason] ?? 'Odrzucono Zieloną Falę.',
      };
    case 'mass:start':
      return {
        from: 'Zdarzenie masowe',
        priority: 'high',
        text: `Start: ${p.name} (${p.zoneName}). Spodziewanych fal: ${p.waves}, drogi dojazdowe zakorkowane.`,
      };
    case 'mass:wave':
      return {
        from: 'Zdarzenie masowe',
        priority: p.major > 0 ? 'critical' : 'high',
        text: `Fala ${p.wave}/${p.waves}: ${p.count} nowych zgłoszeń${p.major > 0 ? `, w tym poważnych: ${p.major}` : ''}.`,
      };
    case 'mass:end':
      return {
        from: 'Zdarzenie masowe',
        priority: 'normal',
        text: `Koniec: ${p.name}. Pozostało aktywnych zgłoszeń: ${p.active}.`,
      };
    case 'incident:chained':
      return {
        from: 'Zgłoszenia',
        priority: 'high',
        text: `Zdarzenie wtórne: ${inc(p.id)} - następstwo zdarzenia ${inc(p.parentId)}.`,
      };
    case 'power:outage':
      return {
        from: 'Sieć energetyczna',
        priority: 'critical',
        text: `Awaria zasilania: ${p.districtName}. Światła zgasły, kamery wyłączone do naprawy.`,
      };
    case 'power:restored':
      return {
        from: 'Sieć energetyczna',
        priority: 'normal',
        text: `Zasilanie przywrócone: ${p.districtName}.`,
      };
    case 'weather:changed':
      return weatherNarration(p);
    case 'minigame:start':
      return {
        from: 'Dyspozytornia',
        priority: 'normal',
        text: 'Rozpoczęto akcję - czas zwolnił.',
      };
    case 'minigame:end':
      return {
        from: 'Dyspozytornia',
        priority: p.result?.success ? 'normal' : 'high',
        text: p.result?.success
          ? 'Akcja zakończona powodzeniem.'
          : 'Akcja zakończona niepowodzeniem.',
      };
    default:
      return null;
  }
}

// Zdarzenia dispatched / arrived / returned / rerouted / resolved nadaje RadioSystem (data/radio.json).
export const NARRATED_EVENTS = [
  'incident:created',
  'incident:detected',
  'incident:escalated',
  'incident:chained',
  'mass:start',
  'mass:wave',
  'mass:end',
  'power:outage',
  'power:restored',
  'weather:changed',
  'greenwave:activated',
  'greenwave:rejected',
  'minigame:start',
  'minigame:end',
];

export const PRIORITY_LABELS = {
  normal: { icon: '•', label: '' },
  high: { icon: '▲', label: 'PILNE' },
  critical: { icon: '‼', label: 'KRYTYCZNE' },
};
