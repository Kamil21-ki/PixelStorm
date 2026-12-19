import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import {
  displayTiles,
  iconBoost,
  normalizeManifest,
  paletteColor,
} from '../src/core/assetManifest.js';
import { ICON_PALETTE, ICON_ZOOM, SEVERITY_COLORS } from '../src/core/config.js';
import { FxLayers } from '../src/systems/FxLayers.js';

const root = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const raw = readJson('assets/manifest.json');
const manifest = normalizeManifest(raw);
const atlasFrames = readJson('assets/sprites/nexus.json').frames;

describe('manifest grafik', () => {
  it('jest poprawny i zawiera wymagane ikony', () => {
    const required = [
      'unit.fire.off',
      'unit.ambulance.a',
      'unit.police.b',
      'icon.pin.fire',
      'icon.pin.collision',
      'icon.pin.hazard',
      'icon.camera',
      'icon.sensor.warn',
      'icon.sensor.alarm',
      'icon.severity.1',
      'icon.severity.5',
      'fx.fire',
      'fx.smoke',
      'fx.glow',
      'fx.rain',
      'fx.fog',
    ];
    for (const key of required) expect(manifest.sprites.has(key), key).toBe(true);
  });

  it('rozmiar klatki w manifeście zgadza się z klatką w atlasie', () => {
    for (const entry of manifest.sprites.values()) {
      const f = atlasFrames[entry.atlasFrame];
      if (!f || entry.standalone || entry.file) continue;
      expect({ key: entry.key, ...entry.frame }).toEqual({
        key: entry.key,
        w: f.sourceSize.w,
        h: f.sourceSize.h,
      });
    }
  });

  it('pliki wskazane w "file" istnieją w repozytorium', () => {
    for (const entry of manifest.sprites.values()) {
      if (entry.file)
        expect(existsSync(new URL(`assets/${entry.file}`, root)), entry.file).toBe(true);
    }
  });

  it('wszystkie tokeny kolorów placeholderów istnieją w palecie', () => {
    for (const { key, placeholder } of manifest.sprites.values()) {
      for (const field of ['color', 'core']) {
        const token = placeholder[field];
        if (token) expect(token in ICON_PALETTE, `${key}.${field}=${token}`).toBe(true);
      }
    }
  });

  it('odrzuca błędne wpisy z czytelnym komunikatem', () => {
    const bad = (sprite) => normalizeManifest({ sprites: { x: sprite } });
    expect(() => bad({ frame: { w: 0, h: 8 } })).toThrow(/sprite "x".*frame/);
    expect(() => bad({ frame: { w: 8, h: 8 }, anchor: { x: 2 } })).toThrow(/anchor/);
    expect(() => bad({ frame: { w: 8, h: 8 }, tiles: -1 })).toThrow(/tiles/);
    expect(() => bad({ frame: { w: 8, h: 8 }, placeholder: { shape: 'kot' } })).toThrow(/kształt/);
    expect(() => normalizeManifest({ meta: { tilePx: 0 } })).toThrow(/tilePx/);
  });

  it('wartości domyślne: środek jako punkt zaczepienia, szerokość z tilePx', () => {
    const m = normalizeManifest({ sprites: { x: { frame: { w: 64, h: 32 } } } });
    const e = m.sprites.get('x');
    expect(e.anchor).toEqual({ x: 0.5, y: 0.5 });
    expect(e.tiles).toBe(2);
    expect(e.placeholder.shape).toBe('box');
  });

  it('podmieniona grafika o innej proporcji nie jest zniekształcana', () => {
    const e = manifest.sprites.get('unit.fire.off');
    expect(displayTiles(e)).toEqual({ w: e.tiles, h: e.tiles / 2 });
    expect(displayTiles(e, { w: 64, h: 64 })).toEqual({ w: e.tiles, h: e.tiles });
  });
});

