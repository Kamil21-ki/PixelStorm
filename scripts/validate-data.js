// Walidacja plików data/*.json względem DATA_SCHEMAS oraz data/shifts/*.json.
import { readFileSync, readdirSync } from 'node:fs';
import { DataLoader } from '../src/core/DataLoader.js';
import { DATA_SCHEMAS } from '../src/core/config.js';
import { validateFirefightConfig } from '../src/systems/FirefightLogic.js';
import { validateRescueConfig } from '../src/systems/RescueLogic.js';
import { validateVideoScanConfig } from '../src/systems/VideoScanLogic.js';
import { buildShiftContext } from '../src/systems/shiftContext.js';
import { validateRadioData } from '../src/systems/radioTemplates.js';
import { formatIssue, validateShifts } from '../src/systems/shiftValidation.js';
import { validateTutorial } from '../src/systems/TutorialSystem.js';
import { validateEndless } from '../src/systems/EndlessGenerator.js';
import { validateDrones } from '../src/systems/DroneSystem.js';
import { validateUpgrades } from '../src/systems/Upgrades.js';
import { validateTemplates } from '../src/entities/Incident.js';
import { validateResources } from '../src/systems/ResourceLogic.js';
import { validateZones } from '../src/world/zones.js';
import { validateMassEvents } from '../src/systems/MassEvents.js';
import { validateCivilianTraffic } from '../src/systems/CivilianLogic.js';
import { validateQuiz } from '../src/systems/Quiz.js';
import { validateRiskModel } from '../src/systems/RiskModel.js';
import { CityMap } from '../src/world/CityMap.js';

const dir = new URL('../data/', import.meta.url);
const sources = Object.fromEntries(
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => [
      f.replace('.json', ''),
      async () => JSON.parse(readFileSync(new URL(f, dir), 'utf8')),
    ]),
);

// Dyżury: błędy zbieramy ze wszystkich plików naraz (plik + ścieżka pola).
function checkShifts(data) {
  const shiftsDir = new URL('shifts/', dir);
  const shifts = {};
  const problems = [];
  for (const f of readdirSync(shiftsDir).filter((n) => n.endsWith('.json'))) {
    const name = f.replace('.json', '');
    try {
      shifts[name] = JSON.parse(readFileSync(new URL(f, shiftsDir), 'utf8'));
    } catch (err) {
      problems.push(`data/shifts/${f}: niepoprawny JSON (${err.message})`);
    }
  }
  const mapFile = new URL('../assets/maps/test-city.tmj', import.meta.url);
  const map = CityMap.fromTiled(JSON.parse(readFileSync(mapFile, 'utf8')), 'test-city.tmj');
  const ctx = buildShiftContext({ data, map });
  const attributeIds = Object.values(data.incidents.templates).flatMap((t) =>
    (t.hiddenAttributes ?? []).map((a) => a.id),
  );
  const depots = map.depots.map((d) => d.service);
  problems.push(
    ...validateQuiz(data.quiz, {
      types: Object.keys(data.incidents.types),
      count: data.balance.quiz.questionsPerShift,
    }),
  );
  problems.push(...validateDrones(data.drones, attributeIds, depots));
  problems.push(...validateEndless(data.balance.endless, data.incidents.templates));
  problems.push(...validateResources(data.vehicles, data.balance.resources));
  problems.push(...validateRiskModel(data.balance.riskModel));
  problems.push(...validateCivilianTraffic(data.balance.civilianTraffic));
  problems.push(...validateZones(data.zones, { templates: data.incidents.templates, map }));
  problems.push(
    ...validateMassEvents(data['mass-events'], { templates: data.incidents.templates, map }),
  );
  problems.push(...validateShifts(shifts, ctx).map(formatIssue));
  problems.push(
    ...validateUpgrades(data.upgrades, {
      vehicleIds: Object.keys(data.vehicles),
      slotIds: ctx.cameraSlotIds,
      baseSlotIds: Object.values(shifts).flatMap((s) => s.start?.cameras ?? []),
    }),
  );
  problems.push(
    ...validateTutorial(data.tutorial, { shiftIds: Object.values(shifts).map((s) => s.id) }),
  );
  if (Object.keys(shifts).length === 0) problems.push('data/shifts: brak plików dyżurów');
  return problems;
}

try {
  const data = await new DataLoader(sources).loadAll(Object.keys(DATA_SCHEMAS));
  validateTemplates(data.incidents);
  validateRadioData(data.radio);
  validateFirefightConfig(data.balance.minigames.types.firefight);
  validateVideoScanConfig(data.balance.minigames.types.videoscan);
  validateRescueConfig(data.balance.minigames.types.rescue, data.incidents.templates);
  const problems = checkShifts(data);
  if (problems.length) {
    console.error(`Błędy w dyżurach (${problems.length}):\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log('Dane poprawne.');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
