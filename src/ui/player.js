// The page's three states: the title over the film's opening in slow motion, the film in real time with its sound, and
// the wheel in your own hands.
import { Driver } from '../drive/driver.js';
import { DriveCamera, VIEWS } from '../drive/cameras.js';
import { Input } from '../drive/input.js';
import { wheels } from '../car/dust.js';
import { fit, FILM_LENGTH } from '../film/camera.js';
import { filmCar } from '../car/run.js';
import { renderSoundtrack, liveEars } from '../audio/score.js';
import { roadAt, AT } from '../road/path.js';
import { clamp, lerp, smoothstep } from '../core/math.js';

export function runPlayer({ ui, canvas, camera, draw, renderFilm, world, fade }) {
  const input = new Input(), driver = new Driver(world.traffic), eye = new DriveCamera();
  let mode = 'start', t = 0, playing = false, opened = 0;
  let before = null, trail = [], boosting = 0, dark = 1;
  let actx = null, master = null, source = null, ears = null, buffer = null, muted = false, idleTimer = 0;

  // made quietly in the background so that play starts with sound
  setTimeout(() => renderSoundtrack().then((b) => {
    buffer = b;
    if (mode === 'film' && playing) startSound();
  }).catch((e) => console.warn('[audio]', e)), 300);

  const audio = () => {
    if (!actx) {
      actx = new AudioContext();
      master = actx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(actx.destination);
    }
    actx.resume();
  };
  const stopSound = () => {
    try { source?.stop(); } catch {}
    source?.disconnect();
    source = null;
  };
  const startSound = () => {
    stopSound();
    if (!buffer || !actx) return;
    source = actx.createBufferSource();
    source.buffer = buffer;
    source.connect(master);
    source.start(0, clamp(t, 0, buffer.duration - 0.05));
  };
  const hushEars = (quiet) => ears?.sound.master.gain.setTargetAtTime(quiet ? 0 : 0.9, actx.currentTime, quiet ? 0.1 : 0.4);
  const wake = () => {
    ui.idle(false);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => ui.idle(playing && mode === 'film'), 2200);
  };

  function watch() {
    audio();
    mode = 'film';
    if (document.pointerLockElement) document.exitPointerLock();
    t = 0;
    opened = 0;
    playing = true;
    input.on = false;
    input.clear();
    world.dust.clear();
    hushEars(true);
    startSound();
    ui.show('film');
    ui.paused(false);
    wake();
  }

  function toggle() {
    playing = !playing;
    if (playing) { audio(); startSound(); } else stopSound();
    ui.paused(!playing);
    wake();
  }

  /** Take the wheel: where the film car is if the film is running on open road, at the top of the cliff road otherwise. */
  function drive() {
    audio();
    stopSound();
    const q = mode === 'film' ? filmCar(Math.min(t, FILM_LENGTH)) : null;
    if (q && q.s < AT.mole) driver.place(q.s, q.u, Math.min(q.v, 45)); else driver.place(AT.start, 1.1, 18);
    world.traffic.spread(driver.q.s);
    world.dust.clear();
    mode = 'drive';
    before = null;
    trail = [];
    eye.ready = false;
    input.clear();
    input.on = true;
    input.used = false;
    dark = 0;
    ears ??= liveEars(actx, master);
    hushEars(false);
    ui.show('drive');
    ui.view(VIEWS[eye.view]);
  }

  function reset() {
    if (mode !== 'drive') return;
    driver.reset();
    trail = [];
    before = null;
    eye.ready = false;
    dark = 0;
  }

  const look = () => { if (mode === 'drive') { eye.next(); before = null; ui.view(VIEWS[eye.view]); } };
  const mute = () => {
    muted = !muted;
    if (master) master.gain.setTargetAtTime(muted ? 0 : 1, actx.currentTime, 0.05);
    ui.muted(muted);
  };
  ui.bind({
    watch, toggle, drive, reset, look, mute,
    seek: (x) => {
      t = clamp(x) * (FILM_LENGTH - 0.1);
      world.dust.clear();
      if (playing) startSound();
      wake();
    },
  });

  addEventListener('pointermove', () => { if (mode === 'film') wake(); });
  canvas.addEventListener('pointerup', () => mode === 'film' && toggle());
  // click to lock the mouse while driving, then move it to look round the car; Esc lets go
  canvas.addEventListener('pointerdown', (e) => { if (mode === 'drive' && e.pointerType === 'mouse' && document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {}); });
  addEventListener('mousemove', (e) => { if (mode === 'drive' && document.pointerLockElement === canvas) eye.mouse(e.movementX, e.movementY); });
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM') mute();
    if (mode === 'drive' && e.code === 'KeyC') look();
    if (mode === 'drive' && e.code === 'KeyR') reset();
    if (e.target.closest?.('button, a')) return;
    if (mode === 'film' && e.code === 'Space') { e.preventDefault(); toggle(); }
    if (mode === 'start' && e.code === 'Enter') watch();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      input.clear();
      if (mode === 'film' && playing) toggle();
      actx?.suspend();
    } else actx?.resume();
  });

  /** What the wheels were doing a moment ago, for the dust that is still in the air. */
  const past = (at) => {
    for (let i = trail.length - 1; i >= 0; i--) if (trail[i].t <= at) return trail[i];
    return null;
  };

  let last = null, pilot = null;
  const loop = (now) => {
    const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    opened += dt;
    if (mode === 'start') {
      // the opening, barely moving, for as long as the visitor takes
      t = Math.min(1.4, t + dt * 0.05);
      fade(1);
      renderFilm(t, { shutter: 0.25, sides: 1 });
    } else if (mode === 'film') {
      if (playing) t += dt;
      fade(smoothstep(0, 0.2, opened));
      if (t >= FILM_LENGTH) drive();
      else {
        renderFilm(t, { shutter: playing ? 0.5 : 0, sides: 2 });
        ui.progress(t, FILM_LENGTH);
      }
    }
    if (mode === 'drive') {
      t += dt;
      dark = Math.min(1, dark + dt * 4);
      fade(dark);
      const want = pilot ? pilot(driver, t) : input.read();
      boosting += ((want.boost && want.throttle ? 1 : 0) - boosting) * Math.min(1, dt * 6);
      const car = driver.update(dt, want), pose = fit(eye.update(dt, car, t, want.boost && want.throttle > 0), camera.aspect);
      trail.push({ t, ...wheels(car, roadAt(car.s, {}).hw) });
      while (trail.length > 2 && trail[0].t < t - 3) trail.shift();
      // the shutter is open for half a sixtieth of a second however far apart the pictures are
      draw({ time: t, car, prevCar: before?.car || car, pose, prevPose: before?.pose || pose, shutter: 0.5 * clamp(1 / 60 / Math.max(dt, 1 / 240), 0.25, 1.6), live: dt, sides: 2, trail: past });
      before = { car, pose };
      ears.update(pose, car, t, world.traffic, driver);
      ui.driving(car, boosting, input.used, driver.done);
    }
    requestAnimationFrame(loop);
  };
  ui.show('start');
  requestAnimationFrame(loop);

  return {
    driver, eye, drive, watch,
    get mode() { return mode; },
    /** Let something else drive (tools/drive-check.mjs). */
    set pilot(f) { pilot = f; },
  };
}

