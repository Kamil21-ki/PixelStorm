import { CATEGORIES, TRANSPORT_CATEGORY, VERDICTS } from '../systems/ScoringSystem.js';

// Teksty i formatowanie ekranu podsumowania (czyste funkcje, bez Phasera).
export const CATEGORY_LABELS = {
  transport: 'Transport poszkodowanych',
  reaction: 'Czas reakcji',
  rescue: 'Opanowane zgłoszenia',
  dispatch: 'Dobór jednostek',
  infrastructure: 'Straty w infrastrukturze',
};

export const VERDICT_LABELS = {
  [VERDICTS.EXCELLENT]: 'Wzorowo',
  [VERDICTS.GOOD]: 'Dobrze',
  [VERDICTS.SLOW]: 'Za wolno',
  [VERDICTS.WRONG_UNITS]: 'Błędny dobór',
  [VERDICTS.FAILED]: 'Nieudane',
  [VERDICTS.UNRESOLVED]: 'Niezakończone',
};

export const VERDICT_COLORS = {
  [VERDICTS.EXCELLENT]: '#3ddc97',
  [VERDICTS.GOOD]: '#9be15d',
  [VERDICTS.SLOW]: '#ffd166',
  [VERDICTS.WRONG_UNITS]: '#ff9f5d',
  [VERDICTS.FAILED]: '#ff5d5d',
  [VERDICTS.UNRESOLVED]: '#ff5d5d',
};

const SERVICE_LABELS = { fire: 'Straż', ambulance: 'Karetka', police: 'Policja' };

export function formatReaction(sec) {
  if (sec === null || sec === undefined) return '—';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// "Straż ✓ Karetka ✗ +Policja": wymagane służby (✓ wysłano / ✗ brak) i zbędne wozy.
export function formatUnits(row) {
  const required = row.requiredServices.map(
    (s) => `${SERVICE_LABELS[s] ?? s} ${row.sentServices.includes(s) ? '✓' : '✗'}`,
  );
  const extra = [...new Set(row.sentServices.filter((s) => !row.requiredServices.includes(s)))].map(
    (s) => `+${SERVICE_LABELS[s] ?? s}`,
  );
  return [...required, ...extra].join(' ');
}

export const percent = (v) => `${Math.round(v * 100)}%`;

export function categoryRows(report) {
  return [...CATEGORIES, TRANSPORT_CATEGORY]
    .filter((id) => report.categories[id])
    .map((id) => ({ id, label: CATEGORY_LABELS[id], ...report.categories[id] }));
}

export function formatMoney(n) {
  return `${Math.round(n).toLocaleString('pl-PL')} zł`;
}

export const HEAT_DEAD_ZONE_HINT = 'Obszar poza zasięgiem kamer';

// Wiersze listy najgorętszych obszarów; nazwę dzielnicy podaje map.districtAt(x, y).
export function hotspotRows(hotspots, map) {
  return hotspots.map((h, i) => ({
    rank: i + 1,
    label: `${map.districtAt(h.x, h.y)?.name ?? 'Poza dzielnicą'} (${h.x}, ${h.y})`,
    incidents: h.incidents,
    hint: h.deadZone ? HEAT_DEAD_ZONE_HINT : null,
  }));
}
