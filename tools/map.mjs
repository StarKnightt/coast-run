// Draws the land and the road from straight above, without a browser.   node tools/map.mjs x0 z0 x1 z1 metresPerPixel out.png
import { execFileSync } from 'node:child_process';
import { groundHeight, shoreZ } from '../src/world/land.js';
import { nearest, roadAt, ROAD_LENGTH, AT } from '../src/road/path.js';

const [x0, z0, x1, z1, m] = process.argv.slice(2, 7).map(Number), out = process.argv[7];
const w = Math.round((x1 - x0) / m) & ~1, h = Math.round((z1 - z0) / m) & ~1, px = Buffer.alloc(w * h * 3), H = new Float32Array(w * h);
const t = Date.now();
for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) H[j * w + i] = groundHeight(x0 + (i + 0.5) * m, z0 + (j + 0.5) * m);
console.log(`${((Date.now() - t) / (w * h) * 1000).toFixed(1)} us a point`);
for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
  const y = H[j * w + i], a = H[j * w + Math.min(w - 1, i + 1)], b = H[Math.min(h - 1, j + 1) * w + i], k = (j * w + i) * 3;
  const light = Math.max(0.15, Math.min(1.6, 1 + (y - a) / m * 0.35 - (y - b) / m * 0.35)), c = y < 0 ? [30, 60, 90] : [60 + y * 1.1, 80 + y * 0.9, 50 + y * 0.8];
  const contour = y > 0 && Math.floor(y / 10) !== Math.floor(a / 10) ? 0.6 : 1;
  const n = nearest(x0 + (i + 0.5) * m, z0 + (j + 0.5) * m), on = n && Math.abs(n.u) < roadAt(n.s).hw && n.d < 8;
  for (let q = 0; q < 3; q++) px[k + q] = on ? [230, 60, 40][q] * (Math.floor(n.s / 50) & 1 ? 0.7 : 1) : Math.min(255, c[q] * (y < 0 ? 1 : light) * contour);
}
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', '-frames:v', '1', out], { input: px });
console.log(`road ${ROAD_LENGTH.toFixed(0)} m`, Object.entries(AT).map(([k, v]) => `${k} ${v.toFixed(0)}`).join('  '));
let worst = [];
for (let s = 0; s < ROAD_LENGTH; s += 20) { const r = roadAt(s); worst.push(`${s}:${r.k ? Math.round(1 / r.k) : 0}`); }
console.log('radius', worst.join(' '));
