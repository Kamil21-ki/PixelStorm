import { ACTION_LABELS, BINDING_ACTIONS, eventCode, keyLabel } from '../core/keybindings.js';
import { button, el } from './dom.js';

const AUDIO_SLIDERS = [
  ['master', 'Głośność główna'],
  ['ambient', 'Muzyka i tło'],
  ['sfx', 'Efekty'],
  ['radio', 'Łączność radiowa'],
  ['ui', 'Interfejs'],
];

const CONFLICT_TEXT = {
  invalid: 'Tego klawisza nie można przypisać.',
  reserved: (c) => `Klawisz ${keyLabel(c)} jest zarezerwowany dla stałej funkcji gry.`,
  conflict: (c, other) =>
    `Klawisz ${keyLabel(c)} jest już przypisany do akcji „${ACTION_LABELS[other]}”.`,
};

// Okno ustawień (dźwięk, obraz, dostępność, skróty). Otwiera je zdarzenie `settings:open`.
// Zmiany działają od razu; zapis robi GameSettings (osobno od zapisu kampanii).
export class SettingsPanel {
  constructor({ bus, settings, parent = document.body, voiceAvailable = true }) {
    this.bus = bus;
    this.settings = settings;
    this.inputs = new Map();
    this.keyButtons = new Map();
    this.capturing = null;
    this.opener = null;

    this.root = el('div', 'settings-modal');
    this.root.hidden = true;
    this.root.addEventListener('mousedown', (e) => e.target === this.root && this.close());
    // Klawisze w oknie nie mogą dotrzeć do skrótów gry (menu Phaser, pauza itd.).
    this.root.addEventListener('keydown', (e) => this.onKey(e));

    this.dialog = el('div', 'settings');
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-labelledby', 'settings-title');
    const title = el('h2', 'panel-title', 'Ustawienia');
    title.id = 'settings-title';
    this.closeBtn = button('Zamknij', 'btn settings__close', () => this.close());
    const head = el('div', 'settings__head');
    head.append(title, this.closeBtn);

    this.dialog.append(head, this.audioSection(voiceAvailable), this.displaySection());
    this.dialog.append(this.keysSection());
    this.root.append(this.dialog);
    parent.append(this.root);

    this.onOpen = ({ opener } = {}) => this.open(opener);
    this.onSettings = ({ settings: s }) => this.render(s);
    this.onAudio = ({ settings: s }) => this.renderAudio(s);
    bus.on('settings:open', this.onOpen);
    bus.on('settings:changed', this.onSettings);
    bus.on('audio:settings', this.onAudio);
    this.render(settings.snapshot());
    bus.emit('audio:settings-request', {});
  }

  section(title) {
    const box = el('section', 'settings__section');
    box.append(el('h3', 'settings__title', title));
    return box;
  }

  slider(box, key, label, { min, max, step, onInput, format }) {
    const row = el('label', 'settings__row');
    const value = el('output', 'settings__value');
    const input = el('input');
    input.type = 'range';
    Object.assign(input, { min: String(min), max: String(max), step: String(step) });
    input.addEventListener('input', () => {
      onInput(Number(input.value));
      value.textContent = format(Number(input.value));
    });
    this.inputs.set(key, { input, value, format });
    row.append(el('span', null, label), input, value);
    box.append(row);
  }