describe('CREDITS.md', () => {
  const credits = readFileSync(new URL('CREDITS.md', root), 'utf8');
  const walk = (dir) =>
    readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? walk(`${dir}${d.name}/`) : [`${dir}${d.name}`],
    );

  it('wymienia każdy plik z assets/ (poza manifestem)', () => {
    const files = walk('assets/').filter((f) => !/manifest\.json$|\.gitkeep$/.test(f));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(credits, f).toContain(f.replace(/^assets\//, ''));
  });
});

describe('paleta ikon', () => {
  it('tokeny i kolory szesnastkowe zamieniają się na liczby', () => {
    expect(paletteColor('signal.red')).toBe(0xff3b3b);
    expect(paletteColor('#336699')).toBe(0x336699);
    expect(paletteColor('nie-ma-takiego', 1)).toBe(1);
  });

  it('sygnały pojazdów są czerwone/niebieskie, czujniki żółte/czerwone', () => {
    const [r, b] = [ICON_PALETTE['signal.red'], ICON_PALETTE['signal.blue']];
    expect(r >> 16).toBeGreaterThan(200);
    expect(b & 255).toBeGreaterThan(200);
    expect(ICON_PALETTE['sensor.warn'] >> 16).toBeGreaterThan(200);
    expect((ICON_PALETTE['sensor.warn'] >> 8) & 255).toBeGreaterThan(150);
    expect(ICON_PALETTE['sensor.alarm']).toBe(r);
  });

  it('każdy poziom powagi ma swój kolor', () => {
    for (let i = 1; i <= SEVERITY_COLORS.length; i++) {
      expect(ICON_PALETTE[`severity.${i}`]).toBe(parseInt(SEVERITY_COLORS[i - 1].slice(1), 16));
    }
  });
});

describe('powiększanie ikon przy oddaleniu', () => {
  it('100% i więcej: bez zmian; 50%: rośnie, ale nie ponad limit', () => {
    expect(iconBoost(1, ICON_ZOOM)).toBe(1);
    expect(iconBoost(2, ICON_ZOOM)).toBe(1);
    expect(iconBoost(0.5, ICON_ZOOM)).toBe(ICON_ZOOM.maxBoost);
    const mid = iconBoost(0.8, ICON_ZOOM);
    expect(mid).toBeGreaterThan(1);
    expect(mid).toBeLessThanOrEqual(ICON_ZOOM.maxBoost);
  });

  it('ikona 28x36 przy zoomie 50% ma na ekranie co najmniej 20 px wysokości', () => {
    const e = manifest.sprites.get('icon.pin.fire');
    const h = displayTiles(e).h * 32 * 0.5 * iconBoost(0.5, ICON_ZOOM);
    expect(h).toBeGreaterThanOrEqual(20);
  });
});

describe('FxLayers', () => {
  const setup = (initial) => {
    const bus = new EventEmitter();
    const changes = [];
    bus.on('fx:changed', (e) => changes.push(e));
    return { bus, changes, fx: new FxLayers({ bus, initial }) };
  };

  it('domyślnie wszystkie warstwy wyłączone', () => {
    const { fx } = setup();
    expect(fx.state).toEqual({ rain: false, fog: false, dispatcher: false });
  });

  it('przełącza i nadaje fx:changed tylko przy zmianie', () => {
    const { fx, changes } = setup();
    expect(fx.toggle('rain')).toBe(true);
    expect(fx.set('rain', true)).toBe(false);
    expect(changes).toEqual([
      { layer: 'rain', on: true, state: { rain: true, fog: false, dispatcher: false } },
    ]);
    fx.toggle('rain');
    expect(fx.isOn('rain')).toBe(false);
  });

  it('reaguje na fx:toggle z szyny i ignoruje nieznane warstwy', () => {
    const { bus, fx, changes } = setup();
    bus.emit('fx:toggle', { layer: 'fog' });
    bus.emit('fx:toggle', { layer: 'dispatcher', on: true });
    bus.emit('fx:toggle', { layer: 'snow' });
    expect(changes.map((c) => c.layer)).toEqual(['fog', 'dispatcher']);
    fx.destroy();
    bus.emit('fx:toggle', { layer: 'rain' });
    expect(fx.isOn('rain')).toBe(false);
  });
});
