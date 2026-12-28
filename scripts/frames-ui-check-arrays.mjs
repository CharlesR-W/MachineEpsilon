// UI check of the arrays view of the Frames job screen (src/ui/frames/arrays.js), in a real browser.
// Each job's reference is stored in its slot, the job opened and the run stepped to a stop that shows:
// 1 new block shapes: TAKINGS (a block inside a block: two groups in the "where" strip), SPECTRUM (pairs
//   of rows: both rows cut and named), ROOT (repeat until: a pass number and no dots);
// 2 what memory holds: STANDING ORDER (row markers counted from 1), HALF (only the kept half),
//   SPAN (a hidden matrix is a closed box), RELAX (sparse map, unwritten working space), RESIDUE (wide tape);
// 3 step into a call: ONE-WAY FLOW opens arnoldi and backs out; a supplied program says it cannot be opened;
// 4 a faulting step is a stop: a fault inside an inner block (TAKINGS), a runaway (ROOT);
// 5 arrow keys step only while focus is inside the arrays view;
// 6 no long task over 100 ms while stepping RELAX and ONE-WAY FLOW, opening arnoldi and seeking to its last stop; 1366 and 390 px, light and dark;
// 7 the step bar open and empty never overrides the replay (TRIANGLE, RELAX as a player met it); a head edited with it open redraws at once;
// 8 every job opens neutral on a fresh save; a half-written TURN or ROOT is "not finished", not a failed run.
// 9 a pick dragged and let go in the gap between two cells, or a little outside the array, takes the nearest cell.
//   CHROMIUM=/usr/bin/google-chrome node scripts/frames-ui-check-arrays.mjs
//   SHOTS=/data/tmp/machine-epsilon-ui  also saves p2b-*.png there
import { join } from 'node:path';
import { open } from './frames-ui-lib.mjs';
import { frameJob, referenceOf, paletteOf, PUBLISHED } from '../src/ui/frames-adapter.js';

const { t, page, ok, eq, S, M, count, text, settle, fresh, leave, setStored, theme, sideways, typeStep, runAll } = await open();
const SHOTS = process.env.SHOTS || '';
const AV = '.fr-arrays';

/** Store `prog` (the reference by default) in slot 0 of `id`, open the job and wait for the arrays to be drawn. */
async function load(id, prog = null) {
  await setStored(id, 0, prog || referenceOf(frameJob(id)));
  await fresh(`#job/${id}`);
  await page.waitForFunction(() => { const a = window.__app.screen?.arrays; return a && a.ready && a.view && a.drawnI !== null && a.drawnI === a.target; }, null, { timeout: 60000 });
  await settle(200);
}
/** Show stop i and wait until it is drawn. */
async function go(i) {
  await S((x) => window.__app.screen.arrays.show(x), i);
  await page.waitForFunction((x) => window.__app.screen.arrays.drawnI === x, i, { timeout: 30000 });
  await settle(120);
}
/** The first stop (from `from`, at most `max` looked at) whose record passes `test` (source of (rec, frame) => bool). */
const findStop = (test, from = 0, max = 400) => S(async ([src, a, m]) => {
  const v = window.__app.screen.arrays.view, fn = (0, eval)(`(${src})`);
  for (let i = a; i < Math.min(v.count, a + m); i++) { const f = await v.frame(i); if (f?.rec && fn(f.rec, f)) return i; }
  return -1;
}, [test.toString(), from, max]);
const where = () => text(`${AV} [data-fa="where"]`);
const gloss = () => text(`${AV} [data-fa="gloss"]`);
async function shot(name) { if (SHOTS) await page.screenshot({ path: join(SHOTS, `p2b-${name}.png`) }); }
async function arraysShot(name) { if (SHOTS) await page.locator(AV).screenshot({ path: join(SHOTS, `p2b-${name}.png`) }); }

await page.setViewportSize({ width: 1366, height: 900 });
await fresh('#board'); await settle(200);   // a page of the game's origin, for the store

