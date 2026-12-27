// Drives the frames prototype in headless Chromium: plays DOT and TRIANGLE by clicking, checks every
// job's worked program is accepted in the page, and writes screenshots to docs/frames/play-*.png.
//   node docs/frames/play-shots.mjs
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { serve } from '../../scripts/ui-lib.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const { base, close } = await serve();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: true });
const page = await browser.newPage({ viewport: { width: 1340, height: 800 }, deviceScaleFactor: 1.5 });
let bad = 0;
page.on('pageerror', (e) => { bad++; console.log('[pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error') { bad++; console.log('[console]', m.text()); } });
const shot = (name) => page.screenshot({ path: path.join(dir, `play-${name}.png`) });
const cell = (a, i, j) => page.locator(`#table .cell[data-a="${a}"][data-i="${i}"][data-j="${j}"]`);
const tool = (t) => page.locator(`#tools [data-ins="${t}"]`);
const text = (sel) => page.locator(sel).innerText();

const fresh = async (job) => { await page.goto(base + `docs/frames/play.html?job=${job}`); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('#table .cell'); };
const add = (kind, i = 0) => page.locator(kind === 'loop' ? `#adds [data-add="loop"][data-i="${i}"]` : `#adds [data-add="${kind}"]`).click();
const bar = () => page.locator('#bar').inputValue();
const expect = (cond, label, extra = '') => { if (!cond) bad++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}${extra ? ' · ' + extra : ''}`); };

// DOT, built by clicks: a step outside a loop, then a loop over the entries.
await fresh('dot');
await shot('1-empty');
await page.locator('#decks [data-deck="2"]').click();           // three entries
await add('once');
await page.locator('#nums [data-num="s"]').click(); await tool('=').click(); await page.keyboard.type('0'); await page.keyboard.press('Enter');
await add('loop');
await page.locator('#pivot [data-pos="1"]').click();
await page.locator('#nums [data-num="s"]').click(); await tool('+=').click();
await cell('x', 1, 0).click(); await tool('*').click(); await cell('y', 1, 0).click();
await shot('2-dot-preview');
expect((await bar()).trim() === 's += x.here * y.here', 'DOT step built by clicks', await bar());
await page.keyboard.press('Enter');
await page.locator('#run').click();
await shot('3-dot-passed');
expect(/Passed all/.test(await text('#verdict')), 'DOT passes by clicks', await text('#verdict'));

// A product that is not earned yet is refused in words.
await page.locator('#sheet .blk').nth(0).locator('.bhead').click();
await page.locator('#bar').fill("s = x' * y");
expect(/not a sign of this job yet/.test(await text('#pretty .msg')), 'DOT refuses row × column', await text('#pretty .msg'));
await page.keyboard.press('Escape');

// TIMES: a loop over rows of a 2 × 3 matrix; x is not cut.
await fresh('times');
await add('loop');
await cell('y', 0, 0).click(); await tool('=').click(); await cell('A', 0, 1).click(); await tool('*').click(); await cell('x', 1, 0).click();
await cell('A', 0, 2).hover();
await shot('4-times-rows');
expect((await bar()).trim() === 'y.here = A.here * x', 'TIMES step built by clicks', await bar());
await page.keyboard.press('Enter'); await page.locator('#run').click();
expect(/Passed all/.test(await text('#verdict')), 'TIMES passes by clicks', await text('#verdict'));

// TRIANGLE by clicks: a loop along the diagonal, reversed in its heading.
await fresh('triangle');
await page.locator('#decks [data-deck="1"]').click();
await add('loop');
await page.locator('#sheet [data-turn="0"]').click();
await page.locator('#pivot [data-pos="1"]').click();
await cell('x', 1, 0).click(); await tool('=').click(); await tool('(').click(); await cell('b', 1, 0).click(); await tool('-').click();
await cell('U', 1, 2).click(); await tool('*').click(); await cell('x', 2, 0).click(); await tool(')').click(); await tool('/').click(); await cell('U', 1, 1).click();
await cell('x', 1, 0).hover();
await shot('5-triangle-preview');
await page.keyboard.press('Enter'); await page.mouse.move(5, 5); await page.locator('#run').click();
expect(/Passed all/.test(await text('#verdict')), 'TRIANGLE passes by clicks', await text('#verdict'));
await page.locator('#sheet [data-turn="0"]').click(); await page.locator('#run').click();
await shot('6-triangle-wrong-way');
expect(/Failed/.test(await text('#verdict')), 'TRIANGLE the other way fails', (await text('#verdict')).slice(0, 90));

// A joined part by dragging across two neighbours.
await fresh('small-pivot');
await page.locator('#decks [data-deck="1"]').click();
await add('loop');
await page.locator('#pivot [data-pos="1"]').click();
await page.keyboard.type('p = argmax(abs(');
{ const a = await cell('A', 1, 1).boundingBox(), b = await cell('A', 2, 1).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 }); await shot('7-drag-join'); await page.mouse.up(); }
expect(/A\.hereDown/.test(await bar()), 'dragging here → below gives A.hereDown', await bar());

// Every job's worked program is accepted in the page.
const ids = await page.evaluate(async () => (await import('/src/frames/jobs.js')).JOBS.map((j) => j.id));
const shots = { eliminate: '8-eliminate', 'small-pivot': '9-pivoting', refine: '10-refine', 'square-up': '11-square-up', mirrors: '12-mirrors' };
for (const id of ids) {
  await page.goto(base + `docs/frames/play.html?job=${id}&demo`);
  await page.waitForSelector('#table .cell');
  await page.locator('#run').click();
  const verdict = await text('#verdict');
  expect(/Passed all/.test(verdict), `${id}: worked program passes in the page`, (await text('#scores')).replace(/\s+/g, ' '));
  const name = shots[id] || Object.entries(shots).find(([k]) => k.toLowerCase() === id.toLowerCase())?.[1];
  if (name) {
    await page.locator('#decks [data-deck="1"]').click();
    const dots = page.locator('#pivot [data-pos="1"]');
    if (await dots.count()) await dots.first().click();
    await page.locator('#sheet .ord').nth(1).hover();
    await shot(name);
  }
}
await browser.close(); await close();
console.log(bad ? `${bad} problem(s)` : 'no page errors, all checks passed');
process.exit(bad ? 1 : 0);
