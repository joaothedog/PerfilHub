'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hub', {
  call: (method, arg) => ipcRenderer.invoke('call', method, arg),
  onState: (callback) => { ipcRenderer.on('state', (_event, state) => callback(state)); },
});
