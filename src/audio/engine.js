// The ten cylinders. A third of a second of running engine is worked out firing by firing, once pulling hard and once
// with the foot off, then played faster or slower as the revs go; the pipes it comes out of stay the same length, so
// their own notes stay put while the engine climbs through them. Tyres, the changes and the crackle live here too.
import { clamp, lerp, rng, smoothstep } from '../core/math.js';
import { REDLINE } from '../car/spec.js';

const AT_RPM = 6000, CYCLES = 16, CYLINDERS = 10;

/** One loop of engine: `hard` 1 with the foot down, 0 off it; `breath` gives only the air rushing through. */
function loop(ctx, hard, breath = false) {
  const rate = ctx.sampleRate, period = 120 / AT_RPM, n = Math.round(period * CYCLES * rate), buf = ctx.createBuffer(1, n, rate), d = buf.getChannelData(0), r = rng(77 + hard * 5);
  const each = Array.from({ length: CYLINDERS }, (_, i) => 1 + (i % 2 ? -0.3 : 0.16) + (i % 5 === 0 ? 0.22 : 0) + (r() - 0.5) * lerp(0.6, 0.34, hard));
  const fall = lerp(0.0011, 0.00062, hard), rise = lerp(0.00022, 0.00007, hard);
  for (let c = 0; c < CYCLES; c++) for (let i = 0; i < CYLINDERS; i++) {
    const at = ((c + i / CYLINDERS) * period + (r() - 0.5) * lerp(0.00022, 0.00006, hard) + (i % 2) * 0.00034) * rate, loud = each[i] * (1 + (r() - 0.5) * lerp(0.35, 0.12, hard)), long = Math.ceil(fall * 9 * rate);
    let low = 0;
    for (let k = 0; k < long; k++) {
      const t = k / rate, e = Math.exp(-t / fall) * (1 - Math.exp(-t / rise)), j = (Math.floor(at) + k + n) % n;
      low += ((r() * 2 - 1) - low) * 0.6;
      // the gas leaves in a burst, then the pipe sucks back
      d[j] += breath ? low * e * loud : loud * (e * Math.cos((2 * Math.PI * t) / (fall * 4.4)) + low * e * lerp(0.16, 0.34, hard));
    }
  }
  let mean = 0, peak = 0;
  for (let i = 0; i < n; i++) mean += d[i] / n;
  for (let i = 0; i < n; i++) { d[i] -= mean; peak = Math.max(peak, Math.abs(d[i])); }
  for (let i = 0; i < n; i++) d[i] *= 0.8 / peak;
  return buf;
}

const made = new Map();
const once = (key, make) => { if (!made.has(key)) made.set(key, make()); return made.get(key); };

