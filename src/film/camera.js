// The film's camera: a chase car, a drone and a few moments with the lens down by the wheels, in one long flight with three
// hard cuts. Every key says where the camera sits beside the moving car (or somewhere in the world) and what it looks at.
import * as THREE from 'three/webgpu';
import { spline, noise2, clamp, smoothstep } from '../core/math.js';
import { filmCar, runAt, CUTS, FILM_LENGTH } from '../car/run.js';
import { roadAt, ROAD_LENGTH } from '../road/path.js';

export { FILM_LENGTH, CUTS };

// [film time, [metres ahead of the car, up, to its right], what it looks at in the same terms, vertical field of view,
//  how tightly the camera turns with the car (1) rather than with the road (0)]
const TAKES = [
  [
    [0, [-5.5, 1.3, 2.3], [6, 1.0, -1.5], 47],
    [1.5, [-5.6, 1.25, 2.5], [5, 0.95, -1.2], 49],
    [3.1, [-4.9, 1.1, 2.9], [3, 0.8, -0.4], 52],
  ],
  [
    [3.1, [17, 6.2, -4.6], [-1, 0.1, -1.3], 42],
    [5.0, [8.5, 3.4, -5.4], [-0.6, 0.4, -0.5], 44],
    [6.8, [2.6, 2.3, -5.0], [0.4, 0.45, 0], 48],
    [8.2, [-0.6, 1.0, -3.2], [1.6, 0.45, -0.2], 55],
    [9.4, [-0.5, 0.5, -2.6], [2.6, 0.45, -0.6], 58],
    [11.0, [-2.6, 0.6, -2.2], [2.4, 0.6, -0.4], 58],
    [12.4, [-5.4, 1.1, -0.7], [4, 0.8, 0], 56],
    [14.0, [-6.2, 1.5, 1.0], [5, 0.9, -0.8], 56],
    [15.5, [-6.5, 1.9, 1.8], [5, 0.8, -1.0], 52],
  ],
  [
    [15.5, [-20, 15, -3], [12, 0, 0], 48],
    // the drone dives into the street, flies over the roof and comes down ahead of the car
    [17.2, [-10, 5.4, -0.7], [5, 0.3, 0], 50],
    [18.4, [-2.4, 3.5, -1.2], [0.9, 0.4, 0], 56],
    [19.4, [5.2, 2.1, -0.7], [0.5, 0.45, 0], 54],
    [20.4, [5.6, 0.72, 0.7], [-1, 0.65, 0.1], 50],
    // then drops back along its flank, always turning with the street, so the square tears past behind it
    [21.4, [3.0, 0.62, -2.4], [-0.6, 0.6, 0], 54],
    [22.2, [0.7, 0.78, -2.45], [0.4, 0.65, 0.3], 56],
    [22.8, [-2.1, 0.95, -1.75], [1.6, 0.6, 0.1], 58],
    [23.4, [-3.7, 0.95, -1.15], [3, 0.65, 0.1], 58],
    [24.2, [-4.3, 0.8, -1.0], [4, 0.65, 0.1], 56],
  ],
  [
    [24.2, [6.4, 0.62, 0.7], [-2, 0.85, 0.1], 52],
    [26.4, [5.0, 0.95, 0.5], [-2, 0.8, 0], 56],
    [28.2, [5.6, 1.0, -1.6], [-1.5, 0.75, 0], 54],
    [30.4, [4.2, 0.8, -4.6], [0, 0.6, 0], 48],
    [32.4, [0.8, 0.8, -5.7], [0.4, 0.55, 0], 48],
    [34.2, [-6, 2.2, -4.2], [3, 0.8, 0], 50],
    [36.0, [-10.5, 4.8, -0.6], [8, 1.0, 0.9], 52],
    [37.5, [-3.4, 2.3, -3.7], [1.2, 0.5, 0.1], 56],
    [38.8, [5.6, 0.8, -2.5], [-0.8, 0.7, 0.2], 50],
    [40.3, [7.0, 0.62, -2.0], [-1, 0.85, 0.2], 40],
    [41.5, [6.8, 0.6, -2.6], [-0.4, 0.95, 0.2], 43],
    [42.6, [2.4, 0.75, -5.8], [0, 0.95, 0.2], 46],
    [43.7, [-4.6, 0.95, -4.9], [0.8, 0.95, 0.3], 44],
    [45, [-7.4, 1.0, -2.5], [2.5, 1.2, 0.5], 42],
  ],
];
/** Where the picture jumps. */
export const CAMERA_CUTS = TAKES.slice(1).map((k) => k[0][0]);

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
export const takeAt = (t) => CAMERA_CUTS.filter((c) => t >= c).length;
/** The frame the camera hangs from: over the car, level, turned the way the road goes rather than the way the car twitches. */
function frame(t) {
  let hx = 0, hz = 0, y = 0, n = 0, clip = 0;
  while (clip < CUTS.length && t >= CUTS[clip]) clip++;
  const lo = clip ? CUTS[clip - 1] : -1, hi = clip < CUTS.length ? CUTS[clip] - 1e-4 : FILM_LENGTH, take = takeAt(t);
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
  // well ahead of the car or well behind it, the camera is on the same road, round the same bend
  const pos = at(v[0], v[1], v[2]), look = at(v[3], v[4], v[5]), far = bend(f.car.s + v[0], f.car.u + v[2], clamp(Math.abs(v[0]) / 5));
  pos.x += far.x; pos.z += far.z;
  function bend(s, u, k) { let x = 0, z = 0; for (const d of [-2, -1, 0, 1, 2]) { roadAt(clamp(s + d, 0, ROAD_LENGTH), r); x += (r.x - r.hz * u) / 5; z += (r.z + r.hx * u) / 5; } return { x: (x - pos.x) * k, z: (z - pos.z) * k }; }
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
