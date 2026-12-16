// WGSL shared by every surface: the sky as a function of direction, distance haze, and everything that can stand
// between a point and the sun (the town, the cliffs, the cars, the rock over the tunnel).
import { wgslFn, texture, samplerComparison } from 'three/tsl';
import { U } from '../core/uniforms.js';
import { CONSTANTS } from '../core/env.js';
import { TUNNEL } from '../road/path.js';
import { SPLIT } from '../core/shadow.js';

export const skyLib = wgslFn(/* wgsl */`
fn skyAnchor() -> f32 { return 0.0; }
${CONSTANTS}
// Clear evening air: dusty blue overhead, peach at the horizon under the sun, dull blue-grey opposite it.
fn atmos(d: vec3f) -> vec3f {
  let h = clamp(d.y, 0.0, 1.0);
  let t = pow(1.0 - h, 5.0);
  let mu = max(dot(d, SUN), 0.0);
  let side = clamp(dot(normalize(d.xz + vec2f(1e-5, 0.0)), normalize(SUN.xz)) * 0.5 + 0.5, 0.0, 1.0);
  var low = mix(vec3f(0.36, 0.4, 0.46), HOR, side);
  low = mix(low, vec3f(0.94, 0.57, 0.3), pow(side, 5.0) * 0.75);
  var col = mix(ZEN * mix(0.92, 1.2, side), low, t);
  // a band of warmer air in the first few degrees
  col = mix(col, low * vec3f(1.08, 0.98, 0.9), exp(-h * 9.0) * 0.5);
  col += GLOW * (pow(mu, 5.0) * 0.1 + pow(mu, 28.0) * 0.24 + pow(mu, 220.0) * 0.6);
  return col;
}

// Haze: the further and the lower, the more a surface takes the colour of the sky behind it.
fn hazeAmount(cam: vec3f, wp: vec3f, dist: f32) -> f32 {
  let h0 = max(cam.y, 0.0);
  let h1 = max(wp.y, 0.0);
  let H = 260.0;
  var avg = exp(-h0 / H);
  if (abs(h1 - h0) > 0.5) { avg = H * (exp(-h0 / H) - exp(-h1 / H)) / (h1 - h0); }
  // the first stretch of air stays clear, so near things keep their blacks
  let through = max(dist - 40.0, 0.0) + max(dist - 700.0, 0.0) * 0.55;
  return 1.0 - exp(-through * 0.00062 * avg);
}
fn aerial(col: vec3f, cam: vec3f, wp: vec3f) -> vec3f {
  let v = wp - cam;
  let dist = length(v);
  let d = v / max(dist, 1e-3);
  let f = hazeAmount(cam, wp, dist);
  let hd = normalize(vec3f(d.x, max(d.y, 0.0) * 0.5 + 0.04 * (1.0 - smoothstep(1800.0, 5200.0, dist)), d.z));
  var haze = atmos(hd);
  // middle-distance air is bluer and dimmer than the horizon behind it
  haze *= mix(vec3f(0.62, 0.74, 0.92), vec3f(1.0), smoothstep(700.0, 5000.0, dist));
  return mix(col, haze, f);
}
fn domeUV(d: vec3f) -> vec2f {
  let az = atan2(d.x, -d.z) / 6.28318530718 + 0.5;
  let el = asin(clamp(d.y, 0.0, 1.0));
  return vec2f(az, sqrt(el / 1.57079632679));
}
fn skyWithClouds(d: vec3f, dome: texture_2d<f32>, s: sampler, lod: f32) -> vec4f {
  let c = textureSampleLevel(dome, s, domeUV(d), lod);
  return vec4f(atmos(d) * (1.0 - c.a) + c.rgb, c.a);
}
`);

