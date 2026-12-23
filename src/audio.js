import { eventBus } from './core/EventBus.js';
import { rawManifest, getAudioUrl } from './core/assetSources.js';
import { AudioSettings } from './systems/AudioSettings.js';
import { AudioManager } from './systems/AudioManager.js';
import { RadioVoice } from './systems/RadioVoice.js';
import { platform } from './platform/index.js';

let audio = null;

// Jednorazowa inicjalizacja audio (po wczytaniu danych). Działa w tle przez całą grę;
// sam dźwięk rusza po pierwszej interakcji (AudioManager.unlock).
export function startAudio(balance) {
  if (audio) return audio;
  const cfg = balance.audio;
  const settings = new AudioSettings({
    bus: eventBus,
    defaults: cfg.defaults,
    storage: platform.storage,
    storageKey: cfg.storageKey,
  });
  const manager = new AudioManager({
    bus: eventBus,
    cfg,
    settings,
    entries: rawManifest.audio ?? {},
    urlOf: getAudioUrl,
  });
  const voice = new RadioVoice({
    bus: eventBus,
    settings,
    cfg: { ...cfg.voice, maxQueuedVoices: cfg.radio.maxQueuedVoices },
    synth: globalThis.speechSynthesis,
    Utterance: globalThis.SpeechSynthesisUtterance,
    audio: manager,
  });
  audio = { settings, manager, voice };
  return audio;
}
