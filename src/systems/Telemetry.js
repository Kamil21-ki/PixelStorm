// Telemetria dyżuru: po jednym wierszu na zgłoszenie i na minigrę, eksport do CSV.
// Czysta logika (bez DOM i Phasera); zapis pliku robi wywołujący (Electron / przeglądarka / sim).
// cfg: balance.telemetry { csvDelimiter, decimals }; now(): czas gry w sekundach.

export const INCIDENT_COLUMNS = [
  'shiftId',
  'incidentId',
  'templateId',
  'type',
  'severityStart',
  'severityEnd',
  'createdSec',
  'detectedSec',
  'firstDispatchSec',
  'firstArrivalSec',
  'closedSec',
  'reactionSec',
  'unitsSent',
  'escalations',
  'outcome',
  'lost',
  'peopleSaved',
  'infrastructureLoss',
  'debug',
  'x',
  'y',
  'districtId',
];

export const MINIGAME_COLUMNS = [
  'shiftId',
  'incidentId',
  'type',
  'startSec',
  'endSec',
  'durationSec',
  'success',
  'score',
  'penaltyTotal',
  'reason',
];

// Pole CSV: cudzysłów, gdy zawiera separator, cudzysłów lub koniec wiersza.
export function csvField(value, delimiter, decimals) {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'number' ? String(roundTo(value, decimals)) : String(value);
  if (typeof value === 'number' && delimiter !== '.') text = text.replace('.', ',');
  return /["\r\n]/.test(text) || text.includes(delimiter)
    ? `"${text.replaceAll('"', '""')}"`
    : text;
}

const roundTo = (v, decimals) => {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
};

export function toCsv(columns, rows, { csvDelimiter, decimals }) {
  const lines = [columns.join(csvDelimiter)];
  for (const row of rows) {
    lines.push(columns.map((c) => csvField(row[c], csvDelimiter, decimals)).join(csvDelimiter));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export class Telemetry {
  constructor({ bus, cfg, shiftId, now, isDebug = () => false }) {
    Object.assign(this, { bus, cfg, shiftId, now, isDebug });
    this.incidents = new Map(); // id -> wiersz
    this.minigames = [];
    this.open = new Map(); // incidentId -> początek bieżącej minigry
    this.handlers = [
      ['incident:created', (e) => this.onCreated(e)],
      ['incident:detected', ({ id }) => this.mark(id, 'detectedSec')],
      ['unit:dispatched', (e) => this.onDispatched(e)],
      ['unit:arrived', ({ incidentId }) => this.mark(incidentId, 'firstArrivalSec')],
      ['incident:escalated', ({ id, severity }) => this.onEscalated(id, severity)],
      ['incident:resolved', (e) => this.onResolved(e)],
      ['minigame:start', (e) => this.onMinigameStart(e)],
      ['minigame:end', (e) => this.onMinigameEnd(e)],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
  }

  // Zapisuje czas pierwszego wystąpienia zdarzenia dla zgłoszenia.
  mark(id, field) {
    const row = this.incidents.get(id);
    if (row && row[field] === null) row[field] = this.now();
  }

  onCreated({ id, type, templateId, severity, position, districtId }) {
    this.incidents.set(id, {
      shiftId: this.shiftId,
      incidentId: id,
      templateId,
      type,
      severityStart: severity,
      severityEnd: severity,
      createdSec: this.now(),
      detectedSec: null,
      firstDispatchSec: null,
      firstArrivalSec: null,
      closedSec: null,
      reactionSec: null,
      unitsSent: 0,
      escalations: 0,
      outcome: null,
      lost: null,
      peopleSaved: 0,
      infrastructureLoss: 0,
      debug: false,
      x: position?.x ?? null,
      y: position?.y ?? null,
      districtId: districtId ?? null,
    });
  }

  onDispatched({ unitId, incidentId }) {
    const row = this.incidents.get(incidentId);
    if (!row) return;
    row.unitsSent += 1;
    if (row.firstDispatchSec === null) {
      row.firstDispatchSec = this.now();
      row.reactionSec = row.firstDispatchSec - row.createdSec;
    }
    row.lastUnit = unitId;
  }

  onEscalated(id, severity) {
    const row = this.incidents.get(id);
    if (!row) return;
    row.escalations += 1;
    row.severityEnd = severity;
  }

  onResolved({ id, outcome }) {
    const row = this.incidents.get(id);
    if (!row) return;
    row.closedSec = this.now();
    row.outcome = outcome;
    row.lost = outcome === 'success' ? 0 : 1;
  }

  onMinigameStart({ type, incidentId }) {
    this.open.set(`${type}:${incidentId}`, this.now());
  }

  onMinigameEnd({ type, incidentId, result }) {
    const key = `${type}:${incidentId}`;
    const startSec = this.open.get(key) ?? this.now();
    this.open.delete(key);
    this.minigames.push({
      shiftId: this.shiftId,
      incidentId,
      type,
      startSec,
      endSec: this.now(),
      durationSec: result?.timeUsed ?? null,
      success: Boolean(result?.success),
      score: result?.score ?? null,
      penaltyTotal: result?.penaltyTotal ?? 0,
      reason: result?.reason ?? null,
    });
    const row = this.incidents.get(incidentId);
    if (row) row.peopleSaved += result?.applied?.peopleSaved ?? 0;
  }

  // Dopisuje pola, które znają tylko encje (straty, ludzie). inc: Incident.
  syncFrom(incidents) {
    for (const inc of incidents) {
      const row = this.incidents.get(inc.id);
      if (!row) continue;
      row.infrastructureLoss = inc.infrastructureLoss;
      row.peopleSaved = Math.max(row.peopleSaved, inc.peopleSaved);
      row.debug = this.isDebug();
      if (row.outcome === null) row.lost = 1; // otwarte na koniec dyżuru = strata
    }
  }

  incidentRows() {
    return [...this.incidents.values()];
  }

  // Punkty dla mapy cieplnej: pozycja i typ każdego zgłoszenia z dyżuru.
  points() {
    return this.incidentRows()
      .filter((r) => r.x !== null && r.y !== null)
      .map((r) => ({ x: r.x, y: r.y, type: r.type }));
  }

  // -> { incidents: tekst CSV, minigames: tekst CSV }
  csv() {
    return {
      incidents: toCsv(INCIDENT_COLUMNS, this.incidentRows(), this.cfg),
      minigames: toCsv(MINIGAME_COLUMNS, this.minigames, this.cfg),
    };
  }
}

// Nazwa pliku bez znaków niedozwolonych w Windows: <dyżur>_<data>_<rodzaj>.csv
export function telemetryFileName(shiftId, stamp, kind) {
  const safe = (s) => String(s).replace(/[^a-zA-Z0-9-]/g, '-');
  return `${safe(shiftId)}_${safe(stamp)}_${kind}.csv`;
}
