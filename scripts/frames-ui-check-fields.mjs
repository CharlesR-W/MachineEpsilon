// UI check of what the chapters' job fields show in Frames mode (the tests bar, the job screen's shell and the
// board), in a real browser:
//  1 the board: 24 numbered main-line jobs; every tile a job earns, DOT's and TIMES's signs; no hidden or
//    old-only job on any pane; light and dark at 1366 and 390 px without sideways scroll
//  2 links to removed, hidden and old-only jobs land on the board with the notice
//  3 Continue opens the first main-line job still to do, wherever the player went last
//  4 par beside the figures (result line, top bar, board row), ✓ when met; the job's words for its error;
//    the shown test's limits; the earns sentence on acceptance
//  5 a stored failing result draws its failed dots after a reload (a passing one, its passed dots)
//  6 STANDING ORDER: the banner names both tiles; unpin and pin
//  7 TURN: two routines, accepted
//  8 NEAR ONE: five tests; the last one's table (1,101 values, worst first) and per-value limits, at 390 px too
//  9 a broken limit is named and marked; faults read as plain sentences (never "undefined")
// 10 hints one at a time, still open after a reload
// 11 views: SMALL PIVOT has the tape and drift, TIMES neither
// 12 long task texts at 390 and 1366 px: no sideways scroll, the task folds
// 13 arrow keys move among the dots only; in the arrays they stay there
// 14 a job with more than 24 tests at 390 px: the picker fits and moves
// 15 two tabs change the same routine: the other tab's version is offered, Keep mine / Take the other work
//   CHROMIUM=/usr/bin/google-chrome node scripts/frames-ui-check-fields.mjs
//   SHOTS=/data/tmp/machine-epsilon-ui  also saves p2c-*.png there
import { join } from 'node:path';
import { open } from './frames-ui-lib.mjs';
import { frameJob, textOf, mainLine, publishedList, limitsOf, testsFor, programOf, mainName } from '../src/ui/frames-adapter.js';

