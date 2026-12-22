// Quiz edukacyjny po dyżurze: losowanie pytań z ziarna i ocena (czysta logika).
import { createSeededRng } from '../core/seededRng.js';

export function hashSeed(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

function shuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Pytania z typów zdarzeń z dyżuru, po kolei z każdego typu; nieużyte w sesji mają pierwszeństwo.
// Inne typy tylko wtedy, gdy brakuje pytań. Odpowiedzi też są tasowane.
export function pickQuestions({ questions, types, count, seed, used = [] }) {
  const rng = createSeededRng(seed);
  const asked = new Set(used);
  const order = (list) =>
    shuffle(list, rng).sort((a, b) => Number(asked.has(a.id)) - Number(asked.has(b.id)));
  const pools = shuffle([...new Set(types)].sort(), rng).map((t) =>
    order(questions.filter((q) => q.incidentType === t)),
  );
  const picked = [];
  while (picked.length < count && pools.some((p) => p.length)) {
    for (const pool of pools) {
      if (picked.length < count && pool.length) picked.push(pool.shift());
    }
  }
  const rest = order(questions.filter((q) => !types.includes(q.incidentType)));
  picked.push(...rest.slice(0, count - picked.length));
  return picked.map((q) => {
    const answers = shuffle(
      q.answers.map((text, i) => ({ text, ok: i === q.correct })),
      rng,
    );
    return { ...q, answers: answers.map((a) => a.text), correct: answers.findIndex((a) => a.ok) };
  });
}

// given: indeksy wybranych odpowiedzi. factor: ułamek stawki (powtórka dyżuru).
export function gradeQuiz(questions, given, { budgetPerCorrect }, factor = 1) {
  const answers = questions.map((q, i) => ({
    id: q.id,
    question: q.question,
    given: q.answers[given[i]] ?? '',
    expected: q.answers[q.correct],
    ok: given[i] === q.correct,
  }));
  const correct = answers.filter((a) => a.ok).length;
  return {
    answers,
    correct,
    total: questions.length,
    bonus: Math.round(correct * budgetPerCorrect * factor),
  };
}

// -> lista komunikatów o błędach w data/quiz.json.
export function validateQuiz(data, { types, count }) {
  const problems = [];
  const ids = new Set();
  data.questions.forEach((q, i) => {
    const bad = (msg) => problems.push(`data/quiz.json: questions[${i}] (${q.id}): ${msg}`);
    if (!q.id || ids.has(q.id)) bad('brak id albo powtórzone id');
    ids.add(q.id);
    if (!types.includes(q.incidentType)) bad(`nieznany typ zdarzenia "${q.incidentType}"`);
    if (!q.question || !q.explanation) bad('brak treści albo wyjaśnienia');
    const n = q.answers?.length ?? 0;
    if (n < 3 || n > 4) bad('wymagane 3-4 odpowiedzi');
    if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct >= n) bad('zły indeks correct');
    if (!data.sources[q.source?.doc]?.url || !q.source.where || !q.source.quote) {
      bad('brak pełnego źródła (doc, where, quote)');
    }
  });
  for (const type of types) {
    if (data.questions.filter((q) => q.incidentType === type).length < count) {
      problems.push(`data/quiz.json: za mało pytań dla typu "${type}" (min. ${count})`);
    }
  }
  return problems;
}
