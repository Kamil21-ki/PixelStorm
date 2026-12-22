import { el, button } from './dom.js';
import { PATROL_ERROR_LABELS, RISK_LEVEL_LABELS, formatCountdown } from './uiModel.js';

// Panel "Analityk AI": ranking top 3 kwartałów wg symulowanego modelu ryzyka (to symulacja,
// nie prawdziwe uczenie maszynowe) i przycisk patrolu prewencyjnego.
// Dane z ui:snapshot (pole analyst); akcja: ui:patrol-request { areaId }.
export class AnalystPanel {
  constructor({ bus, parent }) {
    this.bus = bus;
    this.renderKey = '';
    this.root = el('section', 'analyst-panel');
    this.root.setAttribute('aria-label', 'Analityk AI');
    this.root.hidden = true;
    this.title = el('h2', 'panel-title', 'Analityk AI (symulacja)');
    this.note = el(
      'p',
      'analyst-panel__note',
      'Uproszczony model z elementem losowym: ranking bywa błędny. Patrol obniża ryzyko w kwartale i skraca wykrycie zgłoszeń.',
    );
    this.meta = el('p', 'analyst-panel__meta');
    this.list = el('ol', 'analyst-panel__items');
    this.stats = el('p', 'analyst-panel__stats');
    this.message = el('p', 'analyst-panel__message');
    this.message.setAttribute('role', 'status');
    this.root.append(this.title, this.note, this.meta, this.list, this.stats, this.message);
    parent.append(this.root);

    this.handlers = [
      ['ui:snapshot', (s) => this.update(s.analyst)],
      ['ui:patrol-result', (r) => this.onResult(r)],
      [
        'analyst:hit',
        (e) =>
          this.say(
            `Trafne ostrzeżenie: patrol w kwartale ${e.areaName} wykrył zgłoszenie wcześniej.`,
          ),
      ],
      [
        'analyst:false-alarm',
        (e) =>
          this.say(
            `Fałszywe ostrzeżenie: w kwartale ${e.areaName} nic się nie wydarzyło, jednostka straciła czas.`,
          ),
      ],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  say(text) {
    this.message.textContent = text;
  }

  update(analyst) {
    this.root.hidden = !analyst;
    if (!analyst) return;
    const key = JSON.stringify(analyst);
    if (key === this.renderKey) return;
    this.renderKey = key;
    this.meta.textContent = `Godz. dyżuru ${analyst.clock} · dokładność modelu ${analyst.accuracyPct}% · wolne radiowozy ${analyst.freeUnits}`;
    this.list.replaceChildren(...analyst.top.map((row, i) => this.row(row, i, analyst)));
    const s = analyst.stats;
    this.stats.textContent =
      s.patrolsSent === 0
        ? 'Brak patroli w tym dyżurze.'
        : `Patrole: ${s.patrolsSent} · trafne ${s.hits} · fałszywe ${s.falses} · wykryte wcześniej zgłoszenia ${s.coveredIncidents} · stracony czas jednostek ${formatCountdown(s.wastedUnitSec)}`;
  }

  row(r, index, analyst) {
    const level = RISK_LEVEL_LABELS[r.level];
    const li = el('li', 'analyst-risk');
    li.dataset.level = r.level;
    const top = el('div', 'analyst-risk__top');
    top.append(
      el('span', 'analyst-risk__name', `${index + 1}. ${r.name}`),
      el(
        'span',
        'analyst-risk__level',
        `${level.icon} ${level.label} (${Math.round(r.score * 100)}%)`,
      ),
    );
    li.append(
      top,
      el('div', 'analyst-risk__why', r.reasons.join('; ') || 'brak wyraźnych czynników'),
    );
    if (r.patrol) {
      const when =
        r.patrol.state === 'onStation'
          ? `na miejscu, jeszcze ${formatCountdown(r.patrol.remainingSec)}`
          : r.patrol.state === 'enRoute'
            ? `w drodze, ETA ${formatCountdown(r.patrol.etaSec ?? 0)}`
            : 'wraca do bazy';
      li.append(el('div', 'analyst-risk__patrol', `Patrol: ${r.patrol.unitName} - ${when}`));
    } else {
      const full = analyst.activePatrols >= analyst.maxPatrols;
      const b = button('Wyślij patrol prewencyjny', 'btn analyst-risk__send', () =>
        this.bus.emit('ui:patrol-request', { areaId: r.areaId }),
      );
      b.disabled = full || analyst.freeUnits === 0;
      if (b.disabled) b.title = full ? PATROL_ERROR_LABELS.tooMany : PATROL_ERROR_LABELS.noUnit;
      li.append(b);
    }
    return li;
  }

  onResult({ ok, reason }) {
    if (!ok) this.say(PATROL_ERROR_LABELS[reason] ?? reason);
    else this.say('Patrol prewencyjny wyjechał.');
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
    this.root.remove();
  }
}
