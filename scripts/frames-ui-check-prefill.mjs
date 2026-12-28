// UI check of the program tiles' calls (adapter tilesOf / prefillArgs; program.js insert), in a real browser:
// 1 STANDING ORDER: in lusolve the backsolve tile gives backsolve(A, ‹b›, x) (never p for b), in lufactor
//   backsolve(A, ‹b›, ‹x›): the calls follow the routine the step bar is in;
// 2 the slot is selected after the call goes in; Add refuses it with the plain sentence; a click on the
//   array b fills it; typing over a selected slot works too; the filled step is added;
// 3 REFINE: residual, lusolve and lufactor give slots or the right arrays (lufactor(F, p)); filling
//   residual's four slots by clicks gives residual(A, x, b, r);
// 4 1366x768 and 390x844, light and dark: no page error (SHOTS=<dir> saves prefill-<width>-<theme>.png).
//   CHROMIUM=/usr/bin/google-chrome flock /data/tmp/machine-epsilon-ui/.chrome.lock node scripts/frames-ui-check-prefill.mjs
import { join } from 'node:path';
import { open } from './frames-ui-lib.mjs';
import { frameJob, referenceOf } from '../src/ui/frames-adapter.js';

const { t, page, ok, eq, S, count, settle, fresh, setStored, stored, theme } = await open();
const BAR = 'input[data-step-input]';
const barState = async () => [await page.getAttribute('.fr-barmsg', 'data-state'), (await page.textContent('.fr-barmsg')).trim()];
const selected = () => S((sel) => { const i = document.querySelector(sel); return i.value.slice(i.selectionStart, i.selectionEnd); }, BAR);
const openMore = () => S(() => document.querySelectorAll('.fr-palette details.fr-more').forEach((d) => { d.open = true; }));
const progTile = async (name) => { await openMore(); return S((n) => [...document.querySelectorAll('.fr-palette .fr-prog')].map((b) => b.dataset.tile).find((x) => x.startsWith(`${n}(`)) ?? null, name); };
const clickProg = async (name) => { await openMore(); await page.click(`.fr-palette .fr-prog[data-tile^="${name}("]`); await settle(120); };
const clickTile = async (text) => { await page.click(`.fr-palette [data-tile="${text}"]`); await settle(120); };
const openBar = async (routine) => { await page.click(`.fr-block[data-routine="${routine}"][data-path="0"] [data-add-step]`); await settle(200); };
const FILL = /^Fill in ‹\w+›: pick a part or a name for it\.$/;

// ---- 1. STANDING ORDER: the routine the step bar is in
const so = frameJob('standing-order'), soRef = referenceOf(so);
await fresh('#job/standing-order'); await settle(300);
await setStored('standing-order', 0, { lufactor: soRef.lufactor, lusolve: [{ kind: 'once', orders: ['x = b'] }] });
await fresh('#job/standing-order'); await settle(400);
await openBar('lusolve');
const soCall = await progTile('backsolve');
eq(soCall, 'backsolve(A, ‹b›, x)', 'STANDING ORDER, lusolve: the backsolve tile leaves b open and never offers p for it');
ok(!/\bp\b/.test(soCall || 'p'), 'no column of row markers in the backsolve call');
await page.press(BAR, 'Escape'); await settle(150);
await openBar('lufactor');
eq(await progTile('backsolve'), 'backsolve(A, ‹b›, ‹x›)', 'in lufactor (no column of numbers there) both columns are open');
await page.press(BAR, 'Escape'); await settle(150);

