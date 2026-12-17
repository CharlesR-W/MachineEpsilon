// Drives the frames prototype in headless Chromium: plays job 1.1 by clicking, checks every job's
// worked sheet is accepted, and writes screenshots to docs/frames/play-*.png.
//   node docs/frames/play-shots.mjs
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { serve } from '../../scripts/ui-lib.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const { base, close } = await serve();
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true });
const page = await browser.newPage({ viewport: { width: 1340, height: 800 }, deviceScaleFactor: 1.5 });
let bad = 0;
page.on('pageerror', (e) => { bad++; console.log('[pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error') { bad++; console.log('[console]', m.text()); } });
const shot = (name) => page.screenshot({ path: path.join(dir, `play-${name}.png`) });
const cell = (a, i, j) => page.locator(`#table .cell[data-a="${a}"][data-i="${i}"][data-j="${j}"]`);
const tool = (t) => page.locator(`#tools [data-ins="${t}"]`);
const text = (sel) => page.locator(sel).innerText();

await page.goto(base + 'docs/frames/play.html?job=triangle');
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('#table .cell');
await shot('1-empty');

// Deck "three rows" (n = 3), a sweep up from the bottom-right corner, then the order by clicks.
await page.locator('#decks [data-deck="1"]').click();
await page.locator('#addup').click();
await cell('x', 2, 0).click(); await tool('=').click(); await tool('(').click();
await cell('b', 2, 0).click(); await tool('-').click();
await page.locator('#pivot [data-k="1"]').click();          // move the pivot up one so that "right" is not empty
await cell('U', 1, 2).hover();
await shot('2-hover-part');
await cell('U', 1, 2).click(); await tool('*').click();
await shot('3-shape-error');                                  // "U.right ×" is unfinished: message in words
await cell('x', 2, 0).click(); await tool(')').click(); await tool('/').click(); await cell('U', 1, 1).click();
await cell('x', 1, 0).hover();
await shot('4-preview');
console.log('bar:', await page.locator('#bar').inputValue());
console.log('preview:', (await text('#pretty .msg')));
console.log('gloss:', (await text('#gloss')));
await page.keyboard.press('Enter');
await page.locator('#pivot [data-k="0"]').click();
await cell('x', 0, 0).hover();
await shot('5-stepped');
console.log('gloss after step:', await text('#gloss'));
await page.mouse.move(5, 5);
await page.locator('#run').click();
await shot('6-accepted');
console.log('verdict:', await text('#verdict'), '|', await text('#scores'));

// The wrong direction: turn the sweep and run.
await page.locator('#sheet [data-turn="0"]').click();
await page.locator('#run').click();
await shot('7-rejected');
console.log('turned:', await text('#verdict'));

// Every job's worked sheet is accepted; the unpivoted sheet fails SMALL PIVOT.
for (const id of ['triangle', 'lower', 'eliminate', 'smallPivot']) {
  await page.goto(base + `docs/frames/play.html?job=${id}&demo`);
  await page.waitForSelector('#table .cell');
  await page.locator('#run').click();
  console.log(id, '→', (await text('#verdict')).slice(0, 40), '|', (await text('#scores')).replace(/\s+/g, ' '));
  if (id === 'eliminate') { await page.locator('#decks [data-deck="1"]').click(); await page.locator('#sheet .ord').nth(1).hover(); await shot('8-eliminate'); }
  if (id === 'smallPivot') { await page.locator('#decks [data-deck="1"]').click(); await page.locator('#pivot [data-k="1"]').click(); await page.locator('#back').click(); await page.locator('#back').click(); await page.locator('#back').click(); await shot('9-pivoting'); }
}
await browser.close(); await close();
console.log(bad ? `${bad} page error(s)` : 'no page errors');
process.exit(bad ? 1 : 0);
