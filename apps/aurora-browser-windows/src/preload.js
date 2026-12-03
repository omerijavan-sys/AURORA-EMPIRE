'use strict';
const { contextBridge, ipcRenderer } = require('electron');
// Same shape as the bridge the Android app gives the page.
if (/^https?:$/.test(location.protocol)) {
  contextBridge.exposeInMainWorld('AuroraNative', {
    platform: 'windows',
    openSite: url => ipcRenderer.send('native:openSite', String(url)),
    adblockOn: () => ipcRenderer.sendSync('native:adblockOn'),
    setAdblock: on => ipcRenderer.send('native:setAdblock', !!on),
    adsBlocked: () => ipcRenderer.sendSync('native:adsBlocked'),
  });
}
