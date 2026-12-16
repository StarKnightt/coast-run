// What is heard and when. The film's soundtrack is laid out against the same clock, car and camera as the picture and
// rendered ahead; on a drive the same ears listen to the car as it goes.
import * as THREE from 'three/webgpu';
import { Soundscape } from './soundscape.js';
import { EngineSound } from './engine.js';
import { cameraAt, CAMERA_CUTS, FILM_LENGTH } from '../film/camera.js';
import { filmCar } from '../car/run.js';
import { CAST } from '../car/cast.js';
import { TOWER } from '../world/town.js';
import { shoreZ, groundHeight, BREAKWATER } from '../world/land.js';
import { AT, TUNNEL, inTunnel, roadPoint } from '../road/path.js';
import { clamp, smoothstep, noise2, rng } from '../core/math.js';

const BELL = new THREE.Vector3(TOWER.x, TOWER.y + 22, TOWER.z);
const right = new THREE.Vector3(), to = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

/** Loudness (by distance) and left-right position of a sound at p heard from a camera pose. */
export function hear(pose, p, reach) {
  right.subVectors(pose.look, pose.pos).cross(up).normalize();
  to.copy(p).sub(pose.pos);
  const d = to.length();
  return { near: Math.pow(clamp(1 - d / reach), 2), pan: d > 0.1 ? right.dot(to) / d : 0, d };
}

/** What surrounds a listener at `pose` when the car beside it does `v` m/s. */
export function listen(pose, car, t) {
  const p = pose.pos, over = p.y - Math.max(0, groundHeight(p.x, p.z));
  const town = smoothstep(150, 60, Math.abs(p.x + 25)) * smoothstep(75, 20, p.z) * smoothstep(-160, -60, p.z);
  const shore = clamp(1 - Math.max(0, shoreZ(p.x) - p.z) / 120), dark = inTunnel(car.s, 6), v = Math.abs(car.v);
  return {
    speed: clamp(v / 62) * (1 - 0.5 * dark),
    gust: noise2(t * 1.3, 4.2),
    sea: (0.2 + 0.8 * clamp(1 - p.y / 95)) * (0.3 + 0.7 * shore) * (1 - dark),
    town: town * clamp(1.15 - over / 95),
  };
}

/** The car as the engine room needs it, heard from `pose`. */
export function hearCar(pose, car) {
  const h = hear(pose, car.pos, 400), v = Math.abs(car.v);
  to.subVectors(pose.pos, car.pos).normalize();
  return {
    rpm: car.rpm, load: car.throttle, v, slide: clamp(Math.abs(car.slip) * 3.2 - 0.12 + (car.locked ? 0.5 : 0) + clamp(car.brake - 0.8) * 1.2), scrape: car.scrape || 0,
    near: Math.min(1.25, Math.pow(5.6 / Math.max(h.d, 3.6), 0.75)), pan: h.pan * clamp(h.d / 6), behind: 0.5 - 0.5 * to.dot(car.fwd), tunnel: inTunnel(car.s, 5),
    town: smoothstep(AT.gate - 10, AT.gate + 15, car.s) * (1 - smoothstep(AT.quay - 15, AT.quay + 5, car.s)),
  };
}

/** Calls back for what flicks past between two moments: lamp posts, the mouths of the tunnel, other people. */
function passing(was, now, others, tell) {
  if (!was || Math.abs(now.s - was.s) > 12) return;
  const a = Math.min(was.s, now.s), b = Math.max(was.s, now.s), v = Math.abs(now.v);
  if (v > 16 && b < AT.gate - 20 && !inTunnel(b, 1) && Math.floor((a - 24) / 36) !== Math.floor((b - 24) / 36)) tell('post', v);
  for (const m of [TUNNEL.s0, TUNNEL.s1]) if (a < m && b >= m) tell('mouth', v);
  others.forEach((o, i) => { const d0 = was.others?.[i], d1 = o - now.s; if (d0 !== undefined && d0 * d1 < 0 && Math.abs(d1) < 6) tell('car', v, i); });
}
const flick = (s, at, kind, v) => {
  const k = clamp(v / 60);
  if (kind === 'post') s.whoosh(at, 0.05 + 0.13 * k * k, -0.7, 0.24 - 0.1 * k, 900 + 1500 * k);
  else if (kind === 'mouth') { s.whoosh(at, 0.3 * k, 0, 0.5, 700); s.whoosh(at + 0.04, 0.16 * k, 0, 0.3, 2600); }
  else s.whoosh(at, 0.08 + 0.2 * k, 0.55, 0.42, 1500);
};
const filmOthers = (t) => CAST.map(({ film: [at, s0, , speed] }) => (Math.abs(t - at) < 9 ? s0 + speed * (t - at) : -999));

