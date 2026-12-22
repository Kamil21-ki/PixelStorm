// Sesja lekcji: włączony tryb, podpis ucznia, wyniki dyżurów i raport CSV dla nauczyciela.
import { csvField } from './Telemetry.js';
import { hashSeed } from './Quiz.js';

export const LESSON_STORAGE_KEY = 'nexus.lesson.v1';
export const LABEL_MAX = 40;

const empty = (seed) => ({ active: false, label: '', seed, records: [] });

// Excel traktuje tekst od = + - @ jak formułę.
const safeText = (s) => (/^[=+\-@]/.test(s) ? `'${s}` : s);

const average = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

export class LessonSession {
  constructor({ storage = null, cfg, bus = null, now = () => new Date() }) {
    Object.assign(this, { storage, cfg, bus, now });
    this.state = empty(this.newSeed());
    try {
      const saved = JSON.parse(storage?.getItem(LESSON_STORAGE_KEY) ?? 'null');
      if (Array.isArray(saved?.records)) Object.assign(this.state, saved);
    } catch {
      // uszkodzony zapis: nowa, pusta sesja
    }
  }

  newSeed() {
    return hashSeed(this.now().toISOString());
  }

  get active() {
    return this.state.active;
  }

  get label() {
    return this.state.label;
  }

  get records() {
    return this.state.records;
  }

  setActive(active) {
    this.state.active = Boolean(active);
    this.commit();
    this.bus?.emit('lesson:changed', { active: this.state.active });
  }

  setLabel(label) {
    this.state.label = String(label).trim().slice(0, LABEL_MAX);
    this.commit();
  }

  // Nowa sesja: kasuje wyniki i podpis, tryb zostaje bez zmian.
  reset() {
    this.state = { ...empty(this.newSeed()), active: this.state.active };
    this.commit();
  }

  seedFor(shiftId) {
    return hashSeed(`${this.state.seed}:${shiftId}:${this.records.length}`);
  }

  usedQuestionIds() {
    return this.records.flatMap((r) => r.answers.map((a) => a.id));
  }

  // result: wynik ShiftRunner; quiz: wynik gradeQuiz.
  addRecord({ result, shiftName, quiz }) {
    const rows = result.report?.rows ?? [];
    this.state.records.push({
      at: this.now().toISOString(),
      label: this.state.label,
      shiftName,
      stars: result.stars,
      score: result.report?.score ?? null,
      incidents: rows.map((r) => ({ name: r.name, reactionSec: r.reactionSec ?? null })),
      correct: quiz.correct,
      total: quiz.total,
      answers: quiz.answers,
    });
    this.state.records = this.state.records.slice(-this.cfg.maxRecords);
    this.commit();
  }

  commit() {
    try {
      this.storage?.setItem(LESSON_STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.warn('Sesja lekcji: zapis nie powiódł się', err);
    }
  }

  // csvCfg: balance.telemetry (separator i liczba miejsc po przecinku).
  csv({ csvDelimiter, decimals }) {
    const line = (cells) =>
      cells
        .map((c) => csvField(typeof c === 'string' ? safeText(c) : c, csvDelimiter, decimals))
        .join(csvDelimiter);
    const date = (r) => r.at.slice(0, 16).replace('T', ' ');
    const out = [
      line(['Podsumowanie sesji']),
      line([
        'Data (UTC)',
        'Uczeń / stanowisko',
        'Dyżur',
        'Gwiazdki',
        'Wynik (pkt)',
        'Zgłoszenia',
        'Bez reakcji',
        'Średni czas reakcji (s)',
        'Najdłuższy czas reakcji (s)',
        'Poprawne odpowiedzi',
        'Pytania',
        'Wynik quizu (%)',
      ]),
    ];
    for (const r of this.records) {
      const times = r.incidents.map((i) => i.reactionSec).filter((t) => t !== null);
      out.push(
        line([
          date(r),
          r.label,
          r.shiftName,
          r.stars,
          r.score,
          r.incidents.length,
          r.incidents.length - times.length,
          average(times),
          times.length ? Math.max(...times) : null,
          r.correct,
          r.total,
          r.total ? Math.round((100 * r.correct) / r.total) : null,
        ]),
      );
    }
    out.push('', line(['Czasy reakcji']));
    out.push(line(['Data (UTC)', 'Uczeń / stanowisko', 'Zdarzenie', 'Czas reakcji (s)']));
    for (const r of this.records) {
      for (const i of r.incidents) {
        out.push(line([date(r), r.label, i.name, i.reactionSec ?? 'brak reakcji']));
      }
    }
    out.push('', line(['Odpowiedzi w quizie']));
    out.push(
      line(['Data (UTC)', 'Uczeń / stanowisko', 'Pytanie', 'Odpowiedź', 'Poprawna', 'Dobrze']),
    );
    for (const r of this.records) {
      for (const a of r.answers) {
        out.push(line([date(r), r.label, a.question, a.given, a.expected, a.ok ? 'tak' : 'nie']));
      }
    }
    return `${out.join('\r\n')}\r\n`;
  }

  fileName() {
    return `lekcja_${this.now().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`;
  }
}