// ---- 2. a slot: selected, refused, filled by a click, or typed over
await openBar('lusolve');
await clickProg('backsolve');
eq((await page.inputValue(BAR)).trim(), 'backsolve(A, ‹b›, x)', 'the tile puts its call in the step bar');
eq(await selected(), '‹b›', 'the slot ‹b› is selected, ready for a click or typing');
let [st, msg] = await barState();
ok(st === 'bad' && msg === 'Fill in ‹b›: pick a part or a name for it.', `the bar says what is missing, plainly: "${msg}" (${st})`);
const before = JSON.stringify(await stored('standing-order'));
await page.click('[data-commit]'); await settle(200);
eq(JSON.stringify(await stored('standing-order')), before, 'Add does not take a step with a slot left');
[st, msg] = await barState();
ok(FILL.test(msg) && !/strange|character|unexpected/i.test(msg), `and refuses it with the plain sentence, not a parser error: "${msg}"`);
await clickTile('b');
eq((await page.inputValue(BAR)).trim(), 'backsolve(A, b, x)', 'a click on the array b fills the slot (not at the caret elsewhere)');
[st] = await barState();
ok(st === 'ok', `the filled step checks (${st})`);
await page.fill(BAR, ''); await settle(80);
await clickProg('backsolve');
await page.keyboard.type('x');
await settle(120);
eq((await page.inputValue(BAR)).trim(), 'backsolve(A, x, x)', 'typing over the selected slot replaces it');
await page.fill(BAR, ''); await settle(80);
await clickProg('backsolve'); await clickTile('b');
await page.click('[data-commit]'); await settle(250);
ok(JSON.stringify(await stored('standing-order')).includes('backsolve(A, b, x)'), 'the filled step is added to lusolve');

// ---- 3. REFINE
await setStored('refine', 0, { refine: [{ kind: 'once', orders: ['F = A'] }] });
await fresh('#job/refine'); await settle(400);
await openBar('refine');
const calls = { residual: await progTile('residual'), lusolve: await progTile('lusolve'), lufactor: await progTile('lufactor') };
eq(calls.residual, 'residual(‹A›, ‹x›, ‹b›, ‹r›)', 'REFINE: residual has four slots (b, x, r and d are all columns of n numbers)');
eq(calls.lusolve, 'lusolve(‹A›, p, ‹b›, ‹x›)', 'lusolve: p (the only column of row markers) and slots');
eq(calls.lufactor, 'lufactor(F, p)', 'lufactor: F (it overwrites its matrix, so not A) and p, never b');
ok(!Object.values(calls).some((c) => ['residual(A, b, x, p)', 'lusolve(A, b, x, p)', 'lufactor(A, b)'].includes(c)), 'none of the reported wrong calls (residual(A, b, x, p), lusolve(A, b, x, p), lufactor(A, b))');
await clickProg('residual');
eq(await selected(), '‹A›', 'the first slot is selected');
for (const name of ['A', 'x', 'b', 'r']) await clickTile(name);
eq((await page.inputValue(BAR)).trim(), 'residual(A, x, b, r)', 'four clicks fill the four slots in order');
[st] = await barState();
ok(st === 'ok', `and the step checks (${st})`);
await page.fill(BAR, ''); await settle(80);
await clickProg('lufactor');
eq((await page.inputValue(BAR)).trim(), 'lufactor(F, p)', 'lufactor goes in whole');
await page.fill(BAR, ''); await settle(80);

// ---- 4. widths and themes, the slot on show
for (const [width, height] of [[1366, 768], [390, 844]]) {
  await page.setViewportSize({ width, height });
  await fresh('#job/refine'); await settle(400);
  await openBar('refine');
  await clickProg('lusolve');
  const errs = t.errors.length;
  for (const th of ['light', 'dark']) {
    await theme(th); await settle(200);
    await S(() => document.querySelector('.fr-barmsg')?.scrollIntoView({ block: 'center' }));
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `prefill-${width}-${th}.png`) });
  }
  const [s2, m2] = await barState();
  ok(t.errors.length === errs && s2 === 'bad' && FILL.test(m2), `${width} px: the slot's sentence shows, light and dark, no page error ("${m2}")`);
  await theme('light');
}
ok(await count('.fr-palette') === 1, 'the palette is still there');

await t.done();
