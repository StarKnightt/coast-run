// Looks for anything of the town standing in the road's way: every triangle over the asphalt between ankle and roof height.
//   node tools/road-clear.mjs
import { rng } from '../src/core/math.js';
import { nearest, roadAt, inTunnel } from '../src/road/path.js';

// the page's settings are read from its address
globalThis.location ??= { search: '?q=high' };
const { buildTown, Blocks } = await import('../src/world/town.js');
const blocks = new Blocks(), r = {}, found = new Map();
buildTown(blocks, rng(2031));
for (const g of blocks.build()) {
  const p = g.attributes.position.array, index = g.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    const size = Math.max(Math.hypot(p[a] - p[b], p[a + 2] - p[b + 2]), Math.hypot(p[a] - p[c], p[a + 2] - p[c + 2])), n = Math.min(24, Math.ceil(size / 0.4) + 1);
    for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) {
      const v = j / n, w = k / n, u = 1 - v - w;
      const x = p[a] * u + p[b] * v + p[c] * w, y = p[a + 1] * u + p[b + 1] * v + p[c + 1] * w, z = p[a + 2] * u + p[b + 2] * v + p[c + 2] * w;
      const q = nearest(x, z);
      if (!q || q.d > 12 || inTunnel(q.s) > 0.5) continue;
      roadAt(q.s, r);
      const up = y - r.y, side = Math.abs(q.u) - r.hw;
      if (side > -0.15 || up < 0.3 || up > 3.6) continue;
      const key = Math.round(q.s / 3) * 3, f = found.get(key) || { n: 0, u0: 99, u1: -99, y0: 99, y1: -99, x, z };
      f.n++; f.u0 = Math.min(f.u0, q.u); f.u1 = Math.max(f.u1, q.u); f.y0 = Math.min(f.y0, up); f.y1 = Math.max(f.y1, up);
      found.set(key, f);
    }
  }
}
for (const [s, f] of [...found].sort((a, b) => a[0] - b[0])) console.log(`s ${s}  across ${f.u0.toFixed(1)}..${f.u1.toFixed(1)}  up ${f.y0.toFixed(1)}..${f.y1.toFixed(1)}  (x ${f.x.toFixed(1)}, z ${f.z.toFixed(1)})  ${f.n} points`);
console.log(found.size ? `${found.size} places` : 'the road is clear');
