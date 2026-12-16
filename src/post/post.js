// From scene-linear light to the screen: camera motion blur, bloom, tone map, grade, lens.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, uniform, screenCoordinate } from 'three/tsl';
import { Air } from './air.js';
import { config } from '../config.js';
import { makePass, runPass, makeTarget } from '../core/gpu.js';

const motion = wgslFn(/* wgsl */`
fn motionBlur(p: vec2f, res: vec2f, src: texture_2d<f32>, s: sampler,
              cam: vec3f, fwd: vec3f, right: vec3f, up: vec3f, tanh: vec2f, prevVP: mat4x4f, amount: f32,
              air: texture_2d<f32>, ride: f32, rideInv: mat4x4f, rideVP: mat4x4f, taps: f32) -> vec4f {
  let c = blurred(p, res, src, s, cam, fwd, right, up, tanh, prevVP, amount, ride, rideInv, rideVP, i32(taps));
  // lay the light in the air over the top
  let v = textureSampleLevel(air, s, p / res, 0.0);
  return vec4f(c.rgb * v.a + v.rgb, c.a);
}
// is this bit of picture the car?
fn onCar(wp: vec3f, inv: mat4x4f) -> bool {
  let l = (inv * vec4f(wp, 1.0)).xyz;
  return abs(l.x) < 2.36 && l.y > 0.05 && l.y < 1.3 && abs(l.z) < select(1.1, 1.02, l.y < 0.5);
}
fn blurred(p: vec2f, res: vec2f, src: texture_2d<f32>, s: sampler,
           cam: vec3f, fwd: vec3f, right: vec3f, up: vec3f, tanh: vec2f, prevVP: mat4x4f, amount: f32,
           ride: f32, rideInv: mat4x4f, rideVP: mat4x4f, taps: i32) -> vec4f {
  let uv = p / res;
  var c = textureSampleLevel(src, s, uv, 0.0);
  if (amount <= 0.0) { return c; }
  var dist = 20000.0;
  if (c.a > 1.5) { dist = exp(c.a - 2.0); }
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let dir = normalize(fwd + right * ndc.x * tanh.x + up * ndc.y * tanh.y);
  let wp = cam + dir * dist;
  var q = prevVP * vec4f(wp, 1.0);
  // the camera travels with the car, so the car stays sharp while the world streams past
  var mine = ride > 0.5 && dist < 60.0 && onCar(wp, rideInv);
  if (mine) { q = rideVP * vec4f(wp, 1.0); }
  else if (ride > 0.5) {
    // along its outline a pixel is half car, half world, and its distance means neither: it belongs to the car
    for (var k = 0; k < 4; k++) {
      let o = vec2f(f32((k & 1) * 2 - 1), f32((k >> 1) * 2 - 1)) * vec2f(0.8, 0.8) / res;
      let e = textureSampleLevel(src, s, uv + o, 0.0).a;
      if (e < 1.5 || e > 6.1) { continue; }
      let nd = vec2f((uv.x + o.x) * 2.0 - 1.0, 1.0 - (uv.y + o.y) * 2.0);
      let ep = cam + normalize(fwd + right * nd.x * tanh.x + up * nd.y * tanh.y) * exp(e - 2.0);
      if (onCar(ep, rideInv)) { mine = true; q = rideVP * vec4f(ep, 1.0); break; }
    }
  }
  // whatever is nearer than this smears past its own outline and lies over it like a thin veil
  let w0 = prevVP * vec4f(cam + dir * min(dist * 0.6, 3.2), 1.0);
  var veil = vec4f(0.0);
  if (w0.w > 0.0) {
    var sweep = (uv - vec2f(w0.x / w0.w * 0.5 + 0.5, 0.5 - w0.y / w0.w * 0.5)) * amount;
    let sl = length(sweep);
    if (sl > 0.12) { sweep *= 0.12 / sl; }
    let long = min(sl, 0.12);
    if (long * res.x > 2.5) {
      let k = fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
      let m = taps * 2 / 3;
      for (var i = 0; i < m; i++) {
        let at = uv + sweep * ((f32(i) + k) / f32(m) - 0.5);
        let e = textureSampleLevel(src, s, at, 0.0);
        if (e.a < 1.5 || exp(e.a - 2.0) > min(dist * 0.8, dist - 0.5)) { continue; }
        let nd = vec2f(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0);
        let ep = cam + normalize(fwd + right * nd.x * tanh.x + up * nd.y * tanh.y) * exp(e.a - 2.0);
        if (ride > 0.5 && onCar(ep, rideInv)) { continue; }
        // does this bit of it really pass over here while the shutter is open?
        let b = prevVP * vec4f(ep, 1.0);
        let run = min(length(at - vec2f(b.x / b.w * 0.5 + 0.5, 0.5 - b.y / b.w * 0.5)) * amount, 0.12);
        if (b.w > 0.0 && length(at - uv) < run * 0.5) { veil += vec4f(e.rgb / (1.0 + 0.35 * max(e.r, max(e.g, e.b))), 1.0) * min(long / f32(m) / run, 1.0); }
      }
    }
  }
  if (veil.a > 0.0) { let m = max(veil.r, max(veil.g, veil.b)) / veil.a; veil = vec4f(veil.rgb / max(1.0 - 0.35 * m, 0.1), veil.a); }
  if (veil.a > 1.0) { veil /= veil.a; }
  if (q.w <= 0.0) { return vec4f(c.rgb * (1.0 - veil.a) + veil.rgb, c.a); }
  let prev = vec2f(q.x / q.w * 0.5 + 0.5, 0.5 - q.y / q.w * 0.5);
  var v = (uv - prev) * amount;
  let len = length(v);
  if (len > 0.11) { v *= 0.11 / len; }
  if (len * res.x < 1.0) { return vec4f(c.rgb * (1.0 - veil.a) + veil.rgb, c.a); }
  let j = fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
  var sum = vec3f(0.0);
  var wsum = 0.0;
  let n = taps;
  for (var i = 0; i < n; i++) {
    let t = (f32(i) + j) / f32(n) - 0.5;
    let at = uv + v * t;
    let e = textureSampleLevel(src, s, at, 0.0);
    var w = 1.0;
    if (!mine && e.a > 1.5 && exp(e.a - 2.0) < dist * 0.8 - 0.5) { w = 0.0; }
    else if (ride > 0.5 && !mine && e.a > 1.5 && e.a < 6.1) {
      // the streaks run behind the car, never out of it; what passes in front of it does smear over it
      let nd = vec2f(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0);
      let ep = cam + normalize(fwd + right * nd.x * tanh.x + up * nd.y * tanh.y) * exp(e.a - 2.0);
      if (exp(e.a - 2.0) < dist && onCar(ep, rideInv)) { w = 0.0; }
    }
    // one burning lamp in the row must not decide the whole smear
    w /= 1.0 + 0.35 * max(e.r, max(e.g, e.b));
    sum += e.rgb * w;
    wsum += w;
  }
  if (wsum < 0.02) { return vec4f(c.rgb * (1.0 - veil.a) + veil.rgb, c.a); }
  return vec4f(sum / wsum * (1.0 - veil.a) + veil.rgb, c.a);
}
`);

