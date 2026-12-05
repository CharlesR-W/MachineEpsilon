// UI check on the test jobs (index.html?fixture, src/ui/dev-fixture.js): the notes column
// (guided steps, tips, syntax boxes, hints, skip), coach marks, the result panel's "exact"
// values, a check that fails on a later deck, drift on a scalar job, library routines and the
// call line, a field job with a Bureau routine, and a large array.
//   node scripts/ui-fixture-check.mjs [outDir]      (screenshots; default docs/rework/ui-shots)
import { start } from './ui-lib.mjs';

const t = await start({ outDir: process.argv[2] || 'docs/rework/ui-shots' });
const { page, ok, eq, S, wait } = t;
const text = (sel) => page.evaluate((s) => { const el = document.querySelector(s); return el ? el.textContent : null; }, sel);
const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);
const run = async (key = 'F5') => { await S(() => { window.__app.screen.speed = 9; }); await page.keyboard.press(key); await wait(60); await t.idle(); await wait(150); };
const coach = () => S(() => { const s = window.__app.screen; return s.coach ? `${s.coach.tag} → ${s.coach.point}` : null; });
const accepted = async () => /ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || '');
const BIG = { width: 1920, height: 1080 }, SMALL = { width: 1366, height: 768 };

await t.open('', { fixture: true });
await t.clearSave();
await t.open('', { fixture: true });
await page.click('[data-title="start"]');
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);

// ------------------------------------------------------------------ 0.0 ADD: guided steps
eq(await S(() => window.__app.screen.job.id), 'add', 'Start opens 0.0 ADD');
ok(await count('.jobscreen.intro') === 1, '0.0: the tutorial layout');
for (const id of ['decks', 'hints', 'jobs', 'step', 'tape', 'drift', 'error', 'figures', 'fast', 'slots', 'immediate']) {
  if (await t.shown(id)) ok(false, `0.0: ${id} should not be on screen yet`);
}
ok(await t.shown('run') && await t.shown('memory') && await t.shown('editor') && await t.shown('menu'), '0.0: card, editor, memory, RUN and Menu only');
ok(/Steps · 1 of 3/.test(await text('.nbox.steps h3')), '0.0: step 1 of 3 is current');
eq(await coach(), 'Step 1 → editor', '0.0: the coach mark points at the editor');
ok(await count('.notes [data-syntax="assign"] pre') === 1, '0.0: the syntax box is open the first time');
await t.shot('20-fixture-add-step1-1366');
await t.shot('20-fixture-add-step1-1920', BIG);
await page.setViewportSize(SMALL);

// a wrong program: the tip for it appears, and the step does not move
await t.program('c = a - b\nreturn c\n');
await wait(300);
ok(/Steps · 1 of 3/.test(await text('.nbox.steps h3')), 'step 1 waits for the right statement');
await run();
ok((await t.status()).kind === 'bad', 'a wrong sum is not accepted');
ok(await count('.notes [data-tip="wrong-sum"]') === 1, 'a tip reacts to the failed check');
await page.click('.notes [data-tip="wrong-sum"] .textlink');
ok(await count('.notes [data-tip]') === 0, 'a tip can be dismissed');

await page.click('.CodeMirror');
await page.keyboard.press('Control+A');
await page.keyboard.type('c = a + b\nreturn c');      // typed: Enter keeps the indentation (none here)
await wait(700);
ok(/Steps · 2 of 3/.test(await text('.nbox.steps h3')), 'typing the statement completes step 1');
eq(await coach(), 'Step 2 → run', 'the coach mark moves to RUN');
await run('Control+Enter');
ok(await accepted(), '0.0: accepted');
ok(/Steps · 3 of 3/.test(await text('.nbox.steps h3')), 'RUN completes step 2');
ok(/c\s*= 3\.75\./.test(await text('.nbox.steps li.cur')), 'step 3 quotes the value in memory ({c} filled in)');
ok(/c = 3\.75/.test(await text('.result-panel .outs')) && /exact 3\.755/.test(await text('.result-panel .outs')), 'result panel: the output with the exact value from the card');
ok(/kept three/.test(await text('.result-panel')), 'result panel: the card\'s accepted note');
ok(await count('.result-panel .fig:not([hidden])') === 0, 'result panel: no ERROR, TIME or SIZE figures yet');
ok(!/decks/.test((await t.status()).text), 'the status line does not mention decks before they exist');
await t.shot('21-fixture-add-accepted-1366');
// the step is remembered
await t.open('#job/add', { fixture: true });
ok(/Steps · 3 of 3/.test(await text('.nbox.steps h3')), 'the current step survives a reload');
await page.click('[data-step-next]');
await wait(400);
eq(await S(() => window.__app.screen.job.id), 'total', 'the last step\'s button opens the next job');

