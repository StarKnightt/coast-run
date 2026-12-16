// The haze that shows the sun's beams where roofs, rock and the tunnel's mouth cut into it, marched at reduced resolution.
// The result is cleaned up twice, by a depth-aware upscale and by folding each frame into a reprojected history, so it
// stays soft and never blocky.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, samplerComparison, uniform, screenCoordinate } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { makePass, runPass, makeTarget } from '../core/gpu.js';
import { skyLib, shadowLib, tunnelLib } from '../sky/lib.js';
import { SPLIT } from '../core/shadow.js';

const airMarch = wgslFn(/* wgsl */`
fn airMarch(p: vec2f, res: vec2f, jit2: vec2f, frame: f32, src: texture_2d<f32>, s: sampler, blue: texture_2d<f32>,
  cam: vec3f, fwd: vec3f, right: vec3f, up: vec3f, tanh: vec2f,
  smap: texture_depth_2d, sh: sampler_comparison, smat: mat4x4f, cmap: texture_depth_2d, cmat: mat4x4f, airSteps: f32) -> vec4f {
  let uv = p / res + jit2;
  let a = textureSampleLevel(src, s, uv, 0.0).a;
  let dist = exp(clamp(a, 2.0, 12.2) - 2.0);
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let rd = normalize(fwd + right * ndc.x * tanh.x + up * ndc.y * tanh.y);
  let grain = textureLoad(blue, vec2i(p) % 64, 0).r;
  let j = fract(grain + frame * 0.6180339887);
  let mu = dot(rd, SUN);
  let reach = min(dist, 900.0);
  let n2 = i32(airSteps);
  var glow = 0.0;
  var prev = 0.0;
  for (var i = 0; i < n2; i++) {
    let f = (f32(i) + j) / f32(n2);
    let t = reach * f * f;
    let dt = t - prev;
    prev = t;
    let q = cam + rd * t;
    let thick = exp(-max(q.y, 0.0) / 150.0) + 0.16;
    var lit = 1.0;
    let east = q.x >= ${SPLIT.toFixed(1)};
    var sc = smat * vec4f(q, 1.0);
    if (east) { sc = cmat * vec4f(q, 1.0); }
    let pr = vec3f(sc.x * 0.5 + 0.5, 0.5 - sc.y * 0.5, sc.z);
    if (all(pr > vec3f(0.0)) && all(pr < vec3f(1.0))) {
      if (east) { lit = textureSampleCompareLevel(cmap, sh, pr.xy, pr.z - 0.0006); } else { lit = textureSampleCompareLevel(smap, sh, pr.xy, pr.z - 0.0006); }
    }
    // exhaust and dust hang in the tunnel, so the light coming in at its mouth stands in the air
    let hang = 1.0 + 9.0 * (1.0 - daylight(q));
    glow += lit * thick * dt * hang;
  }
  let g = 0.55;
  let ph = (1.0 - g * g) / (12.5663706 * pow(1.0 + g * g - 2.0 * g * mu, 1.5)) * 0.6 + 0.03;
  return vec4f(SUNCOL * vec3f(1.0, 0.94, 0.86) * glow * ph * 0.0003, 1.0);
}
`, [skyLib, shadowLib, tunnelLib]);

