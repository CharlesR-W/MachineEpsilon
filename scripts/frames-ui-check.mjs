// UI check of the Frames game (?frames), in a real browser:
// 1 a fresh save: the title has no "Python"; Start opens DOT;
// 2-3 DOT built with tiles only, TIMES with typed steps only, TRIANGLE with both, each accepted;
// 4 a wrong step says what is wrong at the step (unfinished, bad, a fault after it is added);
// 5 after a reload the three are accepted, their programs kept, Continue points at the next job;
// 6 the earned backsolve tile is the player's program, and a step calling it runs that program;
// 7 a version-4 save loads, keeps its typed programs and accepts no Frames job;
// 8 links to a hidden or unknown job land on the board with a notice;
// 9 ONE-WAY FLOW: scrub, step, run, stop, run: no long task (> 100 ms) once the page is loaded;
// 10 keyboard only, 390 px wide, light and dark.
//   CHROMIUM=/usr/bin/google-chrome node scripts/frames-ui-check.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, ROOT } from './ui-lib.mjs';
import { frameJob, referenceOf, paletteOf, mainLine } from '../src/ui/frames-adapter.js';

const t = await start();
const { page, ok, eq, S, wait } = t;
await page.route('**/favicon.ico', (r) => r.fulfill({ status: 204 }));   // asked for by the plain page leave() opens
await t.ctx.addInitScript(() => {
  window.__long = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) }); })
    .observe({ type: 'longtask', buffered: true });
});

// ---- helpers
const count = (sel) => page.locator(sel).count();
const text = async (sel) => ((await count(sel)) ? (await page.locator(sel).first().textContent()).trim() : null);
const settle = (ms = 250) => wait(ms);
/** Leave the game for a plain file of the same origin (nothing of the game runs, the storage is reachable). */
const leave = () => page.goto(`${t.base}package.json`);
/** A fresh load of the Frames game at a hash. */
const fresh = async (hash = '') => { await leave(); await t.open(hash, { frames: true }); };
/** Run fn({ store, A, game }, arg) in the page with the game's own modules. */
const M = (fn, arg) => S(async ([src, a]) => {
  const m = { store: await import('/src/ui/store.js'), A: await import('/src/ui/frames-adapter.js'), game: await import('/src/ui/frames-game.js') };
  return (0, eval)(`(${src})`)(m, a);
}, [fn.toString(), arg]);
const stored = (id, slot = 0) => M(({ store }, [i, k]) => store.framesJob(i).slots[k].program, [id, slot]);
const setStored = (id, slot, program) => M(async ({ store }, [i, k, p]) => { store.setProgram(i, k, p); await store.flush(); }, [id, slot, program]);
const flat = (p) => JSON.stringify(p).replace(/\s+/g, '');
const blockSel = (routine, b) => `.fr-routine[data-routine="${routine}"] > .fr-block[data-path="${b}"]`;

/** Add a top-level block like `blk` from the block tiles, then set its direction and range as `blk` has them. */
async function addBlock(jobId, routine, blk, b) {
  const i = paletteOf(frameJob(jobId)).blocks.findIndex((x) => x.block.kind === blk.kind && (blk.kind !== 'loop' || (x.block.of === blk.of && x.block.how === blk.how)));
  await page.click(`[data-add-block="${i}"][data-routine="${routine}"][data-parent=""]`);
  await settle(100);
  if (blk.kind === 'loop' && blk.dir === 'back') { await page.click(`${blockSel(routine, b)} > .fr-bhead [data-dir]`); await settle(100); }
  if (blk.kind === 'loop' && (blk.range || 'all') !== 'all') { await page.selectOption(`${blockSel(routine, b)} > .fr-bhead select[data-range]`, blk.range); await settle(100); }
}
/** Type a step in the open step bar and press Enter. Returns the bar's state before Enter. */
async function typeStep(step) {
  await page.fill('input[data-step-input]', step);
  await settle(80);
  const state = await page.getAttribute('.fr-barmsg', 'data-state');
  await page.press('input[data-step-input]', 'Enter');
  await settle(150);
  return state;
}
/** Build a step from tiles ('@x.here': the part picked on the arrays). Returns the bar's text before commit. */
async function tilePieces(pieces) {
  for (const p of pieces) {
    if (p.startsWith('@')) { const [a, part] = p.slice(1).split('.'); await page.click(`.fa-c[data-a="${a}"][data-part="${part}"]`); }
    else await page.click(`.fr-palette [data-tile="${p}"]`);
    await settle(60);
  }
  return (await page.inputValue('input[data-step-input]')).trim();
}
async function tileStep(pieces) { const v = await tilePieces(pieces); await page.click('[data-commit]'); await settle(150); return v; }
/** Press Run all tests and wait for the run to end: { accepted, time }. */
async function runAll(timeout = 60000) {
  await page.click('[data-run="all"]');
  await page.waitForFunction(() => /^Run all/.test(document.querySelector('[data-run="all"]')?.textContent || ''), null, { timeout });
  await settle();
  return { accepted: (await count('[data-accepted]')) > 0, time: await text('[data-result="time"] b') };
}
const jobId = () => S(() => window.__app.screen?.job?.id ?? null);

