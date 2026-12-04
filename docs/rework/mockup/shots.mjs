// Render each stage of the mockup to a PNG. usage: node docs/rework/mockup/shots.mjs [stage ...]
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir = path.dirname(fileURLToPath(import.meta.url));
const want = process.argv.slice(2);
const stages = ['A', 'B', 'C', 'D', 'E1', 'E2', 'K'];
const browser = await chromium.launch({ executablePath: '/home/crw/.local/bin/chromium', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('file://' + path.join(dir, 'index.html'));
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(600);
await page.addStyleTag({ content: '.mock-nav{position:static!important}' });
for (const theme of ['light', 'dark']) {
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
  for (const s of stages) {
    if (want.length && !want.includes(s)) continue;
    if (theme === 'dark' && !['B', 'C', 'D', 'E2', 'K'].includes(s)) continue;
    await page.locator(`#${s} .screen`).screenshot({ path: path.join(dir, `${s}-${theme}.png`), animations: 'disabled' });
  }
}
const overflow = await page.evaluate(() => [...document.querySelectorAll('.screen:not(.sheet) *')].filter((e) => {
  const s = e.closest('.screen').getBoundingClientRect(), r = e.getBoundingClientRect();
  return r.width && (r.right > s.right + 1 || r.bottom > s.bottom + 1);
}).map((e) => e.closest('.stage').id + ' ' + e.className + ' ' + e.textContent.slice(0, 30)).slice(0, 20));
console.log('outside screen:', overflow);
const clipped = await page.evaluate(() => [...document.querySelectorAll('.screen:not(.sheet) .panel, .screen:not(.sheet) .col, .screen .tile .t, .screen .work')].filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)
  .map((e) => e.closest('.stage').id + ' ' + e.className + ' ' + e.scrollHeight + '>' + e.clientHeight + ' w' + e.scrollWidth + '>' + e.clientWidth + ' ' + e.textContent.trim().slice(0, 24)));
console.log('clipped:', clipped);
console.log('fonts:', await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length));
await browser.close();
