// The road itself: the asphalt ribbon with everything the years have done to it, and what lines it. Walls, kerbs, posts,
// lamps and the tunnel's lining are built with the same mesher as the town.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, attribute, positionWorld, normalWorld, uv } from 'three/tsl';
import { U } from '../core/uniforms.js';
import { lerp, smoothstep, clamp, noise2 } from '../core/math.js';
import { skyLib, shadowLib, tunnelLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';
import { heightLib } from '../world/heights.js';
import { MAT } from '../world/mesher.js';
import { groundHeight } from '../world/land.js';
import { tone, leaves, GREEN, BLOOMS, pick, pot, laundry, cafe, boulder } from '../world/clutter.js';
import { roadAt, roadPoint, surface, offRoad, ROAD_LENGTH, AT, TUNNEL } from './path.js';

const STONE = [0.46, 0.39, 0.29], IRON = [0.03, 0.03, 0.032], PAVE = [0.4, 0.33, 0.24];

const roadShade = wgslFn(/* wgsl */`
fn roadShade(wp: vec3f, nrm: vec3f, q: vec2f, info: vec4f, cam: vec3f, hmap: texture_2d<f32>, nz: texture_2d<f32>, sr: sampler, dome: texture_2d<f32>, ssky: sampler,
  carInv: mat4x4f, ${LIGHT_PARAMS}) -> vec4f {
  // q: metres right of the middle, metres along. info: half width, how much town, open sky, how hard cars brake and turn here
  let u = q.x;
  let s = q.y;
  let hw = info.x;
  let town = info.y;
  let toEye = cam - wp;
  let dist = length(toEye);
  let V = toEye / dist;
  let a = textureSample(nz, sr, wp.xz * 0.021);
  let b = textureSample(nz, sr, wp.xz * 0.133 + vec2f(0.3, 0.7));
  let c = textureSample(nz, sr, wp.xz * 0.71);
  // the small stones: laid twice at an angle to each other, now one and now the other on top, or the eye finds the grid
  let t1 = vec2f(wp.x * 0.819 + wp.z * 0.574, wp.z * 0.819 - wp.x * 0.574) * 2.63;
  let t2 = vec2f(wp.x * 0.407 - wp.z * 0.914, wp.z * 0.407 + wp.x * 0.914) * 3.37;
  let pick = smoothstep(0.44, 0.56, c.a * 0.5 + b.g * 0.5);
  let d = mix(textureSample(nz, sr, t1), textureSample(nz, sr, t2), pick);
  let dx = mix(textureSample(nz, sr, t1 + vec2f(0.0107, -0.0075)), textureSample(nz, sr, t2 + vec2f(0.0053, 0.0119)), pick);
  let dz = mix(textureSample(nz, sr, t1 + vec2f(0.0075, 0.0107)), textureSample(nz, sr, t2 + vec2f(-0.0119, 0.0053)), pick);
  // the grains: two sizes at two angles multiplied together, so that neither one's repeat can be seen
  let e0 = textureSample(nz, sr, t1 * 1.93 + vec2f(0.1, 0.4));
  let e1 = textureSample(nz, sr, t2.yx * 1.17 + vec2f(0.7, 0.2));
  let e = clamp((e0 + e1 - 1.0) * 0.8 + 0.5, vec4f(0.0), vec4f(1.0));
  // long streaks the way the traffic runs
  let run = textureSample(nz, sr, vec2f(u * 0.31, s * 0.012));
  let slide = textureSample(nz, sr, vec2f(u * 0.2 + sin(s * 0.045) * 0.12, s * 0.004 + 0.3));
  let soft = max(fwidth(u), 0.004);
  let close = 1.0 - smoothstep(14.0, 70.0, dist);
  let mid = 1.0 - smoothstep(60.0, 260.0, dist);

  // old asphalt: bleached grey-brown binder with paler stones worn out of it
  var col = mix(vec3f(0.088, 0.084, 0.079), vec3f(0.142, 0.134, 0.121), a.r * 0.6 + b.r * 0.5);
  let chip = smoothstep(0.52, 0.72, e.r * 0.6 + d.a * 0.4);
  col = mix(col, mix(vec3f(0.2, 0.185, 0.16), vec3f(0.3, 0.28, 0.245), e.a), chip * 0.5 * close);
  col *= 0.86 + 0.28 * d.r * mix(0.5, 1.0, close);
  var rough = 0.5 + 0.2 * b.a;
  // resurfaced stretches: newer, blacker, each with its own tone and a straight sealed seam
  let cut = hash2(floor(vec2f(s / 23.0 + 0.37, select(0.0, 1.0, u > 0.0))));
  let along = fract(s / 23.0 + 0.37) * 23.0;
  let l0 = cut.x * 9.0;
  let l1 = l0 + 3.0 + cut.y * 10.0;
  let w0 = mix(0.12, 0.9, fract(cut.x * 7.7));
  let w1 = hw - 0.5 - 0.8 * fract(cut.y * 5.3);
  let has = step(0.44, fract(cut.x * 3.1 + cut.y));
  let inCut = has * step(l0, along) * step(along, l1) * step(w0, abs(u)) * step(abs(u), w1);
  col = mix(col, vec3f(0.054, 0.052, 0.051) * (0.8 + 0.5 * b.r + 0.3 * chip), inCut * (0.45 + 0.4 * fract(cut.y * 9.1)));
  rough = mix(rough, 0.42, inCut * 0.7);
  let rim = min(min(abs(along - l0), abs(along - l1)), min(abs(abs(u) - w0), abs(abs(u) - w1)));
  let inBox = has * step(l0 - 0.1, along) * step(along, l1 + 0.1) * step(w0 - 0.1, abs(u)) * step(abs(u), w1 + 0.1);
  let seam = (1.0 - smoothstep(0.02, 0.055 + 0.02 * c.r, rim)) * inBox * mid;
  // cracks: long ones wandering along the lane joints, some right across, a few patches broken up like dried mud,
  // and the tar that was poured into the worst of them
  let wander = (b.r - 0.5) * 0.5 + (c.r - 0.5) * 0.13 + (d.r - 0.5) * 0.03;
  let alongD = min(abs(u - 0.16 + wander), abs(abs(u) - hw * 0.5 - 0.9 + wander * 1.4));
  let alongOn = smoothstep(0.5, 0.56, textureSample(nz, sr, vec2f(0.13, s * 0.0061)).r * 0.6 + a.a * 0.4);
  let cellS = floor(s / 7.3);
  let hc = hash2(vec2f(cellS, 4.7));
  let acrossD = abs(s - (cellS + 0.2 + 0.6 * hc.x) * 7.3 - u * (hc.y - 0.5) * 0.5 + wander * 1.6);
  let acrossOn = step(0.62, hc.y) * step(hc.x * 5.0 - 3.2, u * sign(hc.x - 0.5) + 1.2);
  let mud = smoothstep(0.1, 0.02, c.b) * smoothstep(0.585, 0.64, a.a * 0.55 + b.a * 0.45);
  let w2 = 0.004 + soft * 0.35;
  let faint = 0.004 / w2;
  let crack = max(max((1.0 - smoothstep(w2 * 0.5, w2 * 1.5, alongD)) * alongOn, (1.0 - smoothstep(w2 * 0.5, w2 * 1.5, acrossD)) * acrossOn) * min(1.0, faint * 1.6), mud * 0.7 * close) * mid;
  let tar = max(seam, (1.0 - smoothstep(0.022, 0.03 + soft, acrossD)) * acrossOn * step(0.8, hc.y) * mid);
  col = mix(col, vec3f(0.024, 0.023, 0.023), max(tar * 0.9, crack * 0.75));
  rough = mix(rough, 0.24, tar);
  // where the wheels run the stones are polished and dark with rubber; oil drips down the middle of each lane
  let lane = abs(abs(u) - hw * 0.5);
  let track = exp(-pow((lane - 0.78) / 0.3, 2.0));
  col *= 1.0 - track * (0.3 + 0.2 * run.r) * mix(1.0, 0.6, town);
  rough -= track * 0.09;
  col *= 1.0 - exp(-pow(lane / 0.26, 2.0)) * 0.12 * smoothstep(0.35, 0.65, run.a);
  // black lines laid by tyres going in too fast
  let skid = smoothstep(0.5, 0.95, info.w) * smoothstep(0.5, 0.6, slide.r) * exp(-pow((lane - 0.72) / 0.14, 2.0));
  col *= 1.0 - skid * 0.6;

  // paint: thick once, now chipped down to the stones and driven grey
  let worn = smoothstep(0.34, 0.62, c.r * 0.42 + d.r * 0.3 + b.a * 0.42 - 0.04);
  let wide = 0.065;
  let edge = 1.0 - smoothstep(wide - soft, wide + soft, abs(abs(u) - (hw - 0.3)));
  let dash = step(fract(s / 9.0), 0.42);
  let solid = smoothstep(0.35, 0.55, info.w);
  let middle = (1.0 - smoothstep(wide - soft, wide + soft, abs(u))) * max(dash, solid);
  var paint = max(edge, middle * step(2.95, hw)) * (1.0 - step(0.95, town) * step(hw, 2.65));
  paint *= 1.0 - step(3.7, hw) * town;
  let keep = paint * worn * mix(0.82, 0.55, track);
  col = mix(col, vec3f(0.56, 0.53, 0.46) * (0.7 + 0.35 * b.r) * (0.85 + 0.2 * d.r), keep);
  rough = mix(rough, 0.42, keep);

  // the sides gather dust, gravel and needles, and weeds push through
  let rim2 = hw - abs(u) + (b.r - 0.5) * 0.5 + (c.r - 0.5) * 0.3;
  let dusty = 1.0 - smoothstep(-0.12, 0.42, rim2);
  let grit = mix(vec3f(0.19, 0.155, 0.105), vec3f(0.3, 0.255, 0.185), d.r * 0.6 + e.r * 0.4) * (0.7 + 0.5 * c.a);
  col = mix(col, grit, dusty * mix(0.92, 0.55, town));
  let weed = smoothstep(0.58, 0.7, c.g * 0.5 + b.g * 0.5) * smoothstep(0.1, -0.3, rim2) * (1.0 - town * 0.6);
  col = mix(col, mix(vec3f(0.04, 0.055, 0.016), vec3f(0.13, 0.12, 0.045), d.a), weed * 0.85);
  rough = mix(rough, 0.95, max(dusty, weed));
  // what blows across from the hill
  let litter = smoothstep(0.765, 0.79, d.g * 0.55 + c.a * 0.28 + a.r * 0.2 + dusty * 0.06) * close;
  col = mix(col, mix(vec3f(0.17, 0.1, 0.035), vec3f(0.09, 0.085, 0.03), e.r), litter * 0.8);

  var n = normalize(nrm);
  let bump = vec2f(dx.r - d.r, dz.r - d.r) * 0.36 * close * (1.0 - tar * 0.8) + vec2f(dx.a - d.a, dz.a - d.a) * 0.4 * close * chip;
  n = normalize(n - vec3f(bump.x, 0.0, bump.y));

  let shadow = sunAt(wp + vec3f(0.0, 0.05, 0.0), 1.0, smat, smap, sh, wmat, wmap, cmat, cmap);
  let day = daylight(wp);
  let open = skyView(hmap, sr, wp, n) * info.z;
  // under the car it is dark
  let l = (carInv * vec4f(wp, 1.0)).xyz;
  let body = length(max(abs(l.xz) - vec2f(1.75, 0.62), vec2f(0.0)));
  let under = 1.0 - 0.94 * exp(-body * body * 5.5) * step(abs(l.y), 0.6);
  let amb = (mix(GNDAMB * 0.6, SKYAMB, 0.35 + 0.65 * open) * (0.3 + 0.7 * open) + vec3f(0.15, 0.105, 0.064) * (1.0 - open)) * day * under;
  var out = col * (SUNCOL * max(dot(n, SUN), 0.0) * shadow * 0.9 + amb * 0.92 + lampLight(wp) * under);

  // low light skates along it: every stone's top catches the sun, and toward the horizon the whole road shines
  let NoV = max(dot(n, V), 0.02);
  let H = normalize(V + SUN);
  // looked along, the stones hide each other's polished tops: rough asphalt never turns to foil
  let r = clamp(rough + 0.22 * pow(1.0 - NoV, 6.0), 0.3, 0.95);
  let al = r * r;
  let NoH = max(dot(n, H), 0.0);
  let den = NoH * NoH * (al * al - 1.0) + 1.0;
  let D = al * al / (3.14159 * den * den);
  let F = 0.04 + (max(1.0 - r, 0.04) - 0.04) * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  let k = al * 0.5;
  let NoL = max(dot(n, SUN), 0.0);
  let vis = 0.25 / ((NoV * (1.0 - k) + k) * (NoL * (1.0 - k) + k));
  let polish = (1.0 - dusty * 0.8) * (1.0 - weed);
  // only the worn tops of the stones shine: a glitter close by, a dull bloom further off, less of it where rubber lies
  let glint = mix(0.8, 0.5 + 0.7 * smoothstep(0.36, 0.74, e.r * 0.7 + d.r * 0.3), close) * (1.0 - track * 0.35) * (1.0 - inCut * 0.4);
  out += SUNCOL * min(D * F * vis, 2.4) * glint * NoL * shadow * polish;
  let R = reflect(-V, normalize(mix(vec3f(0.0, 1.0, 0.0), n, 0.5)));
  let Fs = (0.04 + (max(1.0 - r, 0.04) - 0.04) * pow(1.0 - NoV, 5.0)) / (1.0 + al * 3.5);
  let sky = skyWithClouds(normalize(vec3f(R.x, abs(R.y) + 0.03, R.z)), dome, ssky, 5.5).rgb;
  out += sky * Fs * open * day * under * polish * 0.8;
  out = aerial(out, cam, wp);
  return vec4f(out, 2.0 + log(max(dist, 1.0)));
}
fn hash2(p: vec2f) -> vec2f {
  let h = sin(vec2f(dot(p, vec2f(127.1, 311.7)), dot(p, vec2f(269.5, 183.3)))) * 43758.5453;
  return fract(h);
}
`, [skyLib, shadowLib, tunnelLib, heightLib]);

/** How open the sky is over a spot of road: the hill on its right takes a good part of it. */
function openness(r) {
  let h = 0;
  for (const d of [5, 11, 20]) h = Math.max(h, (groundHeight(r.x - r.hz * d, r.z + r.hx * d) - r.y) / d);
  return 1 / (1 + 0.75 * Math.max(0, h));
}

export function buildRoad(deps) {
  const mat = new THREE.NodeMaterial(), nz = texture(deps.noise2D), dome = texture(deps.sky.texture), meshes = [];
  mat.fragmentNode = roadShade({
    wp: positionWorld, nrm: normalWorld, q: uv(), info: attribute('info', 'vec4'), cam: U.camPos, hmap: texture(deps.heights), nz, sr: sampler(nz), dome, ssky: sampler(dome),
    carInv: U.carInv, ...lightInputs(deps),
  });
  const PART = 110, W = 11, r = {};
  for (let from = 0; from < ROAD_LENGTH; from += PART) {
    const to = Math.min(ROAD_LENGTH, from + PART), n = Math.round(to - from), pos = [], q = [], info = [], index = [];
    for (let i = 0; i <= n; i++) {
      const s = lerp(from, to, i / n);
      roadAt(s, r);
      const town = smoothstep(AT.gate - 25, AT.gate + 5, s), left = lerp(1.0, 0.12, town), right = lerp(0.75, 0.12, town);
      let hard = 0;
      for (const d of [0, 15, 30, 45]) hard = Math.max(hard, Math.abs(roadAt(Math.min(ROAD_LENGTH, s + d)).k));
      const open = town < 1 ? lerp(openness(r), 1, town) : 1;
      for (let j = 0; j < W; j++) {
        const f = j / (W - 1), u = j === 0 ? -r.hw - left : j === W - 1 ? r.hw + right : lerp(-r.hw, r.hw, (j - 1) / (W - 3));
        const y = r.y + surface(s, clamp(u, -r.hw, r.hw), r.bank) - (f === 0 || f === 1 ? 0.05 : 0);
        pos.push(r.x - r.hz * u, y, r.z + r.hx * u);
        q.push(u, s);
        info.push(r.hw, town, open, clamp(hard * 130 - 0.25));
      }
      if (i < n) for (let j = 0; j < W - 1; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; index.push(a, b, c, b, d, c); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(q, 2));
    g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4));
    g.setIndex(index);
    g.computeVertexNormals();
    meshes.push(new THREE.Mesh(g, mat));
  }
  return meshes;
}

