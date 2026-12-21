import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEVERITY_COLORS } from '../src/core/config.js';
import { WCAG_AA_TEXT, contrastRatio } from '../src/core/contrast.js';
import { DEUTERANOPIA_CSS, PALETTES } from '../src/core/palettes.js';

const css = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');
const tokens = Object.fromEntries(
  [...css.matchAll(/--(color-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map(([, k, v]) => [k, v]),
);

const contrast = contrastRatio;

describe('motyw UI: kontrast WCAG AA (>= 4.5:1 dla tekstu)', () => {
  const backgrounds = ['color-bg', 'color-panel', 'color-panel-2'];
  const texts = [
    'color-text',
    'color-muted',
    'color-accent',
    'color-danger',
    'color-warning',
    'color-info',
  ];

  for (const bg of backgrounds) {
    for (const fg of texts) {
      it(`${fg} na ${bg}`, () => {
        expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
      });
    }
  }

  it('ciemny tekst na kolorach akcentu i powagi', () => {
    for (const bg of [tokens['color-accent'], tokens['color-warning'], ...SEVERITY_COLORS]) {
      expect(contrast(tokens['color-on-accent'], bg)).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
    }
  });
});

describe('kontrast: znane pary kolorów', () => {
  it('liczy wartości graniczne WCAG', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBe(1);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
  });

  it('tekst główny na tle panelu ma kontrast co najmniej AAA (7:1)', () => {
    expect(contrast(tokens['color-text'], tokens['color-panel'])).toBeGreaterThanOrEqual(7);
  });
});

describe('wariant deuteranopii', () => {
  const backgrounds = ['color-bg', 'color-panel', 'color-panel-2'].map((k) => tokens[k]);

  it('kolory tekstu z nadpisanych tokenów mają kontrast AA na wszystkich tłach', () => {
    for (const [name, color] of Object.entries(DEUTERANOPIA_CSS)) {
      for (const bg of backgrounds) {
        expect(contrast(color, bg), `${name} na ${bg}`).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
      }
    }
  });

  it('ciemny tekst na kolorach powagi ma kontrast AA', () => {
    for (const bg of PALETTES.deuteranopia.severity) {
      expect(contrast(tokens['color-on-accent'], bg), bg).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
    }
  });

  it('paleta nie opiera się na parze czerwień-zieleń: sygnały są różne i bez zieleni', () => {
    const { severity, signal } = PALETTES.deuteranopia;
    expect(new Set(severity).size).toBe(severity.length);
    expect(new Set(Object.values(signal)).size).toBe(3);
    for (const hex of severity) {
      const n = parseInt(hex.slice(1), 16);
      const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
      expect(g > r && g > b, `${hex} nie może być "zielony"`).toBe(false);
    }
  });
});