// ---- 1. block shapes
await load('takings');
let i = await findStop((r) => !!r.inner && r.inner.pass >= 1);
ok(i >= 0, `TAKINGS: a stop inside the inner block, past its first position (stop ${i})`);
await go(i);
const tkAt = await S(() => { const r = window.__app.screen.arrays.frame.rec; return [r.pos, r.inner.pass]; });
eq(await count(`${AV} .fa-lv`), 2, 'TAKINGS: the "where" strip has two groups, outer and inner');
eq(await S(() => [...document.querySelectorAll('.fr-arrays .fa-lv')].map((g) => +g.querySelector('.fa-dot.on')?.dataset.pos)), tkAt, `both positions are marked: "${await where()}"`);
const vw = [await count(`${AV} .fa-c.here[data-a="v"]`), await count(`${AV} .fa-c.here[data-a="w"]`)];
eq(vw, [1, 1], 'v and w are each cut at their own loop (one plate each)');
await arraysShot('takings-nested');
// a click on an inner dot goes to that inner position in the same outer pass
await page.click(`${AV} .fa-lv[data-lv="1"] .fa-dot[data-pos="0"]`); await settle(300);
eq(await S(() => { const r = window.__app.screen.arrays.frame.rec; return [r.pos, r.inner?.pass]; }), [tkAt[0], 0], 'a click on inner dot 1 goes to inner position 1 of the same outer pass');

await load('spectrum');
i = await findStop((r) => Object.values(r.cuts || {}).some((c) => c.mode === 'pairs' && c.k2 !== c.k && c.k > 0));
ok(i >= 0, `SPECTRUM: a stop in the loop over pairs of rows (stop ${i})`);
await go(i);
const pairCut = await S(() => Object.entries(window.__app.screen.arrays.frame.rec.cuts).find(([, c]) => c.mode === 'pairs'));
const here = await S((n) => [...document.querySelectorAll(`.fr-arrays .fa-c.here[data-a="${n}"]`)].map((c) => c.dataset.part), pairCut[0]);
ok(here.includes('here') && here.includes('there') && here.includes('cross'), `${pairCut[0]}: here, there and cross are plates (${[...new Set(here)]})`);
ok(new RegExp(`row ${pairCut[1].k + 1} · there: row ${pairCut[1].k2 + 1}`).test(await text(`${AV} .fa-arr[data-a="${pairCut[0]}"] .fa-anote`) || ''), `both rows are named: "${await text(`${AV} .fa-arr[data-a="${pairCut[0]}"] .fa-anote`)}"`);
ok(/rows \d+ and \d+ · pair \d+ of \d+/.test(await where() || ''), `the strip says the pair: "${await where()}"`);
await arraysShot('spectrum-pairs');

await load('root');
i = await findStop((r) => r.b === 1 || r.b === 2);
ok(i >= 0, `ROOT: a stop in a repeat-until block (stop ${i})`);
await go(Math.max(0, i));
const w = await where();
ok(/until/.test(w) && /pass \d+/.test(w) && !/ of /.test(w) && await count(`${AV} .fa-dot`) === 0, `ROOT: repeat until shows a pass, no count, no dots: "${w}"`);

// ---- 2. what memory holds
await load('standing-order');
i = await findStop((r) => (r.changes || []).some((c) => c.kind === 'mark' || c.kind === 'cell') && r.routine === 'lufactor' && r.pos >= 1);
await go(Math.max(0, i));
const marks = await S(() => [...document.querySelectorAll('.fr-arrays .fa-c.mk')].map((c) => c.textContent));
ok(marks.length > 0 && marks.every((x) => x === '' || /^\d+$/.test(x)) && !marks.includes('0'), `STANDING ORDER: row markers counted from 1 (${marks.join(' ')})`);
await arraysShot('standing-markers');

