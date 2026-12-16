// Everything a critic needs to judge a build, in one folder: each planned camera next to the closest reference
// photos, the car from all sides, and strips of the film as it moves.
//   node tools/critic-set.mjs 1        -> .shots/critic1/
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import { serve, launch, assertGPU, watchPage, bye } from './lib/browser.mjs';
import { SHOTS } from '../src/film/shots.js';

const out = path.resolve('.shots', `critic${process.argv[2] || 1}`);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
await build({ logLevel: 'error' });
const base = await serve(path.resolve('dist'));
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const errors = watchPage(page);
await page.goto(`${base}/?hud=0&q=film&t=0`);
await assertGPU(page);
await page.waitForFunction(() => window.__cr?.ready || window.__crError, null, { timeout: 180000 });

const save = async (name) => { await page.screenshot({ path: path.join(out, `${name}.png`) }); return path.join(out, `${name}.png`); };
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const stack = (files, cols, w, h, file) => {
  const inputs = files.flatMap((f) => ['-i', f]);
  const cells = files.map((_, i) => `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[v${i}]`).join(';');
  const layout = files.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join('|');
  ff(...inputs, '-filter_complex', `${cells};${files.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${files.length}:layout=${layout}:fill=black`, '-frames:v', '1', '-q:v', '2', file);
};
const ref = (dir) => fs.readdirSync(path.join('refs', dir)).map((f) => path.join('refs', dir, f));
const PAIRS = {
  opening: ['car', 'sea'], drone: ['cliffroad', 'carside'], wheel: ['carside', 'cliffroad'], tunnel: ['car'], burst: ['sea', 'cliffroad'], gate: ['hero', 'town'], street: ['street', 'car'],
  square: ['townstreet', 'street'], lead: ['car', 'street'], lane: ['carside', 'street'], harbour: ['harbour', 'carside'], mole: ['harbour', 'sea'], ending: ['car', 'sea'],
};

let n = 0;
const made = {};
for (const [name, t] of Object.entries(SHOTS)) {
  await page.evaluate((t) => window.__cr.frame(t), t);
  const file = made[name] = await save(`${String(++n).padStart(2, '0')}-${name}`);
  const photos = PAIRS[name].flatMap((d) => ref(d).slice(0, 2)).slice(0, 3);
  stack([file, ...photos], 2, 960, 540, path.join(out, `pair-${name}.jpg`));
}
// the car from a camera held beside it: [ahead, up, right, look ahead, look up, look right], metres, and the lens
const beside = (t, o, fov) => page.evaluate(([t, o, fov]) => {
  const c = window.__cr.filmCar(t), p = (a, u, r) => [0, 1, 2].map((i) => c.pos.getComponent(i) + c.fwd.getComponent(i) * a + c.up.getComponent(i) * u + c.right.getComponent(i) * r);
  return window.__cr.frame(t, { cam: [...p(o[0], o[1], o[2]), ...p(o[3], o[4], o[5]), fov], shutter: 0 });
}, [t, o, fov]);
const VIEWS = { 'front-sun': [5, 6.2, 1.2, -3.6, 0.2, 0.4, 0, 36], 'rear-sun': [5, -6, 1.5, -3.8, 0, 0.5, 0, 36], 'front-shade': [26.6, 5.6, 1.1, 3.2, 0.2, 0.4, 0, 38], 'side': [30.5, 0.1, 1.0, -7.5, 0.1, 0.5, 0, 34], 'lamp': [5, 3.6, 0.9, -1.8, 1.7, 0.6, -0.5, 34], 'rear-close': [44, -4.2, 0.9, 1.2, -1.8, 0.65, 0.2, 40], 'wheel': [44, 1.5, 0.5, -3.0, 1.36, 0.36, -0.8, 30], 'above': [35.8, -3, 6, -4, 0, 0.3, 0, 38] };
for (const [name, v] of Object.entries(VIEWS)) { await beside(v[0], v.slice(1, 7), v[7]); await save(`car-${name}`); }
// the film every two thirds of a second
const strip = [];
for (let i = 0; i < 66; i++) { const t = 0.3 + i * 0.68; await page.evaluate((t) => window.__cr.frame(t, { run: 6 }), t); strip.push(await save(`s${String(i).padStart(2, '0')}`)); }
for (let k = 0; k < 3; k++) stack(strip.slice(k * 22, k * 22 + 22), 4, 480, 270, path.join(out, `strip-${k + 1}.jpg`));
for (const f of strip) fs.rmSync(f);
console.log(fs.readdirSync(out).join('\n'));
if (errors.length) await bye(1, errors.slice(0, 3).join('\n'));
await bye(0);
