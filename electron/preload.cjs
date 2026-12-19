// Most main <-> renderer: flaga środowiska i zapis kampanii (plik w katalogu danych użytkownika).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexus', {
  isElectron: true,
  save: {
    read: () => ipcRenderer.invoke('save:read'),
    write: (text) => ipcRenderer.invoke('save:write', text),
    quarantine: (text) => ipcRenderer.invoke('save:quarantine', text),
  },
});
