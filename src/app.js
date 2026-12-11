'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, session, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const settingsStore = require('./settings');
const { LiveProvider, BASE, DASHBOARD_URL, LOGIN_URL, PARTITION } = require('./ems');
const { MockProvider } = require('./mock');
const { trayImage } = require('./trayIcon');
const updater = require('./updater');

// Geometry of the island window (CSS pixels). The window is always the size of
// the expanded panel; a window shape cuts it down to the pill when collapsed,
// so clicks outside the pill go to whatever is underneath.
const L = { pillW: 40, pillH: 168, panelW: 296, margin: 6, pad: 10, winH: 500 };
L.winW = L.panelW + L.margin + L.pad;

// Linux cuts the window down with an X11 shape. macOS has no window shapes, so
// there (and on Windows) the window ignores the mouse and only forwards movement,
// and the page switches that off while the pointer is over the island.
const USE_SHAPE = process.platform === 'linux';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const ACTIONS = ['checkIn', 'startBreak', 'endBreak', 'checkOut'];
const webPreferences = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
};

let store;
let island = null;
let settingsWin = null;
let loginWin = null;
let emsWin = null;
let confettiWin = null;
let tray = null;
let provider = null;
let status = { source: 'live', state: 'loading' };
let layout = null;
let trayKey = '';
// While dragging the island, follow the pointer without writing settings every move.
let livePosition = null;

const settings = () => store.get();
const sourceName = () => (process.env.EMS_ISLAND_SOURCE === 'mock' ? 'mock' : settings().source);
const emsSession = () => session.fromPartition(PARTITION);
const edgePosition = () => (livePosition != null ? livePosition : settings().position);

