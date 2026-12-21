// Czy dostępne są narzędzia balansu (F8) i testowe haki: build deweloperski, ?debug=1,
// zapis localStorage `nexus.debug` albo Electron uruchomiony z `--nexus-debug`.
// Zwykły .exe dla gracza ich nie pokazuje.
export function isDebugEnabled(env = globalThis) {
  try {
    if (import.meta.env?.DEV) return true;
    if (env.nexus?.debug) return true;
    if (new URLSearchParams(env.location?.search ?? '').has('debug')) return true;
    return env.localStorage?.getItem('nexus.debug') === '1';
  } catch {
    return false;
  }
}
