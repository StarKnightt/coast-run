// The car in the film: where it is at any moment, as a pure function of time. Each stretch between two cuts is driven once
// along the road, as fast as the bends, the engine and the brakes allow, and stored; everything else just reads it back.
import * as THREE from 'three/webgpu';
import { clamp, lerp, smoothstep, noise2 } from '../core/math.js';
import { roadAt, surface, AT, ROAD_LENGTH } from '../road/path.js';
import { gearbox, WHEEL, GRAVITY } from './spec.js';

// from..to: film seconds. s: where it starts. v0: how fast it is going. grip: how hard it corners, push and stop: how hard
// it gathers speed and brakes (m/s2). line: [s, u] the way it takes through the road. cap: [s, speed] where it holds back.
const CLIPS = [
  { from: 0, to: 3.1, s: 426, v0: 58, grip: 15, push: 7, stop: 12, line: [[300, -0.4], [470, -0.8], [560, 1.2], [640, 1.2]], cap: [] },
  { from: 3.1, to: 15.5, s: 712, v0: 47, grip: 14.5, push: 8, stop: 13, line: [[700, 1.6], [800, 1.2], [900, -1.4], [1000, -1.2], [1120, 1.3], [1210, -0.6], [1270, 0], [1370, 0], [1440, 1.2], [1600, 1.2]], cap: [[1290, 54]] },
  { from: 15.5, to: 45, s: 1812, v0: 27, grip: 11.5, push: 7.5, stop: 11, end: ROAD_LENGTH - 16.5, line: [[1800, 0.8], [1850, 0], [1905, 0.1], [1935, 0.5], [1955, -1.1], [1985, -0.5], [2010, 0], [2040, 0.2], [2062, 0.7], [2090, -0.5], [2110, 1.1], [2230, 1.1], [2262, -0.7], [2290, 0.4], [2340, 1.0], [2385, 0.8], [2425, 0.0]], cap: [[1870, 24], [1930, 22], [2030, 22], [2090, 15], [2215, 47]] },
];
export const CUTS = CLIPS.slice(1).map((c) => c.from);
export const FILM_LENGTH = CLIPS[CLIPS.length - 1].to;

/** Through [x, y] pairs without corners. */
export function along(list, x) {
  if (!list.length) return 0;
  if (x <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (x < list[i][0]) return lerp(list[i - 1][1], list[i][1], smoothstep(list[i - 1][0], list[i][0], x));
  return list[list.length - 1][1];
}

const STEP = 1 / 120, LEAD = 1.2;
const FIELDS = ['s', 'u', 'v', 'acc', 'lat', 'yaw', 'slip', 'steer', 'roll', 'pitch', 'heave', 'dist', 'rpm', 'gear', 'throttle', 'brake', 'shift'];

function drive(clip) {
  // the fastest it may go at each metre: the bend's limit, then back through the brakes
  const s0 = clip.s - clip.v0 * LEAD, last = clip.end ?? ROAD_LENGTH, n = Math.ceil(last - s0) + 1, top = new Float32Array(n), r = {};
  for (let i = 0; i < n; i++) {
    let k = 0;
    for (const d of [-6, -2, 2, 6]) k += Math.abs(roadAt(clamp(s0 + i + d, 0, ROAD_LENGTH), r).k) / 4;
    // the line it takes is straighter than the road is
    top[i] = Math.min(92, Math.sqrt(clip.grip / Math.max(k * 0.82, 1e-4)));
    if (clip.cap.length > 1) { const s = s0 + i; if (s < clip.cap[clip.cap.length - 1][0] + 30) top[i] = Math.min(top[i], along(clip.cap, s)); }
  }
  if (clip.end) top[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) top[i] = Math.min(top[i], Math.sqrt(top[i + 1] ** 2 + 2 * clip.stop));
  const limit = (s) => { const f = clamp(s - s0, 0, n - 1.001), i = Math.floor(f); return lerp(top[i], top[i + 1], f - i); };

  const out = [], box = gearbox();
  let s = s0, v = clip.v0, acc = 0, roll = 0, rollV = 0, pitch = 0, pitchV = 0, heave = 0, heaveV = 0, dist = 0, yaw = null, slip = 0, steer = 0, latS = 0;
  for (let t = clip.from - LEAD; t <= clip.to + 0.5; t += STEP) {
    const ahead = Math.min(limit(s), limit(s + v * 0.1)), room = clip.end ? clip.end - s : 99;
    let want = clamp((ahead - v) * 7, -clip.stop * 1.15, clip.push * (1 - v / 110));
    if (clip.end && room < 0.02) { want = 0; v = 0; }
    acc += (want - acc) * Math.min(1, STEP * 14);
    v = Math.max(0, v + acc * STEP);
    if (clip.end && s + v * STEP >= clip.end) { v = 0; s = clip.end; }
    s += v * STEP;
    dist += v * STEP;
    roadAt(s, r);
    const u = along(clip.line, s), du = (along(clip.line, s + 1) - along(clip.line, s - 1)) / 2, heading = Math.atan2(-r.hz, r.hx) - Math.atan(du);
    const lat = v * v * r.k;
    latS += (lat - latS) * Math.min(1, STEP * 9);
    // the tail steps out a little when it corners hard, and all the way for the stop
    let wantSlip = clamp(latS * Math.abs(latS) * 0.00042, -0.12, 0.12) * smoothstep(8, 20, v);
    if (clip.end) { const q = clip.end - s; wantSlip += -0.62 * smoothstep(30, 15, q) * smoothstep(0.0, 9, q) + 0.06 * smoothstep(10, 0, q); }
    slip += (wantSlip - slip) * Math.min(1, STEP * (clip.end && s > clip.end - 32 ? 6 : 5));
    // kept counting past half a turn: blended across the jump from +180 to -180 degrees it would swing right round
    const to = heading - slip;
    yaw = yaw === null ? to : yaw + Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
    const wantSteer = v < 0.4 ? steer : Math.atan(2.65 * r.k * 0.9 + Math.atan(du) * 0.04) - slip * 0.9;
    steer += (clamp(wantSteer, -0.55, 0.55) - steer) * Math.min(1, STEP * 10);
    // the body on its springs, and the road coming up through them
    const bump = (surface(s + 1.3, u + 0.8) - surface(s + 1.3, u)) * 0.5;
    const rough = (noise2(dist * 0.9, 3) - 0.5) * 0.05 * clamp(v / 25) + (noise2(dist * 0.31, 8) - 0.5) * 0.06 * clamp(v / 30);
    rollV += ((latS * -0.0034 + bump * 0.3 - roll) * 190 - rollV * 15) * STEP; roll += rollV * STEP;
    pitchV += ((acc * 0.0026 + rough * 0.28 - pitch) * 170 - pitchV * 13) * STEP; pitch += pitchV * STEP;
    heaveV += ((rough * 0.6 - v * v * 3.4e-6 - heave) * 210 - heaveV * 15) * STEP; heave += heaveV * STEP;
    const throttle = clamp(acc / 5 + 0.22 * clamp(v / 30), 0, 1), brake = clamp(-acc / 7);
    const g = box.step(STEP, v, throttle);
    out.push([s, u, v, acc, latS, yaw, slip, steer, roll, pitch, heave, dist, g.rpm, g.gear, throttle, brake > 0.12 || (clip.end && v < 0.1) ? Math.max(brake, 0.5) : 0, g.shift]);
  }
  return out;
}

let tables = null;
const row = {};
/** The numbers of the drive at film time t. */
export function runAt(t, out = row) {
  tables ??= CLIPS.map(drive);
  let c = 0;
  while (c < CLIPS.length - 1 && t >= CLIPS[c + 1].from) c++;
  const table = tables[c], f = clamp((t - CLIPS[c].from + LEAD) / STEP, 0, table.length - 1.001), i = Math.floor(f), k = f - i;
  FIELDS.forEach((name, j) => { out[name] = name === 'gear' ? table[i][j] : lerp(table[i][j], table[i + 1][j], k); });
  out.clip = c;
  return out;
}

const p = {}, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), m = new THREE.Matrix4();
/** Where wheels standing at (s, u) with this heading put the car: origin on the road under its middle, x forward, y up, z right. */
export function stand(pos, yaw, height, matrix) {
  // three points of the road under it give its lean
  const a = 1.3, b = 0.8, cx = Math.cos(yaw), cz = -Math.sin(yaw);
  const hf = height(pos.x + cx * a, pos.z + cz * a), hb = height(pos.x - cx * a, pos.z - cz * a), hr = height(pos.x - cz * b, pos.z + cx * b), hl = height(pos.x + cz * b, pos.z - cx * b);
  X.set(cx * 2 * a, hf - hb, cz * 2 * a).normalize();
  Z.set(-cz * 2 * b, hr - hl, cx * 2 * b).normalize();
  Y.crossVectors(Z, X).normalize();
  Z.crossVectors(X, Y);
  return matrix.makeBasis(X, Y, Z).setPosition(pos.x, (hf + hb + hr + hl) / 4, pos.z);
}