// ---------- what lines it
const P = (s, u, up = 0) => { const p = roadPoint(s, u, {}); return [p.x, p.y + up, p.z]; };
/** A block that follows the road from s0 to s1 between u0 and u1, its foot and head given in metres over the road. */
function block(m, s0, s1, u0, u1, low, high, color, mat, ends = true) {
  const r0 = roadAt(s0), r1 = roadAt(s1), at = (r, u, h) => [r.x - r.hz * u, r.y + h, r.z + r.hx * u];
  const [a, b] = u0 < u1 ? [u0, u1] : [u1, u0];
  const A = at(r0, a, low), B = at(r0, b, low), C = at(r1, b, low), D = at(r1, a, low), E = at(r0, a, high), F = at(r0, b, high), G = at(r1, b, high), H = at(r1, a, high);
  m.face([E, F, G, H], color, mat);
  m.face([B, C, G, F], color, mat);
  m.face([D, A, E, H], color, mat);
  if (ends) { m.face([A, B, F, E], color, mat); m.face([C, D, H, G], color, mat); }
}

export function dressRoad(blocks, rand, detail) {
  const at = (s, u = 0) => { const p = P(s, u); return blocks.at(p[0], p[2]); };
  const open = (s) => s < TUNNEL.s0 - 4 || s > TUNNEL.s1 + 4;

  // ---------- the low stone wall over the drop. Some of it solid, some of it blocks with gaps you can see the sea through
  for (let s = 2; s < AT.gate - 26;) {
    const gapped = noise2(s * 0.011, 3) > 0.5, len = gapped ? 2.1 + rand() * 0.5 : 2.6 + rand() * 0.8, gap = gapped ? 0.55 : 0;
    if (!open(s) || !open(s + len)) { s += 1; continue; }
    const r = roadAt(s), u0 = -r.hw - 0.5, u1 = u0 - 0.46, m = at(s, u0), c = tone(STONE, 0.62 + rand() * 0.3), h = (s > 380 && s < 600 ? 0.56 : 0.74) + (rand() - 0.5) * 0.05;
    m.setWear(0.6, 2);
    block(m, s, s + len, u0, u1, -1.6, h, c, MAT.stone);
    // coping stones, no two bedded alike
    const n = gapped ? 2 : 3;
    for (let i = 0; i < n; i++) block(m, s + (len * i) / n + 0.02, s + (len * (i + 1)) / n - 0.02, u0 + 0.05, u1 - 0.05, h - 0.02, h + 0.1 + rand() * 0.025, tone(STONE, 0.8 + rand() * 0.32), MAT.dressed);
    if (gapped) block(m, s + len - 0.1, s + len + gap + 0.1, u0 - 0.06, u1 + 0.06, -1.6, 0.2, tone(STONE, 0.7), MAT.stone);
    if (rand() < 0.05 * detail) { const p = P(s + len / 2, u1 - 0.3); leaves(m, rand, p[0], p[1] + 0.5, p[2], 1.0, 0.6, 0.8, 50, 0.42, rand() < 0.45 ? pick(rand, BLOOMS) : GREEN); }
    s += len + gap;
  }
  // ---------- iron lamps on the sea side, marker posts on the other, chevrons and signs at the corner
  for (let s = 24; s < AT.gate - 20; s += 36) {
    if (!open(s) || (s > 440 && s < 540)) continue;
    const r = roadAt(s), u = -r.hw - 1.12, p = P(s, u), m = at(s, u);
    m.setWear(0.4, 3);
    m.lathe(p[0], p[2], [[0.13, p[1] - 1.2], [0.13, p[1] + 0.5], [0.08, p[1] + 0.7], [0.055, p[1] + 4.6]], 8, IRON, MAT.metal);
    const q = P(s, u + 0.95, 0);
    m.rod([p[0], p[1] + 4.5, p[2]], [q[0], p[1] + 4.85, q[2]], 0.06, IRON, MAT.metal);
    m.lathe(q[0], q[2], [[0.05, p[1] + 4.36], [0.17, p[1] + 4.42], [0.17, p[1] + 4.68]], 10, [0.5, 0.42, 0.3], MAT.lamp);
    m.lathe(q[0], q[2], [[0.26, p[1] + 4.64], [0.1, p[1] + 4.84], [0.02, p[1] + 4.92]], 10, IRON, MAT.metal);
  }
  for (let s = 8; s < AT.gate - 30; s += 18) {
    if (!open(s)) continue;
    const r = roadAt(s), p = P(s, r.hw + 0.6), m = at(s, r.hw);
    m.push(p, Math.atan2(-r.hz, r.hx));
    m.box(0, -0.4, 0, 0.1, 1.28, 0.13, [0.62, 0.6, 0.54], MAT.paint);
    m.box(0, 0.62, 0, 0.106, 0.2, 0.136, [0.03, 0.03, 0.03], MAT.paint);
    m.box(-0.052, 0.66, 0, 0.012, 0.11, 0.07, [0.62, 0.05, 0.02], MAT.paint);
    m.pop();
  }
  const sign = (s, u, draw) => { const r = roadAt(s), p = P(s, u), m = at(s, u); m.push(p, Math.atan2(-r.hx, -r.hz)); m.rod([0, -0.8, 0], [0, 2.3, 0], 0.06, [0.3, 0.3, 0.29], MAT.metal); draw(m); m.pop(); };
  const RED = [0.6, 0.03, 0.02], PALE = [0.72, 0.7, 0.64], INK = [0.03, 0.03, 0.03];
  const chevron = (m) => {
    m.slab(0, 0.75, 0.05, 0.9, 0.9, 0.03, INK, MAT.paint);
    for (const k of [-0.26, 0.12]) m.face([[k - 0.1, 0.8, 0.07], [k + 0.1, 0.8, 0.07], [k + 0.3, 1.2, 0.07], [k + 0.1, 1.2, 0.07]], PALE, MAT.paint).face([[k + 0.1, 1.2, 0.07], [k + 0.3, 1.2, 0.07], [k + 0.1, 1.6, 0.07], [k - 0.1, 1.6, 0.07]], PALE, MAT.paint);
  };
  for (const d of [-84, -70, -56, -42, -28]) sign(AT.corner + d, -roadAt(AT.corner + d).hw - 1.35, chevron);
  const disc = (m) => { for (const [r, z, c] of [[0.31, 0.05, RED], [0.23, 0.06, PALE]]) for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.2832, b = ((i + 1) / 20) * 6.2832; m.face([[0, 2.0, z], [Math.cos(a) * r, 2 + Math.sin(a) * r, z], [Math.cos(b) * r, 2 + Math.sin(b) * r, z]], c, MAT.paint); } };
  for (const s of [TUNNEL.s0 - 30, AT.gate - 34]) sign(s, roadAt(s).hw + 0.9, disc);
  for (const s of [AT.corner - 150, AT.bay - 60, TUNNEL.s1 + 60]) sign(s, roadAt(s).hw + 0.9, (m) => {
    m.face([[-0.42, 1.65, 0.05], [0.42, 1.65, 0.05], [0, 2.4, 0.05]], RED, MAT.paint);
    m.face([[-0.28, 1.73, 0.06], [0.28, 1.73, 0.06], [0, 2.24, 0.06]], PALE, MAT.paint);
  });
  // ---------- stretches of old retaining wall at the foot of the rock
  for (let s = 0; s < AT.gate - 26; s += 4) {
    if (!open(s) || !open(s + 4) || noise2(s * 0.017 + 30, 7) < 0.56 || s < AT.corner - 60) continue;
    const r = roadAt(s), m = at(s, r.hw), h = 1.1 + 1.3 * noise2(s * 0.03, 2), c = r.hw;
    m.setWear(0.7, 2);
    block(m, s, s + 4.02, c + 1.05, c + 1.75, -0.6, h, tone(STONE, 0.48 + rand() * 0.26), MAT.stone);
    block(m, s, s + 4.02, c + 1.0, c + 1.8, h, h + 0.1, tone(STONE, 0.95 + rand() * 0.2), MAT.dressed);
  }
  // ---------- what has come down off the face and been pushed aside
  for (let s = 4; s < AT.gate - 26; s += 0.7 + rand() * 2.6) {
    if (!open(s)) continue;
    const side = rand() < 0.86 ? 1 : -1, r = roadAt(s), foot = side * (r.hw + 0.72 + rand() ** 2 * 1.9), p = P(s, foot), high = groundHeight(P(s, side * (r.hw + 4.5))[0], P(s, side * (r.hw + 4.5))[2]) - p[1];
    if (side > 0 ? high < 2.2 : rand() < 0.5) continue;
    const size = 0.1 + rand() ** 3 * (Math.abs(foot) > r.hw + 1.2 ? 0.75 : 0.28);
    boulder(at(s, foot), rand, p[0], Math.max(p[1], groundHeight(p[0], p[2])) + size * 0.16, p[2], size);
  }
  tunnel(blocks, rand);
  townRoad(blocks, rand, detail, at);
}

