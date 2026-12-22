// Model menu głównego (czysta logika): co oferuje przycisk "Kontynuuj" i jakie są pozycje menu.

export const MENU_IDS = Object.freeze({
  CONTINUE: 'continue',
  NEW_CAMPAIGN: 'newCampaign',
  SHIFTS: 'shifts',
  ENDLESS: 'endless',
  DAILY: 'daily',
  LESSON: 'lesson',
  REPLAY: 'replay',
  SETTINGS: 'settings',
  CREDITS: 'credits',
  QUIT: 'quit',
});

export function formatClock(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Zapis dyżuru w toku ma pierwszeństwo; bez niego: pierwszy odblokowany, nieukończony dyżur.
// -> { kind: 'resume', shift, elapsedSec } | { kind: 'next', shift } | null
export function continueTarget({ saveMeta, shifts, progress }) {
  const saved = saveMeta ? shifts.find((s) => s.id === saveMeta.shiftId) : null;
  if (saved) return { kind: 'resume', shift: saved, elapsedSec: saveMeta.elapsedSec ?? 0 };
  const next = shifts.find((s) => progress.isUnlocked(s, shifts) && !progress.isCompleted(s.id));
  return next ? { kind: 'next', shift: next } : null;
}

const shiftName = (s) => `Dyżur ${s.order}: ${s.name}`;

// -> [{ id, label, hint, enabled }] w kolejności z menu.
export function mainMenuItems({ target, canQuit = true, today = '', lesson = false }) {
  const cont = target
    ? target.kind === 'resume'
      ? {
          label: 'Kontynuuj',
          hint: `${shiftName(target.shift)} · zapis z ${formatClock(target.elapsedSec)}`,
        }
      : { label: 'Kontynuuj kampanię', hint: `następny: ${shiftName(target.shift)}` }
    : { label: 'Kontynuuj', hint: 'brak zapisu' };
  return [
    { id: MENU_IDS.CONTINUE, ...cont, enabled: target !== null },
    { id: MENU_IDS.NEW_CAMPAIGN, label: 'Nowa kampania', hint: 'zaczyna od zera', enabled: true },
    { id: MENU_IDS.SHIFTS, label: 'Wybór dyżuru', hint: null, enabled: true },
    {
      id: MENU_IDS.ENDLESS,
      label: 'Tryb bez końca',
      hint: 'przetrwaj jak najdłużej',
      enabled: true,
    },
    {
      id: MENU_IDS.DAILY,
      label: 'Wyzwanie dnia',
      hint: today ? `scenariusz z ${today}` : null,
      enabled: true,
    },
    {
      id: MENU_IDS.LESSON,
      label: 'Tryb lekcji',
      hint: lesson ? 'włączony: quiz po dyżurze' : 'wyłączony',
      enabled: true,
    },
    { id: MENU_IDS.REPLAY, label: 'Wczytaj powtórkę', hint: null, enabled: true },
    { id: MENU_IDS.SETTINGS, label: 'Ustawienia', hint: null, enabled: true },
    // Pozycja "Napisy końcowe" ukryta do czasu uzupełnienia zespołu (scena Credits zostaje w grze).
    { id: MENU_IDS.QUIT, label: 'Wyjście', hint: null, enabled: canQuit },
  ];
}
