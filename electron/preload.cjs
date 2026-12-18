// Most main <-> renderer; na razie tylko flaga środowiska.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('nexus', { isElectron: true });
