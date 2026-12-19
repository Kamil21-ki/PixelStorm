// Walidacja plików data/*.json względem DATA_SCHEMAS.
import { readFileSync, readdirSync } from 'node:fs';
import { DataLoader } from '../src/core/DataLoader.js';
import { DATA_SCHEMAS } from '../src/core/config.js';
import { validateFirefightConfig } from '../src/systems/FirefightLogic.js';
import { validateRescueConfig } from '../src/systems/RescueLogic.js';
import { validateVideoScanConfig } from '../src/systems/VideoScanLogic.js';
import { validateRadioData } from '../src/systems/radioTemplates.js';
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
  validateRadioData(data.radio);
  validateFirefightConfig(data.balance.minigames.types.firefight);
  validateVideoScanConfig(data.balance.minigames.types.videoscan);
  validateRescueConfig(data.balance.minigames.types.rescue, data.incidents.templates);
  console.log('Dane poprawne.');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
