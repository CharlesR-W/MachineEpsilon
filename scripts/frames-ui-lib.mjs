// frames-ui-lib.mjs — shared by the scripts/frames-ui-check*.mjs checks: opens the Frames game in a
// headless browser (through ui-lib.mjs's start(), which serves this folder) and returns the page with
// the helpers that drive it. Moved out of frames-ui-check.mjs unchanged, so that every Frames check
// drives the screen the same way.
//   const f = await open(); const { page, ok, eq, S, count, fresh } = f; ... await f.t.done();
import { start } from './ui-lib.mjs';
import { frameJob, paletteOf } from '../src/ui/frames-adapter.js';

/**
 * Start the server and browser (options as ui-lib's start()). Every page of the context records its
 * long tasks in window.__long ({ start, dur } in ms) from the first moment, for the checks that time a run.
 * Returns { t, page, ok, eq, S, wait } from start() and the helpers below.
 */
export async function open(opts = {}) {
  const t = await start(opts);
  const { page, ok, eq, S, wait } = t;
  await page.route('**/favicon.ico', (r) => r.fulfill({ status: 204 }));   // asked for by the plain page leave() opens
  await t.ctx.addInitScript(() => {
    window.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) }); })
      .observe({ type: 'longtask', buffered: true });
  });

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
  /** [page width, window width]: the page scrolls sideways when the first is larger. */
  const sideways = () => S(() => [document.documentElement.scrollWidth, innerWidth]);
  /** Switch the theme the way the game's menu does, and let the screen redraw what it paints itself. */
  const theme = (th) => S((x) => { document.documentElement.dataset.theme = x; window.__app.screen?.retheme?.(); }, th);
  const bg = () => S(() => getComputedStyle(document.body).backgroundColor);

  return { t, page, ok, eq, S, wait, count, text, settle, leave, fresh, M, stored, setStored, flat, blockSel, addBlock, typeStep, tilePieces, tileStep, runAll, jobId, sideways, theme, bg };
}
