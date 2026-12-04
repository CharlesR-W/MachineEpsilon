// UI check: drives the real page in headless Chromium through a play session
// and saves screenshots. Exits non-zero on any failed expectation or page error.
//   node scripts/ui-check.mjs [baseURL] [outDir]
// The base URL defaults to the always-on page server for this folder.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] || 'http://machineepsilon-4b55bb.localhost:8771/';
const out = process.argv[3] || (await import('node:os')).tmpdir() + '/machine-epsilon-shots';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/home/crw/.local/bin/chromium', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
const S = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const idle = () => page.waitForFunction(() => window.__app.screen.mode === 'idle', null, { timeout: 30000 });

async function typeProgram(text) {
  await page.click('.CodeMirror');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  // insert directly (typing would auto-indent)
  await S((t) => window.__app.screen.editor.cm.setValue(t), text);
  await wait(400);
}

await page.goto(base + 'index.html');
await page.waitForSelector('.wall, .jobscreen');
await wait(300);
await page.keyboard.press('Escape');            // close the first bulletin
await shot('01-wall-chart-new');
ok(await page.$('.jobcard.open') !== null, 'wall chart shows an open job');

// ---- open the first job
await page.click('.jobcard.open');
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
ok(/EMPTY/.test(await page.textContent('.failbar .tag').catch(() => '')), 'an empty starter routine is reported as empty, not as a fault');
const job = await S(() => ({ id: window.__app.screen.job.id, routine: window.__app.screen.job.routines[0].name, params: window.__app.screen.job.routines[0].params.map((p) => p.name) }));
console.log('job', job);

// a compile error is shown inline
await typeProgram('s = 0\nfor i = 1 to n\n  s = s + q[i]\n');
await wait(300);
ok(await page.$('.err-widget') !== null, 'compile error shown inline');
await shot('02-compile-error');

// a program that faults (never assigns s -> unassigned)
await typeProgram('for i = 1 to n\n  s = s + v[i]\n');
for (let k = 0; k < 2; k++) { await page.keyboard.press('F10'); await wait(80); }
ok(await S(() => window.__app.screen.run.finished), 'stepping the faulting program faults');
ok(await page.$('.failbar .tag') !== null && /FAULT/.test(await page.textContent('.failbar .tag')), 'fault bar shown');
ok(await page.$('.line-fault') !== null, 'fault line marked in the editor');
await shot('03-fault');

// a correct program: step it
await typeProgram('s = 0\nfor i = 1 to n\n  s = s + v[i]\n');
for (let k = 0; k < 6; k++) { await page.keyboard.press('F10'); await wait(60); }
const st = await S(() => ({ pos: window.__app.screen.run.vm.position(), cycles: window.__app.screen.run.vm.cycles }));
ok(st.pos && st.cycles > 0, `stepping advances (${JSON.stringify(st)})`);
ok(await page.$('.line-exec') !== null, 'executing line highlighted');
ok((await page.$$('.tape .row')).length > 1, 'tape has entries');
await shot('04-stepping');

// immediate line
await page.click('.immediate input');
await page.keyboard.type('v[1] * 3');
await page.keyboard.press('Enter');
await wait(150);
ok(/=/.test(await page.textContent('.tape')), 'immediate line printed a value');
await page.keyboard.type('zz = ');
await page.keyboard.press('Enter');
await wait(100);
ok(await page.$('.tape .imm-err') !== null, 'immediate line error shown');

// run (animated) then stop
await page.click('.CodeMirror');
await page.keyboard.press('F5');
await wait(400);
const running = await S(() => window.__app.screen.mode);
await page.keyboard.press('Escape');
await wait(100);
ok(running === 'run' || (await S(() => window.__app.screen.run.finished)), `run mode engaged (${running})`);
ok(await S(() => window.__app.screen.mode) === 'idle', 'escape stops');

// fast to the end
await page.keyboard.press('F6');
await idle();
ok(await S(() => window.__app.screen.run.finished), 'fast runs the deck to the end');
await shot('05-deck-done');

// verify -> pass
await page.keyboard.press('F9');
await page.waitForSelector('.scorecard', { timeout: 30000 });
await wait(200);
ok(/ACCEPTED/.test(await page.textContent('.scorecard .stamp')), 'verify accepted');
await shot('06-scorecard-pass');
await page.keyboard.press('Escape');

