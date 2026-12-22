import { severityColor } from '../core/config.js';
import { el, button } from './dom.js';
import {
  DISPATCH_ERROR_LABELS,
  DRONE_ERROR_LABELS,
  SERVICE_ICONS,
  SERVICE_LABELS,
  STATE_ICONS,
  STATE_LABELS,
  formatCountdown,
  severityBars,
  severityLabel,
} from './uiModel.js';

const OPTION_REFRESH_EVENTS = ['unit:dispatched', 'unit:arrived', 'unit:returned', 'unit:rerouted'];

// Szczegóły wybranego zgłoszenia i wysyłanie jednostek (nad mapą).
// Dane z ui:snapshot / ui:options; akcje jako ui:dispatch-request i minigame:request.
export class DispatchPanel {
  constructor({ bus, parent }) {
    this.bus = bus;
    this.selectedId = null;
    this.snapshot = null;
    this.options = null; // null = ładowanie
    this.message = '';
    this.paused = false;
    this.renderKey = '';

    this.root = el('div', 'incident-ui');
    this.panel = el('section', 'dispatch-panel');
    this.panel.hidden = true;
    this.panel.setAttribute('aria-label', 'Szczegóły zgłoszenia');
    this.root.append(this.panel);
    parent.append(this.root);

    this.refreshOptions = () => this.requestOptions();
    this.handlers = [
      ['incident:focus', ({ id }) => this.select(id)],
      ['ui:snapshot', (s) => this.update(s)],
      ['ui:options', (o) => this.onOptions(o)],
      ['ui:dispatch-result', (r) => this.onResult(r)],
      ['ui:drone-result', (r) => this.onDroneResult(r)],
      ['clock:timescale', ({ scale }) => this.onScale(scale)],
      ...OPTION_REFRESH_EVENTS.map((e) => [e, this.refreshOptions]),
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  get incident() {
    return this.snapshot?.incidents.find((i) => i.id === this.selectedId) ?? null;
  }

  select(id) {
    this.selectedId = id;
    this.message = '';
    this.options = null;
    this.renderKey = '';
    this.render();
    this.requestOptions();
  }

  update(snapshot) {
    this.snapshot = snapshot;
    this.render();
  }

  onScale(scale) {
    const paused = scale === 0;
    if (paused !== this.paused) {
      this.paused = paused;
      this.renderKey = '';
      this.render();
    }
  }

  requestOptions() {
    if (this.selectedId) this.bus.emit('ui:options-request', { incidentId: this.selectedId });
  }

  onOptions({ incidentId, options }) {
    if (incidentId !== this.selectedId) return;
    this.options = options;
    this.renderKey = '';
    this.render();
  }

  onResult({ incidentId, unitId, ok, etaSec, reason }) {
    if (incidentId !== this.selectedId) return;
    this.message = ok
      ? `Wysłano: ${unitId} (ETA ${formatCountdown(etaSec)}).`
      : (DISPATCH_ERROR_LABELS[reason] ?? 'Nie udało się wysłać jednostki.');
    this.renderKey = '';
    this.render();
    this.requestOptions();
  }

  onDroneResult({ incidentId, ok, etaSec, reason }) {
    if (incidentId !== this.selectedId) return;
    this.message = ok
      ? `Dron w drodze (ETA ${formatCountdown(etaSec)}).`
      : (DRONE_ERROR_LABELS[reason] ?? 'Nie udało się wysłać drona.');
    this.renderKey = '';
    this.render();
  }

  // Przycisk tylko po odblokowaniu dronów w drzewku ulepszeń.
  droneButton(inc) {
    const drones = this.snapshot.drones ?? [];
    if (!drones.length) return [];
    const onTheWay = drones.some((d) => d.incidentId === inc.id);
    const label = onTheWay ? 'Dron nad zgłoszeniem / w drodze' : 'Wyślij drona';
    const send = button(label, 'dispatch-panel__scan', () =>
      this.bus.emit('ui:drone-request', { incidentId: inc.id }),
    );
    send.disabled = inc.isClosed || onTheWay || drones.every((d) => d.state === 'charging');
    return [send];
  }

  render() {
    const inc = this.incident;
    if (this.selectedId && this.snapshot && !inc) {
      // zgłoszenie zniknęło z listy (zamknięte i wygaszone)
      this.bus.emit('incident:focus', { id: null, source: 'list' });
      return;
    }
    this.panel.hidden = !inc;
    if (!inc) return;
    const drones = (this.snapshot.drones ?? []).map((d) => [d.state, d.incidentId]);
    const key = JSON.stringify([inc, drones, this.options, this.message, this.paused]);
    if (key === this.renderKey) return;
    this.renderKey = key;

    this.panel.style.setProperty('--severity-color', severityColor(inc.severity));
    const close = button('×', 'dispatch-panel__close', () =>
      this.bus.emit('incident:focus', { id: null, source: 'list' }),
    );
    close.title = 'Zamknij panel';
    close.setAttribute('aria-label', 'Zamknij panel');
    const title = el('h2', 'dispatch-panel__title', inc.name);
    const location =
      inc.accuracy === 'approximate' ? `przybliżona (±${inc.radiusTiles} kafle)` : 'dokładna';
    const assigned = inc.assigned.map((a) => `${a.name}${a.onScene ? ' (na miejscu)' : ''}`);
    const facts = el('dl', 'dispatch-panel__facts');
    for (const [k, v] of [
      ['Typ', inc.typeName],
      ['Powaga', `${severityBars(inc.severity)} ${inc.severity}/5 ${severityLabel(inc.severity)}`],
      ['Dzielnica', inc.districtName],
      ['Lokalizacja', location],
      ['Stan', `${STATE_ICONS[inc.state]} ${STATE_LABELS[inc.state]}`],
      [
        inc.servicesAreEstimate ? 'Wymagane (szac.)' : 'Wymagane',
        inc.knownServices.map((s) => SERVICE_LABELS[s]).join(', '),
      ],
      ...inc.revealed.map((name) => ['Ustalono', name]),
      ...(inc.recommendedUnits
        ? [['Zalecane (skan AI)', inc.recommendedUnits.map((s) => SERVICE_LABELS[s]).join(', ')]]
        : []),
      ['Zadysponowane', assigned.length ? assigned.join(', ') : '-'],
    ]) {
      facts.append(el('dt', null, k), el('dd', null, v));
    }
    const scan = button(
      inc.scanned ? 'Obraz przeanalizowany' : 'Skanuj obraz z kamery (AI)',
      'dispatch-panel__scan',
      () => this.bus.emit('minigame:request', { type: 'videoscan', incidentId: inc.id }),
    );
    scan.disabled = inc.scanned || inc.isClosed || this.paused;
    if (this.paused) scan.title = 'Wznów czas, aby uruchomić skaner';

    const warn = inc.sensor
      ? button(
          inc.sensor.warned ? 'Obecni ostrzeżeni' : 'Ostrzeż obecnych w strefie',
          'dispatch-panel__scan',
          () => this.bus.emit('ui:warn-request', { incidentId: inc.id }),
        )
      : null;
    if (warn) warn.disabled = inc.sensor.warned || inc.isClosed;

    const units = el('ul', 'dispatch-panel__units');
    if (!inc.canDispatch) units.append(el('li', 'dispatch-panel__empty', 'Zgłoszenie zamknięte.'));
    else if (this.options === null)
      units.append(el('li', 'dispatch-panel__empty', 'Wyznaczanie tras…'));
    else if (!this.options.length)
      units.append(el('li', 'dispatch-panel__empty', 'Brak wolnych jednostek.'));
    else units.append(...this.options.map((o) => this.renderOption(o, inc.id)));

    const status = el('p', 'dispatch-panel__status', this.message);
    status.setAttribute('role', 'status');
    this.panel.replaceChildren(
      close,
      title,
      facts,
      scan,
      ...this.droneButton(inc),
      ...(warn ? [warn] : []),
      el('h3', null, 'Wolne jednostki'),
      units,
      status,
    );
  }

  renderOption(o, incidentId) {
    const li = el('li', 'unit-option');
    li.classList.toggle('is-match', o.matches);
    const info = el('div', 'unit-option__info');
    info.append(
      el(
        'span',
        'unit-option__name',
        `${SERVICE_ICONS[o.service] ?? ''} ${o.name} ${o.unitId.split('-').pop()}`,
      ),
      el('span', 'unit-option__match', o.matches ? '✔ pasuje do zdarzenia' : '— nie wymagana'),
    );
    const eta = el(
      'span',
      'unit-option__eta',
      o.etaSec === null ? 'brak trasy' : `ETA ${formatCountdown(o.etaSec)}`,
    );
    const send = button('Wyślij', 'unit-option__send', () => {
      send.disabled = true;
      this.bus.emit('ui:dispatch-request', { unitId: o.unitId, incidentId });
    });
    send.disabled = o.etaSec === null || Boolean(o.blocked);
    if (o.blocked) {
      li.classList.add('is-blocked');
      info.append(el('span', 'unit-option__warn', `⚠ Za mało zasobów: ${o.blocked}`));
    } else if (o.tired) {
      info.append(el('span', 'unit-option__warn', `⚠ Zmęczenie załogi ${o.fatigue}%`));
    }
    li.append(info, eta, send);
    return li;
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
    this.root.remove();
  }
}
