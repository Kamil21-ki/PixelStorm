import { HUD_UI } from '../core/config.js';
import { el } from './dom.js';
import { PRIORITY_LABELS, formatClock, shortcutRows } from './uiModel.js';

const NEAR_BOTTOM_PX = 24;

// Dół: dziennik komunikatów radiowych (radio:message) i pasek skrótów klawiszowych.
export class RadioLog {
  constructor({ bus, parent, settings }) {
    this.bus = bus;
    this.timeSec = 0;
    this.root = el('div', 'bottombar');
    const log = el('section', 'radio-log');
    log.setAttribute('aria-label', 'Łączność radiowa');
    log.append(el('h2', 'panel-title', 'Łączność radiowa'));
    this.items = el('ol', 'radio-log__items');
    this.items.setAttribute('role', 'log');
    this.items.setAttribute('aria-live', 'polite');
    log.append(this.items);

    const keys = el('section', 'shortcuts');
    keys.setAttribute('aria-label', 'Skróty klawiszowe');
    keys.append(el('h2', 'panel-title', 'Skróty'));
    const ul = el('ul', 'shortcuts__items');
    const renderKeys = () => {
      ul.replaceChildren(
        ...shortcutRows(settings.bindings()).map((s) => {
          const li = el('li');
          for (const k of s.keys) li.append(el('kbd', null, k));
          li.append(el('span', null, s.label));
          return li;
        }),
      );
    };
    renderKeys();
    keys.append(ul);
    this.root.append(log, keys);
    parent.append(this.root);

    this.handlers = [
      ['ui:snapshot', (s) => (this.timeSec = s.timeSec)],
      ['radio:message', (m) => this.add(m)],
      ['settings:changed', renderKeys],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
  }

  add({ from, text, priority = 'normal' }) {
    const box = this.items;
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_BOTTOM_PX;
    const p = PRIORITY_LABELS[priority] ?? PRIORITY_LABELS.normal;
    const li = el('li', `radio-entry radio-entry--${priority}`);
    li.append(
      el('time', 'radio-entry__time', formatClock(this.timeSec)),
      el('span', 'radio-entry__prio', p.label ? `${p.icon} ${p.label}` : p.icon),
      el('strong', 'radio-entry__from', `${from}:`),
      el('span', 'radio-entry__text', text),
    );
    box.append(li);
    while (box.children.length > HUD_UI.radioLogMax) box.firstChild.remove();
    if (stick) box.scrollTop = box.scrollHeight;
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
    this.root.remove();
  }
}
