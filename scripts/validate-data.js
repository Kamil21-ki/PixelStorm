// Walidacja plików data/*.json względem DATA_SCHEMAS.
import { readFileSync, readdirSync } from 'node:fs';
import { DataLoader } from '../src/core/DataLoader.js';
import { DATA_SCHEMAS } from '../src/core/config.js';
import { validateTemplates } from '../src/entities/Incident.js';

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
  const data = await new DataLoader(sources).loadAll(Object.keys(DATA_SCHEMAS));
  validateTemplates(data.incidents);
  console.log('Dane poprawne.');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
