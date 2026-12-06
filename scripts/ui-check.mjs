// UI check of the job screen (PLAN §2.3) on campaign jobs, in a real browser:
// - the title screen offers Start on a new save and Continue afterwards;
// - Run / Step / Reset only, disabled when they do not apply; no FAST, no speed, no status sentence;
// - Run accepts a correct program (figures, Next job); a wrong one names the failing test;
// - a breakpoint set in the gutter stops Run; Continue and Step go on from there; Reset clears;
// - Step on a fresh test stops before its first statement, then goes one statement at a time;
// - tests collapse to dots and expand to a list; variables show int / real;
// - the Try, Library and Tape tabs; hints opened survive a reload; slots keep separate programs;
// - the manual opens on F1 in three parts.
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
ok(await disabled('run') && await disabled('step') && await disabled('reset'), 'an empty program: all three disabled');
eq((await outcome()).text, '', 'and nothing written beside them');
const sol = await t.solution();
await t.program(sol.backsolve);
ok(!(await disabled('run')) && !(await disabled('step')) && await disabled('reset'), 'a program: Run and Step enabled, Reset not yet');
ok(await count('.tests .dots .dot') >= 3 && await count('.tests .tlist') === 0, 'tests are a row of dots, collapsed');
await page.click('.tests .thead'); await wait(100);
ok(await count('.tests .tlist li') === await count('.tests .dots .dot'), 'the Tests label opens the list');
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

// ---- breakpoints: gutter click, Run stops, Continue, Step, Reset
await t.program(sol.backsolve);
await page.click('.CodeMirror-linenumber:text-is("4")'); await wait(100);
ok(await count('.bp-marker') === 1, 'a click on a line number sets a breakpoint');
await run();
eq(await execLine(), 4, 'Run stops before the breakpoint line');
eq(await text('[data-act=run]'), 'Continue', 'Run reads Continue while paused');
eq((await outcome()).kind, 'paused', 'the outcome says where it paused');
ok(await count('.line-exec') === 1, 'the line is highlighted');
await page.click('[data-act=step]'); await wait(150);
ok(await execLine() !== 4 || await S(() => window.__app.screen.run.vm.steps) > 0, 'Step goes one statement on');
ok(await count('.tape tbody tr') > 0, 'Step writes the tape');
await page.click('.CodeMirror-linenumber:text-is("4")'); await wait(100);
ok(await count('.bp-marker') === 0, 'a second click clears it');
await run();
eq((await outcome()).kind, 'ok', 'Continue runs on to acceptance');
await page.click('[data-act=reset]'); await wait(150);
ok(await disabled('reset') && (await outcome()).text === '', 'Reset clears the run and the outcome');

// ---- Step on a fresh test
await page.click('.tests .dots .dot[data-test="1"]'); await wait(100);
await page.click('[data-act=step]'); await wait(150);
eq(await execLine(), 1, 'the first Step stops before the first statement of the selected test');
eq(await S(() => window.__app.screen.run.index), 1, 'of the selected test');
await page.click('[data-act=step]'); await wait(150);
ok(await execLine() !== null && await S(() => window.__app.screen.run.vm.steps) > 0, 'the next Step runs one statement');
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

// ---- the board
await page.click('[data-nav=jobs]'); await wait(300);
ok(await count('.chlist .ch') > 5 && await count('.chpane .jobs .job') > 0, 'the board: chapters on the left, jobs on the right');
await page.click('.chlist [data-chapter="2"]'); await wait(150);
await t.open('#board'); await wait(200);
eq(await S(() => document.querySelector('.chpane').dataset.chapter), '2', 'the board remembers the chapter');

await t.done();
