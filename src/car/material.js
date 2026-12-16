// One material for everything on wheels: a number at each corner says what it is made of (see MAT in tools/blender/lib.py).
// Paint is three layers: pigment, fine metal flake, and a hard clear coat that mirrors the cube round the car.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, attribute, positionWorld, normalWorld, positionLocal, uniform, uv } from 'three/tsl';
import { U } from '../core/uniforms.js';
import { skyLib, shadowLib, tunnelLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';

const carLib = wgslFn(/* wgsl */`
fn carAnchor() -> f32 { return 0.0; }
fn sideOf(d: vec3f) -> i32 {
  let a = abs(d);
  if (a.x >= a.y && a.x >= a.z) { return select(1, 0, d.x > 0.0); }
  if (a.y >= a.z) { return select(3, 2, d.y > 0.0); }
  return select(5, 4, d.z > 0.0);
}
// the cube seen from a point near its middle: look once to learn how far the thing is, then look where it really is
fn mirrored(cube: texture_cube<f32>, s: sampler, wp: vec3f, R: vec3f, lod: f32, p0: vec3f, p1: vec3f, p2: vec3f, p3: vec3f, p4: vec3f, p5: vec3f) -> vec4f {
  var stood = array<vec3f, 6>(p0, p1, p2, p3, p4, p5);
  var d = R;
  for (var i = 0; i < 2; i++) {
    // a soft idea of the distance: read sharply, every jump in it tears the reflection
    let a = textureSampleLevel(cube, s, vec3f(-d.x, d.yz), max(lod, 3.2)).a;
    let far = clamp(exp(clamp(a, 2.0, 10.0) - 2.0), 1.2, 3000.0);
    d = normalize(wp + R * far - stood[sideOf(d)]);
  }
  return textureSampleLevel(cube, s, vec3f(-d.x, d.yz), lod);
}
// the cube through thick fog: light from a whole half of the world
fn foggy(cube: texture_cube<f32>, s: sampler, d: vec3f, lods: f32) -> vec3f {
  let t = normalize(cross(d, vec3f(0.31, 0.12, 0.94)));
  let b = cross(d, t);
  var c = textureSampleLevel(cube, s, vec3f(-d.x, d.yz), lods - 1.6).rgb * 2.0;
  for (var i = 0; i < 4; i++) {
    let q = d + (t * f32((i & 1) * 2 - 1) + b * f32((i >> 1) * 2 - 1)) * 0.62;
    c += textureSampleLevel(cube, s, vec3f(-q.x, q.yz), lods - 1.6).rgb;
  }
  return c / 6.0;
}
fn ggx(NoH: f32, rough: f32) -> f32 {
  let a = rough * rough;
  let d = NoH * NoH * (a * a - 1.0) + 1.0;
  return a * a / (3.14159 * d * d);
}
fn smithV(NoV: f32, NoL: f32, rough: f32) -> f32 {
  let k = rough * rough * 0.5;
  return 0.25 / ((NoV * (1.0 - k) + k) * (NoL * (1.0 - k) + k));
}
`);

const carShade = wgslFn(/* wgsl */`
fn carShade(wp: vec3f, lp: vec3f, nrm: vec3f, fx: vec4f, cam: vec3f, paint: vec3f, cloth: vec3f, lights: vec4f, grime: f32,
  cube: texture_cube<f32>, cs: sampler, p0: vec3f, p1: vec3f, p2: vec3f, p3: vec3f, p4: vec3f, p5: vec3f, lods: f32, near: f32,
  nz: texture_2d<f32>, sr: sampler, ${LIGHT_PARAMS}) -> vec4f {
  let toEye = cam - wp;
  let dist = length(toEye);
  let V = toEye / dist;
  var n = normalize(nrm);
  if (dot(n, V) < 0.0) { n = normalize(n - V * dot(n, V) * 1.02); }
  // where the surface turns faster than the pixels can follow, its highlight is spread out instead of sparkling
  let turnX = dpdx(nrm);
  let turnY = dpdy(nrm);
  let fold = min(dot(turnX, turnX) + dot(turnY, turnY), 0.25);
  let ao = fx.x;
  let kind = i32(fx.y * 255.0 + 0.5);
  var alb = vec3f(0.02);
  var rough = 0.5;
  var metal = 0.0;
  var coat = 0.0;
  var glow = vec3f(0.0);
  var flake = 0.0;
  switch (kind) {
    case 0: { alb = paint; rough = 0.34; coat = 1.0; flake = 1.0; }
    case 1: { alb = vec3f(0.004, 0.005, 0.005); rough = 0.03; coat = 1.0; }
    case 2: { alb = vec3f(0.011, 0.011, 0.012); rough = 0.42; coat = 0.22; }
    case 3: { alb = vec3f(0.011, 0.011, 0.0115); rough = 0.55; }
    case 4: { alb = vec3f(0.010); rough = 0.5; }
    case 5: { alb = vec3f(0.008, 0.009, 0.011); rough = 0.04; coat = 1.0; }
    case 6: { alb = vec3f(0.8); rough = 0.1; coat = 1.0; glow = vec3f(1.0, 0.93, 0.8) * lights.x; }
    case 7: { alb = vec3f(0.3, 0.006, 0.004); rough = 0.1; coat = 1.0; glow = vec3f(1.0, 0.045, 0.012) * lights.y; }
    case 8: { alb = vec3f(0.42, 0.38, 0.34); rough = 0.28; metal = 1.0; }
    case 9: { alb = vec3f(0.020, 0.019, 0.018); rough = 0.78; }
    case 10: { alb = vec3f(0.115, 0.112, 0.110); rough = 0.46; metal = 1.0; }
    case 11: { alb = vec3f(0.62, 0.33, 0.012); rough = 0.35; coat = 0.6; }
    case 12: { alb = vec3f(0.002); rough = 1.0; }
    case 13: { alb = vec3f(0.80, 0.80, 0.76); rough = 0.4; }
    case 14: { alb = vec3f(0.33, 0.31, 0.29); rough = 0.3; metal = 1.0; }
    case 15: { alb = vec3f(0.012, 0.012, 0.018); rough = 0.6; }
    case 16: { alb = vec3f(0.78, 0.77, 0.75); rough = 0.07; metal = 1.0; }
    case 17: { alb = cloth; rough = 0.9; }
    case 19: { alb = vec3f(0.42, 0.25, 0.17); rough = 0.6; }
    case 20: { alb = vec3f(0.60, 0.56, 0.46); rough = 0.25; coat = 1.0; }
    case 21: { alb = vec3f(0.032, 0.029, 0.027); rough = 0.85; }
    case 22: { alb = vec3f(0.42, 0.46, 0.50); rough = 0.9; }
    case 23: { alb = vec3f(0.050, 0.048, 0.045); rough = 0.55; }
    default: { alb = vec3f(0.7, 0.2, 0.01); rough = 0.2; coat = 1.0; }
  }
  let close = 1.0 - smoothstep(3.0, 16.0, dist);
  // a honeycomb of black wire over what opens into the body
  if (kind == 4) {
    var q = lp.yz;
    if (abs(lp.z) > 0.72 && abs(lp.x) < 1.5) { q = lp.xy; }
    let g = q / 0.016 * vec2f(1.0, 0.57735);
    let h1 = fract(g) - 0.5;
    let h2 = fract(g + 0.5) - 0.5;
    let k = min(dot(h1 * vec2f(1.0, 1.732), h1 * vec2f(1.0, 1.732)), dot(h2 * vec2f(1.0, 1.732), h2 * vec2f(1.0, 1.732)));
    let wire = smoothstep(0.17, 0.24, k);
    alb = mix(vec3f(0.0015), vec3f(0.03), mix(0.45, wire, close));
    rough = 0.4;
  }
  // brake discs are drilled
  if (kind == 14) {
    let r = length(lp.xy);
    let a = atan2(lp.y, lp.x);
    let ring = floor(r / 0.021);
    let c = vec2f((fract(a * 28.0 / 6.2832 + ring * 0.37) - 0.5) * 6.2832 / 28.0 * r, (fract(r / 0.021) - 0.5) * 0.021);
    alb *= mix(1.0, smoothstep(0.0028, 0.0040, length(c)), close * 0.85 * (1.0 - lights.z));
  }
  // tread blocks cut across the tyre; turning fast they run together
  if (kind == 9) {
    let r = length(lp.xy);
    if (r > 0.326) {
      let s = atan2(lp.y, lp.x) * r + abs(lp.z) * 0.55;
      let cut = 1.0 - smoothstep(0.0016, 0.0030, abs(fract(s / 0.036) - 0.5) * 0.036);
      let sipe = 1.0 - smoothstep(0.0004, 0.0012, abs(fract(s / 0.012 + 0.5) - 0.5) * 0.012);
      alb *= 1.0 - max(cut * 0.85, sipe * 0.45) * close * (1.0 - lights.z);
    }
    alb *= 0.8 + 0.5 * textureSampleLevel(nz, sr, vec2f(atan2(lp.y, lp.x) * 0.16, r * 2.0), 0.0).r * (1.0 - lights.z);
  }
  // the maker's name turns into a faint ring with the rest of the tyre
  if (kind == 23) { alb = mix(alb, vec3f(0.021, 0.020, 0.019), lights.z); rough = mix(rough, 0.78, lights.z); }
  // the road's dust on everything low
  let dirt = textureSample(nz, sr, lp.xz * 0.9 + lp.y * 0.7);
  // an even film on polished paint: in patches it breaks the mirror up and the body looks dented
  let low = smoothstep(0.55, 0.12, lp.y) * select(0.35 + 0.9 * dirt.r, 0.22, kind == 0) * grime;
  if (kind != 9 && kind < 12) {
    alb = mix(alb, vec3f(0.17, 0.13, 0.085), low * 0.34);
    rough = mix(rough, 0.8, low * 0.5);
    coat *= 1.0 - low * 0.75;
  }

  let sun = sunAt(wp + n * 0.022, 0.8, smat, smap, sh, wmat, wmap, cmat, cmap);
  let day = daylight(wp);
  let NoL = max(dot(n, SUN), 0.0);
  let NoV = max(dot(n, V), 0.015);
  let H = normalize(V + SUN);
  let NoH = max(dot(n, H), 0.0);
  let VoH = max(dot(V, H), 0.0);
  let direct = SUNCOL * NoL * sun;
  // the light that comes from everywhere: the same cube, looked at through thick fog
  var amb = mix(GNDAMB * 0.8, SKYAMB, n.y * 0.5 + 0.5) * day;
  // read straight by direction and very soft: worked out by distance it jumps from one side of the cube to the next
  amb = mix(amb, foggy(cube, cs, n, lods) * 1.1 + amb * 0.45, near) * mix(0.15, 1.0, ao);
  amb += lampLight(wp) * ao * 0.6;

  let F0 = mix(vec3f(0.04), alb, metal);
  var diffuse = alb * (1.0 - metal);
  var out = diffuse * (direct + amb);
  // paint in the shade is still paint: pigment lit by the whole sky, not a dark mirror
  if (kind == 0) { out = diffuse * (direct * 0.74 + amb * 1.18); }
  let R = reflect(-V, n);
  // the layer under the lacquer
  let Fb = F0 + (1.0 - F0) * pow(1.0 - VoH, 5.0);
  var base = direct * Fb * min(ggx(NoH, rough) * smithV(NoV, max(NoL, 0.001), rough), 12.0);
  if (flake > 0.0) {
    // aluminium flake under the pigment: the red deepens away from the light and flares toward it
    let spark = textureSampleLevel(nz, sr, lp.xz * 23.0 + lp.y * 17.0, 0.0).a;
    base += direct * paint * 0.32 * min(ggx(NoH, 0.42) * smithV(NoV, max(NoL, 0.001), 0.42), 4.0) * (0.8 + 0.5 * spark * close);
    base += paint * foggy(cube, cs, normalize(R + n * 1.5), lods) * 0.35 * ao * near;
    out *= mix(0.72, 1.0, pow(NoV, 0.6));
  }
  // grained plastic scatters what little it returns
  if (kind == 3) { base *= 0.22; }
  out += base;
  let occl = clamp(pow(NoV + ao, 1.4) - 1.0 + ao, 0.0, 1.0);
  let g = 1.0 - max(rough, 0.0);
  let env = mirrored(cube, cs, wp, R, rough * 6.5 * (1.0 - coat * 0.0), p0, p1, p2, p3, p4, p5).rgb;
  let Fr = F0 + (max(vec3f(g), F0) - F0) * pow(1.0 - NoV, 5.0);
  if (coat < 0.5 || metal > 0.5) { out += env * Fr * occl * near * mix(0.6, 1.0, metal); }
  if (coat > 0.0) {
    // sprayed lacquer is never quite flat
    let peel = (textureSample(nz, sr, lp.xz * 5.3 + lp.y * 3.1).rg - 0.5) * 0.006 * close;
    let nc = normalize(n + vec3f(peel.x, 0.0, peel.y));
    let Rc = reflect(-V, nc);
    let Fc = 0.065 + 0.935 * pow(1.0 - max(dot(nc, V), 0.0), 5.0);
    let gloss = sqrt(min(0.085 * 0.085 + fold * 0.5, 0.16));
    let hot = min(ggx(max(dot(nc, H), 0.0), gloss) * smithV(NoV, max(NoL, 0.001), gloss), 260.0) * (0.04 + 0.96 * pow(1.0 - VoH, 5.0));
    // two looks at the world, one clear and one through haze: a long soft change over each panel with the outline of things
    // still in it. Sunlit walls are held back, or they lie on the bonnet like torn paper
    let blur = lods - 6.5 + min(fold * 60.0, 2.5);
    var sky = mirrored(cube, cs, wp, Rc, blur, p0, p1, p2, p3, p4, p5).rgb * 0.6 + mirrored(cube, cs, wp, Rc, blur + 2.2, p0, p1, p2, p3, p4, p5).rgb * 0.4;
    sky = sky / (1.0 + dot(sky, vec3f(0.2126, 0.7152, 0.0722)) * 0.12);
    sky += lampMirror(wp, Rc);
    out = out * (1.0 - Fc * coat) + (sky * Fc * mix(0.35, 1.0, occl) * mix(0.25, 1.0, near) + direct * hot) * coat;
  }
  out += glow;
  out = aerial(out, cam, wp);
  return vec4f(out, 2.0 + log(max(dist, 1.0)));
}
`, [skyLib, shadowLib, tunnelLib, carLib]);

/**
 * A material for one vehicle. `lights` is a vec4 uniform: lamps ahead, lamps behind. `near` fades the mirrored world out on
 * things far from the red car, where the cube no longer fits.
 */
export function carMaterial(deps, probe, { paint = [0.5, 0.48, 0.42], cloth = [0.3, 0.3, 0.3], lights = uniform(new THREE.Vector4(1.5, 0.8, 0, 0)), grime = 0.6, near = uniform(1) } = {}) {
  const m = new THREE.NodeMaterial(), nz = texture(deps.noise2D), p = (i) => probe.places.element(i);
  m.fragmentNode = carShade({
    wp: positionWorld, lp: positionLocal, nrm: normalWorld, fx: attribute('_fx', 'vec4'), cam: U.camPos,
    paint: uniform(new THREE.Vector3(...paint)), cloth: uniform(new THREE.Vector3(...cloth)), lights, grime: uniform(grime),
    cube: probe.node, cs: sampler(probe.node), p0: p(0), p1: p(1), p2: p(2), p3: p(3), p4: p(4), p5: p(5), lods: uniform(probe.lods), near,
    nz, sr: sampler(nz), ...lightInputs(deps),
  });
  return m;
}

const glassShade = wgslFn(/* wgsl */`
fn glassShade(wp: vec3f, lp: vec3f, nrm: vec3f, cam: vec3f,
  cube: texture_cube<f32>, cs: sampler, p0: vec3f, p1: vec3f, p2: vec3f, p3: vec3f, p4: vec3f, p5: vec3f, ${LIGHT_PARAMS}) -> vec4f {
  let V = normalize(cam - wp);
  var n = normalize(nrm);
  if (dot(n, V) < 0.0) { n = normalize(n - V * dot(n, V) * 1.02); }
  let NoV = max(dot(n, V), 0.02);
  // two faces of a pane and a faint film against the heat: it mirrors more than plain glass
  let F = min(0.085 + 0.915 * pow(1.0 - NoV, 5.0), 1.0);
  // clear ahead, darker at the sides, darkest over the engine; a band of shade along the top of the windscreen
  var through = mix(0.40, 0.62, smoothstep(0.25, 0.5, lp.x - abs(lp.z) * 0.2));
  through *= mix(1.0, 0.55, smoothstep(-0.35, -0.5, lp.x));
  through *= mix(1.0, 0.45, smoothstep(0.98, 1.06, lp.y) * step(0.0, lp.x));
  // a slanting look goes through more of it
  through = pow(through, 1.0 / max(NoV, 0.35));
  let sun = sunAt(wp + n * 0.012, 0.8, smat, smap, sh, wmat, wmap, cmat, cmap);
  let H = normalize(V + SUN);
  let NoL = max(dot(n, SUN), 0.001);
  let hot = min(ggx(max(dot(n, H), 0.0), 0.07) * smithV(NoV, NoL, 0.07), 320.0) * NoL * sun * F;
  let sky = mirrored(cube, cs, wp, reflect(-V, n), 0.6, p0, p1, p2, p3, p4, p5).rgb + lampMirror(wp, reflect(-V, n));
  return vec4f(sky * F + SUNCOL * hot + vec3f(0.0012, 0.0016, 0.0015), 1.0 - through * (1.0 - F));
}
`, [skyLib, shadowLib, tunnelLib, carLib]);

/** The windows: what they mirror laid over the cabin behind them. */
export function glassMaterial(deps, probe) {
  const m = new THREE.NodeMaterial(), p = (i) => probe.places.element(i);
  m.fragmentNode = glassShade({
    wp: positionWorld, lp: positionLocal, nrm: normalWorld, cam: U.camPos,
    cube: probe.node, cs: sampler(probe.node), p0: p(0), p1: p(1), p2: p(2), p3: p(3), p4: p(4), p5: p(5), ...lightInputs(deps),
  });
  return over(m, THREE.OneFactor);
}

/** Laid over the finished picture without touching its distance channel. */
function over(m, src) {
  m.transparent = true;
  m.depthWrite = false;
  m.blending = THREE.CustomBlending;
  m.blendSrc = src;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  return m;
}

const softShade = wgslFn(/* wgsl */`
fn softShade(uv: vec2f, size: vec2f) -> vec4f {
  // how much of the sky a low body hides from the road just under it
  let d = (0.5 - abs(uv - 0.5)) * size;
  let k = smoothstep(0.0, 0.42, d.x) * smoothstep(0.0, 0.42, d.y);
  return vec4f(0.0, 0.0, 0.0, k * 0.72);
}
`);
/** The dark under anything that stands on the road, so it does not float. */
export function contactMaterial(long, wide) {
  const m = new THREE.NodeMaterial();
  m.fragmentNode = softShade({ uv: uv(), size: uniform(new THREE.Vector2(long, wide)) });
  return over(m, THREE.SrcAlphaFactor);
}

const blurShade = wgslFn(/* wgsl */`
fn blurShade(wp: vec3f, lp: vec3f, nrm: vec3f, cam: vec3f, turn: f32, sweep: f32, rim: f32,
  cube: texture_cube<f32>, cs: sampler, p0: vec3f, p1: vec3f, p2: vec3f, p3: vec3f, p4: vec3f, p5: vec3f, ${LIGHT_PARAMS}) -> vec4f {
  // ten arms in five pairs, smeared over the angle they turn through while the shutter is open
  let r = length(lp.xy);
  if (r > rim - 0.012) { discard; }
  let a = atan2(lp.y, lp.x) - turn - 1.5707963;
  let t = clamp((r - 0.04) / (rim - 0.06), 0.0, 1.0);
  let open = 0.02 + 0.215 * smoothstep(0.0, 1.0, t);
  let half = min((0.0165 - 0.007 * pow(t, 0.7) + 0.006 * smoothstep(0.82, 1.0, t)) / max(r, 0.02), 0.6);
  let P = 1.2566371;
  let w = max(sweep, 0.02);
  var cover = 0.0;
  for (var i = -1; i <= 1; i += 2) {
    let x = a - f32(i) * open;
    let lo = x - w * 0.5 + half;
    let hi = x + w * 0.5 + half;
    // how much of [lo, hi] lies inside the pulses [0, 2 half] that repeat every P
    cover += (pulse(hi, 2.0 * half, P) - pulse(lo, 2.0 * half, P)) / w;
  }
  cover = clamp(cover, 0.0, 1.0);
  // the hub itself, with the cap dark in its middle; close to it the gaps between the arms are too short to see through
  cover = max(cover, smoothstep(0.105, 0.062, r) * 0.94);
  let cap = mix(0.16, 1.0, smoothstep(0.030, 0.034, r)) * mix(0.6, 1.0, smoothstep(0.0, 0.010, abs(r - 0.047)));
  let V = normalize(cam - wp);
  let n = normalize(nrm) * sign(dot(normalize(nrm), V));
  let sun = sunAt(wp + n * 0.02, 0.8, smat, smap, sh, wmat, wmap, cmat, cmap);
  let H = normalize(V + SUN);
  let R = reflect(-V, n);
  var col = vec3f(0.115, 0.112, 0.110) * cap * (SUNCOL * sun * max(dot(n, SUN), 0.0) * (0.25 + 0.6 * ggx(max(dot(n, H), 0.0), 0.5)) + mirrored(cube, cs, wp, normalize(R + n * 0.4), 3.4, p0, p1, p2, p3, p4, p5).rgb * 0.75);
  col = aerial(col, cam, wp);
  return vec4f(col, cover);
}
fn pulse(x: f32, w: f32, P: f32) -> f32 { let k = floor(x / P); return k * w + min(x - k * P, w); }
`, [skyLib, shadowLib, carLib]);

/** The arms of a turning wheel as a camera sees them. Drawn over the finished wheel; the picture's distance channel is left alone. */
export function armBlur(deps, probe, rim, turn, sweep) {
  const m = new THREE.NodeMaterial(), p = (i) => probe.places.element(i);
  m.fragmentNode = blurShade({
    wp: positionWorld, lp: positionLocal, nrm: normalWorld, cam: U.camPos, turn, sweep, rim: uniform(rim),
    cube: probe.node, cs: sampler(probe.node), p0: p(0), p1: p(1), p2: p(2), p3: p(3), p4: p(4), p5: p(5), ...lightInputs(deps),
  });
  m.side = THREE.DoubleSide;
  return over(m, THREE.SrcAlphaFactor);
}