const bloomDown = wgslFn(/* wgsl */`
fn bloomDown(p: vec2f, res: vec2f, src: texture_2d<f32>, s: sampler, first: f32) -> vec4f {
  let uv = p / res;
  let t = 1.0 / vec2f(textureDimensions(src));
  var c = textureSampleLevel(src, s, uv, 0.0).rgb * 4.0;
  c += textureSampleLevel(src, s, uv + t * vec2f(-1.0, -1.0), 0.0).rgb;
  c += textureSampleLevel(src, s, uv + t * vec2f(1.0, -1.0), 0.0).rgb;
  c += textureSampleLevel(src, s, uv + t * vec2f(-1.0, 1.0), 0.0).rgb;
  c += textureSampleLevel(src, s, uv + t * vec2f(1.0, 1.0), 0.0).rgb;
  c *= 0.125;
  if (first > 0.5) {
    c = min(c, vec3f(24.0));
    let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
    c *= smoothstep(0.55, 2.2, l);
  }
  return vec4f(c, 1.0);
}
`);

const bloomUp = wgslFn(/* wgsl */`
fn bloomUp(p: vec2f, res: vec2f, small: texture_2d<f32>, same: texture_2d<f32>, s: sampler) -> vec4f {
  let uv = p / res;
  let t = 1.0 / vec2f(textureDimensions(small));
  var c = textureSampleLevel(small, s, uv, 0.0).rgb * 4.0;
  c += textureSampleLevel(small, s, uv + t * vec2f(-1.0, 0.0), 0.0).rgb * 2.0;
  c += textureSampleLevel(small, s, uv + t * vec2f(1.0, 0.0), 0.0).rgb * 2.0;
  c += textureSampleLevel(small, s, uv + t * vec2f(0.0, -1.0), 0.0).rgb * 2.0;
  c += textureSampleLevel(small, s, uv + t * vec2f(0.0, 1.0), 0.0).rgb * 2.0;
  c += textureSampleLevel(small, s, uv + t * vec2f(-1.0, -1.0), 0.0).rgb;
  c += textureSampleLevel(small, s, uv + t * vec2f(1.0, -1.0), 0.0).rgb;
  c += textureSampleLevel(small, s, uv + t * vec2f(-1.0, 1.0), 0.0).rgb;
  c += textureSampleLevel(small, s, uv + t * vec2f(1.0, 1.0), 0.0).rgb;
  return vec4f(c / 16.0 + textureSampleLevel(same, s, uv, 0.0).rgb, 1.0);
}
`);

