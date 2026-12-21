// Skróty klawiszowe: czysta logika (kody `KeyboardEvent.code`), bez DOM i Phasera.
export const BINDING_ACTIONS = ['pause', 'speed1', 'speed2', 'speed3', 'close', 'heatmap'];

export const ACTION_LABELS = {
  pause: 'Pauza',
  speed1: 'Prędkość 1',
  speed2: 'Prędkość 2',
  speed3: 'Prędkość 3',
  close: 'Zamknij / wróć',
  heatmap: 'Mapa ciepła',
};

const MODIFIER = /^(Shift|Control|Alt|Meta|OS)(Left|Right)?$|^(CapsLock|NumLock|ScrollLock)$/;

// Klawisze numeryczne działają jak rząd cyfr.
export function normalizeCode(code) {
  return typeof code === 'string' ? code.replace(/^Numpad(\d)$/, 'Digit$1') : code;
}

export const eventCode = (e) => normalizeCode(e?.code);
export const matchesBinding = (e, code) => Boolean(code) && eventCode(e) === code;

export function isBindableCode(code) {
  return typeof code === 'string' && code.length > 0 && !MODIFIER.test(code);
}

const NAMED = {
  Space: 'Spacja',
  Escape: 'Esc',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

// Czytelna nazwa klawisza do etykiet i podpowiedzi.
export function keyLabel(code) {
  if (NAMED[code]) return NAMED[code];
  const m = /^(?:Key|Digit)(.)$/.exec(code ?? '');
  return m ? m[1] : (code ?? '');
}

// Akcje, którym przypisano ten sam klawisz: [{ code, actions: [...] }].
export function findConflicts(bindings) {
  const byCode = new Map();
  for (const [action, code] of Object.entries(bindings)) {
    byCode.set(code, [...(byCode.get(code) ?? []), action]);
  }
  return [...byCode].filter(([, a]) => a.length > 1).map(([code, actions]) => ({ code, actions }));
}

// Czy akcja może dostać klawisz? -> { ok: true } | { ok: false, reason, with? }
// reason: invalid (np. sam Shift) | reserved (klawisz stałych funkcji) | conflict (zajęty przez `with`).
export function checkRebind(bindings, action, code, reserved = []) {
  const next = normalizeCode(code);
  if (!isBindableCode(next)) return { ok: false, reason: 'invalid' };
  if (reserved.includes(next)) return { ok: false, reason: 'reserved' };
  const owner = Object.keys(bindings).find((a) => a !== action && bindings[a] === next);
  if (owner) return { ok: false, reason: 'conflict', with: owner };
  return { ok: true };
}

// Akcja dla naciśniętego kodu klawisza albo null. speeds: balance.timeSpeeds.
export function actionForCode(code, bindings, speeds) {
  const c = normalizeCode(code);
  if (c === bindings.pause) return { type: 'pause' };
  if (c === bindings.close) return { type: 'close' };
  if (c === bindings.heatmap) return { type: 'heatmap' };
  for (let i = 0; i < speeds.length; i++) {
    if (c === bindings[`speed${i + 1}`]) return { type: 'speed', scale: speeds[i] };
  }
  return null;
}