const f = (v) => v.toFixed(3);
/** The tunnel as the shaders see it: a straight tube, and how much daylight still reaches each spot inside. */
export const tunnelLib = wgslFn(/* wgsl */`
fn tunnelAnchor() -> f32 { return 0.0; }
const TUN0 = vec3f(${f(TUNNEL.x)}, ${f(TUNNEL.y0)}, ${f(TUNNEL.z)});
const TUNDIR = vec2f(${f(TUNNEL.dx)}, ${f(TUNNEL.dz)});
const TUNLEN = ${f(TUNNEL.length)};
const TUNDROP = ${f(TUNNEL.y1 - TUNNEL.y0)};
const LAMPS = 8.0;
// x metres along from the way in, y metres to the right of the middle, z metres over the road
fn tunnelAt(wp: vec3f) -> vec3f {
  let r = wp.xz - TUN0.xz;
  let a = dot(r, TUNDIR);
  return vec3f(a, dot(r, vec2f(-TUNDIR.y, TUNDIR.x)), wp.y - TUN0.y - TUNDROP * clamp(a / TUNLEN, 0.0, 1.0));
}
// negative inside the tube: straight walls under a round vault
fn tubeDistance(q: vec2f) -> f32 {
  if (q.y < ${f(TUNNEL.wall)}) { return abs(q.x) - ${f(TUNNEL.half)}; }
  return length(vec2f(q.x / ${f(TUNNEL.half)}, (q.y - ${f(TUNNEL.wall)}) / ${f(TUNNEL.crown - TUNNEL.wall)})) * ${f(TUNNEL.half)} - ${f(TUNNEL.half)};
}
fn inHole(wp: vec3f) -> bool {
  let t = tunnelAt(wp);
  return t.x > -9.0 && t.x < TUNLEN + 9.0 && t.z > 0.1 && tubeDistance(t.yz) < 0.25;
}
// how much of the daylight outside reaches this spot
fn daylight(wp: vec3f) -> f32 {
  let t = tunnelAt(wp);
  if (t.x < -1.0 || t.x > TUNLEN + 1.0 || abs(t.y) > 6.5 || t.z < -2.0 || t.z > 8.5) { return 1.0; }
  let a = max(t.x, 0.0) / 5.2;
  let b = max(TUNLEN - t.x, 0.0) / 5.2;
  return clamp(1.0 / (1.0 + a * a) + 1.0 / (1.0 + b * b), 0.0, 1.0);
}
// the lamps along its roof, as light arriving at a spot inside
fn lampLight(wp: vec3f) -> vec3f {
  let t = tunnelAt(wp);
  if (t.x < -2.0 || t.x > TUNLEN + 2.0 || abs(t.y) > 6.5 || t.z < -2.0 || t.z > 8.5) { return vec3f(0.0); }
  let c = (fract(t.x / LAMPS) - 0.5) * LAMPS;
  let h = ${f(TUNNEL.crown - 0.5)} - t.z;
  return vec3f(1.0, 0.62, 0.29) * 15.0 / (6.0 + c * c + h * h + t.y * t.y);
}
// the same lamps seen in something polished: where this mirrored ray meets the roof
fn lampMirror(wp: vec3f, R: vec3f) -> vec3f {
  let t = tunnelAt(wp);
  if (t.x < 0.0 || t.x > TUNLEN || abs(t.y) > 6.0 || t.z < -1.0 || t.z > 6.0 || R.y < 0.03) { return vec3f(0.0); }
  let k = (${f(TUNNEL.crown - 0.4)} - t.z) / R.y;
  let a = t.x + dot(R.xz, TUNDIR) * k;
  let b = t.y + dot(R.xz, vec2f(-TUNDIR.y, TUNDIR.x)) * k;
  if (a < 0.0 || a > TUNLEN) { return vec3f(0.0); }
  let c = abs((fract(a / LAMPS) - 0.5) * LAMPS);
  return vec3f(1.0, 0.68, 0.34) * 15.0 * (1.0 - smoothstep(0.75, 1.25, c)) * (1.0 - smoothstep(0.16, 0.5, abs(b)));
}
`);

