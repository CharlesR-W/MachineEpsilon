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
// 11 a test's result in one sentence: which requirement failed and where (SPAN), Passed / Failed, "N× the allowance",
//    failures said once with a count, par ✓ only when accepted, which version a tile uses, commas.
//   CHROMIUM=/usr/bin/google-chrome node scripts/frames-ui-check.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './ui-lib.mjs';
import { open } from './frames-ui-lib.mjs';
import { frameJob, referenceOf, mainLine, testsFor } from '../src/ui/frames-adapter.js';

// the page and the helpers that drive it: scripts/frames-ui-lib.mjs
const { t, page, ok, eq, S, count, text, settle, leave, fresh, M, stored, setStored, flat, blockSel, addBlock, typeStep, tilePieces, tileStep, runAll, jobId, sideways, bg } = await open();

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
await fresh('#job/inverse');
ok(await count('.fb') === 1 && await count('[data-notice]') === 1, `a link to a hidden job (inverse) lands on the board with a notice: "${await text('[data-notice] span')}"`);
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

// ---- 9b. NEAR ONE, a table job (5 tests, the last over 1,101 values), Stop, leaving mid-run, tray, array functions
const nearRef = referenceOf(frameJob('near-one'));
const nearN = testsFor(frameJob('near-one')).length;
await setStored('near-one', 0, nearRef);
await fresh('#job/near-one'); await settle(500);
eq([await count('.fr-dot'), await S(() => document.querySelector('section.fr-tests')?.dataset.testsTotal)], [nearN, String(nearN)], `NEAR ONE: ${nearN} tests, a dot for each`);
const pick0 = await text('.fr-shownline .fr-shown, .fr-shownline b');
await page.click('.fr-dot[data-test="1"]'); await settle(150);
const pick1 = await text('.fr-shownline .fr-shown, .fr-shownline b');
ok(!!pick0 && !!pick1 && pick0 !== pick1, `NEAR ONE: clicking the second dot shows another test ("${pick0}" -> "${pick1}")`);
const notRunning = () => page.waitForFunction(() => !document.querySelector('section.fr-tests')?.hasAttribute('data-running'), null, { timeout: 240000 });
await page.focus('[data-run="all"]');
await S(() => {
  window.__btn = document.querySelector('[data-run="all"]'); window.__t0 = performance.now(); window.__ran = false; window.__same = true;
  const c = document.querySelector('section.fr-tests');
  window.__mo = new MutationObserver(() => { if (c.hasAttribute('data-running')) { window.__ran = true; window.__same &&= document.querySelector('[data-run="all"]') === window.__btn && document.activeElement === window.__btn; } });
  window.__mo.observe(c, { attributes: true, subtree: true, childList: true });
});
await page.keyboard.press('Enter'); await settle(300);
ok(await S(() => window.__ran), 'NEAR-ONE: the run started');
ok(await S(() => window.__same), 'NEAR-ONE: mid-run, Run all is the same element and still has focus');
await S(() => window.__mo.disconnect());
await notRunning(); await settle(400);
const near = await S(() => { const c = document.querySelector('section.fr-tests'); return { passed: c.dataset.testsPassed, failed: c.dataset.testsFailed, t0: window.__t0, longs: window.__long.filter((x) => x.start >= window.__t0) }; });
eq([near.passed, near.failed], [String(nearN), '0'], `NEAR ONE: all ${nearN} tests pass, none fail`);
ok(await count('.fr-accept[data-accepted]') > 0, 'NEAR-ONE: the reference is accepted');
const nearMax = near.longs.reduce((m, x) => Math.max(m, x.dur), 0);
ok(nearMax <= 100, `NEAR-ONE: no long task over 100 ms during the run (longest ${nearMax} ms of ${near.longs.length} over 50 ms)`);
console.log(`info NEAR-ONE longest long task during the run: ${nearMax} ms`);
const nearRes = () => M(({ store }) => JSON.stringify(store.framesJob('near-one').slots[0].result));
const res1 = await nearRes();
ok(!!res1 && res1 !== 'null' && /time/.test(res1), `NEAR-ONE: a result is stored (${res1.slice(0, 80)})`);
await page.click(`.fr-dot[data-test="${nearN - 1}"]`); await settle(250);
const tab = await S(() => { const t = document.querySelector('[data-table]'); return t && { total: t.dataset.table, rows: t.querySelectorAll('tbody tr').length, first: t.querySelector('tbody td')?.textContent.trim(), over: t.querySelectorAll('tr.over').length }; });
ok(!!tab && tab.total === '1101' && tab.rows === 8 && tab.over === 0, `NEAR ONE, last test: the table counts 1,101 values and shows the worst 8, none over the tolerance (${JSON.stringify(tab)})`);
eq(tab?.first, '0.9053', 'NEAR ONE: the worst value comes first (a = 0.9053)');
ok(/each with at most 20 cycles/.test(await text('[data-limit="per-value"]') || ''), `NEAR ONE: the limits give the allowance for each value ("${await text('[data-limit="per-value"]')}")`);

