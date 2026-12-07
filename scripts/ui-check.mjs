// UI check of the job screen (PLAN §2.3) on campaign jobs, in a real browser:
// - the title screen offers Start on a new save and Continue afterwards;
// - Run / Step / Reset only; Run and Step always apply to the selected test, Reset only when there is
//   something to reset; no FAST, no speed, no status sentence; an empty program runs and fails;
// - Run accepts a correct program (figures, Next job); a wrong one names the failing test;
// - a breakpoint set in the gutter stops Run, with the test's earlier operations on the tape;
//   Continue and Step go on from there; Reset clears; Try works on a finished run;
// - a fresh test previews its first statement, and Step executes it;
// - tests collapse to dots and expand to a list with each test's cycle limit; variables show int / real;
// - the Try, Library and Tape tabs; hints opened survive a reload; slots keep separate programs;
// - the manual opens on F1 in three parts; a clicked tab gets no focus ring back when it closes.
//   node scripts/ui-check.mjs
import { start } from './ui-lib.mjs';

const t = await start();
const { page, ok, eq, S, wait } = t;
const text = (sel) => page.evaluate((s) => { const el = document.querySelector(s); return el ? el.textContent.trim() : null; }, sel);
const count = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((el) => el.getClientRects().length).length, sel);
const disabled = (act) => page.evaluate((a) => document.querySelector(`[data-act="${a}"]`).disabled, act);
const outcome = () => page.evaluate(() => { const el = document.querySelector('.outcome'); return { kind: el.className.replace('outcome', '').trim(), text: el.textContent.trim() }; });
const execLine = () => S(() => { const s = window.__app.screen, r = s.run; return s.paused ? r.vm.position().line : null; });
const run = async () => { await page.click('[data-act=run]'); await wait(60); await t.idle(); await wait(150); };

// ---- title
await t.open(); await t.clearSave(); await t.open();
ok(await count('[data-title=start]') === 1, 'a new save: the title offers Start');
ok(!/skip/i.test(await text('.title-card')), 'no "skip the introduction"');
ok((await text('.title-card p')).split(/(?<=\.)\s/).length <= 2, 'the title says at most two sentences');
await page.click('[data-title=start]'); await wait(300);
eq(await S(() => window.__app.screen.job && window.__app.screen.job.id), 'add', 'Start opens the first job');

// ---- a fresh job
await t.job('triangle');
eq(await page.evaluate(() => [...document.querySelectorAll('.transport .btn')].map((b) => b.textContent)), ['Run', 'Step', 'Reset'], 'three buttons: Run, Step, Reset');
ok(await count('.speed, [data-act=fast], .status, .coach, .notes') === 0, 'no FAST, no speed slider, no status sentence, no coach marks or notes');
await t.program('');
ok(!(await disabled('run')) && !(await disabled('step')) && await disabled('reset'), 'an empty program: Run and Step enabled, Reset not');
eq((await outcome()).text, '', 'and nothing written beside them');
await run();
eq((await outcome()).kind, 'fail', 'Run on an empty program shows why it fails where failures are shown');
const sol = await t.solution();
await t.program(sol.backsolve);
ok(!(await disabled('run')) && !(await disabled('step')) && await disabled('reset'), 'a program: Run and Step enabled, Reset not yet');
ok(await count('.tests .dots .dot') >= 3 && await count('.tests .tlist') === 0, 'tests are a row of dots, collapsed');
await page.click('.tests .thead'); await wait(100);
ok(await count('.tests .tlist li') === await count('.tests .dots .dot'), 'the Tests label opens the list');
eq(await count('.tests .tlist .lim'), await count('.tests .tlist li'), "each test shows its cycle limit");
await page.click('.tests .thead'); await wait(100);

// ---- Run: accepted
await run();
let o = await outcome();
eq(o.kind, 'ok', 'Run accepts the intended program');
ok(await count('[data-next-job]') === 1, 'with a Next job button');
ok(!/—/.test(await text('.tfigs')), 'time, size and error are shown in the top bar');
eq(await count('.tests .dot.pass'), await count('.tests .dots .dot'), 'every test passes');
ok(!(await disabled('reset')), 'Reset now applies');

// ---- Run: a failing test
await t.program((await S(() => window.__app.screen.job.solutions['top down'].sources.backsolve)));
await run();
o = await outcome();
eq(o.kind, 'fail', 'a wrong program is not accepted');
ok(/^✕\s*test \d+/.test(o.text), `the outcome names the failing test: "${o.text}"`);
ok(await count('.tests .dots .dot.fail') === 1, 'its dot is marked');
ok(await S(() => !!window.__app.screen.run && window.__app.screen.run.finished), 'its memory stays shown');
await page.click('[data-lower=try]'); await wait(100);
await page.fill('.immediate input', 'b[0] + 1'); await page.keyboard.press('Enter'); await wait(150);
ok(/= -?\d/.test(await page.evaluate(() => [...document.querySelectorAll('.try-log div')].pop().textContent)), 'Try works on the end state of the failed test');
await page.click('[data-lower=tape]'); await wait(100);