function resolvedTheme() {
  const pref = settings().theme;
  if (pref === 'light') return 'light';
  if (pref === 'dark') return 'dark';
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function settingsChrome() {
  return resolvedTheme() === 'light' ? '#f7f4fb' : '#0f1115';
}

// ---- island window --------------------------------------------------------

function targetDisplay() {
  const id = settings().displayId;
  return screen.getAllDisplays().find((d) => d.id === id) || screen.getPrimaryDisplay();
}

function positionFromScreenY(screenY) {
  const wa = targetDisplay().workArea;
  if (!(wa.height > 0)) return 0.5;
  return clamp((Number(screenY) - wa.y) / wa.height, 0, 1);
}

function placeIsland() {
  if (!island || island.isDestroyed()) return;
  const s = settings();
  const wa = targetDisplay().workArea;
  const half = L.pillH / 2 + 8;
  const centerY = clamp(wa.y + edgePosition() * wa.height, wa.y + half, wa.y + wa.height - half);
  const x = s.edge === 'left' ? wa.x : wa.x + wa.width - L.winW;
  const y = clamp(Math.round(centerY - L.winH / 2), wa.y, Math.max(wa.y, wa.y + wa.height - L.winH));
  const winH = Math.min(L.winH, wa.height);
  island.setBounds({ x, y, width: L.winW, height: winH });

  layout = {
    ...L,
    winH,
    edge: s.edge,
    anchorY: Math.round(centerY - y),
    restOpacity: s.opacity,
    expandOn: s.expandOn,
    theme: resolvedTheme(),
    reminders: s.reminders !== false,
    hitTest: USE_SHAPE ? 'shape' : 'forward',
  };
  // Until the page reports its own shape, only the pill area takes the mouse.
  setShape({
    x: s.edge === 'left' ? 0 : L.winW - (L.pillW + L.margin + L.pad),
    y: layout.anchorY - L.pillH / 2 - L.pad,
    width: L.pillW + L.margin + L.pad,
    height: L.pillH + 2 * L.pad,
  });
  island.webContents.send('island:layout', layout);
}

function setShape(rect) {
  if (!USE_SHAPE || !island || island.isDestroyed() || !rect) return;
  const [winW, winH] = island.getSize();
  const x = clamp(Math.floor(Number(rect.x) || 0), 0, winW - 1);
  const y = clamp(Math.floor(Number(rect.y) || 0), 0, winH - 1);
  const width = clamp(Math.ceil(Number(rect.width) || 1), 1, winW - x);
  const height = clamp(Math.ceil(Number(rect.height) || 1), 1, winH - y);
  island.setShape([{ x, y, width, height }]);
}

function createIsland() {
  island = new BrowserWindow({
    width: L.winW,
    height: L.winH,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    title: 'EMS Island',
    webPreferences,
  });
  island.setAlwaysOnTop(true, 'screen-saver');
  island.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (!USE_SHAPE) island.setIgnoreMouseEvents(true, { forward: true });
  island.loadFile(path.join(__dirname, 'renderer', 'island.html'));
  island.once('ready-to-show', () => {
    placeIsland();
    if (settings().visible) island.showInactive();
  });
  island.on('closed', () => {
    island = null;
  });
}

function sendStatus() {
  if (island && !island.isDestroyed()) island.webContents.send('island:status', status);
  refreshTray();
}

// ---- data source ----------------------------------------------------------

function useSource() {
  if (provider) {
    provider.removeAllListeners();
    provider.stop();
  }
  if (sourceName() === 'mock') {
    provider = new MockProvider(process.env.EMS_ISLAND_MOCK_STATE);
  } else {
    provider = new LiveProvider(emsSession(), () => settings().directActions);
    provider.on('open-page', () => openEms());
  }
  provider.on('status', (s) => {
    status = s;
    sendStatus();
  });
  provider.start();
}

// ---- EMS windows (the app's own session; the password never passes through the app) ----

function cleanUserAgent() {
  // Google refuses sign-in from user agents that announce an embedded app.
  const ses = emsSession();
  // Keep only the standard browser tokens (drops "Electron/x" and the app's own name).
  const ua = ses.getUserAgent().replace(/ (?!(?:AppleWebKit|Chrome|Safari)\/)[^\s/()]+\/\S+/g, '');
  ses.setUserAgent(ua);
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
}

function emsWindow(url, opts) {
  const win = new BrowserWindow({
    width: 1100,
    height: 780,
    autoHideMenuBar: true,
    title: 'EMS',
    ...opts,
    webPreferences: { partition: PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https:\/\//.test(target)) win.loadURL(target);
    return { action: 'deny' };
  });
  win.loadURL(url);
  return win;
}

function openLogin() {
  if (loginWin && !loginWin.isDestroyed()) return loginWin.focus();
  loginWin = emsWindow(LOGIN_URL, { width: 520, height: 760, title: 'Sign in to EMS' });
  const check = (_e, url) => {
    let u;
    try {
      u = new URL(url);
    } catch {
      return;
    }
    const inside = u.origin === BASE && !u.pathname.startsWith('/accounts/') && !u.pathname.startsWith('/integrations/');
    if (inside && loginWin && !loginWin.isDestroyed()) loginWin.close();
  };
  loginWin.webContents.on('did-navigate', check);
  loginWin.on('closed', () => {
    loginWin = null;
    if (provider) provider.refresh();
  });
}

function openEms() {
  if (emsWin && !emsWin.isDestroyed()) {
    emsWin.show();
    return emsWin.focus();
  }
  emsWin = emsWindow(DASHBOARD_URL, {});
  emsWin.on('closed', () => {
    emsWin = null;
    if (provider) provider.refresh();
  });
}

// ---- settings ---------------------------------------------------------------

function displayList() {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    label: `${d.label || `Screen ${i + 1}`} (${d.size.width}×${d.size.height})${d.id === primary ? ', primary' : ''}`,
  }));
}

const settingsPayload = () => ({
  settings: settings(),
  displays: displayList(),
  sourceLocked: process.env.EMS_ISLAND_SOURCE === 'mock',
  resolvedTheme: resolvedTheme(),
});

function applySettings(patch) {
  const before = settings();
  const after = store.set(patch);
  if (after.startOnLogin !== before.startOnLogin) syncAutostart(after.startOnLogin);
  if (after.source !== before.source) useSource();
  if (island && !island.isDestroyed()) {
    if (after.visible && !island.isVisible()) island.showInactive();
    if (!after.visible && island.isVisible()) island.hide();
  }
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.setBackgroundColor(settingsChrome());
  placeIsland();
  trayKey = '';
  refreshTray();
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('settings:changed', settingsPayload());
  return settingsPayload();
}

function syncAutostart(enabled) {
  if (process.platform !== 'linux') {
    app.setLoginItemSettings({ openAtLogin: enabled });
    return;
  }
  const dir = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart');
  const file = path.join(dir, 'ems-island.desktop');
  try {
    if (!enabled) return fs.rmSync(file, { force: true });
    // An AppImage's own binary path is temporary; the AppImage file is the thing to start.
    const exe = process.env.APPIMAGE || process.execPath;
    const target = app.isPackaged ? `"${exe}"` : `"${exe}" "${app.getAppPath()}"`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      file,
      ['[Desktop Entry]', 'Type=Application', 'Name=EMS Island', 'Comment=Attendance island docked to the screen edge', `Exec=${target} --ozone-platform=x11`, 'Terminal=false', 'X-GNOME-Autostart-enabled=true', ''].join('\n')
    );
  } catch (err) {
    console.error('Could not update autostart:', err.message);
  }
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) return settingsWin.focus();
  settingsWin = new BrowserWindow({
    width: 400,
    height: 720,
    useContentSize: true,
    resizable: false,
    maximizable: false,
    autoHideMenuBar: true,
    title: 'EMS Island settings',
    backgroundColor: settingsChrome(),
    webPreferences,
  });
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  settingsWin.on('closed', () => {
    settingsWin = null;
  });
}

