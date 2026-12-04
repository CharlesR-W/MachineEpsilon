import { chromium } from 'playwright-core';
export const base = 'http://machineepsilon-4b55bb.localhost:8771/';
export const out = '/home/crw/Programming/MachineEpsilon/docs/rework/audit';
export async function open(w=1366,h=768) {
  const browser = await chromium.launch({ executablePath: '/home/crw/.local/bin/chromium', headless: true });
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto(base); await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.waitForTimeout(800);
  const noted = page.getByRole('button',{name:/noted/i});
  if (await noted.count()) await noted.click();
  return { browser, page, shot: (n) => page.screenshot({ path: `${out}/${n}-${w}.png` }), text: () => page.evaluate(() => document.body.innerText) };
}
export async function setCode(page, text) {
  await page.click('.CodeMirror'); await page.keyboard.press('Control+A'); await page.keyboard.press('Delete');
  await page.evaluate(t => document.querySelector('.CodeMirror').CodeMirror.replaceSelection(t), text);
}
