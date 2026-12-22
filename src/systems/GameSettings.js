// Ustawienia gracza (obraz, dostępność, skróty) zapisywane osobno od zapisu kampanii.
// Dźwięk ma własny magazyn (AudioSettings). storage: { getItem, setItem } (np. localStorage).
import { checkRebind, findConflicts, isBindableCode, normalizeCode } from '../core/keybindings.js';

const FLAGS = ['fullscreen', 'reduceFlicker', 'colorblind', 'civilianTraffic'];

export function clampUiScale(value, { min, max, step }, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n / step) * step));
}

// Zawsze zwraca poprawny komplet ustawień: nieznane i błędne pola wracają do domyślnych.
export function sanitizeSettings(raw, cfg, base = cfg.defaults) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...base, bindings: { ...base.bindings } };
  out.uiScale = clampUiScale(src.uiScale, cfg.uiScale, base.uiScale);
  for (const key of FLAGS) if (typeof src[key] === 'boolean') out[key] = src[key];
  const saved = src.bindings && typeof src.bindings === 'object' ? src.bindings : {};
  const bindings = {};
  for (const action of Object.keys(cfg.defaults.bindings)) {
    const code = normalizeCode(saved[action]);
    const usable = isBindableCode(code) && !cfg.reservedKeys.includes(code);
    bindings[action] = usable ? code : base.bindings[action];
  }
  // Zapis uszkodzony ręcznie (dwa razy ten sam klawisz): wracają skróty bazowe.
  out.bindings = findConflicts(bindings).length ? { ...base.bindings } : bindings;
  return out;
}

export class GameSettings {
  // prefersReducedMotion: systemowe "ogranicz animacje" jako domyślna redukcja migotania.
  constructor({ bus, cfg, storage = null, prefersReducedMotion = false }) {
    this.bus = bus;
    this.cfg = cfg;
    this.storage = storage;
    const defaults = {
      ...cfg.defaults,
      reduceFlicker: cfg.defaults.reduceFlicker || prefersReducedMotion,
    };
    this.defaults = defaults;
    this.values = sanitizeSettings(null, cfg, defaults);
    this.load();
  }

  load() {
    let saved = null;
    try {
      saved = JSON.parse(this.storage?.getItem(this.cfg.storageKey) ?? 'null');
    } catch {
      saved = null; // uszkodzony zapis: zostają wartości domyślne
    }
    if (saved) this.values = sanitizeSettings(saved, this.cfg, this.defaults);
  }

  get(key) {
    return this.values[key];
  }

  binding(action) {
    return this.values.bindings[action];
  }

  bindings() {
    return { ...this.values.bindings };
  }

  snapshot() {
    return { ...this.values, bindings: this.bindings() };
  }

  // Zmiana pojedynczej wartości (nie skrótu). -> true, gdy coś się zmieniło.
  set(key, value) {
    if (key === 'bindings' || !(key in this.values)) return false;
    const next = sanitizeSettings({ ...this.values, [key]: value }, this.cfg, this.values);
    if (next[key] === this.values[key]) return false;
    this.values = next;
    this.commit([key]);
    return true;
  }

  // Zmiana skrótu. -> { ok } albo { ok: false, reason, with } (konflikt nie zmienia nic).
  rebind(action, code) {
    if (!(action in this.values.bindings)) return { ok: false, reason: 'invalid' };
    const check = checkRebind(this.values.bindings, action, code, this.cfg.reservedKeys);
    if (!check.ok) return check;
    this.values.bindings[action] = normalizeCode(code);
    this.commit(['bindings']);
    return { ok: true };
  }

  // Przypisuje klawisz i oddaje poprzedni klawisz akcji tej, która go miała.
  swap(action, code) {
    const next = normalizeCode(code);
    const check = checkRebind(this.values.bindings, action, next, this.cfg.reservedKeys);
    if (check.ok) return this.rebind(action, next);
    if (check.reason !== 'conflict') return check;
    const previous = this.values.bindings[action];
    this.values.bindings[check.with] = previous;
    this.values.bindings[action] = next;
    this.commit(['bindings']);
    return { ok: true, swappedWith: check.with };
  }

  resetBindings() {
    this.values.bindings = { ...this.cfg.defaults.bindings };
    this.commit(['bindings']);
  }

  resetAll() {
    this.values = sanitizeSettings(null, this.cfg, this.defaults);
    this.commit(Object.keys(this.values));
  }

  commit(keys) {
    try {
      this.storage?.setItem(this.cfg.storageKey, JSON.stringify(this.values));
    } catch {
      // brak miejsca / tryb prywatny: ustawienia działają, tylko się nie zapisują
    }
    this.bus?.emit('settings:changed', { settings: this.snapshot(), keys });
  }
}
