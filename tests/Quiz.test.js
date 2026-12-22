import { describe, expect, it } from 'vitest';
import { gradeQuiz, pickQuestions, validateQuiz } from '../src/systems/Quiz.js';
import { LessonSession } from '../src/systems/LessonSession.js';
import { balance, read } from './support/incidentSetup.js';

const data = read('../../data/quiz.json');
const incidents = read('../../data/incidents.json');
const count = balance.quiz.questionsPerShift;
const pick = (types, seed, used) =>
  pickQuestions({ questions: data.questions, types, count, seed, used });
const ids = (list) => list.map((q) => q.id);

describe('dane quizu', () => {
  it('są poprawne: 3-4 odpowiedzi, wyjaśnienie, źródło, dość pytań na typ', () => {
    expect(validateQuiz(data, { types: Object.keys(incidents.types), count })).toEqual([]);
  });

  it('walidator wskazuje brak źródła', () => {
    const broken = structuredClone(data);
    delete broken.questions[0].source.quote;
    expect(validateQuiz(broken, { types: Object.keys(incidents.types), count })[0]).toContain(
      'źródła',
    );
  });
});

describe('losowanie pytań', () => {
  it('to samo ziarno daje te same pytania i kolejność odpowiedzi', () => {
    expect(pick(['fire', 'collision'], 7)).toEqual(pick(['fire', 'collision'], 7));
    const variants = new Set([1, 2, 3, 4, 5].map((s) => ids(pick(['fire'], s)).join()));
    expect(variants.size).toBeGreaterThan(1);
  });

  it('pytania pasują do zdarzeń z dyżuru i obejmują każdy typ', () => {
    for (let seed = 0; seed < 50; seed++) {
      const types = pick(['fire', 'collision', 'fire'], seed).map((q) => q.incidentType);
      expect(types).toHaveLength(count);
      expect(new Set(types)).toEqual(new Set(['fire', 'collision']));
    }
  });

  it('nie powtarza zadanych pytań, dopóki są nowe', () => {
    const first = ids(pick(['fire'], 1));
    for (const id of ids(pick(['fire'], 2, first)).slice(0, 2)) expect(first).not.toContain(id);
  });

  it('poprawna odpowiedź zostaje poprawna po tasowaniu', () => {
    for (const q of pick(['hazard'], 3)) {
      const original = data.questions.find((o) => o.id === q.id);
      expect(q.answers[q.correct]).toBe(original.answers[original.correct]);
    }
  });

  it('bez zdarzeń nadal daje komplet pytań', () => {
    expect(pick([], 1)).toHaveLength(count);
  });
});

describe('ocena', () => {
  const questions = pick(['fire'], 5);
  const right = questions.map((q) => q.correct);

  it('liczy poprawne odpowiedzi i premię', () => {
    const wrong = [(right[0] + 1) % questions[0].answers.length, ...right.slice(1)];
    const result = gradeQuiz(questions, wrong, balance.quiz);
    expect(result).toMatchObject({ correct: count - 1, total: count });
    expect(result.bonus).toBe((count - 1) * balance.quiz.budgetPerCorrect);
    expect(result.answers[0].ok).toBe(false);
  });

  it('ułamek stawki przy powtórce dyżuru', () => {
    expect(gradeQuiz(questions, right, balance.quiz, 0.25).bonus).toBe(
      Math.round(count * balance.quiz.budgetPerCorrect * 0.25),
    );
  });
});

describe('sesja lekcji i eksport CSV', () => {
  const memory = () => {
    const map = new Map();
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  };
  const make = (storage) =>
    new LessonSession({
      storage,
      cfg: balance.quiz,
      now: () => new Date('2026-12-22T10:15:00Z'),
    });
  const result = {
    stars: 2,
    report: {
      score: 640,
      rows: [
        { name: 'Pożar; "hala"', reactionSec: 10.5 },
        { name: 'Kolizja', reactionSec: 20 },
        { name: 'Wyciek', reactionSec: null },
      ],
    },
  };
  const quiz = {
    correct: 2,
    total: 3,
    answers: [{ id: 'a', question: 'Co?', given: 'x', expected: 'y', ok: false }],
  };

  it('zapisuje wyniki, czasy reakcji i odpowiedzi w CSV', () => {
    const session = make(memory());
    session.setLabel('=Stanowisko 3');
    session.addRecord({ result, shiftName: 'Rutyna', quiz });
    const lines = session.csv(balance.telemetry).split('\r\n');
    expect(lines[2]).toBe("2026-12-22 10:15;'=Stanowisko 3;Rutyna;2;640;3;1;15,25;20;2;3;67");
    expect(lines).toContain('2026-12-22 10:15;\'=Stanowisko 3;"Pożar; ""hala""";10,5');
    expect(lines).toContain("2026-12-22 10:15;'=Stanowisko 3;Wyciek;brak reakcji");
    expect(lines).toContain("2026-12-22 10:15;'=Stanowisko 3;Co?;x;y;nie");
    expect(session.fileName()).toBe('lekcja_2026-12-22-10-15.csv');
  });

  it('przetrwa ponowne uruchomienie; nowa sesja kasuje wyniki, tryb zostaje', () => {
    const storage = memory();
    const first = make(storage);
    first.setActive(true);
    first.addRecord({ result, shiftName: 'Rutyna', quiz });
    const again = make(storage);
    expect(again.active).toBe(true);
    expect(again.usedQuestionIds()).toEqual(['a']);
    again.reset();
    expect(again.records).toEqual([]);
    expect(again.active).toBe(true);
  });
});
