import * as THREE from 'three/webgpu';
import { config } from './config.js';
import { U } from './core/uniforms.js';
import { SUN_V } from './core/env.js';
import { World } from './world/world.js';
import { Post } from './post/post.js';
import { cameraAt, takeAt, placeCamera, fit, FILM_LENGTH } from './film/camera.js';
import { filmCar, filmWheels } from './car/run.js';
import { metered } from './film/exposure.js';
import { SHOTS } from './film/shots.js';
import { createRecorder } from './film/record.js';
import { createUI, hideAll, showFallback } from './ui/ui.js';
import { runPlayer, follow } from './ui/player.js';
import { renderSoundtrack, toWav } from './audio/score.js';
import { clamp, smoothstep } from './core/math.js';

const canvas = document.getElementById('view');
const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.12, 26000);
const prevCamera = camera.clone();

async function createRenderer() {
  if (!navigator.gpu) throw new Error('no-webgpu');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no-webgpu');
  const requiredLimits = {};
  for (const [key, want] of [['maxSampledTexturesPerShaderStage', 24], ['maxTextureDimension2D', 8192]]) {
    requiredLimits[key] = Math.min(want, adapter.limits[key]);
  }
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', requiredLimits });
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) throw new Error('no-webgpu');
  const info = renderer.backend.device.adapterInfo;
  console.log(`[coast run] gpu: ${info?.vendor} ${info?.architecture} ${info?.description || ''} · tier ${config.tier}`);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  return renderer;
}

