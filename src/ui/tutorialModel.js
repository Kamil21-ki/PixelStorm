// Czysta logika nakładki samouczka (bez DOM): położenie dymka względem podświetlenia.
// Prostokąty: { left, top, width, height } w pikselach okna.

const overlaps = (a, b) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

const clamp = (v, min, max) => Math.max(min, Math.min(v, Math.max(min, max)));

// Dymek w rogu okna (gdy nie ma celu albo nie mieści się obok niego).
export function cornerPosition(anchor, size, viewport, margin) {
  const [vertical, horizontal] = anchor.split('-');
  return {
    left: horizontal === 'left' ? margin : viewport.width - size.width - margin,
    top: vertical === 'top' ? margin : viewport.height - size.height - margin,
  };
}

// -> { left, top }: obok celu (prawo, lewo, pod, nad) tak, żeby go nie zasłaniał;
// bez celu albo gdy nigdzie się nie mieści, w rogu `anchor`.
export function placeBubble({ target, size, viewport, anchor, gap, margin }) {
  const corner = cornerPosition(anchor, size, viewport, margin);
  if (!target) return corner;
  const midX = target.left + target.width / 2 - size.width / 2;
  const midY = target.top + target.height / 2 - size.height / 2;
  const candidates = [
    { left: target.left + target.width + gap, top: midY },
    { left: target.left - size.width - gap, top: midY },
    { left: midX, top: target.top + target.height + gap },
    { left: midX, top: target.top - size.height - gap },
  ];
  for (const c of candidates) {
    const spot = {
      left: clamp(c.left, margin, viewport.width - size.width - margin),
      top: clamp(c.top, margin, viewport.height - size.height - margin),
    };
    if (!overlaps({ ...spot, ...size }, target)) return spot;
  }
  return corner;
}

// Prostokąt celu powiększony o margines (podświetlenie nie dotyka krawędzi elementu).
export function padRect(rect, pad) {
  return {
    left: rect.left - pad,
    top: rect.top - pad,
    width: rect.width + 2 * pad,
    height: rect.height + 2 * pad,
  };
}
