// UI check of the program editor's blocks and the palette (src/ui/frames/program.js, palette.js), in a
// real browser:
// 1 SPECTRUM (a loop over pairs inside a repeat), ROOT (repeat until), TAKINGS (a loop inside a loop), TURN,
//   STANDING ORDER and HALF (two routines) built through the interface from block tiles, part and sign
//   tiles and typed steps: the slot holds exactly the job's reference and Run all tests accepts it;
// 2 the palette leaves out what a job switches off ('/' takes '/=' with it; wide), and offers inside a
//   block only the blocks the engine takes there; a pairs loop has no range and offers "there";
// 3 a block being filled in (no steps; an until without its stop) says so quietly on itself, and nothing
//   else on the screen faults; the repeat count is a whole number from 0 to 1000000;
// 4 a fault is shown at its own step: inside a block inside a block, in the other routine, inside a tile,
//   on a block (nesting refused), for each kind the editor can reach;
// 5 1366 px and 390 px, light and dark, without sideways scroll or page errors.
// 7 a block put before another ("+ block here"), blocks moved up and down (the ends disabled), focus after a
//   step is deleted, and a new repeat that has no count yet (Run all tests asks for it instead of running).
//   CHROMIUM=/usr/bin/google-chrome flock /data/tmp/machine-epsilon-ui/.chrome.lock node scripts/frames-ui-check-blocks.mjs
//   SHOTS=/data/tmp/machine-epsilon-ui  also saves p2a-<job>-<width>-<theme>.png there
import { join } from 'node:path';
import { open } from './frames-ui-lib.mjs';
import { frameJob, referenceOf, paletteOf, isUntil, isBlock } from '../src/ui/frames-adapter.js';

const { t, page, ok, eq, S, count, text, settle, leave, fresh, stored, setStored, flat, typeStep, tilePieces, runAll, sideways, theme } = await open();
const SHOTS = process.env.SHOTS || null;
await leave(); await S(() => { localStorage.clear(); sessionStorage.clear(); }); await t.open('', { frames: true });

const at = (routine, path) => `[data-routine="${routine}"][data-path="${path.join(',')}"]`;
const blockIn = (routine, path) => `.fr-block${at(routine, path)}`;
/** The index of the block tile that makes `blk` among the routine's tiles (until: a repeat without a count). */
// a reference may say how: 'entries' for a loop over a vector, where the tile says 'rows' (the engine reads both alike)
const howOf = (blk) => (blk.how === 'entries' ? 'rows' : blk.how);
const asTiled = (prog) => JSON.parse(JSON.stringify(prog).replaceAll('"how":"entries"', '"how":"rows"'));
const tileIndex = (id, routine, blk) => (paletteOf(frameJob(id)).routines[routine]).findIndex((x) => x.block.kind === blk.kind
  && (blk.kind !== 'loop' || (x.block.of === blk.of && x.block.how === howOf(blk))) && (blk.kind !== 'repeat' || isUntil(x.block) === isUntil(blk)));
