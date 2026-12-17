// Everyone else on the road: an old hatchback, a delivery van and two scooters, taking their time. In the film each is a
// function of film time. On a drive they keep to their lane, and whoever falls far behind turns up again far ahead.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { rng, clamp } from '../core/math.js';
import { roadAt, surface, offRoad, AT, ROAD_LENGTH } from '../road/path.js';
import { stand, CUTS, FILM_LENGTH } from './run.js';
import { loadModel } from './car.js';
import { carMaterial, contactMaterial } from './material.js';
import { CAST } from './cast.js';
import { cameraAt } from '../film/camera.js';
import file from './traffic.glb?url';

const SHAPE = {
  hatch: { wheels: [[1.05, 0.645], [1.05, -0.645], [-1, 0.645], [-1, -0.645]], r: 0.272, long: 1.7, wide: 0.76 },
  van: { wheels: [[1.36, 0.76], [1.36, -0.76], [-1.22, 0.76], [-1.22, -0.76]], r: 0.31, long: 2.05, wide: 0.9 },
  scooter: { wheels: [[0.5, 0], [-0.6, 0]], r: 0.215, long: 0.9, wide: 0.35 },
};

/** Which of these places have nothing standing on them: no wall, pot, crate or barrel between knee and shoulder within a metre. */
function room(buildings, spots) {
  const free = spots.map(() => true), R = 0.95;
  for (const { geometry: g } of buildings) {
    const s = g.boundingSphere || (g.computeBoundingSphere(), g.boundingSphere), near = spots.map((_, i) => i).filter((i) => free[i] && Math.hypot(spots[i][0] - s.center.x, spots[i][2] - s.center.z) < s.radius + 2);
    if (!near.length) continue;
    const p = g.attributes.position, ix = g.index;
    for (let t = 0; t < ix.count; t += 3) {
      const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2);
      const xa = p.getX(a), xb = p.getX(b), xc = p.getX(c), za = p.getZ(a), zb = p.getZ(b), zc = p.getZ(c), x0 = Math.min(xa, xb, xc), x1 = Math.max(xa, xb, xc), z0 = Math.min(za, zb, zc), z1 = Math.max(za, zb, zc);
      for (const i of near) {
        const [x, y, z] = spots[i];
        if (!free[i] || x0 > x + R || x1 < x - R || z0 > z + R || z1 < z - R) continue;
        const ya = p.getY(a), yb = p.getY(b), yc = p.getY(c);
        if (Math.max(ya, yb, yc) > y + 0.16 && Math.min(ya, yb, yc) < y + 1.1) free[i] = false;
      }
    }
  }
  return free;
}

export class Traffic {
  async build(deps, probe, buildings) {
    const geo = await loadModel(file);
    this.group = new THREE.Group();
    this.list = CAST.map((c, i) => {
      const near = uniform(1), mat = carMaterial(deps, probe, { paint: c.paint, cloth: c.cloth, near, grime: 1 }), shape = SHAPE[c.kind], group = new THREE.Group();
      const body = new THREE.Mesh(geo[c.kind], mat), wheels = shape.wheels.map(([x, z]) => { const w = new THREE.Mesh(geo[`${c.kind}_wheel`], mat); w.position.set(x, shape.r, z); w.rotation.order = 'YXZ'; w.userData.side = z > 0; return w; });
      group.add(body, ...wheels);
      if (c.kind === 'scooter') group.add(new THREE.Mesh(geo.rider, mat));
      const shade = new THREE.Mesh(new THREE.PlaneGeometry(shape.long * 2 + 0.7, shape.wide * 2 + 0.7).rotateX(-Math.PI / 2).translate(0, 0.02, 0), contactMaterial(shape.long * 2 + 0.7, shape.wide * 2 + 0.7));
      group.add(shade);
      group.matrixAutoUpdate = false;
      this.group.add(group);
      return { ...c, shape, group, wheels, near, s: 150 + i * 190, u: 1.75, speed: c.v, matrix: group.matrix, pos: new THREE.Vector3(), gone: 0, knock: 0 };
    });
    this.casters = this.list.flatMap((v) => v.group.children.filter((m) => !m.material.transparent));
    this.parked = this.park(geo, deps, probe, buildings);
    return this;
  }