// ---- breakpoints: gutter click, Run stops, Continue, Step, Reset
await t.program(sol.backsolve);
await page.click('.CodeMirror-linenumber:text-is("5")'); await wait(100);
ok(await count('.bp-marker') === 1, 'a click on a line number sets a breakpoint');
await run();
eq(await execLine(), 5, 'Run stops before the breakpoint line');
eq(await text('[data-act=run]'), 'Continue', 'Run reads Continue while paused');
eq((await outcome()).kind, 'paused', 'the outcome says where it paused');
ok(await count('.tape tbody tr') > 0, 'the tape keeps the earlier operations of the test, though the last statement did no arithmetic');
ok(await count('.line-exec') === 1, 'the line is highlighted');
await page.click('[data-act=step]'); await wait(150);
ok(await execLine() !== 5 || await S(() => window.__app.screen.run.vm.steps) > 0, 'Step goes one statement on');
ok(await count('.tape tbody tr') > 0, 'Step writes the tape');
await page.click('.CodeMirror-linenumber:text-is("5")'); await wait(100);
ok(await count('.bp-marker') === 0, 'a second click clears it');
await run();
eq((await outcome()).kind, 'ok', 'Continue runs on to acceptance');
await page.click('[data-act=reset]'); await wait(150);
ok(await disabled('reset') && (await outcome()).text === '', 'Reset clears the run and the outcome');

// ---- Step on a fresh test
await page.click('.CodeMirror-linenumber:text-is("1")');
await run();
eq((await outcome()).kind, 'paused', 'the first test pauses at its first line');
await page.click('.tests .dots .dot[data-test="1"]'); await wait(100);
eq((await outcome()).text, '', 'selecting another test clears the paused outcome');
eq(await text('[data-act=run]'), 'Run', 'the selected test starts fresh');
eq(await S(() => window.__app.screen.run.index), 1, 'memory shows the selected test');
eq(await execLine(), 1, 'its first statement is ready before Step');
eq(await S(() => window.__app.screen.run.statements), 0, 'previewing a fresh test executes no statements');
ok(await count('.line-exec') === 1 && await count('.CodeMirror .tok-wr') > 0, 'the first line and its access preview are highlighted');
await page.click('.CodeMirror-linenumber:text-is("1")');
await page.click('[data-act=step]'); await wait(150);
eq(await S(() => window.__app.screen.run.statements), 1, 'the first Step executes one statement');
const types = await page.evaluate(() => [...document.querySelectorAll('.vars .var small')].map((el) => el.textContent));
ok(types.length > 0 && types.every((x) => x === 'int' || x === 'real' || x === ''), `variables show int or real (${types.join(' ')})`);

// ---- tabs under memory
await page.click('[data-lower=try]'); await wait(100);
await page.fill('.immediate input', 'n + 1'); await page.keyboard.press('Enter'); await wait(150);
ok(/= \d+/.test(await text('.try-log')), 'Try evaluates an expression in the paused test');
await page.click('[data-lower=lib]'); await wait(100);
ok(await count('.lib-list .lrow') >= 5, 'the Library tab lists what can be called');
await page.click('[data-lower=tape]'); await wait(100);
ok(await count('.tape-scroll:not([hidden])') === 1, 'Tape is a tab again');

// ---- hints persist; slots are separate
const hint = await count('[data-hint]');
if (hint) {
  await page.click('[data-hint]'); await wait(100);
  ok(await count('.hints .hint') === 1, 'a hint opens');
  await t.open('#job/triangle'); await wait(200);
  ok(await count('.hints .hint') === 1, 'and stays open after a reload');
}
await page.click('.slots [data-slot="B"]'); await wait(200);
ok(!(await S(() => window.__app.screen.editor.cm.getValue())).includes('U[i, i]'), 'slot B has its own program');
await page.click('.slots [data-slot="A"]'); await wait(200);
ok((await S(() => window.__app.screen.editor.cm.getValue())).includes('U[i, i]'), 'slot A keeps the accepted one');

