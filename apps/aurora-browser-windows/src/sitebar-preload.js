'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('siteBar', {
  act: action => ipcRenderer.send('bar:action', action),
  onState: fn => ipcRenderer.on('state', (_e, s) => fn(s)),
});
