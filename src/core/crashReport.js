// Czyste funkcje ekranu awarii (bez DOM i Phasera, testowalne w Vitest).
const IGNORED = [/ResizeObserver loop/i];

// Błąd (Error, tekst albo dowolna wartość) -> { message, stack }.
export function normalizeError(value) {
  if (value instanceof Error) return { message: value.message, stack: value.stack ?? '' };
  if (typeof value === 'string') return { message: value, stack: '' };
  try {
    return { message: JSON.stringify(value), stack: '' };
  } catch {
    return { message: String(value), stack: '' };
  }
}

export const isIgnorable = (message) => IGNORED.some((re) => re.test(message));

export function formatCrashReport(
  { message, stack },
  { scenes = [], version = '?', now = new Date() },
) {
  return [
    `NEXUS: Smart City Command ${version}`,
    `Czas: ${now.toISOString()}`,
    `Aktywne sceny: ${scenes.join(', ') || '-'}`,
    `Błąd: ${message}`,
    stack ? `\n${stack}` : '',
  ].join('\n');
}
