'use strict';
const { app } = require('electron');

// Same name (and so the same settings folder) whether run from source or packaged.
app.setName('ems-island');

// Always-on-top is only reliable for X11 windows, so on Linux the app always
// runs through XWayland/X11. If it was started without the flag, start again with it.
// (Electron picks Wayland by itself on a Wayland session, so check the value,
// not just whether the switch exists; the argv check rules out a restart loop.)
const X11_FLAG = '--ozone-platform=x11';
const needsX11 =
  process.platform === 'linux' && app.commandLine.getSwitchValue('ozone-platform') !== 'x11' && !process.argv.includes(X11_FLAG);

if (needsX11) {
  const args = process.argv.slice(1).concat(X11_FLAG);
  // Inside an AppImage the binary sits on a mount that disappears with this
  // process, so the AppImage file itself has to be started again.
  app.relaunch(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE, args } : { args });
  app.exit(0);
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  require('./app').run();
}
