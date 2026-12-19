import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEVERITY_COLORS } from '../src/core/config.js';

const css = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');
const tokens = Object.fromEntries(
  [...css.matchAll(/--(color-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map(([, k, v]) => [k, v]),
);

const channel = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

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
        expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('ciemny tekst na kolorach akcentu i powagi', () => {
    for (const bg of [tokens['color-accent'], tokens['color-warning'], ...SEVERITY_COLORS]) {
      expect(contrast(tokens['color-on-accent'], bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