  checkbox(box, key, label, onChange) {
    const row = el('label', 'settings__row settings__row--check');
    const input = el('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => onChange(input.checked));
    this.inputs.set(key, { input });
    row.append(input, el('span', null, label));
    box.append(row);
    return row;
  }

  audioSection(voiceAvailable) {
    const box = this.section('Dźwięk');
    const pct = (v) => `${v}%`;
    for (const [key, label] of AUDIO_SLIDERS) {
      this.slider(box, key, label, {
        min: 0,
        max: 100,
        step: 1,
        format: pct,
        onInput: (v) => this.bus.emit('audio:set', { key, value: v / 100 }),
      });
    }
    this.checkbox(box, 'muted', 'Wycisz wszystko', (v) =>
      this.bus.emit('audio:set', { key: 'muted', value: v }),
    );
    const voice = this.checkbox(box, 'voice', 'Głos lektora radia (pl-PL)', (v) =>
      this.bus.emit('audio:set', { key: 'voice', value: v }),
    );
    if (!voiceAvailable) {
      this.inputs.get('voice').input.disabled = true;
      voice.title = 'Ta przeglądarka nie obsługuje syntezy mowy';
    }
    return box;
  }

  displaySection() {
    const box = this.section('Obraz i dostępność');
    const { min, max, step } = this.settings.cfg.uiScale;
    this.slider(box, 'uiScale', 'Skala interfejsu', {
      min,
      max,
      step,
      format: (v) => `${v}%`,
      onInput: (v) => this.settings.set('uiScale', v),
    });
    this.checkbox(box, 'fullscreen', 'Pełny ekran', (v) => this.settings.set('fullscreen', v));
    this.checkbox(box, 'reduceFlicker', 'Redukcja migotania (sygnały i alerty)', (v) =>
      this.settings.set('reduceFlicker', v),
    );
    this.checkbox(box, 'colorblind', 'Tryb dla zaburzeń widzenia barw (deuteranopia)', (v) =>
      this.settings.set('colorblind', v),
    );
    this.checkbox(
      box,
      'civilianTraffic',
      'Ruch cywilny na mapie (wyłącz przy słabym komputerze)',
      (v) => this.settings.set('civilianTraffic', v),
    );
    return box;
  }

  keysSection() {
    const box = this.section('Skróty klawiszowe');
    for (const action of BINDING_ACTIONS) {
      const row = el('div', 'settings__row settings__row--key');
      const btn = button('', 'btn settings__key', () => this.toggleCapture(action));
      this.keyButtons.set(action, btn);
      row.append(el('span', null, ACTION_LABELS[action]), btn);
      box.append(row);
    }
    this.message = el('p', 'settings__message');
    this.message.setAttribute('role', 'alert');
    this.swapBtn = button('Zamień miejscami', 'btn settings__swap', () => this.applySwap());
    this.swapBtn.hidden = true;
    const reset = button('Przywróć domyślne skróty', 'btn', () => {
      this.cancelCapture();
      this.settings.resetBindings();
    });
    const resetAll = button('Przywróć domyślne (obraz i skróty)', 'btn', () => {
      this.cancelCapture();
      this.settings.resetAll();
    });
    const actions = el('div', 'settings__actions');
    actions.append(reset, resetAll);
    box.append(this.message, this.swapBtn, actions);
    return box;
  }

  render(s) {
    for (const key of ['fullscreen', 'reduceFlicker', 'colorblind', 'civilianTraffic']) {
      this.inputs.get(key).input.checked = s[key];
    }
    const scale = this.inputs.get('uiScale');
    scale.input.value = String(s.uiScale);
    scale.value.textContent = scale.format(s.uiScale);
    for (const action of BINDING_ACTIONS) this.renderKey(action, s.bindings[action]);
  }

  renderKey(action, code) {
    const btn = this.keyButtons.get(action);
    const waiting = this.capturing?.action === action;
    btn.textContent = waiting ? 'Naciśnij klawisz… (kliknij, by anulować)' : keyLabel(code);
    btn.classList.toggle('is-capturing', waiting);
    btn.setAttribute('aria-label', `${ACTION_LABELS[action]}: ${keyLabel(code)}. Zmień`);
  }

  renderAudio(a) {
    for (const [key] of AUDIO_SLIDERS) {
      const { input, value, format } = this.inputs.get(key);
      input.value = String(Math.round(a[key] * 100));
      value.textContent = format(Number(input.value));
    }
    this.inputs.get('muted').input.checked = a.muted;
    this.inputs.get('voice').input.checked = a.voice;
  }

  toggleCapture(action) {
    const was = this.capturing?.action;
    this.cancelCapture();
    if (was === action) return;
    this.capturing = { action };
    this.showMessage('');
    this.renderKey(action, this.settings.binding(action));
  }

  cancelCapture() {
    const prev = this.capturing?.action;
    this.capturing = null;
    if (prev) this.renderKey(prev, this.settings.binding(prev));
  }

  onKey(e) {
    e.stopPropagation();
    if (this.capturing) {
      if (e.key === 'Tab') return; // nawigacja klawiaturą dalej działa
      e.preventDefault();
      if (e.repeat) return;
      this.capture(eventCode(e));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
    }
  }

  capture(code) {
    const { action } = this.capturing;
    const result = this.settings.rebind(action, code);
    if (result.ok) {
      this.cancelCapture();
      this.showMessage(`Przypisano: ${ACTION_LABELS[action]} → ${keyLabel(code)}.`);
      return;
    }
    const text = CONFLICT_TEXT[result.reason];
    this.pending = result.reason === 'conflict' ? { action, code } : null;
    this.cancelCapture();
    this.showMessage(typeof text === 'function' ? text(code, result.with) : text, true);
    this.swapBtn.hidden = !this.pending;
  }

  applySwap() {
    if (!this.pending) return;
    const { action, code } = this.pending;
    const result = this.settings.swap(action, code);
    this.showMessage(
      result.ok ? `Zamieniono klawisze: ${ACTION_LABELS[action]} → ${keyLabel(code)}.` : '',
    );
  }

  showMessage(text, isError = false) {
    this.message.textContent = text;
    this.message.classList.toggle('is-error', isError);
    if (!isError) {
      this.pending = null;
      this.swapBtn.hidden = true;
    }
  }

  open(opener = document.activeElement) {
    this.opener = opener;
    this.root.hidden = false;
    this.showMessage('');
    this.closeBtn.focus();
  }

  close() {
    if (this.root.hidden) return;
    this.cancelCapture();
    this.root.hidden = true;
    this.opener?.focus?.();
  }

  destroy() {
    this.bus.off('settings:open', this.onOpen);
    this.bus.off('settings:changed', this.onSettings);
    this.bus.off('audio:settings', this.onAudio);
    this.root.remove();
  }
}