await load('half');
i = await findStop((r) => (r.writes || []).some((x) => x.half));
await go(Math.max(0, i));
const mir = await count(`${AV} .fa-c.mirror`);
ok(mir > 0, `HALF: the half not kept is drawn blank (${mir} cells)`);
eq(await S(() => [...document.querySelectorAll('.fr-arrays .fa-c.mirror')].filter((c) => c.textContent.trim() || c.matches('.wr, .rd')).length), 0, 'no number, read or write mark on the half not kept');
ok(/symmetric: only the (lower|upper) half is kept/.test(await text(`${AV} .fa-anote`) || '' + (await S(() => [...document.querySelectorAll('.fr-arrays .fa-anote')].map((x) => x.textContent).join(' ')))), 'the note says which half is kept');
await arraysShot('half');

await load('span');
await go(1);
const box = await text(`${AV} .fa-box`);
ok(/hidden: it can only be multiplied by a column/.test(box || '') && /\d+ × \d+/.test(box), `SPAN: the hidden matrix is a closed box: "${box}"`);
eq(await S(() => document.querySelectorAll('.fr-arrays .fa-box .fa-c, .fr-arrays .fa-box canvas').length), 0, 'and shows no entries');
i = await findStop((r) => (r.reads || []).some((x) => x.arr === 'A'));
if (i >= 0) { await go(i); ok(await count(`${AV} .fa-box.rd`) === 1, 'a step that multiplies by it outlines the box'); }
await arraysShot('span-hidden');

await load('relax');
await go(-1);
const relaxKey = await text(`${AV} [data-fa="mapkey"]`);
ok(/not stored: always zero/.test(relaxKey || ''), `RELAX: the map key names the entries a sparse matrix does not store: "${relaxKey}"`);
ok(/not written yet/.test(relaxKey || '') || /not written yet/.test(await text(`${AV} [data-fa="readout"]`) || ''), 'and unwritten working space');
await arraysShot('relax-sparse');
// stepping RELAX: no long task
await S(() => { window.__long.length = 0; });
await page.locator(AV).focus();
for (let k = 0; k < 25; k++) { await page.keyboard.press('ArrowRight'); await settle(40); }
await settle(400);
let long = await S(() => window.__long.filter((x) => x.dur > 100).map((x) => x.dur));
eq(long, [], 'RELAX: no long task over 100 ms while stepping 25 stops');

await load('residue');
await page.click(`${AV} [data-fa="tape-toggle"]`); await settle(150);
i = await S(async () => { const v = window.__app.screen.arrays.view; for (let k = 0; k < Math.min(v.count, 200); k++) { const t = await v.tapeOf(k, 60); if (t.entries.some((e) => e.wide)) return k; } return -1; });
ok(i >= 0, `RESIDUE: a step worked out with twice the digits (stop ${i})`);
if (i >= 0) {
  await go(i); await settle(300);
  ok(await count(`${AV} .fa-tape li.wide .fa-wide`) > 0, `the tape says so on the line: "${await text(`${AV} .fa-tape li.wide`)}"`);
}

