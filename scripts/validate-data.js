// Walidacja plików data/*.json względem DATA_SCHEMAS.
import { readFileSync, readdirSync } from 'node:fs';
import { DataLoader } from '../src/core/DataLoader.js';
import { DATA_SCHEMAS } from '../src/core/config.js';

const dir = new URL('../data/', import.meta.url);
const sources = Object.fromEntries(
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => [
      f.replace('.json', ''),
      async () => JSON.parse(readFileSync(new URL(f, dir), 'utf8')),
    ]),
);

try {
  await new DataLoader(sources).loadAll(Object.keys(DATA_SCHEMAS));
  console.log('Dane poprawne.');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
