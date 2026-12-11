'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ems', {
  // island
  ready: () => ipcRenderer.send('island:ready'),
  onLayout: (cb) => ipcRenderer.on('island:layout', (_e, layout) => cb(layout)),
  onStatus: (cb) => ipcRenderer.on('island:status', (_e, status) => cb(status)),
  onForceExpand: (cb) => ipcRenderer.on('island:force-expand', (_e, on) => cb(on)),
  setShape: (rect) => ipcRenderer.send('island:set-shape', rect),
  setIgnoreMouse: (ignore) => ipcRenderer.send('island:ignore-mouse', ignore),
  drag: (screenY) => ipcRenderer.send('island:drag', screenY),
  dragEnd: () => ipcRenderer.send('island:drag-end'),
  action: (name) => ipcRenderer.invoke('island:action', name),
  signIn: () => ipcRenderer.send('island:sign-in'),
  refresh: () => ipcRenderer.send('island:refresh'),
  openDashboard: () => ipcRenderer.send('island:open-dashboard'),
  openSettings: () => ipcRenderer.send('island:open-settings'),
  celebrate: () => ipcRenderer.send('island:celebrate'),
  // settings window
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  onSettings: (cb) => ipcRenderer.on('settings:changed', (_e, data) => cb(data)),
});
