import { el, button } from './dom.js';
import { describeClock, formatClock, formatNumber } from './uiModel.js';

// Pasek górny: zegar dyżuru, budżet, punkty, wskaźnik i sterowanie prędkością czasu.
export class TopBar {
  constructor({ bus, speeds, parent }) {
    this.bus = bus;
    this.speeds = speeds;
    this.scale = 1;
    this.resumeScale = speeds[0];
    this.blocked = false; // minigra: czas steruje slow-motion

    this.root = el('div', 'topbar');
    const brand = el('div', 'topbar__brand');
    brand.append(el('strong', null, 'NEXUS'), el('span', null, 'Pulpit Dowodzenia'));

    this.clockValue = el('span', 'stat__value', '00:00');
    this.budgetValue = el('span', 'stat__value', '—');
    this.scoreValue = el('span', 'stat__value', '0');
    const stat = (label, value, cls) => {
      const box = el('div', `stat ${cls}`);
      box.append(el('span', 'stat__label', label), value);
      return box;
    };
    this.mode = null; // tryb bez końca / wyzwanie dnia
    this.lossValue = el('span', 'stat__value', '0');
    this.lossStat = stat('Straty', this.lossValue, 'stat--losses');
    this.lossStat.hidden = true;

    this.indicator = el('div', 'speed-indicator');
    this.indicator.setAttribute('role', 'status');
    this.indicatorIcon = el('span', 'speed-indicator__icon');
    this.indicatorLabel = el('span', 'speed-indicator__label');
    this.indicator.append(this.indicatorIcon, this.indicatorLabel);

    this.pauseBtn = button('Pauza', 'btn btn--pause', () => this.togglePause(), {
      icon: '⏸',
      title: 'Pauza (Spacja)',
    });
    this.speedBtns = speeds.map((scale, i) =>
      button(`×${scale}`, 'btn btn--speed', () => this.setSpeed(scale), {
        title: `Prędkość ×${scale} (${i + 1})`,
      }),
    );
    const controls = el('div', 'topbar__controls');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', 'Sterowanie czasem');
    controls.append(this.pauseBtn, ...this.speedBtns);

    const menuBtn = button('Menu', 'btn btn--menu', () => this.leave(), {
      title: 'Wyjdź do menu głównego',
    });

    this.root.append(
      brand,
      stat('Czas dyżuru', this.clockValue, 'stat--clock'),
      stat('Budżet', this.budgetValue, 'stat--budget'),
      stat('Punkty', this.scoreValue, 'stat--score'),
      this.lossStat,
      this.indicator,
      controls,
      menuBtn,
    );
    parent.append(this.root);

    this.handlers = [
      ['ui:snapshot', (s) => (this.clockValue.textContent = formatClock(s.timeSec))],
      ['clock:timescale', ({ scale }) => this.onScale(scale)],
      ['score:changed', ({ total }) => (this.scoreValue.textContent = formatNumber(total))],
      [
        'budget:changed',
        ({ total }) => (this.budgetValue.textContent = `${formatNumber(total)} zł`),
      ],
      ['shift:started', ({ mode }) => (this.mode = mode ?? null)],
      ['endless:status', (s) => this.showLosses(s)],
      ['minigame:start', () => this.setBlocked(true)],
      ['minigame:end', () => this.setBlocked(false)],
    ];
    for (const [name, fn] of this.handlers) bus.on(name, fn);
    this.onScale(1);
  }

  leave() {
    const question = this.mode
      ? 'Wyjść do menu? Ta próba przepadnie i nie trafi do tabeli wyników.'
      : 'Wyjść do menu? Dyżur zostanie zapisany i będzie można go kontynuować (nie dotyczy samouczka).';
    if (window.confirm(question)) {
      this.bus.emit('ui:menu-request', {});
    }
  }

  showLosses({ losses, limit }) {
    this.lossStat.hidden = false;
    this.lossValue.textContent = `${formatNumber(losses)} / ${formatNumber(limit)}`;
  }

  setBlocked(blocked) {
    this.blocked = blocked;
    for (const b of [this.pauseBtn, ...this.speedBtns]) b.disabled = blocked;
  }

  onScale(scale) {
    this.scale = scale;
    if (scale > 0) this.resumeScale = this.speeds.includes(scale) ? scale : this.resumeScale;
    const d = describeClock(scale);
    this.indicator.dataset.mode = d.mode;
    this.indicatorIcon.textContent = d.icon;
    this.indicatorLabel.textContent = d.label;
    this.pauseBtn.setAttribute('aria-pressed', String(scale === 0));
    this.speedBtns.forEach((b, i) =>
      b.setAttribute('aria-pressed', String(this.speeds[i] === scale)),
    );
  }

  togglePause() {
    if (this.blocked) return;
    this.bus.emit('clock:request', { scale: this.scale === 0 ? this.resumeScale : 0 });
  }

  setSpeed(scale) {
    if (this.blocked) return;
    this.bus.emit('clock:request', { scale });
  }

  destroy() {
    for (const [name, fn] of this.handlers) this.bus.off(name, fn);
    this.root.remove();
  }
}
