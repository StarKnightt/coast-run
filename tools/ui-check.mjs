// Use the page the way a visitor does and save what they would see: desktop, then a phone held both ways.
//   node tools/ui-check.mjs [--nobuild]
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { serve, launch, assertGPU, watchPage, bye } from './lib/browser.mjs';

const out = path.resolve('.shots');
fs.mkdirSync(out, { recursive: true });
if (!process.argv.includes('--nobuild')) await build({ logLevel: 'error' });
const base = await serve(path.resolve('dist'));
const browser = await launch();
let failed = false;
const expect = (label, ok, what) => { console.log(`[${label}] ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const speed = (page) => page.evaluate(() => Math.abs(window.__cr.player.driver.q.vx) * 3.6);

async function visit(label, context, touch) {
  const page = await context.newPage();
  const errors = watchPage(page);
  const shot = (name) => page.screenshot({ path: path.join(out, `ui-${label}-${name}.png`) });
  const wait = (ms) => page.waitForTimeout(ms);
  await page.goto(`${base}/?nostar`);
  await assertGPU(page);
  await wait(400);
  await shot('1-loading');
  await page.waitForSelector('#start:not([hidden])', { timeout: 180000 });
  await wait(2500);
  await shot('2-start');
  await page.click('#play');
  await wait(5000);
  await page.mouse.move(200, 200);
  await wait(400);
  await shot('3-film');
  const clock = await page.textContent('#clock');
  expect(label, /0:0[4-9]/.test(clock), `the film runs (clock ${clock})`);
  await page.click('#pause');
  const held = await page.textContent('#clock');
  await wait(1500);
  expect(label, held === await page.textContent('#clock'), 'pause holds it');
  await page.click('#pause');
  await page.click('#todrive');
  await wait(800);
  await shot('4-drive');
  const before = await speed(page);
  // a hand on the pedal, or a finger
  const press = async (key, id, ms) => {
    if (touch) { await page.dispatchEvent(id, 'pointerdown', { pointerId: 1, pointerType: 'touch', bubbles: true }); await wait(ms); await page.dispatchEvent(id, 'pointerup', { pointerId: 1, pointerType: 'touch', bubbles: true }); }
    else { await page.keyboard.down(key); await wait(ms); await page.keyboard.up(key); }
  };
  await press('KeyW', '[data-hold=go]', 1200);
  const after = await speed(page);
  expect(label, after > before + 5, `the pedal works (${before.toFixed(0)} to ${after.toFixed(0)} km/h)`);
  await shot('5-driven');
  await press('KeyS', '[data-hold=stop]', 1500);
  const slow = await speed(page);
  expect(label, slow < after - 10, `the brakes work (${slow.toFixed(0)} km/h)`);
  const heading = () => page.evaluate(() => window.__cr.player.driver.q.h);
  await press('KeyW', '[data-hold=go]', 900);
  const h = await heading();
  await press('KeyD', '[data-hold=right]', 500);
  expect(label, Math.abs(await heading() - h) > 0.02, 'it steers');
  for (const name of ['bumper', 'drone', 'chase']) {
    await page.click('#look');
    await wait(900);
    await shot(`6-${name}`);
    expect(label, (await page.textContent('#look span')) === name, `${name} camera`);
  }
  await page.click('#reset');
  await wait(600);
  const u = await page.evaluate(() => Math.abs(window.__cr.player.driver.q.u));
  expect(label, u < 3, `reset puts it on the road (${u.toFixed(1)} m from the middle)`);
  await page.click('#again');
  await wait(400);
  await page.evaluate(() => { const r = document.getElementById('track').getBoundingClientRect(); document.getElementById('track').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width * 0.96, clientY: r.top + 5 })); });
  await wait(4000);
  expect(label, await page.isVisible('#dash'), 'the end of the film hands over the wheel');
  await shot('7-after');
  // nothing on top of anything else, nothing off the screen
  const clash = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('#drive button, #dash, #hint:not(.gone)')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => ({ n: e.id || e.dataset.hold || e.className, r: e.getBoundingClientRect() })).filter((b) => b.r.width > 0);
    const bad = [];
    for (const b of boxes) if (b.r.left < -1 || b.r.top < -1 || b.r.right > innerWidth + 1 || b.r.bottom > innerHeight + 1) bad.push(`${b.n} off screen`);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].r, b = boxes[j].r;
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(`${boxes[i].n} over ${boxes[j].n}`);
    }
    return bad;
  });
  expect(label, !clash.length, `controls stand clear of each other ${clash.join(', ')}`);
  if (errors.length) {
    failed = true;
    console.log(`[${label}] ERRORS:\n` + [...new Set(errors)].slice(0, 6).join('\n---\n').slice(0, 5000));
  }
  await context.close();
}

const phone = { deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' };
await visit('desk', await browser.newContext({ viewport: { width: 1280, height: 720 } }), false);
await visit('tall', await browser.newContext({ viewport: { width: 390, height: 844 }, ...phone }), true);
await visit('wide', await browser.newContext({ viewport: { width: 844, height: 390 }, ...phone }), true);
await bye(failed ? 1 : 0);
