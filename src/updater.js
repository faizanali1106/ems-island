'use strict';
const { app } = require('electron');

// Packaged builds check GitHub Releases for a newer version, download it, then
// offer "Restart to update" in the tray. Dev runs and unsupported installs skip it.

/** @type {{ state: string, version?: string, percent?: number, message?: string }} */
let status = { state: 'idle' };
let onChange = () => {};
/** @type {import('electron-updater').AppUpdater | null} */
let updater = null;

function getStatus() {
  return status;
}

function setStatus(patch) {
  status = { ...status, ...patch };
  onChange(status);
}

function canAutoUpdate() {
  if (!app.isPackaged) return false;
  // AppImage is the reliable Linux path (needs APPIMAGE). .deb can update via
  // pkexec but is awkward for a tray app, so we only auto-update AppImage there.
  if (process.platform === 'linux') return Boolean(process.env.APPIMAGE);
  return process.platform === 'win32' || process.platform === 'darwin';
}

/**
 * @param {{ onChange?: (s: typeof status) => void }} [opts]
 */
function start(opts) {
  onChange = opts && opts.onChange ? opts.onChange : () => {};
  if (!canAutoUpdate()) {
    if (app.isPackaged && process.platform === 'linux' && !process.env.APPIMAGE) {
      setStatus({ state: 'unsupported', message: 'Use the AppImage for automatic updates' });
    }
    return;
  }

  // Lazy require so unpackaged / unsupported starts stay free of updater noise.
  const { autoUpdater } = require('electron-updater');
  updater = autoUpdater;
  // Required by recent electron-updater: which headers (if any) to keep on
  // cross-origin hops. We send none of ours to other origins.
  autoUpdater.crossOriginHeaders = () => [];
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => setStatus({ state: 'checking' }));
  autoUpdater.on('update-available', (info) => {
    setStatus({ state: 'downloading', version: info.version, percent: 0 });
  });
  autoUpdater.on('update-not-available', () => setStatus({ state: 'idle' }));
  autoUpdater.on('download-progress', (p) => {
    setStatus({ state: 'downloading', version: status.version, percent: p.percent });
  });
  autoUpdater.on('update-downloaded', (info) => {
    setStatus({ state: 'ready', version: info.version });
  });
  autoUpdater.on('error', (err) => {
    console.error('Update check failed:', err && err.message ? err.message : err);
    setStatus({ state: 'error', message: (err && err.message) || 'Update failed' });
  });

  const check = () => {
    autoUpdater.checkForUpdates().catch((err) => {
      console.error('Update check failed:', err && err.message ? err.message : err);
    });
  };

  // Let the island and tray settle first.
  setTimeout(check, 10 * 1000);
  setInterval(check, 4 * 60 * 60 * 1000);
}

function quitAndInstall() {
  if (!updater || status.state !== 'ready') return;
  // isSilent=false, isForceRunAfter=true
  updater.quitAndInstall(false, true);
}

module.exports = { start, getStatus, quitAndInstall, canAutoUpdate };
