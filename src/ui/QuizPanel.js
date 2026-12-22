import { button, el } from './dom.js';

// Ekran "Czego się nauczyliśmy": pytania po kolei, po każdej odpowiedzi wyjaśnienie i źródło.
export class QuizPanel {
  // grade(given) -> wynik gradeQuiz; wywoływane raz, po ostatniej odpowiedzi.
  constructor({ questions, sources, grade, onExport, onDone, parent = document.body }) {
    Object.assign(this, { questions, sources, grade, onExport, onDone });
    this.given = [];
    this.root = el('div', 'quiz-modal');
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    this.dialog = el('div', 'quiz');
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-label', 'Czego się nauczyliśmy');
    this.root.append(this.dialog);
    parent.append(this.root);
    this.showQuestion(0);
  }

  head(sub) {
    return [el('h2', 'panel-title', 'Czego się nauczyliśmy'), el('p', 'quiz__step', sub)];
  }

  showQuestion(i) {
    const q = this.questions[i];
    const text = el('p', 'quiz__question', q.question);
    const list = el('div', 'quiz__answers');
    const feedback = el('div', 'quiz__feedback');
    feedback.setAttribute('role', 'status');
    const buttons = q.answers.map((answer, n) =>
      button(answer, 'btn quiz__answer', () => this.answer(i, n, buttons, feedback)),
    );
    list.append(...buttons);
    this.dialog.replaceChildren(
      ...this.head(`Pytanie ${i + 1} z ${this.questions.length}`),
      text,
      list,
      feedback,
    );
    buttons[0].focus();
  }

  answer(i, n, buttons, feedback) {
    if (this.given[i] !== undefined) return;
    this.given[i] = n;
    const q = this.questions[i];
    buttons.forEach((b, k) => {
      b.disabled = true;
      // Status nie tylko kolorem: znak przed tekstem.
      if (k === q.correct) b.textContent = `✓ ${q.answers[k]}`;
      else if (k === n) b.textContent = `✗ ${q.answers[k]}`;
      b.classList.toggle('is-correct', k === q.correct);
      b.classList.toggle('is-wrong', k === n && n !== q.correct);
    });
    const source = this.sources[q.source.doc];
    const last = i === this.questions.length - 1;
    const next = button(last ? 'Zobacz wynik' : 'Następne pytanie', 'btn quiz__next', () =>
      last ? this.showSummary() : this.showQuestion(i + 1),
    );
    feedback.append(
      el('strong', null, n === q.correct ? 'Dobrze!' : 'To nie ta odpowiedź.'),
      el('p', null, q.explanation),
      el('p', 'quiz__source', `Źródło: ${source.title}, ${source.publisher} (${q.source.where})`),
      next,
    );
    next.focus();
  }

  showSummary() {
    const result = this.grade(this.given);
    const actions = el('div', 'quiz__actions');
    const done = button('Dalej: ocena dyżuru', 'btn quiz__next', () => {
      this.destroy();
      this.onDone(result);
    });
    actions.append(button('Zapisz raport CSV', 'btn', this.onExport), done);
    this.dialog.replaceChildren(
      ...this.head('Wynik quizu'),
      el('p', 'quiz__question', `Poprawne odpowiedzi: ${result.correct} z ${result.total}`),
      el('p', null, `Dodatkowy budżet: +${result.bonus} zł`),
      actions,
    );
    done.focus();
  }

  destroy() {
    this.root.remove();
  }
}
