// UI check of the layout, at 1366×768 and 1920×1080 (and, best effort, 1280×720 and 960×600), in both themes:
// - nothing scrolls sideways on the title, the board, the job screen or the manual;
// - Run, Step and Reset are whole and visible; the editor has the centre column's height above them;
// - the editor is the widest column; the brief is about 270px; memory is at least 400px, wider for a
//   job with large arrays;
// - memory and the tabs under it are visible; the brief scrolls on its own;
// - the board's rows are one height; the manual fits the window.
// Screenshots go to outDir when given.
//   node scripts/ui-layout-check.mjs [outDir]
import { start } from './ui-lib.mjs';

const outDir = process.argv[2] || null;
const SIZES = [[1366, 768], [1920, 1080], [1280, 720], [960, 600]];
const JOB = 'eliminate';

/** Problems with the page as laid out now. */
const measure = (page) => page.evaluate(() => {
  const out = [];
  const de = document.documentElement;
  if (de.scrollWidth > innerWidth + 1 || document.body.scrollWidth > innerWidth + 1) out.push(`the page is ${de.scrollWidth}px wide`);
  for (const el of document.querySelectorAll('.jobscreen *, .board *, .sheet *')) {
    if (!el.getClientRects().length) continue;
    const cs = getComputedStyle(el);
    if (/auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2 && !el.closest('.CodeMirror, .tape-scroll, .view-dom')) {
      out.push(`${el.className || el.tagName} scrolls sideways (${el.scrollWidth} > ${el.clientWidth})`);
    }
  }
  return out;
});
const whole = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el || !el.getClientRects().length) return false;
  const r = el.getBoundingClientRect();
  if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return false;
  const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!at && (el.contains(at) || at.contains(el));
}, sel);

const t = await start({ outDir });
const { page, ok, S, wait } = t;
for (const theme of ['light', 'dark']) {
  await page.emulateMedia({ colorScheme: theme });
  for (const [w, h] of SIZES) {
    const strict = w >= 1366;
    await page.setViewportSize({ width: w, height: h });
    const tag = `${w}×${h} ${theme}`;
    const check = (cond, what) => (strict ? ok(cond, `${tag}: ${what}`) : (cond || console.log(`note ${tag}: ${what} (best effort)`), true));
    await t.open(); await t.clearSave(); await t.open();
    check((await measure(page)).length === 0, 'title: nothing scrolls sideways');
    check(await whole(page, '[data-title]'), 'title: Start is whole');
    await t.open('#board');
    const bp = await measure(page);
    check(bp.length === 0, `board: nothing scrolls sideways${bp.length ? ` (${bp.join('; ')})` : ''}`);
    check(await page.evaluate(() => new Set([...document.querySelectorAll('.chpane .job')].map((r) => Math.round(r.getBoundingClientRect().height))).size === 1), 'board: rows of one height');
    if (w === 1366) await t.shot(`board-${theme}`);

    await t.job(JOB);
    await t.solve();
    await page.click('[data-act=run]'); await wait(60); await t.idle(); await wait(150);
    await S(() => window.__app.screen.editor.toggleBp(6));
    await page.click('[data-act=run]'); await wait(60); await t.idle(); await wait(150);
    const problems = await measure(page);
    check(problems.length === 0, `job: nothing scrolls sideways${problems.length ? ` (${problems.join('; ')})` : ''}`);
    for (const a of ['run', 'step', 'reset']) check(await whole(page, `[data-act=${a}]`), `job: ${a} is whole and visible`);
    const g = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const col = r('.col-code'), ed = r('.editor-panel'), tr = r('.transport');
      return { edShare: ed.height / col.height, below: tr.top >= ed.bottom - 1, mem: r('.mem-panel').height, lower: r('.lower').height,
        widths: ['.col-brief', '.col-code', '.col-mem'].map((s) => Math.round(r(s).width)),
        briefScrolls: /auto|scroll/.test(getComputedStyle(document.querySelector('.brief')).overflowY) };
    });
    check(g.edShare > 0.8 && g.below, `job: the editor takes the centre column above the buttons (${Math.round(g.edShare * 100)}%)`);
    check(g.mem >= 150 && g.lower >= 120, `job: memory (${Math.round(g.mem)}px) and the tabs (${Math.round(g.lower)}px) both have room`);
    check(g.briefScrolls, 'job: the brief scrolls on its own');
    if (w >= 1280) {
      const [bw, cw, mw] = g.widths;
      check(cw > mw && cw > bw && bw >= 250 && bw <= 300 && mw >= 399, `job: the editor is the widest column (brief ${bw}, code ${cw}, memory ${mw})`);
      await t.job('claimed-and-true');
      const big = await page.evaluate(() => ['.col-code', '.col-mem'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().width)));
      check(big[1] > mw && big[0] > big[1], `job: large arrays widen memory, still narrower than the editor (code ${big[0]}, memory ${big[1]})`);
      if (w === 1366 || w === 1920) await t.shot(`job-large-${w}x${h}-${theme}`);
      await t.job(JOB);
    }
    await t.shot(`job-${w}x${h}-${theme}`);

    await page.keyboard.press('F1'); await wait(250);
    check((await measure(page)).length === 0 && await page.evaluate(() => { const r = document.querySelector('.sheet.manual').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; }), 'manual: fits the window');
    if (w === 1366) await t.shot(`manual-${theme}`);
    await page.keyboard.press('Escape');
  }
}
await t.done();