// ---- manual
await page.keyboard.press('F1'); await wait(250);
eq(await page.evaluate(() => [...document.querySelectorAll('.manual .toc a')].map((a) => a.textContent.replace(/^\d+/, ''))), ['The machine', 'Python on this machine', 'Rules and scoring'], 'the manual has three parts');
ok(await count('.manual table.keys') === 1, 'and the keys');
await page.keyboard.press('Escape'); await wait(150);
ok(await count('.manual') === 0, 'Esc closes it');
await page.click('[data-lower=lib]'); await wait(100);
for (let k = 0; k < 2; k++) { await page.keyboard.press('F1'); await wait(250); await page.keyboard.press('Escape'); await wait(150); }
ok(await S(() => { const a = document.activeElement; return a && a.dataset.lower === 'lib' && getComputedStyle(a).outlineStyle === 'none'; }), 'a clicked tab gets focus back without a ring, however often the manual opens');

// ---- the board
await page.click('[data-nav=jobs]'); await wait(300);
ok(await count('.chlist .ch') > 5 && await count('.chpane .jobs .job') > 0, 'the board: chapters on the left, jobs on the right');
await page.click('.chlist [data-chapter="2"]'); await wait(150);
await t.open('#board'); await wait(200);
eq(await S(() => document.querySelector('.chpane').dataset.chapter), '2', 'the board remembers the chapter');

// ---- a long statement can span many frames while continuing a stepped test
await t.job('small-difference');
await t.program('return x');
ok(await count('.line-exec') === 1, 'a sole final return is highlighted even though its size is zero');
await t.program('a = x + 1.0\ne = sum(0 for i in range(1500000))\nreturn e');
await page.click('.CodeMirror-linenumber:text-is("2")');
await page.click('.CodeMirror-linenumber:text-is("3")');
await page.click('[data-act=step]');
eq(await execLine(), 2, 'Step reaches the long statement');
ok(await count('.tape tbody tr') > 0, 'the first Step writes the real addition to the tape');
await run();
eq(await execLine(), 3, 'Continue passes the breakpoint once and runs the entire reduction to the next breakpoint');
eq(await S(() => window.__app.screen.run.statements), 2, 'each statement was executed once');
await page.click('.tests .dots .dot[data-test="1"]');
eq((await outcome()).text, '', 'switching tests also clears the outcome of a stepped run');

// Hold the save lock until both tabs have queued an edit from the same revision.
await t.job('triangle');
const other = await t.ctx.newPage();
other.on('pageerror', (e) => t.errors.push(e.message));
await other.goto(t.base + 'index.html#job/triangle');
await other.waitForFunction(() => window.__app?.screen?.editor);
const saveKey = 'machine-epsilon.save.v4';
const flush = (tab) => tab.evaluate(async () => (await import('./src/ui/store.js')).flush());
await Promise.all([flush(page), flush(other)]);
async function holdSaveLock() {
  await page.evaluate((key) => new Promise((ready) => {
    navigator.locks.request(key, () => new Promise((release) => {
      window.releaseSaveLock = release;
      ready();
    }));
  }), saveKey);
}
await holdSaveLock();
const edits = [page, other].map((tab, slot) => tab.evaluate(async (slot) => {
  const store = await import('./src/ui/store.js');
  window.__app.screen.setSlot(slot);
  window.__app.screen.editor.cm.setValue('x = ' + (slot + 1));
  await store.flush();
}, slot));
await page.waitForFunction(async (key) => (await navigator.locks.query()).pending.filter(l => l.name === key).length >= 2, saveKey);
await page.evaluate(() => window.releaseSaveLock());
await Promise.all(edits);
eq(await S((key) => JSON.parse(localStorage.getItem(key)).jobs.triangle.slots.slice(0, 2).map(s => s.sources.backsolve), saveKey),
  ['x = 1', 'x = 2'], 'both TRIANGLE slots survive simultaneous saves in two tabs');
await t.job('add');
await t.program('a = 1\nb = 2');
await flush(page);
await other.goto(t.base + 'index.html#job/add');
await other.waitForFunction(() => window.__app?.screen?.editor?.cm.getValue() === 'a = 1\nb = 2');
await other.evaluate(() => window.__app.screen.editor.cm.replaceRange('3', { line: 0, ch: 4 }, { line: 0, ch: 5 }));
await flush(other);
await page.waitForFunction(() => window.__app.screen.editor.cm.getValue() === 'a = 3\nb = 2');
await S(() => window.__app.screen.editor.cm.replaceRange('4', { line: 1, ch: 4 }, { line: 1, ch: 5 }));
await flush(page);
eq(await S((key) => JSON.parse(localStorage.getItem(key)).jobs.add.slots[0].sources.add, saveKey),
  'a = 3\nb = 4', 'editing line two in a clean tab keeps the change from the other tab on line one');