// ---- 3. step into a call
await load('one-way-flow');
await go(0); await settle(500);
await page.waitForSelector(`${AV} [data-fa="into"]`, { timeout: 15000 }).catch(() => {});
const into = await text(`${AV} [data-fa="into"]`);
ok(/^Step into arnoldi/.test(into || ''), `ONE-WAY FLOW: stop 1 offers "${into}"`);
await S(() => { window.__long.length = 0; });
await page.click(`${AV} [data-fa="into"]`);
await page.waitForFunction(() => window.__app.screen.arrays.stack.length === 1 && window.__app.screen.arrays.ready, null, { timeout: 30000 });
await settle(300);
// opening: the call was kept when the stop listed its calls, so the test is not run again to open it
long = await S(() => window.__long.filter((x) => x.dur > 100).map((x) => x.dur));
eq(long, [], `ONE-WAY FLOW: no long task over 100 ms while opening arnoldi (test "${await S(() => window.__app.screen.arrays.view.test?.name)}")`);
ok(/^Inside arnoldi, called at step 1/.test(await text(`${AV} [data-fa="inside"] .fa-in-where`) || ''), `the strip: "${await text(`${AV} [data-fa="inside"] .fa-in-where`)}"`);
await page.locator(AV).focus();
for (let k = 0; k < 6; k++) { await page.keyboard.press('ArrowRight'); await settle(60); }
await settle(300);
const callStep = await text(`${AV} [data-fa="call-step"]`);
ok(!!callStep && !/before its first step/.test(callStep), `the call's own step is shown: "${callStep}"`);
eq(await S(() => window.__app.screen.arrays.frame?.rec?.routine), 'arnoldi', 'the stops shown are arnoldi\'s');
await arraysShot('inside-arnoldi');
// stepping inside the call: no long task
await S(() => { window.__long.length = 0; });
for (let k = 0; k < 25; k++) { await page.keyboard.press('ArrowRight'); await settle(40); }
await settle(400);
long = await S(() => window.__long.filter((x) => x.dur > 100).map((x) => x.dur));
eq(long, [], 'ONE-WAY FLOW: no long task over 100 ms while stepping 25 stops inside arnoldi');
// seeking to the last stop inside the call: a new window runs arnoldi again, never the program around it
const lastIn = await S(() => window.__app.screen.arrays.view.count - 1);
await S(() => { window.__long.length = 0; });
await page.keyboard.press('End');   // go() (arrays.show) would leave the call: End stays inside it
await page.waitForFunction((x) => window.__app.screen.arrays.drawnI === x, lastIn, { timeout: 30000 });
await settle(400);
eq(await S(() => window.__app.screen.arrays.frame?.rec?.routine), 'arnoldi', `the last stop inside arnoldi (${lastIn + 1}) is shown`);
long = await S(() => window.__long.filter((x) => x.dur > 100).map((x) => x.dur));
eq(long, [], `ONE-WAY FLOW: no long task over 100 ms while seeking to the last stop inside arnoldi (${lastIn + 1})`);
await page.click(`${AV} [data-fa="out"]`);
await page.waitForFunction(() => window.__app.screen.arrays.stack.length === 0 && window.__app.screen.arrays.drawnI === 0, null, { timeout: 15000 });
ok(await S(() => document.querySelector('.fr-arrays [data-fa="inside"]').hidden), 'Back out: the strip is gone, stop 1 of the program is shown again');
// a supplied program cannot be opened (FAST: norm is supplied with the job)
await load('fast');
i = await S(async () => { const v = window.__app.screen.arrays.view; for (let k = 0; k < Math.min(v.count, 120); k++) { const c = await v.callsAt(k); if (c.some((x) => !x.opens)) return k; } return -1; });
ok(i >= 0, `FAST: a stop that calls a supplied program (stop ${i})`);
if (i >= 0) {
  await go(i); await page.waitForSelector(`${AV} [data-fa="supplied"]`, { timeout: 10000 }).catch(() => {});
  ok(/is supplied with the job: it has no steps to open/.test(await text(`${AV} [data-fa="supplied"]`) || ''), `a supplied program says so: "${await text(`${AV} [data-fa="supplied"]`)}"`);
}

// ---- 4. a faulting step is a stop
const tk = structuredClone(referenceOf(frameJob('takings')));
tk.main[1].orders[1].orders.splice(1, 0, 'w.here = 1 / old');
await load('takings', tk);
let fa = await S(() => window.__app.screen.arrays.view.faultAt);
ok(fa >= 0, `TAKINGS with a division in the inner block: the fault is stop ${fa + 1}`);
await go(fa);
const fg = await gloss();
ok(/The run stopped at this step\. At entry 1: division is switched off in this job\./.test(fg || ''), `the reason is said at the stop: "${fg}"`);
ok(await count(`${AV} .fa-lv`) === 2 && await count(`${AV} [data-fa="count"].fa-faulted`) === 1, 'the strip shows both positions; the counter is marked');
await arraysShot('fault-inner');

