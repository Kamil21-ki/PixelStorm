import { compareEntries } from '../core/Leaderboard.js';
import { formatClock } from './mainMenuModel.js';

// Opis porównania wyniku z najlepszym wcześniejszym (czysta logika).
// -> { record, text }
export function compareWithBest(current, best) {
  if (!best) return { record: true, text: 'Pierwszy wynik w tabeli.' };
  const record = compareEntries(current, best) < 0;
  const dt = current.timeSec - best.timeSec;
  const dp = current.peopleSaved - best.peopleSaved;
  const signed = (v, text) => `${v < 0 ? '−' : '+'}${text}`;
  const diff = `czas ${signed(dt, formatClock(Math.abs(dt)))}, osoby ${signed(dp, Math.abs(dp))}`;
  const bestText = `${formatClock(best.timeSec)}, ${best.peopleSaved} os. (${best.name}, ${best.date})`;
  return {
    record,
    text: `${record ? 'Nowy rekord! Poprzedni najlepszy' : 'Najlepszy'}: ${bestText} · ${diff}`,
  };
}