function schedule(s) {
  const rand = rng(4711), engine = new EngineSound(s);
  const at = (t) => cameraAt(clamp(t, 0, FILM_LENGTH));
  let was = null, gear = 0, take = -1;
  for (let i = 0; i < FILM_LENGTH * 40; i++) {
    const t = i / 40, car = filmCar(t), pose = at(t), cut = CAMERA_CUTS.filter((c) => t >= c).length;
    engine.set(hearCar(pose, car), t, cut !== take ? 0.002 : 0.02);
    if (i % 4 === 0) s.set(listen(pose, car, t), t);
    if (gear && car.gear !== gear && cut === take) { const h = hearCar(pose, car); engine.change(t, h.near, h.pan, car.gear > gear); }
    gear = car.gear;
    take = cut;
    const others = filmOthers(t);
    passing(was, car, others, (kind, v) => flick(s, t, kind, v));
    was = { s: car.s, others: others.map((o) => o - car.s) };
    // the scooter's little engine as it is caught and left behind
    if (i % 4 === 0) { const n = scooter(pose, t); s.buzz(n.near, n.pan, n.v, t); }
  }
  // the bell as the town comes up, again from the end of the mole
  for (const [from, n] of [[16.2, 4], [38.4, 3]]) for (let i = 0; i < n; i++) { const t = from + i * 2.15, h = hear(at(t), BELL, 420); s.bell(t, 0.015 + h.near * 0.13, h.pan * 0.7); }
  s.wings(21.6, 1.8, 0.16, 0.3);
  for (let t = 29.5; t < FILM_LENGTH; t += 1.0 + rand() * 1.5) {
    const q = BREAKWATER[(rand() * BREAKWATER.length) | 0], h = hear(at(t), new THREE.Vector3(q[0], 2, q[1]), 110);
    s.crash(t, h.near * 0.7, h.pan, 1 + rand() * 0.4);
  }
  for (let t = 0.9; t < FILM_LENGTH - 1; t += 1.2 + rand() * 2.6) {
    const quay = smoothstep(28, 31, t);
    if (t < 12 || t > 14.2) s.gull(t, 0.018 + rand() * rand() * 0.05 + quay * rand() * 0.06, rand() * 1.8 - 0.9, 0.82 + rand() * 0.45);
  }
  s.master.gain.setValueAtTime(0, 0);
  s.master.gain.linearRampToValueAtTime(0.9, 0.06);
  s.master.gain.setValueAtTime(0.9, FILM_LENGTH - 0.8);
  s.master.gain.linearRampToValueAtTime(0, FILM_LENGTH - 0.02);
}

const spot = new THREE.Vector3(), point = {};
function scooter(pose, t) {
  let best = { near: 0, pan: 0, v: 8 };
  for (const { kind, film: [at, s0, u, speed] } of CAST) {
    if (kind !== 'scooter' || Math.abs(t - at) > 9) continue;
    roadPoint(s0 + speed * (t - at), u, point);
    const h = hear(pose, spot.set(point.x, point.y + 0.4, point.z), 34);
    if (h.near > best.near) best = { near: h.near, pan: h.pan, v: Math.abs(speed) };
  }
  return best;
}