const rt = structuredClone(referenceOf(frameJob('root')));
const rb = rt.root.find((b) => b.kind === 'repeat');
rb.orders = rb.orders.filter((x) => !/stop/.test(x)); rb.orders.push('stop if 1 < 0');
await load('root', rt);
fa = await S(() => window.__app.screen.arrays.view.faultAt);
const st = await S(() => window.__app.screen.arrays.view.status);
// the faulting step has no record of its own: the strip takes its pass from the fault (faultOf place.pass), the words from the same sentence as the step
if (fa >= 0) {
  await go(fa); ok(/The run stopped/.test(await gloss() || '') && /until.*pass 301/.test(await where() || ''), `ROOT never stopping: "${await gloss()}" · "${await where()}"`);
  const stepSays = await text('.fr-stepmsg[data-fault]');
  ok(!!stepSays && /^On pass 301: /.test(stepSays) && (await gloss() || '').endsWith(stepSays), `ROOT never stopping: the arrays say what the step says: "${stepSays}"`);
}
else ok(st === 'fault' && /The run stopped/.test(await gloss() || ''), `ROOT never stopping: "${await gloss()}" (${st})`);

// ---- 5. arrow keys only with focus inside
await load('takings');
await go(3);
await page.locator('body').focus(); await S(() => document.activeElement?.blur());
await page.keyboard.press('ArrowRight'); await settle(200);
eq(await S(() => window.__app.screen.arrays.drawnI), 3, 'ArrowRight with focus outside the arrays view does nothing');
await page.locator(AV).focus();
await page.keyboard.press('ArrowRight'); await settle(200);
eq(await S(() => window.__app.screen.arrays.drawnI), 4, 'ArrowRight with focus inside steps forward');

// ---- 6. widths and themes
const looks = [['takings', (r) => !!r.inner], ['spectrum', (r) => Object.values(r.cuts || {}).some((c) => c.mode === 'pairs' && c.k > 0)], ['half', (r) => (r.writes || []).some((x) => x.half)], ['span', () => true], ['relax', () => true], ['standing-order', (r) => r.routine === 'lufactor' && r.pos >= 1]];
for (const [width, height] of [[1366, 900], [390, 844]]) {
  await page.setViewportSize({ width, height });
  for (const [id, fn] of looks) {
    await load(id);
    await go(Math.max(0, await findStop(fn)));
    for (const th of ['light', 'dark']) {
      await theme(th); await settle(150);
      const [sw, iw] = await sideways();
      ok(sw <= iw, `${id}, ${width} px, ${th}: no sideways page scroll (${sw}/${iw})`);
      await page.locator(AV).scrollIntoViewIfNeeded();
      await arraysShot(`${id}-${width}-${th}`);
    }
    await theme('light');
  }
}
// ---- 7. the step bar open with nothing in it never overrides the replay; a block's head redraws at once
/** The palette index of a routine's block tile of `kind` (the tile the player clicks). */
const tileOf = (id, routine, kind) => (paletteOf(frameJob(id)).routines?.[routine] || paletteOf(frameJob(id)).blocks).findIndex((x) => x.block.kind === kind && (kind !== 'repeat' || x.block.times !== null));
const addTile = async (id, routine, kind) => { await page.click(`[data-add-block="${tileOf(id, routine, kind)}"][data-routine="${routine}"][data-parent=""]`); await settle(150); };
/** The rows of U the arrays mark as the shown stop's "here", and whether the step bar is open. */
const shownRows = () => S(() => ({ rows: [...document.querySelectorAll('.fr-arrays .fa-c.here[data-a="U"]')].map((c) => +c.dataset.i), open: !!window.__app.screen.prog.comp }));
await page.setViewportSize({ width: 390, height: 844 });
await leave(); await S(() => localStorage.clear());
// TRIANGLE as the player did it: reverse the loop, add the step, Run all tests, one step forward with the bar still open
await fresh('#job/triangle'); await theme('light'); await settle(300);
await addTile('triangle', 'backsolve', 'loop');
const dirBtn = '.fr-block[data-path="0"] > .fr-bhead [data-dir]';
ok(/↘/.test(await where()), `TRIANGLE: a new loop runs forward: "${await where()}"`);
await page.click(dirBtn); await settle(40);   // well inside the 120 ms before the run is made again
ok(/↖/.test(await where()) && (await shownRows()).open, `the direction turned with the bar open: the where strip follows at once: "${await where()}"`);
await page.click(dirBtn); await settle(40);
ok(/↘/.test(await where()), `... and back: "${await where()}"`);
await page.click(dirBtn); await settle(40);
await typeStep('x.here = (b.here - U.right * x.below) / U.here');
ok((await shownRows()).open, 'the bar stays open for the next step');
ok((await runAll()).accepted, 'TRIANGLE accepted');
await page.click(`${AV} [data-fa="fwd"]`); await settle(400);
const n3 = await S(() => window.__app.screen.arrays.view.start.arrays.U.r);
const tri = await shownRows();
ok(tri.open && /↖/.test(await where()) && tri.rows.length > 0 && tri.rows.every((r) => r === n3 - 1),
  `one step forward with the bar open: the bottom row (${n3 - 1}) runs first, going back: rows ${JSON.stringify(tri.rows)}, "${await where()}"`);
