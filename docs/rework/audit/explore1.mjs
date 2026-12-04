import { chromium } from 'playwright-core';
const base = 'http://machineepsilon-4b55bb.localhost:8771/';
const out = '/home/crw/Programming/MachineEpsilon/docs/rework/audit';
const browser = await chromium.launch({ executablePath: '/home/crw/.local/bin/chromium', headless: true });
for (const [w,h] of [[1366,768],[1920,1080]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(base); await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${out}/01-first-screen-${w}.png` });
  if (w === 1366) console.log((await page.evaluate(() => document.body.innerText)));
  await ctx.close();
}
await browser.close();
