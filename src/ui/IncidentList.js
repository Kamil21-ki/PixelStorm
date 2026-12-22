import { HUD_UI, INCIDENT_UI, severityColor } from '../core/config.js';
import { el, syncChildren } from './dom.js';
import {
  DEFAULT_FILTERS,
  STATE_ICONS,
  STATE_LABELS,
  TYPE_ICONS,
  filterIncidents,
  formatCountdown,
  groupIncidents,
  severityBars,
  severityLabel,
  sortIncidents,
  visibleIncidents,
} from './uiModel.js';

const TYPE_CHIPS = [
  { type: 'fire', label: 'Pożary' },
  { type: 'collision', label: 'Kolizje' },
  { type: 'hazard', label: 'Zagrożenia' },
  { type: 'technical', label: 'Techniczne' },
];

// Lewa kolumna: lista zgłoszeń (powaga malejąco), filtry, migająca ramka nowych alertów.
// Dane tylko ze zdarzeń (ui:snapshot, incident:created); wybór przez incident:focus.
export class IncidentList {
  constructor({ bus, parent }) {
    this.bus = bus;
    this.filters = { ...DEFAULT_FILTERS, types: [] };
    this.snapshot = null;
    this.selectedId = null;
    this.rows = new Map(); // id -> { li, refs }
    this.groupRows = new Map(); // id grupy zdarzenia masowego -> { li, name, count }
    this.closedSeenAt = new Map();
    this.newUntil = new Map(); // id -> czas rzeczywisty końca migania (ms)
    this.order = '';

    this.root = el('section', 'incident-list');
    this.root.setAttribute('aria-label', 'Lista zgłoszeń');
    const head = el('div', 'panel-head');
    this.title = el('h2', 'panel-title', 'Zgłoszenia');
    this.badge = el('span', 'incident-list__badge', '');
    this.badge.hidden = true;
    head.append(this.title, this.badge);

    this.root.append(head, this.buildFilters());
    this.list = el('ol', 'incident-list__items');
    this.empty = el('li', 'incident-list__empty', 'Brak zgłoszeń spełniających filtry');
    this.root.append(this.list);
    parent.append(this.root);

    this.handlers = [
      ['ui:snapshot', (s) => this.update(s)],
      [
        'incident:created',
        ({ id }) => this.newUntil.set(id, performance.now() + HUD_UI.newAlertMs),
      ],
      ['incident:focus', ({ id }) => this.select(id)],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  buildFilters() {
    const bar = el('div', 'filters');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Filtry zgłoszeń');
    this.chips = TYPE_CHIPS.map(({ type, label }) => {
      const chip = el('button', 'chip');
      chip.type = 'button';
      chip.append(el('span', 'chip__icon', TYPE_ICONS[type]), document.createTextNode(` ${label}`));
      chip.setAttribute('aria-pressed', 'false');
      chip.addEventListener('click', () => {
        const on = this.filters.types.includes(type);
        this.filters.types = on
          ? this.filters.types.filter((t) => t !== type)
          : [...this.filters.types, type];
        chip.setAttribute('aria-pressed', String(!on));
        this.render();
      });
      return chip;
    });
    const free = el('label', 'filters__check');
    const box = el('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => {
      this.filters.onlyUnassigned = box.checked;
      this.render();
    });
    free.append(box, document.createTextNode(' Bez jednostek'));
    const sev = el('label', 'filters__select');
    const select = el('select');
    for (let s = 1; s <= 5; s++) {
      const o = el('option', null, `${s} - ${severityLabel(s)}`);
      o.value = String(s);
      select.append(o);
    }
    select.addEventListener('change', () => {
      this.filters.minSeverity = Number(select.value);
      this.render();
    });
    sev.append(document.createTextNode('Powaga od '), select);
    bar.append(...this.chips, free, sev);
    return bar;
  }

  update(snapshot) {
    this.snapshot = snapshot;
    this.render();
  }

  select(id) {
    this.selectedId = id;
    if (id) this.newUntil.delete(id);
    for (const [rid, { li }] of this.rows) li.classList.toggle('is-selected', rid === id);
  }

  // Bieżące ("tick") odświeżenie jest tanie: węzły są aktualizowane w miejscu.
  render() {
    if (!this.snapshot) return;
    const now = performance.now();
    const all = visibleIncidents(
      this.snapshot.incidents,
      this.closedSeenAt,
      now,
      INCIDENT_UI.closedKeepMs,
    );
    const shown = sortIncidents(filterIncidents(all, this.filters));
    const active = this.snapshot.incidents.filter((i) => !i.isClosed).length;
    this.title.textContent = `Zgłoszenia (${active})`;
    const flashing = [...this.newUntil.values()].filter((t) => t > now).length;
    this.badge.hidden = flashing === 0;
    this.badge.textContent = `⚠ Nowe: ${flashing}`;

    const ids = new Set(shown.map((i) => i.id));
    for (const [id, row] of this.rows) {
      if (!ids.has(id)) {
        row.li.remove();
        this.rows.delete(id);
      }
    }
    // Zgłoszenia z jednego zdarzenia masowego stoją razem pod nagłówkiem grupy.
    const entries = groupIncidents(shown, this.snapshot.massEvents);
    const rowNode = (inc, grouped) => {
      let row = this.rows.get(inc.id);
      if (!row) {
        row = this.createRow(inc);
        this.rows.set(inc.id, row);
      }
      this.updateRow(row, inc, now);
      row.li.classList.toggle('is-grouped', grouped);
      return row.li;
    };
    const usedGroups = new Set();
    const nodes = entries.flatMap((entry) => {
      if (entry.kind === 'incident') return [rowNode(entry.incident, false)];
      usedGroups.add(entry.id);
      return [this.groupNode(entry), ...entry.items.map((inc) => rowNode(inc, true))];
    });
    for (const gid of [...this.groupRows.keys()]) {
      if (!usedGroups.has(gid)) this.groupRows.delete(gid);
    }
    syncChildren(this.list, nodes.length ? nodes : [this.empty]);
  }

  groupNode(group) {
    let row = this.groupRows.get(group.id);
    if (!row) {
      const li = el('li', 'incident-group');
      const name = el('span', 'incident-group__name');
      const count = el('span', 'incident-group__count');
      li.append(name, count);
      row = { li, name, count };
      this.groupRows.set(group.id, row);
    }
    row.name.textContent = `🎪 ${group.name}`;
    row.count.textContent = group.active
      ? `${group.active} aktywnych · maks. powaga ${group.maxSeverity}`
      : 'wszystkie obsłużone';
    row.li.setAttribute('aria-label', `Grupa zgłoszeń: ${group.name}, aktywnych ${group.active}`);
    return row.li;
  }

  createRow(inc) {
    const li = el('li', 'incident-item');
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    const refs = {
      type: el('span', 'incident-item__type'),
      severity: el('span', 'incident-item__severity'),
      name: el('span', 'incident-item__name'),
      where: el('span', 'incident-item__where'),
      timer: el('span', 'incident-item__timer'),
      bars: el('span', 'incident-item__bars'),
      state: el('span', 'incident-item__state'),
    };
    const head = el('div', 'incident-item__head');
    head.append(refs.type, refs.severity, refs.name);
    const meta = el('div', 'incident-item__meta');
    meta.append(refs.where, refs.timer);
    const foot = el('div', 'incident-item__foot');
    foot.append(refs.state, refs.bars);
    li.append(head, meta, foot);
    const choose = () => this.bus.emit('incident:focus', { id: inc.id, source: 'list' });
    li.addEventListener('click', choose);
    li.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') choose();
    });
    return { li, refs };
  }

  updateRow({ li, refs }, inc, now) {
    li.style.setProperty('--severity-color', severityColor(inc.severity));
    li.classList.toggle('is-selected', inc.id === this.selectedId);
    li.classList.toggle('is-closed', inc.isClosed);
    li.classList.toggle('is-failed', inc.state === 'failed');
    li.classList.toggle('is-new', (this.newUntil.get(inc.id) ?? 0) > now);
    li.setAttribute(
      'aria-label',
      `${inc.name}, powaga ${inc.severity} z 5 (${severityLabel(inc.severity)}), ${STATE_LABELS[inc.state]}`,
    );
    const age = (inc.closedAtSec ?? this.snapshot.timeSec) - inc.createdAtSec;
    const waiting = inc.state !== 'onScene' && !inc.isClosed;
    const left = inc.timeLimitSec - age;
    refs.type.textContent = TYPE_ICONS[inc.type] ?? '?';
    refs.type.title = inc.typeName;
    refs.severity.textContent = String(inc.severity);
    refs.name.textContent = inc.name;
    refs.where.textContent = `${inc.typeName} · ${inc.districtName}`;
    refs.timer.textContent = waiting ? `limit ${formatCountdown(left)}` : formatCountdown(age);
    refs.timer.classList.toggle('is-urgent', waiting && left < inc.timeLimitSec / 4);
    refs.bars.textContent = severityBars(inc.severity);
    refs.bars.title = `Powaga: ${severityLabel(inc.severity)}`;
    refs.state.textContent = `${STATE_ICONS[inc.state]} ${STATE_LABELS[inc.state]}`;
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
    this.root.remove();
  }
}
