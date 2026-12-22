// Lokalne tabele wyników (tryb bez końca i wyzwanie dnia). Adapter jak w SaveStore.
export const LEADERBOARD_VERSION = 1;
export const BOARDS = Object.freeze(['endless', 'daily']);

const emptyState = () => ({ playerName: '', boards: { endless: [], daily: [] } });

const isEntry = (e) =>
  e !== null &&
  typeof e === 'object' &&
  typeof e.id === 'string' &&
  typeof e.name === 'string' &&
  typeof e.date === 'string' &&
  Number.isFinite(e.timeSec) &&
  Number.isFinite(e.peopleSaved);

// Lepszy: dłuższy czas przetrwania, potem więcej uratowanych. Remis: wcześniejszy wpis wyżej.
export const compareEntries = (a, b) => b.timeSec - a.timeSec || b.peopleSaved - a.peopleSaved;

export function cleanName(name, { fallback, maxLength }) {
  const text = String(name ?? '')
    .trim()
    .slice(0, maxLength);
  return text || fallback;
}

// -> stan albo null, gdy zapis jest nieczytelny.
export function parseLeaderboard(text) {
  try {
    const data = JSON.parse(text);
    if (data?.version !== LEADERBOARD_VERSION) return null;
    const state = emptyState();
    if (typeof data.playerName === 'string') state.playerName = data.playerName;
    for (const board of BOARDS) {
      const list = data.boards?.[board];
      if (Array.isArray(list)) state.boards[board] = list.filter(isEntry).sort(compareEntries);
    }
    return state;
  } catch {
    return null;
  }
}

export class Leaderboard {
  // cfg: balance.endless.table { size, nameMaxLength, defaultName }.
  constructor({ adapter, cfg }) {
    this.adapter = adapter;
    this.cfg = cfg;
    this.state = emptyState();
    this.queue = Promise.resolve();
    this.lastError = null;
  }

  async load() {
    try {
      const text = await this.adapter.read();
      if (text) {
        const state = parseLeaderboard(text);
        if (state) this.state = state;
        else await this.adapter.quarantine?.(text);
      }
    } catch (err) {
      this.lastError = err;
    }
    return this;
  }

  get playerName() {
    return this.state.playerName || this.cfg.defaultName;
  }

  entries(board) {
    return [...this.state.boards[board]];
  }

  best(board) {
    return this.state.boards[board][0] ?? null;
  }

  // -> { entry, rank (1..size albo null, gdy poza tabelą), previousBest }
  add(board, { date, timeSec, peopleSaved }) {
    const previousBest = this.best(board);
    const entry = {
      id: `${date}-${Date.now().toString(36)}-${Math.floor(timeSec)}-${peopleSaved}`,
      name: this.playerName,
      date,
      timeSec,
      peopleSaved,
    };
    const list = [...this.state.boards[board], entry].sort(compareEntries).slice(0, this.cfg.size);
    this.state.boards[board] = list;
    const index = list.indexOf(entry);
    this.persist();
    return { entry, rank: index < 0 ? null : index + 1, previousBest };
  }

  rename(board, id, name) {
    const clean = cleanName(name, {
      fallback: this.cfg.defaultName,
      maxLength: this.cfg.nameMaxLength,
    });
    this.state.playerName = clean;
    const entry = this.state.boards[board].find((e) => e.id === id);
    if (entry) entry.name = clean;
    this.persist();
    return clean;
  }

  persist() {
    const text = JSON.stringify({ version: LEADERBOARD_VERSION, ...this.state });
    this.queue = this.queue
      .then(() => this.adapter.write(text))
      .catch((err) => {
        this.lastError = err;
      });
    return this.queue;
  }
}
