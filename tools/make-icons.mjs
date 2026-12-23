// Draws the app icons as PNG files. Run: node tools/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buffer) => {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
function encodePng(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
const smooth = (edge, width, value) => Math.min(1, Math.max(0, (edge - value) / width + 0.5));
const CYAN = [62, 232, 255];
const VIOLET = [185, 107, 255];
const ORANGE = [255, 90, 42];

// Signed distance to a rounded rectangle centred at (cx, cy).
function roundedBox(x, y, cx, cy, halfWidth, halfHeight, radius) {
  const dx = Math.abs(x - cx) - halfWidth + radius;
  const dy = Math.abs(y - cy) - halfHeight + radius;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;
}

function drawIcon(size, contentScale) {
  const pixels = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = ((px + 0.5) / size - 0.5) / contentScale;
      const y = ((py + 0.5) / size - 0.5) / contentScale;
      const pixelWidth = 1 / size / contentScale;
      const radius = Math.hypot(x, y);
      let color = mix([12, 16, 26], [5, 6, 10], Math.min(1, radius * 1.6));

      // Gradient ring with glow.
      const angle = (Math.atan2(y, x) + Math.PI) / (2 * Math.PI);
      const ringColor = angle < 0.5 ? mix(CYAN, VIOLET, angle * 2) : mix(VIOLET, CYAN, (angle - 0.5) * 2);
      const ringDistance = Math.abs(radius - 0.36);
      color = mix(color, ringColor, Math.exp(-ringDistance * 22) * 0.35);
      color = mix(color, ringColor, smooth(0.035, pixelWidth, ringDistance));

      // Dumbbell.
      const dumbbell = Math.min(
        roundedBox(x, y, 0, 0, 0.13, 0.025, 0.02),
        roundedBox(x, y, -0.15, 0, 0.035, 0.12, 0.025),
        roundedBox(x, y, 0.15, 0, 0.035, 0.12, 0.025),
        roundedBox(x, y, -0.215, 0, 0.022, 0.075, 0.015),
        roundedBox(x, y, 0.215, 0, 0.022, 0.075, 0.015),
      );
      color = mix(color, ORANGE, Math.exp(-Math.max(0, dumbbell) * 30) * 0.4);
      color = mix(color, mix(ORANGE, [255, 176, 58], 0.5 - y * 2), smooth(0, pixelWidth, dumbbell));

      pixels.set([...color.map(Math.round), 255], (py * size + px) * 4);
    }
  }
  return encodePng(size, pixels);
}

const directory = new URL('../icons/', import.meta.url);
mkdirSync(directory, { recursive: true });
writeFileSync(new URL('icon-192.png', directory), drawIcon(192, 1));
writeFileSync(new URL('icon-512.png', directory), drawIcon(512, 1));
writeFileSync(new URL('icon-maskable-512.png', directory), drawIcon(512, 0.78));