async function main() {
  const ui = config.hud && config.startTime === null ? createUI() : null;
  if (!ui) hideAll();
  let renderer;
  try {
    renderer = await createRenderer();
  } catch (err) {
    if (String(err.message) !== 'no-webgpu') throw err;
    showFallback();
    return;
  }
  const world = new World(renderer);
  let post = null;
  // shrinks the picture on machines that cannot hold the frame rate
  let scale = 1;

  const resize = () => {
    const cssW = window.innerWidth, cssH = window.innerHeight;
    let w = cssW * Math.min(devicePixelRatio, config.maxDpr), h = cssH * Math.min(devicePixelRatio, config.maxDpr);
    const k = Math.min(1, Math.sqrt(config.maxPixels / (w * h))) * scale;
    w = Math.max(2, Math.round(w * k));
    h = Math.max(2, Math.round(h * k));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    camera.aspect = prevCamera.aspect = cssW / cssH;
    post.setSize(w, h);
  };
  await world.build((f, label) => {
    console.log(`[load] ${Math.round(f * 100)}% ${label}`);
    ui?.loading(f, label);
  });
  post = new Post(renderer, world);
  resize();
  addEventListener('resize', resize);
  const u = post.u;

  const hot = new THREE.Vector3(), toCar = new THREE.Vector3();
  /** One picture: the world at `time` with the car as `car` says, seen from `pose`; the `prev` pair is a sixtieth of a second before. */
  function draw({ time, car, prevCar = car, pose, prevPose = pose, shutter = 0, output = null, reset = false, blend, live = null, sides = 6, trail }) {
    U.time.value = time;
    placeCamera(camera, pose);
    placeCamera(prevCamera, prevPose);
    U.camPos.value.copy(camera.position);
    world.update(time, camera, car, { live, shutter: shutter / 60, sides, trail: trail || ((at) => filmWheels(at, time)) });
    const e = camera.matrixWorld.elements;
    u.cam.value.copy(camera.position);
    u.right.value.set(e[0], e[1], e[2]);
    u.up.value.set(e[4], e[5], e[6]);
    u.fwd.value.set(-e[8], -e[9], -e[10]);
    const th = Math.tan((camera.fov * Math.PI) / 360);
    u.tanh.value.set(th * camera.aspect, th);
    u.prevVP.value.multiplyMatrices(prevCamera.projectionMatrix, prevCamera.matrixWorldInverse);
    // the camera travels with the car, so the car stays sharp and the road under it does not
    u.ride.value = 1;
    u.rideInv.value.copy(car.matrix).invert();
    u.rideVP.value.multiplyMatrices(u.prevVP.value, prevCar.matrix).multiply(u.rideInv.value);
    u.blur.value = shutter;
    u.time.value = time;
    // hot air over the exhaust, for whoever is behind it
    hot.set(-2.3, 0.62, 0).applyMatrix4(car.body);
    const far = hot.distanceTo(camera.position), behind = -toCar.copy(hot).sub(camera.position).normalize().dot(car.fwd);
    hot.project(camera);
    u.heat.value.set(hot.x * 0.5 + 0.5, 0.5 - hot.y * 0.5, 0.95 / (far * th * 2), behind < -0.1 && far < 14 ? smoothstep(-0.1, -0.6, behind) * (0.35 + 0.65 * smoothstep(34, 8, Math.abs(car.v))) * smoothstep(14, 8, far) * smoothstep(0.5, 7, Math.abs(car.v)) : 0);
    u.heatFar.value = 2 + Math.log(far + 5);
    const into = u.fwd.value.dot(SUN_V);
    const { exposure, fill } = metered(into, car, camera.position);
    u.exposure.value = exposure;
    u.fill.value = fill;
    post.render(world.scene, camera, { output, reset, blend });
  }

  const within = (t) => Math.max(0, Math.min(FILM_LENGTH, t));
  const filmPose = (t) => fit(cameraAt(within(t)), camera.aspect);
  // the frame before, unless the film cuts between the two
  const before = (t) => { const a = within(t - 1 / 60); return takeAt(a) === takeAt(within(t)) ? a : within(t); };

  /** The film at time t. `pose` replaces the film camera (stills and close inspection). */
  function renderFilm(t, { shutter = 0.5, pose = null, ...rest } = {}) {
    const b = before(t);
    draw({ time: t, car: filmCar(within(t)), prevCar: filmCar(b), pose: pose || filmPose(t), prevPose: pose || filmPose(b), shutter: pose ? 0 : shutter, ...rest });
  }

  const aim = (c) => ({ pos: new THREE.Vector3(...c.slice(0, 3)), look: new THREE.Vector3(...c.slice(3, 6)), roll: 0, fov: c[6] || 45 });
  const gpuDone = () => renderer.backend.device.queue.onSubmittedWorkDone();

  window.__cr = {
    ready: true,
    length: FILM_LENGTH,
    renderer, world, camera, post, THREE, U,
    /** Film frame t as a viewer would see it: the frames before it are played too, so the haze's history is real. */
    async frame(t, { shutter, cam, run = 14 } = {}) {
      // cam = [x, y, z, lookX, lookY, lookZ, vfov]
      const pose = cam ? aim(cam) : null;
      for (let i = run; i >= 0; i--) {
        renderFilm(Math.max(0, t - i / 60), { pose, ...(shutter === undefined ? {} : { shutter }), reset: i === run });
        if (i % 4 === 0) await gpuDone();
      }
      await gpuDone();
    },
    /** Average frame time over a stretch of the film, in ms, with two frames in flight as a browser runs it. */
    async bench(from = 0, frames = 60, cam = null) {
      const pose = cam ? aim(cam) : null;
      const flight = [];
      // time only ever runs forward: a jump back makes the sea play two seconds over again
      let at = Math.max(0, from - 0.5);
      const run = async (n) => {
        for (let i = 0; i < n; i++, at += 1 / 60) {
          renderFilm(at, { pose, sides: 2 });
          flight.push(gpuDone());
          if (flight.length > 2) await flight.shift();
        }
        await Promise.all(flight.splice(0));
      };
      // settle first: shader compiles and the clocks coming up are not frame time
      await run(30);
      const start = performance.now();
      await run(frames);
      return (performance.now() - start) / frames;
    },
    renderFilm,
    /** The film's soundtrack as WAV bytes. */
    async soundtrack() { return toWav(await renderSoundtrack(48000)); },
    /** One frame through the offline recording path, for tools/record.mjs. */
    record: createRecorder({ renderer, post, camera, prevCamera, renderFilm }),
    cameraAt, filmCar,
  };

  if (config.startTime !== null) { renderFilm(config.startTime, { reset: true }); return; }

  // keep the frame rate: drop resolution when frames run long, take it back when there is room
  let frames = 0, since = performance.now(), good = 0;
  const watchRate = (now) => {
    if (++frames === 45) {
      const ms = (now - since) / frames;
      frames = 0;
      since = now;
      if (document.hidden || ms > 200) good = 0;
      else if (ms > 21 && scale > 0.5) { scale = Math.max(0.5, scale - 0.12); good = 0; resize(); }
      else if (ms < 17.5 && scale < 1) {
        if (++good >= 6) { scale = Math.min(1, scale + 0.08); good = 0; resize(); }
      } else good = 0;
    }
    requestAnimationFrame(watchRate);
  };

  if (ui) {
    window.__cr.follow = follow;
    window.__cr.player = runPlayer({ ui, canvas, camera, draw, renderFilm, world, fade: (f) => { u.fadeIn.value = f; } });
    requestAnimationFrame(watchRate);
    return;
  }

  // ?hud=0: just the film, over and over, for screen recording. ?cam=name holds on one moment of it.
  let start = null, held = SHOTS[config.cam] !== undefined ? { t: SHOTS[config.cam], at: 0, rate: 0 } : null;
  const now = () => (held ? held.t + ((performance.now() - held.at) / 1000) * held.rate : 0);
  window.__worldTaste = {
    ready: true,
    cameras: Object.keys(SHOTS),
    setCamera(name) { held = { t: SHOTS[name], at: performance.now(), rate: 0 }; },
    setTimeScale(rate) { held = { t: now(), at: performance.now(), rate }; },
  };
  const loop = (stamp) => {
    start ??= stamp;
    renderFilm(held ? now() : ((stamp - start) / 1000) % window.__cr.length, { sides: 2 });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

main().catch((err) => {
  console.error(err);
  window.__crError = String(err.stack || err);
});
