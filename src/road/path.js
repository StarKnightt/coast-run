// The one road: where it runs, how high it lies, how wide it is and how it leans. Everything else (the ground carved for
// it, its asphalt and walls, the cars, the cameras) asks this file. No three.js here, so the checks can use it too.
// s = metres driven from the start, u = metres to the right of the centre line (left is the sea, most of the way).
import { clamp, lerp, smoothstep, noise2 } from '../core/math.js';

// [x, z, height, half width, how round the corner is cut]
const POINTS = [
  [1690, 372, 66, 3.7, 16], [1610, 452, 65, 3.7, 16], [1500, 505, 63.4, 3.7, 16], [1390, 527, 61.8, 3.7, 16], [1290, 521, 60.2, 3.7, 16], [1205, 478, 58.4, 3.7, 16],
  [1152, 398, 56.4, 3.7, 16], [1118, 305, 54.2, 3.7, 16], [1066, 222, 52.2, 3.7, 16], [984, 168, 50.2, 3.7, 16], [888, 150, 48.6, 3.7, 16], [796, 168, 47.2, 3.7, 14], [716, 172, 45.8, 3.7, 12],
  [664, 166.6, 44.9, 3.7, 6], [566, 153.4, 43.3, 3.7, 6], [520, 143, 42.2, 3.7, 10], [470, 119, 40.2, 3.7, 12], [425, 88, 37.8, 3.6, 12], [380, 58, 35, 3.6, 12], [325, 27, 31.6, 3.6, 12],
  [262, 0, 27.6, 3.5, 12], [198, -18, 23.8, 3.4, 10], [146, -23.6, 20.6, 3.0, 8], [108, -23.2, 18.5, 2.4, 5],
  // the first street, then the steep drop into the market square and along its edge
  [86, -23.4, 18.0, 2.1, 4], [64, -22.7, 17.7, 2.1, 4], [50, -20.8, 15.9, 2.3, 4], [36, -17.2, 13.2, 2.7, 4], [22, -12.8, 11.98, 3, 5], [6, -8.6, 11.94, 3, 5], [-10, -6.9, 11.9, 2.4, 4],
  // the second street and the lane down to the water
  [-28, -7.9, 11.7, 2.1, 4], [-46, -9.8, 11.1, 2.1, 4], [-60, -11.1, 10.0, 2.2, 3], [-71, -10.6, 8.9, 2.5, 2.5], [-80, -4.8, 7.6, 2.8, 2.5], [-83.4, 4, 6.0, 2.6, 2.5], [-83.2, 14, 3.9, 2.7, 2.5], [-79, 23.2, 2.84, 3.2, 2.5], [-70, 28, 2.72, 3.3, 3],
  // the harbour front, the breakwater, the lighthouse
  [-50, 28.6, 2.72, 3.3, 6], [0, 28.4, 2.72, 3.3, 8], [50, 28.4, 2.72, 3.3, 8], [80, 29.6, 2.76, 3.3, 5], [97, 39, 2.95, 3.2, 4], [104.4, 60, 3.24, 3.2, 5], [102.4, 91, 3.24, 3.2, 6],
  [87.4, 118.4, 3.24, 3.2, 6], [62, 139, 3.24, 3.3, 6], [44, 149, 3.26, 4.5, 5], [20, 160.2, 3.28, 6, 5],
];

/** Metres between stored samples. */
export const DS = 0.5;

