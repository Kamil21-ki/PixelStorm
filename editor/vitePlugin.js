// Endpointy edytora w serwerze deweloperskim Vite (tylko `npm run editor`).
import { fileURLToPath } from 'node:url';
import { loadEditorData, saveShift } from './shiftStore.js';

const SHIFTS_DIR = fileURLToPath(new URL('../data/shifts/', import.meta.url));

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function shiftEditorPlugin() {
  return {
    name: 'nexus-shift-editor',
    configureServer(server) {
      server.middlewares.use('/__editor/data', async (req, res) => {
        try {
          send(res, 200, await loadEditorData(SHIFTS_DIR));
        } catch (err) {
          send(res, 500, { error: err.message });
        }
      });
      server.middlewares.use('/__editor/save', async (req, res) => {
        // Tylko JSON: obca strona nie wyśle takiego żądania bez zgody CORS.
        if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json'))
          return send(res, 415, { error: 'oczekiwano POST application/json' });
        try {
          const { shift, overwrite } = await readBody(req);
          const result = await saveShift(SHIFTS_DIR, shift, { overwrite });
          send(res, result.status, result);
        } catch (err) {
          send(res, 500, { error: err.message });
        }
      });
    },
  };
}
