// The car under somebody's hands. Two tyres that can let go (one for each axle), a heavy body, a wall or a kerb on either
// side that gives a little and takes speed for it. Steps 120 times a second whatever the screen does, and hands over the
// same kind of state the film car has, so everything that draws or hears the car cannot tell them apart.
import * as THREE from 'three/webgpu';
import { clamp, lerp, smoothstep, noise2 } from '../core/math.js';
import { roadAt, surface, nearest, inTunnel, AT, ROAD_LENGTH } from '../road/path.js';
import { gearbox, GRAVITY, BASE } from '../car/spec.js';
import { standOnRoad, finish } from '../car/run.js';

const STEP = 1 / 120, NOSE = 1.29, TAIL = 1.36; // metres from the centre of mass to the front and rear axle
const TURN = 1.62; // resistance to being turned, over mass (m2)
const GRIP = 1.66, HALF = 0.96, LONG = 2.2;
const FIRST = 6, LAST = ROAD_LENGTH - 12;
const KEEP = ['x', 'z', 'h', 'vx', 'vy', 'r', 'steer', 'roll', 'pitch', 'heave', 'dist', 'acc', 'lat', 'rpm', 'throttle', 'brake', 'shift', 'lock', 'scrape', 'shake'];

export class Driver {
  constructor(traffic) {
    this.traffic = traffic;
    this.place(AT.start);
  }

  /** On the road at s, u metres right of its middle, at v m/s. dir -1 faces the other way. */
  place(s, u = 1.1, v = 0, dir = 1) {
    const r = roadAt(s, {});
    this.q = {
      x: r.x - r.hz * u, z: r.z + r.hx * u, h: Math.atan2(r.hz * dir, r.hx * dir), vx: v, vy: 0, r: 0, steer: 0, roll: 0, rollV: 0, pitch: 0, pitchV: 0, heave: 0, heaveV: 0,
      dist: 0, acc: 0, lat: 0, rpm: 950, throttle: 0, brake: 0, shift: 0, lock: 0, scrape: 0, shake: 0, gear: 1, s, u,
    };
    this.was = { ...this.q };
    this.box = gearbox();
    this.left = 0;
    this.stuck = 0;
    this.hit = 0; // how hard it has just met something, for the ears; whoever reads it sets it back to 0
    this.done = false;
  }

  /** Put it straight on the nearest bit of road, facing the way it was mostly facing; at the very end, back to the top. */
  reset() {
    const { s, h } = this.q, r = roadAt(s, {});
    if (s > LAST - 45 && Math.abs(this.q.vx) < 8) return this.place(AT.start, 1.1, 0);
    return this.place(clamp(s, FIRST + 8, LAST - 14), 1.1, 0, Math.cos(h) * r.hx + Math.sin(h) * r.hz < 0 ? -1 : 1);
  }

  /** want: { steer -1..1 (right is positive), throttle 0..1, brake 0..1, boost, hand } */
  update(dt, want) {
    this.left = Math.min(this.left + dt, 0.1);
    while (this.left >= STEP) {
      for (const k of KEEP) this.was[k] = this.q[k];
      this.step(want);
      this.left -= STEP;
    }
    // stuck against something with the foot down: lift it back onto the road
    this.stuck = want.throttle > 0.5 && Math.abs(this.q.vx) < 0.7 && this.q.s < LAST - 4 ? this.stuck + dt : 0;
    if (this.stuck > 2.2) this.reset();
    this.done = this.q.s > LAST - 30 && Math.abs(this.q.vx) < 1;
    return this.state();
  }

