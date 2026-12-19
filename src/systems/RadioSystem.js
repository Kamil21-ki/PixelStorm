import { formatCountdown } from '../ui/uiModel.js';
import { fillTemplate, pickVariantIndex, radioEventNames, resolveTopic } from './radioTemplates.js';

// Komunikaty radiowe: zdarzenia gry -> szablony z data/radio.json -> radio:message
// (dziennik w UI) + audio:play (roger beep). Nazwy jednostek i zgłoszeń z ui:snapshot.
export class RadioSystem {
  // data: radio.json; cfg: balance.audio.radio; rand: () => [0, 1)
  constructor({ bus, data, cfg, rand = Math.random }) {
    this.bus = bus;
    this.data = data;
    this.cfg = cfg;
    this.rand = rand;
    this.seq = 0;
    this.lastVariant = new Map(); // temat -> ostatni wariant
    this.incidents = new Map();
    this.units = new Map();
    this.approached = new Map(); // unitId -> incidentId, do którego zameldował dojazd
    this.handlers = [
      ['ui:snapshot', (s) => this.onSnapshot(s)],
      ...radioEventNames(data.topics).map((e) => [e, (p) => this.onEvent(e, p)]),
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  onSnapshot(s) {
    this.incidents = new Map(s.incidents.map((i) => [i.id, i]));
    this.units = new Map(s.units.map((u) => [u.id, u]));
    for (const u of s.units) {
      const active = this.cfg.approachUnitStates.includes(u.state) && u.incidentId;
      if (!active) {
        this.approached.delete(u.id);
        continue;
      }
      const done = this.approached.get(u.id) === u.incidentId;
      if (!done && u.etaSec !== null && u.etaSec <= this.cfg.approachEtaSec) {
        this.approached.set(u.id, u.incidentId);
        this.onEvent('unit:approaching', {
          unitId: u.id,
          incidentId: u.incidentId,
          etaSec: u.etaSec,
        });
      }
    }
  }

  onEvent(event, payload) {
    // Mikrozadanie: UiBridge zdąży odświeżyć ui:snapshot (nazwy nowych zgłoszeń i jednostek).
    queueMicrotask(() => this.announce(event, payload));
  }

  // Zmienne szablonu dla zdarzenia.
  variables(payload) {
    const unit = this.units.get(payload.unitId);
    const inc = this.incidents.get(payload.incidentId ?? payload.id);
    const eta = payload.etaSec ?? payload.elapsedSec;
    return {
      unit: unit?.name,
      location: inc?.districtName,
      incidentType: inc?.typeName?.toLowerCase(),
      incident: inc?.name,
      zone: payload.zoneName,
      sensor: payload.sensorName,
      plate: payload.plate,
      vehicle: payload.label,
      text: payload.text,
      from: payload.from,
      eta: typeof eta === 'number' ? formatCountdown(eta) : undefined,
    };
  }

  // Buduje komunikat (bez nadawania) albo null, gdy zdarzenie nie ma tematu.
  compose(event, payload) {
    const hit = resolveTopic(this.data.topics, event, payload);
    if (!hit) return null;
    const { id, topic } = hit;
    const index = pickVariantIndex(topic.variants.length, this.rand, this.lastVariant.get(id));
    this.lastVariant.set(id, index);
    const vars = this.variables(payload);
    const fb = this.data.fallbacks;
    return {
      topic: id,
      beep: topic.beep !== false,
      from: fillTemplate(topic.from, vars, fb),
      priority: topic.priority,
      text: fillTemplate(topic.variants[index], vars, fb),
    };
  }

  announce(event, payload) {
    const msg = this.compose(event, payload);
    if (!msg) return null;
    const { beep, ...rest } = msg;
    this.bus.emit('radio:message', { id: `radio-${++this.seq}`, ...rest });
    if (beep) this.bus.emit('audio:play', { sound: 'radio.roger' });
    return msg;
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
  }
}
