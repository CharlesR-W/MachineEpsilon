// UI check on the real campaign: a new player's first session, the fixes of ONBOARDING §6
// (Ready state, one status line, shortcuts that never type), settings, the skip-introduction
// profile, and save migration (local and from a file). Drives headless Chromium against a
// throwaway server started here. Exits non-zero on a failed expectation or a page error.
//   node scripts/ui-check.mjs [outDir]        (screenshots; default docs/rework/ui-shots)
import { start } from './ui-lib.mjs';

const t = await start({ outDir: process.argv[2] || 'docs/rework/ui-shots' });
const { page, ok, eq, S, wait } = t;
const BIG = { width: 1920, height: 1080 }, SMALL = { width: 1366, height: 768 };
const text = (sel) => page.evaluate((s) => { const el = document.querySelector(s); return el ? el.textContent : null; }, sel);
const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);
const editorText = () => S(() => window.__app.screen.editor.cm.getValue());
const jobId = () => S(() => (window.__app.screen.job ? window.__app.screen.job.id : null));
const fastRun = () => S(() => { window.__app.screen.speed = 9; });      // the animation at full speed
const menu = async (label) => { await page.click('.topbar [data-ui="menu"]'); await page.click(`.menu-pop button:has-text("${label}")`); await wait(150); };
const order = async () => S(async () => (await import('./src/ui/progress.js')).campaign.order);
// the save version and its storage key (save-format.js; API §6.15: version 3 since the order code changed)
let VERSION = null, KEY = null;      // read once the page is open
/** A draft from an old save is kept: as it was, or (version 3) behind '# ' under the notice line. */
const keptDraft = (text) => (VERSION >= 3 ? /^# Written in the old order code/.test(text) && text.split('\n').every((l) => !l.trim() || l.startsWith('#')) && /^# # my draft$/m.test(text) : text === '# my draft\n');

// ------------------------------------------------------------------ a fresh profile
await t.open('');
await t.clearSave();
await t.open('');
VERSION = await S(async () => (await import('./src/ui/save-format.js')).VERSION);
KEY = `machine-epsilon.save.v${VERSION}`;
ok(await count('.title-screen [data-title="start"]') === 1, 'title: Start is the main button');
ok(await count('.title-screen [data-title="skip"]') === 1 && await count('.title-screen [data-title="load"]') === 1, 'title: skip the introduction, load a saved game');
ok(await S(() => document.querySelector('.topbar').hidden), 'title: no top bar');
await t.shot('01-title-1366');
await t.shot('01-title-1920', BIG);
await page.setViewportSize(SMALL);

const ids = await order();
const first = ids[0];
await page.click('[data-title="start"]');
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
eq(await jobId(), first, 'Start opens the first job');
let st = await t.status();
ok(st.kind === 'ready' && /^Ready\./.test(st.text), `first job: the status line says Ready (${st.text})`);
ok(await count('.line-fault, .line-error, .err-widget, .status.bad') === 0, 'first job: nothing is marked as a fault before anything has run');
ok(await count('.result-panel:not([hidden])') === 0, 'first job: no result before a run');
ok(await count('.mem-panel .var, .mem-panel canvas') > 0, 'first job: memory shows the inputs');
ok(await count('.status') === 1, 'one status line');
await t.shot('02-first-job-ready-1366');
await t.shot('02-first-job-ready-1920', BIG);
await page.setViewportSize(SMALL);

// RUN on an empty routine says so, and judges nothing
await t.program('');
await page.keyboard.press('F5');
await wait(200);
st = await t.status();
ok(st.kind === 'bad' && /empty/.test(st.text), `RUN on an empty routine: "${st.text}"`);
ok(await count('.line-fault, .decklist li.fail') === 0, 'an empty routine is not a failed deck');

// shortcuts never type into the editor; plain keys do
await t.program('');
await page.click('.CodeMirror');
for (const chord of ['F6', 'F9', 'F10', 'Alt+V', 'Alt+D', 'Alt+L', 'Alt+ArrowDown', 'Alt+ArrowUp', 'Control+Shift+Enter', 'F1']) {
  await page.keyboard.press(chord);
  await wait(60);
  if (await count('.overlay')) await page.keyboard.press('Escape');
}
eq(await editorText(), '', 'shortcut chords leave the editor text alone');
const deckBefore = await S(() => window.__app.screen.deck);
await page.keyboard.type('1');
eq(await editorText(), '1', 'a plain key types into the editor');
eq(await S(() => window.__app.screen.deck), deckBefore, 'a plain key does not change the deck');

// a compile error is shown only when the player asks to run
await t.program('');
await page.click('.CodeMirror');
await page.keyboard.type('s = = 2', { delay: 20 });
ok(await count('.status.bad') === 0, 'compile error: not shown while typing');
await wait(900);
ok(await count('.status.bad, .err-widget, .line-error') === 0, 'compile error: not shown after a pause either');
await page.keyboard.press('F5');
await wait(150);
st = await t.status();
ok(st.kind === 'bad' && /[Ll]ine 1/.test(st.text), `compile error: shown on RUN, with its line (${st.text})`);
ok(await count('.decklist li.fail') === 0, 'RUN with a compile error runs nothing');
await t.shot('03-compile-error-1366');

// a wrong program: the deck fails, in words, and nothing is scored
const outName = await S(() => { const j = window.__app.screen.job; return j.routines[0].params.find((p) => p.kind === 'scalar' && p.mode === 'out')?.name; });
if (outName) {
  await t.program(`${outName} = 1\nreturn ${outName}\n`);
  await fastRun();
  await page.keyboard.press('Control+Enter');
  await t.idle();
  await wait(150);
  st = await t.status();
  ok(st.kind === 'bad' && /failed/.test(st.text), `a wrong program: "${st.text}"`);
  ok(!/e-\d|e\+\d|NaN|undefined/.test(st.text), 'the reason has no e-notation or NaN in it');
  ok(await count('.result-panel:not([hidden])') === 0, 'a failed check shows no result panel');
  ok(await S(() => !window.__app.screen.rec.slots[0].result), 'a failed check that stopped early records no score');
  await t.shot('04-failed-deck-1366');
}

// Esc stops a run; RUN resumes from the pause
await t.solve();
await S(() => { window.__app.screen.speed = 0; });
await page.keyboard.press('F5');
await wait(350);
eq(await text('.transport .btn.run'), 'STOPEsc', 'RUN reads STOP while running');
await page.keyboard.press('Escape');
await wait(150);
st = await t.status();
ok(await S(() => window.__app.screen.mode) === 'idle' && (st.kind === 'paused' || st.kind === 'ok'), `Esc stops the run (${st.kind}: ${st.text})`);

// the intended solution is accepted; the panel's main button is the next job
await fastRun();
await page.keyboard.press('F5');
await t.idle();
await wait(200);
ok(/ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || ''), 'the intended solution is accepted');
ok((await t.status()).kind === 'ok', 'the status line says Accepted');
eq(await count('.jobscreen .btn.primary, .topbar .btn.primary'), 1, 'one filled button on the screen');
await t.shot('05-accepted-1366');
await t.shot('05-accepted-1920', BIG);
await page.setViewportSize(SMALL);
ok(await count('.result-panel [data-next-job]') === 1, 'the result panel offers the next job');