// ------------------------------------------------------------------ 0.1 TOTAL: unlock notes, tips, hints, a later deck failing
ok(await t.shown('decks') && await t.shown('hints') && await t.shown('jobs'), '0.1: decks, hints and ◂ Jobs appear');
ok(await count('.notes [data-unlock]') === 2 && await count('.notes [data-ui-fold="unlocks"]') === 1, '0.1: two notes show under "New in this job" and the third is folded into one line');
ok(/^New → /.test(await coach() || ''), '0.1: one of them carries the coach mark');
await page.click('.notes [data-unlock="decks"] .x');
ok(await count('.notes [data-unlock="decks"]') === 0 && await S(async () => (await import('./src/ui/store.js')).ui().introduced.includes('decks')), 'a dismissed unlock note is gone for good');
ok(/decks/.test(await S(() => document.querySelector('[data-ui="decks"]').title)), 'its sentence stays as the tooltip');
await t.program('for i in range(n):\n    s = s + x[i]\nreturn s\n');
await run();
let st = await t.status();
ok(st.kind === 'bad' && /failed/.test(st.text) && /line 2/.test(st.text), `a fault is reported in the status line with its line (${st.text})`);
ok(await count('.line-fault') === 1, 'the faulting line is marked');
ok(await count('.notes [data-tip="unset-s"]') === 1, 'the tip for an unassigned variable appears');
await t.shot('22-fixture-total-fault-tip-1366');
// passes the first deck only
await t.program('s = 10\nreturn s\n');
await run();
st = await t.status();
ok(st.kind === 'bad' && /Deck 2/.test(st.text) && /loaded now, as it ended/.test(st.text), `a later deck fails: it is named and loaded (${st.text})`);
eq(await S(() => window.__app.screen.deck), 1, 'the failed deck is the one in memory');
eq(await page.$$eval('.decklist li', (els) => els.map((e) => e.className.replace(/ ?(cur|can|two)/g, '').trim())), ['pass', 'fail', 'unchecked', 'unchecked'], 'deck marks: passed, failed, not checked');
ok(await S(() => !window.__app.screen.rec.slots[0].result), 'no score from a check that stopped early');
await t.shot('23-fixture-total-later-deck-fails-1366');
// hints, then the way on
await page.click('.notes [data-hint="1"]');
ok(await count('.notes .hint-body') === 1, 'hint 1 opens');
ok(await count('.notes [data-next]') === 0, 'the way on is not offered before the last hint');
await page.click('.notes [data-hint="2"]');
ok(await count('.notes [data-next]') === 1 && await count('[data-ui="skip"]') === 0, 'under the last hint: go to the next job, with no skip ceremony');
await t.solve();
await run();
ok(await accepted(), '0.1: accepted');
ok(/All 4 decks passed/.test((await t.status()).text), 'the status line counts the decks');

// ------------------------------------------------------------------ 0.2 PRODUCT: the INTERFACES §6 example
await page.click('.result-panel [data-next-job]');
await wait(400);
eq(await S(() => window.__app.screen.job.id), 'product', 'Next job: 0.2 PRODUCT');
eq(await coach(), 'Step 1 → step', 'step 1 points at STEP (a step\'s mark comes before an unlock\'s)');
ok(await count('.transport .btn.primary') === 1 && await S(() => document.querySelector('.transport [data-ui="step"]').classList.contains('primary')), 'the filled button is the one the step points at');
await t.solve();
await page.keyboard.press('F10');
await wait(100);
ok(/Steps · 2 of 3/.test(await text('.nbox.steps h3')), 'the first STEP completes step 1');
await page.keyboard.press('F10');
await page.keyboard.press('F10');
await wait(100);
ok(/Steps · 3 of 3/.test(await text('.nbox.steps h3')), 'a STEP that stores a rounded result completes step 2');
ok(await count('.tape .drop') >= 1 && /2\.775/.test(await text('.tape tbody')), 'the tape shows 2.775 stored as 2.78, the dropped digits marked');
await t.shot('24-fixture-product-tape-1366');
await run();
ok(await accepted(), '0.2: RUN from the pause is accepted');
ok(/exact 8\.634/.test(await text('.result-panel .outs')), 'result panel: s with the exact value 8.634');
ok(await count('.nbox.steps') === 0 || /Steps \(done\)/.test(await text('.notes')), 'the steps fold to "Steps (done)"');

// ------------------------------------------------------------------ 0.3 TABLE: load a deck; skip a job
await t.job('table');
ok(await count('.decklist li.can') === 2, '0.3: decks can be clicked');
await page.click('.decklist li:nth-child(2)');
await wait(150);
eq(await S(() => window.__app.screen.deck), 1, 'clicking a deck loads it');
ok((await t.status()).kind === 'ready', 'loading a deck runs nothing');
await page.click('.notes [data-hint="1"]');
await page.click('.notes [data-next]');
await wait(400);
eq(await S(() => window.__app.screen.job.id), 'small-difference', 'leaving a job unsolved opens the next one, without a dialog');

