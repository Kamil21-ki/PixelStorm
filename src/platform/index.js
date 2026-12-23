// Warstwa platformy: wspólny interfejs zapisu i pełnego ekranu dla przeglądarki i Electrona.
import { createFullscreen } from './fullscreen.js';
import { createSaveAdapter, safeLocalStorage } from './storage.js';

export function createPlatform(env) {
  return {
    kind: env.nexus?.isElectron ? 'desktop' : 'web',
    // Drobne zapisy klucz-wartość (ustawienia, dźwięk, lekcja): { getItem, setItem } albo null.
    storage: safeLocalStorage(env),
    saveAdapter: (slot) => createSaveAdapter(env, slot),
    // Bez dokumentu (testy w Node) pełnego ekranu nie ma.
    fullscreen: env.document ? createFullscreen(env.document) : undefined,
  };
}

export const platform = createPlatform(globalThis);
