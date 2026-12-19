import { ICON_PALETTE } from './config.js';

// Czysta logika manifestu grafik (bez Phasera): walidacja, domyślne wartości, kolory.
// Format opisuje docs/art-guide.md.

export const PLACEHOLDER_SHAPES = [
  'box',
  'vehicle',
  'pin',
  'disc',
  'glow',
  'particle',
  'rain',
  'fog',
];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isUnit = (v) => typeof v === 'number' && v >= 0 && v <= 1;

// Token z palety ("signal.red") albo "#rrggbb" -> liczba koloru; nieznany -> szary.
export function paletteColor(token, fallback = 0x8a96b0) {
  if (typeof token !== 'string') return fallback;
  if (token in ICON_PALETTE) return ICON_PALETTE[token];
  return /^#[0-9a-f]{6}$/i.test(token) ? Number.parseInt(token.slice(1), 16) : fallback;
}

export const cssColor = (value) => `#${value.toString(16).padStart(6, '0')}`;

function normalizeSprite(key, raw, tilePx) {
  const fail = (msg) => {
    throw new Error(`Manifest: sprite "${key}": ${msg}`);
  };
  if (!isObject(raw)) fail('wpis musi być obiektem');
  const { frame } = raw;
  if (!isObject(frame) || !isPosInt(frame.w) || !isPosInt(frame.h)) {
    fail('"frame" musi mieć całkowite dodatnie "w" i "h"');
  }
  const anchor = { x: 0.5, y: 0.5, ...raw.anchor };
  if (!isUnit(anchor.x) || !isUnit(anchor.y)) fail('"anchor" musi mieć x i y z przedziału 0-1');
  const tiles = raw.tiles ?? frame.w / tilePx;
  if (typeof tiles !== 'number' || !(tiles > 0)) fail('"tiles" musi być liczbą większą od 0');
  if (raw.file !== undefined && typeof raw.file !== 'string') fail('"file" musi być tekstem');
  const ph = { shape: 'box', color: 'ink', ...raw.placeholder };
  if (!PLACEHOLDER_SHAPES.includes(ph.shape)) {
    fail(
      `nieznany kształt placeholdera "${ph.shape}" (dozwolone: ${PLACEHOLDER_SHAPES.join(', ')})`,
    );
  }
  if (ph.resolution !== undefined && !isPosInt(ph.resolution)) {
    fail('placeholder.resolution musi być dodatnią liczbą całkowitą');
  }
  return {
    key,
    file: raw.file ?? null,
    atlasFrame: raw.atlasFrame ?? key,
    // standalone: tylko osobny plik (np. kafelkowane warstwy pogody), bez szukania w atlasie.
    standalone: raw.standalone === true,
    frame: { w: frame.w, h: frame.h },
    anchor,
    tiles,
    placeholder: ph,
  };
}

// Surowy JSON -> znormalizowany manifest. Błędy opisują klucz i pole.
export function normalizeManifest(raw) {
  if (!isObject(raw)) throw new Error('Manifest: plik musi być obiektem JSON');
  const tilePx = raw.meta?.tilePx ?? 32;
  if (!isPosInt(tilePx))
    throw new Error('Manifest: meta.tilePx musi być dodatnią liczbą całkowitą');
  const maps = raw.maps ?? {};
  const atlases = raw.atlases ?? {};
  for (const [key, a] of Object.entries(atlases)) {
    if (typeof a?.image !== 'string' || typeof a?.data !== 'string') {
      throw new Error(`Manifest: atlas "${key}" wymaga pól "image" i "data"`);
    }
  }
  const sprites = new Map();
  for (const [key, entry] of Object.entries(raw.sprites ?? {})) {
    sprites.set(key, normalizeSprite(key, entry, tilePx));
  }
  return { version: raw.version ?? 1, tilePx, maps, atlases, sprites };
}

// Rozmiar wyświetlany w kaflach: szerokość z manifestu, wysokość z proporcji rzeczywistej klatki
// (podmieniony plik o innej proporcji nie zostanie zniekształcony).
export function displayTiles(entry, actual = entry.frame) {
  return { w: entry.tiles, h: (entry.tiles * actual.h) / actual.w };
}

// Mnożnik rozmiaru ikon zależny od zoomu kamery (1 przy zoomie >= fullBelowZoom).
export function iconBoost(zoom, { fullBelowZoom, maxBoost }) {
  if (!(zoom > 0) || zoom >= fullBelowZoom) return 1;
  return Math.min(maxBoost, fullBelowZoom / zoom);
}
