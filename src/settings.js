'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  visible: true,
  edge: 'right', // 'left' | 'right'
  displayId: null, // null = primary display
  position: 0.5, // 0..1 along the edge (centre of the pill)
  opacity: 0.95, // opacity of the collapsed pill
  expandOn: 'hover', // 'hover' | 'click'
  startOnLogin: false,
  source: 'live', // 'live' | 'mock'
  // Attendance actions the app may send to the EMS itself. Anything not set to
  // true opens the EMS page instead, so nothing is changed without the real page.
  // Only editable here in the settings file, on purpose.
  directActions: { startBreak: false, endBreak: false, checkOut: false },
};

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function sanitize(raw) {
  const s = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
  s.visible = s.visible !== false;
  s.edge = s.edge === 'left' ? 'left' : 'right';
  s.displayId = Number.isFinite(s.displayId) ? s.displayId : null;
  s.position = clamp(Number(s.position) || 0, 0, 1);
  s.opacity = clamp(Number(s.opacity) || DEFAULTS.opacity, 0.3, 1);
  s.expandOn = s.expandOn === 'click' ? 'click' : 'hover';
  s.startOnLogin = s.startOnLogin === true;
  s.source = s.source === 'mock' ? 'mock' : 'live';
  const d = raw && typeof raw.directActions === 'object' && raw.directActions ? raw.directActions : {};
  s.directActions = {
    startBreak: d.startBreak === true,
    endBreak: d.endBreak === true,
    checkOut: d.checkOut === true,
  };
  return s;
}

function create(dir) {
  const file = path.join(dir, 'settings.json');
  let current;
  try {
    current = sanitize(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    current = sanitize({});
  }
  return {
    file,
    get: () => current,
    set(patch) {
      // directActions can't be changed from the UI
      const { directActions, ...rest } = patch || {};
      current = sanitize({ ...current, ...rest, directActions: current.directActions });
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(current, null, 2));
      } catch (err) {
        console.error('Could not save settings:', err.message);
      }
      return current;
    },
  };
}

module.exports = { create, DEFAULTS };
