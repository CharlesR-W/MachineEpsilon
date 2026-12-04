// Plays the whole loaded campaign through the UI with each job's intended
// solution (from the job definitions), then re-pins an earlier routine and
// checks that dependent jobs turn stale.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://machineepsilon-4b55bb.localhost:8771/';
const out = process.argv[3] || (await import('node:os')).tmpdir() + '/machine-epsilon-shots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/home/crw/.local/bin/chromium', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
let failed = 0;
const ok = (c, w) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${w}`); if (!c) failed++; };
const S = (fn, a) => page.evaluate(fn, a);
const wait = (ms) => page.waitForTimeout(ms);

await page.goto(base + 'index.html');
await page.waitForSelector('.wall');
await page.keyboard.press('Escape');
const ids = await S(async () => (await import('./src/ui/progress.js')).campaign.jobs.map((j) => j.id));
for (const id of ids) {
  const open = await S(async (id) => { const P = await import('./src/ui/progress.js'); return P.jobOpen(P.campaign.byId.get(id)); }, id);
  if (!open) { ok(false, `${id} should be open by now`); continue; }
  await S((id) => window.__app.openJob(id), id);
  await page.waitForSelector('.jobscreen .CodeMirror');
  // put the intended sources into the editor tabs
  await S(async (id) => {
    const P = await import('./src/ui/progress.js');
    const job = P.campaign.byId.get(id);
    const sc = window.__app.screen;
    for (const [r, src] of Object.entries(job.solutions.intended.sources)) { sc.editor.show(r); sc.editor.cm.setValue(src); }
  }, id);
  await wait(350);
  await page.keyboard.press('F9');
  await page.waitForSelector('.scorecard', { timeout: 120000 });
  const stamp = await page.textContent('.scorecard .stamp');
  ok(/ACCEPTED/.test(stamp), `${id}: intended solution accepted through the UI`);
  if (id === 'mirror') await page.screenshot({ path: `${out}/30-mirror-scorecard.png` });
  await page.keyboard.press('Escape');
  if (id === 'mirror') {
    await page.keyboard.press('1');
    for (let k = 0; k < 25; k++) await S(() => window.__app.screen.step());
    await page.keyboard.press('d');
    await wait(200);
    await page.screenshot({ path: `${out}/31-mirror-stepping.png` });
  }
}

// re-pin backsolve from slot B with a different (still correct) program
await S(() => window.__app.openJob('back-substitution') || 0);
await wait(300);
const triId = await S(async () => { const P = await import('./src/ui/progress.js'); return P.campaign.exporter.get('backsolve')?.id; });
if (triId) {
  await S((id) => window.__app.openJob(id), triId);
  await page.waitForSelector('.jobscreen .CodeMirror');
  await page.click('.slots .btn:nth-child(2)');
  await wait(200);
  await S(async (id) => {
    const P = await import('./src/ui/progress.js');
    const job = P.campaign.byId.get(id);
    const src = job.solutions.intended.sources.backsolve;
    window.__app.screen.editor.cm.setValue('# slot B variant\n' + src);
  }, triId);
  await wait(350);
  await page.keyboard.press('F9');
  await page.waitForSelector('.scorecard', { timeout: 60000 });
  const pinBtn = await page.$('.scorecard .btn.primary:has-text("Pin")');
  ok(!!pinBtn, 'score card offers to pin the new version');
  await page.screenshot({ path: `${out}/32-pin-offer.png` });
  if (pinBtn) await pinBtn.click();
  await wait(300);
  await S(() => window.__app.openChart());
  await wait(500);
  if (await page.$('.bulletin-sheet')) { await page.keyboard.press('Escape'); await wait(200); }
  await page.hover('.jobcard:has-text("TRIANGLE")');
  await wait(150);
  const stale = await page.$$eval('.jobcard.stale', (els) => els.map((e) => e.querySelector('.nm').textContent));
  ok(stale.length > 0, `dependent jobs marked stale (${stale})`);
  await page.screenshot({ path: `${out}/33-wall-stale.png` });
}
ok(errors.length === 0, `no page errors (${errors.join(' | ')})`);
await browser.close();
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
