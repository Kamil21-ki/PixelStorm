import { AUDIO_BUSES } from './AudioSettings.js';
import { IntensityTracker, computeIntensity } from './AudioIntensity.js';
import { matchesPayload } from './radioTemplates.js';
import { createAmbient, createNoiseBuffer, expandSound, playTones } from './audioSynth.js';

const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchstart'];
const AMBIENT_FILE_KEY = 'ambient.room';

// Audio gry: szyny sfx / radio / ambient / ui z osobną głośnością, dźwięki z plików
// manifestu albo (gdy pliku brak) syntezowane w WebAudio, dynamiczny ambient.
// AudioContext powstaje dopiero po pierwszej interakcji użytkownika (wymóg przeglądarki).
export class AudioManager {
  // cfg: balance.audio; entries: manifest.audio { klucz: { file, bus } };
  // urlOf(path) -> adres albo null; createContext() -> AudioContext (do testów)
  constructor({
    bus,
    cfg,
    settings,
    entries = {},
    urlOf = () => null,
    target = typeof window === 'undefined' ? null : window,
    createContext = () => new (window.AudioContext ?? window.webkitAudioContext)(),
    fetchFn = (...a) => fetch(...a),
  }) {
    this.bus = bus;
    this.cfg = cfg;
    this.settings = settings;
    this.entries = entries;
    this.urlOf = urlOf;
    this.target = target;
    this.createContext = createContext;
    this.fetchFn = fetchFn;
    this.ctx = null;
    this.unlocked = false;
    this.buffers = new Map();
    this.gains = {};
    this.lastPlayed = new Map();
    this.ambient = null;
    this.tracker = new IntensityTracker(cfg.intensity);
    this.sinceSnapshotSec = 0;
    this.timer = null;
    this.warned = new Set();

    this.onUnlock = () => this.unlock();
    this.onClick = (e) => {
      if (e.target?.closest?.('button, [role="button"], .btn')) this.play('ui.click');
    };
    this.handlers = [
      ['audio:play', ({ sound }) => this.play(sound)],
      ['audio:set', ({ key, value }) => this.settings.set(key, value)],
      ['audio:settings', () => this.applySettings()],
      ['audio:settings-request', () => this.publishSettings()],
      ['ui:snapshot', (s) => this.onSnapshot(s)],
      ...[...new Set(cfg.events.map((r) => r.event))].map((e) => [
        e,
        (p) => this.onGameEvent(e, p),
      ]),
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
    for (const ev of UNLOCK_EVENTS) target?.addEventListener(ev, this.onUnlock, true);
    target?.addEventListener('click', this.onClick, true);
  }

  get isUnlocked() {
    return this.unlocked;
  }

  publishSettings() {
    this.bus.emit('audio:settings', { settings: this.settings.snapshot() });
  }

  // Pierwsza interakcja: tworzy kontekst, szyny, ambient i wczytuje pliki (jeśli są).
  unlock() {
    if (this.unlocked) return;
    let ctx;
    try {
      ctx = this.createContext();
    } catch (err) {
      this.warnOnce(`Audio: brak WebAudio (${err.message}) - gra bez dźwięku`);
      this.detachUnlock();
      return;
    }
    this.unlocked = true;
    this.ctx = ctx;
    this.detachUnlock();
    ctx.resume?.();
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    for (const name of AUDIO_BUSES) {
      this.gains[name] = ctx.createGain();
      this.gains[name].connect(this.master);
    }
    this.noiseBuffer = createNoiseBuffer(ctx, this.cfg.ambient.noiseSec);
    this.applySettings(true);
    this.startAmbient();
    this.loadFiles().then(() => this.startAmbient(true));
    this.timer = setInterval(() => this.tick(), this.cfg.intensity.updateMs);
    this.bus.emit('audio:ready', {});
  }

  detachUnlock() {
    for (const ev of UNLOCK_EVENTS) this.target?.removeEventListener(ev, this.onUnlock, true);
  }

  warnOnce(msg) {
    if (this.warned.has(msg)) return;
    this.warned.add(msg);
    console.warn(msg);
  }

  // Głośności szyn z ustawień (master = wyciszenie uwzględnione w busGain).
  applySettings(immediate = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const tau = this.cfg.masterRampSec;
    this.master.gain.setTargetAtTime(1, t, tau);
    for (const name of AUDIO_BUSES) {
      const g = this.gains[name].gain;
      const value = this.settings.busGain(name);
      if (immediate) g.setValueAtTime(value, t);
      else g.setTargetAtTime(value, t, tau);
    }
  }

  // Pliki z manifestu: brak pliku lub błąd dekodowania -> dźwięk syntezowany.
  async loadFiles() {
    await Promise.all(
      Object.entries(this.entries).map(async ([key, entry]) => {
        const url = this.urlOf(entry.file);
        if (!url) return;
        try {
          const res = await this.fetchFn(url);
          const data = await res.arrayBuffer();
          this.buffers.set(key, await this.ctx.decodeAudioData(data));
        } catch (err) {
          this.warnOnce(`Audio: nie wczytano "${entry.file}" (${err.message}) - dźwięk zastępczy`);
        }
      }),
    );
  }

  startAmbient(restart = false) {
    if (!this.ctx || (this.ambient && !restart)) return;
    this.ambient?.stop();
    this.ambient = createAmbient(this.ctx, this.gains.ambient, this.cfg.ambient, {
      noiseBuffer: this.noiseBuffer,
      roomBuffer: this.buffers.get(AMBIENT_FILE_KEY) ?? null,
    });
    this.ambient.setIntensity(this.tracker.value);
  }

  // Dźwięk po kluczu: plik, a gdy go brak - synteza z balance.audio.sounds.
  play(sound) {
    if (!this.ctx || !sound) return false;
    const def = this.cfg.sounds[sound];
    const entry = this.entries[sound];
    const busName = entry?.bus ?? def?.bus;
    if (!busName || !this.gains[busName]) return false;
    const now = this.ctx.currentTime;
    const last = this.lastPlayed.get(sound);
    if (def?.cooldownSec && last !== undefined && now - last < def.cooldownSec) return false;
    this.lastPlayed.set(sound, now);
    const buffer = this.buffers.get(sound);
    if (buffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.gains[busName]);
      src.start(now);
      return true;
    }
    if (!def) return false;
    playTones(this.ctx, this.gains[busName], expandSound(def), now, this.noiseBuffer);
    return true;
  }

  // Reguły z balance.audio.events: zdarzenie gry -> dźwięk.
  onGameEvent(event, payload) {
    for (const rule of this.cfg.events) {
      if (rule.event !== event || !matchesPayload(rule.match, payload)) continue;
      if (rule.minSeverity && (payload.severity ?? 0) < rule.minSeverity) continue;
      this.play(rule.sound);
    }
  }

  onSnapshot(s) {
    this.sinceSnapshotSec = 0;
    this.tracker.setTarget(computeIntensity(s.incidents, this.cfg.intensity));
  }

  tick() {
    const dt = this.cfg.intensity.updateMs / 1000;
    this.sinceSnapshotSec += dt;
    // Brak snapshotów (np. menu po wyjściu z dyżuru) = spokój.
    if (this.sinceSnapshotSec > this.cfg.intensity.staleSec) this.tracker.setTarget(0);
    this.ambient?.setIntensity(this.tracker.step(dt));
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
    this.detachUnlock();
    this.target?.removeEventListener('click', this.onClick, true);
    clearInterval(this.timer);
    this.ambient?.stop();
    this.ctx?.close?.();
  }
}
