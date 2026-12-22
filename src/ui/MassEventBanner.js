import { el } from './dom.js';
import { massBannerView } from './uiModel.js';

// Baner zdarzenia masowego nad listą zgłoszeń: nazwa, odliczanie (do startu / do końca),
// numer fali i licznik aktywnych zgłoszeń. Dane tylko z ui:snapshot (pole massEvents).
export class MassEventBanner {
  constructor({ bus, parent }) {
    this.bus = bus;
    this.root = el('section', 'mass-banner');
    this.root.setAttribute('aria-label', 'Zdarzenie masowe');
    this.root.hidden = true;
    parent.append(this.root);
    this.items = new Map(); // id -> { box, refs }
    this.onSnapshot = (s) => this.update(s.massEvents ?? []);
    bus.on('ui:snapshot', this.onSnapshot);
  }

  update(events) {
    this.root.hidden = events.length === 0;
    const ids = new Set(events.map((e) => e.id));
    for (const [id, item] of this.items) {
      if (!ids.has(id)) {
        item.box.remove();
        this.items.delete(id);
      }
    }
    for (const ev of events) {
      let item = this.items.get(ev.id);
      if (!item) {
        item = this.create();
        this.items.set(ev.id, item);
        this.root.append(item.box);
      }
      this.render(item, ev);
    }
  }

  create() {
    const box = el('div', 'mass-banner__item');
    box.setAttribute('role', 'status');
    const refs = {
      title: el('strong', 'mass-banner__title'),
      zone: el('span', 'mass-banner__zone'),
      timer: el('span', 'mass-banner__timer'),
      wave: el('span', 'mass-banner__wave'),
      active: el('span', 'mass-banner__active'),
      done: el('span', 'mass-banner__done'),
    };
    const head = el('div', 'mass-banner__head');
    head.append(el('span', 'mass-banner__icon', '🎪'), refs.title);
    const row = el('div', 'mass-banner__row');
    row.append(refs.timer, refs.wave);
    const foot = el('div', 'mass-banner__row');
    foot.append(refs.active, refs.done);
    box.append(head, refs.zone, row, foot);
    return { box, refs };
  }

  render({ box, refs }, ev) {
    const v = massBannerView(ev);
    box.classList.toggle('is-urgent', v.urgent);
    box.classList.toggle('is-upcoming', ev.phase === 'upcoming');
    refs.title.textContent = v.title;
    refs.zone.textContent = v.zone;
    refs.timer.textContent = v.countdown ? `${v.label}: ${v.countdown}` : v.label;
    refs.wave.textContent = v.wave;
    refs.active.textContent = v.active;
    refs.done.textContent = v.done;
  }

  destroy() {
    this.bus.off('ui:snapshot', this.onSnapshot);
    this.root.remove();
  }
}
