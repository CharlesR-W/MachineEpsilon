// UI check of the arrays' Drift colouring (src/ui/frames/arrays.js, scale from the adapter's driftAllowance),
// in a real browser:
//  1 RESIDUE, the one-step program r = b − wide(A × x), test "extreme column scales", last step, Drift on: the
//    entry of r furthest over its own allowance has the strongest colour of r, and the legend states the
//    scale with a number ("at or past each entry's own allowance (r[1]: …)") and that entry's multiple
//  2 REFINE, a single solve (fails), test "sensitive, 2 by 2": x is scaled by one allowance, said with its number;
//    the worst entry of x is the darkest of x; the other arrays are scaled by the largest drift shown
//  3 1366 × 768 and 390 × 844, light and dark: no page error, no sideways scroll
//   CHROMIUM=/usr/bin/google-chrome node scripts/frames-ui-check-drift.mjs
//   SHOTS=/data/tmp/machine-epsilon-ui/w4/z  also saves drift-<job>-<width>-<theme>.png there
import { join } from 'node:path';
import { open } from './frames-ui-lib.mjs';
import { frameJob, testsFor, programOf, mainName } from '../src/ui/frames-adapter.js';

const { t, page, ok, eq, S, text, settle, fresh, setStored, sideways, theme } = await open();
const SHOTS = process.env.SHOTS || null;

/** Open a job with a one-block program, on a named test, at its last step, with Drift on. */
async function show(id, orders, testName) {
  const job = frameJob(id), ti = testsFor(job).findIndex((x) => x.name === testName);
  ok(ti >= 0, `${id} has the test "${testName}"`);
  await fresh('#board'); await settle(200);
  await setStored(id, 0, programOf(job, { [mainName(job)]: [{ kind: 'once', orders }] }));
  await S(([k, i]) => sessionStorage.setItem(k, String(i)), [`fr-test:${id}`, ti]);
  await fresh(`#job/${id}`); await theme('light');
  await page.waitForSelector('[data-fa="drift"]', { timeout: 20000 });
  await page.waitForFunction(() => document.querySelector('.fa-grid .fa-c'), null, { timeout: 20000 }).catch(() => {});
  await settle(1000);
  // a one-step program may already show its last stop (then the button is off)
  if (await S(() => !document.querySelector('[data-fa="last"]')?.disabled)) { await page.click('[data-fa="last"]'); await settle(300); }
  await page.click('[data-fa="drift"]'); await settle(300);
}
/** Each cell of an array: [i, j, fill colour, darkness 0..1 (1 − luminance)] in the DOM grid. */
const cells = (name) => S((n) => [...document.querySelectorAll(`.fa-grid .fa-c[data-a="${n}"]`)].map((c) => {
  const f = getComputedStyle(c).getPropertyValue('--fa-fill').trim();
  const m = f.match(/\d+(\.\d+)?/g);
  const L = m ? (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 : 1;
  return [+c.dataset.i, +c.dataset.j, f, c.classList.contains('tint') ? 1 - L : 0];
}), name);
const legend = () => text('[data-fa="legend"]');
const darkness = (cs) => Math.max(...cs.map((c) => c[3]));

// ---- 1. RESIDUE
await page.setViewportSize({ width: 1366, height: 768 });
await show('residue', ['r = b - wide(A * x)'], 'extreme column scales');
let L = await legend();
ok(/strongest colour in r: at or past each entry’s own allowance \(r\[\d\]: [\d.]+( × 10[⁻⁰-⁹]+)?\)/.test(L || ''), `RESIDUE: the legend states r's scale with a number: "${L}"`);
ok(/faintest colour: 1\/10,000 of the strongest/.test(L || ''), 'and what the faintest colour means');
const named = /(r\[\d\]) is off by ([^,]+), ([\d.,]+)× its allowance/.exec(L || '');
ok(!!named && parseFloat(named[3]) > 1, `and names the entry furthest over its allowance: "${named?.[0]}"`);
let r = await cells('r');
eq(r.length, 3, 'r has 3 entries');
const fails = r.find((c) => named && c[0] === +named[1].match(/\d+/)[0] - 1);
ok(!!fails && fails[3] === darkness(r) && fails[3] > 0.5, `the entry furthest over its allowance (${named?.[1]}) has the strongest colour of r, a dark one (darkness ${r.map((c) => c[3].toFixed(2)).join(', ')})`);
ok(r.some((c) => c[3] < fails?.[3]), 'an entry under its allowance is paler');
const shots = async (id) => {
  for (const [w, hh] of [[1366, 768], [390, 844]]) {
    await page.setViewportSize({ width: w, height: hh }); await settle(200);
    for (const th of ['light', 'dark']) {
      await theme(th); await settle(250);
      const [sw, iw] = await sideways();
      ok(sw <= iw, `${id}, ${w} px, ${th}: no sideways scroll (${sw}/${iw})`);
      if (SHOTS) {
        await S(() => document.querySelector('[data-fa="legend"]')?.scrollIntoView({ block: 'center' }));
        await settle(150);
        await page.screenshot({ path: join(SHOTS, `drift-${id}-${w}-${th}.png`) });
      }
    }
  }
  await theme('light'); await page.setViewportSize({ width: 1366, height: 768 }); await settle(200);
};
await shots('residue');

// ---- 2. REFINE, one solve only
await show('refine', ['F = A', 'r = b', 'solve(F, r, x)'], 'sensitive, 2 by 2');
L = await legend();
ok(/strongest colour in x: at or past the allowance, [\d.]+/.test(L || ''), `REFINE: x is scaled by one allowance, said with its number: "${L}"`);
ok(/strongest colour elsewhere: the largest drift shown, [\d.]+/.test(L || ''), 'and the other arrays by the largest drift shown, with its number');
const xn = /(x\[\d\]) is off by [^,]+, ([\d.,]+)× its allowance/.exec(L || '');
ok(!!xn && parseFloat(xn[2]) > 1, `the worst entry of x is named with its multiple: "${xn?.[0]}"`);
const x = await cells('x'), xw = x.find((c) => xn && c[0] === +xn[1].match(/\d+/)[0] - 1);
ok(!!xw && xw[3] === darkness(x) && xw[3] > 0.5, `that entry has the strongest colour of x (darkness ${x.map((c) => c[3].toFixed(2)).join(', ')}; both are over the allowance)`);
await shots('refine');

ok(t.errors.length === 0, `no page errors (${t.errors.slice(0, 2).join(' | ')})`);

await t.done();