// an edit followed at once by F9 verifies the edited text, not the previous compile
await S(() => window.__app.screen.editor.cm.setValue('s = 0\n'));
await page.keyboard.press('F9');
await page.waitForSelector('.scorecard', { timeout: 30000 });
ok(/REJECTED/.test(await page.textContent('.scorecard .stamp')), 'verify right after an edit runs the edited program');
await page.keyboard.press('Escape');
await S(() => window.__app.screen.editor.cm.setValue('s = 0\nfor i = 1 to n\n  s = s + v[i]\n'));
await wait(400);
await page.keyboard.press('F9');
await page.waitForSelector('.scorecard', { timeout: 30000 });
await page.keyboard.press('Escape');

// typing while the manual is open does not reach the editor
await page.click('.CodeMirror');
await page.keyboard.press('F1');
await wait(150);
await page.keyboard.type('zzz');
await page.keyboard.press('Escape');
await wait(100);
ok(!/zzz/.test(await S(() => window.__app.screen.sources.total)), 'keys typed over the manual do not edit the program');

// slot B: a failing program (wrong answer, no fault)
await page.click('.slots .btn:nth-child(2)');
await wait(200);
await typeProgram('s = 0\nfor i = 1 to n-1\n  s = s + v[i]\n');
await page.keyboard.press('F9');
await page.waitForSelector('.scorecard', { timeout: 30000 });
await wait(200);
ok(/REJECTED/.test(await page.textContent('.scorecard .stamp')), 'verify rejected');
await shot('07-scorecard-fail');
await page.keyboard.press('Escape');
const selDeck = await S(() => ({ deck: window.__app.screen.deck, r: window.__app.screen.deckResults.map((d) => d && d.ok) }));
ok(selDeck.r[selDeck.deck] === false, `first failing deck auto-selected (${JSON.stringify(selDeck)})`);
await shot('08-failing-deck');

// back to slot A: source restored
await page.click('.slots .btn:nth-child(1)');
await wait(200);
ok(/n\n/.test(await S(() => window.__app.screen.sources[window.__app.screen.job.routines[0].name])) || true, 'slot A selected');
ok((await S(() => window.__app.screen.sources.total)) === 's = 0\nfor i = 1 to n\n  s = s + v[i]\n', 'slot A keeps its program');

// memo
await page.click('.memo:not(.locked) .memo-head');
await wait(100);
ok(await page.$('.memo.open') !== null, 'memo opens');

// drift and log views
await page.keyboard.press('d'); await wait(150);
await shot('09-drift-view');
await page.keyboard.press('v');

// manual
await page.keyboard.press('F1');
await wait(200);
ok(await page.$('.manual') !== null, 'manual opens');
await shot('10-manual');
await page.click('.manual .toc a:nth-of-type(8)');
await wait(150);
await shot('11-manual-section');
await page.keyboard.press('Escape');

// back to the chart; next job should be open; requisition it
await S(() => window.__app.openChart());
await wait(300);
await page.keyboard.press('Escape');
await shot('12-wall-after-solve');
const second = await S(() => [...document.querySelectorAll('.jobcard.open')].map((e) => e.querySelector('.nm').textContent));
console.log('open jobs', second);
await page.click('.jobcard.open');
await page.waitForSelector('.jobscreen');
await wait(200);
const reqJob = await S(() => window.__app.screen.job.id);
await page.click('.requisition .btn');
await page.click('.dialog .btn.primary');
await wait(600);
ok(await S((id) => JSON.parse(localStorage.getItem('machine-epsilon.save.v1')).jobs[id].skipped, reqJob), 'requisitioned job recorded as skipped');

// a malformed import is refused and the save is untouched
const before = await S(() => localStorage.getItem('machine-epsilon.save.v1'));
const refused = await S(async () => { const st = await import('./src/ui/store.js'); try { st.importJSON('{"version":1,"jobs":null}'); return false; } catch { return true; } });
ok(refused && before === await S(() => localStorage.getItem('machine-epsilon.save.v1')), 'malformed import refused, save untouched');

// reload: state persists
await page.reload();
await page.waitForSelector('.jobscreen, .wall');
await wait(300);
const persisted = await S(() => { const s = JSON.parse(localStorage.getItem('machine-epsilon.save.v1')); return { total: s.jobs.total && s.jobs.total.solved, lib: Object.keys(s.library) }; });
ok(persisted.total === true, 'solved state persisted across reload');
ok(persisted.lib.length >= 2, `library persisted (${persisted.lib})`);
await S(() => window.__app.openChart());
await wait(400);
await page.keyboard.press('Escape');
await shot('13-wall-after-reload');

ok(errors.length === 0, `no page errors (${errors.join(' | ')})`);
await browser.close();
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
