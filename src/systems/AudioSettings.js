// Ustawienia głośności i lektora: czysty stan + zapis (storage wstrzykiwany, np. localStorage).
export const AUDIO_BUSES = ['sfx', 'radio', 'ambient', 'ui'];
const VOLUME_KEYS = ['master', ...AUDIO_BUSES];
const FLAG_KEYS = ['muted', 'voice'];

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

export class AudioSettings {
  constructor({ bus, defaults, storage = null, storageKey }) {
    this.bus = bus;
    this.storage = storage;
    this.storageKey = storageKey;
    this.values = { ...defaults };
    this.load();
  }

  load() {
    let saved = null;
    try {
      saved = JSON.parse(this.storage?.getItem(this.storageKey) ?? 'null');
    } catch {
      saved = null; // uszkodzony zapis: zostają wartości domyślne
    }
    if (saved && typeof saved === 'object') {
      for (const key of Object.keys(this.values)) {
        if (key in saved) this.assign(key, saved[key]);
      }
    }
  }

  assign(key, value) {
    if (VOLUME_KEYS.includes(key)) this.values[key] = clamp01(value);
    else if (FLAG_KEYS.includes(key)) this.values[key] = value === true;
    else return false;
    return true;
  }

  get(key) {
    return this.values[key];
  }

  // Zmiana + zapis + powiadomienie. -> true, gdy wartość się zmieniła.
  set(key, value) {
    const before = this.values[key];
    if (!this.assign(key, value) || this.values[key] === before) return false;
    try {
      this.storage?.setItem(this.storageKey, JSON.stringify(this.values));
    } catch {
      // brak miejsca / tryb prywatny: ustawienia działają, tylko się nie zapisują
    }
    this.bus?.emit('audio:settings', { settings: { ...this.values } });
    return true;
  }

  // Głośność szyny po uwzględnieniu głośności głównej i wyciszenia (0-1).
  busGain(bus) {
    return this.values.muted ? 0 : this.values.master * (this.values[bus] ?? 1);
  }

  snapshot() {
    return { ...this.values };
  }
}