// Full-screen confetti when the day's hour target is reached (click-through overlay).
function openConfetti() {
  if (confettiWin && !confettiWin.isDestroyed()) return;
  const bounds = targetDisplay().bounds;
  confettiWin = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    title: 'EMS Island',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  confettiWin.setIgnoreMouseEvents(true);
  confettiWin.setAlwaysOnTop(true, 'screen-saver');
  confettiWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  confettiWin.loadFile(path.join(__dirname, 'renderer', 'confetti.html'));
  confettiWin.once('ready-to-show', () => confettiWin.showInactive());
  confettiWin.on('closed', () => {
    confettiWin = null;
  });
  setTimeout(() => {
    if (confettiWin && !confettiWin.isDestroyed()) confettiWin.close();
  }, 5200);
}

// ---- tray -------------------------------------------------------------------

function workedNow() {
  if (status.workedAtSync == null) return 0;
  const running = status.state === 'working' ? (Date.now() - status.syncedAt) / 1000 : 0;
  return status.workedAtSync + Math.max(0, running);
}

function summary() {
  const worked = workedNow();
  const h = Math.floor(worked / 3600);
  const m = String(Math.floor((worked % 3600) / 60)).padStart(2, '0');
  const of = Math.round((status.targetSeconds || 8 * 3600) / 3600);
  switch (status.state) {
    case 'working':
      return `Working · ${h}h ${m}m of ${of}h`;
    case 'break':
      return `On break · ${h}h ${m}m worked`;
    case 'done':
      return `Checked out · ${h}h ${m}m`;
    case 'out':
      return 'Not checked in';
    case 'signed_out':
      return 'Signed out of the EMS';
    case 'error':
      return "Can't reach the EMS";
    default:
      return 'Loading…';
  }
}

