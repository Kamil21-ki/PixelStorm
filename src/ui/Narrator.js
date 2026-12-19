import { DISPATCH_ERROR_LABELS, NARRATED_EVENTS, narrate } from './uiModel.js';

// Zamienia zdarzenia gry na komunikaty radiowe (radio:message), bo żaden system
// ich jeszcze nie nadaje. Nazwy bierze z ostatniego ui:snapshot.
export class Narrator {
  constructor({ bus }) {
    this.bus = bus;
    this.seq = 0;
    this.names = { incidents: new Map(), units: new Map() };
    this.ctx = {
      incidentName: (id) => this.names.incidents.get(id) ?? id,
      unitName: (id) => this.names.units.get(id) ?? id,
    };
    this.handlers = [
      [
        'ui:snapshot',
        (s) => {
          this.names.incidents = new Map(s.incidents.map((i) => [i.id, i.name]));
          this.names.units = new Map(s.units.map((u) => [u.id, u.name]));
        },
      ],
      [
        'ui:dispatch-result',
        (r) =>
          r.ok ||
          this.say({
            from: 'Dyspozytornia',
            priority: 'high',
            text: DISPATCH_ERROR_LABELS[r.reason] ?? 'Nie udało się wysłać jednostki.',
          }),
      ],
      ...NARRATED_EVENTS.map((e) => [e, (p) => this.onEvent(e, p)]),
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  onEvent(event, payload) {
    // Mikrozadanie: most UiBridge zdąży odświeżyć ui:snapshot (nazwy nowych zgłoszeń).
    queueMicrotask(() => {
      const msg = narrate(event, payload, this.ctx);
      if (msg) this.say(msg);
    });
  }

  say(msg) {
    this.bus.emit('radio:message', { id: `ui-${++this.seq}`, ...msg });
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
  }
}
