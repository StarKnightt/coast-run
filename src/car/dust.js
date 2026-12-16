// What the wheels throw up: road dust, tyre smoke, dry leaves and, against a wall, sparks; and the rubber they leave behind. Each one is born at a moment of
// the drive and lives on by itself, so the cloud behind the car at any film time can be worked out from nothing.
import * as THREE from 'three/webgpu';
import { wgslFn, attribute, varying, texture, sampler, uniform } from 'three/tsl';
import { U } from '../core/uniforms.js';
import { skyLib, shadowLib, tunnelLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';
import { clamp, smoothstep, hash } from '../core/math.js';
import { AT, TUNNEL } from '../road/path.js';

// per stream: how many live at once, how many are born each second
const STREAMS = [{ kind: 3, side: -1, count: 240, rate: 30 }, { kind: 3, side: 1, count: 240, rate: 30 }, { kind: 0, side: -1, count: 150, rate: 48 }, { kind: 0, side: 1, count: 150, rate: 48 }, { kind: 1, side: 0, count: 64, rate: 22 }, { kind: 2, side: 0, count: 40, rate: 80 }];

const place = wgslFn(/* wgsl */`
fn place(q: vec2f, at: vec4f, vel: vec4f, kind: vec4f, time: f32, cam: vec3f) -> vec3f {
  let age = time - at.w;
  let life = kind.w;
  if (age < 0.0 || age > life || kind.z <= 0.0) { return vec3f(0.0, -900.0, 0.0); }
  // a black line lying on the road, as long as the wheel slid while it was laid
  if (kind.x > 2.5) { let d = normalize(vel.xz); return at.xyz + vec3f(d.x * q.x * vel.w - d.y * q.y * 0.135, 0.0, d.y * q.x * vel.w + d.x * q.y * 0.135); }
  let slow = select(1.7, 0.9, kind.x > 0.5);
  var p = at.xyz + vel.xyz * (1.0 - exp(-age * slow)) / slow;
  let v = normalize(p - cam);
  let right = normalize(cross(v, vec3f(0.0, 1.0, 0.0)));
  let up = cross(right, v);
  if (kind.x < 0.5) {
    p += vec3f(0.5, 0.28, -0.2) * age;
    // thick smoke boils up off the tyre and swells as it goes
    let thick = smoothstep(0.3, 0.7, kind.z);
    p.y += thick * 0.5 * age;
    let size = vel.w * (0.3 + (1.35 + 0.75 * thick) * sqrt(age));
    let a = kind.y * 6.28 + age * (kind.y - 0.5) * 1.6;
    return p + (right * (q.x * cos(a) - q.y * sin(a)) + up * (q.x * sin(a) + q.y * cos(a))) * size;
  }
  p.y = max(p.y - 4.9 * age * age * select(0.34, 1.0, kind.x > 1.5), at.y + 0.012);
  if (kind.x > 1.5) {
    let dir = normalize(vel.xyz - vec3f(0.0, 9.8 * age, 0.0));
    return p + dir * q.x * 0.10 + normalize(cross(dir, v)) * q.y * 0.006;
  }
  // a leaf turns over and over
  let fly = min(age, 1.6);
  let a = kind.y * 40.0 + fly * (6.0 + kind.y * 9.0);
  let b = kind.y * 17.0 + fly * (5.0 + 8.0 * fract(kind.y * 7.0));
  let e1 = vec3f(cos(a), sin(a) * 0.6, sin(b) * 0.7);
  let e2 = normalize(cross(e1, vec3f(sin(b), 0.8, cos(b))));
  return p + (normalize(e1) * q.x + e2 * q.y * 0.6) * vel.w + vec3f(sin(age * 5.0 + kind.y * 9.0), 0.0, cos(age * 4.0)) * 0.1 * min(age, 1.0);
}
`);

const look = wgslFn(/* wgsl */`
fn look(wp: vec3f, q: vec2f, at: vec4f, kind: vec4f, time: f32, cam: vec3f, nz: texture_2d<f32>, sr: sampler, ${LIGHT_PARAMS}) -> vec4f {
  let age = (time - at.w) / kind.w;
  let V = normalize(wp - cam);
  let mu = max(dot(V, SUN), 0.0);
  let day = daylight(wp);
  if (kind.x > 2.5) {
    let edge = smoothstep(1.0, 0.72, abs(q.y)) * (0.75 + 0.5 * textureSampleLevel(nz, sr, wp.xz * 1.9, 0.0).r);
    return vec4f(aerial(vec3f(0.017, 0.016, 0.016) * (SUNCOL * sunAt(wp, 1.0, smat, smap, sh, wmat, wmap, cmat, cmap) * SUN.y + SKYAMB * day + lampLight(wp)), cam, wp), clamp(kind.z * edge * smoothstep(1.0, 0.8, age), 0.0, 0.85));
  }
  if (kind.x > 1.5) { return vec4f(vec3f(9.0, 4.2, 1.1) * (1.0 - age), (1.0 - age) * (1.0 - abs(q.y))); }
  let sun = sunAt(wp, 1.5, smat, smap, sh, wmat, wmap, cmat, cmap);
  if (kind.x > 0.5) {
    if (abs(q.y) > 1.0 - q.x * q.x) { discard; }
    var c = mix(vec3f(0.23, 0.12, 0.035), vec3f(0.14, 0.15, 0.04), fract(kind.y * 13.0));
    if (fract(kind.y * 29.0) < 0.2) { c = vec3f(0.5, 0.05, 0.2); }
    c = c * (SUNCOL * sun * (0.35 + 0.5 * mu) + SKYAMB * day + lampLight(wp));
    return vec4f(aerial(c, cam, wp), smoothstep(1.0, 0.8, age) * smoothstep(1.5, 5.0, length(wp - cam)));
  }
  let r = length(q);
  let n = textureSampleLevel(nz, sr, q * 0.11 + vec2f(kind.y * 7.3, kind.y * 3.1) + age * 0.03, 0.0);
  let fine = textureSampleLevel(nz, sr, q * 0.37 + vec2f(kind.y * 3.9, kind.y * 8.7) - age * 0.05, 0.0);
  var a = smoothstep(1.0, 0.1, r + (n.r - 0.5) * 0.9 + (fine.r - 0.5) * 0.7) * (0.45 + 0.8 * n.g);
  // smoke hangs in curds with gaps between them, not as one even bank
  a *= mix(1.0, 0.35 + 1.1 * smoothstep(0.36, 0.62, fine.g * 0.55 + n.b * 0.45), smoothstep(0.3, 0.6, kind.z));
  a *= kind.z * smoothstep(0.0, 0.05, age) * pow(1.0 - age, 1.6);
  // never a wall of fog in front of the lens
  a *= smoothstep(0.6, 3.0, length(wp - cam));
  // burnt rubber is paler than road dust; the light that gets through is strongest where the cloud is thin
  let smoke = smoothstep(0.3, 0.6, kind.z);
  let tone = mix(vec3f(0.60, 0.50, 0.38), vec3f(0.74, 0.71, 0.67), smoke) * (1.0 - 0.35 * smoke * smoothstep(0.6, 0.0, r) * (0.5 + n.b));
  // the top and the edge toward the sun are bright, its own shade gathers low down
  let lit = mix(1.0, (0.42 + 0.85 * smoothstep(0.1, 1.9, wp.y - at.y)) * (0.75 + 0.5 * fine.r), smoke);
  let c = tone * (SUNCOL * sun * lit * (0.16 + 0.10 * smoke + 0.75 * pow(mu, 5.0)) + mix(SKYAMB, GNDAMB, 0.4) * day * 1.1 + lampLight(wp) * 0.7);
  return vec4f(aerial(c, cam, wp), clamp(a, 0.0, 0.88));
}
`, [skyLib, shadowLib, tunnelLib]);

export class Dust {
  constructor(deps) {
    const total = STREAMS.reduce((n, s) => n + s.count, 0), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = total;
    const attr = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.at = attr('aAt');
    this.vel = attr('aVel');
    this.kind = attr('aKind');
    this.born = new Float64Array(total).fill(-1);
    const m = new THREE.NodeMaterial(), nz = texture(deps.noise2D), q = attribute('position', 'vec3').xy, at = attribute('aAt', 'vec4'), vel = attribute('aVel', 'vec4'), kind = attribute('aKind', 'vec4');
    this.time = uniform(0);
    const wp = place({ q, at, vel, kind, time: this.time, cam: U.camPos });
    m.positionNode = wp;
    m.fragmentNode = look({ wp: varying(wp, 'vDustP'), q: varying(q, 'vDustQ'), at: varying(at, 'vDustA'), kind: varying(kind, 'vDustK'), time: this.time, cam: U.camPos, nz, sr: sampler(nz), ...lightInputs(deps) });
    m.side = THREE.DoubleSide;
    m.transparent = true;
    m.depthWrite = false;
    // the picture's distance channel stays what is behind it
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.SrcAlphaFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  clear() { this.born.fill(-1); this.kind.array.fill(0); this.kind.needsUpdate = true; }

  /** `source(t)`: the car at a moment of the past (see `wheels` below), or null if it was not there. */
  update(t, source) {
    this.time.value = t;
    let base = 0, fresh = false;
    for (const st of STREAMS) {
      const now = Math.floor(t * st.rate);
      for (let i = 0; i < st.count; i++) {
        const n = now - ((((now - i) % st.count) + st.count) % st.count), slot = base + i;
        if (this.born[slot] === n) continue;
        this.born[slot] = n;
        fresh = true;
        this.birth(slot, st, n / st.rate, n, n >= 0 ? source(n / st.rate) : null, st.kind === 3 && n > 0 ? source((n - 1) / st.rate) : null);
      }
      base += st.count;
    }
    if (fresh) for (const a of [this.at, this.vel, this.kind]) a.needsUpdate = true;
  }

  birth(slot, st, t, n, c, was) {
    const r = (k) => hash(n * 1.37 + k * 17.1 + st.side * 5.3 + st.kind * 91);
    if (!c) { this.kind.setXYZW(slot, 0, 0, 0, 1); return; }
    const v = Math.abs(c.v), side = st.side || (r(1) < 0.5 ? -1 : 1), f = [Math.cos(c.yaw), -Math.sin(c.yaw)], x = -1.35, z = side * 0.84;
    const px = c.x + f[0] * x - f[1] * z, pz = c.z + f[1] * x + f[0] * z, tunnel = smoothstep(TUNNEL.s0 - 5, TUNNEL.s0 + 5, c.s) * (1 - smoothstep(TUNNEL.s1 - 5, TUNNEL.s1 + 5, c.s)), town = smoothstep(AT.gate - 30, AT.gate, c.s);
    const go = c.v * 0.16;
    if (st.kind === 3) {
      // from where this wheel was a moment ago to where it is now, so the pieces join up whichever way the car is turning
      if (!was) { this.kind.setXYZW(slot, 3, 0, 0, 1); return; }
      const g = [Math.cos(was.yaw), -Math.sin(was.yaw)], ax = was.x + g[0] * x - g[1] * z, az = was.z + g[1] * x + g[0] * z, gone = Math.hypot(px - ax, pz - az);
      if (gone < 0.02 || gone > 4) { this.kind.setXYZW(slot, 3, 0, 0, 1); return; }
      const dx = (px - ax) / gone, dz = (pz - az) / gone, half = gone / 2;
      const bite = clamp(Math.abs(c.slip) * 4 - 0.5) * smoothstep(2, 6, v) + (c.locked ? 0.8 * smoothstep(2, 8, v) : 0) + clamp(c.brake - 0.85) * 2 * smoothstep(6, 16, v);
      this.at.setXYZW(slot, (px + ax) / 2, (c.y + was.y) / 2 + 0.045, (pz + az) / 2, t);
      this.vel.setXYZW(slot, dx, 0, dz, half + 0.001);
      this.kind.setXYZW(slot, 3, r(6), clamp(bite * 0.8, 0, 0.8) < 0.05 ? 0 : clamp(bite * 0.8, 0, 0.8), st.count / st.rate);
      return;
    }
    if (st.kind === 0) {
      const rim = smoothstep(c.hw - 1.5, c.hw - 0.5, Math.abs(c.u + side * 0.84)) * smoothstep(12, 35, v), slide = clamp(Math.abs(c.slip) * 2.6 - 0.22) * smoothstep(5, 14, v) + (c.locked ? smoothstep(4, 12, v) * 0.6 : 0);
      const thick = clamp((0.05 * smoothstep(18, 55, v) + rim * 0.34) * (1 - 0.6 * town) * (1 - 0.7 * tunnel) + clamp(slide, 0, 1.2) * 0.62 + clamp(c.brake - 0.8) * smoothstep(8, 20, v) * 0.07, 0, 0.8), long = 1.65 + 1.4 * smoothstep(0.3, 0.6, thick);
      this.at.setXYZW(slot, px, c.y + 0.12, pz, t);
      this.vel.setXYZW(slot, f[0] * go * 2 + (r(2) - 0.5) * 2 - f[1] * side * 1.2, 0.2 + r(3) * 0.6, f[1] * go * 2 + (r(4) - 0.5) * 2 + f[0] * side * 1.2, 0.55 + r(5) * 0.45);
      this.kind.setXYZW(slot, 0, r(6), thick * (0.6 + r(7) * 0.6), long);
    } else if (st.kind === 1) {
      const there = r(8) < 0.75 * (1 - tunnel) ? smoothstep(14, 32, v) : 0;
      this.at.setXYZW(slot, px + (r(2) - 0.5) * 1.6, c.y + 0.04, pz + (r(4) - 0.5) * 1.6, t);
      this.vel.setXYZW(slot, f[0] * go * 1.6 + (r(2) - 0.5) * 5, 1.2 + r(3) * 3.2, f[1] * go * 1.6 + (r(4) - 0.5) * 5, 0.035 + r(5) * 0.035);
      this.kind.setXYZW(slot, 1, r(6), there > 0.3 ? 1 : 0, 2.8);
    } else {
      const s = Math.sign(c.u) || 1;
      this.at.setXYZW(slot, c.x + f[0] * 1.6 - f[1] * s * 1.0, c.y + 0.25 + r(3) * 0.3, c.z + f[1] * 1.6 + f[0] * s * 1.0, t);
      this.vel.setXYZW(slot, f[0] * c.v * 0.55 + (r(2) - 0.5) * 5, 1 + r(5) * 3.4, f[1] * c.v * 0.55 + (r(4) - 0.5) * 5, 1);
      this.kind.setXYZW(slot, 2, r(6), (c.scrape || 0) > 0.12 && r(7) < c.scrape * 1.6 ? 1 : 0, 0.35 + r(8) * 0.3);
    }
  }
}

/** The little of the car's state that dust needs. */
export const wheels = (car, hw) => ({ x: car.pos.x, y: car.pos.y, z: car.pos.z, yaw: car.yaw, v: car.v, s: car.s, u: car.u, hw, slip: car.slip, brake: car.brake, scrape: car.scrape || 0, locked: !!car.locked });
