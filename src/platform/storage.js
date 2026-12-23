// Zapis: te same adaptery dla obu platform. Adapter: { kind, read, write, quarantine, clear }.
// W Electronie plik w katalogu danych użytkownika, w przeglądarce localStorage.

// Miejsca zapisu -> klucz localStorage (w Electronie nazwę pliku wybiera main.cjs po nazwie miejsca).
export const SAVE_KEYS = Object.freeze({
  campaign: 'nexus.campaign',
  shift: 'nexus.shiftSave',
  scores: 'nexus.scores',
});

// localStorage albo null; przy zablokowanych danych witryny sam odczyt właściwości rzuca wyjątek.
export function safeLocalStorage(env) {
  try {
    return env.localStorage ?? null;
  } catch {
    return null;
  }
}

export function createLocalStorageAdapter(storage, key) {
  return {
    kind: 'localStorage',
    read: async () => storage.getItem(key),
    write: async (text) => storage.setItem(key, text),
    quarantine: async (text) => storage.setItem(`${key}.rejected`, text),
    clear: async () => storage.removeItem(key),
  };
}

// bridge: window.nexus.save z preload.cjs (IPC do pliku).
export function createBridgeAdapter(bridge, slot) {
  return {
    kind: 'file',
    read: () => bridge.read(slot),
    write: (text) => bridge.write(text, slot),
    quarantine: (text) => bridge.quarantine(text, slot),
    clear: () => bridge.clear?.(slot),
  };
}

export function createMemoryAdapter(initial = null) {
  const adapter = {
    kind: 'memory',
    text: initial,
    rejected: [],
    read: async () => adapter.text,
    write: async (text) => {
      adapter.text = text;
    },
    quarantine: async (text) => {
      adapter.rejected.push(text);
    },
    clear: async () => {
      adapter.text = null;
    },
  };
  return adapter;
}

// Electron (plik) albo localStorage albo pamięć (gdy nic nie jest dostępne).
export function createSaveAdapter(env, slot) {
  if (!(slot in SAVE_KEYS)) throw new Error(`nieznane miejsce zapisu: ${slot}`);
  if (env.nexus?.save) return createBridgeAdapter(env.nexus.save, slot);
  const storage = safeLocalStorage(env);
  if (storage) return createLocalStorageAdapter(storage, SAVE_KEYS[slot]);
  return createMemoryAdapter();
}