/** Drives the road by itself: looks up the road, aims at it, slows for what is coming. */
export function follow({ boost = false, top = 80 } = {}) {
  const want = { steer: 0, throttle: 0, brake: 0, boost: false, hand: false };
  return (driver) => {
    const q = driver.q, v = Math.abs(q.vx), far = roadAt(q.s + 6 + v * 0.42, {});
    let u = 0.9;
    for (const o of driver.traffic.list) { const d = o.s - q.s; if (d > -6 && d < 12 + v * 1.6) u = o.u > 0 ? -1.6 : 1.7; }
    u = clamp(u, -far.hw + 1.4, far.hw - 1.4);
    const x = far.x - far.hz * u - q.x, z = far.z + far.hx * u - q.z, a = Math.atan2(z, x) - q.h;
    want.steer = clamp(Math.atan2(Math.sin(a), Math.cos(a)) * lerp(2.2, 7, clamp(v / 60)), -1, 1);
    let limit = top;
    for (let d = 4; d < 20 + v * 2.6; d += 4) { const k = Math.abs(roadAt(q.s + d, {}).k); limit = Math.min(limit, Math.sqrt(11 / Math.max(k, 1e-4) + 2 * 8.5 * Math.max(0, d - 6))); }
    limit = Math.min(limit, Math.sqrt(Math.max(0, 2 * 8 * (AT.end - 20 - q.s))));
    want.throttle = v < limit - 1 ? 1 : v < limit ? 0.4 : 0;
    want.brake = v > limit + 1.5 ? clamp((v - limit) / 6) : 0;
    want.boost = boost && want.throttle === 1 && v < limit - 12;
    return want;
  };
}
