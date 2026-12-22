import { el, button, syncChildren } from './dom.js';
import { DRONE_STATUS, SERVICE_ICONS, UNIT_STATUS, formatCountdown } from './uiModel.js';

function createBar() {
  const root = el('div', 'unit-bar');
  const label = el('span', 'unit-bar__label');
  const track = el('span', 'unit-bar__track');
  const fill = el('span', 'unit-bar__fill');
  track.append(fill);
  const value = el('span', 'unit-bar__value');
  root.append(label, track, value);
  return { root, label, fill, value };
}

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
    for (const d of snapshot.drones ?? []) nodes.push(this.droneRow(d, names));
    syncChildren(this.list, nodes);
  }

  droneRow(d, names) {
    let row = this.rows.get(d.id);
    if (!row) {
      row = this.createRow(d);
      row.refs.wave.hidden = true;
      this.rows.set(d.id, row);
    }
    const { li, refs } = row;
    const st = DRONE_STATUS[d.state];
    // Kolory paska jak dla wozów o zbliżonym stanie.
    const states = { ready: 'idle', outbound: 'enRoute', watching: 'onScene' };
    li.dataset.state = states[d.state] ?? d.state;
    li.dataset.incidentId = d.incidentId ?? '';
    li.classList.toggle('is-clickable', Boolean(d.incidentId));
    refs.name.textContent = `🛸 ${d.name}`;
    refs.status.textContent = `${st.icon} ${st.label}`;
    refs.eta.textContent = d.etaSec === null ? '' : `ETA ${formatCountdown(d.etaSec)}`;
    refs.target.textContent = d.incidentId ? `→ ${names.get(d.incidentId) ?? d.incidentId}` : '';
    this.updateBars(li, refs, {
      resources: [{ id: 'battery', name: 'Bateria', pct: d.batteryPct, low: false }],
    });
    return li;
  }

  createRow(u) {
    const li = el('li', 'unit');
    const refs = {
      name: el('span', 'unit__name'),
      status: el('span', 'unit__status'),
      eta: el('span', 'unit__eta'),
      target: el('span', 'unit__target'),
      warn: el('span', 'unit__warn'),
      bars: el('div', 'unit__bars'),
      barMap: new Map(),
    };
    const top = el('div', 'unit__top');
    top.append(refs.name, refs.eta);
    refs.wave = button('Zielona Fala', 'unit__wave', () =>
      this.bus.emit('ui:greenwave-request', { unitId: u.id }),
    );
    refs.wave.title = 'Wymuś zielone światło na najbliższym skrzyżowaniu trasy';
    li.append(top, refs.status, refs.target, refs.bars, refs.warn, refs.wave);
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
    refs.status.textContent =
      u.state === 'idle' && u.refilling ? '⛽ Uzupełnianie w bazie' : `${st.icon} ${st.label}`;
    refs.eta.textContent = u.etaSec === null ? '' : `ETA ${formatCountdown(u.etaSec)}`;
    refs.target.textContent = u.incidentId ? `→ ${names.get(u.incidentId) ?? u.incidentId}` : '';
    refs.wave.hidden = !u.canGreenWave;
    this.updateBars(li, refs, u);
  }

  // Paski zasobów i zmęczenia; ostrzeżenie tekstem (nie tylko kolorem).
  updateBars(li, refs, u) {
    const items = [
      ...(u.resources ?? []).map((r) => ({ id: r.id, label: r.name, pct: r.pct, bad: r.low })),
      ...(u.fatigue === undefined
        ? []
        : [{ id: 'fatigue', label: 'Zmęczenie', pct: u.fatigue, bad: u.tired }]),
    ];
    for (const it of items) {
      let bar = refs.barMap.get(it.id);
      if (!bar) {
        bar = createBar();
        refs.barMap.set(it.id, bar);
        refs.bars.append(bar.root);
      }
      bar.label.textContent = it.label;
      bar.value.textContent = `${it.pct}%`;
      bar.fill.style.width = `${it.pct}%`;
      bar.root.classList.toggle('is-bad', it.bad);
      bar.root.setAttribute(
        'aria-label',
        `${it.label}: ${it.pct}%${it.bad ? ' - ostrzeżenie' : ''}`,
      );
    }
    const low = (u.resources ?? []).filter((r) => r.low).map((r) => r.name);
    const warns = [];
    if (low.length) warns.push(`Niski stan: ${low.join(', ')}`);
    if (u.tired) warns.push('Załoga zmęczona - jedzie wolniej i gorzej radzi sobie w akcji');
    refs.warn.textContent = warns.length ? `⚠ ${warns.join('. ')}` : '';
    li.classList.toggle('has-warning', warns.length > 0);
  }

  destroy() {
    this.bus.off('ui:snapshot', this.onSnapshot);
    this.root.remove();
  }
}