// ------------------------------------------------------------------ 0.4 SMALL DIFFERENCE: drift on a scalar
ok(await t.shown('drift') && await t.shown('error'), '0.4: DRIFT and the ERROR figure appear');
await page.keyboard.press('Alt+D');
await run();
st = await t.status();
ok(st.kind === 'bad' && /x = 40/.test(st.text), `the starter program fails on the large x (${st.text})`);
ok(await S(() => /\bd[3-5]\b/.test(document.querySelector('.vars [data-var="e"] .cell').className)), 'DRIFT colours the scalar e');
await page.hover('.vars [data-var="e"]');
ok(/unrounded run of your program/.test(await text('#tooltip')), 'the tooltip names the comparison: the unrounded run of your program');
await t.shot('25-fixture-drift-scalar-1366');
await t.solve();
await run();
ok(await accepted() && await count('.result-panel .fig:not([hidden])') === 1, '0.4: accepted, with the ERROR figure only');

// ------------------------------------------------------------------ Chapter 1: library, call line
await t.job('triangle');
ok(/Chapter 1/.test(await text('.notes .chapter-note')), '1.1: the chapter introduction is in the notes column');
await t.solve();
await run();
ok(await accepted(), '1.1: accepted');
await t.job('eliminate');
ok(/yours, from 1\.1/.test(await text('.jobcard .lib')), '1.3: the card lists backsolve as yours');
await page.click('.jobcard .lib .textlink');
ok(/library, read only/.test(await text('.tabs .tab.on')), 'clicking its name opens it read only');
await t.solve();
await S(() => { const s = window.__app.screen; for (let k = 0; k < 400 && s.run.vm.callStack().length < 2; k++) s.step(); });
await wait(150);
ok(await count('.callline:not([hidden]) button') === 2, 'inside backsolve: the call line shows where it was called from');
ok(/backsolve/.test(await text('.tabs .tab.on')), 'and the editor shows the library routine');
await t.shot('26-fixture-call-line-1366');
await page.click('.callline button:not(.on)');
ok(/in gauss/.test(await text('.vars .vhead') || '') || await count('.vars .var') > 0, 'clicking the caller shows its variables');
await run();
ok(await accepted(), '1.3: accepted');
ok(/gauss/.test(await text('.tabs .tab.on') || await text('.sigline')), 'after the run the editor is back on the job\'s own routine');

// ------------------------------------------------------------------ a field job with a Bureau routine; a large array
await S(async () => { (await import('./src/ui/store.js')).setSetting('showAllControls', true); });
await t.job('relax');
ok(/apply/.test(await text('.jobcard')) && /cannot be read/.test(await text('.jobcard')), '6.1: the card describes the Bureau routine');
ok(await count('.mem-wrap canvas') === 1, 'the field is drawn');
await t.solve();
await run('F6');
ok(await accepted(), '6.1: FAST is accepted');
await page.click('.result-panel .acts .btn.quiet');
await wait(200);
await t.shot('27-fixture-field-1366');
await t.shot('27-fixture-field-1920', BIG);
await page.setViewportSize(SMALL);
await t.job('big');
await wait(300);
ok(await t.shown('zoom'), 'a 256 × 256 array: the size buttons appear');
await t.solve();
const t0 = Date.now();
await run('F6');
ok(await accepted(), `the large job is accepted (${Date.now() - t0} ms)`);
await page.click('.result-panel .acts .btn.quiet');
await page.keyboard.press('Alt+D');
await wait(300);
await t.shot('28-fixture-large-array-1366');

// ------------------------------------------------------------------ board: skipped state; guided steps off
await S(async () => { (await import('./src/ui/store.js')).setSetting('showAllControls', false); });
await S(() => window.__app.openBoard());
await page.waitForSelector('.board');
await wait(200);
eq(await S(() => document.querySelector('[data-job="table"]').dataset.state), 'open', 'board: a job left unsolved is open, like every other');
ok(/Every job is open/.test(await text('.board-head .key') || '') && await count('.board [data-state="locked"]') === 0, 'board: says every job is open; none is locked');
await page.hover('[data-job="eliminate"]');
ok(await S(() => document.querySelector('[data-job="triangle"]').classList.contains('feeds')), 'board: pointing at ELIMINATE tints TRIANGLE');
await t.shot('29-fixture-board-1366');
await S(async () => { (await import('./src/ui/store.js')).setSetting('guidedSteps', false); });
await t.job('add');
ok(await count('.nbox.steps') === 0 && await count('.notes [data-tip]') === 0, 'Guided steps off: no steps and no tips');
ok(await count('.notes [data-syntax]') >= 1, 'syntax boxes stay');
ok(await S(async () => { const v = (await import('./src/ui/save-format.js')).VERSION; return localStorage.getItem(`machine-epsilon.save.v${v}`) === null && localStorage.getItem(`machine-epsilon.fixture-save.v${v}`) !== null; }), 'the test jobs keep their own save and leave the real one alone');

await t.done();