ok((await count('.fr-step.on')) === 1, 'the program marks the step of the shown stop');

// RELAX: a repeat of 1000 that stops early; the end of the replay says the pass it reached
await page.setViewportSize({ width: 1366, height: 768 });
await fresh('#job/relax'); await settle(300);
await addTile('relax', 'jacobi', 'once');
await typeStep('u = 0'); await typeStep("ff = f' * f");
await addTile('relax', 'jacobi', 'repeat');
const times = page.locator('.fr-block[data-path="1"] > .fr-bhead [data-times]');
await times.fill('1000'); await times.dispatchEvent('change'); await settle(40);
ok(/1,000/.test(await where()) && (await shownRows()).open, `the count changed with the bar open: the where strip says it at once: "${await where()}"`);
for (const s of ['r = f - A * u', "stop if r' * r <= 1.6e-5 * ff", 'u += 0.25 * r']) await typeStep(s);
await runAll(120000);
await page.click(`${AV} [data-fa="last"]`);
await page.waitForFunction(() => { const a = window.__app.screen.arrays; return a.ready && a.drawnI === a.view.count - 1; }, null, { timeout: 30000 }); await settle(200);
const lastPass = await S(() => window.__app.screen.arrays.frame.rec.pos + 1);
const rw = await where();
ok((await shownRows()).open && lastPass > 2 && new RegExp(`pass ${lastPass.toLocaleString('en-US')} of at most 1,000`).test(rw), `RELAX at the end with the bar open: "${rw}" (the run stopped on pass ${lastPass})`);
await times.fill('5'); await times.dispatchEvent('change');
await page.waitForFunction(() => /of at most 5\b/.test(document.querySelector('.fr-arrays [data-fa="where"]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
ok(/pass 5 of at most 5\b/.test(await where()), `a new count with the bar open, after the replay moved: the strip follows the new run: "${await where()}"`);

// ---- 8. every job opens neutral on a fresh save: no fault, no "stopped", no outcome yet
await leave(); await S(() => localStorage.clear());
await fresh('#board'); await settle(200);
const loud = [], shown = await M(({ game }) => game.list.filter((j) => !j.hidden).map((j) => j.id));   // a hidden job does not open
ok(shown.length > 50 && shown.every((id) => PUBLISHED.some((j) => j.id === id)), `${shown.length} published jobs in the game`);
for (const id of shown) {
  await S((x) => { location.hash = `#job/${x}`; }, id);
  await page.waitForFunction((x) => { const s = window.__app.screen; return s?.job?.id === x && s.view && s.arrays.ready && s.view.status !== 'ready'; }, id, { timeout: 20000 });
  await settle(30);
  const r = await S(() => ({
    red: document.querySelectorAll('[data-fault], .fr-step.bad, .fa-faulted, [data-fa="fault"], .fr-sheetmsg, .fr-outcome.bad').length,
    stopped: /\bstopped\b|never sets/i.test(document.querySelector('.fr-screen, main, body').innerText),
    soFar: /so far/i.test(document.querySelector('.fr-tests')?.innerText || ''),
    start: !!window.__app.screen.arrays.start,
  }));
  if (r.red || r.stopped || r.soFar || !r.start) loud.push(`${id} ${JSON.stringify(r)}`);
}
eq(loud, [], `all ${shown.length} jobs open neutral on a fresh save, the arrays at the test's start`);
// half written: a routine with no steps, or a result no step sets yet, is "not finished", not a failed run
const calm = async (label) => {
  await page.waitForFunction(() => { const s = window.__app.screen; return s?.view && s.arrays.ready && s.view.status !== 'ready' && s.tests.live; }, null, { timeout: 20000 });
  await settle(100);
  const r = await S(() => ({ red: document.querySelectorAll('[data-fault], .fr-step.bad, .fa-faulted, [data-fa="fault"], .fr-sheetmsg').length, out: document.querySelector('.fr-outcome')?.textContent || '', need: document.querySelector('.fr-arrays [data-fa="need"]')?.textContent || '' }));
  ok(!r.red && /not finished/i.test(r.out) && !/so far/i.test(r.out), `${label}: "${r.out}" ${r.need ? `/ arrays: "${r.need}"` : ''} (${r.red} red)`);
};
await setStored('turn', 0, { givens: [{ kind: 'once', orders: ['c = a / b'] }], rotate: [{ kind: 'once', orders: ['x = c * x'] }] });
await fresh('#job/turn'); await calm('TURN, givens sets c only');
await setStored('turn', 0, { givens: [{ kind: 'once', orders: ['c = a / b', 's = b / a'] }], rotate: [] });
await fresh('#job/turn'); await calm('TURN, rotate empty');
await setStored('root', 0, { root: [{ kind: 'once', orders: ['t = a'] }] });
await fresh('#job/root'); await calm('ROOT, no step sets r yet');
// ---- 9. a drag let go between cells or just outside the array snaps to the nearest cell of its array
{
  await page.setViewportSize({ width: 1366, height: 768 });
  await setStored('dot', 0, { main: [] }); await fresh('#job/dot'); await settle(400);
  await addTile('dot', 'main', 'loop'); await settle(300);
  const rects = () => S(() => [...document.querySelectorAll('.fr-arrays .fa-c[data-a="x"]')].slice(0, 2).map((c) => { const r = c.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
  const mid = (c) => [(c.l + c.r) / 2, (c.t + c.b) / 2];
  // the gap between the first two entries, 1 px nearer the first; beside the first entry, outside the array
  const gapOf = ([c0, c1]) => (c1.t >= c0.b ? [mid(c0)[0], (c0.b + c1.t) / 2 - 0.5] : [(c0.r + c1.l) / 2 - 0.5, mid(c0)[1]]);
  const besideOf = (d) => ([c0, c1]) => (c1.t >= c0.b ? [c0.l - d, mid(c0)[1]] : [mid(c0)[0], c0.t - d]);
  const g0 = gapOf(await rects());
  ok(await S(([x, y]) => !document.elementFromPoint(x, y)?.closest('.fa-c'), g0), `DOT: the point between x's first two entries is in no cell (${JSON.stringify(g0.map(Math.round))})`);
  const dragTo = async (where) => {
    await page.fill('input[data-step-input]', ''); await settle(250);
    const r = await rects(), [x, y] = where(r);
    await page.mouse.move(...mid(r[0])); await page.mouse.down(); await page.mouse.move(x, y, { steps: 4 }); await page.mouse.up(); await settle(200);
    return (await page.inputValue('input[data-step-input]')).trim();
  };
  const inGap = await dragTo(gapOf);
  ok(/^x\.\w+$/.test(inGap), `DOT: pressed on x's first entry and let go in the gap: the bar gets that part ("${inGap}")`);
  eq(await dragTo(besideOf(8)), inGap, 'DOT: let go 8 px outside the array beside that entry: the same part');
  eq(await dragTo(besideOf(120)), '', 'DOT: let go far from the array: nothing is picked');
  await page.keyboard.press('Escape'); await settle(150);
}
eq(t.errors, [], 'no page error');
await t.done();
