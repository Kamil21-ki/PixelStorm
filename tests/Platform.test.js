import { describe, expect, it, vi } from 'vitest';
import { createFullscreen } from '../src/platform/fullscreen.js';
import { createPlatform } from '../src/platform/index.js';

describe('warstwa platformy', () => {
  it('przeglądarka: zapisy trafiają do localStorage pod osobnymi kluczami', async () => {
    const data = {};
    const localStorage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = v) };
    const platform = createPlatform({ localStorage });
    expect(platform.kind).toBe('web');
    for (const slot of ['campaign', 'shift', 'scores'])
      await platform.saveAdapter(slot).write(slot);
    expect(data).toEqual({
      'nexus.campaign': 'campaign',
      'nexus.shiftSave': 'shift',
      'nexus.scores': 'scores',
    });
  });

  it('zablokowany localStorage: gra działa z zapisem w pamięci', () => {
    const env = {
      get localStorage() {
        throw new Error('SecurityError');
      },
    };
    const platform = createPlatform(env);
    expect(platform.storage).toBeNull();
    expect(platform.saveAdapter('campaign').kind).toBe('memory');
  });

  it('Electron: zapis idzie przez most do pliku', () => {
    const platform = createPlatform({ nexus: { isElectron: true, save: {} } });
    expect(platform.kind).toBe('desktop');
    expect(platform.saveAdapter('shift').kind).toBe('file');
  });

  it('nieznane miejsce zapisu jest błędem', () => {
    expect(() => createPlatform({}).saveAdapter('inne')).toThrow('nieznane');
  });

  it('pełny ekran: stan i wywołania Fullscreen API, brak obsługi nie rzuca', () => {
    const doc = {
      fullscreenElement: null,
      documentElement: { requestFullscreen: vi.fn() },
      exitFullscreen: vi.fn(),
    };
    const fullscreen = createFullscreen(doc);
    expect(fullscreen.isActive()).toBe(false);
    fullscreen.enter();
    fullscreen.exit();
    expect(doc.documentElement.requestFullscreen).toHaveBeenCalled();
    expect(doc.exitFullscreen).toHaveBeenCalled();
    expect(createFullscreen({ documentElement: {} }).enter()).toBeUndefined();
  });
});
