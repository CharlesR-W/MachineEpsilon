// UI check of the Frames screen's layout, in a real browser:
// A pointing at a tile (or focusing it) shows its help without moving any tile, at 390 and 1366 px, on TIMES,
//   TAKINGS and SPECTRUM; the outside player's sequence on TIMES (enter y.here = A.here, point at ×, click
//   where it was) puts × in on the first click;
// E with a touch screen (390 px): the "?" toggle makes a tap on a tile show its help and put nothing in;
//   turning it off makes a tap insert again; from the keyboard, focus shows the help;
// G/W every published job (TAKINGS, SPAN, DOT, TURN and ROOT among them) at 1366x768 and 390x844, fresh and
//   with the Bureau's program stored: the program's head and first block (or add-a-block row, or first
//   starter tile) are in view (at 390: above the tiles), an open step box is whole in view and not under the
//   tiles, and the tiles' tray cuts no row;
// F the title screen at 320, 390 and 430 px (also ?typed): the title and the subtitle are inside the viewport;
// D the top bar shows the machine's digits from the job (DOT 3, TAKINGS 4, TURN 6), also at 390 px.
//   CHROMIUM=/usr/bin/google-chrome node scripts/frames-ui-check-layout.mjs
//   SHOTS=/data/tmp/machine-epsilon-ui/w4  also saves layout-*.png there
import { join } from 'node:path';
import { open } from './frames-ui-lib.mjs';
import { frameJob, textOf, referenceOf, publishedList } from '../src/ui/frames-adapter.js';

const f = await open();
const { t, page, ok, eq, S, count, settle, fresh, setStored, theme } = f;
// ONLY=A,W runs only those sections (while working on one)
const only = (k) => !process.env.ONLY || process.env.ONLY.split(',').includes(k);
const shot = async (name) => { if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `layout-${name}.png`) }); };

/**
 * Every shown tile's box (not those folded away under "N more"), relative to the tiles' area and its own
 * scroll (on a wide screen the tiles scroll inside the tray), and the tray's height.
 */
const tileBoxes = () => S(() => {
  const pal = document.querySelector('.fr-palette'), g = pal.querySelector('.fr-groups'), q = g.getBoundingClientRect();
  const boxes = [...pal.querySelectorAll('[data-tile]')].filter((b) => b.checkVisibility()).map((b) => {
    const r = b.getBoundingClientRect();
    return [b.dataset.tile, Math.round(r.left - q.left), Math.round(r.top - q.top + g.scrollTop), Math.round(r.width), Math.round(r.height)];
  });
  return { h: Math.round(pal.getBoundingClientRect().height), boxes };
});
const glossText = () => S(() => document.querySelector('.fr-palette .fr-gloss')?.textContent || '');

/** Open the job with one block and the step bar open in it (so the tray shows the block's parts). */
async function openWithBlock(id) {
  await fresh(`#job/${id}`); await settle(300);
  await page.click('[data-add-block="0"][data-parent=""]'); await settle(200);
  if (!(await count('input[data-step-input]'))) { await page.click('[data-add-step]'); await settle(150); }
}