// play on to PRODUCT through the Next job button
for (let guard = 0; guard < 6 && (await jobId()) !== 'product'; guard++) {
  if (!(await count('.result-panel:not([hidden]) [data-next-job]'))) {
    await t.solve(); await fastRun(); await page.keyboard.press('F5'); await t.idle(); await wait(200);
  }
  await page.click('.result-panel [data-next-job]');
  await wait(400);
}
eq(await jobId(), 'product', 'Next job leads to 0.2 PRODUCT');
ok(await t.shown('step') && await t.shown('tape'), 'PRODUCT: STEP and the tape are on screen');
ok(await count('.notes [data-unlock="step"]') === 1 && await count('.notes [data-unlock="tape"]') === 1, 'PRODUCT: their notes are under "New in this job"');
ok(await count('.coach:not([hidden])') === 1, 'PRODUCT: a coach mark points at the new control');
await t.shot('06-product-new-controls-1366');
await t.solve();
await page.keyboard.press('F10');
await page.keyboard.press('F10');
await page.keyboard.press('Control+Shift+Enter');
await wait(150);
st = await t.status();
ok(st.kind === 'paused' && /Paused before line/.test(st.text), `STEP: "${st.text}"`);
ok(await count('.line-exec') === 1, 'STEP: the next line is highlighted');
ok(await count('.tape tbody tr') > 0, 'STEP: the tape lists the operations');
ok(await count('.notes [data-unlock="step"]') === 0 && !(await S(() => window.__app.screen.coachUnlock === 'step')), 'using STEP retires its note and its outline');
await t.shot('07-product-stepping-1366');
await t.shot('07-product-stepping-1920', BIG);
await page.setViewportSize(SMALL);
await fastRun();
await page.keyboard.press('F5');
await t.idle();
await wait(200);
ok(/ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || ''), 'RUN from a pause finishes the deck and checks the others');

