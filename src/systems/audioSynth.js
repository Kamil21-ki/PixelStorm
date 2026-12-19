import { layerLevel, lerp } from './AudioIntensity.js';

// Syntezator WebAudio: dźwięki zastępcze, gdy brak pliku z manifestu. Wszystkie parametry
// w balance.audio (sounds, ambient). Funkcje biorą AudioContext, więc testy mogą podać atrapę.

// Definicja dźwięku -> płaska lista tonów z bezwzględnym czasem startu (po `repeat`/`period`).
export function expandSound(def) {
  const repeat = def.repeat ?? 1;
  const period = def.period ?? 0;
  const out = [];
  for (let r = 0; r < repeat; r++) {
    for (const tone of def.tones) out.push({ ...tone, at: tone.at + r * period });
  }
  return out;
}

export function createNoiseBuffer(ctx, seconds) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

// Odtwarza tony (obwiednia attack/release, opcjonalny filtr, szum zamiast oscylatora).
export function playTones(ctx, dest, tones, when, noiseBuffer) {
  for (const t of tones) {
    const start = when + t.at;
    const end = start + t.dur;
    const attack = Math.min(t.attack ?? 0.005, t.dur / 2);
    const release = Math.min(t.release ?? 0.02, t.dur / 2);
    const src = t.type === 'noise' ? ctx.createBufferSource() : ctx.createOscillator();
    if (t.type === 'noise') src.buffer = noiseBuffer;
    else {
      src.type = t.type;
      src.frequency.setValueAtTime(t.freq, start);
      if (t.endFreq) src.frequency.linearRampToValueAtTime(t.endFreq, end);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(t.gain, start + attack);
    env.gain.setValueAtTime(t.gain, end - release);
    env.gain.linearRampToValueAtTime(0.0001, end);
    let node = src;
    if (t.filter) {
      const f = ctx.createBiquadFilter();
      f.type = t.filter.type;
      f.frequency.value = t.filter.freq;
      src.connect(f);
      node = f;
    }
    node.connect(env).connect(dest);
    src.start(start);
    src.stop(end + 0.02);
  }
}

function loopedNoise(ctx, buffer) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  return src;
}

function filtered(ctx, source, type, freq) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  source.connect(f);
  return f;
}

// Ambient dyspozytorni: warstwy (szum serwerowni, napięcie, puls, alarm w tle) sterowane
// intensywnością 0-1. -> { setIntensity(value), stop() }
export function createAmbient(ctx, dest, cfg, { noiseBuffer, roomBuffer = null }) {
  const stops = [];
  const timers = [];
  const out = ctx.createGain();
  out.gain.value = 1;
  out.connect(dest);
  const gainNode = (value) => {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(out);
    return g;
  };
  const start = (node) => {
    node.start();
    stops.push(node);
    return node;
  };

  // 1) szum serwerowni: plik (jeśli jest) albo szum filtrowany + buczenie sieciowe + wentylatory
  const { room } = cfg;
  const roomGain = gainNode(room.noiseGain.min);
  let roomFilter = null;
  if (roomBuffer) {
    const src = start(loopedNoise(ctx, roomBuffer));
    src.connect(roomGain);
  } else {
    const src = start(loopedNoise(ctx, noiseBuffer));
    roomFilter = filtered(ctx, src, 'lowpass', room.noiseFilterHz.min);
    roomFilter.connect(roomGain);
    const fan = start(loopedNoise(ctx, noiseBuffer));
    filtered(ctx, fan, 'bandpass', room.fanFilterHz).connect(gainNode(room.fanGain));
    const hum = gainNode(room.humGain);
    for (const freq of room.humFreqs) {
      const osc = start(ctx.createOscillator());
      osc.frequency.value = freq;
      osc.connect(hum);
    }
  }

  // 2) napięcie: rozstrojone piły przez filtr dolnoprzepustowy
  const { tension } = cfg;
  const tensionGain = gainNode(tension.gain.min);
  const tensionFilter = ctx.createBiquadFilter();
  tensionFilter.type = 'lowpass';
  tensionFilter.frequency.value = tension.filterHz.min;
  tensionFilter.connect(tensionGain);
  for (const freq of tension.freqs) {
    for (const sign of [-1, 1]) {
      const osc = start(ctx.createOscillator());
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.detune.value = sign * tension.detuneCents;
      osc.connect(tensionFilter);
    }
  }

  // 3) alarm w tle: sinus modulowany LFO (przypomina odległą syrenę)
  const { alert } = cfg;
  const alertGain = gainNode(alert.gain.min);
  const alertOsc = start(ctx.createOscillator());
  alertOsc.frequency.value = alert.freq;
  const lfo = start(ctx.createOscillator());
  lfo.frequency.value = alert.lfoHz;
  const depth = ctx.createGain();
  depth.gain.value = alert.depthHz;
  lfo.connect(depth).connect(alertOsc.frequency);
  alertOsc.connect(alertGain);

  // 4) puls: krótkie "tyknięcia" planowane z wyprzedzeniem, tempo zależy od intensywności
  const { pulse } = cfg;
  const pulseGain = gainNode(1);
  let level = 0;
  let intensity = 0;
  let nextTick = ctx.currentTime;
  const tick = setInterval(() => {
    const bpm = lerp(pulse.bpm.min, pulse.bpm.max, intensity);
    while (nextTick < ctx.currentTime + pulse.lookaheadSec) {
      if (level > 0) {
        const gain = lerp(pulse.gain.min, pulse.gain.max, level);
        playTones(
          ctx,
          pulseGain,
          [{ type: 'sine', freq: pulse.freq, at: 0, dur: pulse.dur, gain }],
          Math.max(nextTick, ctx.currentTime),
          noiseBuffer,
        );
      }
      nextTick += 60 / bpm;
    }
  }, pulse.tickMs);
  timers.push(tick);

  const ramp = (param, value) => param.setTargetAtTime(value, ctx.currentTime, cfg.rampSec / 3);

  return {
    setIntensity(value) {
      intensity = value;
      const t = layerLevel(value, tension.startIntensity);
      ramp(roomGain.gain, lerp(room.noiseGain.min, room.noiseGain.max, value));
      if (roomFilter)
        ramp(roomFilter.frequency, lerp(room.noiseFilterHz.min, room.noiseFilterHz.max, value));
      ramp(tensionGain.gain, lerp(tension.gain.min, tension.gain.max, t));
      ramp(tensionFilter.frequency, lerp(tension.filterHz.min, tension.filterHz.max, value));
      ramp(
        alertGain.gain,
        lerp(alert.gain.min, alert.gain.max, layerLevel(value, alert.startIntensity)),
      );
      level = layerLevel(value, pulse.startIntensity);
    },
    stop() {
      for (const t of timers) clearInterval(t);
      for (const n of stops) {
        try {
          n.stop();
        } catch {
          // już zatrzymany
        }
      }
      out.disconnect();
    },
  };
}