function build() {
  // centripetal Catmull-Rom, so tight corners next to long straights never loop
  const pts = POINTS, raw = [];
  const tj = (t, a, b) => t + Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5);
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i], p2 = pts[i + 1], p0 = pts[i - 1] || p1.map((v, k) => 2 * v - p2[k]), p3 = pts[i + 2] || p2.map((v, k) => 2 * v - p1[k]);
    const t0 = 0, t1 = tj(t0, p0, p1), t2 = tj(t1, p1, p2), t3 = tj(t2, p2, p3), n = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.25);
    for (let k = 0; k < n; k++) {
      const t = lerp(t1, t2, k / n);
      raw.push(p1.map((_, c) => {
        const m = (a, b, ta, tb) => ((tb - t) * a + (t - ta) * b) / (tb - ta);
        const A1 = m(p0[c], p1[c], t0, t1), A2 = m(p1[c], p2[c], t1, t2), A3 = m(p2[c], p3[c], t2, t3);
        return m(m(A1, A2, t0, t2), m(A2, A3, t1, t3), t1, t2);
      }));
    }
  }
  raw.push([...pts[pts.length - 1]]);
  const even = (list) => {
    const run = [0];
    for (let i = 1; i < list.length; i++) run.push(run[i - 1] + Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]));
    const total = run[run.length - 1], out = [];
    for (let s = 0, i = 0; s <= total; s += DS) {
      while (i < run.length - 2 && run[i + 1] < s) i++;
      const f = clamp((s - run[i]) / (run[i + 1] - run[i] || 1));
      out.push(list[i].map((v, k) => lerp(v, list[i + 1][k], f)));
    }
    return out;
  };
  // rounded off, so the bends open and close the way a driven road does
  const a = even(raw), b = a.map((p, i) => {
    const sigma = p[4] / DS, reach = Math.min(Math.ceil(sigma * 2.4), i, a.length - 1 - i);
    if (reach < 1) return p;
    const out = [0, 0, 0, 0, p[4]];
    let sum = 0;
    for (let k = -reach; k <= reach; k++) {
      const w = Math.exp(-((k / sigma) ** 2) / 2), q = a[i + k];
      sum += w;
      for (let c = 0; c < 4; c++) out[c] += q[c] * w;
    }
    for (let c = 0; c < 4; c++) out[c] /= sum;
    return out;
  });
  return even(b);
}

const line = build(), N = line.length;
export const ROAD_LENGTH = (N - 1) * DS;
const X = new Float64Array(N), Z = new Float64Array(N), Y = new Float64Array(N), HW = new Float64Array(N), HX = new Float64Array(N), HZ = new Float64Array(N), K = new Float64Array(N), BANK = new Float64Array(N);
line.forEach((p, i) => { X[i] = p[0]; Z[i] = p[1]; Y[i] = p[2]; HW[i] = p[3]; });
for (let i = 0; i < N; i++) {
  const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz);
  HX[i] = dx / l;
  HZ[i] = dz / l;
}
for (let i = 0; i < N; i++) {
  const a = Math.max(0, i - 4), b = Math.min(N - 1, i + 4);
  // positive: the road turns right
  K[i] = (HX[a] * HZ[b] - HZ[a] * HX[b]) / ((b - a) * DS);
}
/** s at which the road comes closest to a place. */
function sAt(x, z) {
  let best = 1e9, at = 0;
  for (let i = 0; i < N; i++) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < best) { best = d; at = i; } }
  return at * DS;
}
/** Named places along it. */
export const AT = {
  start: sAt(1400, 527), corner: sAt(1152, 398), bay: sAt(984, 168), tunnelIn: sAt(664, 166.6), tunnelOut: sAt(566, 153.4), gate: sAt(108, -23),
  drop: sAt(64, -22.5), square: sAt(22, -12.8), squareOut: sAt(-10, -6.6), lane: sAt(-71, -10.2), quay: sAt(-70, 28), quayEnd: sAt(85, 31), mole: sAt(104.4, 60), end: ROAD_LENGTH,
};
{
  // outside the town the bends lean inward, up to 4 degrees
  const soft = 16;
  for (let i = 0; i < N; i++) {
    let k = 0, n = 0;
    for (let j = -soft; j <= soft; j += 2) { const q = clamp(i + j, 0, N - 1); k += K[q]; n++; }
    BANK[i] = clamp((k / n) * 9, -0.07, 0.07) * (1 - smoothstep(AT.gate - 60, AT.gate - 10, i * DS));
  }
}

const at = (A, f) => { const i = clamp(Math.floor(f), 0, N - 2), k = clamp(f - i); return A[i] + (A[i + 1] - A[i]) * k; };

/** The road at s: centre, height, unit heading (hx, hz), half width, curvature, lean. */
export function roadAt(s, out = {}) {
  const f = clamp(s / DS, 0, N - 1);
  out.x = at(X, f); out.z = at(Z, f); out.y = at(Y, f); out.hw = at(HW, f); out.k = at(K, f); out.bank = at(BANK, f);
  const hx = at(HX, f), hz = at(HZ, f), l = Math.hypot(hx, hz);
  out.hx = hx / l; out.hz = hz / l;
  out.grade = (at(Y, Math.min(N - 1, f + 2)) - at(Y, Math.max(0, f - 2))) / (4 * DS);
  return out;
}