const resolve = wgslFn(/* wgsl */`
fn airResolve(p: vec2f, res: vec2f, low: vec2f, jit2: vec2f, src: texture_2d<f32>, cur: texture_2d<f32>, old: texture_2d<f32>, s: sampler,
  cam: vec3f, fwd: vec3f, right: vec3f, up: vec3f, tanh: vec2f, prevVP: mat4x4f, blend: f32) -> vec4f {
  let uv = p / res;
  let here = min(textureSampleLevel(src, s, uv, 0.0).a, 12.2);
  let at = (uv - jit2) * low - 0.5;
  let c0 = floor(at + 0.5);
  var sum = vec4f(0.0);
  var wsum = 0.0;
  var m2 = vec4f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let cell = clamp(c0 + vec2f(f32(x), f32(y)), vec2f(0.0), low - 1.0);
      let c = tame(textureLoad(cur, vec2i(cell), 0));
      let z = min(textureSampleLevel(src, s, (cell + 0.5) / low + jit2, 0.0).a, 12.2);
      let same = exp(-abs(z - here) * 7.0);
      let off = cell - at;
      // the window fades to nothing at its rim, so neither the picture nor what history may keep ever jumps from cell to cell
      let e = max(vec2f(1.0) - off * off / 2.25, vec2f(0.0));
      let w = e.x * e.x * e.y * e.y * same + 1e-5;
      sum += c * w;
      m2 += c * c * w;
      wsum += w;
    }
  }
  let now = sum / wsum;
  let spread = sqrt(max(m2 / wsum - now * now, vec4f(0.0))) * 1.5 + vec4f(0.003);
  if (blend > 0.99) { return wild(now); }
  // where was this bit of air last frame
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let rd = normalize(fwd + right * ndc.x * tanh.x + up * ndc.y * tanh.y);
  let dist = min(exp(here - 2.0), 260.0);
  let q = prevVP * vec4f(cam + rd * dist, 1.0);
  if (q.w <= 0.0) { return wild(now); }
  let back = vec2f(q.x / q.w * 0.5 + 0.5, 0.5 - q.y / q.w * 0.5);
  if (any(back < vec2f(0.0)) || any(back > vec2f(1.0))) { return wild(now); }
  let was = clamp(tame(textureSampleLevel(old, s, back, 0.0)), now - spread, now + spread);
  return wild(mix(was, now, blend));
}
// Everything here is averaged as the eye will see it, not as raw light: a rim ten times brighter than white would
// otherwise turn every half-covered pixel along its edge fully white, and the edge into a staircase.
fn tame(c: vec4f) -> vec4f { return vec4f(c.rgb / (1.0 + max(c.r, max(c.g, c.b))), c.a); }
fn wild(c: vec4f) -> vec4f { return vec4f(c.rgb / max(1.0 - max(c.r, max(c.g, c.b)), 0.02), c.a); }
`);

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Air {
  constructor(renderer, { blue, shadow, coastShadow }) {
    this.renderer = renderer;
    this.parts = { blue, shadow, coastShadow };
    this.u = {
      low: uniform(new THREE.Vector2(4, 4)), jitter: uniform(new THREE.Vector2()), frame: uniform(0), blend: uniform(1),
      airSteps: uniform(config.airSteps),
    };
    this.count = 0;
    this.fresh = true;
    this.lastPos = new THREE.Vector3();
    this.lastDir = new THREE.Vector3();
  }

  setSize(w, h, srcTexture, post) {
    this.dispose();
    const lw = Math.ceil(w / config.volScale), lh = Math.ceil(h / config.volScale);
    this.low = makeTarget(lw, lh);
    this.hist = [makeTarget(w, h), makeTarget(w, h)];
    this.u.low.value.set(lw, lh);
    const { blue, shadow, coastShadow } = this.parts, src = texture(srcTexture);
    const smap = texture(shadow.map);
    const view = { cam: post.cam, fwd: post.fwd, right: post.right, up: post.up, tanh: post.tanh };
    this.marchPass = makePass(airMarch({
      p: screenCoordinate.xy, res: this.u.low, jit2: this.u.jitter, frame: this.u.frame, src, s: sampler(src), blue: texture(blue), ...view,
      smap, sh: samplerComparison(smap), smat: U.shadowMat, cmap: texture(coastShadow.map), cmat: U.coastMat, airSteps: this.u.airSteps,
    }));
    this.old = texture(this.hist[0].texture);
    this.resolvePass = makePass(resolve({
      p: screenCoordinate.xy, res: post.res, low: this.u.low, jit2: this.u.jitter, src, cur: texture(this.low.texture), old: this.old, s: sampler(src), ...view,
      prevVP: post.prevVP, blend: this.u.blend,
    }));
    this.index = 0;
    this.fresh = true;
  }

  /** `still` draws a single frame with no history (stills converge by calling it several times). */
  render(camera, { reset = false, blend = 0.1 } = {}) {
    const r = this.renderer, u = this.u;
    this.count++;
    const k = (this.count % 16) + 1;
    u.jitter.value.set((halton(k, 2) - 0.5) / u.low.value.x, (halton(k, 3) - 0.5) / u.low.value.y);
    u.frame.value = this.count % 64;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const jumped = reset || this.fresh || camera.position.distanceTo(this.lastPos) > 12 || dir.dot(this.lastDir) < 0.97;
    u.blend.value = jumped ? 1 : blend;
    this.lastPos.copy(camera.position);
    this.lastDir.copy(dir);
    this.fresh = false;
    runPass(r, this.marchPass, this.low);
    this.old.value = this.hist[this.index].texture;
    this.index = 1 - this.index;
    runPass(r, this.resolvePass, this.hist[this.index]);
    return this.hist[this.index].texture;
  }

  dispose() {
    this.low?.dispose();
    this.hist?.forEach((t) => t.dispose());
  }
}
