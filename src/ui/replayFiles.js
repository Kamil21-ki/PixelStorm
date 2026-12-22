import { downloadFile, pickTextFile } from '../core/saveFile.js';
import {
  checkReplay,
  parseReplay,
  replayFileName,
  serializeReplay,
} from '../systems/replayFile.js';

export const exportReplay = (replay) =>
  downloadFile(replayFileName(replay), serializeReplay(replay), 'application/json');

// Wybór pliku i sprawdzenie, czy da się go odtworzyć.
// -> null (anulowano) | { ok: true, replay, dataChanged } | { ok: false, reason }
export async function importReplay({ data, map, createBus }) {
  const file = await pickTextFile('.json', data.balance.replay.maxFileBytes);
  if (!file) return null;
  if (file.text === null) return { ok: false, reason: 'plik jest zbyt duży' };
  const parsed = parseReplay(file.text, { data });
  if (!parsed.ok) return parsed;
  const reason = checkReplay({ replay: parsed.replay, data, map, createBus });
  return reason ? { ok: false, reason } : parsed;
}