const finish = wgslFn(/* wgsl */`
fn finish(p: vec2f, res: vec2f, src: texture_2d<f32>, bloom: texture_2d<f32>, s: sampler,
          exposure: f32, time: f32, fadeIn: f32, heat: vec4f, heatFar: f32, fill: f32) -> vec4f {
  var uv = p / res;
  // hot air over the exhaust bends what is seen through it
  if (heat.w > 0.0) {
    let h = (uv - heat.xy) * vec2f(res.x / res.y, 1.0) / heat.z;
    let k = smoothstep(1.0, 0.2, length(vec2f(h.x * 0.8, (h.y + 0.45) * 0.85))) * heat.w;
    // only what lies well beyond the tail, never the car itself
    let own = textureSampleLevel(src, s, uv, 0.0).a;
    if (k > 0.0 && (own < 1.5 || own > heatFar)) {
      let a = h * 15.0 + vec2f(0.0, time * 14.0);
      let bent = uv + k * heat.z * 0.0018 * vec2f(sin(a.y * 2.1 + sin(a.x * 1.7 + time * 4.0)) + 0.6 * sin(a.y * 4.7 - a.x * 2.3), 0.6 * sin(a.x * 3.1 + a.y));
      let there = textureSampleLevel(src, s, bent, 0.0).a;
      if (there < 1.5 || there > heatFar) { uv = bent; }
    }
  }
  let cc = uv - 0.5;
  let r2 = dot(cc, cc);
  // a touch of lens colour fringing toward the corners
  let off = cc * r2 * 0.0014;
  var col = vec3f(
    textureSampleLevel(src, s, uv - off, 0.0).r,
    textureSampleLevel(src, s, uv, 0.0).g,
    textureSampleLevel(src, s, uv + off, 0.0).b);
  // unsharp mask, like a drone camera's own processing
  let t = 1.0 / res;
  let blur = (textureSampleLevel(src, s, uv + vec2f(t.x, 0.0), 0.0).rgb + textureSampleLevel(src, s, uv - vec2f(t.x, 0.0), 0.0).rgb
            + textureSampleLevel(src, s, uv + vec2f(0.0, t.y), 0.0).rgb + textureSampleLevel(src, s, uv - vec2f(0.0, t.y), 0.0).rgb) * 0.25;
  // a dark shape against bright cloud keeps a stair-stepped edge after the samples are averaged in linear light:
  // find the edge as the eye sees it and smooth along it
  let m0 = seen(col, exposure);
  let nw = seen(textureSampleLevel(src, s, uv + t * vec2f(-0.5, -0.5), 0.0).rgb, exposure);
  let ne = seen(textureSampleLevel(src, s, uv + t * vec2f(0.5, -0.5), 0.0).rgb, exposure);
  let sw = seen(textureSampleLevel(src, s, uv + t * vec2f(-0.5, 0.5), 0.0).rgb, exposure);
  let se = seen(textureSampleLevel(src, s, uv + t * vec2f(0.5, 0.5), 0.0).rgb, exposure);
  let lo = min(m0, min(min(nw, ne), min(sw, se)));
  let hi = max(m0, max(max(nw, ne), max(sw, se)));
  let edge = smoothstep(0.1, 0.22, hi - lo);
  col = max(col + clamp(col - blur, vec3f(-0.2), vec3f(0.2)) * 0.3 * (1.0 - edge), vec3f(0.0));
  if (edge > 0.0) {
    var dir = vec2f(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * 0.03, 0.008)), vec2f(-6.0), vec2f(6.0)) * t;
    var sum = vec3f(0.0);
    var wsum = 0.0;
    for (var i = 0; i < 4; i++) {
      let c = textureSampleLevel(src, s, uv + dir * ((f32(i) + 0.5) / 4.0 - 0.5), 0.0).rgb;
      let w = 1.0 / (1.0 + dot(c, vec3f(0.2126, 0.7152, 0.0722)) * exposure * 1.5);
      sum += c * w;
      wsum += w;
    }
    col = mix(col, sum / wsum, edge);
  }
  let glow = textureSampleLevel(bloom, s, uv, 0.0).rgb;
  col += glow * 0.03;
  col *= exposure * (1.0 - r2 * 0.3);
  // a reflector board's worth of light in the deep shade
  col *= 1.0 + fill * 0.1 / (0.1 + dot(col, vec3f(0.2126, 0.7152, 0.0722)));
  // film curve; bright colours keep most of their hue instead of all running to white
  let film = aces(col * 1.5);
  // a pure red has little luminance of its own, so it is judged by its strongest channel or it would clip to a flat poster red
  let top = max(max(col.r, max(col.g, col.b)), 1e-4);
  let pure = 1.0 - min(col.r, min(col.g, col.b)) / top;
  let l0 = mix(max(dot(col, vec3f(0.2126, 0.7152, 0.0722)), 1e-4), top, 0.85 * pure * pure * pure * pure);
  let hue = min(col / l0 * aces(vec3f(l0 * 1.5)).g, vec3f(1.0));
  // what is brighter than anything else goes white, as it does on a sensor
  col = mix(mix(film, hue, 0.68), vec3f(1.0, 0.985, 0.95), smoothstep(6.0, 46.0, l0));
  // grade: a little more colour and contrast, warm light, cool shade
  let l = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  col = mix(vec3f(l), col, 1.12);
  col *= mix(vec3f(0.975, 0.995, 1.025), vec3f(1.02, 1.0, 0.965), smoothstep(0.05, 0.6, l));
  col = clamp(col, vec3f(0.0), vec3f(1.0));
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.27);
  var srgb = select(1.055 * pow(col, vec3f(1.0 / 2.4)) - 0.055, col * 12.92, col <= vec3f(0.0031308));
  // sensor grain, which also hides banding in the sky
  let n = fract(sin(dot(p + vec2f(fract(time * 7.31) * 311.0, fract(time * 3.17) * 173.0), vec2f(12.9898, 78.233))) * 43758.5453);
  srgb += (n - 0.5) * (2.6 / 255.0);
  return vec4f(srgb * fadeIn, 1.0);
}
fn seen(c: vec3f, exposure: f32) -> f32 {
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722)) * exposure * 1.5;
  return sqrt(l / (1.0 + l));
}
fn aces(c: vec3f) -> vec3f {
  let inm = mat3x3f(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  let outm = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  let v = inm * c;
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(outm * (a / b), vec3f(0.0), vec3f(1.0));
}
`);

