import { el, button, syncChildren } from './dom.js';
import { SERVICE_ICONS, UNIT_STATUS, formatCountdown } from './uiModel.js';

// Prawa kolumna: jednostki ze statusami (ikona + etykieta), ETA i Zielona Fala.
export class UnitList {
  constructor({ bus, parent }) {
    this.bus = bus;
    this.rows = new Map();
    this.root = el('section', 'unit-list');
    this.root.setAttribute('aria-label', 'Jednostki');
    this.title = el('h2', 'panel-title', 'Jednostki');
    this.list = el('ul', 'unit-list__items');
    this.root.append(this.title, this.list);
    parent.append(this.root);
    this.onSnapshot = (s) => this.update(s);
    bus.on('ui:snapshot', this.onSnapshot);
  }

  update(snapshot) {
    const free = snapshot.units.filter((u) => u.state === 'idle').length;
    this.title.textContent = `Jednostki (wolne ${free}/${snapshot.units.length})`;
    const names = new Map(snapshot.incidents.map((i) => [i.id, i.name]));
    const nodes = snapshot.units.map((u) => {
      let row = this.rows.get(u.id);
      if (!row) {
        row = this.createRow(u);
        this.rows.set(u.id, row);
      }
      this.updateRow(row, u, names);
      return row.li;
    });
    syncChildren(this.list, nodes);
  }

  createRow(u) {
    const li = el('li', 'unit');
    const refs = {
      name: el('span', 'unit__name'),
      status: el('span', 'unit__status'),
      eta: el('span', 'unit__eta'),
      target: el('span', 'unit__target'),
    };
    const top = el('div', 'unit__top');
    top.append(refs.name, refs.eta);
    refs.wave = button('Zielona Fala', 'unit__wave', () =>
      this.bus.emit('ui:greenwave-request', { unitId: u.id }),
    );
    refs.wave.title = 'Wymuś zielone światło na najbliższym skrzyżowaniu trasy';
    li.append(top, refs.status, refs.target, refs.wave);
    li.addEventListener('click', (e) => {
      if (e.target.closest('button') || !li.dataset.incidentId) return;
      this.bus.emit('incident:focus', { id: li.dataset.incidentId, source: 'list' });
    });
    return { li, refs };
  }

  updateRow({ li, refs }, u, names) {
    const st = UNIT_STATUS[u.state] ?? { label: u.state, icon: '?' };
    li.dataset.state = u.state;
    li.dataset.incidentId = u.incidentId ?? '';
    li.classList.toggle('is-clickable', Boolean(u.incidentId));
    refs.name.textContent = `${SERVICE_ICONS[u.service] ?? ''} ${u.name}`;
    refs.status.textContent = `${st.icon} ${st.label}`;
    refs.eta.textContent = u.etaSec === null ? '' : `ETA ${formatCountdown(u.etaSec)}`;
    refs.target.textContent = u.incidentId ? `→ ${names.get(u.incidentId) ?? u.incidentId}` : '';
    refs.wave.hidden = !u.canGreenWave;
  }

  destroy() {
    this.bus.off('ui:snapshot', this.onSnapshot);
    this.root.remove();
  }
}