// Stop
await fresh('#job/near-one'); await settle(500);
// the run takes about a second now, so Run and Stop are clicked in the same task
ok(await S(() => { const b = document.querySelector('[data-run="all"]'); b.click(); const ran = document.querySelector('section.fr-tests').hasAttribute('data-running'); b.click(); return ran; }), 'NEAR-ONE: Run all, then Stop at once');
await notRunning(); await settle(1500);
const res2 = await nearRes();
eq(res2, res1, 'NEAR-ONE: Stop records nothing (the stored result is unchanged)');
eq(JSON.parse(res2).time, JSON.parse(res1).time, 'NEAR-ONE: the stored TIME is the same after Stop');
ok(!(await S(() => document.body.innerText.includes('undefined'))), 'NEAR ONE: after Stop the screen never says "undefined"');

// leaving during a run
await fresh('#job/near-one'); await settle(500);
const res3 = await nearRes();
await page.click('[data-run="all"]');
await S(() => { location.hash = '#board'; });
await settle(1500);
eq(await nearRes(), res3, 'NEAR-ONE: leaving to the board during a run records nothing');

// tray toggle, array functions
await fresh('#job/near-one'); await settle(500);
eq(await page.getAttribute('[data-tray-toggle]', 'aria-expanded'), 'true', 'the tile tray starts open');
const tilesShown = () => S(() => [...document.querySelectorAll('[data-tile]')].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden').map((e) => e.textContent.trim()));
ok((await tilesShown()).length > 0, 'the open tray shows tiles');
await page.click('[data-tray-toggle]'); await settle(200);
eq([await page.getAttribute('[data-tray-toggle]', 'aria-expanded'), (await tilesShown()).length], ['false', 0], 'folding the tray: aria-expanded false and no tile visible');
await page.click('[data-tray-toggle]'); await settle(200);
eq(await page.getAttribute('[data-tray-toggle]', 'aria-expanded'), 'true', 'unfolding the tray: aria-expanded true');
const shownNow = await tilesShown();
ok(shownNow.length > 0, `unfolded: tiles visible again (${shownNow.length})`);
ok(!shownNow.some((x) => /swaprows|rotaterows|argmax/.test(x)), 'NEAR-ONE has no array-function tiles (swaprows, rotaterows, argmax)');
ok(shownNow.some((x) => /abs/.test(x)) && !shownNow.some((x) => /sqrt/.test(x)), 'NEAR-ONE offers abs and no sqrt (no root, no division)');

// editing a step, then moving another, overwrites nothing
const elimProg = { eliminate: [{ kind: 'loop', of: 'A', how: 'diag', dir: 'fwd', range: 'all', orders: ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here'] }, { kind: 'once', orders: ['backsolve(A, b, x)'] }] };
await setStored('eliminate', 0, elimProg);
await fresh('#job/eliminate'); await settle(500);
const eb = '.fr-block[data-path="0"]';
await page.click(`${eb} .fr-step >> nth=0`); await settle(100);
await page.click(`${eb} .fr-step >> nth=0 >> [data-edit]`).catch(async () => { await page.click('[data-edit]'); }); await settle(150);
await page.fill('input[data-step-input]', 'A.below = A.below / A.here + 0'); await settle(100);
await page.click(`${eb} .fr-step >> nth=1`).catch(() => {}); await settle(150);
const mvSel = `${eb} .fr-step[aria-selected="true"] [data-move="up"], ${eb} .fr-step.sel [data-move="up"], ${eb} .fr-step.selected [data-move="up"]`;
if (await count(mvSel)) { await page.locator(mvSel).first().click().catch(() => {}); await settle(150); }
if (await count('[data-commit]')) { await page.click('[data-commit]'); await settle(250); }
const eo = (await stored('eliminate')).eliminate[0].orders;
eq([...eo].sort(), ['A.below = A.below / A.here + 0', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here'].sort(), `ELIMINATE: edit one step, then move another: three steps, the edit kept, none lost or doubled (${JSON.stringify(eo)})`);

// a step being edited is never written into another slot
await setStored('eliminate', 0, elimProg);
await M(async ({ store }) => { store.copyFramesSlot('eliminate', 0, 1); await store.flush(); });
await fresh('#job/eliminate'); await settle(500);
await page.click(`${eb} .fr-step >> nth=0`); await settle(100);
await page.click('[data-edit]'); await settle(150);
await page.fill('input[data-step-input]', 'A.below = A.below / A.here + 0'); await settle(100);
await page.click('[data-slot="B"]'); await settle(300);
ok(await S(() => ![...document.querySelectorAll('input[data-step-input]')].some((e) => e.getClientRects().length > 0)), 'switching slot closes the step bar');
const slotFirst = await M(async ({ store }) => { await store.flush(); const s = store.framesJob('eliminate').slots; return [0, 1].map((k) => s[k].program.eliminate[0].orders[0]); });
eq(slotFirst, ['A.below = A.below / A.here', 'A.below = A.below / A.here'], 'the draft step was written into neither slot');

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

const reachable = (sel) => S((s) => {
  const el = document.querySelector(s); if (!el) return false;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.width > 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight && el.contains(hit);
}, sel);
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

// ---- 11. a test's result in one sentence (D): "Passed …" or "Failed: …", the error as "N× the allowance";
//      a check job names the requirement that failed and where (SPAN, one pass); failures said once with a
//      count, the list folded (DOT without s = 0); par ✓ only on an accepted run; which version a tile uses
//      (ELIMINATE improved); commas in numbers.  SHOTS=dir also saves d-<what>-<width>-<theme>.png there.
{
  const SHOTS = process.env.SHOTS || '';
  const wipe = async (hash = '#board') => { await leave(); await S(() => { localStorage.clear(); sessionStorage.clear(); }); await t.open(hash, { frames: true }); await settle(300); };
  const toBoard = async () => { await S(() => { location.hash = '#board'; }); await settle(300); };
  const card = 'section.fr-tests';
  const outcome = () => text(`${card} .fr-shownline .fr-outcome`);
  const cardText = () => S((c) => document.querySelector(c)?.textContent || '', card);
  const listOpen = () => S((c) => [...document.querySelectorAll(`${c} .fr-tlist:not(.fr-tgroups)`)].some((e) => e.getClientRects().length > 0), card);
  const listLines = () => S((c) => [...document.querySelectorAll(`${c} .fr-tlist:not(.fr-tgroups) .fr-titem`)].map((e) => e.querySelector('span')?.textContent || ''), card);
  const OLD = /worst check|% of what is allowed|the tolerance|times what is allowed/;
  const BARE = /(?<![\d.,⁰-⁹])\d{4,}(?![\d⁰-⁹])/;   // a number of 4+ digits with no comma (1974, not 1,974 or 0.0093)
  const setTheme = (th) => S((x) => { document.documentElement.dataset.theme = x; window.__app.screen?.retheme?.(); }, th);
  async function shots(what) {
    if (!SHOTS) return;
    for (const [w, hgt] of [[1366, 768], [390, 844]]) for (const th of ['light', 'dark']) {
      await page.setViewportSize({ width: w, height: hgt }); await setTheme(th); await settle(250);
      await page.locator(card).screenshot({ path: join(SHOTS, `d-${what}-${w}-${th}.png`) });
    }
    await page.setViewportSize({ width: 1366, height: 768 }); await setTheme('light'); await settle(150);
  }
  const noTick = async (where) => {
    const ticks = await S(() => ({ res: document.querySelectorAll('.fr-resline [data-met]').length, top: document.querySelectorAll('.fr-topfigs [data-met]').length, text: document.querySelector('.fr-resline')?.textContent + ' / ' + document.querySelector('.fr-topfigs')?.textContent }));
    ok(ticks.res === 0 && ticks.top === 0 && !/✓/.test(ticks.text), `${where}: a failed run shows no par ✓ (${ticks.text.replace(/\s+/g, ' ')})`);
  };
  await page.setViewportSize({ width: 1366, height: 768 });

  // SPAN with one pass of Gram–Schmidt (the player's screenshot): the requirement and the columns, from 1
  const span = frameJob('span'), spanTests = testsFor(span);
  await wipe();
  await setStored('span', 0, { [span.routine]: span.solutions.onePass.sheet });
  await t.job('span');
  ok(!(await runAll(120000)).accepted, 'SPAN, one pass: not accepted');
  await page.click(`${card} .fr-dot[data-test="${spanTests.findIndex((x) => x.name === 'one large eigenvalue')}"]`); await settle(200);
  const spanSaid = await outcome();
  eq(spanSaid, 'Failed: the columns of Q must be orthonormal; in columns 2 and 10 the error is 110× the allowance.', 'SPAN, one pass, "one large eigenvalue": the requirement that failed and where');
  ok(!OLD.test(await cardText()), `SPAN: no "worst check", "% of what is allowed" or "tolerance" on the tests card`);
  await noTick('SPAN');
  eq([await text('.fr-topfigs [data-fig="error"] b'), await text(`${card} [data-result="error"] b`)], ['110×', '110×'], 'SPAN: ERROR is the worst error ÷ allowance in the same words, at the top and on the card');
  await page.click(`${card} [data-test-list]`); await settle(200);
  const spanLines = await listLines();
  ok(spanLines.length === spanTests.length && spanLines.every((l) => /^(Passed in [\d,]+ cycles(; the error is [\d.,]+× the allowance)?\.|Failed: .+)$/.test(l)), `All tests: every line starts Passed or Failed (${spanLines.length} lines; "${spanLines[0]}")`);
  ok(!BARE.test(await cardText()), 'SPAN: every number of 4 digits or more on the tests card has its comma');
  await shots('span');

  // SPAN naive: different failures, the shown one first, each other way once with its count
  await toBoard(); await setStored('span', 0, { [span.routine]: span.solutions.naive.sheet }); await t.job('span');
  await runAll(120000);
  const groups = await S((c) => { const g = document.querySelector(`${c} [data-fail-groups]`); return g && !g.hidden ? [...g.querySelectorAll('.fr-titem')].map((e) => e.textContent) : []; }, card);
  ok(groups.length >= 1 && groups.every((g) => /^In [\d,]+ of 12 tests/.test(g) || /^and [\d,]+ more failed test/.test(g)), `SPAN naive: the other ways tests failed, once each with a count: ${JSON.stringify(groups).slice(0, 220)}`);
  await shots('span-naive');

  // DOT without s = 0: one sentence for all 6 tests, the list folded, every dot failed, no par ✓, TIME 0 a dash
  const dot = referenceOf(frameJob('dot'));
  await toBoard(); await setStored('dot', 0, { main: dot.main.slice(1) }); await t.job('dot');
  await runAll();
  const dotSaid = await outcome();
  ok(/^Failed: .+ The same in all 6 tests\.$/.test(dotSaid || ''), `DOT without s = 0: said once for all 6 tests: "${dotSaid}"`);
  ok(!(await listOpen()), 'DOT: the list of every test stays folded behind All tests');
  eq(await S((c) => [...document.querySelectorAll(`${c} .fr-dots .fr-dot`)].map((d) => d.dataset.state).join(), card), Array(6).fill('failed').join(), 'DOT: the dots still show each test, all failed');
  eq(await S((c) => document.querySelector(`${c} [data-fail-groups]`)?.hidden, card), true, 'DOT: one way of failing, no second row');
  await noTick('DOT');
  const time0 = await M(({ store }) => store.framesJob('dot').slots[0].result?.time);
  if (time0 === 0) eq([await text('.fr-topfigs [data-fig="time"] b'), await text(`${card} [data-result="time"] b`)], ['–', '–'], 'DOT: TIME 0 on a failed run is a dash, at the top and on the card');
  await shots('dot-noinit');

  // DOT, s = 0 then a wrong product: Failed with the error in the one phrase
  await toBoard(); await setStored('dot', 0, { main: [dot.main[0], { ...dot.main[1], orders: ['s += x.here * x.here'] }] }); await t.job('dot');
  await runAll();
  ok(/^Failed: the error is [\d.,]+× the allowance\./.test((await outcome()) || ''), `DOT, x·x: the error as "N× the allowance": "${await outcome()}"`);

  // ELIMINATE accepted, then changed and accepted again: the tile names the version it uses, one button
  const elimRef = referenceOf(frameJob('eliminate'));
  const tilesLine = () => text('[data-accepted] [data-tiles]');
  await toBoard(); await setStored('eliminate', 0, elimRef); await t.job('eliminate');
  ok((await runAll()).accepted, 'ELIMINATE (reference) is accepted');
  const first = await tilesLine();
  ok(/ uses this program\.$/.test(first || '') && await count('[data-accepted] [data-pin]') === 0 && await count('[data-accepted] [data-unpin]') === 1,
    `ELIMINATE: "${first}", with only "Use the Bureau’s stand-in"`);
  const changed = structuredClone(elimRef); changed.eliminate[1].orders.push('x = x * 1');
  await toBoard(); await setStored('eliminate', 0, changed); await t.job('eliminate');
  ok((await runAll()).accepted, 'ELIMINATE with one step more is accepted');
  const second = await tilesLine();
  ok(/ uses your earlier accepted program \(slot A, [\d,]+ cycles\)\.$/.test(second || '') && await count('[data-accepted] [data-pin]') === 1 && await count('[data-accepted] [data-unpin]') === 1,
    `ELIMINATE changed: "${second}", with "Use this program for the tile"`);
  await shots('elim-changed');
  await page.click('[data-accepted] [data-pin]'); await settle(300);
  ok(/ uses this program\.$/.test((await tilesLine()) || '') && await count('[data-accepted] [data-pin]') === 0, `after pinning: "${await tilesLine()}"`);

  // REFINE: the par in the top bar has its comma
  await t.job('refine'); await settle(200);
  const top = (await text('.fr-topfigs')) || '';
  ok(/par [\d,]+/.test(top) && !BARE.test(top), `REFINE: the top bar's figures have commas: "${top.replace(/\s+/g, ' ')}"`);
}

await t.done();
