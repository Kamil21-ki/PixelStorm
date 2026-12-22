// Odczyt danych gry i zapis dyżurów na dysk (Node): serwer edytora i testy.
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import prettier from 'prettier';
import { loadGameData } from '../src/sim/nodeData.js';
import { buildShiftContext } from '../src/systems/shiftContext.js';
import { CityMap } from '../src/world/CityMap.js';
import { ID_PATTERN, checkShift, parseShift, serializeShift } from './model.js';

const MAP_FILE = new URL('../assets/maps/test-city.tmj', import.meta.url);

// { [nazwaPliku]: obiekt }; uszkodzone pliki trafiają do problems.
export function readShifts(dir) {
  const shifts = {};
  const problems = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    try {
      shifts[file.replace('.json', '')] = parseShift(readFileSync(join(dir, file), 'utf8'));
    } catch (err) {
      problems.push(`${file}: ${err.message}`);
    }
  }
  return { shifts, problems };
}

export async function loadEditorData(dir) {
  const { data } = await loadGameData();
  const mapJson = JSON.parse(readFileSync(MAP_FILE, 'utf8'));
  return { data, mapJson, ...readShifts(dir) };
}

// -> { status: 200, file } | { status: 409 } | { status: 422, issues }
export async function saveShift(dir, shift, { overwrite = false } = {}) {
  if (!ID_PATTERN.test(shift?.id ?? ''))
    return { status: 422, issues: [{ path: 'id', message: 'brak poprawnego identyfikatora' }] };
  const { data, mapJson, shifts } = await loadEditorData(dir);
  const ctx = buildShiftContext({ data, map: CityMap.fromTiled(mapJson) });
  const issues = checkShift(shift, shifts, ctx);
  if (issues.length) return { status: 422, issues };
  const path = join(dir, `${shift.id}.json`);
  if (existsSync(path) && !overwrite) return { status: 409 };
  // Ten sam styl co w repozytorium (npm run lint sprawdza JSON-y).
  const options = await prettier.resolveConfig(path);
  const text = await prettier.format(serializeShift(shift), { ...options, filepath: path });
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
  return { status: 200, file: `data/shifts/${shift.id}.json` };
}
