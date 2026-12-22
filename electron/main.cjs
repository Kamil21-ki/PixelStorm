const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const DEV_URL = 'http://localhost:5173';
// Testy E2E (scripts/e2e.js): NEXUS_E2E=1 ładuje dist/, NEXUS_USERDATA izoluje zapis od prawdziwego.
const E2E = process.env.NEXUS_E2E === '1';
if (process.env.NEXUS_USERDATA) app.setPath('userData', process.env.NEXUS_USERDATA);
const WINDOW = E2E
  ? { width: Number(process.env.NEXUS_W ?? 1920), height: Number(process.env.NEXUS_H ?? 1080) }
  : { width: 1280, height: 720 };

function createWindow() {
  const win = new BrowserWindow({
    ...WINDOW,
    backgroundColor: '#0b0f1a',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../build/icon.png'),
    useContentSize: true,
    webPreferences: {
      backgroundThrottling: !E2E,
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (E2E) win.loadFile(path.join(__dirname, '../dist/index.html'), { query: { debug: '1' } });
  else if (app.isPackaged) win.loadFile(path.join(__dirname, '../dist/index.html'));
  else win.loadURL(DEV_URL);
}

// Zapisy: pliki w katalogu danych użytkownika (zapis atomowy: plik tymczasowy + rename).
// Trzy miejsca: kampania, dyżur w toku i tabele wyników; nazwę pliku wybiera lista, nie renderer.
const SAVE_FILES = { campaign: 'campaign.json', shift: 'shift.json', scores: 'scores.json' };
const MAX_SAVE_BYTES = 1_000_000;
const savePath = (name) => path.join(app.getPath('userData'), name);

function slotFile(slot = 'campaign') {
  const file = SAVE_FILES[slot];
  if (!file) throw new Error('nieznane miejsce zapisu');
  return file;
}

function checkText(text) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_BYTES)
    throw new Error('niepoprawny zapis');
}

function registerSaveHandlers() {
  ipcMain.handle('save:read', async (_event, slot) => {
    try {
      return await fs.readFile(savePath(slotFile(slot)), 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  });
  ipcMain.handle('save:write', async (_event, text, slot) => {
    checkText(text);
    const target = savePath(slotFile(slot));
    const tmp = `${target}.tmp`;
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(tmp, text, 'utf8');
    await fs.copyFile(target, `${target}.bak`).catch(() => {}); // kopia poprzedniego zapisu
    await fs.rename(tmp, target);
  });
  // Odrzucony (uszkodzony / nowszy) zapis zostaje obok pod własną nazwą.
  ipcMain.handle('save:quarantine', async (_event, text, slot) => {
    checkText(text);
    const file = slotFile(slot);
    const base = file.replace(/\.json$/, '');
    await fs.writeFile(savePath(`${base}.rejected-${Date.now()}.json`), text, 'utf8');
    await fs.rm(savePath(file)).catch(() => {});
  });
  ipcMain.handle('save:clear', async (_event, slot) => {
    const target = savePath(slotFile(slot));
    await fs.rm(target).catch(() => {});
    await fs.rm(`${target}.bak`).catch(() => {});
  });
  // "Wyjście" z menu głównego.
  ipcMain.handle('app:quit', () => app.quit());
}

// Telemetria dyżuru (CSV) i logi awarii: katalogi w danych użytkownika, z limitem liczby plików.
const TELEMETRY_DIR = 'telemetry';
const MAX_TELEMETRY_FILES = 40;
const MAX_LOG_BYTES = 200_000;
const TELEMETRY_NAME = /^[A-Za-z0-9-]+_[A-Za-z0-9-]+_(incidents|minigames)\.csv$/;

async function pruneOldFiles(dir, keep) {
  const names = (await fs.readdir(dir)).sort();
  for (const name of names.slice(0, Math.max(0, names.length - keep))) {
    await fs.rm(path.join(dir, name)).catch(() => {});
  }
}

function registerLogHandlers() {
  ipcMain.on('app:version', (event) => {
    event.returnValue = app.getVersion();
  });
  ipcMain.handle('telemetry:write', async (_event, name, text) => {
    if (typeof name !== 'string' || !TELEMETRY_NAME.test(name))
      throw new Error('niepoprawna nazwa');
    checkText(text);
    const dir = path.join(app.getPath('userData'), TELEMETRY_DIR);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), '\uFEFF' + text, 'utf8');
    await pruneOldFiles(dir, MAX_TELEMETRY_FILES);
  });
  ipcMain.handle('crash:log', async (_event, text) => {
    if (typeof text !== 'string') throw new Error('niepoprawny raport');
    await fs.appendFile(
      path.join(app.getPath('userData'), 'crash.log'),
      text.slice(0, MAX_LOG_BYTES) + '\n',
      'utf8',
    );
  });
}

app.whenReady().then(() => {
  registerSaveHandlers();
  registerLogHandlers();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
