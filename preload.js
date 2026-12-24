'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('novelDesktop', {
  isDesktop: true,
  setTheme: (theme) => ipcRenderer.send('set-theme', theme),
  version: process.versions.electron,
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  storage: {
    choose: () => ipcRenderer.invoke('storage:choose'),
    switchTo: (dir) => ipcRenderer.invoke('storage:switch', dir),
    openFolder: () => ipcRenderer.invoke('storage:open'),
  },
});