export class EngineSound {
  constructor(sound) {
    const ctx = this.ctx = sound.ctx, s = this.s = sound;
    const key = (k) => `${k} ${ctx.sampleRate}`;
    const play = (buffer) => { const b = ctx.createBufferSource(); b.buffer = buffer; b.loop = true; b.playbackRate.value = 0.2; b.start(); return b; };
    this.hard = play(once(key('hard'), () => loop(ctx, 1)));
    this.soft = play(once(key('soft'), () => loop(ctx, 0)));
    this.breath = play(once(key('breath'), () => loop(ctx, 1, true)));
    this.hardLevel = s.gain(0);
    this.softLevel = s.gain(0);
    this.breathLevel = s.gain(0);
    // pushed until it tears a little
    this.drive = s.gain(1);
    const tear = ctx.createWaveShaper(), curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.4 + 0.18) - Math.tanh(0.18); }
    tear.curve = curve;
    tear.oversample = '2x';
    this.hard.connect(this.hardLevel).connect(this.drive);
    this.soft.connect(this.softLevel).connect(this.drive);
    this.drive.connect(tear);
    // the pipes
    let node = tear;
    for (const [type, f, q, db] of [['peaking', 140, 0.8, 9], ['peaking', 430, 1.6, 5], ['peaking', 1150, 1.8, 5.5], ['peaking', 2750, 1.6, 4], ['highshelf', 6500, 0.7, -5]]) {
      const b = s.filter(type, f, q);
      b.gain.value = db;
      node.connect(b);
      node = b;
    }
    this.mouth = s.filter('lowpass', 3000, 0.8);
    node.connect(this.mouth);
    const intake = s.filter('bandpass', 1700, 0.8);
    this.breath.connect(intake).connect(this.breathLevel);
    // gears singing behind your head
    this.whine = ctx.createOscillator();
    this.whine.type = 'triangle';
    this.whineLevel = s.gain(0);
    this.whine.connect(this.whineLevel);
    this.whine.start();
    this.level = s.gain(0);
    this.cut = s.gain(1);
    this.pan = ctx.createStereoPanner();
    for (const n of [this.mouth, this.breathLevel, this.whineLevel]) n.connect(this.cut);
    this.cut.connect(this.level).connect(this.pan);
    this.pan.connect(s.air);
    this.send = s.gain(0.05);
    this.pan.connect(this.send).connect(s.echo);
    this.bore = s.gain(0);
    this.pan.connect(this.bore).connect(s.tunnel);

    // tyres: rubber singing as it slides, and the road's own roar
    const wobble = s.layer(s.brown, [['lowpass', 24, 0.7]], false, s.gain(0)), sing = s.filter('bandpass', 1150, 2.2);
    this.rubber = [760, 1130].map((f, i) => {
      const o = ctx.createOscillator(), g = s.gain(i ? 0.35 : 0.5), shake = s.gain(170);
      o.type = 'sawtooth';
      o.frequency.value = f;
      wobble.level.value = 1;
      wobble.out.connect(shake).connect(o.frequency);
      o.connect(g).connect(sing);
      o.start();
      return o;
    });
    this.squeal = s.gain(0);
    sing.connect(this.squeal).connect(this.pan);
    this.scrub = s.layer(s.pink, [['bandpass', 1500, 0.9]], false, this.pan);
    this.roar = s.layer(s.pink, [['lowpass', 500, 0.5]], false, this.pan);
    this.grind = s.layer(s.white, [['bandpass', 2300, 0.8]], false, this.pan);
    this.popped = 0;
    this.was = { load: 0, gear: 0 };
  }

  /**
   * e = { rpm, load 0..1, v, slide 0..1, scrape 0..1, near (1 = a chase car's distance), pan, behind 0..1, tunnel 0..1 }
   */
  set(e, at, glide = 0.02) {
    const to = (p, v, g = glide) => this.s.move(p, v, at, g), x = e.rpm / AT_RPM, high = clamp(e.rpm / REDLINE);
    to(this.hard.playbackRate, x, 0.012); to(this.soft.playbackRate, x, 0.012); to(this.breath.playbackRate, x, 0.012);
    to(this.hardLevel.gain, smoothstep(0.05, 0.75, e.load));
    to(this.softLevel.gain, lerp(0.95, 0.3, smoothstep(0.1, 0.8, e.load)));
    to(this.breathLevel.gain, e.load * high * 0.4);
    to(this.drive.gain, lerp(0.4, 1.15, e.load) * lerp(0.7, 1, high));
    to(this.mouth.frequency, (900 + 2600 * e.load + 5200 * high * high * (0.4 + 0.6 * e.load)) * lerp(0.6, 1, e.behind) * lerp(0.75, 1, clamp(e.near)));
    to(this.whine.frequency, Math.max(40, e.v * 46));
    to(this.whineLevel.gain, 0.012 * smoothstep(6, 40, e.v) * e.load);
    to(this.level.gain, e.near * (0.13 + 0.4 * Math.pow(high, 1.15)) * lerp(0.5, 1, e.load) * lerp(0.8, 1, e.behind), 0.05);
    to(this.pan.pan, clamp(e.pan, -0.8, 0.8), 0.06);
    to(this.bore.gain, e.tunnel * 0.85, 0.06);
    to(this.send.gain, 0.05 + e.town * 0.2, 0.2);
    to(this.squeal.gain, e.near * 0.075 * e.slide * smoothstep(4, 14, e.v), 0.06);
    to(this.rubber[0].frequency, 700 + 160 * e.slide, 0.1); to(this.rubber[1].frequency, 1060 + 260 * e.slide, 0.1);
    to(this.scrub.level, e.near * 0.16 * e.slide * smoothstep(3, 14, e.v), 0.05);
    to(this.roar.level, e.near * 0.2 * clamp(e.v / 70), 0.1);
    to(this.roar.filter, 260 + e.v * 12, 0.1);
    to(this.grind.level, e.near * 0.3 * e.scrape, 0.03);
    // unburnt fuel going off in the pipes when the foot lifts
    if (e.load < 0.16 && this.was.load > 0.45 && e.rpm > 4200) this.popped = 5 + Math.floor(s_rand(this.s) * 5);
    if (this.popped > 0 && e.load < 0.3) {
      let t = at + 0.05;
      for (; this.popped > 0; this.popped--) { this.crack(t, e.near * (0.1 + s_rand(this.s) * 0.16), e.pan, 520 + s_rand(this.s) * 700); t += 0.03 + s_rand(this.s) * 0.11; }
    }
    this.was.load = Math.max(e.load, this.was.load - 0.04);
  }

  /** A gear goes in: the pull stops for a twentieth of a second and the pipes bark. */
  change(at, near, pan, up) {
    this.cut.gain.setValueAtTime(1, at);
    this.cut.gain.linearRampToValueAtTime(0.22, at + 0.012);
    this.cut.gain.setValueAtTime(0.22, at + 0.045);
    this.cut.gain.linearRampToValueAtTime(1, at + 0.075);
    if (up) this.crack(at + 0.05, near * 0.34, pan, 620);
  }

  crack(at, loud, pan, tone) {
    const s = this.s, g = s.gain(0), f = s.filter('bandpass', tone, 0.9);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0004, at + 0.07);
    s.burst(at, 0.09, s.white).connect(f).connect(g);
    s.place(g, pan, s.air, 0.5);
    g.connect(this.bore);
  }

  /** Metal against stone. */
  thump(at, loud, pan) {
    const s = this.s;
    for (const [buffer, f, level, long] of [[s.brown, 260, 1.6, 0.3], [s.white, 2400, 0.35, 0.16]]) {
      const g = s.gain(0);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(loud * level, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, at + long);
      s.burst(at, long + 0.02, buffer).connect(s.filter('lowpass', f, 0.8)).connect(g);
      s.place(g, pan);
    }
  }
}

const s_rand = (s) => s.rand();
