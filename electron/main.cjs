const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const DEV_URL = 'http://localhost:5173';
const WINDOW = { width: 1280, height: 720 };

function createWindow() {
  const win = new BrowserWindow({
    ...WINDOW,
    backgroundColor: '#0b0f1a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (app.isPackaged) win.loadFile(path.join(__dirname, '../dist/index.html'));
  else win.loadURL(DEV_URL);
}

// Zapis kampanii: plik w katalogu danych użytkownika (zapis atomowy: plik tymczasowy + rename).
const SAVE_FILE = 'campaign.json';
const MAX_SAVE_BYTES = 1_000_000;
const savePath = (name = SAVE_FILE) => path.join(app.getPath('userData'), name);

function checkText(text) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_BYTES)
    throw new Error('niepoprawny zapis');
}

function registerSaveHandlers() {
  ipcMain.handle('save:read', async () => {
    try {
      return await fs.readFile(savePath(), 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  });
  ipcMain.handle('save:write', async (_event, text) => {
    checkText(text);
    const target = savePath();
    const tmp = `${target}.tmp`;
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(tmp, text, 'utf8');
    await fs.copyFile(target, `${target}.bak`).catch(() => {}); // kopia poprzedniego zapisu
    await fs.rename(tmp, target);
  });
  // Odrzucony (uszkodzony / nowszy) zapis zostaje obok pod własną nazwą.
  ipcMain.handle('save:quarantine', async (_event, text) => {
    checkText(text);
    await fs.writeFile(savePath(`campaign.rejected-${Date.now()}.json`), text, 'utf8');
    await fs.rm(savePath()).catch(() => {});
  });
}

app.whenReady().then(() => {
  registerSaveHandlers();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
