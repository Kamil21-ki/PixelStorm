// Napięcie ścieżki dźwiękowej (0-1) z aktywnych zgłoszeń: powaga i stan opanowania.
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// incidents: elementy ui:snapshot (severity, state, isClosed). cfg: balance.audio.intensity.
export function computeIntensity(incidents, cfg) {
  let sum = 0;
  for (const inc of incidents) {
    if (inc.isClosed) continue;
    const weight = cfg.severityWeights[inc.severity] ?? 0;
    sum += weight * (cfg.stateFactors[inc.state] ?? 1);
  }
  return clamp01(sum / cfg.saturation);
}

// Płynne dojście do celu: szybko w górę (riseSec), wolno w dół (fallSec) - "uspokajanie".
export class IntensityTracker {
  constructor(cfg) {
    this.cfg = cfg;
    this.value = 0;
    this.target = 0;
  }

  setTarget(target) {
    this.target = clamp01(target);
  }

  step(dtSec) {
    const { riseSec, fallSec } = this.cfg;
    const span = this.target > this.value ? riseSec : fallSec;
    const delta = span > 0 ? dtSec / span : 1;
    this.value =
      this.target > this.value
        ? Math.min(this.target, this.value + delta)
        : Math.max(this.target, this.value - delta);
    return this.value;
  }
}

// Siła warstwy: 0 poniżej progu, potem liniowo do 1 przy intensywności 1.
export function layerLevel(intensity, startIntensity = 0) {
  if (intensity <= startIntensity) return 0;
  return clamp01((intensity - startIntensity) / (1 - startIntensity));
}

export { lerp };
