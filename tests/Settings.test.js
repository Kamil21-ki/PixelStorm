import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { GameSettings, clampUiScale, sanitizeSettings } from '../src/systems/GameSettings.js';
import {
  actionForCode,
  checkRebind,
  findConflicts,
  keyLabel,
  normalizeCode,
} from '../src/core/keybindings.js';
import { SettingsApplier } from '../src/ui/SettingsApplier.js';

const cfg = JSON.parse(
  readFileSync(new URL('../data/balance.json', import.meta.url), 'utf8'),
).settings;

const memoryStorage = (initial = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
};
const make = (storage = memoryStorage(), extra = {}) =>
  new GameSettings({ bus: new EventEmitter(), cfg, storage, ...extra });

describe('zapis i odczyt ustawień', () => {
  it('startuje z domyślnymi i niczego nie zapisuje bez zmiany', () => {
    const storage = memoryStorage();
    const s = make(storage);
    expect(s.snapshot()).toEqual(cfg.defaults);
    expect(storage.data).toEqual({});
  });

  it('zmiany wracają po restarcie (nowa instancja, ten sam magazyn)', () => {
    const storage = memoryStorage();
    const s = make(storage);
    s.set('uiScale', 125);
    s.set('colorblind', true);
    s.set('reduceFlicker', true);
    s.set('fullscreen', true);
    expect(s.rebind('heatmap', 'KeyM').ok).toBe(true);
    const after = make(storage);
    expect(after.get('uiScale')).toBe(125);
    expect(after.get('colorblind')).toBe(true);
    expect(after.get('reduceFlicker')).toBe(true);
    expect(after.get('fullscreen')).toBe(true);
    expect(after.binding('heatmap')).toBe('KeyM');
    expect(after.binding('pause')).toBe('Space');
  });

  it('jest zapisywane pod własnym kluczem, nie w zapisie kampanii', () => {
    const storage = memoryStorage();
    make(storage).set('uiScale', 90);
    expect(Object.keys(storage.data)).toEqual([cfg.storageKey]);
    expect(cfg.storageKey).not.toMatch(/campaign|shiftProgress/);
  });

  it('powiadamia o zmianie przez EventBus, a brak zmiany nie emituje', () => {
    const bus = new EventEmitter();
    const spy = vi.fn();
    bus.on('settings:changed', spy);
    const s = new GameSettings({ bus, cfg, storage: memoryStorage() });
    expect(s.set('uiScale', 110)).toBe(true);
    expect(s.set('uiScale', 110)).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({ keys: ['uiScale'] });
    expect(spy.mock.calls[0][0].settings.uiScale).toBe(110);
  });

  it('uszkodzony zapis i błędne wartości wracają do domyślnych', () => {
    const broken = make(memoryStorage({ [cfg.storageKey]: '{nie json' }));
    expect(broken.snapshot()).toEqual(cfg.defaults);
    const odd = sanitizeSettings(
      {
        uiScale: 'x',
        fullscreen: 'tak',
        colorblind: 1,
        bindings: { pause: 5, close: 'ShiftLeft' },
      },
      cfg,
    );
    expect(odd).toEqual(cfg.defaults);
  });

  it('skala UI jest ograniczona do 80-150% i zaokrąglana do kroku', () => {
    expect(clampUiScale(10, cfg.uiScale, 100)).toBe(80);
    expect(clampUiScale(999, cfg.uiScale, 100)).toBe(150);
    expect(clampUiScale(112, cfg.uiScale, 100)).toBe(110);
    expect(clampUiScale('abc', cfg.uiScale, 100)).toBe(100);
    const s = make();
    s.set('uiScale', 500);
    expect(s.get('uiScale')).toBe(150);
  });

  it('systemowe "ogranicz animacje" włącza redukcję migotania tylko domyślnie', () => {
    expect(make(memoryStorage(), { prefersReducedMotion: true }).get('reduceFlicker')).toBe(true);
    const storage = memoryStorage();
    const s = make(storage, { prefersReducedMotion: true });
    s.set('reduceFlicker', false);
    expect(make(storage, { prefersReducedMotion: true }).get('reduceFlicker')).toBe(false);
  });

  it('przywracanie domyślnych skrótów i całości', () => {
    const s = make();
    s.rebind('pause', 'KeyP');
    s.set('uiScale', 120);
    s.resetBindings();
    expect(s.binding('pause')).toBe('Space');
    expect(s.get('uiScale')).toBe(120);
    s.resetAll();
    expect(s.snapshot()).toEqual(cfg.defaults);
  });
});