const LEVELS = 6;

export class Post {
  constructor(renderer, deps) {
    this.renderer = renderer;
    this.width = 0;
    this.height = 0;
    this.u = {
      res: uniform(new THREE.Vector2()),
      cam: uniform(new THREE.Vector3()),
      fwd: uniform(new THREE.Vector3()),
      right: uniform(new THREE.Vector3()),
      up: uniform(new THREE.Vector3()),
      tanh: uniform(new THREE.Vector2()),
      prevVP: uniform(new THREE.Matrix4()),
      ride: uniform(0),
      rideInv: uniform(new THREE.Matrix4()),
      rideVP: uniform(new THREE.Matrix4()),
      blur: uniform(0),
      exposure: uniform(1),
      time: uniform(0),
      fadeIn: uniform(1),
      /** where the hot air is on the screen, how big, how strong */
      heat: uniform(new THREE.Vector4()),
      /** how far off things must be for the hot air to bend them, as the picture's alpha holds it */
      heatFar: uniform(0),
      fill: uniform(0.25),
    };
    this.air = new Air(renderer, deps);
  }

  setSize(w, h) {
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.dispose();
    const u = this.u;
    u.res.value.set(w, h);
    this.scene = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, samples: config.msaa });
    this.blurred = makeTarget(w, h);
    this.air.setSize(w, h, this.scene.texture, u);

    const src = texture(this.scene.texture);
    this.airNode = texture(this.air.hist[0].texture);
    this.motionPass = makePass(motion({
      p: screenCoordinate.xy, res: u.res, src, s: sampler(src), cam: u.cam, fwd: u.fwd, right: u.right, up: u.up,
      tanh: u.tanh, prevVP: u.prevVP, amount: u.blur, air: this.airNode, ride: u.ride, rideInv: u.rideInv, rideVP: u.rideVP, taps: config.blurTaps,
    }));
    const input = texture(this.blurred.texture);

    this.down = [];
    this.up = [];
    let bw = w, bh = h;
    let from = input;
    for (let i = 0; i < LEVELS; i++) {
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
      const rt = makeTarget(bw, bh);
      const res = uniform(new THREE.Vector2(bw, bh));
      this.down.push({ rt, res, pass: makePass(bloomDown({ p: screenCoordinate.xy, res, src: from, s: sampler(from), first: i === 0 ? 1 : 0 })) });
      from = texture(rt.texture);
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      const d = this.down[i];
      const rt = makeTarget(d.rt.width, d.rt.height);
      const smallTex = texture(i === LEVELS - 2 ? this.down[LEVELS - 1].rt.texture : this.up[this.up.length - 1].rt.texture);
      this.up.push({ rt, pass: makePass(bloomUp({ p: screenCoordinate.xy, res: d.res, small: smallTex, same: texture(d.rt.texture), s: sampler(smallTex) })) });
    }
    const bloomTex = texture(this.up[this.up.length - 1].rt.texture);
    this.finalPass = makePass(finish({
      p: screenCoordinate.xy, res: u.res, src: input, bloom: bloomTex, s: sampler(input), exposure: u.exposure, time: u.time, fadeIn: u.fadeIn, heat: u.heat, heatFar: u.heatFar, fill: u.fill,
    }));
  }

  render(scene, camera, { output = null, reset = false, blend = 0.1 } = {}) {
    const r = this.renderer;
    r.setRenderTarget(this.scene);
    r.setClearColor(0x000000, 0);
    r.render(scene, camera);
    this.airNode.value = this.air.render(camera, { reset, blend });
    runPass(r, this.motionPass, this.blurred);
    for (const d of this.down) runPass(r, d.pass, d.rt);
    for (const u of this.up) runPass(r, u.pass, u.rt);
    runPass(r, this.finalPass, output);
  }

  dispose() {
    this.scene?.dispose();
    this.blurred?.dispose();
    for (const d of this.down || []) d.rt.dispose();
    for (const u of this.up || []) u.rt.dispose();
  }
}
