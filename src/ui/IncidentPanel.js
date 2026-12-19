import { INCIDENT_UI, severityColor } from '../core/config.js';
import { INCIDENT_STATES, LOCATION_ACCURACY } from '../entities/Incident.js';
import { DISPATCH_ERRORS } from '../systems/DispatchSystem.js';

const STATE_LABELS = {
  [INCIDENT_STATES.REPORTED]: 'Zgłoszone',
  [INCIDENT_STATES.DETECTED]: 'Potwierdzone',
  [INCIDENT_STATES.DISPATCHED]: 'Jednostki w drodze',
  [INCIDENT_STATES.ON_SCENE]: 'Działania na miejscu',
  [INCIDENT_STATES.RESOLVED]: 'Zakończone',
  [INCIDENT_STATES.FAILED]: 'Niepowodzenie',
};
const SERVICE_LABELS = { fire: 'Straż pożarna', ambulance: 'Pogotowie', police: 'Policja' };
const ERROR_LABELS = {
  [DISPATCH_ERRORS.UNIT_BUSY]: 'Jednostka jest zajęta.',
  [DISPATCH_ERRORS.INCIDENT_CLOSED]: 'Zgłoszenie jest już zamknięte.',
  [DISPATCH_ERRORS.NO_ROUTE]: 'Brak przejazdu do miejsca zdarzenia.',
  [DISPATCH_ERRORS.UNKNOWN_UNIT]: 'Nieznana jednostka.',
  [DISPATCH_ERRORS.UNKNOWN_INCIDENT]: 'Nieznane zgłoszenie.',
};
const REFRESH_EVENTS = [
  'incident:created',
  'incident:updated',
  'incident:resolved',
  'unit:dispatched',
  'unit:arrived',
  'unit:returned',
  'incident:escalated',
  'incident:attribute-revealed',
  'minigame:end',
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const formatTime = (sec) => {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Lista zgłoszeń (lewa krawędź) i panel dysponowania wybranego zgłoszenia.
// Wybór zgłoszenia idzie przez incident:focus (mapa centruje się sama).
export class IncidentPanel {
  constructor({ incidents, dispatch, map, bus, parent = document.getElementById('game') }) {
    this.incidents = incidents;
    this.dispatch = dispatch;
    this.map = map;
    this.bus = bus;
    this.selectedId = null;
    this.optionsToken = 0;
    this.closedSeenAt = new Map(); // id -> czas rzeczywisty zamknięcia (ms)

    this.root = el('div', 'incident-ui');
    this.list = el('section', 'incident-list');
    this.listHeader = el('h2', 'incident-list__title', 'Zgłoszenia');
    this.listItems = el('ol', 'incident-list__items');
    this.list.append(this.listHeader, this.listItems);
    this.panel = el('section', 'dispatch-panel');
    this.panel.hidden = true;
    this.root.append(this.list, this.panel);
    parent.append(this.root);

    this.onRefresh = () => this.refresh();
    this.onFocus = ({ id }) => this.select(id);
    for (const e of REFRESH_EVENTS) bus.on(e, this.onRefresh);
    bus.on('incident:focus', this.onFocus);
    this.refresh();
  }

  destroy() {
    for (const e of REFRESH_EVENTS) this.bus.off(e, this.onRefresh);
    this.bus.off('incident:focus', this.onFocus);
    this.root.remove();
  }

  // Zgłoszenia na liście: aktywne + niedawno zamknięte; najpoważniejsze na górze.
  visibleIncidents(nowMs = performance.now()) {
    return this.incidents.incidents
      .filter((inc) => {
        if (!inc.isClosed) return true;
        if (!this.closedSeenAt.has(inc.id)) this.closedSeenAt.set(inc.id, nowMs);
        return nowMs - this.closedSeenAt.get(inc.id) < INCIDENT_UI.closedKeepMs;
      })
      .sort(
        (a, b) =>
          Number(a.isClosed) - Number(b.isClosed) ||
          b.severity - a.severity ||
          a.createdAtSec - b.createdAtSec,
      );
  }

  districtName(id) {
    return this.map.districts.find((d) => d.id === id)?.name ?? 'Poza dzielnicą';
  }

  refresh() {
    const visible = this.visibleIncidents();
    this.visibleIds = visible.map((i) => i.id).join();
    const active = visible.filter((i) => !i.isClosed).length;
    this.listHeader.textContent = `Zgłoszenia (${active})`;
    this.timers = new Map();
    this.listItems.replaceChildren(
      ...(visible.length
        ? visible.map((inc) => this.renderItem(inc))
        : [el('li', 'incident-list__empty', 'Brak aktywnych zgłoszeń')]),
    );
    if (this.selectedId && !visible.some((i) => i.id === this.selectedId)) this.select(null);
    else this.renderPanel();
  }

  renderItem(inc) {
    const li = el('li', 'incident-item');
    li.style.setProperty('--severity-color', severityColor(inc.severity));
    li.classList.toggle('is-selected', inc.id === this.selectedId);
    li.classList.toggle('is-closed', inc.isClosed);
    li.classList.toggle('is-failed', inc.state === INCIDENT_STATES.FAILED);
    const head = el('div', 'incident-item__head');
    head.append(
      el('span', 'incident-item__severity', String(inc.severity)),
      el('span', 'incident-item__name', inc.name),
    );
    const timer = el('span', 'incident-item__timer');
    this.timers.set(inc.id, timer);
    const meta = el('div', 'incident-item__meta');
    meta.append(
      el(
        'span',
        null,
        `${this.incidents.typeName(inc.type)} · ${this.districtName(inc.districtId)}`,
      ),
      timer,
    );
    const state = el('div', 'incident-item__state', STATE_LABELS[inc.state]);
    li.append(head, meta, state);
    li.addEventListener('click', () =>
      this.bus.emit('incident:focus', { id: inc.id, source: 'list' }),
    );
    this.updateTimer(inc, timer);
    return li;
  }

  // Do dojazdu pokazuje czas pozostały do limitu, potem czas od zgłoszenia.
  updateTimer(inc, node) {
    const now = inc.closedAtSec ?? this.incidents.timeSec;
    const age = now - inc.createdAtSec;
    const waiting = inc.state !== INCIDENT_STATES.ON_SCENE && !inc.isClosed;
    node.textContent = waiting ? `limit ${formatTime(inc.timeLimitSec - age)}` : formatTime(age);
    node.classList.toggle('is-urgent', waiting && inc.timeLimitSec - age < inc.timeLimitSec / 4);
  }

  // Wywoływane cyklicznie przez scenę: liczniki i usuwanie zamkniętych.
  tick() {
    const visible = this.visibleIncidents();
    if (visible.map((i) => i.id).join() !== this.visibleIds) {
      this.refresh();
      return;
    }
    for (const inc of visible) {
      const node = this.timers.get(inc.id);
      if (node) this.updateTimer(inc, node);
    }
  }

  select(id) {
    this.selectedId = id && this.incidents.get(id) ? id : null;
    this.message = null;
    this.refreshSelection();
    this.renderPanel();
  }

  refreshSelection() {
    const visible = this.visibleIncidents();
    [...this.listItems.children].forEach((li, i) =>
      li.classList.toggle('is-selected', visible[i]?.id === this.selectedId),
    );
  }

  renderPanel() {
    const inc = this.selectedId ? this.incidents.get(this.selectedId) : null;
    this.panel.hidden = !inc;
    if (!inc) return;
    this.panel.style.setProperty('--severity-color', severityColor(inc.severity));
    const fleet = this.dispatch.fleet;
    const location =
      inc.accuracy === LOCATION_ACCURACY.APPROXIMATE
        ? `przybliżona (±${inc.radiusTiles} kafle)`
        : 'dokładna';
    const assigned = inc.assignedUnits.map(({ unitId }) => {
      const v = fleet.get(unitId);
      const onScene = inc.unitsOnScene.includes(unitId) ? ' (na miejscu)' : '';
      return `${v?.spec.name ?? unitId} ${unitId.split('-').pop()}${onScene}`;
    });

    const close = el('button', 'dispatch-panel__close', '×');
    close.title = 'Zamknij';
    close.addEventListener('click', () =>
      this.bus.emit('incident:focus', { id: null, source: 'list' }),
    );
    const title = el('h2', 'dispatch-panel__title', inc.name);
    const facts = el('dl', 'dispatch-panel__facts');
    for (const [k, v] of [
      ['Typ', this.incidents.typeName(inc.type)],
      ['Powaga', `${inc.severity} / 5`],
      ['Dzielnica', this.districtName(inc.districtId)],
      ['Lokalizacja', location],
      ['Stan', STATE_LABELS[inc.state]],
      [
        inc.servicesAreEstimate ? 'Wymagane (szac.)' : 'Wymagane',
        inc.knownServices.map((s) => SERVICE_LABELS[s]).join(', '),
      ],
      ...inc.hiddenAttributes.filter((a) => a.revealed).map((a) => ['Ustalono', a.name]),
      ...(inc.recommendedUnits
        ? [['Zalecane (skan AI)', inc.recommendedUnits.map((s) => SERVICE_LABELS[s]).join(', ')]]
        : []),
      ['Zadysponowane', assigned.length ? assigned.join(', ') : '-'],
    ]) {
      facts.append(el('dt', null, k), el('dd', null, v));
    }
    const scan = el(
      'button',
      'dispatch-panel__scan',
      inc.scanned ? 'Obraz przeanalizowany' : 'Skanuj obraz z kamery (AI)',
    );
    scan.disabled = inc.scanned || inc.isClosed;
    scan.addEventListener('click', () =>
      this.bus.emit('minigame:request', { type: 'videoscan', incidentId: inc.id }),
    );
    this.units = el('ul', 'dispatch-panel__units');
    this.status = el('p', 'dispatch-panel__status', this.message ?? '');
    this.panel.replaceChildren(
      close,
      title,
      facts,
      scan,
      el('h3', null, 'Wolne jednostki'),
      this.units,
      this.status,
    );
    if (inc.canDispatch) this.loadOptions(inc.id);
    else this.units.append(el('li', 'dispatch-panel__empty', 'Zgłoszenie zamknięte.'));
  }

  async loadOptions(incidentId) {
    const token = ++this.optionsToken;
    const units = this.units;
    units.append(el('li', 'dispatch-panel__empty', 'Wyznaczanie tras…'));
    const options = await this.dispatch.getOptions(incidentId);
    if (token !== this.optionsToken) return; // wybór zmienił się w międzyczasie
    units.replaceChildren(
      ...(options.length
        ? options.map((o) => this.renderOption(o, incidentId))
        : [el('li', 'dispatch-panel__empty', 'Brak wolnych jednostek.')]),
    );
  }

  renderOption(o, incidentId) {
    const li = el('li', 'unit-option');
    li.classList.toggle('is-match', o.matches);
    li.dataset.service = o.service;
    const info = el('div', 'unit-option__info');
    info.append(
      el('span', 'unit-option__name', `${o.name} ${o.unitId.split('-').pop()}`),
      el('span', 'unit-option__match', o.matches ? 'pasuje' : 'nie wymagana'),
    );
    const eta = el(
      'span',
      'unit-option__eta',
      o.etaSec === null ? 'brak trasy' : `ETA ${formatTime(o.etaSec)}`,
    );
    const send = el('button', 'unit-option__send', 'Wyślij');
    send.disabled = o.etaSec === null;
    send.addEventListener('click', async () => {
      send.disabled = true;
      const result = await this.dispatch.dispatch(o.unitId, incidentId);
      this.message = result.ok
        ? `Wysłano: ${o.name} ${o.unitId.split('-').pop()} (ETA ${formatTime(result.etaSec)}).`
        : ERROR_LABELS[result.reason];
      if (this.selectedId === incidentId) this.renderPanel();
    });
    li.append(info, eta, send);
    return li;
  }
}
