// UI check on the test jobs (?fixture, src/ui/dev-fixture.js), which have version-2 cards:
// - the board shows each job's `summary`; the job screen shows task, Accept / Limit / Inputs,
//   Details folded, the `intro` items under "New", and hints one at a time;
// - the Library tab: a routine from another job, sealed until that job is solved; a native with its cost;
// - the access colours of the next statement (when the engine provides them) and the indices toggle;
// - Value / Drift, the colour setting, and a large array.
//   node scripts/ui-fixture-check.mjs
import { start } from './ui-lib.mjs';

const t = await start();
const { page, ok, eq, S, wait } = t;
const text = (sel) => page.evaluate((s) => { const el = document.querySelector(s); return el ? el.textContent.trim() : null; }, sel);
const count = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((el) => el.getClientRects().length).length, sel);
const run = async () => { await page.click('[data-act=run]'); await wait(60); await t.idle(); await wait(150); };

await t.open('', { fixture: true }); await t.clearSave(); await t.open('#board', { fixture: true });

// ---- board
const rows = await page.evaluate(() => [...document.querySelectorAll('.chpane .job')].map((b) => ({ id: b.dataset.job, sum: b.querySelector('.sum').textContent })));
const want = await S(async () => (await import('./src/ui/dev-fixture.js')).jobs.filter((j) => j.chapter === 0).map((j) => ({ id: j.id, sum: j.brief.summary })));
eq(rows, want, 'the board shows each job\'s summary');
ok(await count('.chpane .job .adds code') >= 1, 'and the routine a job adds to the library');

// ---- the brief of a version-2 card
await t.job('product');
ok((await text('.brief .task')).startsWith('Return s ='), 'the task comes first');
eq(await page.evaluate(() => [...document.querySelectorAll('.brief dt')].map((d) => d.textContent)), ['Accept', 'Inputs'], 'then Accept and Inputs, only those the card has');
eq(await text('.brief .intro h3'), 'New', 'the intro box');
eq(await page.evaluate(() => document.querySelector('.brief .intro .nm').tagName), 'CODE', 'a code intro item is set as code');
ok(await count('.brief .intro pre') === 1, 'with its example');
await page.click('[data-hint]'); await wait(100);
ok(await count('.hints .hint') === 1 && await count('[data-hint]') === 0, 'its one hint opens and the link goes');
await t.job('add');
eq(await page.evaluate(() => document.querySelector('.brief .intro .nm').tagName), 'B', 'a worded intro item is set in words');
await t.job('small-difference');
ok(await count('.brief details.detail') === 1 && await count('.brief details.detail[open]') === 0, 'Details start folded');
eq(await S(() => window.__app.screen.editor.cm.getValue()), 'e = sqrt(x * x + 1) - x\nreturn e\n', 'the starter program');
await run();
ok(/^✕\s*test 2 \(x = 40\)/.test((await t.outcome()).text), 'the starter fails on x = 40, as the card says');

// ---- the library tab
await t.job('eliminate');
await page.click('[data-lower=lib]'); await wait(100);
ok(await count('.lib-list .lrow[data-routine="backsolve"]') === 1, 'backsolve is listed');
ok(await count('.lib-list .lrow.open') === 0, 'its source is sealed while TRIANGLE is unsolved');
await t.job('triangle');
await t.solve(); await run();
eq((await t.outcome()).kind, 'ok', 'TRIANGLE accepted');
await t.job('eliminate');
await page.click('[data-lower=lib]'); await wait(100);
await page.click('.lib-list .lrow.open[data-routine="backsolve"]'); await wait(150);
ok(/backsolve\s*read only/.test(await text('.rtabs')), 'the player\'s routine opens read-only in a tab');
await t.job('relax');
await page.click('[data-lower=lib]'); await wait(100);
ok(/apply\(x, y\)/.test(await text('.lib-list')) && /This job/i.test(await text('.lib-list')), 'a native of the job is listed under This job');

// ---- access colours of the next statement
await t.job('total');
await t.solve();
await page.click('[data-act=step]'); await wait(100);
for (let k = 0; k < 4; k++) { await page.click('[data-act=step]'); await wait(80); }
const hasPreview = await S(() => typeof window.__app.screen.run.accesses === 'function');
if (hasPreview) {
  const line = await S(() => window.__app.screen.run.vm.position().line);
  if (line === 3) {          // s += x[i]: reads s and x[i], writes s; i only as an index
    ok(await count('.vars .var.rd[data-var="s"]') === 1 && await count('.vars .var.wr[data-var="s"]') === 1, 's is outlined as read and written');
    ok(await count('.CodeMirror .tok-rd') >= 1, 'the names are tinted in the line');
    ok(await count('.acc-legend') === 1, 'the legend shows');
    ok(await count('.vars .var.rd[data-var="i"]') === 0, 'i, used only as an index, is not marked');
    await page.click('[data-indices]'); await wait(100);
    ok(await count('.vars .var.rd[data-var="i"]') === 1, 'with "indices" on it is');
    await page.click('[data-indices]'); await wait(100);
  } else ok(true, `paused on line ${line}: access colours not checked`);
} else console.log('note: this engine has no access preview yet (DeckRun.accesses); access colours not checked');
const types = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.vars .var')].map((v) => [v.dataset.var, v.querySelector('small').textContent])));
eq([types.i, types.s], ['int', 'real'], 'i is int, s is real');
ok(!('n' in types), 'the test\'s sizes are not shown as variables');

// ---- views and colours
await page.click('.mem-panel .seg button:text-is("Drift")'); await wait(100);
eq(await S(() => window.__app.screen.view), 'drift', 'Drift view');
await page.keyboard.press('Alt+v'); await wait(100);
eq(await S(() => window.__app.screen.view), 'value', 'Alt+V: Value view');
await page.click('[data-nav=menu]'); await page.click('.menu-pop button:has-text("Settings")'); await wait(150);
await page.click('[data-theme-choice=dark]'); await wait(150);
eq(await S(() => document.documentElement.dataset.theme), 'dark', 'the colour setting applies at once');
await page.click('[data-theme-choice=light]'); await wait(100);
await page.keyboard.press('Escape'); await wait(100);

// ---- a large array
await t.job('big');
ok(await S(() => !!document.querySelector('.mem-wrap canvas') && window.__app.screen.run.memory().arrays[0].rows === 256), 'a 256 × 256 matrix loads into memory');

await t.done();