await other.waitForFunction(() => window.__app.screen.editor.cm.getValue() === 'a = 3\nb = 4');
await holdSaveLock();
await other.evaluate(() => window.__app.screen.editor.cm.setValue('a = 5'));
const first = flush(other);
await page.waitForFunction(async (key) => (await navigator.locks.query()).pending.some(l => l.name === key), saveKey);
await S(() => window.__app.screen.editor.cm.setValue('a = 6'));
const second = flush(page);
await page.evaluate(() => window.releaseSaveLock());
await Promise.all([first, second]);
const conflict = await S(() => window.__app.screen.editor.cm.getValue());
ok(conflict.startsWith('a = 6\n') && conflict.endsWith('# a = 5'), 'the diverged editor keeps both versions');
eq(await S((key) => JSON.parse(localStorage.getItem(key)).jobs.add.slots[0].sources.add, saveKey), conflict,
  'the recovery comments survive on disk');
ok(await page.getByText(/Both tabs edited ADD slot A/).isVisible(), 'the editor says where to find the other version');
await other.close();

// Fill the origin exactly. The compact v3 fits but its normalized v4 needs more room.
const legacyKey = 'machine-epsilon.demo-save.v3';
const currentKey = 'machine-epsilon.demo-save.v4';
const legacy = JSON.stringify({ version: 3, jobs: { triangle: { slots: [{ sources: { backsolve: 'x = 0' } }, {}, {}] } } });
const setup = t.base + 'quota-setup';
await page.route(setup, route => route.fulfill({ contentType: 'text/html', body: '<link rel="icon" href="data:,">' }));
async function fillQuota(key, raw = null) {
  await page.goto(setup);
  await S(([key, raw]) => {
    localStorage.clear();
    if (raw !== null) localStorage.setItem(key, raw);
    const fill = raw === null ? key : 'padding';
    let low = 0, high = 8 * 1024 * 1024;
    while (high - low > 1) {
      const n = Math.floor((low + high) / 2);
      try { localStorage.setItem(fill, '!'.repeat(n)); low = n; }
      catch (error) { if (error.name !== 'QuotaExceededError') throw error; high = n; }
    }
  }, [key, raw]);
}
await fillQuota(legacyKey, legacy);
const peer = await t.ctx.newPage();
peer.on('pageerror', (e) => t.errors.push(e.message));
await t.open('', { demo: true });
await peer.goto(t.base + 'index.html?demo');
await peer.locator('.save-notice').waitFor();
ok(await page.locator('.save-notice').isVisible() && await S(key => !localStorage.getItem(key), currentKey),
  'both tabs keep the v3 save when migration runs out of space');
await peer.evaluate(async () => {
  localStorage.removeItem('padding');
  const store = await import('./src/ui/store.js');
  store.setSlotSource('triangle', 0, 'backsolve', 'x = 1');
  await store.flush();
});
await S(async () => {
  const store = await import('./src/ui/store.js');
  store.setSlotSource('add', 0, 'add', 'a = 2');
  await store.flush();
});
eq(await S(key => {
  const { jobs } = JSON.parse(localStorage.getItem(key));
  return [jobs.triangle.slots[0].sources.backsolve, jobs.add.slots[0].sources.add];
}, currentKey), ['x = 1', 'a = 2'], 'retrying the migration keeps the other tab’s TRIANGLE edit and the local ADD edit');
await peer.close();

// An unreadable v3 occupies the whole quota. Test both recovery actions through their UI.
for (const action of ['import', 'erase']) {
  await fillQuota(legacyKey);
  await t.open('', { demo: true });
  const warning = page.locator('.save-notice');
  ok(await warning.isVisible(), `${action}: the unreadable save shows a warning`);
  const [download] = await Promise.all([page.waitForEvent('download'), warning.getByText('Export save').click()]);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  await S(() => window.__app.showSettings());
  if (action === 'import') {
    const importFile = async (buffer) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByText('Load from file…').click()]);
      await chooser.setFiles({ name: 'save.json', mimeType: 'application/json', buffer });
    };
    const large = JSON.parse(Buffer.concat(chunks));
    large.last = 'x'.repeat(6 * 1024 * 1024);
    await importFile(Buffer.from(JSON.stringify(large)));
    await page.getByText('Could not save that file in this browser.', { exact: true }).waitFor();
    ok(await S(([old, key]) => localStorage.getItem(old)?.length > 5_000_000 && localStorage.getItem(key) === null,
      [legacyKey, currentKey]), 'a failed import reports failure and restores the unreadable save');
    await importFile(Buffer.concat(chunks));
    await page.getByText('Save loaded.', { exact: true }).waitFor();
  } else {
    await page.click('[data-reset]');
    await page.getByText('Erase everything', { exact: true }).click();
    await page.getByText('Progress erased.', { exact: true }).waitFor();
  }
  ok(await S(([old, key]) => localStorage.getItem(old) === null && JSON.parse(localStorage.getItem(key))?.version === 4,
    [legacyKey, currentKey]), `${action}: the reported success persisted v4 and reclaimed the full v3 key`);
}

await t.done();