// ---- 1. the title
await leave(); await S(() => { localStorage.clear(); sessionStorage.clear(); }); await t.open('', { frames: true });
ok(await count('[data-title=start]') === 1, 'a new save: the title offers Start');
ok(!/python/i.test(await S(() => document.body.innerText)), 'the title screen does not say "Python"');
await page.click('[data-title=start]'); await settle();
eq([await S(() => location.hash), await jobId()], ['#job/dot', 'dot'], 'Start opens DOT');

// ---- 2. DOT with tiles only
await addBlock('dot', 'main', { kind: 'once' }, 0);
eq(await tileStep(['s', '=', '0']), 's = 0', 'DOT: "s = 0" built from the s, = and 0 tiles');
await addBlock('dot', 'main', { kind: 'loop', of: 'x', how: 'rows' }, 1);
eq(await tileStep(['s', '+=', '@x.here', '*', '@y.here']), 's += x.here * y.here', 'DOT: the loop step built from tiles and parts picked on the arrays');
eq(flat(await stored('dot')), flat(referenceOf(frameJob('dot'))), 'DOT: the program in the slot is the working one');
ok((await runAll()).accepted, 'DOT: Run all tests accepts it');

// ---- 4. a wrong step says what is wrong, at the step (in DOT's loop, whose step bar is still open)
await page.fill('input[data-step-input]', 's += x.here *'); await settle(100);
ok(await count('.fr-barmsg[data-state="unfinished"]') === 1, `an unfinished step is called unfinished: "${await text('.fr-barmsg')}"`);
await page.fill('input[data-step-input]', 's = = 3'); await settle(100);
const bad = await text('.fr-barmsg[data-state="bad"]');
ok(!!bad && !/undefined|null|NaN|object|Error|\{/.test(bad), `a bad step says why in plain words: "${bad}"`);
await page.press('input[data-step-input]', 'Enter'); await settle(150);
eq(flat(await stored('dot')), flat(referenceOf(frameJob('dot'))), 'Enter on a bad step adds nothing');
await page.fill('input[data-step-input]', 's = s / 0'); await settle(600);
ok(/division by zero/i.test(await text('.fr-barmsg[data-state="bad"]') || ''), `before it is added, a step that faults says so: "${await text('.fr-barmsg')}"`);
await page.press('input[data-step-input]', 'Enter');
await page.waitForSelector('.fr-stepmsg[data-fault]', { timeout: 10000 }).catch(() => {});
const fault = await S(() => { const m = document.querySelector('.fr-stepmsg[data-fault]'); return m ? { text: m.textContent, after: m.previousElementSibling?.dataset.path } : null; });
ok(!!fault && /division by zero/i.test(fault.text) && fault.after === '1,1', `after it is added, the fault is shown under that step: ${JSON.stringify(fault)}`);
await page.click('[data-cancel]'); await settle(100);
await page.click(`${blockSel('main', 1)} .fr-step[data-path="1,1"]`); await settle(100);
await page.click('.fr-step[data-path="1,1"] [data-delete]'); await settle(400);
ok(flat(await stored('dot')) === flat(referenceOf(frameJob('dot'))) && await count('.fr-stepmsg[data-fault]') === 0, 'the faulting step removed: the program is as before, no fault shown');

// ---- 3. TIMES typed, TRIANGLE mixed
const saved = {};
for (const id of ['dot', 'times', 'triangle']) {
  if (id !== 'dot') {
    await t.job(id);
    const ref = referenceOf(frameJob(id));
    for (const [routine, sheet] of Object.entries(ref)) {
      for (const [b, blk] of sheet.entries()) {
        await addBlock(id, routine, blk, b);
        for (const step of blk.orders) {
          if (id === 'times') { eq(await typeStep(step), 'ok', `${id}: the step bar says ✓ to "${step}" typed`); continue; }
          // TRIANGLE: a part picked on the arrays, two tiles, the rest typed after them
          const head = await tilePieces(['@x.here', '=', '(']);
          await page.locator('input[data-step-input]').pressSequentially(step.slice(head.length));
          eq(await page.inputValue('input[data-step-input]'), step, `${id}: "${step}" from a part, tiles and typing`);
          await page.press('input[data-step-input]', 'Enter'); await settle(150);
        }
      }
    }
    eq(flat(await stored(id)), flat(ref), `${id}: the program in the slot is the working one (direction set with the ⇄ button)`);
    ok((await runAll()).accepted, `${id}: Run all tests accepts it`);
  }
  saved[id] = await stored(id);
}
ok(/backsolve/.test(await text('[data-accepted]') || ''), `TRIANGLE: the banner names the tile earned: "${await text('[data-accepted]')}"`);

// ---- 5. after a reload
await fresh('#board');
const done3 = ['dot', 'times', 'triangle'];
for (const id of done3) ok(await count(`#board a[data-job="${id}"].is-done, .fb a[data-job="${id}"].is-done`) === 1, `after a reload the board shows ${id} accepted`);
const acc = await M(({ store, game }) => [...store.acceptedIds(game.list)]);
ok(done3.every((id) => acc.includes(id)), `store.acceptedIds holds them (${acc.join(', ')})`);
for (const id of done3) eq(flat(await stored(id)), flat(saved[id]), `${id}: its program is still in slot A`);
const nextJob = mainLine().find((j) => !done3.includes(j.id));
eq(await text('[data-board="continue"]'), `Continue: ${mainLine().indexOf(nextJob) + 1} ${nextJob.title}`, 'Continue points at the next main-line job');

// ---- 6. the earned tile is the player's program
ok(await count('a[data-job="triangle"] .fb-tile[data-tile-from="player"]') === 1, "the board tags TRIANGLE's tile as the player's program");
const tileOf = async () => ({
  tag: await text('.fr-group[data-group="programs"] [data-tile^="backsolve("] .fr-tag'),
  from: await M(({ store, A }) => A.tilesOf(A.frameJob('eliminate'), A.savedFrom(store.tilesFor('eliminate').programs)).find((x) => x.name === 'backsolve').from),
});
const elim = async () => { await t.job('eliminate'); return { ...(await tileOf()), ...(await runAll()) }; };
await setStored('eliminate', 0, referenceOf(frameJob('eliminate')));
const mine = await elim();
eq([mine.tag, mine.from, mine.accepted], ['your program', 'yours', true], 'ELIMINATE: the backsolve tile is tagged as the player\'s program (palette and adapter), and the reference passes');
// a TRIANGLE that does the same with one more step, in slot B, pinned through its screen
const slower = structuredClone(saved.triangle); slower.backsolve[0].orders.push('x.here = x.here * 1');
await setStored('triangle', 1, slower);
await M(({ store }) => store.setFramesSlot('triangle', 1));
await t.job('triangle');
ok((await runAll()).accepted, 'TRIANGLE slot B (one step more) is accepted');
await page.click('[data-pin]'); await settle();
eq(await M(({ store }) => store.tileState('triangle').pin?.slot), 1, '"Use this program for the tile" pins slot B');
const slow = await elim();
ok(slow.accepted && slow.time !== mine.time, `ELIMINATE's TIME follows the player's backsolve: ${mine.time} with slot A, ${slow.time} with slot B`);
await t.job('triangle'); await page.click('[data-unpin]'); await settle();
const bureau = await elim();
ok(bureau.from === 'bureau' && /stand-in/.test(bureau.tag || '') && bureau.time !== slow.time, `after unpinning, the tile is the Bureau's stand-in (${bureau.tag}; TIME ${bureau.time})`);
await t.job('triangle'); await page.click('[data-slot="A"]'); await settle(); await page.click('[data-pin]'); await settle();
eq(await M(({ store }) => store.tileState('triangle')).then((s) => [s.from, s.pin?.slot]), ['player', 0], 'slot A pinned again');

// ---- 7. a version-4 save
const v4 = readFileSync(join(ROOT, 'test/fixtures/save-v4.json'), 'utf8'), old = JSON.parse(v4);
await leave(); await S((txt) => { localStorage.clear(); localStorage.setItem('machine-epsilon.save.v4', txt); }, v4);
const before7 = t.errors.length;
await t.open('#board', { frames: true });
eq(t.errors.length, before7, 'a version-4 save loads without an error');
ok(await count('.fb a[data-job]') > 0, 'the board draws');
const now = JSON.parse(await M(({ store }) => store.exportJSON()));
ok(await S(() => !!localStorage.getItem('machine-epsilon.save.v5')) && now.version === 5, 'the version-5 save exists');
eq(now.jobs.triangle.slots.map((s) => s.sources), old.jobs.triangle.slots.map((s) => s.sources), 'it keeps TRIANGLE\'s typed programs');
ok(old.jobs.triangle.solved && await count('.fb a[data-job="triangle"].is-done') === 0, 'TRIANGLE, solved in the old language, is not shown as accepted on the board');
eq(await M(({ store }) => store.acceptance({ id: 'triangle', frames: true })), { accepted: false, old: true, recheck: null }, 'store.acceptance: not accepted, old solve noted');

// ---- 8. links to a hidden or an unknown job
await fresh('#job/lists');
ok(await count('.fb') === 1 && await count('[data-notice]') === 1, `a link to a hidden job (lists) lands on the board with a notice: "${await text('[data-notice] span')}"`);
await S(() => { location.hash = '#job/no-such-job'; }); await settle(400);
ok(await count('.fb') === 1 && await count('[data-notice]') === 1, `a link to an unknown job too: "${await text('[data-notice] span')}"`);

// ---- 9. ONE-WAY FLOW stays responsive
const owf = frameJob('one-way-flow');
await setStored('one-way-flow', 0, referenceOf(owf));
await fresh('#job/one-way-flow');
await page.waitForFunction(() => +document.querySelector('[data-fa="scrub"]')?.max > 0, null, { timeout: 60000 });
await settle(300);
const loaded = await S(() => performance.now() - 300);
const scrubMax = await S(() => +document.querySelector('[data-fa="scrub"]').max);
const counts = new Set();
for (const f of [0.1, 0.9, 0.35, 0.6, 1, 0]) {
  await S((v) => { const s = document.querySelector('[data-fa="scrub"]'); s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); }, Math.round(f * scrubMax));
  await settle(300);
  counts.add(await text('[data-fa="count"]'));
}
ok(counts.size >= 4, `scrubbing moves through the stops (${[...counts].join(' | ')})`);
for (const b of ['fwd', 'fwd', 'fwd', 'back']) { await page.click(`[data-fa="${b}"]`); await settle(150); }
ok(/\b3\b|4/.test(await text('[data-fa="count"]') || ''), `forward ×3, back ×1: "${await text('[data-fa="count"]')}"`);
await page.click('[data-run="all"]'); await settle(400);
const stopLabel = await text('[data-run="all"]');
await page.click('[data-run="all"]');
await page.waitForFunction(() => /^Run all/.test(document.querySelector('[data-run="all"]')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
ok(/^Stop/.test(stopLabel || '') && /^Run all/.test(await text('[data-run="all"]')) && await count('[data-accepted]') === 0, `a run can be stopped ("${stopLabel}")`);
ok((await runAll(240000)).accepted, 'ONE-WAY FLOW: the reference is accepted');
await settle(300);
const longs = await S(() => window.__long);
const after = longs.filter((x) => x.start >= loaded), during = longs.filter((x) => x.start < loaded);
const maxOf = (l) => l.reduce((m, x) => Math.max(m, x.dur), 0);
ok(maxOf(after) <= 100, `no long task over 100 ms after load (longest ${maxOf(after)} ms of ${after.length} over 50 ms)`);
console.log(`info longest task during load: ${maxOf(during)} ms (${during.map((x) => `${x.dur} ms at ${x.start}`).join(', ') || 'none'}); loaded at ${Math.round(loaded)} ms`);
if (maxOf(during) > 100) {
  // where the load's time goes: the adapter calls the screen makes, cold, then the whole screen (warm)
  await fresh('#board');
  const prof = await M(async ({ store, A }) => {
    const job = A.frameJob('one-way-flow'), out = {}, time = (k, fn) => { const t0 = performance.now(); const r = fn(); out[k] = Math.round(performance.now() - t0); return r; };
    time('testsFor', () => A.testsFor(job));
    time('defaultTest', () => A.defaultTest(job));
    const prog = time('programOf', () => A.programOf(job, store.framesJob(job.id).slots[0].program));
    const saved = A.savedFrom(store.tilesFor(job.id).programs);
    time('tilesOf', () => A.tilesOf(job, saved));
    time('paletteOf', () => A.paletteOf(job));
    time('problemsOf', () => A.problemsOf(job, prog));
    time('new TestView', () => A.TestView && new A.TestView(job, prog, A.defaultTest(job), { saved }).cancel());
    time('FramesScreen (warm)', () => window.__app.showFramesJob(job.id));
    return out;
  });
  console.log(`info load profile (ms): ${JSON.stringify(prof)}`);
}

// ---- 10. keyboard only; 390 px; light and dark
await setStored('dot', 0, referenceOf(frameJob('dot')));
await fresh('#job/dot');
const active = () => S(() => { const a = document.activeElement; return a ? a.outerHTML.slice(0, 120) : ''; });
const tabTo = async (sel, key = 'Tab') => { for (let i = 0; i < 150; i++) { if (await S((s) => !!document.activeElement?.matches(s), sel)) return true; await page.keyboard.press(key); } return false; };
ok(await tabTo(`${blockSel('main', 1)} [data-add-step]`), "Tab reaches the loop's + step");
await page.keyboard.press('Enter'); await settle(150);
ok(await S(() => document.activeElement?.matches('input[data-step-input]')), 'Enter opens the step bar with the caret in it');
await page.keyboard.type('s += 1'); await page.keyboard.press('Enter'); await settle(200);
eq((await stored('dot')).main[1].orders, ['s += x.here * y.here', 's += 1'], 'typing and Enter add the step');
await page.keyboard.press('Escape'); await settle(150);
ok(await count('.fr-composer') === 0 && await S(() => !!document.activeElement?.matches('[data-add-step]')), `Escape closes the step bar, focus back on + step (${await active()})`);
ok(await tabTo('.fr-step[data-path="1,1"]', 'Shift+Tab'), 'Shift+Tab reaches the new step');
await page.keyboard.press('Enter'); await settle(150);
await page.keyboard.press('Delete'); await settle(250);
eq((await stored('dot')).main[1].orders, ['s += x.here * y.here'], 'Enter selects it and Delete removes it');

const sideways = () => S(() => [document.documentElement.scrollWidth, innerWidth]);
const reachable = (sel) => S((s) => {
  const el = document.querySelector(s); if (!el) return false;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.width > 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight && el.contains(hit);
}, sel);
const bg = () => S(() => getComputedStyle(document.body).backgroundColor);
for (const [hash, name] of [['#job/dot', 'the job screen'], ['#board', 'the board']]) {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(hash); await settle(300);
  const [sw, iw] = await sideways();
  ok(sw <= iw, `390 px: ${name} has no sideways page scroll (page ${sw} px wide)`);
  if (hash !== '#board') ok(await reachable('[data-run="all"]'), '390 px: Run all tests can be scrolled to and pressed');
  const errs = t.errors.length, colours = [];
  for (const theme of ['light', 'dark']) {
    await S((th) => { document.documentElement.dataset.theme = th; window.__app.screen?.retheme?.(); }, theme);
    await settle(250);
    colours.push(await bg());
  }
  ok(t.errors.length === errs && colours[0] !== colours[1], `${name} renders in light and dark (${colours.join(' / ')})`);
}

await t.done();
