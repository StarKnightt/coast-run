// The few controls, bound to the markup in index.html.
import { REDLINE } from '../car/spec.js';

const $ = (id) => document.getElementById(id);
const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6 4.500h4v15H6zM14 4.5h4v15h-4z"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4.500v-15L8 9zm12.200-1.600-1.2 1.200a4.800 4.8 0 0 1 0 6.800l1.2 1.200a6.500 6.500 0 0 0 0-9.2z"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4.500v-15L8 9zm11.600.4-1.2 1.200 1.400 1.4-1.4 1.4 1.200 1.2 1.400-1.4 1.4 1.4 1.200-1.2-1.4-1.4 1.4-1.400-1.200-1.200-1.4 1.400z"/></svg>',
};
const SCREENS = ['loading', 'start', 'film', 'drive'];
const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };

export function createUI() {
  const bar = $('loading').querySelector('i'), label = $('loading').querySelector('p'), mutes = [...document.querySelectorAll('.mute')], poster = $('poster');
  const touch = matchMedia('(pointer: coarse)').matches, speed = $('speed'), gear = $('gear'), revs = $('revs'), hint = $('hint');
  let shown = 0;
  const ui = {
    loading(f, text) {
      bar.style.transform = `scaleX(${f})`;
      label.textContent = text;
    },
    show(name) {
      for (const s of SCREENS) $(s).hidden = s !== name;
      if (name !== 'loading') poster.classList.add('gone');
      shown = 0;
    },
    paused(p) {
      $('pause').innerHTML = p ? ICON.play : ICON.pause;
      $('pause').setAttribute('aria-label', p ? 'play' : 'pause');
    },
    muted(m) {
      for (const b of mutes) { b.innerHTML = m ? ICON.muted : ICON.sound; b.setAttribute('aria-label', m ? 'sound on' : 'sound off'); }
    },
    progress(t, length) {
      $('track').querySelector('i').style.transform = `scaleX(${Math.min(1, t / length)})`;
      set($('clock'), `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`);
    },
    idle(yes) { $('film').classList.toggle('idle', yes); },
    view(name) { set($('look').querySelector('span'), name); },
    /** The dashboard, and the one line of help until it is no longer needed. */
    driving(car, boost, used, done) {
      set(speed, String(Math.round(Math.abs(car.v) * 3.6)));
      set(gear, car.gear === 0 ? 'R' : String(car.gear));
      const r = Math.min(1, car.rpm / REDLINE);
      revs.style.strokeDashoffset = String(100 - r * 100);
      revs.classList.toggle('red', r > 0.93);
      $('dash').classList.toggle('boost', boost > 0.5);
      shown = used ? shown + 1 : 0;
      const gone = shown > 420 && !done;
      hint.classList.toggle('gone', gone);
      if (!gone) set(hint, done ? (touch ? 'the end of the road. tap reset to drive it again' : 'the end of the road. press R to drive it again')
        : touch ? 'steer with your left thumb, pedals on the right' : 'W A S D or arrows to drive · mouse to look · shift for boost · space handbrake · C camera · R back on the road');
    },
    bind(on) {
      const click = (id, fn) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); });
      click('play', on.watch);
      click('take', on.drive);
      click('pause', on.toggle);
      click('todrive', on.drive);
      click('again', on.watch);
      click('look', on.look);
      click('reset', on.reset);
      for (const b of mutes) b.addEventListener('click', (e) => { e.currentTarget.blur(); on.mute(); });
      $('track').addEventListener('click', (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        on.seek((e.clientX - r.left) / r.width);
      });
    },
  };
  ui.paused(false);
  ui.muted(false);
  return ui;
}

/** No WebGPU: play the recording instead. */
export function showFallback() {
  for (const s of [...SCREENS, 'view', 'poster']) $(s).hidden = true;
  const box = $('fallback');
  box.hidden = false;
  const video = box.querySelector('video');
  video.poster = $('poster').src;
  video.src = 'media/coast-run-film.mp4';
}

export function hideAll() {
  for (const s of [...SCREENS, 'poster']) $(s).hidden = true;
}