// ------------------------------------------------------------------ menu, keyboard, settings, theme
await menu('Keyboard');
ok(await count('.overlay table.keys tr') >= 3, 'Menu → Keyboard lists the shortcuts');
ok(!/FAST/.test(await text('.overlay table.keys')), 'Keyboard lists only the controls on screen');
await page.keyboard.press('Escape');
await menu('Settings');
await page.click('[data-setting="showAllControls"]');
await page.keyboard.press('Escape');
await wait(300);
ok(await t.shown('fast') && await t.shown('slots') && await t.shown('immediate'), 'Show all controls: FAST, slots and the immediate line appear');
await t.shot('08-all-controls-1366');
await menu('Settings');
await page.click('[data-setting="showAllControls"]');
await page.click('[data-theme-choice="dark"]');
eq(await S(() => document.documentElement.dataset.theme), 'dark', 'Settings: the dark theme applies at once');
await t.shot('09-settings-dark-1366');
await page.keyboard.press('Escape');
await wait(300);
ok(!(await t.shown('fast')) && !(await t.shown('slots')), 'Show all controls off: back to what has been reached');
await t.shot('10-product-dark-1366');
await t.shot('10-product-dark-1920', BIG);
await page.setViewportSize(SMALL);
await menu('Settings');
await page.click('[data-theme-choice="light"]');
await page.keyboard.press('Escape');
await page.keyboard.press('F1');
await wait(200);
ok(await count('.sheet.manual') === 1, 'F1 opens the manual');
ok(await count('.sheet.manual table.keys') === 1, 'the manual has the keyboard table');
await t.shot('11-manual-1366');
await page.keyboard.press('Escape');

// ------------------------------------------------------------------ the job board
await page.click('.topbar [data-ui="jobs"]');
await page.waitForSelector('.board');
await wait(200);
ok(await count('.board .jc.next') === 1, 'board: the job in hand is ringed');
ok(await count('.board .jobrow') === 1 && await count('.board .tilerow') >= 1 && await count('.board .teaser') === 0, 'board: the chapter in hand as cards, every other chapter as a row of tiles');
ok(await count('.board [data-state="locked"]') === 0 && /Every job is open/.test(await text('.board-head .key') || ''), 'board: no job is locked');
ok(await S(() => document.querySelector('.board-body').scrollWidth <= document.querySelector('.board-body').clientWidth), 'board: no sideways scrolling at 1366');
await page.hover('.board .jc.next');
ok(await count('.board .drawer:not([hidden]) h2') === 1, 'board: pointing at a job describes it below');
await t.shot('12-board-1366');
await t.shot('12-board-1920', BIG);
await page.setViewportSize(SMALL);
await t.open('');
ok(await count('[data-title="continue"]') === 1 && await count('[data-title="start"]') === 0, 'title, returning player: Continue');
await t.shot('13-title-returning-1366');
await page.click('[data-title="continue"]');
await wait(400);
ok((await jobId()) !== null || await count('.board') === 1, 'Continue opens a job or the board');

// save to a file
await S(() => window.__app.openBoard());
await wait(200);
const [download] = await Promise.all([page.waitForEvent('download'), menu('Save to file')]);
const saved = JSON.parse(await (await import('node:fs/promises')).readFile(await download.path(), 'utf8'));
ok(saved.version === VERSION && saved.jobs.product && saved.jobs.product.solved, `Save to file writes a version-${VERSION} save`);

// ------------------------------------------------------------------ skip the introduction
await t.clearSave();
await t.open('');
await page.click('[data-title="skip"]');
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
eq(await jobId(), ids.includes('total') ? 'total' : first, 'Skip the introduction opens 0.1 TOTAL');
ok(await t.shown('fast') && await t.shown('step') && await t.shown('slots') && await t.shown('drift') && await t.shown('immediate'), 'skip: the full console is shown');
ok(await count('.nbox.steps') === 0 && await count('.notes [data-unlock]') === 0 && await count('.coach:not([hidden])') === 0, 'skip: no steps, no unlock notes, no coach mark');
ok(await S(async () => { const st = await import('./src/ui/store.js'); return !st.jobRec('add').solved; }), 'skip: nothing is marked as solved');
await t.shot('14-skip-intro-full-console-1366');
await t.shot('14-skip-intro-full-console-1920', BIG);
await page.setViewportSize(SMALL);

