import { speechText } from './radioTemplates.js';

// Opcjonalny lektor komunikatów radiowych (Web Speech API, pl-PL), włączany w ustawieniach.
// Czyta wszystko, co trafia do dziennika (radio:message). Głośność = master * radio.
export class RadioVoice {
  // synth: window.speechSynthesis; Utterance: SpeechSynthesisUtterance; audio: AudioManager
  constructor({ bus, settings, cfg, synth, Utterance, audio = null }) {
    this.bus = bus;
    this.settings = settings;
    this.cfg = cfg; // balance.audio.voice + radio.maxQueuedVoices
    this.synth = synth;
    this.Utterance = Utterance;
    this.audio = audio;
    this.queued = 0;
    this.onMessage = (m) => this.speak(m);
    bus.on('radio:message', this.onMessage);
  }

  get available() {
    return Boolean(this.synth && this.Utterance);
  }

  speak({ text, priority }) {
    const { settings } = this;
    if (!this.available || !settings.get('voice') || settings.busGain('radio') <= 0) return false;
    if (this.audio && !this.audio.isUnlocked) return false;
    // Krytyczne przerywają kolejkę; zwykłe odpadają, gdy lektor nie nadąża.
    if (priority === 'critical') {
      this.synth.cancel();
      this.queued = 0;
    } else if (this.queued >= this.cfg.maxQueuedVoices) return false;
    const u = new this.Utterance(speechText(text));
    u.lang = this.cfg.lang;
    u.rate = this.cfg.rate;
    u.pitch = this.cfg.pitch;
    u.volume = settings.busGain('radio');
    const done = () => (this.queued = Math.max(0, this.queued - 1));
    u.onend = done;
    u.onerror = done;
    this.queued += 1;
    this.synth.speak(u);
    return true;
  }

  destroy() {
    this.bus.off('radio:message', this.onMessage);
    this.synth?.cancel();
  }
}