/** The bore: shotcrete over rock, a kerb each side, lamps in the roof, and a dressed stone arch at either end. */
function tunnel(blocks, rand) {
  const T = TUNNEL, nx = -T.dz, nz = T.dx, floor = (a) => lerp(T.y0, T.y1, clamp(a / T.length));
  const W = (a, b, h) => [T.x + T.dx * a + nx * b, floor(a) + h, T.z + T.dz * a + nz * b];
  const arch = [];
  for (let i = 0; i <= 2; i++) arch.push([-T.half, -0.4 + ((T.wall + 0.4) * i) / 2]);
  for (let i = 1; i < 14; i++) { const q = Math.PI * (1 - i / 14); arch.push([Math.cos(q) * T.half, T.wall + Math.sin(q) * (T.crown - T.wall)]); }
  for (let i = 2; i >= 0; i--) arch.push([T.half, -0.4 + ((T.wall + 0.4) * i) / 2]);
  const rough = (a, i) => (a < 0.5 || a > T.length - 0.5 ? 0 : (noise2(a * 0.6, i * 0.9) - 0.5) * 0.36);
  const STEP = 1.6;
  for (let a = 0; a < T.length; a += STEP) {
    const b = Math.min(T.length, a + STEP), p = W((a + b) / 2, 0, 0), m = blocks.at(p[0], p[2]);
    m.setWear(0.9, 6);
    const pt = (q, k) => { const [x, y] = arch[k], l = 1 + rough(q, k) / T.half; return W(q, x * l, y > T.wall ? T.wall + (y - T.wall) * l : y); };
    for (let i = 0; i < arch.length - 1; i++) m.face([pt(b, i), pt(a, i), pt(a, i + 1), pt(b, i + 1)], tone([0.37, 0.345, 0.3], 0.92 + noise2(a * 0.2, i) * 0.14), MAT.lining);
    for (const side of [-1, 1]) {
      const x0 = side * (T.half - 0.75), x1 = side * (T.half + 0.3);
      m.face([W(a, x0, 0.2), W(b, x0, 0.2), W(b, x1, 0.2), W(a, x1, 0.2)], [0.36, 0.34, 0.3], MAT.dressed, [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]]);
      m.face([W(a, x0, -0.4), W(b, x0, -0.4), W(b, x0, 0.2), W(a, x0, 0.2)], Math.round(a / STEP) % 2 ? [0.6, 0.57, 0.5] : [0.04, 0.04, 0.04], MAT.paint);
    }
  }
  for (let a = 4; a < T.length; a += 8) {
    const p = W(a, 0, T.crown - 0.35), m = blocks.at(p[0], p[2]);
    m.push(p, Math.atan2(-T.dz, T.dx));
    m.box(0, 0, 0, 1.5, 0.12, 0.34, [0.7, 0.6, 0.4], MAT.lamp, { bottom: true });
    m.box(0, 0.12, 0, 1.6, 0.16, 0.44, IRON, MAT.metal);
    m.pop();
  }
  // the dressed ends: a wall of squared stone with a ring of long stones round the opening
  for (const [a0, out] of [[0, -1], [T.length, 1]]) {
    const at = (b, h, o) => W(a0 + out * o, b, h), p = at(0, 0, 0), m = blocks.at(p[0], p[2]), H = 9.4, X = 8.6;
    m.setWear(0.7, H);
    const ring = arch.map(([x, y]) => [x * 1.16, y > T.wall ? T.wall + (y - T.wall) * 1.2 : y]);
    // where a line from the middle of the opening meets the edge of the wall
    const brim = ([x, y]) => { if (y <= T.wall) return [Math.sign(x) * X, y]; const k = Math.min(X / Math.max(Math.abs(x), 1e-6), (H - T.wall) / (y - T.wall)); return [x * k, T.wall + (y - T.wall) * k]; };
    for (let i = 0; i < arch.length - 1; i++) {
      const [A, B, C, D] = [arch[i], arch[i + 1], ring[i], ring[i + 1]], E = brim(C), F = brim(D), c = tone(STONE, 0.95 + (i % 2) * 0.22 + rand() * 0.12);
      m.face([at(...A, 2.6), at(...B, 2.6), at(...D, 2.6), at(...C, 2.6)], c, MAT.dressed);
      m.face([at(...A, 0), at(...A, 2.6), at(...B, 2.6), at(...B, 0)], tone(c, 0.85), MAT.dressed);
      m.face([at(...C, 2.5), at(...D, 2.5), at(...F, 2.5), at(...E, 2.5)], tone(STONE, 0.8 + rand() * 0.2), MAT.stone);
      if (Math.abs(Math.abs(E[0]) - X) < 0.01 !== Math.abs(Math.abs(F[0]) - X) < 0.01) m.face([at(...E, 2.5), at(...F, 2.5), at(Math.sign(E[0] + F[0]) * X, H, 2.5)], tone(STONE, 0.88), MAT.stone);
    }
    m.face([at(-X - 0.3, H, 2.8), at(X + 0.3, H, 2.8), at(X + 0.3, H + 0.4, 2.8), at(-X - 0.3, H + 0.4, 2.8)], tone(STONE, 1.2), MAT.dressed);
    m.face([at(-X - 0.3, H + 0.4, 2.8), at(X + 0.3, H + 0.4, 2.8), at(X + 0.3, H + 0.4, -3), at(-X - 0.3, H + 0.4, -3)], tone(STONE, 1.1), MAT.dressed, [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]]);
    for (const side of [-1, 1]) m.face([at(side * X, -1, 2.5), at(side * X, -1, -4), at(side * X, H, -4), at(side * X, H, 2.5)], tone(STONE, 0.8), MAT.stone);
    for (let i = 0; i < 6; i++) { const q = at((rand() - 0.5) * 14, H + 0.5, 2.0); leaves(m, rand, q[0], q[1], q[2], 1.5, 0.9, 1.0, 60, 0.5, rand() < 0.3 ? BLOOMS[0] : GREEN); }
  }
}