const on = {}, road = {};
/** The same on the road itself, near s. */
export function standOnRoad(pos, yaw, s, matrix) {
  roadAt(s, on);
  return stand(pos, yaw, (x, z) => {
    const dx = x - on.x, dz = z - on.z, a = dx * on.hx + dz * on.hz, b = -dx * on.hz + dz * on.hx;
    roadAt(clamp(s + a, 0, ROAD_LENGTH), road);
    return road.y + surface(s + a, b, road.bank);
  }, matrix);
}

/** What the film car's wheels were doing at t, for the dust (car/dust.js); null before the stretch it is on began. */
export function filmWheels(t, now) {
  if (t < 0 || runAt(now, {}).clip !== runAt(t, row).clip) return null;
  roadAt(row.s, p);
  const u = row.u;
  return { x: p.x - p.hz * u, y: p.y + surface(row.s, u, p.bank), z: p.z + p.hx * u, yaw: row.yaw, v: row.v, s: row.s, u, hw: p.hw, slip: row.slip, brake: row.brake, scrape: 0, locked: false };
}

/** The film car at t, in the form everything that draws or hears it takes. */
export function filmCar(t) {
  const q = runAt(t, {});
  roadAt(q.s, p);
  return finish(q, standOnRoad({ x: p.x - p.hz * q.u, z: p.z + p.hx * q.u }, q.yaw, q.s, new THREE.Matrix4()));
}

/** Adds the body's own movement to where the wheels stand. */
export function finish(q, matrix) {
  q.matrix = matrix;
  q.body = matrix.clone().multiply(m.makeRotationFromEuler(new THREE.Euler(q.roll, 0, q.pitch, 'YZX')));
  q.body.multiply(m.makeTranslation(0, q.heave, 0));
  q.pos = new THREE.Vector3().setFromMatrixPosition(matrix);
  q.fwd = new THREE.Vector3().setFromMatrixColumn(matrix, 0);
  q.up = new THREE.Vector3().setFromMatrixColumn(matrix, 1);
  q.right = new THREE.Vector3().setFromMatrixColumn(matrix, 2);
  q.spin = q.dist / WHEEL;
  return q;
}
export { GRAVITY };
