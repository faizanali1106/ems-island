'use strict';
const { nativeImage } = require('electron');

const COLORS = {
  working: [0x22, 0xc7, 0xdd],
  break: [0xf4, 0xb7, 0x40],
  done: [0x3d, 0xdc, 0x97],
  error: [0xff, 0x6b, 0x6b],
};
const IDLE = [0xc4, 0xc9, 0xd2];

// A small vertical pill, filled from the bottom by today's progress.
function trayImage(state, progress) {
  const size = 44; // drawn at 2x for a 22px tray slot
  const [r, g, b] = COLORS[state] || IDLE;
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const radius = 8;
  const top = 5 + radius;
  const bottom = size - 5 - radius;
  const fillFrom = size - 5 - Math.max(0, Math.min(1, progress || 0)) * (size - 10);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const ny = Math.min(bottom, Math.max(top, py));
      const dist = Math.hypot(px - cx, py - ny) - radius;
      const coverage = Math.min(1, Math.max(0, 0.5 - dist));
      if (coverage <= 0) continue;
      const strength = py >= fillFrom ? 1 : 0.38;
      const a = coverage * strength;
      const i = (y * size + x) * 4;
      // BGRA, premultiplied
      buf[i] = Math.round(b * a);
      buf[i + 1] = Math.round(g * a);
      buf[i + 2] = Math.round(r * a);
      buf[i + 3] = Math.round(255 * a);
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 2 });
}

module.exports = { trayImage };
