'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('novelDesktop', {
  isDesktop: true,
  setTheme: (theme) => ipcRenderer.send('set-theme', theme),
  version: process.versions.electron,
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  prefs: {
    load: () => ipcRenderer.sendSync('prefs-load'),
    save: (p) => { try { ipcRenderer.sendSync('prefs-save', p); } catch (e) { /* ignore */ } },
  },
  storage: {
    choose: () => ipcRenderer.invoke('storage:choose'),
    switchTo: (dir) => ipcRenderer.invoke('storage:switch', dir),
    openFolder: () => ipcRenderer.invoke('storage:open'),
  },
});
