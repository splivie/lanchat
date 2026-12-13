const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (cb) => ipcRenderer.on(ch, (e, v) => cb(v));

contextBridge.exposeInMainWorld('lan', {
  findServer: () => ipcRenderer.invoke('find-server'),
  forceHost: () => ipcRenderer.invoke('force-host'),
  info: () => ipcRenderer.invoke('info'),
  getConfig: () => ipcRenderer.invoke('get-config'),
  setConfig: (c) => ipcRenderer.invoke('set-config', c),
  win: (a) => ipcRenderer.send('win', a),
  notify: (n) => ipcRenderer.send('notify', n),
  getSources: () => ipcRenderer.invoke('get-sources'),
  selectSource: (id, audio) => ipcRenderer.invoke('select-source', id, audio),
  overlay: (s) => ipcRenderer.send('overlay', s),
  captureBind: () => ipcRenderer.invoke('capture-bind'),
  cancelCapture: () => ipcRenderer.invoke('cancel-capture'),
  setBind: (action, combo) => ipcRenderer.invoke('set-bind', action, combo),
  resetBinds: () => ipcRenderer.invoke('reset-binds'),
  storeAll: () => ipcRenderer.sendSync('store-all'),
  storeSet: (k, v) => ipcRenderer.send('store-set', k, v),
  hookAvailable: () => ipcRenderer.invoke('hook-available'),
  displays: () => ipcRenderer.invoke('displays'),
  onIdle: on('idle'),
  miniState: (st) => ipcRenderer.send('mini-state', st),
  miniAction: (a) => ipcRenderer.send('mini-action', a),
  onMiniState: on('mini-state'),
  onMiniAction: on('mini-action'),
  onMiniRequest: on('mini-request'),
  onPtt: on('ptt'),
  onHotkey: on('hotkey'),
  onMaximized: on('maximized'),
  onOverlayState: on('overlay-state'),
});
