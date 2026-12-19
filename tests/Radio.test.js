import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import {
  fillTemplate,
  matchesPayload,
  pickVariantIndex,
  resolveTopic,
  speechText,
  validateRadioData,
} from '../src/systems/radioTemplates.js';
import { RadioSystem } from '../src/systems/RadioSystem.js';
import { RadioVoice } from '../src/systems/RadioVoice.js';
import { AudioSettings } from '../src/systems/AudioSettings.js';
import { IntensityTracker, computeIntensity, layerLevel } from '../src/systems/AudioIntensity.js';
import { expandSound } from '../src/systems/audioSynth.js';
import { AudioManager } from '../src/systems/AudioManager.js';

const readJson = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const radio = readJson('data/radio.json');
const audio = readJson('data/balance.json').audio;

describe('szablony', () => {
  it('wypełnia zmienne i używa wartości zastępczych', () => {
    const vars = { unit: 'Wóz 1', location: 'Centrum' };
    expect(fillTemplate('{unit} jedzie: {location}.', vars)).toBe('Wóz 1 jedzie: Centrum.');
    expect(fillTemplate('{incidentType} w {location}', vars, { incidentType: 'zdarzenie' })).toBe(
      'zdarzenie w Centrum',
    );
    expect(fillTemplate('Pusto: {nic} .', {})).toBe('Pusto:.');
  });

  it('wybiera wariant w zakresie i nie powtarza poprzedniego', () => {
    expect(pickVariantIndex(1, () => 0.9, 0)).toBe(0);
    for (let last = 0; last < 3; last++) {
      for (const r of [0, 0.3, 0.6, 0.99]) {
        const i = pickVariantIndex(3, () => r, last);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(3);
        expect(i).not.toBe(last);
      }
    }
    expect(pickVariantIndex(3, () => 0.99)).toBe(2);
    expect(() => pickVariantIndex(0)).toThrow();
  });

  it('dopasowuje zdarzenie do tematu (wartość lub lista)', () => {
    expect(matchesPayload({ outcome: ['failed', 'timeout'] }, { outcome: 'timeout' })).toBe(true);
    expect(resolveTopic(radio.topics, 'unit:dispatched', {}).id).toBe('dispatch');
    expect(resolveTopic(radio.topics, 'incident:resolved', { outcome: 'success' }).id).toBe(
      'resolvedSuccess',
    );
    expect(resolveTopic(radio.topics, 'incident:resolved', { outcome: 'timeout' }).id).toBe(
      'resolvedFailed',
    );
    expect(resolveTopic(radio.topics, 'minigame:distress', { state: 'active' }).id).toBe(
      'firefighterDanger',
    );
    expect(resolveTopic(radio.topics, 'fire:spread', {})).toBeNull();
  });

  it('radio.json jest poprawny i ma kilka wariantów na temat', () => {
    expect(() => validateRadioData(radio)).not.toThrow();
    // Tematy dyżuru (shift:*) przekazują gotowy tekst z pliku dyżuru - jeden wariant.
    for (const t of Object.values(radio.topics).filter((x) => !x.event.startsWith('shift:')))
      expect(t.variants.length).toBeGreaterThan(1);
  });

  it('przygotowuje tekst dla lektora', () => {
    expect(speechText('ETA 1:05 → Wóz #3')).toBe('czas dojazdu 1 min 5 s do Wóz numer 3');
  });
});

