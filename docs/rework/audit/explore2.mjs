import { chromium } from 'playwright-core';
const base = 'http://machineepsilon-4b55bb.localhost:8771/';
const out = '/home/crw/Programming/MachineEpsilon/docs/rework/audit';
const browser = await chromium.launch({ executablePath: '/home/crw/.local/bin/chromium', headless: true });
for (const [w,h] of [[1366,768],[1920,1080]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(base); await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.waitForTimeout(800);
  await page.getByRole('button',{name:/noted/i}).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/02-wallchart-${w}.png` });
  await page.mouse.move(100, 200); await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/03-wallchart-hover01-${w}.png` });
  await page.getByText(/^total$/i).first().click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${out}/04-job01-open-${w}.png` });
  if (w===1366) {
    console.log(await page.evaluate(() => document.body.innerText));
    console.log('---CONTROLS---');
    console.log(await page.evaluate(() => [...document.querySelectorAll('button,select,input,textarea,[role=button],[title]')].filter(e=>e.offsetParent).map(e=>`${e.tagName}.${e.className} "${(e.innerText||e.value||'').slice(0,30)}" title=${e.title||''}`).join('\n')));
  }
  await ctx.close();
}
await browser.close();