/** Height of the road surface above its centre line: a crown for the rain, the lean of the bends, and how uneven it is. */
export function surface(s, u, bank = null) {
  const b = bank ?? at(BANK, clamp(s / DS, 0, N - 1));
  const town = smoothstep(AT.gate - 20, AT.gate + 20, s), patch = noise2(s * 0.11, u * 0.16 + 9) - 0.5, fine = noise2(s * 0.62 + 40, u * 0.5) - 0.5;
  return 0.06 - Math.abs(u) * 0.012 * (1 - Math.abs(b) * 12) - u * b + patch * 0.05 + fine * lerp(0.012, 0.03, town);
}

/** World position of (s, u) on the surface. */
export function roadPoint(s, u, out = {}) {
  roadAt(s, out);
  const x = out.x - out.hz * u, z = out.z + out.hx * u;
  out.y += surface(s, u, out.bank);
  out.x = x; out.z = z;
  return out;
}

// ---------- where is the nearest bit of road? Kept in a grid, because the ground asks a million times
const CELL = 4, REACH = 72;
const GX0 = Math.min(...X) - REACH, GZ0 = Math.min(...Z) - REACH;
const GW = Math.ceil((Math.max(...X) + REACH - GX0) / CELL), GH = Math.ceil((Math.max(...Z) + REACH - GZ0) / CELL);
const GRID = new Int32Array(GW * GH).fill(-1);
{
  const far = new Float32Array(GW * GH).fill(REACH * REACH), r = Math.ceil(REACH / CELL);
  for (let i = 0; i < N; i += 4) {
    const cx = Math.floor((X[i] - GX0) / CELL), cz = Math.floor((Z[i] - GZ0) / CELL);
    for (let b = Math.max(0, cz - r); b <= Math.min(GH - 1, cz + r); b++) for (let a = Math.max(0, cx - r); a <= Math.min(GW - 1, cx + r); a++) {
      const d = (GX0 + (a + 0.5) * CELL - X[i]) ** 2 + (GZ0 + (b + 0.5) * CELL - Z[i]) ** 2, k = b * GW + a;
      if (d < far[k]) { far[k] = d; GRID[k] = i; }
    }
  }
}
const near = { s: 0, u: 0, d: 1e9 };
/** Nearest point of the road: { s, u (signed, right is positive), d } or null when it is more than 70 m away. Reuses one object. */
export function nearest(x, z) {
  const a = Math.floor((x - GX0) / CELL), b = Math.floor((z - GZ0) / CELL);
  if (a < 0 || b < 0 || a >= GW || b >= GH) return null;
  let i = GRID[b * GW + a];
  if (i < 0) return null;
  // walk downhill to the closest sample, then onto the segment
  const d2 = (j) => (X[j] - x) ** 2 + (Z[j] - z) ** 2;
  let best = d2(i);
  for (let step = 8; step >= 1; step >>= 1) {
    for (let moved = true; moved;) {
      moved = false;
      for (const j of [i - step, i + step]) if (j >= 0 && j < N) { const d = d2(j); if (d < best) { best = d; i = j; moved = true; } }
    }
  }
  const dx = x - X[i], dz = z - Z[i], along = dx * HX[i] + dz * HZ[i], u = dx * -HZ[i] + dz * HX[i];
  near.s = clamp(i * DS + along, 0, ROAD_LENGTH);
  near.u = u;
  near.d = Math.hypot(Math.abs(along) > DS ? along : 0, u);
  return near;
}

/** Metres from the edge of the road (negative on it), or a large number far away. */
export function offRoad(x, z) {
  const n = nearest(x, z);
  return n ? n.d - at(HW, n.s / DS) : 99;
}

/** The hole through the rock: a straight tube, as the ground shader needs it. */
export const TUNNEL = (() => {
  const a = roadAt(AT.tunnelIn, {}), b = roadAt(AT.tunnelOut, {}), l = Math.hypot(b.x - a.x, b.z - a.z);
  return { s0: AT.tunnelIn, s1: AT.tunnelOut, x: a.x, z: a.z, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, length: l, y0: a.y, y1: b.y, half: 4.7, wall: 3.1, crown: 6.6 };
})();
/** 1 inside the tunnel. */
export const inTunnel = (s, soft = 0.01) => smoothstep(TUNNEL.s0 - soft, TUNNEL.s0 + soft, s) * (1 - smoothstep(TUNNEL.s1 - soft, TUNNEL.s1 + soft, s));