// ---- A. tile help never moves a tile
if (only('A')) for (const [width, height] of [[390, 844], [1366, 768]]) {
  await page.setViewportSize({ width, height });
  for (const id of ['times', 'takings', 'spectrum']) {
    await openWithBlock(id);
    const rest = await tileBoxes();
    const moved = [];
    let shown = 0;
    for (const [tile] of rest.boxes) {
      // the pointer goes to where the tile is (scrolled into view first); page.hover would wait for a tile that keeps moving
      const c = await S((sel) => { const b = document.querySelector(sel); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, `.fr-palette [data-tile="${CSS_escape(tile)}"]`);
      await page.mouse.move(c[0], c[1]); await settle(40);
      const now = await tileBoxes();
      if ((await glossText()) && (await S(() => document.querySelector('.fr-palette .fr-gloss').classList.contains('on')))) shown++;
      // the boxes relative to the tray, and the tray's height: the page may scroll to reach a tile
      if (now.h !== rest.h || JSON.stringify(now.boxes) !== JSON.stringify(rest.boxes)) moved.push(tile);
    }
    ok(moved.length === 0 && shown === rest.boxes.length, `${width} px, ${id}: pointing at each of ${rest.boxes.length} tiles shows its help (${shown}) and moves no tile${moved.length ? ` (moved: ${moved.join(' ')})` : ''}`);
  }
}

// the outside player's sequence: TIMES at 390, y.here = A.here, point at ×, click where it was
if (only('A')) {
await page.setViewportSize({ width: 390, height: 844 });
await openWithBlock('times');
await page.fill('input[data-step-input]', 'y.here = A.here'); await settle(150);
await S(() => document.querySelector('.fr-palette [data-tile="*"]').scrollIntoView({ block: 'center' })); await settle(100);
const xb = await S(() => { const r = document.querySelector('.fr-palette [data-tile="*"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
await page.mouse.move(xb[0], xb[1]); await settle(200);
await shot('times-hover-390');
await page.mouse.click(xb[0], xb[1]); await settle(200);
const typed = (await page.inputValue('input[data-step-input]')).trim();
ok(/^y\.here = A\.here\s*\*$/.test(typed), `TIMES at 390: one click on × where it was before its help showed puts it in ("${typed}")`);
}

// ---- E. a touch screen: "?" makes a tap on a tile show its help and put nothing in; keyboard focus shows it too
if (only('E')) {
  const tc = await t.ctx.browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' });
  const tp = await tc.newPage();
  const errs = []; tp.on('pageerror', (e) => errs.push(String(e)));
  await tp.goto(t.url('#job/times', { frames: true }));
  await tp.waitForFunction(() => window.__app && window.__app.screen, null, { timeout: 15000 }); await tp.waitForTimeout(300);
  await tp.tap('[data-add-block="0"][data-parent=""]'); await tp.waitForTimeout(200);
  if (!(await tp.locator('input[data-step-input]').count())) { await tp.tap('[data-add-step]'); await tp.waitForTimeout(150); }
  const tile = '.fr-palette [data-tile="*"]';
  const gl = () => tp.evaluate(() => { const g = document.querySelector('.fr-palette .fr-gloss'); return { on: g.classList.contains('on'), text: g.textContent }; });
  const where = () => tp.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }, tile);
  ok(/\?/.test((await gl()).text), `touch: the help line says how to read a tile's help with a finger ("${(await gl()).text}")`);
  await tp.locator('[data-explain]').scrollIntoViewIfNeeded(); await tp.tap('[data-explain]'); await tp.waitForTimeout(100);
  eq(await tp.getAttribute('[data-explain]', 'aria-pressed'), 'true', 'touch: tapping ? turns the tile help on');
  await tp.locator(tile).scrollIntoViewIfNeeded(); await tp.waitForTimeout(80);
  const before = await tp.inputValue('input[data-step-input]'), at = await where();
  await tp.tap(tile); await tp.waitForTimeout(150);
  const tip = await tp.getAttribute(tile, 'data-tip'), g1 = await gl();
  ok(g1.on && g1.text === tip && tip.length > 0, `touch: with ? on, a tap on × shows its help ("${g1.text.slice(0, 50)}…")`);
  eq(await tp.inputValue('input[data-step-input]'), before, 'touch: with ? on, the tap puts nothing in the step');
  eq(JSON.stringify(await where()), JSON.stringify(at), 'touch: showing the help moves no tile');
  if (process.env.SHOTS) await tp.screenshot({ path: join(process.env.SHOTS, 'layout-touch-explain-390.png') });
  await tp.locator('[data-explain]').scrollIntoViewIfNeeded(); await tp.tap('[data-explain]'); await tp.waitForTimeout(100);
  eq(await tp.getAttribute('[data-explain]', 'aria-pressed'), 'false', 'touch: tapping ? again turns it off');
  await tp.locator(tile).scrollIntoViewIfNeeded(); await tp.tap(tile); await tp.waitForTimeout(150);
  ok(/\*\s*$/.test(await tp.inputValue('input[data-step-input]')), `touch: with ? off, a tap on × puts it in ("${await tp.inputValue('input[data-step-input]')}")`);
  eq(errs.length, 0, `touch: no page errors${errs.length ? ` (${errs[0]})` : ''}`);
  await tc.close();
  // the keyboard (desktop): a tile with focus shows its help
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWithBlock('times');
  await page.focus(tile); await settle(100);
  const g2 = await S(() => { const g = document.querySelector('.fr-palette .fr-gloss'); return { on: g.classList.contains('on'), text: g.textContent }; });
  ok(g2.on && g2.text === (await page.getAttribute(tile, 'data-tip')), `keyboard: a tile with focus shows its help ("${g2.text.slice(0, 50)}…")`);
}

// ---- G and W. every published job, fresh and with the Bureau's program stored: the program's head and its
// first block (or the add-a-block row) are in view when the job opens; the tray cuts no row of tiles
/**
 * In the page: { head, first, cut, step }. head, first: the routine's head and its first block's head (or the
 * add-a-block row) lie whole inside the window and every box that clips them (the left column's scroll on a
 * wide screen); cut: tiles the tray's own edge cuts in two; step: the open step box, when there is one, whole
 * in view (null when none is open).
 */
const layout = () => S(() => {
  const clip = (el, stop = null) => {   // stop: only the boxes inside it clip (else also the window)
    let top = stop ? -Infinity : 0, bottom = stop ? Infinity : innerHeight;
    for (let p = el.parentElement; p && p !== stop; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === 'contents' || !/(auto|scroll|hidden)/.test(s.overflowY)) continue;
      const q = p.getBoundingClientRect(); top = Math.max(top, q.top); bottom = Math.min(bottom, q.bottom);
    }
    return [top, bottom];
  };
  const whole = (el) => { if (!el) return false; const r = el.getBoundingClientRect(), [top, bottom] = clip(el); return r.height > 0 && r.top >= top - 1 && r.bottom <= bottom + 1; };
  const card = document.querySelector('.fr-routine');
  const head = card?.querySelector('.fr-rhead');
  const first = card?.querySelector(':scope > .fr-block > .fr-bhead, :scope > .fr-empty .fr-btiles > :first-child, :scope > .fr-addblock');
  const pal = document.querySelector('.fr-palette'), left = document.querySelector('.fr-left');
  const cut = [];
  if (!pal.classList.contains('folded')) for (const b of pal.querySelectorAll('.fr-groups [data-tile], .fr-groups summary')) {
    if (!b.checkVisibility()) continue;
    const r = b.getBoundingClientRect(), [top, bottom] = clip(b, pal.parentElement);   // the tray's own edges only
    if ((r.top < bottom - 1 && r.bottom > bottom + 1) || (r.top < top - 1 && r.bottom > top + 1)) cut.push(`${b.dataset.tile || 'more'} (top ${Math.round(r.top)}, clip ${Math.round(top)} to ${Math.round(bottom)})`);
  }
  const comp = document.querySelector('.fr-composer');
  // narrow: one scrolling column, the program above the tiles; the tiles must not come before or over it
  const above = (el) => !!el && el.getBoundingClientRect().bottom <= pal.getBoundingClientRect().top + 1;
  const seen = innerWidth >= 1000 ? whole : above;
  return { head: seen(head), first: seen(first), cut, step: comp ? whole(comp) && (innerWidth < 1000 || comp.getBoundingClientRect().bottom <= pal.getBoundingClientRect().top + 1) : null };
});
const published = publishedList().filter((e) => !e.hidden && e.frames !== false).map((e) => e.id);
if (only('W')) for (const [width, height] of [[1366, 768], [390, 844]]) {
  await page.setViewportSize({ width, height });
  const bad = [];
  for (const id of published) {
    for (const state of ['fresh', 'stored']) {
      await fresh(''); await settle(100);
      await setStored(id, 0, state === 'fresh' ? null : referenceOf(frameJob(id)));
      await fresh(`#job/${id}`); await settle(250);
      let L = await layout();
      if (!L.head || !L.first || L.cut.length) { await settle(600); L = await layout(); }   // a late font or resize
      if (!L.head || !L.first || L.cut.length) bad.push(`${id} ${state}${L.head ? '' : ' head'}${L.first ? '' : ' first'}${L.cut.length ? ` cut ${L.cut.length}: ${L.cut.slice(0, 2).join(' ')}` : ''}`);
      const pic = process.env.SHOTS && ['dot', 'small-pivot', 'span', 'takings', 'mirror', 'standing-order'].includes(id);
      if (pic) await shot(`${id}-${state}-${width}`);
      // with a program: open the step box at the end of the first block; it is whole in view, not under the tiles
      if (state === 'stored' && await count('.fr-routine > .fr-block [data-add-step]')) {
        await page.click('.fr-routine > .fr-block [data-add-step]'); await settle(250);
        const S2 = await layout();
        if (S2.step === false) bad.push(`${id} step box`);
        if (pic) await shot(`${id}-step-${width}`);
      }
    }
  }
  ok(!bad.length, `${width}x${height}: on all ${published.length} jobs, fresh and with the program stored, the program's head and first block (or add-a-block row) are in view${width < 1000 ? ' above the tiles' : ''}, an open step box is whole in view, and the tray cuts no tile row${bad.length ? ` (${bad.length} not: ${bad.join('; ')})` : ''}`);
}

// ---- F. the title screen at phone widths: the title and subtitle are whole inside the window, above the card
const titleBoxes = () => S(() => {
  const R = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; };
  return { h1: R('.title-head h1'), sub: R('.title-sub'), card: R('.title-card'), w: innerWidth, h: innerHeight, text: document.querySelector('.title-head h1')?.textContent };
});
if (only('F')) {
  for (const [width, height, game] of [[390, 844, 'frames'], [320, 568, 'frames'], [430, 932, 'frames'], [390, 844, 'typed'], [320, 568, 'typed']]) {
    await page.setViewportSize({ width, height });
    await f.leave(); await t.open('', { frames: game === 'frames' }); await settle(200);
    const B = await titleBoxes();
    const inside = (x) => x && x.w > 20 && x.l >= 0 && x.r <= B.w && x.t >= 0 && x.b <= B.h;
    ok(inside(B.h1) && inside(B.sub) && B.sub.b <= B.card.t, `${game} title screen at ${width}x${height}: "${B.text}" and its subtitle are whole in the window, above the card`);
    if (game === 'frames' && width !== 430) for (const th of ['light', 'dark']) { await theme(th); await settle(100); await shot(`title-${width}-${th}`); }
    await theme('light');
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await f.leave(); await t.open('', { frames: true }); await settle(200);
  const W = await titleBoxes();
  ok(W.h1 && W.h1.w <= 2, 'title screen at 1366x768: the picture carries the title (the plate is for screen readers only)');
  ok(/1958/.test(await S(() => document.querySelector('.title-card p').textContent)), 'the title screen still says the year');
}

// ---- D. the top bar shows the machine's digits in this job, from the job's P
if (only('D')) for (const [width, height] of [[1366, 768], [390, 844]]) {
  await page.setViewportSize({ width, height });
  for (const id of ['dot', 'takings', 'turn']) {
    const d = textOf(frameJob(id)).digits;
    await fresh(`#job/${id}`); await settle(200);
    const shown = await S(() => { const e = document.querySelector('.topbar .fr-digits'); if (!e) return null; const v = [...e.children].find((c) => c.checkVisibility()); const r = e.getBoundingClientRect(), b = document.querySelector('.topbar').getBoundingClientRect(); return { text: v?.textContent, inside: r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= b.top && r.bottom <= b.bottom }; });
    const want = width < 700 ? `${d} digits` : `${d} significant digits`;
    ok(shown && shown.text === want && shown.inside, `${width} px, ${id.toUpperCase()} (P = ${d}): the top bar shows "${shown?.text}" whole`);
    if (id === 'takings') for (const th of ['light', 'dark']) { await theme(th); await settle(100); await shot(`digits-${width}-${th}`); }
    await theme('light');
  }
  // every job: the digits whole in the bar; titles the bar cuts (shown for information)
  const cutTitles = [], hidden = [];
  for (const id of published) {
    await f.t.job(id); await settle(60);
    const r = await S(() => { const e = document.querySelector('.topbar .fr-digits'), j = document.querySelector('.crumb .job'), c = document.querySelector('.crumb').getBoundingClientRect(); const q = e?.getBoundingClientRect(); return { ok: !!q && q.width > 0 && q.left >= c.left - 1 && q.right <= c.right + 1, cut: j.scrollWidth > j.clientWidth + 1 }; });
    if (!r.ok) hidden.push(id); if (r.cut) cutTitles.push(id);
  }
  ok(!hidden.length, `${width} px: every job shows its digits whole in the top bar${hidden.length ? ` (not: ${hidden.join(' ')})` : ''}`);
  console.log(`     ${width} px: ${cutTitles.length} job titles end in "…" in the top bar${cutTitles.length ? `: ${cutTitles.join(' ')}` : ''}`);
}

function CSS_escape(s) { return s.replace(/["\\]/g, '\\$&'); }

await t.done();