function refreshTray() {
  if (!tray) return;
  const s = settings();
  const progress = clamp(workedNow() / (status.targetSeconds || 8 * 3600), 0, 1);
  const text = summary();
  const upd = updater.getStatus();
  const updKey = `${upd.state}:${upd.version || ''}:${Math.round(upd.percent || 0)}`;
  const key = [text, status.state, Math.round(progress * 20), sourceName(), updKey].join('|');
  if (key === trayKey) return;
  trayKey = key;

  tray.setImage(trayImage(status.state, progress));
  tray.setToolTip(upd.state === 'ready' ? `EMS Island: update ${upd.version} ready` : `EMS Island: ${text}`);
  const radio = (label, checked, patch) => ({ label, type: 'radio', checked, click: () => applySettings(patch) });
  const template = [
    { label: sourceName() === 'mock' ? `${text} (demo data)` : text, enabled: false },
    { type: 'separator' },
    { label: 'Show island', type: 'checkbox', checked: s.visible, click: (item) => applySettings({ visible: item.checked }) },
    { label: 'Edge', submenu: [radio('Left', s.edge === 'left', { edge: 'left' }), radio('Right', s.edge === 'right', { edge: 'right' })] },
    {
      label: 'Screen',
      submenu: displayList().map((d) => radio(d.label, d.id === targetDisplay().id, { displayId: d.id })),
    },
    {
      label: 'Expand on',
      submenu: [radio('Hover', s.expandOn === 'hover', { expandOn: 'hover' }), radio('Click', s.expandOn === 'click', { expandOn: 'click' })],
    },
    { label: 'Settings…', click: openSettings },
    { type: 'separator' },
    { label: 'Refresh now', click: () => provider && provider.refresh() },
    { label: 'Open EMS dashboard', click: openEms },
  ];
  if (status.state === 'signed_out') template.push({ label: 'Sign in…', click: openLogin });
  if (upd.state === 'downloading') {
    const pct = upd.percent != null ? ` (${Math.round(upd.percent)}%)` : '';
    template.push({ type: 'separator' }, { label: `Downloading update${pct}…`, enabled: false });
  } else if (upd.state === 'ready') {
    template.push({ type: 'separator' }, { label: `Restart to update to ${upd.version}`, click: () => updater.quitAndInstall() });
  }
  template.push({ type: 'separator' }, { label: 'Quit', click: () => app.quit() });
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

// ---- wiring -------------------------------------------------------------------

function registerIpc() {
  ipcMain.on('island:ready', () => {
    placeIsland();
    sendStatus();
    debugShots();
  });
  ipcMain.on('island:set-shape', (e, rect) => {
    if (island && e.sender === island.webContents) setShape(rect);
  });
  ipcMain.on('island:ignore-mouse', (e, ignore) => {
    if (USE_SHAPE || !island || e.sender !== island.webContents) return;
    if (ignore) island.setIgnoreMouseEvents(true, { forward: true });
    else island.setIgnoreMouseEvents(false);
  });
  ipcMain.handle('island:action', async (e, name) => {
    if (!island || e.sender !== island.webContents || !ACTIONS.includes(name)) return { ok: false, message: 'Unknown action.' };
    return provider.action(name);
  });
  ipcMain.on('island:sign-in', openLogin);
  ipcMain.on('island:refresh', () => provider && provider.refresh());
  ipcMain.on('island:open-dashboard', openEms);
  ipcMain.on('island:open-settings', openSettings);
  ipcMain.on('island:celebrate', (e) => {
    if (!island || e.sender !== island.webContents) return;
    openConfetti();
  });
  ipcMain.on('island:drag', (e, screenY) => {
    if (!island || e.sender !== island.webContents) return;
    livePosition = positionFromScreenY(screenY);
    placeIsland();
  });
  ipcMain.on('island:drag-end', (e) => {
    if (!island || e.sender !== island.webContents) return;
    const position = edgePosition();
    livePosition = null;
    applySettings({ position });
  });
  ipcMain.handle('settings:get', () => settingsPayload());
  ipcMain.handle('settings:set', (_e, patch) => applySettings(patch));
}

// Development aid: EMS_ISLAND_SHOT_DIR=/some/dir saves a picture of the island
// collapsed and expanded, so the layout can be checked without a screen grab.
let shotsTaken = false;
function debugShots() {
  const dir = process.env.EMS_ISLAND_SHOT_DIR;
  if (!dir || shotsTaken) return;
  shotsTaken = true;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const save = async (name) => fs.writeFileSync(path.join(dir, name), (await island.webContents.capturePage()).toPNG());
  (async () => {
    await wait(Number(process.env.EMS_ISLAND_SHOT_DELAY) || 1200);
    await save('collapsed.png');
    island.webContents.send('island:force-expand', true);
    await wait(900);
    await save('expanded.png');
    if (process.env.EMS_ISLAND_SHOT_EXTRA === '1') {
      openSettings();
      await wait(1500);
      fs.writeFileSync(path.join(dir, 'settings.png'), (await settingsWin.webContents.capturePage()).toPNG());
      applySettings({ edge: 'left', expandOn: 'click', position: 0.05 });
      await wait(900);
      await save('left-expanded.png');
      island.webContents.send('island:force-expand', false);
      await wait(800);
      await save('left-collapsed.png');
    }
    console.log('shots saved', JSON.stringify(island.getBounds()));
    if (process.env.EMS_ISLAND_SHOT_KEEP !== '1') {
      island.webContents.send('island:force-expand', false);
    }
  })().catch((err) => console.error('shots failed:', err.message));
}

function run() {
  app.on('second-instance', () => {
    if (island && !settings().visible) applySettings({ visible: true });
  });
  // A tray app: closing the settings or sign-in window must not quit it.
  app.on('window-all-closed', () => {});

  app.whenReady().then(() => {
    if (process.platform === 'darwin' && app.dock) app.dock.hide(); // menu-bar app, no Dock icon
    store = settingsStore.create(app.getPath('userData'));
    cleanUserAgent();
    registerIpc();
    createIsland();

    tray = new Tray(trayImage('loading', 0));
    // Windows opens a tray menu on right-click only; make left-click do the same.
    if (process.platform === 'win32') tray.on('click', () => tray.popUpContextMenu());
    refreshTray();
    setInterval(refreshTray, 30 * 1000);

    for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) {
      screen.on(ev, () => {
        placeIsland();
        trayKey = '';
        refreshTray();
      });
    }
    useSource();
    nativeTheme.on('updated', () => {
      if (settings().theme === 'system') {
        if (settingsWin && !settingsWin.isDestroyed()) settingsWin.setBackgroundColor(settingsChrome());
        placeIsland();
        if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('settings:changed', settingsPayload());
      }
    });
    updater.start({
      onChange: () => {
        trayKey = '';
        refreshTray();
      },
    });
  });
}

module.exports = { run };