// three.js gives Android no comparison samplers, so there the four nearest depths are compared by hand
const COMPARES = typeof navigator === 'undefined' || !/Android/.test(navigator.userAgent);
export const SHADOW_SAMPLER = COMPARES ? 'sampler_comparison' : 'sampler';
const TAP = COMPARES
  ? `fn shadowTap(map: texture_depth_2d, s: sampler_comparison, uv: vec2f, z: f32) -> f32 { return textureSampleCompareLevel(map, s, uv, z); }`
  : `fn shadowTap(map: texture_depth_2d, s: sampler, uv: vec2f, z: f32) -> f32 {
  let top = vec2i(textureDimensions(map)) - 1;
  let p = uv * vec2f(top + 1) - 0.5;
  let i = vec2i(floor(p));
  let f = fract(p);
  let a = step(z, textureLoad(map, clamp(i, vec2i(0), top), 0));
  let b = step(z, textureLoad(map, clamp(i + vec2i(1, 0), vec2i(0), top), 0));
  let c = step(z, textureLoad(map, clamp(i + vec2i(0, 1), vec2i(0), top), 0));
  let d = step(z, textureLoad(map, clamp(i + vec2i(1, 1), vec2i(0), top), 0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;

/** Everything that stands between a point and the sun. */
export const shadowLib = wgslFn(/* wgsl */`
fn shadowAnchor() -> f32 { return 0.0; }
${TAP}
fn stillShadow(wp: vec3f, m: mat4x4f, map: texture_depth_2d, s: ${SHADOW_SAMPLER}, radius: f32) -> f32 {
  let sc = m * vec4f(wp, 1.0);
  let p = sc.xyz / sc.w;
  let uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  if (uv.x <= 0.001 || uv.x >= 0.999 || uv.y <= 0.001 || uv.y >= 0.999 || p.z >= 1.0) { return 1.0; }
  let texel = radius / vec2f(textureDimensions(map));
  var off = array<vec2f, 8>(
    vec2f(-0.326, -0.406), vec2f(-0.840, -0.074), vec2f(-0.696, 0.457), vec2f(-0.203, 0.621),
    vec2f(0.962, -0.195), vec2f(0.473, -0.480), vec2f(0.519, 0.767), vec2f(0.185, -0.893));
  var sum = 0.0;
  for (var i = 0; i < 8; i++) { sum += shadowTap(map, s, uv + off[i] * texel, p.z - 0.0006); }
  return sum / 8.0;
}
// The cars' own map, sharp where a wheel meets the road and softer along the shadow.
fn carShadow(wp: vec3f, m: mat4x4f, map: texture_depth_2d, s: ${SHADOW_SAMPLER}) -> f32 {
  let sc = m * vec4f(wp, 1.0);
  let uv = vec2f(sc.x * 0.5 + 0.5, 0.5 - sc.y * 0.5);
  if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998 || sc.z >= 1.0 || sc.z <= 0.0) { return 1.0; }
  let z = sc.z - 0.0007;
  var sum = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 2.39996;
    let q = sqrt((f32(i) + 0.5) / 8.0) * 0.0016;
    sum += shadowTap(map, s, uv + vec2f(cos(a), sin(a)) * q, z);
  }
  return sum / 8.0;
}
fn sunAt(wp: vec3f, radius: f32, smat: mat4x4f, smap: texture_depth_2d, sh: ${SHADOW_SAMPLER}, wmat: mat4x4f, wmap: texture_depth_2d, cmat: mat4x4f, cmap: texture_depth_2d) -> f32 {
  // the town has one map, the coast road east of it another
  var a = 1.0;
  if (wp.x < ${f(SPLIT)}) { a = stillShadow(wp, smat, smap, sh, radius); } else { a = stillShadow(wp, cmat, cmap, sh, radius); }
  if (a <= 0.0) { return 0.0; }
  return a * carShadow(wp, wmat, wmap, sh);
}
`, [skyLib]);

/** The bindings `sunAt` needs, for any material. */
export function lightInputs({ shadow, coastShadow, carShadow }) {
  const smap = texture(shadow.map);
  return { smat: U.shadowMat, smap, sh: samplerComparison(smap), wmat: U.carMat, wmap: texture(carShadow.map), cmat: U.coastMat, cmap: texture(coastShadow.map) };
}
export const LIGHT_PARAMS = `smat: mat4x4f, smap: texture_depth_2d, sh: ${SHADOW_SAMPLER}, wmat: mat4x4f, wmap: texture_depth_2d, cmat: mat4x4f, cmap: texture_depth_2d`;
