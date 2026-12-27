// UI check of the Frames manual (src/ui/frames/manual.js), in a real browser:
// 1 the menu has a Manual entry that opens it; Esc closes it and the job screen is back;
// 2 F1 opens it on the job screen and on the board;
// 3 it is short (at most 650 words, the key table and the live picture's labels included);
// 4 the live picture: › moves the loop's position, the mode buttons recut A, pointing at a part lights its cells;
// 5 1366 px and 390 px wide, light and dark: no sideways scroll, no page error, the colours change.
//   CHROMIUM=/usr/bin/google-chrome node scripts/frames-ui-check-manual.mjs
//   SHOTS=/data/tmp/machine-epsilon-ui  also saves manual-<width>-<theme>.png there
import { join } from 'node:path';
import { open } from './frames-ui-lib.mjs';

const { t, page, ok, eq, S, count, text, settle, fresh, sideways, theme, bg } = await open();
const SHEET = '.sheet[data-manual="frames"]';
const isOpen = async () => (await count(SHEET)) === 1;

// ---- 1. the menu entry; Esc
await fresh('#job/dot'); await settle(300);
await page.click('[data-nav="menu"]'); await settle(150);
const entry = page.locator('.menu-pop [role="menuitem"]', { hasText: 'Manual' });
ok(await entry.count() === 1, 'the menu has a Manual entry');
await entry.click(); await settle(250);
ok(await isOpen(), 'the menu entry opens the Frames manual');
ok(!/python|def |print\(/i.test(await text(SHEET) || ''), 'the manual does not teach the typed game');
await page.keyboard.press('Escape'); await settle(200);
ok(!await isOpen() && await count('.overlay') === 0, 'Esc closes it');
eq(await S(() => window.__app.screen?.job?.id ?? null), 'dot', 'the job screen is still there after closing');

// ---- 2. F1, on the job screen and on the board
await page.keyboard.press('F1'); await settle(250);
ok(await isOpen(), 'F1 opens it on the job screen');
await page.keyboard.press('Escape'); await settle(200);
await fresh('#board'); await settle(300);
await page.keyboard.press('F1'); await settle(250);
ok(await isOpen(), 'F1 opens it on the board');

// ---- 3. length
const words = await S((sel) => document.querySelector(sel).querySelector('.sheet-body').innerText.split(/\s+/).filter((w) => /[\w']/.test(w)).length, SHEET);
ok(words <= 650, `at most 650 words (${words})`);
const heads = await S((sel) => [...document.querySelectorAll(`${sel} h3`)].map((x) => x.textContent), SHEET);
eq(heads, ['Loops', 'Parts', 'Steps', 'Tiles', 'Time, size and error', 'Rounding', 'Watching a run', 'Keys'], 'its sections, in order');

// ---- 4. the live picture
const live = `${SHEET} [data-fm="live"]`;
const hereAt = () => S((s) => { const c = document.querySelector(`${s} .fa-c.here, ${s} .fa-c.cross[data-part="here"]`); return c ? [+c.dataset.i, +c.dataset.j] : null; }, live);
eq(await hereAt(), [1, 1], 'along the diagonal at position 2, A.here is the entry (2, 2)');
await page.click(`${live} [data-fm="next"]`); await settle(100);
eq(await hereAt(), [2, 2], '› moves it to (3, 3)');
await page.click(`${live} [data-mode="rows"]`); await settle(100);
const rowsHere = await S((s) => [...document.querySelectorAll(`${s} .fa-c[data-part="here"]`)].map((c) => +c.dataset.i), live);
ok(rowsHere.length === 4 && rowsHere.every((i) => i === 2), `over the rows, A.here is the whole of row 3 (${rowsHere})`);
await page.hover(`${live} .fa-chip[data-part="above"]`); await settle(100);
eq(await S((s) => document.querySelectorAll(`${s} .fa-c.lit`).length, live), 8, 'pointing at A.above lights the 8 cells of rows 1 and 2');
ok(/rows above the current row/.test(await text(`${live} .fm-say`) || ''), `and says what it is: "${await text(`${live} .fm-say`)}"`);
await page.click(`${live} [data-fm="next"]`); await settle(100);
await page.hover(`${live} .fa-chip[data-part="below"]`); await settle(100);
ok(/empty/.test(await text(`${live} .fm-say`) || ''), `at the last row, A.below is called empty: "${await text(`${live} .fm-say`)}"`);
ok(await S((s) => document.querySelector(`${s} [data-fm="next"]`).disabled, live), '› is off at the last position');

// ---- 5. widths and themes
for (const [width, height] of [[1366, 768], [390, 844]]) {
  await page.setViewportSize({ width, height });
  await fresh('#job/dot'); await settle(300);
  await page.keyboard.press('F1'); await settle(300);
  const errs = t.errors.length, colours = [];
  for (const th of ['light', 'dark']) {
    await theme(th); await settle(200);
    colours.push(await bg());
    const [sw, iw] = await sideways();
    const inner = await S((sel) => { const d = document.querySelector(`${sel} .fm-doc`); return [d.scrollWidth, d.clientWidth]; }, SHEET);
    ok(sw <= iw && inner[0] <= inner[1], `${width} px, ${th}: no sideways scroll (page ${sw}/${iw} px, manual ${inner[0]}/${inner[1]} px)`);
    if (process.env.SHOTS) {
      await page.screenshot({ path: join(process.env.SHOTS, `manual-${width}-${th}.png`) });
      for (const id of ['parts', 'steps', 'figures']) {
        await S(([sel, x]) => { document.querySelector(`${sel} #fm-${x}`).scrollIntoView({ block: 'start' }); }, [SHEET, id]); await settle(150);
        await page.screenshot({ path: join(process.env.SHOTS, `manual-${width}-${th}-${id}.png`) });
      }
      await S((sel) => { document.querySelector(`${sel} .fm-doc`).scrollTop = 0; }, SHEET);
    }
  }
  ok(t.errors.length === errs && colours[0] !== colours[1], `${width} px: the manual renders in light and dark (${colours.join(' / ')})`);
  await theme('light');
}

await t.done();