  step(want) {
    const q = this.q, h = STEP, spot = nearest(q.x, q.z), road = roadAt(spot?.s ?? q.s, this.road ??= {});
    if (spot) { q.s = spot.s; q.u = spot.u; }
    let cx = Math.cos(q.h), cz = Math.sin(q.h);
    const speed = Math.abs(q.vx), along = cx * road.hx + cz * road.hz;

    // ---------- feet: forward, brakes, and backwards once it stands still
    let T = want.throttle, B = want.brake, push = 0, back = false;
    if (q.vx < 0.6 && B > 0 && T === 0) { back = true; push = q.vx > -8 ? -4.8 * B : 0; B = 0; } else if (q.vx < -0.4 && T > 0) { B = T; T = 0; }
    q.throttle += ((back ? 0.45 : T) - q.throttle) * Math.min(1, h * 16);
    q.brake += (B - q.brake) * Math.min(1, h * 18);
    const g = this.box.step(h, speed, q.throttle);
    q.rpm = g.rpm; q.gear = back ? 0 : g.gear; q.shift = g.shift;
    // the pull: all the tyres will take at first, then what the engine has left over as it goes faster
    const power = want.boost ? 640 : 400, most = want.boost ? 12.5 : 9.4;
    if (!back) push = q.throttle * Math.min(most, power / Math.max(speed, 1)) * (g.shift > 0.25 ? 0.35 : 1);
    q.lock += ((want.hand ? 1 : 0) - q.lock) * Math.min(1, h * 20);
    const way = Math.sign(q.vx) * Math.min(1, speed * 2);
    const stop = way * (q.brake * 13 + q.lock * 4.2 + (1 - q.throttle) * 1.1 * smoothstep(1, 8, speed) + 0.12);
    const drag = 0.00046 * q.vx * speed, hill = -GRAVITY * road.grade * along;

    // ---------- hands: the faster, the less lock there is; and the wheels follow a slide by themselves a little
    const full = clamp(Math.atan((BASE * 19) / Math.max(speed * speed, 1)) + 0.035, 0.05, 0.56);
    const slide = speed > 4 ? Math.atan2(q.vy, speed) : 0;
    const aim = clamp(want.steer * full + clamp(slide * 0.75, -0.4, 0.4), -0.6, 0.6);
    const quick = (Math.abs(want.steer) > 0.02 ? lerp(3.4, 1.5, clamp(speed / 60)) : 4.5) * h;
    q.steer += clamp(aim - q.steer, -quick, quick);

    // ---------- tyres
    const load = GRIP * GRAVITY * (1 + speed * speed * 9e-5), shiftLoad = clamp(q.acc * 0.018, -0.16, 0.14);
    const bend = (slip, most) => -most * Math.sin(1.42 * Math.atan(10.5 * slip));
    const f = bend(Math.atan2(q.vy + NOSE * q.r, Math.max(speed, 1.5)) - q.steer * Math.sign(q.vx || 1), load * (0.5 - shiftLoad));
    // what the rear tyres spend on pushing or on a pulled handbrake they cannot spend on holding the line
    const rearMost = load * (0.53 + shiftLoad), spent = clamp(Math.abs(push) / (rearMost * 1.9), 0, 0.62);
    const b = bend(Math.atan2(q.vy - TAIL * q.r, Math.max(speed, 1.5)), rearMost * Math.sqrt(1 - spent * spent) * lerp(1.06, 0.42, q.lock));
    const ax = push - stop - drag + hill;
    if (speed > 4) {
      q.vx += (ax + q.r * q.vy - f * Math.sin(q.steer) * 0.6) * h;
      q.vy += (f * Math.cos(q.steer) + b - q.r * q.vx) * h;
      q.r += ((NOSE * f * Math.cos(q.steer) - TAIL * b) / TURN) * h;
      // the air and the electronics calm it, unless the handbrake says otherwise
      q.r *= 1 - h * lerp(2.1, 0.7, q.lock);
      q.vy *= 1 - h * lerp(0.9, 0.2, q.lock);
    } else {
      // walking pace: it simply goes where the wheels point
      q.vx += ax * h;
      if (Math.abs(q.vx) < 0.12 && !T && !back) q.vx = 0;
      const turn = (q.vx * Math.tan(q.steer)) / BASE, k = Math.min(1, h * 12);
      q.r += (turn - q.r) * k;
      q.vy += (turn * TAIL - q.vy) * k;
    }
    q.h += q.r * h;
    q.x += (cx * q.vx - cz * q.vy) * h;
    q.z += (cz * q.vx + cx * q.vy) * h;
    q.dist += q.vx * h;

    // ---------- what holds it on the road
    cx = Math.cos(q.h); cz = Math.sin(q.h);
    const before = q.vx;
    let rub = 0;
    for (const [a, side] of [[LONG, -1], [LONG, 1], [-LONG, -1], [-LONG, 1]]) {
      const rx = cx * a - cz * side * HALF, rz = cz * a + cx * side * HALF, p = nearest(q.x + rx, q.z + rz);
      if (!p) continue;
      const w = roadAt(p.s, this.edge ??= {}), [L, R] = limits(p.s, w.hw);
      let over = 0, nx = 0, nz = 0;
      if (p.u < -L) { over = -L - p.u; nx = -w.hz; nz = w.hx; } else if (p.u > R) { over = p.u - R; nx = w.hz; nz = -w.hx; }
      if (over > 0 && p.d < 30) rub = Math.max(rub, this.meet(rx, rz, nx, nz, over));
      const end = (q.x + rx - w.x) * w.hx + (q.z + rz - w.z) * w.hz;
      if (p.s > LAST + 2) this.meet(rx, rz, -w.hx, -w.hz, p.s - LAST - 2 + Math.max(0, end));
      else if (p.s < FIRST - 3) this.meet(rx, rz, w.hx, w.hz, FIRST - 3 - p.s + Math.max(0, -end));
    }
    this.others(road);
    q.scrape += (rub - q.scrape) * Math.min(1, h * (rub > q.scrape ? 60 : 9));

    // ---------- the body on its springs
    const acc = (q.vx - before) / h + ax, lat = q.r * q.vx;
    q.acc += (clamp(acc, -16, 13) - q.acc) * Math.min(1, h * 12);
    q.lat += (lat - q.lat) * Math.min(1, h * 10);
    const bump = (surface(q.s + 1.3, q.u + 0.8) - surface(q.s + 1.3, q.u - 0.1)) * 0.5, v = speed;
    const rough = (noise2(q.dist * 0.9, 3) - 0.5) * 0.05 * clamp(v / 25) + (noise2(q.dist * 0.31, 8) - 0.5) * 0.06 * clamp(v / 30);
    q.rollV += ((q.lat * -0.0038 + bump * 0.3 - q.roll) * 170 - q.rollV * 13) * h; q.roll += q.rollV * h;
    q.pitchV += ((q.acc * 0.003 + rough * 0.28 - q.pitch) * 150 - q.pitchV * 11) * h; q.pitch += q.pitchV * h;
    q.heaveV += ((rough * 0.6 - v * v * 3.4e-6 - q.heave) * 200 - q.heaveV * 13) * h; q.heave += q.heaveV * h;
    q.shake *= 1 - h * 5;
  }