describe('RadioSystem', () => {
  const snapshot = (extra = {}) => ({
    timeSec: 0,
    incidents: [{ id: 'i1', name: 'Pożar mieszkania', typeName: 'Pożar', districtName: 'Centrum' }],
    units: [
      {
        id: 'u1',
        name: 'Wóz strażacki 1',
        service: 'fire',
        state: 'idle',
        etaSec: null,
        incidentId: null,
        ...extra,
      },
    ],
  });

  function setup() {
    const bus = new EventEmitter();
    const system = new RadioSystem({ bus, data: radio, cfg: audio.radio, rand: () => 0 });
    const messages = [];
    const sounds = [];
    bus.on('radio:message', (m) => messages.push(m));
    bus.on('audio:play', (s) => sounds.push(s.sound));
    bus.emit('ui:snapshot', snapshot());
    return { bus, system, messages, sounds };
  }

  it('wysłanie jednostki daje komunikat z nazwami i roger beep', async () => {
    const { bus, messages, sounds } = setup();
    bus.emit('unit:dispatched', { unitId: 'u1', incidentId: 'i1', etaSec: 65 });
    await Promise.resolve();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ from: 'Wóz strażacki 1', topic: 'dispatch' });
    expect(messages[0].text).toContain('pożar');
    expect(messages[0].text).toContain('Centrum');
    expect(messages[0].text).toContain('1:05');
    expect(messages[0].text).not.toMatch(/[{}]/);
    expect(sounds).toEqual(['radio.roger']);
  });

  it('obsługuje dojazd, na miejscu, zagrożenie strażaka i zakończenie', async () => {
    const { bus, messages } = setup();
    bus.emit('unit:arrived', { unitId: 'u1', incidentId: 'i1' });
    bus.emit('minigame:distress', {
      type: 'firefight',
      incidentId: 'i1',
      unitId: 'u1',
      state: 'active',
    });
    bus.emit('incident:resolved', { id: 'i1', outcome: 'failed', elapsedSec: 90 });
    await Promise.resolve();
    expect(messages.map((m) => m.topic)).toEqual([
      'onScene',
      'firefighterDanger',
      'resolvedFailed',
    ]);
    expect(messages[1].priority).toBe('critical');
    expect(messages[2].priority).toBe('high');
  });

  it('melduje zbliżanie się jednostki raz na zgłoszenie', async () => {
    const { bus, messages } = setup();
    const near = snapshot({
      state: 'enRoute',
      etaSec: audio.radio.approachEtaSec,
      incidentId: 'i1',
    });
    bus.emit('ui:snapshot', near);
    bus.emit('ui:snapshot', near);
    await Promise.resolve();
    expect(messages.map((m) => m.topic)).toEqual(['approaching']);
    bus.emit('ui:snapshot', snapshot());
    bus.emit('ui:snapshot', near);
    await Promise.resolve();
    expect(messages).toHaveLength(2);
  });

  it('ignoruje zdarzenia bez tematu i po destroy', async () => {
    const { bus, system, messages } = setup();
    bus.emit('fire:spread', {});
    system.destroy();
    bus.emit('unit:returned', { unitId: 'u1' });
    await Promise.resolve();
    expect(messages).toHaveLength(0);
  });
});

describe('ustawienia audio', () => {
  const memory = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  };

  it('zapisuje, wczytuje i ogranicza wartości', () => {
    const storage = memory();
    const bus = new EventEmitter();
    const events = [];
    bus.on('audio:settings', (e) => events.push(e));
    const a = new AudioSettings({ bus, defaults: audio.defaults, storage, storageKey: 'k' });
    expect(a.set('radio', 3)).toBe(true);
    expect(a.get('radio')).toBe(1);
    expect(a.set('radio', 1)).toBe(false);
    a.set('voice', true);
    expect(events).toHaveLength(2);
    const b = new AudioSettings({ bus, defaults: audio.defaults, storage, storageKey: 'k' });
    expect(b.get('radio')).toBe(1);
    expect(b.get('voice')).toBe(true);
  });

  it('wyciszenie zeruje szyny, głośność główna skaluje', () => {
    const a = new AudioSettings({
      defaults: { ...audio.defaults, master: 0.5, sfx: 0.5 },
      storageKey: 'k',
    });
    expect(a.busGain('sfx')).toBeCloseTo(0.25);
    a.set('muted', true);
    expect(a.busGain('sfx')).toBe(0);
  });

  it('uszkodzony zapis nie psuje ustawień domyślnych', () => {
    const storage = { getItem: () => '{zły json', setItem: () => {} };
    const a = new AudioSettings({ defaults: audio.defaults, storage, storageKey: 'k' });
    expect(a.get('master')).toBe(audio.defaults.master);
  });
});

describe('dynamiczny ambient', () => {
  const cfg = audio.intensity;
  const inc = (severity, state = 'reported', isClosed = false) => ({ severity, state, isClosed });

  it('intensywność rośnie z liczbą i powagą zgłoszeń, ignoruje zamknięte', () => {
    const none = computeIntensity([], cfg);
    const one = computeIntensity([inc(2)], cfg);
    const many = computeIntensity([inc(4), inc(5), inc(3)], cfg);
    expect(none).toBe(0);
    expect(one).toBeGreaterThan(none);
    expect(many).toBeGreaterThan(one);
    expect(many).toBeLessThanOrEqual(1);
    expect(computeIntensity([inc(5, 'reported', true)], cfg)).toBe(0);
  });

  it('jednostka na miejscu uspokaja sytuację', () => {
    expect(computeIntensity([inc(4, 'onScene')], cfg)).toBeLessThan(
      computeIntensity([inc(4, 'reported')], cfg),
    );
  });

  it('narasta szybciej niż opada', () => {
    const t = new IntensityTracker(cfg);
    t.setTarget(1);
    t.step(cfg.riseSec / 2);
    const risen = t.value;
    expect(risen).toBeCloseTo(0.5);
    t.setTarget(0);
    t.step(cfg.riseSec / 2);
    expect(t.value).toBeGreaterThan(risen - 0.5);
    expect(layerLevel(0.2, 0.5)).toBe(0);
    expect(layerLevel(1, 0.5)).toBe(1);
  });
});

