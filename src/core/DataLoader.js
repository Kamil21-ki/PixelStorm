import { DATA_SCHEMAS } from './config.js';

export class DataError extends Error {
  constructor(file, field, detail) {
    super(`DataLoader: plik "${file}"${field ? `, pole "${field}"` : ''}: ${detail}`);
    this.name = 'DataError';
    this.file = file;
    this.field = field;
  }
}

function getPath(obj, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}

// Wczytuje data/*.json przez wstrzyknięte źródła { nazwa: () => Promise<obiekt> }.
export class DataLoader {
  constructor(sources, schemas = DATA_SCHEMAS) {
    this.sources = sources;
    this.schemas = schemas;
    this.cache = new Map();
  }

  async load(name) {
    if (this.cache.has(name)) return this.cache.get(name);
    const file = `data/${name}.json`;
    const source = this.sources[name];
    if (!source) throw new DataError(file, null, 'nie znaleziono pliku');

    let data;
    try {
      data = await source();
    } catch (err) {
      throw new DataError(file, null, `nie udało się wczytać (${err.message})`);
    }
    if (data === null || typeof data !== 'object') {
      throw new DataError(file, null, 'oczekiwano obiektu JSON');
    }
    for (const field of this.schemas[name] ?? []) {
      if (getPath(data, field) === undefined)
        throw new DataError(file, field, 'brak wymaganego pola');
    }
    this.cache.set(name, data);
    return data;
  }

  async loadAll(names = Object.keys(this.schemas)) {
    const entries = await Promise.all(names.map(async (n) => [n, await this.load(n)]));
    return Object.fromEntries(entries);
  }
}
