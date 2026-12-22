import { LABEL_MAX } from '../systems/LessonSession.js';
import { button, el } from './dom.js';

// Okno trybu lekcji: włączanie, podpis ucznia, raport CSV. Otwiera je zdarzenie `lesson:open`.
export class LessonPanel {
  constructor({ bus, session, onExport, parent = document.body }) {
    this.session = session;
    this.opener = null;
    this.root = el('div', 'quiz-modal');
    this.root.hidden = true;
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.close();
    });
    const dialog = el('div', 'quiz');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'Tryb lekcji');

    const toggle = el('label', 'quiz__row');
    this.active = el('input');
    this.active.type = 'checkbox';
    this.active.addEventListener('change', () => session.setActive(this.active.checked));
    toggle.append(this.active, el('span', null, 'Tryb lekcji włączony (quiz po każdym dyżurze)'));

    const name = el('label', 'quiz__row');
    this.input = el('input', 'quiz__input');
    this.input.maxLength = LABEL_MAX;
    this.input.addEventListener('input', () => session.setLabel(this.input.value));
    name.append(el('span', null, 'Uczeń / stanowisko (opcjonalnie)'), this.input);

    this.count = el('p', 'quiz__step');
    this.exportBtn = button('Zapisz raport CSV', 'btn', onExport);
    this.resetBtn = button('', 'btn', () => this.reset());
    const close = button('Zamknij', 'btn quiz__next', () => this.close());
    const actions = el('div', 'quiz__actions');
    actions.append(this.exportBtn, this.resetBtn, close);

    dialog.append(el('h2', 'panel-title', 'Tryb lekcji'), toggle, name, this.count, actions);
    this.root.append(dialog);
    parent.append(this.root);
    bus.on('lesson:open', ({ opener } = {}) => this.open(opener));
  }

  render() {
    const n = this.session.records.length;
    this.active.checked = this.session.active;
    this.input.value = this.session.label;
    this.count.textContent = `Wyniki w tej sesji: ${n}`;
    this.exportBtn.disabled = n === 0;
    this.confirming = false;
    this.resetBtn.textContent = 'Nowa sesja';
  }

  // Kasowanie wyników wymaga drugiego kliknięcia.
  reset() {
    if (!this.confirming && this.session.records.length > 0) {
      this.confirming = true;
      this.resetBtn.textContent = 'Na pewno usunąć wyniki?';
      return;
    }
    this.session.reset();
    this.render();
  }

  open(opener = null) {
    this.opener = opener;
    this.render();
    this.root.hidden = false;
    this.active.focus();
  }

  close() {
    this.root.hidden = true;
    this.opener?.focus?.();
  }
}