describe('dźwięki zastępcze', () => {
  it('rozwija powtórzenia dźwięku w tony z czasem startu', () => {
    const tones = expandSound(audio.sounds.siren);
    expect(tones).toHaveLength(audio.sounds.siren.tones.length * audio.sounds.siren.repeat);
    expect(Math.max(...tones.map((t) => t.at))).toBeGreaterThanOrEqual(audio.sounds.siren.period);
  });

  it('każdy dźwięk ma szynę z listy', () => {
    for (const def of Object.values(audio.sounds)) {
      expect(['sfx', 'radio', 'ambient', 'ui']).toContain(def.bus);
    }
  });
});

describe('AudioManager', () => {
  function fakeCtx() {
    const param = () => ({
      value: 0,
      setValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    });
    const node = () => ({
      connect: (n) => n ?? node(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      gain: param(),
      frequency: param(),
      detune: param(),
    });
    return {
      currentTime: 0,
      sampleRate: 100,
      destination: node(),
      resume: vi.fn(),
      close: vi.fn(),
      createGain: node,
      createOscillator: node,
      createBiquadFilter: node,
      createBufferSource: node,
      createBuffer: (_c, len) => ({ getChannelData: () => new Float32Array(len) }),
    };
  }

  function setup() {
    const bus = new EventEmitter();
    const target = new EventEmitter();
    target.addEventListener = (n, f) => target.on(n, f);
    target.removeEventListener = (n, f) => target.off(n, f);
    const settings = new AudioSettings({ bus, defaults: audio.defaults, storageKey: 'k' });
    const ctx = fakeCtx();
    const createContext = vi.fn(() => ctx);
    const manager = new AudioManager({ bus, cfg: audio, settings, target, createContext });
    return { bus, target, manager, createContext };
  }

  it('nie tworzy AudioContext przed pierwszą interakcją', () => {
    const { manager, bus, createContext } = setup();
    bus.emit('audio:play', { sound: 'ui.click' });
    expect(createContext).not.toHaveBeenCalled();
    expect(manager.play('radio.roger')).toBe(false);
  });

  it('po pierwszej interakcji startuje i gra dźwięki zastępcze bez plików', () => {
    const { manager, target, createContext } = setup();
    target.emit('pointerdown', {});
    target.emit('keydown', {});
    expect(createContext).toHaveBeenCalledTimes(1);
    expect(manager.isUnlocked).toBe(true);
    expect(manager.play('radio.roger')).toBe(true);
    expect(manager.play('nieznany')).toBe(false);
    manager.destroy();
  });

  it('reguły zdarzeń: alarm tylko dla dużej powagi', () => {
    const { manager, bus, target } = setup();
    target.emit('keydown', {});
    const spy = vi.spyOn(manager, 'play');
    bus.emit('incident:created', { id: 'a', severity: 2 });
    expect(spy).not.toHaveBeenCalled();
    bus.emit('incident:created', { id: 'a', severity: 4 });
    expect(spy).toHaveBeenCalledWith('alarm');
    manager.destroy();
  });
});

describe('RadioVoice', () => {
  function setup(voice = true) {
    const bus = new EventEmitter();
    const settings = new AudioSettings({ defaults: { ...audio.defaults, voice }, storageKey: 'k' });
    const spoken = [];
    const synth = { speak: (u) => spoken.push(u), cancel: vi.fn() };
    class Utterance {
      constructor(text) {
        this.text = text;
      }
    }
    const v = new RadioVoice({
      bus,
      settings,
      cfg: { ...audio.voice, maxQueuedVoices: 2 },
      synth,
      Utterance,
    });
    return { bus, v, spoken, synth, settings };
  }

  it('czyta po polsku tylko gdy włączony w ustawieniach', () => {
    const on = setup(true);
    on.bus.emit('radio:message', { text: 'Na miejscu #2', priority: 'normal' });
    expect(on.spoken[0]).toMatchObject({ lang: 'pl-PL', text: 'Na miejscu numer 2' });
    const off = setup(false);
    off.bus.emit('radio:message', { text: 'x', priority: 'normal' });
    expect(off.spoken).toHaveLength(0);
  });

  it('ogranicza kolejkę, a krytyczne ją przerywają', () => {
    const { bus, spoken, synth } = setup();
    for (let i = 0; i < 4; i++) bus.emit('radio:message', { text: `m${i}`, priority: 'normal' });
    expect(spoken).toHaveLength(2);
    bus.emit('radio:message', { text: 'MAYDAY', priority: 'critical' });
    expect(synth.cancel).toHaveBeenCalled();
    expect(spoken).toHaveLength(3);
  });
});
