'use strict';
const fs = require('fs');
const path = require('path');

// Bump when a release should migrate existing settings.json once.
const SETTINGS_VERSION = 2;

const DEFAULTS = {
  settingsVersion: SETTINGS_VERSION,
  visible: true,
  edge: 'right', // 'left' | 'right'
  displayId: null, // null = primary display
  position: 0.5, // 0..1 along the edge (centre of the pill)
  opacity: 0.95, // opacity of the collapsed pill
  expandOn: 'hover', // 'hover' | 'click'
  startOnLogin: false,
  source: 'live', // 'live' | 'mock'
  theme: 'dark', // 'dark' | 'light' | 'system'
  reminders: true, // wellness nudges while the island is collapsed
  // Attendance actions the app may send to the EMS itself. Anything not set to
  // true opens the EMS page instead. Editable only in this file, on purpose.
  directActions: { startBreak: true, endBreak: true, checkOut: true },
};

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function migrate(raw) {
  const data = raw && typeof raw === 'object' ? { ...raw } : {};
  const from = Number.isFinite(data.settingsVersion) ? data.settingsVersion : 1;
  if (from < 2) {
    // Older builds left island actions off (open EMS page). Turn them on once.
    data.directActions = { startBreak: true, endBreak: true, checkOut: true };
  }
  data.settingsVersion = SETTINGS_VERSION;
  return data;
}

function sanitize(raw) {
  const migrated = migrate(raw);
  const s = { ...DEFAULTS, ...migrated };
  s.settingsVersion = SETTINGS_VERSION;
  s.visible = s.visible !== false;
  s.edge = s.edge === 'left' ? 'left' : 'right';
  s.displayId = Number.isFinite(s.displayId) ? s.displayId : null;
  s.position = clamp(Number(s.position) || 0, 0, 1);
  s.opacity = clamp(Number(s.opacity) || DEFAULTS.opacity, 0.3, 1);
  s.expandOn = s.expandOn === 'click' ? 'click' : 'hover';
  s.startOnLogin = s.startOnLogin === true;
  s.source = s.source === 'mock' ? 'mock' : 'live';
  s.theme = s.theme === 'light' || s.theme === 'system' ? s.theme : 'dark';
  s.reminders = s.reminders !== false;
  const d = migrated.directActions && typeof migrated.directActions === 'object' ? migrated.directActions : {};
  s.directActions = {
    startBreak: d.startBreak === true,
    endBreak: d.endBreak === true,
    checkOut: d.checkOut === true,
  };
  return s;
}

function write(file, dir, current) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(current, null, 2));
  } catch (err) {
    console.error('Could not save settings:', err.message);
  }
}

function create(dir) {
  const file = path.join(dir, 'settings.json');
  let raw = null;
  let hadFile = false;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    hadFile = true;
  } catch {
    raw = {};
  }
  const beforeVersion = hadFile && Number.isFinite(raw.settingsVersion) ? raw.settingsVersion : hadFile ? 1 : SETTINGS_VERSION;
  let current = sanitize(raw);
  // Persist migration (and first-run defaults) so the next launch keeps them.
  if (!hadFile || beforeVersion < SETTINGS_VERSION) write(file, dir, current);

  return {
    file,
    get: () => current,
    set(patch) {
      // directActions can't be changed from the UI
      const { directActions, ...rest } = patch || {};
      current = sanitize({ ...current, ...rest, directActions: current.directActions });
      write(file, dir, current);
      return current;
    },
  };
}

module.exports = { create, DEFAULTS, SETTINGS_VERSION };