/** Kerbs and paving up to the house fronts, washing overhead, and what people leave standing at the side of a street. */
function townRoad(blocks, rand, detail, at) {
  for (let s = AT.gate - 24; s < ROAD_LENGTH - 12; s += 2) {
    const e = s + 2, r = roadAt(s, {}), r1 = roadAt(e, {}), m = at(s, 0), street = s < AT.quay - 14, mole = s > AT.mole - 18;
    m.setWear(0.6, 2);
    for (const side of [-1, 1]) {
      const k = side * r.hw, c = tone(STONE, 1.0 + rand() * 0.35);
      if (!mole) block(m, s + 0.02, e - 0.02, k, k + side * 0.2, -0.3, street ? 0.1 : 0.15, c, MAT.dressed, false);
      if (!street) continue;
      // the apron, level with the kerb, runs in under the walls on either side
      const a = P(s, k + side * 0.18), b = P(e, side * (r1.hw + 0.18)), A = P(s, k + side * 2.4), B = P(e, side * (r1.hw + 2.4));
      a[1] = A[1] = r.y + 0.09; b[1] = B[1] = r1.y + 0.09;
      m.face(side > 0 ? [a, A, B, b] : [A, a, b, B], tone(PAVE, 0.75 + rand() * 0.3), MAT.cobble);
      const low = Math.min(groundHeight(A[0], A[2]), groundHeight(B[0], B[2]));
      if (low < r.y - 0.5) {
        const d = [A[0], low - 0.8, A[2]], D = [B[0], low - 0.8, B[2]];
        m.face(side > 0 ? [A, d, D, B] : [d, A, B, D], tone(STONE, 0.85 + rand() * 0.2), MAT.stone);
        // somewhere to lean, until the first house takes over
        if (s < AT.gate + 26) block(m, s, e, side * (r.hw + 2.02), side * (r.hw + 2.4), 0.02, 0.95, tone(STONE, 1.0 + rand() * 0.15), MAT.stone, true);
      }
    }
  }
  if (detail < 0.5) return;
  // washing strung across, high enough for a van
  for (let s = AT.gate + 14; s < AT.quay - 24; s += 8 + rand() * 9) {
    if (s > AT.square - 24 && s < AT.squareOut + 6) continue;
    const r = roadAt(s), h = 5.4 + rand() * 3.4, hw = r.hw;
    laundry(at(s), rand, P(s, -hw - 1.2, h), P(s + (rand() - 0.5) * 2, hw + 1.1, h));
  }
  // pots and lemon trees against the walls, and tables where there is room
  for (let s = AT.gate + 4; s < AT.quay - 20; s += 4 + rand() * 5) {
    const side = rand() < 0.5 ? -1 : 1, p = P(s, side * (roadAt(s).hw + 0.42), 0.04), m = at(s, 0);
    if (rand() < 0.62) pot(m, rand, p[0], p[1], p[2], 0.9 + rand() * 0.6);
  }
  for (const [x, z] of [[33, -22], [25, -20], [16, -18.5], [7, -15.5], [-2, -14], [-7, -14.5]]) if (offRoad(x, z) > 1.4) cafe(blocks.at(x, z), rand, x, 11.94, z);
  for (const [x, z] of [[29, -17.4], [12, -14.4], [1, -12.6]]) if (offRoad(x, z) > 0.7) lemon(blocks.at(x, z), rand, x, 11.94, z);
  for (let x = -60; x < 84; x += 17 + rand() * 8) if (offRoad(x, 23.4) > 0.9) lemon(blocks.at(x, 23.4), rand, x, 2.68, 23.4);
}

/** A lemon tree in a terracotta tub. */
function lemon(m, rand, x, y, z) {
  m.setWear(0.3, 2);
  m.lathe(x, z, [[0.34, y], [0.46, y + 0.55], [0.5, y + 0.62], [0.42, y + 0.62]], 12, [0.46, 0.2, 0.1], MAT.dressed);
  m.rod([x, y + 0.5, z], [x + 0.05, y + 1.5, z], 0.09, [0.16, 0.12, 0.07], MAT.wood);
  leaves(m, rand, x, y + 2.0, z, 0.85, 0.75, 0.85, 130, 0.34, GREEN);
  for (let i = 0; i < 26; i++) {
    const a = rand() * 6.28, h = (rand() - 0.5) * 1.1, r = 0.78 * Math.sqrt(Math.max(0.1, 1 - (h / 0.8) ** 2));
    const lx = x + Math.cos(a) * r, lz = z + Math.sin(a) * r, ly = y + 2 + h;
    m.lathe(lx, lz, [[0.005, ly], [0.045, ly + 0.03], [0.045, ly + 0.07], [0.005, ly + 0.11]], 6, [0.82, 0.6, 0.03], MAT.paint);
  }
}
