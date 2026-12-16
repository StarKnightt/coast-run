// The film's camera: a chase car, a drone and a few moments with the lens down by the wheels, in one long flight with two
// hard cuts. Every key says where the camera sits beside the moving car (or somewhere in the world) and what it looks at.
import * as THREE from 'three/webgpu';
import { spline, noise2, clamp, smoothstep } from '../core/math.js';
import { filmCar, runAt, CUTS, FILM_LENGTH } from '../car/run.js';
import { roadAt } from '../road/path.js';

export { FILM_LENGTH, CUTS };

// [film time, [metres ahead of the car, up, to its right], what it looks at in the same terms, vertical field of view,
//  how tightly the camera turns with the car (1) rather than with the road (0)]
const TAKES = [
  [
    [0, [-5.0, 0.62, 2.0], [3, 0.95, -0.9], 43],
    [1.5, [-5.4, 0.7, 2.4], [3, 0.95, -0.7], 46],
    [3.1, [-4.9, 1.0, 2.9], [3, 0.8, -0.2], 50],
  ],
  [
    [3.1, [13, 5.5, -17], [0, 0.2, 0], 40],
    [5.4, [5, 3.6, -13], [0.4, 0.3, 0], 40],
    [7.6, [-1, 1.3, -7.5], [0.8, 0.5, 0], 44],
    [9.4, [-0.4, 0.5, -2.55], [2.6, 0.42, -0.5], 58],
    [11.0, [-2.6, 0.55, -2.1], [2.4, 0.6, -0.4], 58],
    [12.4, [-5.4, 1.1, -0.7], [4, 0.8, 0], 56],
    [14.0, [-6.2, 1.2, 0.5], [5, 0.8, -0.3], 56],
    [15.5, [-6.5, 1.7, 1.4], [5, 0.7, -0.5], 52],
  ],
  [
    [15.5, [-20, 15, -3], [12, 0, 0], 48],
    [17.4, [-9, 4.4, -0.3], [8, 0.3, 0], 52],
    [19.2, [-5.2, 1.25, 0.2], [5, 0.7, 0], 60],
    [22, [-5.2, 1.2, 1.2], [4, 0.6, -0.2], 60],
    [24.4, [-5.4, 1.35, 0.1], [5, 0.7, 0], 62],
    [27, [-5.2, 1.5, 0.1], [4, 0.6, 0.2], 62],
    [29.6, [-5.4, 1.1, -1.8], [3, 0.6, 0.3], 56],
    [32, [1.5, 0.8, -5.5], [0.4, 0.5, 0], 48],
    [34.4, [6, 1.6, -7.5], [0.2, 0.4, 0], 46],
    [37, [-9, 8, 8], [6, 0.2, 0], 48],
    [39.6, [-10, 5, 5], [6, 0.5, 0], 46],
    [41.6, [-7, 1.5, 3.2], [2, 0.7, 0], 44],
    [43, [-6.4, 0.85, 2.6], [2, 0.95, 0], 42],
    [45, [-6.6, 0.8, 2.5], [2, 1.0, 0], 41],
  ],
];

const STEP = 1 / 60;
let tables = null;
function build() {
  return TAKES.map((keys) => {
    const from = keys[0][0], to = keys[keys.length - 1][0], n = Math.ceil((to - from) / STEP) + 1;
    const list = keys.map(([t, e, l, f]) => [t, ...e, ...l, f]);
    const raw = Array.from({ length: n }, (_, i) => spline(list, from + i * STEP, 7));
    // nothing a real arm or drone could not follow
    const reach = 24;
    return { from, to, rows: raw.map((_, i) => {
      const out = new Array(7).fill(0);
      let sum = 0;
      for (let k = -reach; k <= reach; k++) {
        const w = Math.exp(-((k / 11) ** 2) / 2), r = raw[clamp(i + k, 0, n - 1)];
        sum += w;
        for (let j = 0; j < 7; j++) out[j] += r[j] * w;
      }
      return out.map((v) => v / sum);
    }) };
  });
}

const r = {}, q = {};
/** The frame the camera hangs from: over the car, level, turned the way the road goes rather than the way the car twitches. */
function frame(t) {
  let hx = 0, hz = 0, y = 0, n = 0, take = 0;
  while (take < CUTS.length && t >= CUTS[take]) take++;
  const lo = take ? CUTS[take - 1] : -1, hi = take < CUTS.length ? CUTS[take] - 1e-4 : FILM_LENGTH;
  for (let k = -6; k <= 6; k++) {
    runAt(clamp(t + k * 0.05, lo, hi), q);
    roadAt(q.s, r);
    const w = 1 - Math.abs(k) / 7;
    hx += r.hx * w; hz += r.hz * w; y += (r.y - 0) * w; n += w;
  }
  const l = Math.hypot(hx, hz), car = filmCar(t);
  return { x: car.pos.x, y: car.pos.y * 0.6 + (y / n) * 0.4, z: car.pos.z, hx: hx / l, hz: hz / l, car, take };
}

export function cameraAt(t) {
  tables ??= build();
  t = clamp(t, 0, FILM_LENGTH);
  const f = frame(t), { from, rows } = tables[f.take], i = clamp((t - from) / STEP, 0, rows.length - 1.001), a = rows[Math.floor(i)], b = rows[Math.floor(i) + 1], k = i - Math.floor(i);
  const v = a.map((x, j) => x + (b[j] - x) * k);
  const at = (ahead, up, right) => new THREE.Vector3(f.x + f.hx * ahead - f.hz * right, f.y + up, f.z + f.hz * ahead + f.hx * right);
  const pos = at(v[0], v[1], v[2]), look = at(v[3], v[4], v[5]);
  return shake({ pos, look, roll: clamp(f.car.lat * 0.1, -1.6, 1.6), fov: v[6] + clamp(f.car.acc, -6, 6) * 0.25, rig: f.car.body }, t, f.car.v);
}

/** The air, the road and the arm the camera hangs on are never still, and less so the faster it goes. */
export function shake(p, t, v, amount = 1) {
  const n = (o, s) => noise2(t * s + o * 7.3, o * 3.1) - 0.5, far = p.look.distanceTo(p.pos), k = clamp(v / 60) ** 1.5 * amount, close = clamp(1.6 - far * 0.07, 0.25, 1);
  p.pos.x += n(1, 0.5) * 0.05 * far * 0.1; p.pos.y += n(2, 0.6) * 0.04 * far * 0.1 + n(8, 13) * 0.035 * k * close; p.pos.z += n(3, 0.4) * 0.05 * far * 0.1;
  p.look.x += n(4, 9) * far * 0.011 * k; p.look.y += n(5, 12) * far * 0.013 * k; p.look.z += n(6, 8) * far * 0.011 * k;
  p.roll += n(7, 0.3) * 0.5 + n(9, 7) * 0.9 * k;
  return p;
}

/** Tall screens get a wider lens so the picture still holds its subject. */
export function fit(p, aspect) {
  if (aspect < 1.2) {
    const h = Math.tan((p.fov * Math.PI) / 360) * 1.3;
    p.fov = Math.min(96, (Math.atan(h / Math.max(aspect, 0.45)) * 360) / Math.PI);
  }
  return p;
}

export function placeCamera(camera, pose) {
  camera.position.copy(pose.pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(pose.look);
  camera.rotateZ(((pose.roll || 0) * Math.PI) / 180);
  camera.fov = pose.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
