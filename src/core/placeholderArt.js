import { PLACEHOLDER_RENDER as P, ICON_PALETTE } from './config.js';
import { createSeededRng } from './seededRng.js';
import { cssColor, paletteColor } from './assetManifest.js';

// Rysuje placeholder w kontekście Canvas 2D (rozmiar w pikselach tekstury).
// Kolorowa figura + etykieta klucza, żeby grafik i programista widzieli, czego brakuje.
const ink = cssColor(ICON_PALETTE.ink);
const rgba = (value, alpha) => {
  const n = Number(value);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

function label(ctx, text, cx, cy, maxW, color = ink) {
  let size = Math.max(P.labelMinPx * P.scale, 10 * P.scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const min = P.labelMinPx;
  for (;;) {
    ctx.font = `bold ${size}px sans-serif`;
    if (ctx.measureText(text).width <= maxW || size <= min) break;
    size -= 1;
  }
  ctx.fillStyle = color;
  ctx.fillText(text, cx, cy);
}

const border = () => P.borderPx * P.scale;

function box(ctx, w, h, spec, text) {
  const b = border();
  ctx.fillStyle = cssColor(paletteColor(spec.color));
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = ink;
  ctx.lineWidth = b;
  ctx.strokeRect(b / 2, b / 2, w - b, h - b);
  label(ctx, text, w / 2, h / 2, w - 2 * b);
}

function disc(ctx, w, h, spec, text) {
  const b = border();
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w / 2 - b / 2, h / 2 - b / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = cssColor(paletteColor(spec.color));
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = b;
  ctx.stroke();
  label(ctx, text, w / 2, h / 2, w * 0.8);
}

// Wóz przodem na wschód (prawa strona): przednia szyba i dwa światła na dachu.
function vehicle(ctx, w, h, spec, text) {
  const b = border();
  ctx.fillStyle = cssColor(paletteColor(spec.color));
  ctx.fillRect(b, b, w - 2 * b, h - 2 * b);
  ctx.strokeStyle = ink;
  ctx.lineWidth = b;
  ctx.strokeRect(b / 2, b / 2, w - b, h - b);
  ctx.fillStyle = ink;
  ctx.fillRect(w * 0.78, h * 0.18, w * 0.14, h * 0.64);
  const red = cssColor(ICON_PALETTE['signal.red']);
  const blue = cssColor(ICON_PALETTE['signal.blue']);
  const [front, back] = spec.beacon === 'b' ? [blue, red] : [red, blue];
  ctx.fillStyle = spec.beacon ? front : ink;
  ctx.fillRect(w * 0.42, h * 0.1, w * 0.12, h * 0.3);
  ctx.fillStyle = spec.beacon ? back : ink;
  ctx.fillRect(w * 0.42, h * 0.6, w * 0.12, h * 0.3);
  label(ctx, text, w * 0.3, h / 2, w * 0.36);
}

// Pinezka: kropla z czubkiem w dolnym środku; piktogram typu w główce.
function pin(ctx, w, h, spec, text) {
  const b = border();
  const r = w / 2 - b;
  const cy = r + b;
  ctx.beginPath();
  ctx.arc(w / 2, cy, r, Math.PI * 0.85, Math.PI * 0.15 + Math.PI * 2);
  ctx.lineTo(w / 2, h - b);
  ctx.closePath();
  ctx.fillStyle = cssColor(paletteColor(spec.color));
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = b;
  ctx.stroke();
  ctx.fillStyle = ink;
  const g = r * 0.55;
  ctx.beginPath();
  if (spec.glyph === 'triangle') {
    ctx.moveTo(w / 2, cy - g);
    ctx.lineTo(w / 2 + g, cy + g * 0.8);
    ctx.lineTo(w / 2 - g, cy + g * 0.8);
  } else if (spec.glyph === 'diamond') {
    ctx.moveTo(w / 2, cy - g);
    ctx.lineTo(w / 2 + g, cy);
    ctx.lineTo(w / 2, cy + g);
    ctx.lineTo(w / 2 - g, cy);
  } else if (spec.glyph === 'lens') {
    ctx.arc(w / 2, cy, g * 0.8, 0, Math.PI * 2);
  } else {
    ctx.rect(w / 2 - g * 0.8, cy - g * 0.8, g * 1.6, g * 1.6);
  }
  ctx.closePath();
  ctx.fill();
  label(ctx, text, w / 2, h - r * 0.9, w - 2 * b, ink);
}

function radial(ctx, w, h, stops) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function glow(ctx, w, h) {
  radial(ctx, w, h, [
    [0, 'rgba(255, 255, 255, 1)'],
    [0.4, 'rgba(255, 255, 255, 0.4)'],
    [1, 'rgba(255, 255, 255, 0)'],
  ]);
}

// Cząsteczka ognia/dymu: miękkie koła (jak dawny placeholder FireRenderer).
function particle(ctx, w, h, spec) {
  const c = paletteColor(spec.color);
  const stops = [
    [0, rgba(spec.core ? paletteColor(spec.core) : c, 1)],
    [0.33, rgba(spec.core ? paletteColor(spec.core) : c, spec.core ? 1 : 0.7)],
    [0.34, rgba(c, 0.7)],
    [0.66, rgba(c, 0.7)],
    [0.67, rgba(c, 0.35)],
    [1, rgba(c, 0)],
  ];
  radial(ctx, w, h, stops);
}

// Kafelkowany deszcz: ukośne smugi; powtarzają się bezszwowo (smugi zawijane przy krawędzi).
function rain(ctx, w, h, spec) {
  const rng = createSeededRng(7);
  ctx.strokeStyle = rgba(paletteColor(spec.color), 0.9);
  ctx.lineWidth = Math.max(2, w / 48);
  ctx.lineCap = 'round';
  const dx = -w * 0.06;
  const dy = h * 0.22;
  for (let i = 0; i < 9; i++) {
    const x = rng() * w;
    const y = rng() * h;
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + dx, y + oy + dy);
        ctx.stroke();
      }
    }
  }
}

// Kafelkowana mgła: miękkie plamy zawijane przy krawędziach.
function fog(ctx, w, h, spec) {
  const rng = createSeededRng(11);
  const c = paletteColor(spec.color);
  for (let i = 0; i < 7; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = w * (0.22 + rng() * 0.2);
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, rgba(c, 0.55));
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
}

const DRAWERS = { box, vehicle, pin, disc, glow, particle, rain, fog };
// Kształty bez etykiety (efekty i kafelki).
const UNLABELED = new Set(['glow', 'particle', 'rain', 'fog']);

export function drawPlaceholder(ctx, w, h, key, spec) {
  ctx.clearRect(0, 0, w, h);
  const draw = DRAWERS[spec.shape] ?? box;
  draw(ctx, w, h, spec, UNLABELED.has(spec.shape) ? '' : (spec.label ?? key));
}