const { t, page, ok, eq, S, count, text, settle, leave, fresh, M, setStored, runAll, jobId, sideways, theme } = await open();
const SHOTS = process.env.SHOTS || null;
const shot = async (name, full = false) => { if (SHOTS) { await settle(150); await page.screenshot({ path: join(SHOTS, `p2c-${name}.png`), fullPage: full }); } };
const size = (width, height) => page.setViewportSize({ width, height });
/** A fresh save (nothing accepted, nothing written), then the game at a hash. */
const wipe = async (hash = '#board') => { await leave(); await S(() => { localStorage.clear(); sessionStorage.clear(); }); await t.open(hash, { frames: true }); await settle(300); };
/** Put the job's reference program in slot A (the save), then open the job afresh. */
const withReference = async (id) => {
  await M(async ({ store, A }, i) => { store.setProgram(i, 0, A.referenceOf(A.frameJob(i))); await store.flush(); }, id);
  await fresh(`#job/${id}`); await settle(400);
};
const withProgram = async (id, program) => {
  await M(async ({ store, A }, [i, p]) => { store.setProgram(i, 0, p && A.programOf(A.frameJob(i), p)); await store.flush(); }, [id, program]);
  await fresh(`#job/${id}`); await settle(400);
};
const noUndefined = async (what) => {
  const s = await text('.fr-tests');
  ok(!/undefined|NaN|\[object/.test(s || ''), `${what}: the tests panel never says "undefined" or "NaN"`);
};

// ---- 1. the board
await size(1366, 900);
await wipe('#board');
const main = mainLine();
const nos = await S(() => [...document.querySelectorAll('.fb-spine > li .fb-no')].map((x) => x.textContent.trim()));
eq(nos, main.map((_, i) => String(i + 1)), `the main line has ${main.length} jobs, numbered 1 to ${main.length}`);
eq(main.length, 24, 'the main line is 24 jobs long');
const chips = await S(() => Object.fromEntries([...document.querySelectorAll('.fb-spine [data-job]')].map((a) => [a.dataset.job, [...a.querySelectorAll('.fb-chip')].map((c) => c.textContent)])));
const want = Object.fromEntries(main.map((j) => { const x = textOf(j); return [j.id, x.tiles.length ? x.tiles : x.earned.signs]; }));
eq(chips, want, 'each main-line row shows every tile its job earns, or the sign it earns');
eq(chips.dot, ['row × column'], 'DOT shows the sign row × column');
eq(chips['standing-order'], ['lufactor', 'lusolve'], 'STANDING ORDER shows both its tiles');
ok(chips.times.length === 1 && /×/.test(chips.times[0]), `TIMES shows its sign (${chips.times})`);
const hidden = publishedList().filter((e) => e.hidden).map((e) => e.id);
const onBoard = new Set(Object.keys(chips));
for (const n of await S(() => [...document.querySelectorAll('[data-board-nav]')].map((b) => b.dataset.boardNav).filter((k) => k !== 'main'))) {
  await page.click(`[data-board-nav="${n}"]`); await settle(120);
  for (const id of await S(() => [...document.querySelectorAll('.fb-pane [data-job]')].map((a) => a.dataset.job))) onBoard.add(id);
}
ok(hidden.length >= 5 && hidden.every((id) => !onBoard.has(id)), `no hidden or old-only job is on any pane (${hidden.length} hidden, e.g. ${hidden.slice(0, 4).join(', ')})`);
ok(['inverse', 'short-memory', 'angle'].every((id) => !onBoard.has(id)) && onBoard.has('last-row'), 'INVERSE, SHORT MEMORY and ANGLE are off the board; LAST ROW is on it');

// ---- 2. links to jobs not on the board
for (const id of ['zero', 'add', 'no-roots', 'rotate', 'inverse', 'angle', 'short-memory', 'nonsense']) {
  await fresh(`#job/${id}`); await settle(250);
  const where = await S(() => [location.hash, !!document.querySelector('.fb'), document.querySelector('[data-notice]')?.textContent || '']);
  ok(where[0] === '#board' && where[1] && /not in the game at present|no job at this link/.test(where[2]) && (await jobId()) === null,
    `#job/${id} opens the board with the notice "${where[2].replace(/Dismiss$/, '').slice(0, 60)}…"`);
}

// ---- 3. Continue: the first main-line job still to do
await wipe('#board');
await M(async ({ store, A }) => {
  const job = A.frameJob('dot');
  store.recordFramesCheck('dot', { slot: 0, program: A.referenceOf(job), tiles: store.tilesFor('dot').stamp, result: { passed: true, complete: true, time: 44, size: 3, error: 0.1 }, earnsTile: false });
  await store.flush();
});
await fresh('#job/eliminate'); await settle(300);
eq(await jobId(), 'eliminate', 'ELIMINATE opens (it is not locked)');
await fresh('#board'); await settle(300);
eq(await text('[data-board="continue"]'), 'Continue: 2 TIMES', 'with only DOT accepted and ELIMINATE opened last, Continue opens 2 TIMES');
await fresh('#job/norm'); await settle(200);
await fresh('#board'); await settle(300);
eq(await text('[data-board="continue"]'), 'Continue: 2 TIMES', 'and still TIMES after a side job');

// ---- 4. DOT accepted: par, words, limits, earns
await wipe('#board');
await withReference('dot');
const dot = textOf(frameJob('dot'));
let r = await runAll();
ok(r.accepted, 'DOT: the reference program is accepted');
const parMarks = await S(() => [...document.querySelectorAll('.fr-resline [data-par]')].map((x) => [x.dataset.par, x.textContent, x.hasAttribute('data-met'), x.closest('[data-result]').querySelector('b').textContent]));
eq(parMarks.map((p) => p[0]), ['time', 'size', 'error'], 'the result line shows par under TIME, SIZE and ERROR');
ok(parMarks.every(([, s, met]) => s.includes(`par `) && met === s.startsWith('✓')), `met pars carry a ✓ (${parMarks.map((p) => `${p[3]}: ${p[1]}`).join('; ')})`);
eq(parMarks[0][1].replace('✓ ', ''), `par ${dot.par.cycles}`, `TIME's par is the job's (${dot.par.cycles} cycles)`);
const topPar = await S(() => [...document.querySelectorAll('.fr-topfigs [data-par]')].map((x) => x.textContent));
eq(topPar.length, 3, `the top bar shows the three pars (${topPar.join(', ')})`);
eq(await count('[data-over-limit]'), 0, 'no limit is named when none is broken');
eq(await text('[data-earns]'), dot.earns, 'the banner says what DOT earns');
const words = await text('[data-words]');
ok(/^S is off by [\d.]+ % of the sizes of the products; at most 3 % passes\.$/.test(words || ''), `the shown test's error in DOT's words: "${words}"`);
eq(await count('[data-limits]'), 0, 'DOT sets no limits, so none are listed');
await shot('dot-accepted-1366');
await page.click('[data-nav="board"]').catch(() => fresh('#board')); await settle(300);
if (!(await count('.fb'))) { await fresh('#board'); await settle(300); }
const boardPar = await S(() => [...document.querySelectorAll('[data-job="dot"] .fb-par')].map((x) => x.textContent.trim()));
eq(boardPar.length, 3, `DOT's board row shows the pars (${boardPar.join(' · ')})`);
for (const [w, hgt] of [[1366, 900], [390, 844]]) {
  await size(w, hgt);
  for (const th of ['light', 'dark']) {
    await theme(th); await settle(150);
    const [sw, iw] = await sideways();
    ok(sw <= iw, `the board at ${w} px, ${th}: no sideways scroll (${sw}/${iw})`);
    await shot(`board-${w}-${th}`);
  }
}
await theme('light');
await size(1366, 900);

// ---- 5. a stored result after a reload
await withProgram('dot', [{ kind: 'once', orders: ['s = 1'] }]);
r = await runAll();
ok(!r.accepted, 'DOT with s = 1 fails');
await fresh('#job/dot');
await page.waitForFunction(() => document.querySelectorAll('.fr-dot[data-state="failed"]').length === 6, null, { timeout: 15000 }).catch(() => {});
eq(await S(() => [...document.querySelectorAll('.fr-dots .fr-dot')].map((d) => d.dataset.state)), Array(6).fill('failed'), 'after a reload the failed result shows six failed dots, not hollow ones');
ok(/off by/i.test(await text('.fr-shownline .fr-outcome') || ''), `and the shown test says why: "${await text('.fr-shownline .fr-outcome')}"`);
await withReference('dot');
await runAll();
await fresh('#job/dot'); await settle(400);
eq(await S(() => [...document.querySelectorAll('.fr-dots .fr-dot')].map((d) => d.dataset.state)), Array(6).fill('passed'), 'a passing result shows six passed dots after a reload');

// ---- 6. STANDING ORDER: both tiles
await withReference('standing-order');
r = await runAll(120000);
ok(r.accepted, 'STANDING ORDER: the reference program is accepted');
eq(await S(() => document.querySelector('[data-tiles]')?.dataset.tiles), 'lufactor lusolve', 'the banner names both tiles');
ok(/^The tiles lufactor and lusolve use this program\.$/.test(await text('[data-tiles]') || ''), `"${await text('[data-tiles]')}"`);
eq(await text('[data-earns]'), textOf(frameJob('standing-order')).earns, 'and the earns sentence');
await shot('standing-order-banner');
await page.click('[data-unpin]'); await settle(200);
eq(await M(({ store }) => store.tileState('standing-order').from), 'bureau', 'unpin: the tiles use the stand-in');
ok(/stand-in/.test(await text('[data-tiles]') || '') && (await count('[data-pin]')) === 1, 'the banner says so and offers the pin');
await page.click('[data-pin]'); await settle(200);
eq(await M(({ store }) => store.tileState('standing-order').from), 'player', 'pin: the tiles use this program again');
await fresh('#board'); await settle(300);
eq(await S(() => [...document.querySelectorAll('[data-job="standing-order"] .fb-chip')].map((c) => `${c.textContent}:${c.dataset.tileFrom}`)), ['lufactor:player', 'lusolve:player'], 'the board row shows both tiles as the player\'s');

// ---- 7. TURN: two routines
await withReference('turn');
eq(await S(() => [...document.querySelectorAll('.fr-routine[data-routine]')].map((x) => x.dataset.routine)), ['givens', 'rotate'], 'TURN shows its two routines');
r = await runAll(120000);
ok(r.accepted, 'TURN: the reference program is accepted');
const turn = textOf(frameJob('turn'));
ok(!turn.earns || (await text('[data-earns]')) === turn.earns, 'TURN\'s banner says what it earns');
await shot('turn-1366');

// ---- 8. NEAR ONE: a table job
await withReference('near-one');
eq(await S(() => document.querySelector('.fr-tests').dataset.testsTotal), '5', 'NEAR ONE has five tests');
eq(await count('.fr-dots .fr-dot'), 5, 'a dot each');
r = await runAll(120000);
ok(r.accepted, 'NEAR ONE: the reference program is accepted');
await page.click('.fr-dots [data-test="4"]'); await settle(300);
eq(await S(() => document.querySelector('[data-table]')?.dataset.table), '1101', 'the last test shows its table of 1,101 values');
const tab = await S(() => ({ head: document.querySelector('.fr-tabhead').textContent, cols: [...document.querySelectorAll('.fr-table th')].map((x) => x.textContent), rows: [...document.querySelectorAll('.fr-table tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent)) }));
ok(/^1,101 values: every one within the tolerance\. The worst 8:$/.test(tab.head), `its head: "${tab.head}"`);
eq(tab.cols, ['a', 'x', 'error, % of 1/a', 'of the tolerance'], 'its columns');
eq(tab.rows.length, 8, 'eight rows, worst first');
eq(tab.rows[0][0], '0.9053', 'the worst value is a = 0.9053');
ok(tab.rows.every((row, i) => i === 0 || parseFloat(row[3]) <= parseFloat(tab.rows[i - 1][3])), `rows sorted by share of the tolerance (${tab.rows.map((x) => x[3]).join(' ')})`);
const perValue = limitsOf(frameJob('near-one'), testsFor(frameJob('near-one'))[4]).lines[0];
eq(await text('[data-limit="per-value"]'), perValue, `the limits give each value's allowance: "${perValue}"`);
await shot('near-one-table-1366');
await size(390, 844); await settle(200);
const [nsw, niw] = await sideways();
const fits = await S(() => { const tb = document.querySelector('.fr-table'); return [tb.scrollWidth, tb.clientWidth]; });
ok(nsw <= niw && fits[0] <= fits[1] + 1, `at 390 px the table fits (page ${nsw}/${niw}, table ${fits[0]}/${fits[1]})`);
await S(() => document.querySelector('.fr-tests').scrollIntoView({ block: 'start' }));
await shot('near-one-table-390');
await size(1366, 900);

// ---- 9. a broken limit, and faults in plain sentences
await withProgram('dominant', [{ kind: 'repeat', times: null, orders: ['lam = 1', 'stop if lam = 2'] }]);
r = await runAll(120000);
ok(!r.accepted, 'DOMINANT with a repeat that never stops fails');
ok(/^This test used up its limit of [\d,]+ cycles\.$/.test(await text('.fr-shownline .fr-outcome') || ''), `the test line names the limit: "${await text('.fr-shownline .fr-outcome')}"`);
eq(await S(() => [...document.querySelectorAll('.fr-limits .broken')].map((x) => x.dataset.limit)), ['cycles'], 'and the cycle limit is marked among the limits');
await noUndefined('a runaway');
await shot('dominant-runaway');
for (const [id, prog, want] of [
  ['dot', [{ kind: 'once', orders: ['s = 1 / 0'] }], /^Step 1 of block 1: division by zero\.$/],
  ['dot', [{ kind: 'loop', of: 'x', how: 'rows', dir: 'fwd', range: 'all', orders: ['s = 0'] }, { kind: 'once', orders: [] }], /^Block 2: this block has no steps\. Give it a step, or take it out\.$/],
  ['near-one', [{ kind: 'once', orders: ['x = 1 / a'] }], /^Division is switched off in this job\.$/],
  ['takings', null, /^The routine did not return s\.$/],
]) {
  await withProgram(id, prog);
  if (await S(() => document.querySelector('[data-run="all"]').disabled)) { ok(true, `${id}: an empty program cannot be run`); continue; }
  await runAll(120000);
  const said = await text('.fr-shownline .fr-outcome');
  ok(want.test(said || ''), `${id}: "${said}"`);
  await page.click('[data-test-list]').catch(() => {});
  await noUndefined(id);
}

// ---- 10. hints, one at a time, kept
await wipe('#job/dot'); await settle(300);
const nHints = textOf(frameJob('dot')).hints.length;
eq(await text('[data-hint]'), `Show a hint (1 of ${nHints})`, 'DOT offers its first hint');
await page.click('[data-hint]'); await settle(150);
await page.click('[data-hint]'); await settle(150);
eq(await count('.fr-hintline'), 2, 'two hints shown, one click each');
await fresh('#job/dot'); await settle(300);
eq(await count('.fr-hintline'), 2, 'still two after a reload');
eq(await text('[data-hint]'), `Show a hint (3 of ${nHints})`, 'and the third is next');
await shot('dot-hints-1366');

// ---- 11. views
await fresh('#job/small-pivot'); await settle(300);
eq(await S(() => window.__app.screen.views), { tape: true, drift: true }, 'SMALL PIVOT turns on the tape and the drift');
await fresh('#job/times'); await settle(300);
eq(await S(() => window.__app.screen.views), { tape: false, drift: false }, 'TIMES turns on neither');

// ---- 12. long task texts
for (const [w, hgt] of [[390, 844], [1366, 900]]) {
  await size(w, hgt);
  for (const id of ['dot', 'span', 'many-shifts', 'takings']) {
    await S(() => sessionStorage.clear());
    await fresh(`#job/${id}`); await settle(300);
    const open1 = await S(() => document.querySelector('[data-task-toggle]').getAttribute('aria-expanded'));
    const [sw, iw] = await sideways();
    const tall = await S(() => document.querySelector('.fr-task').getBoundingClientRect().height);
    ok(sw <= iw, `${id} at ${w} px: no sideways scroll (task ${Math.round(tall)} px tall, open: ${open1})`);
    if (id === 'dot' || w === 390) await shot(`task-${id}-${w}`);
    await page.click('[data-task-toggle]'); await settle(150);
    const folded = await S(() => [document.querySelector('[data-task-toggle]').getAttribute('aria-expanded'), document.querySelector('.fr-task').getBoundingClientRect().height]);
    ok(folded[0] === (open1 === 'true' ? 'false' : 'true') && (open1 !== 'true' || folded[1] < tall), `${id} at ${w} px: the task folds (${Math.round(tall)} → ${Math.round(folded[1])} px)`);
  }
}
await size(1366, 900);

// ---- 13. arrow keys
await withReference('dot');
await page.focus('.fr-dots [data-test="0"]').catch(() => {});
await S(() => document.querySelector('.fr-dots [data-test]').focus());
const shownBefore = await S(() => window.__app.screen.testIndex);
await page.keyboard.press('ArrowRight'); await settle(100);
eq(await S(() => document.activeElement?.dataset?.test), '1', 'ArrowRight on a dot moves the focus to the next dot');
eq(await S(() => window.__app.screen.testIndex), shownBefore, 'without changing the shown test');
await page.keyboard.press('Enter'); await settle(250);
eq(await S(() => window.__app.screen.testIndex), 1, 'Enter shows it');
const arr = await S(() => { const a = document.querySelector('.fr-arrays[tabindex], .fr-arrays [tabindex]'); if (!a) return false; a.focus(); return document.activeElement === a; });
if (arr) {
  const dotFocus = await S(() => [...document.querySelectorAll('.fr-dots [tabindex="0"]')].map((d) => d.dataset.test));
  await page.keyboard.press('ArrowRight'); await settle(150);
  ok(await S(() => !!document.activeElement?.closest('.fr-arrays')) && (await S(() => window.__app.screen.testIndex)) === 1, 'ArrowRight in the arrays stays there; the shown test does not change');
  eq(await S(() => [...document.querySelectorAll('.fr-dots [tabindex="0"]')].map((d) => d.dataset.test)), dotFocus, 'and the dots are untouched');
} else ok(false, 'the arrays have a control that takes the focus');

// ---- 14. many tests at 390 px
await size(390, 844);
for (const id of ['takings', 'two-roots']) {
  await fresh(`#job/${id}`); await settle(300);
  const n = testsFor(frameJob(id)).length;
  const pick = await S(() => { const p = document.querySelector('.fr-pick'); const r = p?.getBoundingClientRect(); return p ? [Math.round(r.left), Math.round(r.right), innerWidth] : null; });
  ok(n > 24 && pick && pick[0] >= 0 && pick[1] <= pick[2], `${id} (${n} tests): the picker fits at 390 px (${pick})`);
  await page.click('[data-test-next]'); await settle(150);
  ok(/^test 2 of /.test(await text('.fr-picktext') || ''), `› moves to "${await text('.fr-picktext')}"`);
  const [sw, iw] = await sideways();
  ok(sw <= iw, `${id} at 390 px: no sideways scroll`);
  if (id === 'takings') { await S(() => document.querySelector('.fr-tests').scrollIntoView({ block: 'start' })); await shot('takings-picker-390'); }
}
await size(1366, 900);

// ---- 15. two tabs change the same routine
await wipe('#job/dot');
const b = await t.ctx.newPage();
await b.goto(t.url('#job/dot', { frames: true })); await b.waitForTimeout(500);
const progA = [{ kind: 'once', orders: ['s = 1'] }], progB = [{ kind: 'once', orders: ['s = 2'] }];
await S(async ([p]) => { const A = await import('/src/ui/frames-adapter.js'); const sc = window.__app.screen; sc.setProgram(A.programOf(sc.job, p)); }, [progA]);
await b.evaluate(async ([p]) => { const A = await import('/src/ui/frames-adapter.js'); const st = await import('/src/ui/store.js'); const sc = window.__app.screen; sc.setProgram(A.programOf(sc.job, p)); await st.flush(); }, [progB]);
await settle(600);
const noticeA = await text('.fr-notice[data-copy]');
ok(!!noticeA && /Another tab changed this program|Other tabs/.test(noticeA), `the first tab offers the other version: "${noticeA}"`);
await shot('copy-notice');
if (noticeA) {
  const before = await S(() => JSON.stringify(window.__app.screen.program));
  await page.click('[data-keep-mine]'); await settle(400);
  eq(await count('.fr-notice[data-copy]'), 0, 'Keep mine: the notice goes');
  eq(await S(() => JSON.stringify(window.__app.screen.program)), before, 'and the program stays');
  await S(async ([p]) => { const A = await import('/src/ui/frames-adapter.js'); const sc = window.__app.screen; sc.setProgram(A.programOf(sc.job, p)); }, [[{ kind: 'once', orders: ['s = 4'] }]]);
  await b.evaluate(async ([p]) => { const A = await import('/src/ui/frames-adapter.js'); const st = await import('/src/ui/store.js'); const sc = window.__app.screen; sc.setProgram(A.programOf(sc.job, p)); await st.flush(); }, [[{ kind: 'once', orders: ['s = 3'] }]]);
  await settle(600);
  if (await count('[data-take-copy]')) {
    await page.click('[data-take-copy]'); await settle(400);
    ok(/s = 3/.test(await S(() => JSON.stringify(window.__app.screen.program))), 'Take the other: the screen shows the other tab\'s program');
    eq(await count('.fr-notice[data-copy]'), 1, 'and offers its own as the other version');
  } else ok(false, 'a second conflict offers the other version again');
}
await b.close();

// ---- NO DIVIDER, x = 1, test "every a": 9,001 values, 2,000 kept for the table; the count over the tolerance is of all of them
{
  const nd = frameJob('no-divider'), ti = testsFor(nd).findIndex((x) => x.name === 'every a');
  await size(1366, 900);
  await setStored('no-divider', 0, programOf(nd, { [mainName(nd)]: [{ kind: 'once', orders: ['x = 1'] }] }));
  await S((i) => sessionStorage.setItem('fr-test:no-divider', String(i)), ti);
  await fresh('#job/no-divider');
  await page.waitForSelector('.fr-tabhead', { timeout: 20000 }).catch(() => {});
  const head = await text('.fr-tabhead');
  ok(/^9,001 values: 8,997 over the tolerance\. The worst 8:$/.test(head || ''), `NO DIVIDER, x = 1, every a: the count is of every value, not of the 2,000 kept: "${head}"`);
  eq(await S(() => document.querySelector('.fr-table tbody td')?.textContent), '10', 'and the worst row is the worst of all the values (a = 10)');
}

await t.done();