  /** Scooters left along the streets and the quay. */
  park(geo, deps, probe, buildings) {
    const r = rng(312), out = [], paints = [[0.36, 0.5, 0.46], [0.6, 0.57, 0.48], [0.5, 0.05, 0.03], [0.1, 0.16, 0.24]], places = paints.map(() => []);
    const spots = [];
    const put = (s, side, off) => { const q = roadAt(s, {}), u = side * (q.hw + off); spots.push([q.x - q.hz * u, q.y + 0.13, q.z + q.hx * u, Math.atan2(-q.hz, q.hx) + side * (1.1 + r() * 0.3)]); };
    for (const s of [1936, 1938.2, 1940]) put(s, 1, 1.5);
    for (const s of [1988, 2108, 2109.3, 2110.5, 2150, 2151.4, 2196, 2197.2, 2198.6]) put(s, 1, s < 2000 ? 1.4 : 1.6);
    for (let s = AT.quay - 4; s < AT.quayEnd - 14; s += 9 + r() * 9) for (let i = 0, n = 2 + ((r() * 4) | 0), side = r() < 0.5 ? -1 : 1; i < n; i++) put(s + i * 1.15, side, 1.4);
    for (let s = AT.gate + 12; s < AT.quay - 16; s += 7 + r() * 9) { const side = r() < 0.5 ? -1 : 1; for (let i = 0, n = 1 + ((r() * 3) | 0); i < n; i++) put(s + i * 1.2, side, 1.45); }
    const free = room(buildings, spots);
    // none where the film camera brushes past: that close, one is a flash in a single frame
    for (let t = CUTS[CUTS.length - 1]; t < FILM_LENGTH; t += 1 / 30) { const { pos } = cameraAt(t); spots.forEach(([x, y, z], i) => { if (Math.hypot(x - pos.x, z - pos.z) < 2.2 && pos.y - y < 2.6) free[i] = false; }); }
    for (const [x, y, z, a] of spots.filter((_, i) => free[i])) if (offRoad(x, z) > 1.1) places[(r() * 4) | 0].push(new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(-0.16)).setPosition(x, y, z));
    places.forEach((list, i) => {
      if (!list.length) return;
      const mat = carMaterial(deps, probe, { paint: paints[i], near: uniform(0.25), grime: 1, lights: uniform(new THREE.Vector4(0.1, 0.05, 0, 0)) });
      const mesh = new THREE.InstancedMesh(geo.scooter, mat, list.length), wheels = new THREE.InstancedMesh(geo.scooter_wheel, mat, list.length * 2), m = new THREE.Matrix4();
      list.forEach((p, k) => { mesh.setMatrixAt(k, p); SHAPE.scooter.wheels.forEach(([x], j) => wheels.setMatrixAt(k * 2 + j, m.copy(p).multiply(new THREE.Matrix4().makeTranslation(x, 0.215, 0)))); });
      for (const o of [mesh, wheels]) { o.computeBoundingSphere(); out.push(o); }
    });
    return out;
  }

  place(v, s, u, dir, dist) {
    const q = {}, road = {};
    roadAt(clamp(s, 0, ROAD_LENGTH), q);
    const yaw = Math.atan2(-q.hz * dir, q.hx * dir);
    stand({ x: q.x - q.hz * u, z: q.z + q.hx * u }, yaw, (x, z) => {
      const dx = x - q.x, dz = z - q.z, a = dx * q.hx + dz * q.hz, b = -dx * q.hz + dz * q.hx;
      roadAt(clamp(s + a, 0, ROAD_LENGTH), road);
      return road.y + surface(s + a, b, road.bank);
    }, v.group.matrix);
    if (v.kind === 'scooter') v.group.matrix.multiply(new THREE.Matrix4().makeRotationX(clamp(q.k * dir * v.speed * v.speed * 0.1, -0.35, 0.35)));
    v.pos.setFromMatrixPosition(v.group.matrix);
    for (const w of v.wheels) w.rotation.set(0, w.userData.side ? Math.PI : 0, (w.userData.side ? 1 : -1) * dist / v.shape.r);
    v.group.updateMatrixWorld(true);
  }

  film(t, car) {
    for (const v of this.list) {
      const [at, s0, u, speed] = v.film, s = s0 + speed * (t - at);
      v.group.visible = Math.abs(t - at) < 9 && s > 0 && s < ROAD_LENGTH;
      if (v.group.visible) { this.place(v, s, u, Math.sign(speed) || 1, speed * t); v.near.value = this.fade(v, car); }
    }
  }

  fade(v, car) { return clamp(1.25 - v.pos.distanceTo(car.pos) / 22, 0.12, 1); }

  /** Put them back on the road round someone driving from `s`. */
  spread(s) { this.list.forEach((v, i) => { v.s = ((s + 130 + i * 230) % 2150) + 40; v.gone = 0; }); }

  live(dt, car) {
    for (const v of this.list) {
      // slower in the streets and the sharp corners
      const q = roadAt(v.s, {}), want = Math.min(v.v, v.s > AT.gate - 40 ? 7 : 99, Math.sqrt(3.2 / Math.max(Math.abs(q.k), 1e-3)));
      // nobody drives into the car if it stands in the way
      const gap = car.s - v.s, blocked = gap > 0 && gap < 9 && Math.abs(car.u - v.u) < 1.7 && car.v < want;
      v.speed += clamp((blocked ? 0 : want) - v.speed, -6 * dt, 2.5 * dt);
      v.s += v.speed * dt;
      v.gone += v.speed * dt;
      v.u = clamp(q.hw - 1.35, 0.9, 1.8);
      if (v.s > AT.mole - 30 || car.s - v.s > 220) {
        let s = car.s + 320 + this.list.indexOf(v) * 45;
        if (s > AT.mole - 60) s = 40 + this.list.indexOf(v) * 60;
        if (Math.abs(s - car.s) > 200) v.s = s;
        else v.s = Math.min(v.s, AT.mole - 30);
      }
      v.group.visible = true;
      this.place(v, v.s, v.u, 1, v.gone);
      v.near.value = this.fade(v, car);
    }
  }
}