// ------------------------------------------------------------------ migration of a version-1 save
const v1 = await S(async () => {
  const P = await import('./src/ui/progress.js');
  const sol = (id) => { const j = P.campaign.byId.get(id); return { ...j.solutions.intended.sources }; };
  const slot = (sources = null, result = null) => ({ sources, result });
  const res = { passed: true, time: 61, size: 3, error: 0.1, hash: 'h', libVersions: {}, memos: 0, at: 1 };
  const acc = { slot: 0, time: 61, size: 3, error: 0.1, libVersions: {}, at: 1 };
  const done = (id) => ({ slot: 0, slots: [slot(sol(id), res), slot(), slot()], memos: [0], solved: true, skipped: false, accepted: acc });
  const lowerJob = P.campaign.byId.get('lower');
  const draft = { [lowerJob.routines[0].name]: '# my draft\n' };
  const jobs = {};
  for (const id of ['total', 'product', 'table', 'small-difference', 'triangle']) jobs[id] = done(id);
  jobs.lower = { slot: 0, slots: [slot(draft), slot(), slot()], memos: [], solved: false, skipped: false };
  const library = {};
  for (const id of ['product', 'triangle']) library[id] = { sources: sol(id), slot: 0, version: 1, from: 'player', at: 1, figures: null };
  return JSON.stringify({ version: 1, settings: { sound: false, speed: 9, view: 'drift' }, seen: { chapters: [0, 1] }, last: 'lower', library, jobs });
});
// (a) found in this browser
await t.clearSave();
await S((s) => localStorage.setItem('machine-epsilon.save.v1', s), v1);
await t.open('');
ok(await count('[data-title="continue"]') === 1, 'version-1 save in the browser: the title offers Continue');
await page.click('[data-title="continue"]');
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
eq(await jobId(), 'lower', 'migrated save: Continue goes to the job in hand');
ok(keptDraft(await editorText()), `migrated save: the draft is kept (${JSON.stringify(await editorText())})`);
ok(await t.shown('fast') && await t.shown('step') && await t.shown('drift'), 'migrated save: the controls reached so far are shown');
ok(await count('.notes [data-unlock]') === 0, 'migrated save: no flood of "new" notes');
const mig = await S((k) => ({ v1: localStorage.getItem('machine-epsilon.save.v1') !== null, cur: JSON.parse(localStorage.getItem(k)) }), KEY);
ok(mig.v1 && mig.cur && mig.cur.version === VERSION, `migrated save: written as version ${VERSION}, the old save left in place`);
if (ids.includes('add')) ok(mig.cur.jobs.add && mig.cur.jobs.add.solved, 'migrated save: 0.0 ADD counts as done');
ok(mig.cur.jobs.product.accepted.stale === true, 'migrated save: PRODUCT is marked for checking again');
await S(() => window.__app.openBoard());
await page.waitForSelector('.board');
await wait(200);
// from version 3 a job accepted on the old order code is marked as such (API §6.15); before, "check again"
const marked = VERSION >= 3 ? ['oldCode', /Old code/] : ['stale', /Check again/i];
eq(await S(() => document.querySelector('[data-job="product"]').dataset.state), marked[0], `board: PRODUCT is marked ${marked[0]}`);
ok(marked[1].test(await text('.board-head .key') || ''), 'board: the legend explains it once it occurs');
await t.shot('15-migrated-board-1366');
// (b) loaded from a file
await t.clearSave();
await t.open('');
let [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-title="load"]')]);
await chooser.setFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"version": 7}') });
await wait(300);
ok(/could not be loaded/.test(await text('.toast') || '') && await count('.title-screen') === 1, 'a broken save file is refused with a reason');
[chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-title="load"]')]);
await chooser.setFiles({ name: 'old-save.json', mimeType: 'application/json', buffer: Buffer.from(v1) });
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
eq(await jobId(), 'lower', 'version-1 file: loading it opens the job in hand');
ok(keptDraft(await editorText()), 'version-1 file: the draft is kept');
ok(await t.shown('fast') && await count('.notes [data-unlock]') === 0, 'version-1 file: controls reached, no "new" notes');

// reset from the board: back to a fresh title screen
await S(() => window.__app.openBoard());
await page.waitForSelector('.board');
await menu('Settings');
await page.click('[data-reset]');
await page.click('.overlay [data-confirm]');
await wait(400);
ok(await count('.title-screen [data-title="start"]') === 1, 'Reset progress returns to the title screen with Start');

await t.done();
