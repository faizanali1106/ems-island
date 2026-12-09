'use strict';
// Draws the app icon (build/icon.png, 1024x1024). Run with: npm run icon
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 1024;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const capsule = (x, y, cx, y0, y1, r) => Math.hypot(x - cx, y - clamp(y, y0 + r, y1 - r)) - r;
const roundRect = (x, y, inset, r) => {
  const half = SIZE / 2 - inset;
  const dx = Math.abs(x - SIZE / 2) - (half - r);
  const dy = Math.abs(y - SIZE / 2) - (half - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
};

// back to front: [signed distance, [r, g, b], opacity]
const layers = (x, y) => [
  [roundRect(x, y, 64, 210), [0x0c, 0x0d, 0x11], 1],
  [capsule(x, y, 512, 200, 824, 118), [0x1c, 0x1f, 0x28], 1],
  [capsule(x, y, 512, 396, 744, 17), [0x3a, 0x3f, 0x4c], 1],
  [capsule(x, y, 512, 560, 744, 17), [0x22, 0xc7, 0xdd], 1],
  [Math.hypot(x - 512, y - 306) - 40, [0x22, 0xc7, 0xdd], 1],
];

const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  const row = y * (SIZE * 4 + 1);
  raw[row] = 0; // filter: none
  for (let x = 0; x < SIZE; x++) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (const [dist, [lr, lg, lb], op] of layers(x + 0.5, y + 0.5)) {
      const cover = clamp(0.5 - dist, 0, 1) * op;
      if (cover <= 0) continue;
      const outA = cover + a * (1 - cover);
      r = (lr * cover + r * a * (1 - cover)) / outA;
      g = (lg * cover + g * a * (1 - cover)) / outA;
      b = (lb * cover + b * a * (1 - cover)) / outA;
      a = outA;
    }
    const i = row + 1 + x * 4;
    raw[i] = Math.round(r);
    raw[i + 1] = Math.round(g);
    raw[i + 2] = Math.round(b);
    raw[i + 3] = Math.round(a * 255);
  }
}

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body) >>> 0, body.length + 4);
  return out;
};
const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA

const file = path.join(__dirname, '..', 'build', 'icon.png');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(
  file,
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
);
console.log('wrote', file);
