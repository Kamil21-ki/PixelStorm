import { captureShiftState } from './ShiftSnapshot.js';

const wait = () => new Promise((resolve) => setTimeout(resolve, 0));

// Zapis dyżuru w toku: automatycznie co cfg.autosaveIntervalSec (czas rzeczywisty) i na żądanie
// (wyjście do menu, ukrycie okna). Koniec dyżuru kasuje zapis - wynik trafia do kampanii.
// store: ShiftSaveStore; cfg: balance.saves; getBudget / getLoadout: stan kampanii przy zapisie;
// enabled: () => bool (np. wyłączone w samouczku).
export class ShiftAutosave {
  constructor({ world, store, bus, cfg, getBudget, getLoadout, enabled = () => true }) {
    Object.assign(this, { world, store, bus, cfg, getBudget, getLoadout, enabled });
    this.sinceMs = 0;
    this.lastSavedSec = null;
    this.closed = false;
    this.onEnded = () => {
      this.closed = true;
      this.store.clear();
    };
    bus.on('shift:ended', this.onEnded);
  }

  destroy() {
    this.closed = true;
    this.bus.off('shift:ended', this.onEnded);
  }

  // rawDeltaMs: surowa delta klatki.
  update(rawDeltaMs) {
    this.sinceMs += rawDeltaMs;
    if (this.sinceMs < this.cfg.autosaveIntervalSec * 1000) return;
    this.sinceMs = 0;
    void this.save('auto');
  }

  capture() {
    return captureShiftState(this.world, {
      budget: this.getBudget(),
      loadout: this.getLoadout(),
    });
  }

  // reason: 'auto' | 'exit' | 'hidden'. Na wyjściu czekamy chwilę, aż wozy dostaną trasy.
  // -> true, gdy w miejscu zapisu jest stan z tej chwili.
  async save(reason = 'auto') {
    if (this.closed || !this.enabled() || this.world.shiftRunner.ended) return false;
    if (this.world.incidents.timeSec === this.lastSavedSec) return true;
    let state = this.capture();
    for (let i = 0; !state && reason !== 'auto' && i < this.cfg.settleAttempts; i++) {
      await wait();
      if (this.closed) return false;
      state = this.capture();
    }
    if (!state) return false;
    const before = this.store.lastError;
    this.lastSavedSec = state.incidents.timeSec;
    const meta = { shiftId: state.shiftId, elapsedSec: state.incidents.timeSec };
    await this.store.save(state, meta);
    const failed = this.store.lastError !== before;
    this.bus.emit(failed ? 'shift:save-failed' : 'shift:saved', { ...meta, reason });
    return !failed;
  }
}
