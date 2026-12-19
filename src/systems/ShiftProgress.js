// Postęp kampanii: gwiazdki per dyżur i odblokowywanie (czysta logika).
// storage: { getItem, setItem } (localStorage lub atrapa w testach).
export class ShiftProgress {
  // best + onChange: stan trzyma kampania (Campaign), zapis robi onChange.
  constructor(storage, key, { best = null, onChange = null } = {}) {
    this.storage = storage;
    this.key = key;
    this.onChange = onChange;
    this.best = best ?? this.load();
  }

  load() {
    try {
      const raw = JSON.parse(this.storage?.getItem(this.key) ?? '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  stars(shiftId) {
    return this.best[shiftId] ?? 0;
  }

  isCompleted(shiftId) {
    return this.stars(shiftId) >= 1;
  }

  // Zapisuje najlepszy wynik. -> true, gdy rekord się poprawił.
  record(shiftId, stars) {
    if (stars <= this.stars(shiftId)) return false;
    this.best[shiftId] = stars;
    if (this.onChange) {
      this.onChange(this.best);
      return true;
    }
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.best));
    } catch {
      // brak dostępu do pamięci - postęp trwa tylko w sesji
    }
    return true;
  }

  // shifts: wszystkie dyżury. Domyślnie wymaga ukończenia poprzedniego wg `order`;
  // pole `requires` (lista id) nadpisuje tę regułę.
  isUnlocked(shift, shifts) {
    if (shift.requires) return shift.requires.every((id) => this.isCompleted(id));
    const earlier = shifts.filter((s) => s.order < shift.order);
    if (earlier.length === 0) return true;
    const prev = earlier.reduce((a, b) => (b.order > a.order ? b : a));
    return this.isCompleted(prev.id);
  }

  // Id następnego dyżuru (wg `order`) albo null.
  next(shift, shifts) {
    const later = shifts.filter((s) => s.order > shift.order);
    return later.length ? later.reduce((a, b) => (b.order < a.order ? b : a)).id : null;
  }
}