const setTimes = async (routine, path, n) => {
  const box = page.locator(`${blockIn(routine, path)} > .fr-bhead [data-times]`);
  await box.fill(String(n)); await box.dispatchEvent('change'); await settle(120);
};
/** Add a block like `blk` from its tile, in the routine (parent null) or inside the block at `parent`. */
async function addBlockIn(id, routine, blk, parent, path) {
  await page.click(`[data-add-block="${tileIndex(id, routine, blk)}"][data-routine="${routine}"][data-parent="${parent ? parent.join(',') : ''}"]`);
  await settle(120);
  if (blk.kind === 'loop' && blk.dir === 'back') { await page.click(`${blockIn(routine, path)} > .fr-bhead [data-dir]`); await settle(100); }
  if (blk.kind === 'loop' && (blk.range || 'all') !== 'all') { await page.selectOption(`${blockIn(routine, path)} > .fr-bhead select[data-range]`, blk.range); await settle(100); }
  if (blk.kind === 'repeat' && !isUntil(blk)) await setTimes(routine, path, blk.times);   // a new repeat has no count yet
}
// steps built from tiles (the rest are typed): a part, signs, the bare words here and there, names set before
const TILED = {
  'lam.here = A.here': ['lam.here', '=', 'A.here'],
  'rotaterows(A, here, there, c, s)': ['rotaterows( )', 'A', ',', 'here', ',', 'there', ',', 'c', ',', 's', ')'],
  't = v.here': ['t =', 'v.here'],
  's = w.here + s': ['s', '=', 'w.here', '+', 's'],
};
async function step(id, s) {
  if (!TILED[s]) { eq(await typeStep(s), 'ok', `${id}: the step bar says ✓ to "${s}" typed`); return; }
  eq(await tilePieces(TILED[s]), s, `${id}: "${s}" built from tiles`);
  await page.press('input[data-step-input]', 'Enter'); await settle(150);
}
/** Build the reference of a job through the interface, block by block, the block inside a block too. */
async function build(id, hooks = {}) {
  await t.job(id); await settle(300);
  const ref = referenceOf(frameJob(id));
  for (const [routine, sheet] of Object.entries(ref)) {
    for (const [b, blk] of sheet.entries()) {
      if (hooks.block) { if (await hooks.block(routine, b, blk)) continue; }
      await addBlockIn(id, routine, blk, null, [b]);
      for (const [o, x] of blk.orders.entries()) {
        if (isBlock(x)) {
          await addBlockIn(id, routine, x, [b], [b, o]);
          for (const s of x.orders) await step(id, s);
          if (hooks.inner) await hooks.inner(routine, [b, o]);
        } else {
          // after a block inside this one, the step bar is in the inner block: open it at the end of this one
          if (o > 0 && isBlock(blk.orders[o - 1])) { await page.click(`${blockIn(routine, [b])} > .fr-bbody > .fr-addrow > [data-add-step]`); await settle(120); }
          await step(id, x);
        }
      }
    }
  }
  await page.keyboard.press('Escape'); await settle(150);
  const same = flat(ref) === flat(asTiled(ref));
  eq(flat(await stored(id)), flat(asTiled(ref)), `${id}: the program in the slot is exactly the job's reference${same ? '' : ' (with how: rows for its how: entries)'}`);
  ok((await runAll()).accepted, `${id}: Run all tests accepts it`);
  return ref;
}
const signTiles = () => S(() => [...document.querySelectorAll('.fr-palette [data-group="signs"] [data-tile]')].map((x) => x.dataset.tile));
const funcTiles = () => S(() => [...document.querySelectorAll('.fr-palette [data-group="functions"] [data-tile]')].map((x) => x.dataset.tile));
const innerTiles = (routine, path) => S((sel) => [...document.querySelectorAll(`${sel} > .fr-bbody > .fr-addrow [data-add-block]`)].map((x) => x.textContent.slice(1)), blockIn(routine, path));
/** No fault anywhere on the screen: none on the program, none in the arrays' gloss, none in the live run. */
const calm = async () => (await count('.fr-stepmsg[data-fault]')) === 0 && (await count('.fa-fault')) === 0 && await S(() => !window.__app.screen.view?.fault);
/** Screenshots with `sel` scrolled to the top of its column (the program column scrolls on its own at 1366 px). */
const shots = async (id, sel) => {
  if (!SHOTS) return;
  for (const [w, hgt] of [[1366, 768], [390, 844]]) {
    await page.setViewportSize({ width: w, height: hgt }); await settle(250);
    for (const th of ['light', 'dark']) {
      await theme(th); await settle(250);
      await S((q) => document.querySelector(q)?.scrollIntoView({ block: 'start' }), sel); await settle(150);
      await page.screenshot({ path: join(SHOTS, `p2a-${id}-${w}-${th}.png`) });
    }
  }
  await theme('light'); await page.setViewportSize({ width: 1366, height: 768 }); await settle(200);
};

