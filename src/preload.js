const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  selectDirectory: () => ipcRenderer.invoke('select-directory'),
  scanSessions: (sessionsPath) => ipcRenderer.invoke('scan-sessions', sessionsPath)
});
