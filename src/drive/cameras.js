// Three ways to watch your own driving: a chase car close behind, the bumper, and a drone over the road.
import * as THREE from 'three/webgpu';
import { clamp, lerp, smoothstep } from '../core/math.js';
import { roadAt, nearest, inTunnel, AT, ROAD_LENGTH } from '../road/path.js';
import { shake } from '../film/camera.js';

export const VIEWS = ['chase', 'bumper', 'drone'];
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class DriveCamera {
  constructor() { this.view = 0; this.ready = false; this.yaw = 0; this.pitch = 0; this.idle = 9; }

  /** Mouse look: swing round the car, and drift back behind it a moment after the mouse goes still. */
  mouse(dx, dy) {
    this.yaw = turn(0, this.yaw - dx * 0.0032);
    this.pitch = clamp(this.pitch + dy * 0.0024, -0.12, 0.95);
    this.idle = 0;
  }

  next() { this.view = (this.view + 1) % VIEWS.length; this.ready = false; }

  update(dt, car, t, boost) {
    const k = (rate) => 1 - Math.exp(-rate * dt), v = Math.abs(car.v), first = !this.ready;
    // where it is going rather than where it points, so a slide is seen from outside
    const going = v > 4 && car.v > 0 ? car.h + Math.atan2(car.vy, car.vx) * 0.55 : car.h;
    if (first) Object.assign(this, { ready: true, a: going, y: car.pos.y, lag: 0, rush: 0, lean: 0, ds: car.s, du: car.u, dir: 1 });
    this.a += turn(this.a, going) * k(lerp(5, 8.5, clamp(v / 40)));
    this.y += (car.pos.y - this.y) * k(14);
    this.lag += (clamp(car.acc, -13, 12) * 0.055 - this.lag) * k(3.2);
    this.rush += ((boost ? 1 : 0) * clamp(v / 15) - this.rush) * k(boost ? 3 : 2);
    this.lean += (clamp(car.lat * 0.07, -1.3, 1.3) - this.lean) * k(5);
    this.idle += dt;
    if (this.idle > 1.6) { this.yaw += turn(this.yaw, 0) * k(2.4); this.pitch += (0 - this.pitch) * k(2.4); }
    const c = Math.cos(this.a), s = Math.sin(this.a), wide = 11 * clamp(v / 80) + 8 * this.rush;
    const at = (ahead, up, right = 0) => new THREE.Vector3(car.pos.x + c * ahead - s * right, this.y + up, car.pos.z + s * ahead + c * right);
    let pose;
    if (VIEWS[this.view] === 'bumper') {
      const body = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(car.body);
      const yw = clamp(this.yaw, -2.2, 2.2);
      pose = { pos: body(2.3, 0.56, 0), look: body(2.3 + 10 * Math.cos(yw), 0.72 - 6 * this.pitch, -10 * Math.sin(yw)), fov: 62 + wide * 0.8, roll: -this.lean * 0.5 };
    } else {
      const back = 5.35 + this.lag + v * 0.008, ya = this.a + this.yaw, flat = Math.cos(this.pitch) * back;
      const orbit = new THREE.Vector3(car.pos.x - Math.cos(ya) * flat, this.y + 1.52 + Math.sin(this.pitch) * back, car.pos.z - Math.sin(ya) * flat);
      pose = { pos: orbit, look: at(4.2 * Math.max(0, Math.cos(this.yaw)), 0.86), fov: 50 + wide, roll: this.lean * Math.max(0, Math.cos(this.yaw)) };
      // stay between the walls
      const p = nearest(pose.pos.x, pose.pos.z);
      if (p) {
        const r = roadAt(p.s, {}), dark = inTunnel(p.s, 5), town = smoothstep(AT.gate - 20, AT.gate, p.s), most = r.hw + lerp(lerp(3.2, 0.5, town), 0.1, dark);
        const u = clamp(p.u, -Math.min(most, r.hw + lerp(0.3, 0.6, town)), Math.min(most, r.hw + 0.6)) - p.u;
        pose.pos.x -= r.hz * u; pose.pos.z += r.hx * u;
        pose.pos.y = Math.max(pose.pos.y, r.y + 0.45);
      }
      // pushed in by a wall while looking round: go up over the car, never into it
      const near = Math.hypot(pose.pos.x - car.pos.x, pose.pos.z - car.pos.z);
      if (near < 3.6) pose.pos.y = Math.max(pose.pos.y, car.pos.y + 1.4 + (3.6 - near) * 0.9);
      if (VIEWS[this.view] === 'drone') {
        const facing = Math.cos(car.h) * roadAt(car.s, {}).hx + Math.sin(car.h) * roadAt(car.s).hz;
        this.dir += (Math.sign(facing) - this.dir) * k(1.2);
        this.ds += (car.s - this.ds) * k(5);
        this.du += (car.u - this.du) * k(2);
        // it keeps to the line of the road, high up, and comes down to follow through the rock
        const s = clamp(this.ds - this.dir * (17 + v * 0.05), 0, ROAD_LENGTH), r = roadAt(s, {}), dark = Math.max(inTunnel(car.s, 60), inTunnel(s, 30)), town = smoothstep(AT.gate - 50, AT.gate + 10, car.s) * (1 - smoothstep(AT.quay - 20, AT.quay + 10, car.s));
        const high = lerp(9.5, 15, town), far = new THREE.Vector3(r.x - r.hz * this.du * 0.5, lerp(r.y, this.y, 0.5) + high, r.z + r.hx * this.du * 0.5);
        const e = smoothstep(0, 1, dark);
        pose.pos.lerpVectors(far, pose.pos, e);
        pose.look.lerpVectors(at(5 + v * 0.06, 0.3), pose.look, e);
        pose.fov = lerp(46 + wide * 0.6, pose.fov, e);
      }
    }
    shake(pose, t, v, VIEWS[this.view] === 'drone' ? 0.35 : 1 + this.rush * 0.5);
    // a knock is felt
    const knock = car.shake;
    pose.pos.y += Math.sin(t * 71) * 0.05 * knock;
    pose.look.x += Math.sin(t * 83) * 0.2 * knock;
    pose.look.y += Math.sin(t * 97 + 1) * 0.2 * knock;
    return pose;
  }
}