// ---- 1, 2. SPECTRUM: a loop over pairs inside a repeat
await build('spectrum', {
  async inner(routine, path) {
    ok(await count(`${blockIn(routine, path)} > .fr-bhead select[data-range]`) === 0, 'SPECTRUM: a loop over pairs has no range to pick');
    await page.click(`${blockIn(routine, path)} .fr-step[data-path="${path.join(',')},0"]`); await settle(150);
    ok(await count('.fr-palette [data-tile="there"]') === 1 && await count('.fr-palette [data-tile="A.cross"]') === 1, 'SPECTRUM: inside the pairs loop the palette offers A.cross and there');
    const inside = await innerTiles(routine, [path[0]]);
    ok(inside.some((x) => /pairs/.test(x)) && !inside.some((x) => /outside/.test(x)), `SPECTRUM: inside the repeat, blocks that may go there (${inside.join(' | ')})`);
    eq(await innerTiles(routine, path), [], 'SPECTRUM: nothing goes inside the block inside the repeat (one level deep)');
  },
});
eq(await funcTiles().then((f) => f.includes('wide( )')), true, 'SPECTRUM: wide is offered where the job has it');
await shots('spectrum', blockIn('spectrum', [0]));

// ---- ROOT: repeat until (the second one made from a repeat, switched with the times/until select)
await build('root', {
  async block(routine, b, blk) {
    if (b !== 2) return false;
    await addBlockIn('root', routine, { kind: 'repeat', times: 2 }, null, [b]);
    await setTimes(routine, [b], 2000000);
    eq((await stored('root')).root[b].times, 1000000, 'ROOT: a count over 1000000 is kept at 1000000');
    await setTimes(routine, [b], 0);
    eq((await stored('root')).root[b].times, 0, 'ROOT: a repeat may run 0 times');
    await page.selectOption(`${blockIn(routine, [b])} > .fr-bhead select[data-until]`, 'until'); await settle(150);
    eq((await stored('root')).root[b].times, null, 'ROOT: "until" makes it a repeat until');
    for (const s of blk.orders) await step('root', s);
    return true;
  },
});
let sg = await signTiles();
ok(!sg.includes('/') && !sg.includes('/=') && sg.includes('*='), `ROOT: no / and no /= among the signs (${sg.join(' ')})`);
ok(!(await funcTiles()).includes('sqrt( )') && (await funcTiles()).includes('wide( )'), 'ROOT: no sqrt, and wide is there');
// 3. an until without its stop, then an empty block: quiet on the block, nothing faults elsewhere
await page.click(`[data-add-block="${tileIndex('root', 'root', { kind: 'repeat', times: null })}"][data-routine="root"][data-parent=""]`); await settle(150);
await typeStep('b = b');
await page.keyboard.press('Escape'); await settle(600);
ok(/stop if/.test(await text(`${blockIn('root', [6])} > .fr-need`) || ''), `ROOT: an until without its stop says so on the block: "${await text(`${blockIn('root', [6])} > .fr-need`)}"`);
ok(await calm(), 'ROOT: and nothing else on the screen faults');
await shots('root', blockIn('root', [4]));
await page.click(`${blockIn('root', [6])} .fr-step`); await settle(100);
await page.keyboard.press('Delete'); await settle(600);
ok(/no steps yet/.test(await text(`${blockIn('root', [6])} > .fr-need`) || ''), `ROOT: an empty block says so quietly: "${await text(`${blockIn('root', [6])} > .fr-need`)}"`);
ok(await calm(), 'ROOT: and nothing else on the screen faults');
await page.click(`${blockIn('root', [6])} > .fr-bhead [data-remove-block]`); await settle(300);
eq(flat(await stored('root')), flat(referenceOf(frameJob('root'))), 'ROOT: the empty block removed, the program is the reference again');

