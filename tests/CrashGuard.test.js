import { describe, expect, it } from 'vitest';
import { formatCrashReport, isIgnorable, normalizeError } from '../src/core/crashReport.js';

describe('CrashGuard (czyste funkcje)', () => {
  it('normalizuje Error, tekst i obiekty', () => {
    expect(normalizeError(new Error('boom')).message).toBe('boom');
    expect(normalizeError('tekst')).toEqual({ message: 'tekst', stack: '' });
    expect(normalizeError({ a: 1 }).message).toBe('{"a":1}');
  });

  it('ignoruje niegroźne błędy przeglądarki', () => {
    expect(isIgnorable('ResizeObserver loop limit exceeded')).toBe(true);
    expect(isIgnorable('Cannot read properties of undefined')).toBe(false);
  });

  it('raport zawiera wersję, czas, sceny i stos', () => {
    const text = formatCrashReport(
      { message: 'x', stack: 'at foo' },
      { scenes: ['City'], version: '1.0.0', now: new Date('2026-12-20T10:00:00Z') },
    );
    expect(text).toContain('1.0.0');
    expect(text).toContain('2026-12-20T10:00:00.000Z');
    expect(text).toContain('City');
    expect(text).toContain('at foo');
  });
});
