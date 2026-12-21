import { el, button } from './dom.js';
import {
  FIT_LABELS,
  NEED_LABELS,
  SPECIALTY_LABELS,
  TRANSPORT_ERROR_LABELS,
  formatCountdown,
} from './uiModel.js';

const BED_FULL = '■';
const BED_FREE = '□';

// Prawa kolumna: stan szpitali (wolne łóżka, specjalizacja, najbliższe zwolnienie miejsca)
// oraz decyzja o celu transportu dla każdej karetki z poszkodowanymi.
// Dane z ui:snapshot (hospitals[], units[]) i ui:transport-options; akcje jako ui:transport-request.
export class HospitalPanel {
  constructor({ bus, parent }) {
    this.bus = bus;
    this.snapshot = null;
    this.options = new Map(); // unitId -> opcje szpitali
    this.requestedKey = '';
    this.renderKey = '';

    this.root = el('section', 'hospital-panel');
    this.root.setAttribute('aria-label', 'Szpitale');
    this.root.hidden = true;
    this.title = el('h2', 'panel-title', 'Szpitale');
    this.list = el('ul', 'hospital-panel__items');
    this.decisions = el('div', 'hospital-panel__decisions');
    this.message = el('p', 'hospital-panel__message');
    this.message.setAttribute('role', 'status');
    this.root.append(this.title, this.list, this.decisions, this.message);
    parent.append(this.root);

    this.handlers = [
      ['ui:snapshot', (s) => this.update(s)],
      ['ui:transport-options', (o) => this.onOptions(o)],
      ['ui:transport-result', (r) => this.onResult(r)],
      ['hospital:admitted', (e) => this.onAdmitted(e)],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  hospitalName(id) {
    return this.snapshot?.hospitals.find((h) => h.id === id)?.name ?? 'Szpital';
  }

  loadedUnits() {
    return this.snapshot.units.filter((u) => u.state === 'loaded' && u.patients);
  }

  update(snapshot) {
    this.snapshot = snapshot;
    const hospitals = snapshot.hospitals ?? [];
    this.root.hidden = hospitals.length === 0;
    if (hospitals.length === 0) return;
    const free = hospitals.reduce((sum, h) => sum + h.free, 0);
    this.title.textContent = `Szpitale (wolne miejsca ${free})`;
    this.renderHospitals(hospitals);
    // Opcje odświeżamy, gdy zmienia się zestaw karetek albo wolne miejsca (decyzja zależy od obu).
    const loaded = this.loadedUnits();
    const key = `${loaded.map((u) => u.id).join(',')}|${hospitals.map((h) => h.free).join(',')}`;
    if (key !== this.requestedKey) {
      this.requestedKey = key;
      for (const u of loaded) this.bus.emit('ui:transport-options-request', { unitId: u.id });
    }
    for (const id of [...this.options.keys()]) {
      if (!loaded.some((u) => u.id === id)) this.options.delete(id);
    }
    this.renderDecisions(loaded);
  }

  renderHospitals(hospitals) {
    const key = JSON.stringify(hospitals);
    if (key === this.renderKey) return;
    this.renderKey = key;
    this.list.replaceChildren(
      ...hospitals.map((h) => {
        const li = el('li', 'hospital');
        li.dataset.full = String(h.free <= 0);
        const top = el('div', 'hospital__top');
        top.append(
          el('span', 'hospital__name', `✚ ${h.name}`),
          el('span', 'hospital__free', h.free <= 0 ? 'PEŁNY' : `wolne ${h.free}/${h.capacity}`),
        );
        const beds = el(
          'div',
          'hospital__beds',
          BED_FULL.repeat(h.occupied) + BED_FREE.repeat(h.free),
        );
        beds.setAttribute('aria-hidden', 'true');
        const info = [`specjalizacja: ${SPECIALTY_LABELS[h.specialty] ?? h.specialty}`];
        if (h.nextFreeSec !== null)
          info.push(`następne miejsce za ${formatCountdown(h.nextFreeSec)}`);
        li.append(top, beds, el('div', 'hospital__info', info.join(' · ')));
        return li;
      }),
    );
  }

  onOptions({ unitId, options }) {
    this.options.set(unitId, options);
    if (this.snapshot) this.renderDecisions(this.loadedUnits());
  }

  renderDecisions(loaded) {
    this.decisions.replaceChildren(
      ...loaded.map((u) => {
        const card = el('div', 'transport');
        card.append(
          el(
            'p',
            'transport__title',
            `🚑 ${u.name}: ${u.patients.count} poszkodowanych (${NEED_LABELS[u.patients.need] ?? u.patients.need}) - wybierz szpital`,
          ),
        );
        const options = this.options.get(u.id);
        if (!options) card.append(el('p', 'transport__loading', 'Szukam tras…'));
        for (const o of options ?? []) card.append(this.optionButton(u, o));
        return card;
      }),
    );
  }

  optionButton(unit, o) {
    const fit = FIT_LABELS[o.fit];
    const free = o.full ? 'PEŁNY' : `wolne ${o.free}`;
    const eta = o.etaSec === null ? 'brak trasy' : `ETA ${formatCountdown(o.etaSec)}`;
    const b = button(
      `${o.name} (${SPECIALTY_LABELS[o.specialty] ?? o.specialty}) · ${free} · ${fit.icon} ${fit.label} · ${eta}`,
      'transport__option',
      () => this.bus.emit('ui:transport-request', { unitId: unit.id, hospitalId: o.hospitalId }),
    );
    b.dataset.full = String(o.full);
    b.dataset.fit = o.fit;
    return b;
  }

  onResult({ ok, reason, hospitalId }) {
    this.message.textContent = ok
      ? ''
      : `${this.hospitalName(hospitalId)}: ${TRANSPORT_ERROR_LABELS[reason] ?? reason}`;
  }

  onAdmitted({ hospitalId, count, fit }) {
    this.message.textContent = `${this.hospitalName(hospitalId)} przyjął poszkodowanych: ${count} (${FIT_LABELS[fit].label}).`;
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
    this.root.remove();
  }
}
