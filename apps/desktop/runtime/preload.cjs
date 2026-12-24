const { contextBridge, ipcRenderer } = require('electron');
const invoke = (name, ...args) => ipcRenderer.invoke(`udm:${name}`, ...args);
contextBridge.exposeInMainWorld(
  'udm',
  Object.freeze({
    pair: (code) => invoke('pair', code),
    list: () => invoke('list'),
    inspect: (url) => invoke('inspect', url),
    download: (id, option) => invoke('download', id, option),
    control: (id, action, version) => invoke('control', id, action, version),
    save: (id) => invoke('save', id),
    abortSave: () => invoke('abortSave'),
    logout: () => invoke('logout'),
  }),
);