let track = null;
/** The whole soundtrack as one buffer. The same call serves the page and the recorder. */
export function renderSoundtrack(sampleRate = 44100) {
  track ??= (async () => {
    const ctx = new OfflineAudioContext(2, Math.ceil(FILM_LENGTH * sampleRate), sampleRate);
    schedule(new Soundscape(ctx));
    return level(await ctx.startRendering());
  })();
  return track;
}

/** Brings a finished track up to full level. */
async function level(buf) {
  // a little at a time: the film may already be playing, and one long pass would hold up a frame
  const sides = [buf.getChannelData(0), buf.getChannelData(1)], STRIDE = 1 << 18;
  const inSteps = async (fn) => {
    for (const d of sides) for (let a = 0; a < d.length; a += STRIDE) {
      fn(d, a, Math.min(d.length, a + STRIDE));
      await new Promise((r) => setTimeout(r));
    }
  };
  let peak = 0;
  await inSteps((d, a, b) => { for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(d[i])); });
  const k = 0.89 / Math.max(peak, 0.2);
  await inSteps((d, a, b) => { for (let i = a; i < b; i++) d[i] *= k; });
  console.log(`[audio] soundtrack ${buf.duration.toFixed(1)} s, peak before level ${peak.toFixed(2)}`);
  return buf;
}

/** 16-bit WAV bytes of an AudioBuffer, for the recorder. */
export function toWav(buf) {
  const n = buf.length, ch = buf.numberOfChannels;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const text = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  out.setUint32(4, 36 + n * ch * 2, true);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true);
  out.setUint32(28, buf.sampleRate * ch * 2, true);
  out.setUint16(32, ch * 2, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, clamp(data[c][i], -1, 1) * 32767, true);
  }
  return new Uint8Array(out.buffer);
}

/** A drive: call `update` every frame. `driver.hit` is how hard something was just met. */
export function liveEars(ctx, output) {
  const s = new Soundscape(ctx, output), engine = new EngineSound(s), surf = new THREE.Vector3();
  let was = null, gear = 0;
  const next = { set: 0, gull: 0, crash: 0, bell: ctx.currentTime + 14 };
  return {
    sound: s,
    update(pose, car, t, traffic, driver) {
      const now = ctx.currentTime + 0.01, h = hearCar(pose, car), st = listen(pose, car, t);
      engine.set(h, now, 0.025);
      if (gear > 0 && car.gear > 0 && car.gear !== gear) engine.change(now, h.near, h.pan, car.gear > gear);
      gear = car.gear;
      if (driver.hit > 0.05) engine.thump(now, driver.hit * 0.8, 0);
      driver.hit = 0;
      const others = traffic.list.map((o) => o.s);
      passing(was, car, others, (kind, v) => flick(s, now, kind, v));
      was = { s: car.s, others: others.map((o) => o - car.s) };
      if (now >= next.set) {
        s.set(st, now, 0.2);
        let best = { near: 0, pan: 0 }, v = 8;
        for (const o of traffic.list) if (o.kind === 'scooter') { const q = hear(pose, o.pos, 34); if (q.near > best.near) { best = q; v = o.speed; } }
        s.buzz(best.near, best.pan, v, now);
        next.set = now + 0.08;
      }
      if (now >= next.gull) {
        if (!inTunnel(car.s, 1)) s.gull(now + 0.05, 0.018 + Math.random() * 0.05, Math.random() * 1.8 - 0.9, 0.85 + Math.random() * 0.35);
        next.gull = now + 1.5 + Math.random() * 3.8;
      }
      if (now >= next.crash) {
        const x = clamp(pose.pos.x, 120, 300), q = hear(pose, surf.set(x, 1, shoreZ(x)), 170);
        s.crash(now + 0.05, 0.02 * st.sea + q.near * 0.5, q.pan, 1.5);
        next.crash = now + 2.6 + Math.random() * 2.8;
      }
      if (now >= next.bell) {
        const q = hear(pose, BELL, 320), n = 2 + ((Math.random() * 4) | 0);
        for (let i = 0; i < n; i++) s.bell(now + 0.1 + i * 2.15, 0.015 + q.near * 0.15, q.pan * 0.7);
        next.bell = now + 45 + Math.random() * 30;
      }
    },
  };
}
