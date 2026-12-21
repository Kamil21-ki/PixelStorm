// Most main <-> renderer: flagi środowiska, zapis kampanii i telemetria (pliki w katalogu danych użytkownika).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexus', {
  isElectron: true,
  // `--nexus-debug`: narzędzia balansu (F8) w spakowanej aplikacji.
  debug: process.argv.includes('--nexus-debug'),
  version: ipcRenderer.sendSync('app:version'),
  save: {
    read: () => ipcRenderer.invoke('save:read'),
    write: (text) => ipcRenderer.invoke('save:write', text),
    quarantine: (text) => ipcRenderer.invoke('save:quarantine', text),
  },
  telemetry: {
    write: (name, text) => ipcRenderer.invoke('telemetry:write', name, text),
  },
  // Raport awarii trafia do pliku logu (obok zapisu), żeby dało się go przesłać autorom.
  logCrash: (text) => ipcRenderer.invoke('crash:log', text),
});