  /** A corner of the car at (rx, rz) from its middle pushes `over` metres into something whose face looks along (nx, nz). Returns how hard it rubs. */
  meet(rx, rz, nx, nz, over) {
    const q = this.q, cx = Math.cos(q.h), cz = Math.sin(q.h);
    let X = cx * q.vx - cz * q.vy, Z = cz * q.vx + cx * q.vy;
    const px = X - q.r * rz, pz = Z + q.r * rx, vn = px * nx + pz * nz, arm = rx * nz - rz * nx;
    q.x += nx * over * 0.5; q.z += nz * over * 0.5;
    let rub = 0;
    if (vn < 0) {
      const j = (-vn * 1.18) / (1 + (arm * arm) / TURN), tx = -nz, tz = nx, vt = px * tx + pz * tz, drag = -Math.sign(vt) * Math.min(Math.abs(vt), j * 0.22 + 0.02);
      X += nx * j + tx * drag; Z += nz * j + tz * drag;
      q.r = clamp(q.r + (arm * j) / TURN * 0.7, -3, 3);
      q.vx = cx * X + cz * Z; q.vy = -cz * X + cx * Z;
      if (-vn > 1.2) { this.hit = Math.max(this.hit, clamp(-vn / 12)); q.shake = Math.max(q.shake, clamp(-vn / 9)); }
      rub = clamp(Math.abs(vt) / 25) * clamp(0.35 - vn * 0.2);
    }
    return rub;
  }

  /** Other people on the road: pushed along or pushed aside, never driven through. */
  others(road) {
    const q = this.q;
    for (const o of this.traffic.list) {
      const ds = o.s - q.s, du = o.u - q.u, ls = o.shape.long + LONG, lu = o.shape.wide + HALF;
      if (Math.abs(ds) >= ls || Math.abs(du) >= lu) continue;
      const cx = Math.cos(q.h), cz = Math.sin(q.h), deepS = ls - Math.abs(ds), deepU = lu - Math.abs(du);
      const dir = deepU < deepS ? [-Math.sign(du || 1) * -road.hz, -Math.sign(du || 1) * road.hx, deepU] : [-Math.sign(ds || 1) * road.hx, -Math.sign(ds || 1) * road.hz, deepS];
      const X = cx * q.vx - cz * q.vy - road.hx * o.speed, Z = cz * q.vx + cx * q.vy - road.hz * o.speed, vn = X * dir[0] + Z * dir[1];
      q.x += dir[0] * dir[2] * 0.5; q.z += dir[1] * dir[2] * 0.5;
      if (vn < 0) {
        const j = -vn * 0.72, fx = dir[0] * j, fz = dir[1] * j;
        q.vx += cx * fx + cz * fz; q.vy += -cz * fx + cx * fz;
        o.speed = clamp(o.speed - (fx * road.hx + fz * road.hz) * 0.8, 0, 30);
        this.hit = Math.max(this.hit, clamp(-vn / 14));
        q.shake = Math.max(q.shake, clamp(-vn / 12));
      }
    }
  }

  /** Between the last two steps, where the picture is. */
  state() {
    const q = this.q, w = this.was, k = this.left / STEP, o = this.out = {};
    for (const n of KEEP) o[n] = lerp(w[n], q[n], k);
    Object.assign(o, { s: q.s, u: q.u, v: o.vx, yaw: -o.h, slip: Math.abs(o.vx) > 3 ? -Math.atan2(o.vy, Math.abs(o.vx)) : 0, gear: q.gear, clip: 0 });
    o.brake = Math.max(o.brake, o.lock * 0.6);
    o.locked = q.lock > 0.5;
    o.lockedSpin = Math.floor(q.dist / 3) * 0.7;
    finish(o, standOnRoad({ x: o.x, z: o.z }, o.yaw, o.s, new THREE.Matrix4()));
    return o;
  }
}

/** How far left and right of the middle a corner of the car may go. */
function limits(s, hw) {
  const town = smoothstep(AT.gate - 30, AT.gate - 4, s), dark = inTunnel(s, 4);
  return [hw + lerp(0.44, 0.12, Math.max(town, dark)), hw + lerp(0.95, 0.12, Math.max(town, dark))];
}