describe('skróty klawiszowe: walidacja konfliktów', () => {
  it('wykrywa ten sam klawisz przypisany do dwóch akcji', () => {
    expect(findConflicts(cfg.defaults.bindings)).toEqual([]);
    const conflicts = findConflicts({ ...cfg.defaults.bindings, heatmap: 'Space' });
    expect(conflicts).toEqual([{ code: 'Space', actions: ['pause', 'heatmap'] }]);
  });

  it('odrzuca przypisanie zajętego klawisza i nic nie zmienia', () => {
    const s = make();
    const spy = vi.fn();
    s.bus.on('settings:changed', spy);
    expect(s.rebind('heatmap', 'Space')).toEqual({ ok: false, reason: 'conflict', with: 'pause' });
    expect(s.binding('heatmap')).toBe('KeyH');
    expect(spy).not.toHaveBeenCalled();
  });

  it('klawisz numeryczny to ten sam klawisz co cyfra', () => {
    expect(normalizeCode('Numpad2')).toBe('Digit2');
    expect(make().rebind('heatmap', 'Numpad1')).toMatchObject({
      reason: 'conflict',
      with: 'speed1',
    });
  });

  it('odrzuca klawisze zarezerwowane i modyfikatory', () => {
    const s = make();
    expect(s.rebind('pause', 'KeyW')).toEqual({ ok: false, reason: 'reserved' });
    expect(s.rebind('pause', 'ShiftLeft')).toEqual({ ok: false, reason: 'invalid' });
    expect(s.rebind('nieznana', 'KeyP')).toMatchObject({ ok: false });
    expect(checkRebind(cfg.defaults.bindings, 'pause', 'Space', cfg.reservedKeys).ok).toBe(true);
  });

  it('ponowne przypisanie własnego klawisza nie jest konfliktem', () => {
    expect(make().rebind('pause', 'Space').ok).toBe(true);
  });

  it('zamiana miejscami oddaje akcji poprzedni klawisz', () => {
    const s = make();
    expect(s.swap('heatmap', 'Space')).toEqual({ ok: true, swappedWith: 'pause' });
    expect(s.binding('heatmap')).toBe('Space');
    expect(s.binding('pause')).toBe('KeyH');
    expect(findConflicts(s.bindings())).toEqual([]);
  });

  it('zapis z konfliktem klawiszy jest odrzucany, a zamiana zapisana poprawnie wraca', () => {
    const swapped = { ...cfg.defaults.bindings, pause: 'Escape', close: 'Space' };
    expect(sanitizeSettings({ bindings: swapped }, cfg).bindings).toEqual(swapped);
    const dup = { ...cfg.defaults.bindings, heatmap: 'Space' };
    expect(sanitizeSettings({ bindings: dup }, cfg).bindings).toEqual(cfg.defaults.bindings);
  });

  it('akcje i etykiety używają aktualnych skrótów', () => {
    const b = { ...cfg.defaults.bindings, pause: 'KeyP', close: 'Backspace' };
    expect(actionForCode('KeyP', b, [1, 2, 3])).toEqual({ type: 'pause' });
    expect(actionForCode('Space', b, [1, 2, 3])).toBeNull();
    expect(actionForCode('Backspace', b, [1, 2, 3])).toEqual({ type: 'close' });
    expect(actionForCode('Digit3', b, [1, 2, 3])).toEqual({ type: 'speed', scale: 3 });
    expect(actionForCode('KeyH', b, [1, 2, 3])).toEqual({ type: 'heatmap' });
    expect(keyLabel('KeyP')).toBe('P');
    expect(keyLabel('Space')).toBe('Spacja');
    expect(keyLabel('Digit1')).toBe('1');
  });
});

describe('SettingsApplier: zmiany działają od razu', () => {
  const fakeDoc = () => {
    const classes = new Set();
    const style = new Map();
    return {
      classes,
      style,
      fullscreenElement: null,
      body: {
        classList: {
          toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
        },
      },
      documentElement: {
        style: {
          setProperty: (k, v) => style.set(k, v),
          removeProperty: (k) => style.delete(k),
        },
      },
    };
  };

  it('ustawia klasy, zmienne CSS i preferencje wyglądu', () => {
    const bus = new EventEmitter();
    const settings = new GameSettings({ bus, cfg, storage: memoryStorage() });
    const doc = fakeDoc();
    const prefs = { colorblind: false, reduceFlicker: false };
    new SettingsApplier({ bus, settings, doc, prefs });
    expect(doc.style.get('--ui-scale')).toBe('1');

    settings.set('uiScale', 130);
    settings.set('colorblind', true);
    settings.set('reduceFlicker', true);
    expect(doc.style.get('--ui-scale')).toBe('1.3');
    expect(doc.style.get('--color-accent')).toBeDefined();
    expect(doc.classes.has('colorblind')).toBe(true);
    expect(doc.classes.has('reduce-flicker')).toBe(true);
    expect(prefs).toEqual({ colorblind: true, reduceFlicker: true });

    settings.set('colorblind', false);
    expect(doc.style.has('--color-accent')).toBe(false);
    expect(prefs.colorblind).toBe(false);
  });

  it('stosuje zapisane ustawienia już przy starcie', () => {
    const storage = memoryStorage();
    make(storage).set('uiScale', 140);
    const doc = fakeDoc();
    const bus = new EventEmitter();
    const settings = new GameSettings({ bus, cfg, storage });
    new SettingsApplier({ bus, settings, doc, prefs: {} });
    expect(doc.style.get('--ui-scale')).toBe('1.4');
  });
});
