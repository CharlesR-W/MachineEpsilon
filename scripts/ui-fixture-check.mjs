// Exercises the large-matrix heat map, the field view, drift and fault replay
// on the dev fixture (?fixture), which has jobs built for that purpose.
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
const setProg = async (t) => { await S((x) => window.__app.screen.editor.cm.setValue(x), t); await wait(400); };

await page.goto(base + 'index.html?fixture#job/fx-triangle');
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
await page.click('.requisition .btn');       // bureau backsolve into the library
await page.click('.dialog .btn.primary');
await wait(200);
await S(() => window.__app.openJob('fx-eliminate'));
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
// naive elimination: zero pivot faults, small pivot loses everything
await setProg('for k = 1 to n-1\n  for i = k+1 to n\n    m = A[i,k] / A[k,k]\n    for j = k to n\n      A[i,j] = A[i,j] - m * A[k,j]\n    b[i] = b[i] - m * b[k]\nbacksolve(A, b, x)\n');
await page.keyboard.press('F9');
await page.waitForSelector('.scorecard', { timeout: 30000 });
await wait(200);
await page.screenshot({ path: `${out}/20-eliminate-rejected.png` });
await page.click('.scorecard .btn.teal');   // watch it fault
await page.waitForFunction(() => window.__app.screen.mode === 'idle', null, { timeout: 30000 });
await wait(200);
const before = await S(() => ({ pos: window.__app.screen.run.vm.position(), finished: window.__app.screen.run.finished }));
ok(before.pos && !before.finished, `paused just before the fault (${JSON.stringify(before)})`);
await page.screenshot({ path: `${out}/21-before-fault.png` });
await page.keyboard.press('F10');
await wait(150);
ok(await S(() => !!window.__app.screen.run.fault), 'next step faults');
await page.screenshot({ path: `${out}/22-fault.png` });
// small pivot deck in drift view
await page.keyboard.press('2');
await wait(200);
await page.keyboard.press('d');
await page.keyboard.press('F6');
await page.waitForFunction(() => window.__app.screen.mode === 'idle', null, { timeout: 30000 });
await wait(300);
await page.screenshot({ path: `${out}/23-small-pivot-drift.png` });
// a 12x12 random deck mid-run
await page.keyboard.press('4');
await wait(200);
await page.keyboard.press('v');
for (let k = 0; k < 60; k++) await S(() => window.__app.screen.step());
await wait(100);
await page.screenshot({ path: `${out}/24-numeric-12.png` });
// hover tooltip
const box = await page.$('.mem-wrap canvas').then((c) => c.boundingBox());
await page.mouse.move(box.x + 60, box.y + 50);
await wait(150);
ok(await S(() => !document.getElementById('tooltip').hidden), 'hover shows the cell tooltip');
await page.screenshot({ path: `${out}/25-tooltip.png` });

// field + 64x64 heat map
await S(() => window.__app.openJob('fx-relax'));
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
await setProg('for it = 1 to 400\n  apply(u, r)\n  r = f - r\n  u += r / 4.0\n');
await page.keyboard.press('F6');
await wait(700);
await page.keyboard.press('Escape');
await wait(200);
await page.screenshot({ path: `${out}/26-field-running.png` });
const t0 = Date.now();
await page.keyboard.press('F9');
await page.waitForSelector('.scorecard', { timeout: 60000 });
console.log('verify took', Date.now() - t0, 'ms');
ok(/ACCEPTED/.test(await page.textContent('.scorecard .stamp')), 'relax verify accepted');
ok(errors.length === 0, `no page errors (${errors.join(' | ')})`);
await browser.close();
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
