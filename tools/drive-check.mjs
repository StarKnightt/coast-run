// Drive the page with a robot at the wheel: does the car hold the road, what does it look like, and how long are the frames?
//   node tools/drive-check.mjs [--nobuild] [--size 1920x1080] [--secs 60]
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { serve, launch, assertGPU, watchPage, bye } from './lib/browser.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const [width, height] = arg('size', '1920x1080').split('x').map(Number), secs = Number(arg('secs', 60));
const out = path.resolve('.shots');
fs.mkdirSync(out, { recursive: true });
if (!process.argv.includes('--nobuild')) await build({ logLevel: 'error' });
const base = await serve(path.resolve('dist')), browser = await launch();
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 }), errors = watchPage(page);
await page.goto(`${base}/?nostar`);
await assertGPU(page);
await page.waitForFunction(() => window.__cr?.player || window.__crError, null, { timeout: 180000 });
const fail = await page.evaluate(() => window.__crError);
if (fail) await bye(1, fail);
await page.click('#take');
await page.evaluate(() => {
  const p = window.__cr.player, log = window.__log = { ms: [], hits: 0, resets: 0, rows: [] };
  p.pilot = window.__cr.follow({ boost: true });
  const reset = p.driver.reset.bind(p.driver);
  p.driver.reset = () => { log.resets++; reset(); };
  let last = performance.now(), t0 = last, n = 0;
  const tick = (now) => {
    log.ms.push(now - last);
    last = now;
    if (n++ % 60 === 0) { const q = p.driver.q; log.rows.push([((now - t0) / 1000).toFixed(0), q.s.toFixed(0), q.u.toFixed(1), (q.vx * 3.6).toFixed(0), q.gear, q.rpm.toFixed(0), q.scrape.toFixed(2)].join(' ')); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout((secs * 1000) / 8);
  if (i === 2 || i === 5) await page.keyboard.press('KeyC');
  if (i === 6) await page.keyboard.press('KeyC');
  await page.screenshot({ path: path.join(out, `drive-${i}.png`) });
  if (errors.length) break;
}
const r = await page.evaluate(() => {
  const l = window.__log, ms = l.ms.slice(30).sort((a, b) => a - b), c = document.getElementById('view');
  return { rows: l.rows, resets: l.resets, frames: ms.length, mean: ms.reduce((a, b) => a + b, 0) / ms.length, p50: ms[ms.length >> 1], p95: ms[(ms.length * 0.95) | 0], p99: ms[(ms.length * 0.99) | 0], over: ms.filter((x) => x > 20).length, canvas: `${c.width}x${c.height}` };
});
console.log('sec s u km/h gear rpm scrape');
for (const row of r.rows.filter((_, i) => i % 2 === 0)) console.log(row);
console.log(`[drive] ${r.frames} frames at ${r.canvas}: mean ${r.mean.toFixed(1)} ms, median ${r.p50.toFixed(1)}, 95% ${r.p95.toFixed(1)}, 99% ${r.p99.toFixed(1)}, over 20 ms: ${r.over}, resets ${r.resets}`);
await bye(errors.length ? 1 : 0, errors.length ? errors.join('\n---\n') : null);
