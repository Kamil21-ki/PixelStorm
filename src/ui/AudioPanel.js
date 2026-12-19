import { el } from './dom.js';

const SLIDERS = [
  ['master', 'Głośność główna'],
  ['sfx', 'Efekty'],
  ['radio', 'Łączność radiowa'],
  ['ambient', 'Tło dyspozytorni'],
  ['ui', 'Interfejs'],
];

// Przycisk "Dźwięk" w pasku górnym i okienko z suwakami szyn, wyciszeniem i lektorem.
export class AudioPanel {
  constructor({ bus, parent, voiceAvailable = true }) {
    this.bus = bus;
    this.sliders = new Map();
    this.btn = el('button', 'btn btn--audio', '🔊 Dźwięk');
    this.btn.type = 'button';
    this.btn.title = 'Ustawienia dźwięku';
    this.btn.setAttribute('aria-expanded', 'false');
    this.btn.addEventListener('click', () => this.toggle());

    this.pop = el('div', 'audio-panel');
    this.pop.hidden = true;
    this.pop.setAttribute('role', 'dialog');
    this.pop.setAttribute('aria-label', 'Ustawienia dźwięku');
    this.pop.append(el('h2', 'panel-title', 'Dźwięk'));

    for (const [key, label] of SLIDERS) {
      const row = el('label', 'audio-panel__row');
      const input = el('input');
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      input.addEventListener('input', () =>
        bus.emit('audio:set', { key, value: Number(input.value) / 100 }),
      );
      this.sliders.set(key, input);
      row.append(el('span', null, label), input);
      this.pop.append(row);
    }
    this.muted = this.checkbox('muted', 'Wycisz wszystko');
    this.voice = this.checkbox('voice', 'Głos lektora radia (pl-PL)');
    if (!voiceAvailable) {
      this.voice.input.disabled = true;
      this.voice.row.title = 'Ta przeglądarka nie obsługuje syntezy mowy';
    }
    this.pop.append(this.muted.row, this.voice.row);
    parent.append(this.btn, this.pop);

    this.onSettings = ({ settings }) => this.render(settings);
    bus.on('audio:settings', this.onSettings);
    bus.emit('audio:settings-request', {});
  }

  checkbox(key, label) {
    const row = el('label', 'audio-panel__row audio-panel__row--check');
    const input = el('input');
    input.type = 'checkbox';
    input.addEventListener('change', () =>
      this.bus.emit('audio:set', { key, value: input.checked }),
    );
    row.append(input, el('span', null, label));
    return { row, input };
  }

  render(s) {
    for (const [key, input] of this.sliders) input.value = String(Math.round(s[key] * 100));
    this.muted.input.checked = s.muted;
    this.voice.input.checked = s.voice;
  }

  toggle() {
    this.pop.hidden = !this.pop.hidden;
    this.btn.setAttribute('aria-expanded', String(!this.pop.hidden));
  }

  destroy() {
    this.bus.off('audio:settings', this.onSettings);
    this.btn.remove();
    this.pop.remove();
  }
}