// ---- TAKINGS: a loop inside a loop
await build('takings', {
  async inner(routine, path) {
    const outer = await innerTiles(routine, [path[0]]);
    ok(outer.some((x) => /of w/.test(x)) && !outer.some((x) => /of v/.test(x)), `TAKINGS: inside the loop over v, the loop over w and not over v again (${outer.join(' | ')})`);
  },
});
eq(await innerTiles('main', [0]), [], 'TAKINGS: steps outside a loop hold no block');
sg = await signTiles();
ok(!sg.includes('/') && !sg.includes('/=') && !(await funcTiles()).some((f) => /^(wide|sqrt)\(/.test(f)), `TAKINGS: no /, /=, wide or sqrt (${sg.join(' ')})`);
// the step being run is marked inside the inner block
await page.click(`.fr-step${at('main', [1, 1, 0])}`); await settle(500);
ok(await count(`.fr-step.on${at('main', [1, 1, 0])}`) === 1, 'TAKINGS: a step of the inner block selected, the run is shown there, and the step is marked');
// an empty block inside the loop: quiet, nothing elsewhere
await page.click(`[data-add-block="${tileIndex('takings', 'main', { kind: 'loop', of: 'w', how: 'rows' })}"][data-routine="main"][data-parent="1"]`); await settle(150);
await page.keyboard.press('Escape'); await settle(600);
ok(/This loop has no steps yet/.test(await text(`${blockIn('main', [1, 2])} > .fr-need`) || ''), 'TAKINGS: an empty loop inside the loop says so quietly');
ok(await calm(), 'TAKINGS: and nothing else on the screen faults while it is empty');
await shots('takings', blockIn('main', [1]));
await page.click(`${blockIn('main', [1, 2])} > .fr-bhead [data-remove-block]`); await settle(300);

// ---- TURN, STANDING ORDER, HALF: one card per routine, each with its own block tiles
await build('turn');
for (const id of ['turn', 'standing-order', 'half']) {
  await t.job(id); await settle(250);
  const pal = paletteOf(frameJob(id));
  const cards = await S(() => [...document.querySelectorAll('.fr-routine')].map((c) => [c.dataset.routine, c.querySelectorAll(':scope > div > .fr-btiles > [data-add-block]').length]));
  eq(cards, Object.entries(pal.routines).map(([r, l]) => [r, l.length]), `${id}: one card per routine, each with the blocks over its own arrays`);
}
await build('standing-order');
await build('half');

// ---- IN PLACE: '/' switched off, so neither / nor /=
await t.job('in-place'); await settle(250);
await page.click(`[data-add-block="${tileIndex('in-place', 'gaussSeidel', { kind: 'once' })}"][data-routine="gaussSeidel"][data-parent=""]`); await settle(200);
sg = await signTiles();
ok(!sg.includes('/') && !sg.includes('/=') && sg.includes('+='), `IN PLACE: no / and no /= among the signs (${sg.join(' ')})`);
await shots('in-place', '.fr-program');
await page.keyboard.press('Escape'); await settle(100);

// ---- 4. every fault at its step
/** Store `prog` for `id`, open the job, wait for the run: the fault text at the step or block at `path`. */
async function faultAt(id, prog, routine, path) {
  await setStored(id, 0, prog);
  await fresh(`#job/${id}`);
  await page.waitForFunction(() => document.querySelector('.fr-stepmsg[data-fault]'), null, { timeout: 8000 }).catch(() => {});
  await settle(200);
  return S((sel) => {
    const st = document.querySelector(`.fr-step${sel}`);
    if (st) { let n = st.nextElementSibling; while (n && n.matches('.fr-stepmsg:not([data-fault])')) n = n.nextElementSibling; return st.classList.contains('bad') && n?.matches('[data-fault]') ? n.textContent : null; }
    return document.querySelector(`.fr-block${sel} > .fr-stepmsg[data-fault]`)?.textContent ?? null;
  }, at(routine, path));
}
const cases = [
  ['a name not set, in the other routine', 'turn', (p) => { p.rotate[0].orders[1] = 'x = c * x + s * q'; }, 'rotate', [0, 1], /q holds no number yet/],
  ['a sign switched off, inside the block inside a block', 'takings', (p) => { p.main[1].orders[1].orders[0] = 'old = w.here / 2'; }, 'main', [1, 1, 0], /^At entry 1: division is switched off in this job\.$/],
  ['a call with too many things, inside the pairs loop', 'spectrum', (p) => { p.spectrum[0].orders[0].orders[0] = 'c, s = jacobiRotation(A.here, A.cross, A.there, A.here)'; }, 'spectrum', [0, 0, 0], /jacobiRotation takes 3 things/],
  ['a part the pairs loop does not cut', 'spectrum', (p) => { p.spectrum[0].orders[0].orders[0] = 'c, s = jacobiRotation(A.here, A.cross, A.below)'; }, 'spectrum', [0, 0, 0], /its parts are here, there, cross/],
  ['overflow (arithmetic)', 'root', (p) => { p.root[1].orders[0] = 'stop if b < 0'; }, 'root', [1, 2], /^On pass 301: overflow: .*\.$/],
  ['over the cycle limit, in a repeat until that never stops', 'root', (p) => { p.root.splice(1, 0, { kind: 'repeat', times: null, orders: ['stop if a < 0'] }); }, 'root', [1, 0], /^On pass [\d,]+: over the limit of 1,000 cycles for one test\.$/],
  ['a call with the wrong things', 'in-place', (p) => { p.gaussSeidel[1].orders[2] = 'backsolve(A, r, d, d)'; }, 'gaussSeidel', [1, 2], /backsolve takes 3 things here: U, b, x/],
  ['inside a tile (its trail)', 'in-place', (p) => { p.gaussSeidel[0].orders.push('A = 0'); }, 'gaussSeidel', [1, 2], /inside backsolve: division by zero/i],
  ['nothing stored yet', 'in-place', (p) => { p.gaussSeidel[1].orders[2] = 'backsolve(A, d, r)'; }, 'gaussSeidel', [1, 3], /nothing has been stored in d yet/i],
  ['a loop inside a loop over the same dimension, on the inner block', 'takings', (p) => { p.main[1].orders[1] = { kind: 'loop', of: 'v', how: 'rows', dir: 'fwd', range: 'all', orders: ['t = v.here'] }; }, 'main', [1, 1], /outer loop already runs over the entries of v/],
  // fault kinds a published job can produce, by the shortest program that does it (test/frames-adapter.test.js FAULT_CASES)
  ['registers', 'three-vectors', () => ({ lanczos: [{ kind: 'once', orders: ['z = A * b'] }] }), 'lanczos', [0, 0], /^Not enough registers: the temporary z, .* 16 registers beyond its memory\. Keep the numbers in the job's memory\.$/],
  ['the call quota of a supplied program', 'span', () => ({ arnoldi: [{ kind: 'once', orders: ['lam = dominant(A, b)'] }] }), 'arnoldi', [0, 0], /^Inside dominant \(step 1 of the repeat block, on pass 4\): at most 3 products with A \(calls of apply\) are allowed in one test, and this is number 4\.$/],
  ['programs calling each other without end', 'small-difference', () => ({ excess: [{ kind: 'once', orders: ['e = excess(x)'] }] }), 'excess', [0, 0], /^Programs call each other without end\.$/],
  ['a call listing a working array', 'downhill', () => ({ steepestDescent: [{ kind: 'once', orders: ['jacobi(A, f, u, r)'] }] }), 'steepestDescent', [0, 0], /^jacobi takes 3 things here: A, f, u\. Its working array r is its own and is not passed\.$/],
  ['a function switched off', 'small-difference', () => ({ excess: [{ kind: 'once', orders: ['e = wide(x)'] }] }), 'excess', [0, 0], /^wide is switched off in this job\.$/],
  ['three deep, on the block', 'takings', (p) => { p.main[1].orders[1].orders.push({ kind: 'repeat', times: 1, orders: ['t = 1'] }); }, 'main', [1, 1], /not three deep/],
];
for (const [what, id, change, routine, path, want] of cases) {
  let p = structuredClone(referenceOf(frameJob(id)));
  p = change(p) || p;
  const got = await faultAt(id, p, routine, path);
  ok(!!got && want.test(got), `${id}: ${what}: shown at ${routine} ${path.map((x) => x + 1).join('.')}: "${got}"`);
  eq(await count('.fr-stepmsg[data-fault]'), 1, `${id}: ${what}: and only there`);
}

// ---- 6. join-ups: one wording everywhere, faults with no step, the tests card while a block is unfinished,
// the step bar's preview and chips inside an inner block, and pairs in the singular and plural
const outcome = () => text('.fr-outcome');
const gloss = () => text('.fa-gloss [data-fa="fault"]');
// a step limit belongs to no step: said under the sheet, never nowhere
{
  const got = await faultAt('near-one', { near: [{ kind: 'repeat', times: 101, orders: ['x = 1'] }] }, 'near', [0, 0]);
  eq(got, null, 'NEAR ONE: a step limit is not put on a step');
  const sheet = await text('.fr-routine[data-routine="near"] .fr-sheetmsg[data-fault]');
  ok(/^Over the step limit for this job: at most 100 steps on this test\.$/.test(sheet || ''), `NEAR ONE: a step limit is said under the sheet: "${sheet}"`);
  eq(await count('.fr-stepmsg[data-fault]'), 1, 'NEAR ONE: and only there');
}
// the same sentence on the step, the arrays and (with its numbers grouped) the tests card
{
  const p = structuredClone(referenceOf(frameJob('root')));
  p.root.splice(1, 0, { kind: 'repeat', times: null, orders: ['stop if a < 0'] });
  const got = await faultAt('root', p, 'root', [1, 0]);
  await page.waitForFunction(() => document.querySelector('.fa-gloss [data-fa="fault"]'), null, { timeout: 8000 }).catch(() => {});
  const g = await gloss(), o = await outcome();
  ok(!!got && !!g && g.endsWith(got), `ROOT running away: the arrays say what the step says: "${g}"`);
  ok(/1,000/.test(o || '') && !/\d{4}/.test(o || ''), `ROOT running away: the tests card groups its digits: "${o}"`);
}
// an unfinished block: the tests card says what it needs, as the block's note does, not a verdict of the draft
{
  const p = structuredClone(referenceOf(frameJob('root')));
  p.root.splice(3, 0, { kind: 'repeat', times: null, orders: ['b = b'] });
  await setStored('root', 0, p); await fresh('#job/root'); await settle(900);
  const need = await text(`${blockIn('root', [3])} > .fr-need`);
  eq(await outcome(), need, 'ROOT with an until without its stop: the tests card says what the block says');
  p.root[3].orders = [];
  await setStored('root', 0, p); await fresh('#job/root'); await settle(900);
  const need2 = await text(`${blockIn('root', [3])} > .fr-need`);
  ok(/no steps yet/.test(need2 || '') && (await outcome()) === need2, `ROOT with an empty block: the tests card says "${await outcome()}"`);
}
// composing inside an inner block: the preview runs at the inner position shown, and the chips cut by it
{
  await setStored('takings', 0, referenceOf(frameJob('takings')));
  await fresh('#job/takings'); await settle(600);
  await page.click(`${blockIn('main', [1, 1])} > .fr-bbody > .fr-addrow > [data-add-step]`); await settle(150);
  const AV = '.fr-arrays';
  // the positions are picked on the arrays (locked while a preview is drawn), then the step is typed, not added
  const moveTo = async (pos, innerPos) => {
    await page.fill('input[data-step-input]', ''); await settle(200);
    for (const [lv, p] of [[0, pos], [1, innerPos]]) { await page.click(`${AV} .fa-dot[data-lv="${lv}"][data-pos="${p}"]`); await settle(120); }
    await page.fill('input[data-step-input]', 'q = w.below');
    await page.waitForFunction(([a, b]) => { const r = window.__app.screen.arrays.preview?.frame?.rec; return r && r.pos === a && r.inner?.pass === b; }, [pos, innerPos], { timeout: 6000 }).catch(() => {});
    await settle(150);
    return S(() => { const r = window.__app.screen.arrays.preview?.frame?.rec; return [r?.pos ?? null, r?.inner?.pass ?? null, document.querySelector('.fr-chip[data-ref="w"][data-part="below"] em')?.textContent ?? null]; });
  };
  // (at the end of the inner block, after its stop if: on this test, entry 4 of v reaches it at entries 1 and 2 of w)
  const at1 = await moveTo(3, 1), at0 = await moveTo(3, 0);
  eq([at1[0], at1[1]], [3, 1], 'TAKINGS: the preview runs at the outer and inner positions picked on the arrays');
  const len = (x) => Number(String(x).replace(/\D/g, ''));
  eq(len(at0[2]) - len(at1[2]), 1, `TAKINGS: w.below on the chips is cut by the inner loop (${at0[2]} at entry 1, ${at1[2]} at entry 2)`);
  await page.keyboard.press('Escape'); await settle(150);
}
// SPECTRUM: "1 pair of rows", "3 pairs of rows", never "rowss"
{
  await setStored('spectrum', 0, referenceOf(frameJob('spectrum')));
  await fresh('#job/spectrum'); await settle(600);
  await page.click(`.fr-step${at('spectrum', [0, 0, 0])}`); await settle(500);
  const body = await S(() => document.body.innerText);
  ok(!/rowss|pairss|entrys/.test(body), 'SPECTRUM: no "rowss", "pairss" or "entrys" anywhere on the page');
}

// ---- 7. blocks put before others and moved; focus after a delete; a repeat with no count yet
{
  const ref = referenceOf(frameJob('dot')), loopFirst = { main: [ref.main[1], ref.main[0]] };
  await setStored('dot', 0, { main: [] }); await fresh('#job/dot'); await settle(400);
  await addBlockIn('dot', 'main', ref.main[1], null, [0]);
  eq(await typeStep(ref.main[1].orders[0]), 'ok', 'DOT: the loop and its step first');
  await page.keyboard.press('Escape'); await settle(150);
  await page.click('[data-insert-block="0"][data-routine="main"]'); await settle(150);
  ok(await count('.fr-insopen [data-add-block]') > 0, 'DOT: "+ block here" before the loop opens the block tiles in its place');
  await page.click(`.fr-insopen [data-add-block="${tileIndex('dot', 'main', { kind: 'once' })}"]`); await settle(200);
  eq(await typeStep('s = 0'), 'ok', 'DOT: "s = 0" typed in the block put before the loop');
  await page.keyboard.press('Escape'); await settle(200);
  eq(flat(await stored('dot')), flat(asTiled(ref)), 'DOT: steps outside a loop put before the loop: the slot holds the reference');
  ok((await runAll()).accepted, 'DOT: Run all tests accepts it');
  const moves = () => S(() => [...document.querySelectorAll('.fr-routine[data-routine="main"] .fr-block > .fr-bhead [data-move-block]')]
    .map((x) => `${x.closest('.fr-block').dataset.path} ${x.dataset.moveBlock}${x.disabled ? ' off' : ''}`));
  eq(await moves(), ['0 up off', '0 down', '1 up', '1 down off'], 'DOT: the first block cannot move up and the last cannot move down');
  await page.click(`${blockIn('main', [0])} > .fr-bhead [data-move-block="down"]`); await settle(250);
  eq(flat(await stored('dot')), flat(asTiled(loopFirst)), 'DOT: the first block moved down: the loop is first in the slot');
  ok(await S(() => document.activeElement?.dataset.moveBlock === 'up' && document.activeElement.closest('.fr-block')?.dataset.path === '1'), 'DOT: focus goes with the moved block, to the move it can still make');
  await page.keyboard.press('Enter'); await settle(250);
  eq(flat(await stored('dot')), flat(asTiled(ref)), 'DOT: moved up again from the keyboard: the reference again');
  // a step alone in its block cannot move (steps stay in their block); deleting it sends focus to the block's "+ step"
  await page.click(`.fr-step${at('main', [1, 0])}`); await settle(200);
  ok(await S(() => !!document.querySelector('.fr-step.sel [data-move="up"]')?.disabled && !!document.querySelector('.fr-step.sel [data-move="down"]')?.disabled), 'DOT: a step alone in its block has its moves disabled');
  await page.keyboard.press('Delete'); await settle(300);
  ok(await S((q) => !!document.activeElement?.matches(`${q} [data-add-step]`), blockIn('main', [1])), 'DOT: a step deleted with no step bar open: focus is on its block\'s "+ step"');
  await page.keyboard.press('Enter'); await settle(200);
  await page.keyboard.type(ref.main[1].orders[0]); await settle(150);
  eq(await page.inputValue('input[data-step-input]'), ref.main[1].orders[0], 'DOT: Enter there opens the step bar and typing goes into it');
  await page.keyboard.press('Enter'); await settle(250);
  eq(flat(await stored('dot')), flat(asTiled(ref)), 'DOT: the step typed back in');
  // with the step bar open: deleting the selected step leaves focus in the bar
  await page.click(`.fr-step${at('main', [1, 0])}`); await settle(150);
  await page.click(`.fr-step${at('main', [1, 0])} [data-delete]`); await settle(300);
  ok(await S(() => !!document.activeElement?.matches('input[data-step-input]')), 'DOT: a step deleted with the step bar open: focus is in the bar');
  await page.keyboard.type('s += 1'); await settle(150);
  eq(await page.inputValue('input[data-step-input]'), 's += 1', 'DOT: and typing goes into it');
  await page.keyboard.press('Escape'); await settle(150);
}
{
  const ref = referenceOf(frameJob('root')), k = ref.root.length;
  await setStored('root', 0, ref); await fresh('#job/root'); await settle(500);
  await page.click(`[data-add-block="${tileIndex('root', 'root', { kind: 'repeat', times: 2 })}"][data-routine="root"][data-parent=""]`); await settle(250);
  eq(await page.inputValue(`${blockIn('root', [k])} > .fr-bhead [data-times]`), '', 'ROOT: a new repeat opens with no count');
  const sb = (await stored('root')).root[k];
  eq([sb.times, sb.unset], [0, true], 'ROOT: stored as 0 times marked unset (a count the engine and older saves take)');
  ok(!!(await text(`${blockIn('root', [k])} > .fr-need`)), `ROOT: the repeat says quietly that it needs a count: "${await text(`${blockIn('root', [k])} > .fr-need`)}"`);
  await typeStep('b = b');
  await page.keyboard.press('Escape'); await settle(700);
  ok(await calm(), 'ROOT: nothing else on the screen faults meanwhile');
  eq(await outcome(), await text(`${blockIn('root', [k])} > .fr-need`), 'ROOT: the tests card says what the repeat says, not a verdict');
  const before = await S(() => JSON.stringify(window.__app.screen.tests.states));
  await page.click('[data-run]'); await settle(400);
  ok(await S((q) => !!document.activeElement?.matches(q), `${blockIn('root', [k])} > .fr-bhead [data-times]`), 'ROOT: Run all tests points at the missing count');
  eq(await S(() => JSON.stringify(window.__app.screen.tests.states)), before, 'ROOT: and runs no test');
  await setTimes('root', [k], 3);
  const sb2 = (await stored('root')).root[k];
  eq([sb2.times, sb2.unset ?? null], [3, null], 'ROOT: a count given: stored as given, the mark gone');
  await shots('root-unset', blockIn('root', [k]));
}

// ---- 5. widths and themes: no sideways scroll, no page error
for (const [w, hgt] of [[1366, 768], [390, 844]]) {
  await page.setViewportSize({ width: w, height: hgt });
  await setStored('takings', 0, referenceOf(frameJob('takings')));
  await fresh('#job/takings'); await settle(400);
  for (const th of ['light', 'dark']) {
    await theme(th); await settle(200);
    const [sw, iw] = await sideways();
    ok(sw <= iw, `${w} px, ${th}: TAKINGS has no sideways page scroll (page ${sw} px wide)`);
  }
}
await t.done();
