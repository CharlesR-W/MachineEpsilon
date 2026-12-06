// Track 12 · Small routines (Mark II, 4 digits). The approximations inside real numerical
// subroutines: reciprocal and root without a divider, scaling, argument reduction, even error,
// summing in a tree. Design: docs/expansion/track-12.md.
//
// Departures from the design (engine figures, 2026-12-05):
// - Sweeps are sampled, not exhaustive. ROOT ships every 21st 4-digit a of [1, 100) and [0.01, 1),
//   GROWTH every 27th x, TEN TO THE K and ANGLE every 33rd, each plus every value at which a listed
//   control fails. Exhaustive decks put the intended TIME at 3.2M, 6.4M, 3.2M and 2.1M cycles and
//   added about 27 s to the test suite; now 334k, 276k, 111k and 79k. The intended routine is still
//   run on every 4-digit value by test/curriculum-ch12.test.js, and with CH12_EVERY=1 so are the
//   passing alternatives, the Bureau routine and the controls. The cost: a shortcut fitted to the
//   sampled deck (a threshold placed between two shipped values) can pass. The five such programs
//   the accuracy review built are kept as controls, with their failing values on the decks.
// - TAKINGS's w arrives holding old numbers on every deck (the design gave blank scratch).
// - ANGLE runs x = 10 before x = 3, so the series first fails on the deck its first memo names.
// - LENGTH has one more deck ('one and nine at 0.0354') for a cutoff of 0.0349 of the largest.
import { card, round, scalar, vector, verdict, tableDriver, machineOps } from './util.js';

const P = 4;
const NO_UNITS = ['/', 'sqrt'];

export const chapter = {
  id: 'ch12', number: 12, title: 'Small routines', machine: 'Mark II', precision: P, track: 'small-routines', after: [0],
  intro: `<p>The Mark II has no divider and no square-root unit. Division, square roots and everything
built on them are routines in the Tables Division's library, and every client calls them with
numbers of any size. In this track you write those routines with <code>+</code>, <code>&minus;</code>
and <code>&times;</code>, and find out why the ones in real libraries look the way they do.</p>`,
};

// ------------------------------------------------------------------ shared machinery

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/** A machine number for a message: 4 significant digits, never e-notation (5.3 × 10⁻⁴). */
export function fmtValue(x) {
  if (x === null || x === undefined || Number.isNaN(x)) return '—';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  if (x === 0) return '0';
  const a = Math.abs(x), neg = x < 0 ? '−' : '';
  if (a >= 0.001 && a < 100000) return neg + String(Number(a.toPrecision(4)));
  const [m, e] = a.toExponential(3).split('e');
  return `${neg}${Number(m)} × 10${[...String(Number(e))].map((c) => SUP[c]).join('')}`;
}
/** A percentage for a message, 2 significant digits. */
const pct = (e) => fmtValue(Number((100 * e).toPrecision(2)));

/** Every number with 4 significant digits in [lo, hi), in increasing order (lo > 0). */
export function grid(lo, hi) {
  const out = [];
  let e = Math.floor(Math.log10(lo));
  let m = Math.round(lo / 10 ** (e - P + 1));
  for (;;) {
    if (m >= 10 ** P) { m = 10 ** (P - 1); e++; }
    const x = Number(`${m}e${e - P + 1}`);
    if (x >= hi) break;
    out.push(x); m++;
  }
  return out;
}
/** Every 4-digit x with lo ≤ |x| ≤ hi, positive then negative, then 0. */
export const bothSigns = (lo, hi) => { const g = [...grid(lo, hi), hi]; return [...g, ...g.map((x) => -x), 0]; };
/**
 * A shipped deck drawn from an every-4-digit list: every `stride`-th value, the list's ends, and
 * `extra` (values that must stay on the deck), in the list's order. The test file runs the whole list.
 */
export function sample(values, stride, extra = []) {
  const keep = new Set(extra);
  return values.filter((x, i) => i % stride === 0 || i === values.length - 1 || keep.has(x));
}
/** ±x for m log-spaced x in [lo, hi], then 0 and ±10⁻³⁰⁰ (the machine's smallest number). */
export function nearZero(lo, hi, m) {
  const out = [];
  for (let i = 0; i < m; i++) { const x = round(10 ** (Math.log10(lo) + (Math.log10(hi) - Math.log10(lo)) * i / (m - 1)), P); out.push(x, -x); }
  return [...new Set(out), 0, 1e-300, -1e-300];
}

/** 1/k! to four digits, k = 0 … 40: the vector c of GROWTH, TEN TO THE K and ANGLE. */
export const FACT = (() => { let f = 1; const c = []; for (let k = 0; k <= 40; k++) { if (k > 0) f *= k; c.push(round(1 / f, P)); } return c; })();

/**
 * The fields every table job shares: a driver that calls `routine` once per value with a per-value
 * cycle and step allowance, rows that carry the signed error measure, a check that takes the worst
 * row, and two pictures (error and cycles at each value).
 *   exact(v) → the true answer; err(y, v) → the signed error measure (relative unless stated);
 *   tol: the allowed |err|; label: the verdict's noun phrase; name: the input's name;
 *   explain(row) → the message naming where the worst error is.
 */
function sweep({ routine, input = 'a', args = (v) => [v], exact, err, tol, label, perCycles, perSteps, explain, unit, plot = {} }) {
  const errOf = err || ((y, v) => { const t = exact(v); return t === 0 ? (y === 0 ? 0 : Infinity) : (y - t) / t; });
  const clip = 10 * tol;
  return {
    driver: tableDriver({
      routine, args, values: (t) => t.values, cycles: perCycles, steps: perSteps, format: fmtValue,
      row: (v, [y]) => ({ at: v, value: y, error: errOf(y, v) }),
    }),
    table: { by: 'error', limit: 2000 },
    check(test, mem, info) {
      const rows = info.table;
      if (!rows.length) return { ok: false, label, message: 'no value was run' };
      let worst = -1, at = rows[0];
      for (const r of rows) { const e = Number.isNaN(r.error) ? Infinity : Math.abs(r.error); if (e > worst) { worst = e; at = r; } }
      if (!Number.isFinite(worst)) return { ok: false, label, message: `At ${input} = ${fmtValue(at.at)} the routine returned ${fmtValue(at.value)}; the answer is ${fmtValue(exact(at.at))}` };
      return verdict(worst, tol, label, explain(at), { percent: true });
    },
    views: [
      { kind: 'plot', title: `error at each ${input}`,
        about: `One point for each value of ${input} on the deck: the error of the routine's answer, in % of ${unit}. The dashed lines are the error allowed. An error beyond ${pct(clip)} % is drawn on the edge.`,
        data(test, mem, info) {
          const rows = info.table;
          if (!rows.length) return null;
          let off = 0;
          const y = rows.map((r) => {
            if (!Number.isFinite(r.error)) { off++; return null; }
            const e = Math.max(-clip, Math.min(clip, r.error));
            if (e !== r.error) off++;
            return 100 * e;
          });
          return { x: rows.map((r) => r.at), series: [{ label: `error, % of ${unit}`, y }], points: true,
            lines: [{ y: 100 * tol, label: 'allowed' }, { y: -100 * tol }], xlabel: input, ylabel: '%',
            caption: `${rows.length} values` + (off ? ` · ${off} off the scale, drawn on the edge` : ''), ...plot };
        } },
      { kind: 'plot', title: `cycles at each ${input}`,
        about: `One point for each value of ${input} on the deck: the cycles that call took. The dashed line is the ${perCycles} allowed for one value.`,
        data(test, mem, info) {
          const rows = info.table;
          if (!rows.length) return null;
          return { x: rows.map((r) => r.at), series: [{ label: 'cycles', y: rows.map((r) => r.cycles) }], points: true,
            lines: [{ y: perCycles, label: 'allowed' }], xlabel: input, ylabel: 'cycles', logx: plot.logx };
        } },
    ],
  };
}
/**
 * A deck of values for a table job. The driver enforces the per-value allowances; the deck's caps
 * are their totals, so a call that never returns stops when the whole deck's allowance is spent
 * (on a deck of one value, at that value's allowance).
 */
const tdeck = (name, values, perCycles, perSteps, extra = {}) => ({
  name, values, cycleCap: values.length * perCycles, stepCap: values.length * perSteps, ...extra,
});

// ------------------------------------------------------------------ 12.1 NEAR ONE

const NEAR_TOL = 0.003, NEAR_C = 20, NEAR_S = 100;
const NEAR_SRC = {
  intended: `t = 1.0 - a\nx = 1.0 + t * (1.0 + t * (1.0 + t))\nreturn x\n`,
  naive: `x = 2.0 - a\nreturn x\n`,
  twoTerms: `t = 1.0 - a\nx = 1.0 + t * (1.0 + t)\nreturn x\n`,
  powers: `t = 1.0 - a\np = 1.0\nx = 1.0\nfor k in range(6):\n    p = p * t\n    x = x + p\nreturn x\n`,
  corrections: `x = 2.0 - a\nfor k in range(2):\n    x = x * (2.0 - a * x)\nreturn x\n`,
  lookup: `A = a * 10000\nlo = 9000\nhi = 11001\nwhile hi - lo > 1:\n    m = (lo + hi) // 2\n    if A < m:\n        hi = m\n    else:\n        lo = m\nq = 100000000 // lo\nx = q * 0.0001\nreturn x\n`,
  halving: `lo = 0.9\nhi = 1.12\nfor k in range(11):\n    m = (lo + hi) * 0.5\n    if a * m < 1:\n        lo = m\n    else:\n        hi = m\nx = (lo + hi) * 0.5\nreturn x\n`,
};

export const nearOne = {
  id: 'near-one', chapter: 12, order: 1, title: 'NEAR ONE',
  brief: card({
    ret: `Return <code>x</code> = 1/a.`,
    budget: `At most ${NEAR_C} cycles and ${NEAR_S} steps for each value of <code>a</code>, and SIZE at most 20.`,
    given: `<code>a</code>, one number with 0.9 &le; a &le; 1.1. A deck is a list of values of
<code>a</code>, and your routine is called once for each. The machine has no divider:
<code>/</code> and <code>sqrt</code> are not available.`,
    accept: `|x &minus; 1/a| &le; ${NEAR_TOL} &times; (1/a) for every value of a on the deck.`,
    acceptPlain: `For every value of a, <code>x</code> must be within 0.3 % of 1/a.`,
    note: `Once accepted, this routine is filed in the library as <code>x = near(a)</code>, for
0.9 &le; a &le; 1.1.`,
    from: 'Tables Division, subroutine library',
    body: `<p>Every division a client's program needs goes through a library routine. This first one
is for numbers that are already close to 1, such as the ratio of two readings of one gauge.</p>`,
    acceptedNote: `Filed in the library as <code>x = near(a)</code>. 1/(1 &minus; t) = 1 + t + t&sup2; + &hellip;
is the geometric series; in NO DIVIDER it becomes the step that machines without a divider used, from
EDSAC to the Cray-1.`,
  }),
  hints: [
    `<p>On the deck <em>a = 1.1</em> the routine returns 0.9, and 1/1.1 = 0.9091. In the picture of
<em>every a</em> the error is near 0 around a = 1 and grows on both sides, faster the further a is
from 1; rounding in the last digit scatters the points a little around that curve.</p>`,
    `<p>2 &minus; a is the straight line that touches 1/a at a = 1. It is exact there, and its error
grows like the square of the distance from 1: (2 &minus; a)&middot;a = 1 &minus; (a &minus; 1)&sup2;.
You need a formula that also follows the curve of 1/a.</p>`,
    `<p>Put t = 1 &minus; a. Then 1/a = 1/(1 &minus; t) = 1 + t + t&sup2; + t&sup3; + &hellip;, and
for |t| &le; 0.1 each term is at most a tenth of the one before. Three or four terms are enough at
four digits. Evaluate them nested, 1 + t&middot;(1 + t&middot;(1 + t)), so each term costs one
multiplication and one addition.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'near-one:no-divider', manual: 'builtins',
        html: `In this track <code>/</code> and <code>sqrt</code> are compile errors: the machine has no
divider and no root unit. Whole-number <code>//</code> and <code>%</code> still work. Your routine
gets one number, returns one number, and is called once for every value on the deck.`,
        code: `h = a * a - 1.0\nreturn h` },
    ],
  },
  precision: P, features: [], disabled: NO_UNITS, library: [], dims: [],
  routines: [{ name: 'near', params: [scalar('a', 'in'), scalar('x', 'out')], starter: '' }],
  ...sweep({ routine: 'near', exact: (a) => 1 / a, tol: NEAR_TOL, perCycles: NEAR_C, perSteps: NEAR_S, unit: '1/a',
    label: 'the largest error over the deck, in % of 1/a,',
    explain: (r) => `It is at a = ${fmtValue(r.at)}, where x = ${fmtValue(r.value)} and 1/a = ${fmtValue(1 / r.at)}` }),
  tests() {
    const d = (name, values) => tdeck(name, values, NEAR_C, NEAR_S);
    return [d('a = 1', [1]), d('a = 0.95', [0.95]), d('a = 1.1', [1.1]), d('a = 0.9', [0.9]), d('every a', [...grid(0.9, 1.1), 1.1])];
  },
  limits: { size: 20, stepsStated: true },
  par: { cycles: 6630, size: 2, error: 0.1829 },
  reference: { near: `# Bureau standard routine: adds six powers of t = 1 - a, two more than four digits need\n${NEAR_SRC.powers}` },
  solutions: {
    intended: { sources: { near: NEAR_SRC.intended }, expect: 'pass' },
    naive: { sources: { near: NEAR_SRC.naive }, expect: 'fail', failsOn: 'a = 1.1' },
    'two terms': { sources: { near: NEAR_SRC.twoTerms }, expect: 'pass' },
    'six powers in a loop': { sources: { near: NEAR_SRC.powers }, expect: 'pass' },
    'two corrections of 2 - a': { sources: { near: NEAR_SRC.corrections }, expect: 'pass' },
    'integer lookup': { sources: { near: NEAR_SRC.lookup }, expect: 'pass' },
    'halving search (control)': { sources: { near: NEAR_SRC.halving }, expect: 'fail', failsOn: 'a = 1' },
  },
};

// ------------------------------------------------------------------ 12.2 NO DIVIDER

const RECIP_TOL = 0.003, RECIP_C = 30, RECIP_S = 200;
/** NO DIVIDER's table seed: 13 pieces of ratio 1.2, each g the reciprocal of its middle, then g·near(a·g). */
const SEED = (() => {
  const b = []; let lo = 1;
  while (lo < 10) { const hi = Math.min(10.0001, lo * 1.2); b.push([round(Math.min(hi, 10), P), round(2 / (lo + Math.min(hi, 10)), P)]); lo = hi; }
  const L = [];
  b.slice(0, -1).forEach(([h, g], i) => { L.push(`${i ? 'elif' : 'if'} a < ${h}:`, `    g = ${g}`); });
  L.push('else:', `    g = ${b.at(-1)[1]}`);
  return L.join('\n') + '\nu = a * g\ny = near(u)\nx = g * y\nreturn x\n';
})();
const RECIP_SRC = {
  intended: `x = 0.5466 - 0.04969 * a\nfor k in range(4):\n    x = x * (2.0 - a * x)\nreturn x\n`,
  correction: `x = 0.5466 - 0.04969 * a\nfor k in range(4):\n    x = x + x * (1.0 - a * x)\nreturn x\n`,
  bureau: `x = 0.1\nfor k in range(7):\n    x = x * (2.0 - a * x)\nreturn x\n`,
  until: `x = 0.1\ny = x * (2.0 - a * x)\nwhile y != x:\n    x = y\n    y = x * (2.0 - a * x)\nreturn x\n`,
  untilGuess: `x = 0.5466 - 0.04969 * a\ny = x * (2.0 - a * x)\nwhile y != x:\n    x = y\n    y = x * (2.0 - a * x)\nreturn x\n`,
  untilOne: `x = 1.0\ny = x * (2.0 - a * x)\nwhile y != x:\n    x = y\n    y = x * (2.0 - a * x)\nreturn x\n`,
  lookup: `A = a * 1000\nlo = 1000\nhi = 10001\nwhile hi - lo > 1:\n    m = (lo + hi) // 2\n    if A < m:\n        hi = m\n    else:\n        lo = m\nq = 100000000 // lo\nx = q * 0.00001\nreturn x\n`,
  halving: `lo = 0.1\nhi = 1.0\nfor k in range(14):\n    m = (lo + hi) * 0.5\n    if a * m < 1:\n        lo = m\n    else:\n        hi = m\nx = (lo + hi) * 0.5\nreturn x\n`,
};

export const noDivider = {
  id: 'no-divider', chapter: 12, order: 2, title: 'NO DIVIDER',
  brief: card({
    ret: `Return <code>x</code> = 1/a.`,
    budget: `At most ${RECIP_C} cycles and ${RECIP_S} steps for each value of <code>a</code>, and SIZE at most 30.`,
    given: `<code>a</code>, one number with 1 &le; a &le; 10. A deck is a list of values of
<code>a</code>, and your routine is called once for each. No <code>/</code>, no <code>sqrt</code>.`,
    accept: `|x &minus; 1/a| &le; ${RECIP_TOL} &times; (1/a) for every value of a on the deck.`,
    acceptPlain: `For every value of a, <code>x</code> must be within 0.3 % of 1/a.`,
    note: `You may call <code>y = near(b)</code>, the routine from NEAR ONE (within 0.3 % of 1/b for
0.9 &le; b &le; 1.1). Once accepted, this routine is filed in the library as <code>x = recip(a)</code>,
for 1 &le; a &le; 10.`,
    from: 'Tables Division, subroutine library',
    body: `<p>The general reciprocal. Clients scale their numbers into 1 to 10 before they call it, so
the routine must cover that whole range.</p>`,
    acceptedNote: `Filed in the library as <code>x = recip(a)</code>. This is Newton's method for 1/x &minus; a = 0.
EDSAC's library divided this way, and so did the Cray-1; IEEE division on many chips today is the
correction form x + x&middot;(1 &minus; a&middot;x) done with a fused multiply&ndash;add.`,
  }),
  hints: [
    `<p>On the deck <em>a = 2</em>, NEAR ONE's series 1 + t + t&sup2; + t&sup3; returns 0. With t = 1 &minus; a = &minus;1, the
terms 1, t, t&sup2;, t&sup3; are 1, &minus;1, 1, &minus;1: they do not get smaller, and the sum is
no answer at all.</p>`,
    `<p>The series works when its argument is near 1. If x is a fair guess at 1/a, then a&middot;x is
near 1, and 1/a = x &middot; 1/(a&middot;x). So the same series can improve a guess, wherever a
is.</p>`,
    `<p>Take two terms of the series for 1/(a&middot;x): the better guess is x&middot;(1 + (1 &minus;
a&middot;x)) = x&middot;(2 &minus; a&middot;x). If x is off by a fraction e, the new guess is off by
about e&sup2;, so each step doubles the number of correct digits. Start from a guess that is right to
within about 50 % everywhere on 1 to 10 (a straight line through two points of 1/a will do), and take
a fixed number of steps: count how many your worst guess needs. Do not stop when x stops changing:
at four digits the last digit can alternate for ever (step through <em>a = 2.699</em>).</p>`,
  ],
  notes: {
    syntax: [
      { id: 'no-divider:if-while', manual: 'control',
        html: `<code>if</code>, <code>elif</code>, <code>else</code> and <code>while</code> lines end with a
colon and control the indented lines under them. A condition is a comparison: <code>&lt;</code>,
<code>&lt;=</code>, <code>==</code>, <code>!=</code>, joined if you like by <code>and</code>,
<code>or</code>, <code>not</code>.`,
        code: `h = a\nwhile h > 2:\n    h = h - 1.5\nreturn h` },
      { id: 'no-divider:calls', manual: 'calls',
        html: `A library routine is called on a line of its own, with the variable that receives its
result on the left: <code>y = near(u)</code>. It cannot be part of a longer expression.`,
        code: `u = a * 0.1\ny = near(u)\nreturn y` },
    ],
  },
  precision: P, features: [], disabled: NO_UNITS, library: ['near'], dims: [],
  routines: [{ name: 'recip', params: [scalar('a', 'in'), scalar('x', 'out')], starter: '' }],
  ...sweep({ routine: 'recip', exact: (a) => 1 / a, tol: RECIP_TOL, perCycles: RECIP_C, perSteps: RECIP_S, unit: '1/a',
    label: 'the largest error over the deck, in % of 1/a,',
    explain: (r) => `It is at a = ${fmtValue(r.at)}, where x = ${fmtValue(r.value)} and 1/a = ${fmtValue(1 / r.at)}` }),
  tests() {
    const d = (name, values) => tdeck(name, values, RECIP_C, RECIP_S);
    return [d('a = 1', [1]), d('a = 2', [2]), d('a = 3', [3]), d('a = 9.999', [9.999]), d('a = 2.699', [2.699]), d('a = 10', [10]),
      d('every a', [...grid(1, 10), 10])];
  },
  limits: { size: 30, stepsStated: true },
  par: { cycles: 126098, size: 3, error: 0.2750 },
  reference: { recip: `# Bureau standard routine: starts from 0.1 for every a, so it needs seven corrections where a fitted guess needs four\n${RECIP_SRC.bureau}` },
  solutions: {
    intended: { sources: { recip: RECIP_SRC.intended }, expect: 'pass' },
    naive: { sources: { recip: NEAR_SRC.intended }, expect: 'fail', failsOn: 'a = 2' },
    'correction form': { sources: { recip: RECIP_SRC.correction }, expect: 'pass' },
    'from 0.1, seven corrections': { sources: { recip: RECIP_SRC.bureau }, expect: 'pass' },
    'guess from a piece, then near': { sources: { recip: SEED }, expect: 'pass' },
    'integer lookup': { sources: { recip: RECIP_SRC.lookup }, expect: 'pass' },
    'from 0.1 until unchanged': { sources: { recip: RECIP_SRC.until }, expect: 'fail', failsOn: 'a = 1' },
    'fitted guess, until unchanged': { sources: { recip: RECIP_SRC.untilGuess }, expect: 'fail', failsOn: 'a = 2.699' },
    'from 1 until unchanged': { sources: { recip: RECIP_SRC.untilOne }, expect: 'fail', failsOn: 'a = 2' },
    'halving search (control)': { sources: { recip: RECIP_SRC.halving }, expect: 'fail', failsOn: 'a = 1' },
  },
};

// ------------------------------------------------------------------ 12.3 ROOT

const ROOT_TOL = 0.003, ROOT_C = 1000, ROOT_S = 3000;
const SCALE100 = `b = a\nf = 1.0\nwhile b >= 100:\n    b = b * 0.01\n    f = f * 10\nwhile b < 1:\n    b = b * 100\n    f = f * 0.1\n`;
const ZERO = `if a == 0:\n    return 0.0\n`;
const GUESS = `if b < 10:\n    x = 1.5 + 0.1667 * b\nelse:\n    x = 5.0 + 0.05 * b\n`;
const HERON = (n, clamp = true) => `for k in range(${n}):\n${clamp ? '    x = min(max(x, 1.0), 10.0)\n' : ''}    w = recip(x)\n    x = 0.5 * (x + b * w)\n`;
const ROOT_SRC = {
  intended: ZERO + SCALE100 + GUESS + HERON(4) + `r = x * f\nreturn r\n`,
  bureau: ZERO + SCALE100 + GUESS + HERON(7) + `r = x * f\nreturn r\n`,
  naive: `b = a\n` + GUESS + HERON(4, false) + `r = x\nreturn r\n`,
  bisect: `lo = 0.0\nhi = max(a, 1.0)\nwhile hi > lo * 1.002:\n    m = 0.5 * (lo + hi)\n    if m * m < a:\n        lo = m\n    else:\n        hi = m\nr = 0.5 * (lo + hi)\nreturn r\n`,
  until: `b = a\n` + GUESS + `y = 0.0\nwhile y != x:\n    y = x\n    w = recip(x)\n    x = 0.5 * (x + b * w)\nr = x\nreturn r\n`,
  notSmaller: ZERO + SCALE100 + GUESS + `w = recip(x)\nx = 0.5 * (x + b * w)\ny = x + 1.0\nwhile x < y:\n    y = x\n    x = min(max(x, 1.0), 10.0)\n    w = recip(x)\n    x = 0.5 * (x + b * w)\nr = y * f\nreturn r\n`,
  noZero: SCALE100 + GUESS + HERON(4) + `r = x * f\nreturn r\n`,
  byTen: ZERO + `b = a\nf = 1.0\nwhile b >= 10:\n    b = b * 0.1\n    f = f * 3.162\nwhile b < 1:\n    b = b * 10\n    f = f * 0.3162\n` + GUESS + HERON(4) + `r = x * f\nreturn r\n`,
  halving: ZERO + SCALE100 + `lo = 1.0\nhi = 10.0\nfor k in range(13):\n    m = (lo + hi) * 0.5\n    if m * m < b:\n        lo = m\n    else:\n        hi = m\nr = (lo + hi) * 0.5 * f\nreturn r\n`,
};
ROOT_SRC.tangent16 = ROOT_SRC.intended.replace(GUESS, `if abs(b - 16.0) <= 2.3:\n    r = (4.0 + (b - 16.0) * 0.125) * f\n    return r\n` + GUESS);
ROOT_SRC.tangent1 = `if abs(a - 1.0) <= 0.144:\n    r = 1.0 + 0.5 * (a - 1.0)\n    return r\n` + ROOT_SRC.intended;
ROOT_SRC.one006 = `if abs(a - 1.0) <= 0.006:\n    return 1.0\n` + ROOT_SRC.intended;

/**
 * The two sweeps ship every 21st value. Kept as well: every value at which a listed near-miss (the
 * two tangent controls) fails, found by running them over every 4-digit value; the test file checks
 * that list and that the intended routine and the Bureau's pass every value.
 */
export const ROOT_STRIDE = 21;
export const ROOT_KEEP = [13.71, 13.74, 0.1371, 0.1374, 0.856, 0.8562, 0.8563, 0.8564, 0.8567, 0.8571, 0.8575, 0.994];

/** One value per decade above 100 and below 1, with mantissas drawn from the job's generator. */
function decades(rng) {
  const big = [], small = [];
  for (let e = 2; e <= 300; e++) big.push(round((1 + 8.999 * rng.next()) * 10 ** e, P));
  for (let e = 1; e <= 300; e++) small.push(round((1 + 8.999 * rng.next()) * 10 ** -e, P));
  return { big: big.map((x) => Math.min(x, 9.999e300)), small: small.map((x) => (x < 1e-300 ? 1e-300 : x)) };
}

export const root = {
  id: 'root', chapter: 12, order: 3, title: 'ROOT',
  brief: card({
    ret: `Return <code>r</code> = &radic;a.`,
    budget: `At most ${ROOT_C} cycles and ${ROOT_S} steps for each value of <code>a</code>, and SIZE at most 40.`,
    given: `<code>a</code>, one number: a = 0, or 10<sup>&minus;300</sup> &le; a &le; 9.999 &times;
10<sup>300</sup> (every non-negative number the machine holds). A deck is a list of values of
<code>a</code>, and your routine is called once for each. No <code>/</code>, no <code>sqrt</code>.`,
    accept: `|r &minus; &radic;a| &le; ${ROOT_TOL} &times; &radic;a for every value of a on the deck (so for
a = 0, r must be 0).`,
    acceptPlain: `For every value of a, <code>r</code> must be within 0.3 % of &radic;a.`,
    note: `You may call <code>w = recip(y)</code>, the routine from NO DIVIDER (within 0.3 % of 1/y
for 1 &le; y &le; 10; outside that range the result is not guaranteed). Once accepted, this routine is filed in
the library as <code>r = root(a)</code>, for any a &ge; 0.`,
    from: 'Tables Division, subroutine library',
    body: `<p>The square root for every client. It must take any number the machine can hold: a
surveyor's area in square links, a laboratory's count of 10<sup>&minus;200</sup> of something.</p>`,
    acceptedNote: `Filed in the library as <code>r = root(a)</code>. Heron's step, after scaling by an even
power of the radix: C's <code>frexp</code> and <code>ldexp</code> do the scaling, and software square
roots work on a range like [1, 4) or [1, 100) the same way.`,
  }),
  hints: [
    `<p>On the deck <em>a = 3e111</em> (a = 3 &times; 10<sup>111</sup>), a routine built for numbers between 1 and
100 either stops with an <em>overflow</em> or runs out of cycles. Look at the picture of
<em>large a</em> (one value for each power of ten up to 10<sup>300</sup>): where does the error, or
the number of cycles, leave the band?</p>`,
    `<p>Your guess and your steps were built for numbers between 1 and 100. But &radic;(100&middot;b) =
10&middot;&radic;b, and multiplying by 100 or 10 (or 0.01 or 0.1) changes no digit on this machine,
so it costs no accuracy.</p>`,
    `<p>Multiply a by 0.01 (or by 100) until it lies in [1, 100), and count a factor of 10 (or of 0.1)
for each multiplication. Take the root of the scaled number, then multiply the factors back. Test for zero first, since it cannot be scaled. For the root itself, if x is too large then b/x is too
small by the same factor, so ½(x + b/x) is better (Heron's step): start above &radic;b, take a fixed
number of steps, and keep what you pass to <code>recip</code> between 1 and 10.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'root:min-max', manual: 'builtins',
        html: `<code>min(p, q)</code> and <code>max(p, q)</code> take two numbers and cost 1 cycle (nothing
when both are whole numbers); <code>abs(p)</code> is free. Each is used inside an expression.`,
        code: `y = min(max(a, 1.0), 10.0)\nw = recip(y)\nreturn w` },
    ],
  },
  precision: P, features: [], disabled: NO_UNITS, library: ['recip'], dims: [],
  routines: [{ name: 'root', params: [scalar('a', 'in'), scalar('r', 'out')], starter: '' }],
  ...sweep({ routine: 'root', exact: Math.sqrt, tol: ROOT_TOL, perCycles: ROOT_C, perSteps: ROOT_S, unit: '√a', plot: { logx: true },
    label: 'the largest error over the deck, in % of √a,',
    explain: (r) => `It is at a = ${fmtValue(r.at)}, where r = ${fmtValue(r.value)} and √a = ${fmtValue(Math.sqrt(r.at))}` }),
  tests(rng) {
    const d = (name, values) => tdeck(name, values, ROOT_C, ROOT_S);
    const { big, small } = decades(rng);
    return [
      d('a = 2', [2]), d('a = 49', [49]), d('a = 3e111', [3e111]),
      d('large a', big), d('small a', small), d('zero', [0]),
      d('the ends', [1e-300, 9.999e300, 9.999e299, 1, 99.99, 100]),
      d('a from 1 to 100', sample(grid(1, 100), ROOT_STRIDE, ROOT_KEEP)),
      d('a from 0.01 to 1', sample(grid(0.01, 1), ROOT_STRIDE, ROOT_KEEP)),
    ];
  },
  limits: { size: 40, stepsStated: true },
  par: { cycles: 333627, size: 18, error: 0.2560 },
  reference: { root: `# Bureau standard routine: takes seven of Heron's steps where four are enough\n${ROOT_SRC.bureau}` },
  solutions: {
    intended: { sources: { root: ROOT_SRC.intended }, expect: 'pass' },
    naive: { sources: { root: ROOT_SRC.naive }, expect: 'fail', failsOn: 'a = 3e111' },
    'bisection on [0, a], unscaled': { sources: { root: ROOT_SRC.bisect }, expect: 'fail', failsOn: 'large a' },
    'until unchanged, no scaling': { sources: { root: ROOT_SRC.until }, expect: 'fail', failsOn: 'a = 3e111' },
    'stop when no longer smaller': { sources: { root: ROOT_SRC.notSmaller }, expect: 'pass' },
    'scaled, no zero test': { sources: { root: ROOT_SRC.noZero }, expect: 'fail', failsOn: 'zero' },
    'scaled by 10, times 3.162': { sources: { root: ROOT_SRC.byTen }, expect: 'pass' },
    'halving search after scaling': { sources: { root: ROOT_SRC.halving }, expect: 'pass' },
    'seven steps': { sources: { root: ROOT_SRC.bureau }, expect: 'pass' },
    'tangent near b = 16 (control)': { sources: { root: ROOT_SRC.tangent16 }, expect: 'fail' },
    'tangent near a = 1 (control)': { sources: { root: ROOT_SRC.tangent1 }, expect: 'fail' },
    '1 for |a - 1| <= 0.006 (control)': { sources: { root: ROOT_SRC.one006 }, expect: 'fail' },
  },
};

// ------------------------------------------------------------------ 12.4 LENGTH

const LEN_TOL = 0.006;
const MAXV = `n = len(v)\nm = 0.0\nfor i in range(n):\n    m = max(m, abs(v[i]))\n`;
const LEN_SCALE = `f = 1.0\ng = 1.0\nwhile m >= 10:\n    m = m * 0.1\n    f = f * 0.1\n    g = g * 10\nwhile m < 1:\n    m = m * 10\n    f = f * 10\n    g = g * 0.1\n`;
const LEN_SUM = `t = 0.0\nfor i in range(n):\n    w = v[i] * f\n    t = t + w * w\ns = root(t)\ns = s * g\nreturn s\n`;
const LEN_SRC = {
  intended: MAXV + `if m == 0:\n    return 0.0\n` + LEN_SCALE + LEN_SUM,
  naive: `n = len(v)\nt = 0.0\nfor i in range(n):\n    t = t + v[i] * v[i]\ns = root(t)\nreturn s\n`,
  byLargest: MAXV + `if m == 0:\n    return 0.0\nb = m\nh = 1.0\nwhile b >= 10:\n    b = b * 0.1\n    h = h * 0.1\nwhile b < 1:\n    b = b * 10\n    h = h * 10\nq = recip(b)\nq = q * h\nt = 0.0\nfor i in range(n):\n    w = v[i] * q\n    t = t + w * w\ns = root(t)\ns = s * m\nreturn s\n`,
  noZero: MAXV + LEN_SCALE + LEN_SUM,
};
const lenCut = (c) => LEN_SRC.intended.replace('    t = t + w * w', `    if abs(w) > ${c} * m:\n        t = t + w * w`);

/** ‖v‖ in float64 without overflow or underflow. */
export function lengthExact(v) {
  const m = Math.max(0, ...v.map(Math.abs));
  if (m === 0) return 0;
  return m * Math.sqrt(v.reduce((s, x) => s + (x / m) ** 2, 0));
}

export const length = {
  id: 'length', chapter: 12, order: 4, title: 'LENGTH',
  brief: card({
    ret: `Return <code>s</code> = &radic;(v[0]&sup2; + v[1]&sup2; + &hellip; + v[n &minus; 1]&sup2;).`,
    budget: `At most 5000 cycles on each deck, and SIZE at most 40.`,
    given: `<code>v</code>, a vector of <code>n</code> numbers, 1 &le; n &le; 10 (<code>n</code> is the
length of <code>v</code>). Each entry is 0 or has a size between 10<sup>&minus;200</sup> and
10<sup>200</sup>, with any sign. No <code>/</code>, no <code>sqrt</code>.`,
    accept: `|s &minus; &radic;(v[0]&sup2; + &hellip; + v[n &minus; 1]&sup2;)| &le; ${LEN_TOL} &times;
&radic;(v[0]&sup2; + &hellip; + v[n &minus; 1]&sup2;) (so s = 0 when every entry is 0).`,
    acceptPlain: `<code>s</code> must be within 0.6 % of the exact length.`,
    note: `You may call <code>r = root(a)</code> (ROOT's routine: within 0.3 % of &radic;a for any a &ge;
0) and <code>x = recip(a)</code> (NO DIVIDER's: within 0.3 % of 1/a for 1 &le; a &le; 10).`,
    from: `County Surveyor's Office`,
    body: `<p>Lengths of offsets. Each surveyor measures in units of his own choosing, so the entries
may be anywhere in the range above, and the answer is always a number the machine can hold.</p>`,
    acceptedNote: `The BLAS routine <code>nrm2</code> and C's <code>hypot</code> scale like this before they
square (Blue's 1978 version splits the entries into three ranges to avoid a pass to find the largest).`,
  }),
  hints: [
    `<p>On the deck <em>huge</em> (v = [3 &times; 10<sup>199</sup>, 4 &times; 10<sup>199</sup>]) the first
square, 9 &times; 10<sup>398</sup>, is beyond the machine's range and stops it with an <em>overflow</em>. On
<em>tiny</em> (v = [3 &times; 10<sup>&minus;199</sup>, &minus;4 &times; 10<sup>&minus;199</sup>]) every square
flushes to 0, and the length comes out 0. The answers, 5 &times; 10<sup>199</sup> and 5 &times;
10<sup>&minus;199</sup>, are numbers the machine holds.</p>`,
    `<p>The length is at most &radic;n times the largest |v[i]|, so it is never out of range. Only the
squares are. Multiplying an entry by a power of ten changes no digit (as long as the result stays in
the machine's range), and the length scales by the same power.</p>`,
    `<p>Scale first. Find the largest |v[i]|, and the power of ten that brings it between 1 and 10.
Multiply every entry by that power as you square and add. That scaling is exact, except that an entry
far smaller than the largest may flush to 0, which moves the length by far less than 0.6 %. Then take <code>root</code> of the sum (at most
10 &times; 100), and multiply the result back by the inverse power. Test for the zero vector first,
since it has no largest entry to scale by.</p>`,
  ],
  precision: P, features: [], disabled: NO_UNITS, library: ['root', 'recip'], dims: ['n'], exports: [],
  routines: [{ name: 'length', params: [vector('v', 'in'), scalar('s', 'out')], starter: '' }],
  tests(rng) {
    const d = (name, v) => ({ name, dims: { n: v.length }, inputs: { v }, cycleCap: 5000 });
    const decks = [
      d('three four', [3, 4]), d('huge', [3e199, 4e199]), d('tiny', [3e-199, -4e-199]),
      d('huge and tiny', [1e199, 2.5, -1e-200, 7e199]), d('zero vector', [0, 0, 0]), d('one entry', [-6.25e-150]),
      d('big then small', [9.999, ...Array(9).fill(0.2236)]), d('mixed signs', [1.5, -2, 2.5]),
      d('one and nine small', [1, ...Array(9).fill(0.04999)]), d('one and nine at 0.04', [1, ...Array(9).fill(0.04)]),
      d('one and nine at the edge', [1, ...Array(9).fill(0.03669)]), d('another mantissa', [3.45, ...Array(9).fill(0.1208)]),
      d('nine small, large', [1e150, ...Array(9).fill(4.999e148)]), d('one and nine at 0.0354', [1.015, ...Array(9).fill(0.03542)]), d('nine small and one', [...Array(4).fill(-0.04999), 1, ...Array(5).fill(0.04999)]),
    ];
    for (let t = 0; t < 6; t++) {
      const n = rng.int(1, 10), band = rng.uniform(-200, 195);
      const v = Array.from({ length: n }, () => round((rng.next() < 0.5 ? -1 : 1) * 10 ** (band + rng.uniform(0, 4.99)), P));
      let name = `random, n = ${n}`;
      for (let k = 2; decks.some((x) => x.name === name); k++) name = `random, n = ${n} (${k})`;
      decks.push(d(name, v));
    }
    return decks;
  },
  check(test, mem, info) {
    const label = 'the error in s, in % of the exact length,';
    if (mem.s === undefined) return { ok: false, label, message: 'the routine did not return s' };
    const t = lengthExact(info.loaded.v);
    if (t === 0) return mem.s === 0 ? verdict(0, LEN_TOL, label, '', { percent: true }) : { ok: false, label, message: `every entry is 0, so s must be 0; it is ${fmtValue(mem.s)}` };
    return verdict(Math.abs(mem.s - t) / t, LEN_TOL, label, `The exact length is ${fmtValue(t)}`, { percent: true });
  },
  limits: { size: 40 },
  par: { cycles: 8075, size: 22, error: 0.3598 },
  solutions: {
    intended: { sources: { length: LEN_SRC.intended }, expect: 'pass' },
    naive: { sources: { length: LEN_SRC.naive }, expect: 'fail', failsOn: 'huge' },
    'scaled by recip of the largest': { sources: { length: LEN_SRC.byLargest }, expect: 'pass' },
    'scaled, no zero test': { sources: { length: LEN_SRC.noZero }, expect: 'fail', failsOn: 'zero vector' },
    'drops entries under 0.05 of the largest (control)': { sources: { length: lenCut('0.05') }, expect: 'fail' },
    'drops entries under 0.04 of the largest (control)': { sources: { length: lenCut('0.04') }, expect: 'fail' },
    'drops entries under 0.035 of the largest (control)': { sources: { length: lenCut('0.035') }, expect: 'fail' },
    'drops entries under 0.0349 of the largest (control)': { sources: { length: lenCut('0.0349') }, expect: 'fail' },
  },
};

// ------------------------------------------------------------------ 12.5 GROWTH

const GROW_TOL = 0.006, GROW_C = 250, GROW_S = 500;
/** Kept on the sampled sweep (every 27th value): every x at which the listed control (1 for |x| <= 0.006) fails. */
export const GROW_KEEP = [...grid(0.005983, 0.006001).map((x) => -x), -0.1058];
const NEGFIX = `if x < 0:\n    m = 0\n    while y >= 10:\n        y = y * 0.1\n        m += 1\n    w = recip(y)\n    for k in range(m):\n        w = w * 0.1\n    y = w\n`;
const GROW_SRC = {
  intended: `z = abs(x)\ny = c[40]\nfor k in range(39, -1, -1):\n    y = y * z + c[k]\n` + NEGFIX + `return y\n`,
  naive: `y = c[0]\np = 1.0\nfor k in range(1, 41):\n    p = p * x\n    y = y + c[k] * p\nreturn y\n`,
  nested: `y = c[40]\nfor k in range(39, -1, -1):\n    y = y * x + c[k]\nreturn y\n`,
  apart: `u = c[0]\nq = 0.0\np = 1.0\nfor k in range(1, 41):\n    p = p * x\n    t = c[k] * p\n    if t > 0:\n        u = u + t\n    else:\n        q = q + t\ny = u + q\nreturn y\n`,
  powers: `z = abs(x)\ny = c[0]\np = 1.0\nfor k in range(1, 41):\n    p = p * z\n    y = y + c[k] * p\n` + NEGFIX + `return y\n`,
  quarter: `z = x * 0.25\ny = c[20]\nfor k in range(19, -1, -1):\n    y = y * z + c[k]\nfor k in range(2):\n    y = y * y\nreturn y\n`,
  sixteenth: `z = x * 0.0625\ny = c[10]\nfor k in range(9, -1, -1):\n    y = y * z + c[k]\nfor k in range(4):\n    y = y * y\nreturn y\n`,
  eighth: `z = x * 0.125\ny = c[14]\nfor k in range(13, -1, -1):\n    y = y * z + c[k]\nfor k in range(3):\n    y = y * y\nreturn y\n`,
};
GROW_SRC.one006 = `if abs(x) <= 0.006:\n    return 1.0\n` + GROW_SRC.intended;
GROW_SRC.line = `if abs(x) <= 0.1058:\n    return 1.0 + x\n` + GROW_SRC.intended;

export const growth = {
  id: 'growth', chapter: 12, order: 5, title: 'GROWTH',
  brief: card({
    ret: `Return <code>y</code> = e<sup>x</sup>.`,
    budget: `At most ${GROW_C} cycles and ${GROW_S} steps for each value of <code>x</code>, and SIZE at most 30.`,
    given: `<code>x</code>, one number with &minus;10 &le; x &le; 10; <code>c</code>, a vector of 41
numbers: c[k] is 1/k! rounded to four digits (c[0] = 1, c[1] = 1, c[2] = 0.5, c[3] = 0.1667, &hellip;,
c[40] = 1.226 &times; 10<sup>&minus;48</sup>). The series is e<sup>x</sup> = 1 + x + x&sup2;/2! + x&sup3;/3! + &hellip;, so c holds
its first 41 coefficients. A deck is a list of values of <code>x</code>; your routine is called once
for each. No <code>/</code>, no <code>sqrt</code>.`,
    accept: `|y &minus; e<sup>x</sup>| &le; ${GROW_TOL} &times; e<sup>x</sup> for every value of x on the deck.`,
    acceptPlain: `For every value of x, <code>y</code> must be within 0.6 % of e<sup>x</sup>.`,
    note: `You may call <code>w = recip(a)</code>, the routine from NO DIVIDER (within 0.3 % of 1/a for
1 &le; a &le; 10).`,
    from: 'Radiochemistry Laboratory',
    body: `<p>Decay and growth factors for our counting tables, which run from e<sup>&minus;10</sup> to
e<sup>10</sup>. The 0.6 % allows for the 0.3 % that <code>recip</code> may add.</p>`,
    acceptedNote: `e<sup>&minus;x</sup> = 1/e<sup>x</sup> turns an alternating series, whose terms cancel, into one
whose terms are all positive. Library exponentials avoid the alternating series for the same reason.`,
  }),
  hints: [
    `<p>On the deck <em>x = -5</em> the series gives a negative number, and e<sup>&minus;5</sup> =
0.006738. Look at the terms: 5&#8308;/4! and 5&#8309;/5! are both 26.04, with opposite signs. The
picture of <em>x from -10 to 10</em> shows where the trouble starts.</p>`,
    `<p>The terms for x = &minus;5 alternate in sign and are as large as 26, and they cancel down to
0.0067. A term near 26 held to four digits is off by up to 0.005 (more after the roundings that
made it), which is as large as the answer. For positive x every term is positive and nothing cancels.</p>`,
    `<p>For negative x, sum the series for &minus;x, where every term is positive, and take the
reciprocal: e<sup>x</sup> = 1/e<sup>&minus;x</sup>. <code>recip</code> takes numbers from 1 to 10,
so multiply the sum by 0.1 until it is below 10, call <code>recip</code>, and multiply the result
by 0.1 as many times.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'growth:count-down', manual: 'control',
        html: `<code>range(start, stop, step)</code> counts from start in steps of step and stops before
stop. <code>range(39, -1, -1)</code> gives 39, 38, &hellip;, 0. A vector given to the routine, such as
<code>c</code>, is read with <code>c[k]</code>.`,
        code: `y = 0.0\nfor k in range(5, -1, -1):\n    y = y + c[k]\nreturn y` },
    ],
  },
  precision: P, features: [], disabled: NO_UNITS, library: ['recip'], dims: [], exports: [],
  routines: [{ name: 'grow', params: [scalar('x', 'in'), vector('c', 'in', [41]), scalar('y', 'out')], starter: '' }],
  ...sweep({ routine: 'grow', input: 'x', args: (x) => [x, 'c'], exact: Math.exp, tol: GROW_TOL, perCycles: GROW_C, perSteps: GROW_S, unit: 'eˣ',
    label: 'the largest error over the deck, in % of eˣ,',
    explain: (r) => `It is at x = ${fmtValue(r.at)}, where y = ${fmtValue(r.value)} and eˣ = ${fmtValue(Math.exp(r.at))}` }),
  tests() {
    const d = (name, values) => tdeck(name, values, GROW_C, GROW_S, { inputs: { c: FACT } });
    return [d('x = 1', [1]), d('x = 5', [5]), d('x = -1', [-1]), d('x = -5', [-5]), d('x = -10', [-10]),
      d('x near 0', nearZero(1e-6, 0.1, 200)), d('x from -10 to 10', sample(bothSigns(0.001, 10), 27, GROW_KEEP))];
  },
  limits: { size: 30, stepsStated: true },
  par: { cycles: 275841, size: 13, error: 0.2925 },
  solutions: {
    intended: { sources: { grow: GROW_SRC.intended }, expect: 'pass' },
    naive: { sources: { grow: GROW_SRC.naive }, expect: 'fail', failsOn: 'x = -5' },
    'nested, 40 terms': { sources: { grow: GROW_SRC.nested }, expect: 'fail', failsOn: 'x = -5' },
    'positive and negative terms apart': { sources: { grow: GROW_SRC.apart }, expect: 'fail', failsOn: 'x = -5' },
    'powers summed, then reciprocal': { sources: { grow: GROW_SRC.powers }, expect: 'pass' },
    'a quarter, then square twice': { sources: { grow: GROW_SRC.quarter }, expect: 'fail', failsOn: 'x = -10' },
    'an eighth, then square three times': { sources: { grow: GROW_SRC.eighth }, expect: 'fail' },
    'a sixteenth, then square four times': { sources: { grow: GROW_SRC.sixteenth }, expect: 'fail' },
    '1 for |x| <= 0.006 (control)': { sources: { grow: GROW_SRC.one006 }, expect: 'fail' },
    '1 + x for |x| <= 0.1058 (control)': { sources: { grow: GROW_SRC.line }, expect: 'fail' },
  },
};

// ------------------------------------------------------------------ 12.6 TEN TO THE K

const TENK_TOL = 0.003, TENK_C = 300, TENK_S = 1000;
/** Kept on the sampled sweep (every 33rd value): every x at which a listed control fails. */
export const TENK_KEEP = [86.27, 90.86, 97.76, ...grid(0.002996, 0.003001).map((x) => -x), 0.07347];
const KER = `y = c[8]\nfor j in range(7, -1, -1):\n    y = y * r + c[j]\n`;
const SCALEK = `if k > 0:\n    for j in range(k):\n        y = y * 10\nelse:\n    for j in range(-k):\n        y = y * 0.1\nreturn y\n`;
const KLOOP = (C) => `t = x\nk = 0\nwhile t > 1.151:\n    t = t - ${C}\n    k += 1\nwhile t < -1.151:\n    t = t + ${C}\n    k -= 1\n`;
const TENK_SRC = {
  intended: `r = x\nk = 0\nwhile r > 1.151:\n    r = r - 2.3\n    k += 1\nwhile r < -1.151:\n    r = r + 2.3\n    k -= 1\nr = r - k * 0.002585\n` + KER + SCALEK,
  inLoop: KLOOP('2.303') + `r = t\n` + KER + SCALEK,
  timesK: KLOOP('2.303') + `r = x - k * 2.303\n` + KER + SCALEK,
  tooLong: KLOOP('2.303') + `r = x - k * 2.302\nr = r - k * 0.000585\n` + KER + SCALEK,
  kFrom2303: KLOOP('2.303') + `r = x - k * 2.3\nr = r - k * 0.002585\n` + KER + SCALEK,
  squares: `r = x * 0.0078125\n` + KER + `for j in range(7):\n    y = y * y\nreturn y\n`,
  powersE: `n = 0\nr = x\nwhile r > 0.5:\n    r = r - 1\n    n += 1\nwhile r < -0.5:\n    r = r + 1\n    n -= 1\n` + KER + `if n > 0:\n    for j in range(n):\n        y = y * 2.718\nelse:\n    for j in range(-n):\n        y = y * 0.3679\nreturn y\n`,
};
TENK_SRC.degree6 = TENK_SRC.intended.replace('c[8]', 'c[6]').replace('range(7, -1, -1)', 'range(5, -1, -1)');
TENK_SRC.one003 = `if abs(x) <= 0.003:\n    return 1.0\n` + TENK_SRC.intended;
TENK_SRC.line = `if abs(x) <= 0.07347:\n    return 1.0 + x\n` + TENK_SRC.intended;

export const tenToTheK = {
  id: 'ten-to-the-k', chapter: 12, order: 6, title: 'TEN TO THE K',
  brief: card({
    ret: `Return <code>y</code> = e<sup>x</sup>.`,
    budget: `At most ${TENK_C} cycles and ${TENK_S} steps for each value of <code>x</code>, and SIZE at most 40.`,
    given: `<code>x</code>, one number with &minus;100 &le; x &le; 100; <code>c</code>, a vector of 41
numbers: c[k] is 1/k! rounded to four digits (c[0] = 1, c[1] = 1, c[2] = 0.5, c[3] = 0.1667, &hellip;).
The series is e<sup>x</sup> = 1 + x + x&sup2;/2! + x&sup3;/3! + &hellip;, so c holds its first 41 coefficients. A deck is a list of values of <code>x</code>; your routine is called once
for each. No <code>/</code>, no <code>sqrt</code>.`,
    accept: `|y &minus; e<sup>x</sup>| &le; ${TENK_TOL} &times; e<sup>x</sup> for every value of x on the deck.`,
    acceptPlain: `For every value of x, <code>y</code> must be within 0.3 % of e<sup>x</sup>.`,
    note: `You may call <code>w = recip(a)</code>, the routine from NO DIVIDER (within 0.3 % of 1/a for
1 &le; a &le; 10).`,
    from: 'Tables Division, subroutine library',
    body: `<p>The general exponential, for clients whose results run from 10<sup>&minus;44</sup> to
10<sup>43</sup>.</p>`,
    acceptedNote: `Cody and Waite (1980) reduce the argument by ln 2 stored in two parts, the first with
enough trailing zeros that multiplying it by k is exact. Every library <code>exp</code> does this.`,
  }),
  hints: [
    `<p>On the deck <em>x = 100</em> GROWTH's routine returns about 2 &times; 10<sup>32</sup>;
e<sup>100</sup> = 2.688 &times; 10<sup>43</sup>, eleven powers of ten more.</p>`,
    `<p>The terms of the series for e<sup>100</sup> grow until about the hundredth term; c has 41.
You need to reduce large x to small x. Multiplying by 10 changes no digit on this machine, and
e<sup>x</sup> = 10<sup>k</sup> &middot; e<sup>x &minus; k&middot;ln 10</sup>.</p>`,
    `<p>Write x = k&middot;ln 10 + r with |r| at most about 1.3. Then e<sup>x</sup> = 10<sup>k</sup>&middot;e<sup>r</sup>,
and only e<sup>r</sup> needs the series (nine terms). ln 10 = 2.302585&hellip; must be known to more
than four digits, because k multiplies its error: hold it as 2.3 + 0.002585. Subtract 2.3 in the
loop that counts k (that subtraction is exact), then subtract k &times; 0.002585 once.</p>`,
  ],
  precision: P, features: [], disabled: NO_UNITS, library: ['recip'], dims: [], exports: [],
  routines: [{ name: 'expo', params: [scalar('x', 'in'), vector('c', 'in', [41]), scalar('y', 'out')], starter: '' }],
  ...sweep({ routine: 'expo', input: 'x', args: (x) => [x, 'c'], exact: Math.exp, tol: TENK_TOL, perCycles: TENK_C, perSteps: TENK_S, unit: 'eˣ',
    label: 'the largest error over the deck, in % of eˣ,',
    explain: (r) => `It is at x = ${fmtValue(r.at)}, where y = ${fmtValue(r.value)} and eˣ = ${fmtValue(Math.exp(r.at))}` }),
  tests() {
    const d = (name, values) => tdeck(name, values, TENK_C, TENK_S, { inputs: { c: FACT } });
    return [d('x = 1', [1]), d('x = 20', [20]), d('x = -20', [-20]), d('x = 100', [100]), d('x = -100', [-100]),
      d('x near 0', nearZero(1e-6, 1, 300)), d('x from -100 to 100', sample(bothSigns(0.001, 100), 33, TENK_KEEP))];
  },
  limits: { size: 40, stepsStated: true },
  par: { cycles: 110663, size: 17, error: 0.2871 },
  solutions: {
    intended: { sources: { expo: TENK_SRC.intended }, expect: 'pass' },
    naive: { sources: { expo: GROW_SRC.intended }, expect: 'fail', failsOn: 'x = 100' },
    'one constant, subtracted in the loop': { sources: { expo: TENK_SRC.inLoop }, expect: 'fail', failsOn: 'x = 100' },
    'one constant, times k': { sources: { expo: TENK_SRC.timesK }, expect: 'fail', failsOn: 'x = 100' },
    'two parts, the first too long': { sources: { expo: TENK_SRC.tooLong }, expect: 'fail' },
    'two parts, k counted on 2.303': { sources: { expo: TENK_SRC.kFrom2303 }, expect: 'pass' },
    'x/128, then square seven times': { sources: { expo: TENK_SRC.squares }, expect: 'fail', failsOn: 'x = 100' },
    'powers of 2.718': { sources: { expo: TENK_SRC.powersE }, expect: 'fail', failsOn: 'x = 100' },
    'kernel cut to degree 6 (control)': { sources: { expo: TENK_SRC.degree6 }, expect: 'fail' },
    '1 for |x| <= 0.003 (control)': { sources: { expo: TENK_SRC.one003 }, expect: 'fail' },
    '1 + x for |x| <= 0.07347 (control)': { sources: { expo: TENK_SRC.line }, expect: 'fail' },
  },
};

// ------------------------------------------------------------------ 12.7 ANGLE

const ANGLE_TOL = 0.003, ANGLE_C = 200, ANGLE_S = 1000;
/** Kept on the sampled sweep (every 33rd value): every x at which the listed control fails. */
export const ANGLE_KEEP = [...grid(0.1341, 0.1351), ...grid(0.1341, 0.1351).map((x) => -x), 0.7536, -0.7536];
/** The error measure of ANGLE: relative, but measured against 0.01 where |sin x| < 0.01. */
export const sineErr = (s, x) => (s - Math.sin(x)) / Math.max(Math.abs(Math.sin(x)), 0.01);
const SKER = `z = r * r\np = -c[11]\np = p * z + c[9]\np = p * z - c[7]\np = p * z + c[5]\np = p * z - c[3]\ns = r + r * (z * p)\nif k % 2 == 1:\n    s = -s\nif x < 0:\n    s = -s\nreturn s\n`;
const KPI = (C, half) => `u = abs(x)\nt = u\nk = 0\nwhile t > ${half}:\n    t = t - ${C}\n    k += 1\n`;
const ANGLE_SRC = {
  intended: KPI('3.14', '1.57') + `r = t - k * 0.001593\n` + SKER,
  naive: `z = x * x\ns = 0.0\np = x\nfor j in range(20):\n    if j % 2 == 0:\n        s = s + c[2 * j + 1] * p\n    else:\n        s = s - c[2 * j + 1] * p\n    p = p * z\nreturn s\n`,
  one: KPI('3.142', '1.571') + `r = t\n` + SKER,
  twoParts: KPI('3.142', '1.571') + `r = u - k * 3.1\nr = r - k * 0.04159\n` + SKER,
  timesK: KPI('3.142', '1.571') + `r = u - k * 3.14\nr = r - k * 0.001593\n` + SKER,
  three: KPI('3.142', '1.571') + `r = u - k * 3.1\nr = r - k * 0.04\nr = r - k * 0.001593\n` + SKER,
  four: KPI('3.142', '1.571') + `r = u - k * 3.1\nr = r - k * 0.04\nr = r - k * 0.0015\nr = r - k * 0.00009265\n` + SKER,
};
ANGLE_SRC.small = `if abs(x) <= 0.135:\n    return x\n` + ANGLE_SRC.intended;
ANGLE_SRC.cubic = `if abs(x) <= 0.7536:\n    return x - x * x * x * 0.1667\n` + ANGLE_SRC.intended;
/** The 4-digit x nearest kπ, and one step of the last digit either side, for k = 1 … 31. */
export function nearZeros() {
  const out = [];
  for (let k = 1; k <= 31; k++) {
    const t = k * Math.PI, u = 10 ** (Math.floor(Math.log10(t)) - 3);
    for (const d of [-1, 0, 1]) out.push(round((Math.round(t / u) + d) * u, P));
  }
  return out.filter((x) => x <= 100);
}

export const angle = {
  id: 'angle', chapter: 12, order: 7, title: 'ANGLE',
  brief: card({
    ret: `Return <code>s</code> = sin x (x in radians).`,
    budget: `At most ${ANGLE_C} cycles and ${ANGLE_S} steps for each value of <code>x</code>, and SIZE at most 40.`,
    given: `<code>x</code>, one number with |x| &le; 100; <code>c</code>, a vector of 41 numbers: c[k] is 1/k!
rounded to four digits. sin x = x &minus; x&sup3;/3! + x&#8309;/5! &minus; x&#8311;/7! + &hellip;, so its terms are
&plusmn;c[k]&middot;x<sup>k</sup> for odd k. Also sin(x + &pi;) = &minus;sin x, sin(&minus;x) = &minus;sin x, and
&pi; = 3.14159265&hellip;. A deck is a list of values of <code>x</code>; your routine is called once
for each. No <code>/</code>, no <code>sqrt</code>.`,
    accept: `|s &minus; sin x| &le; ${ANGLE_TOL} &times; max(|sin x|, 0.01) for every value of x on the deck.`,
    acceptPlain: `For every value of x, <code>s</code> must be within 0.3 % of sin x; where |sin x| is below 0.01,
within 0.00003.`,
    from: 'Admiralty, tide tables',
    body: `<p>A tide is a sum of waves. For each one we need the sine of its angle after many hours,
and the angle has by then run up to 100 radians.</p>`,
    acceptedNote: `Cody&ndash;Waite reduction with &pi; held in parts is how every <code>sin</code> handles moderate
arguments. For huge ones (10<sup>200</sup>) libraries use Payne&ndash;Hanek reduction, which stores
2/&pi; to over a thousand bits.`,
  }),
  hints: [
    `<p>On the deck <em>x = 10</em> the series returns 0.4551, and sin 10 = &minus;0.544: its terms
grow to 2756 (10&#8313;/9!) before they shrink, and they cancel to less than 1. The identity sin(x + &pi;) = &minus;sin x on the card lets you bring x near 0 first. Once you do, watch <em>x = 81.68</em>
and <em>near the zeros</em>, where sin x is close to 0; in the picture of <em>x from -100 to 100</em>
a reduction that is slightly off shows as spikes at the multiples of &pi;.</p>`,
    `<p>81.68 is 26&pi; &minus; 0.0014, so the reduced angle is about &minus;0.0014, and sin 81.68 is
about that angle itself. Every rounding error made while subtracting 26&pi; lands in that small number.
With &pi; held as 3.142 (0.0004 too large), subtracted 26 times and rounded each time, the routine
returns 0.032. With &pi; held as 3.1 + 0.04159, the product 26 &times; 0.04159 = 1.08134 is stored
as 1.081, an error of 0.0003, a fifth of the answer: the routine returns &minus;0.001.</p>`,
    `<p>Split &pi; so that the only rounded step is tiny. Subtract 3.14 inside the loop that counts k:
for a 4-digit x that subtraction is exact. Then subtract k &times; 0.001593 once, at the end. That
product is rounded only in its fourth digit, about 10<sup>&minus;6</sup>.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'angle:whole-division', manual: 'builtins',
        html: `Whole numbers have their own division: <code>k // 2</code> is the quotient rounded down and
<code>k % 2</code> the remainder (0 or 1 for k &ge; 0). Both are free. On a real number they stop the
machine.`,
        code: `k = 7\nh = k % 2\ns = x * h\nreturn s` },
    ],
  },
  precision: P, features: [], disabled: NO_UNITS, library: [], dims: [], exports: [],
  routines: [{ name: 'sine', params: [scalar('x', 'in'), vector('c', 'in', [41]), scalar('s', 'out')], starter: '' }],
  ...sweep({ routine: 'sine', input: 'x', args: (x) => [x, 'c'], exact: Math.sin, err: sineErr, tol: ANGLE_TOL, perCycles: ANGLE_C, perSteps: ANGLE_S,
    unit: 'max(|sin x|, 0.01)',
    label: 'the largest error over the deck, in % of max(|sin x|, 0.01),',
    explain: (r) => `It is at x = ${fmtValue(r.at)}, where s = ${fmtValue(r.value)} and sin x = ${fmtValue(Math.sin(r.at))}` }),
  tests() {
    const d = (name, values) => tdeck(name, values, ANGLE_C, ANGLE_S, { inputs: { c: FACT } });
    return [d('x = 0.5', [0.5]), d('x = 10', [10]), d('x = 3', [3]), d('x = -50', [-50]), d('x = 0', [0]),
      d('x = 81.68', [81.68]), d('x = 78.54', [78.54]), d('near the zeros', nearZeros()),
      d('x near 0', nearZero(1e-6, 1.6, 300)), d('x from -100 to 100', sample(bothSigns(0.001, 100), 33, ANGLE_KEEP))];
  },
  limits: { size: 40, stepsStated: true },
  par: { cycles: 79404, size: 18, error: 0.4362 },
  solutions: {
    intended: { sources: { sine: ANGLE_SRC.intended }, expect: 'pass' },
    naive: { sources: { sine: ANGLE_SRC.naive }, expect: 'fail', failsOn: 'x = 10' },
    'one constant 3.142': { sources: { sine: ANGLE_SRC.one }, expect: 'fail', failsOn: 'x = 81.68' },
    'two parts, as in TEN TO THE K': { sources: { sine: ANGLE_SRC.twoParts }, expect: 'fail', failsOn: 'x = 81.68' },
    '3.14 times k, not subtracted': { sources: { sine: ANGLE_SRC.timesK }, expect: 'fail' },
    'three parts': { sources: { sine: ANGLE_SRC.three }, expect: 'pass' },
    'four parts': { sources: { sine: ANGLE_SRC.four }, expect: 'pass' },
    'x for |x| <= 0.135 (control)': { sources: { sine: ANGLE_SRC.small }, expect: 'fail' },
    'two terms for |x| <= 0.7536 (control)': { sources: { sine: ANGLE_SRC.cubic }, expect: 'fail' },
  },
};

// ------------------------------------------------------------------ 12.8 EVEN ERROR

const EVEN_TOL = 0.0015;
const M4 = machineOps(P);
/** p(x) = x·(k0 + x²·(k1 + x²·k2)) at four digits, each operation rounded, in this order. */
export function evenPoly([k0, k1, k2], x) {
  const z = M4.mul(x, x);
  return M4.mul(x, M4.add(k0, M4.mul(z, M4.add(k1, M4.mul(z, k2)))));
}
const EVEN_SRC = {
  intended: `k[0] = 0.9999\nk[1] = -0.166\nk[2] = 0.007603\n`,
  naive: `k[0] = 1.0\nk[1] = -0.1667\nk[2] = 0.008333\n`,
  last: `k[0] = 1.0\nk[1] = -0.1667\nk[2] = 0.007903\n`,
  two: `k[0] = 1.0\nk[1] = -0.1661\nk[2] = 0.00765\n`,
  econ: `k[0] = 0.9997\nk[1] = -0.1656\nk[2] = 0.007477\n`,
};

export const evenError = {
  id: 'even-error', chapter: 12, order: 8, title: 'EVEN ERROR',
  brief: card({
    ret: `Set <code>k[0]</code>, <code>k[1]</code> and <code>k[2]</code> so that p(x) =
x&middot;(k[0] + x&sup2;&middot;(k[1] + x&sup2;&middot;k[2])) is within 0.15 % of sin x for 0.001 &le; x &le; 1.571.`,
    given: `<code>k</code>, a vector of 3 numbers that arrives holding old numbers: write all three.
After your routine finishes, the Bureau evaluates p(x) on the machine (four digits, each operation rounded,
in the order of the formula) for every value of x on the deck. sin x = x &minus; x&sup3;/3! +
x&#8309;/5! &minus; &hellip;.`,
    accept: `|p(x) &minus; sin x| &le; ${EVEN_TOL} &times; sin x for every value of x on the deck.`,
    acceptPlain: `For every value of x, p(x) must be within 0.15 % of sin x.`,
    from: 'Admiralty, tide tables',
    body: `<p>A routine for ANGLE can sum as many terms of the series as it needs. The tide machine's
routine has room for three coefficients, and the 0.15 % must hold over the whole quarter turn, up to x = 1.571.</p>`,
    acceptedNote: `Coefficients chosen so the error peaks evenly are a minimax approximation (Chebyshev;
Remez, 1934). Hastings's <i>Approximations for Digital Computers</i> (1955) gives tables of such
coefficients, and the polynomial kernels of library sines and exponentials today are tuned the same way.`,
  }),
  hints: [
    `<p>With the first three coefficients of the series (1, &minus;0.1667, 0.008333), the deck
<em>x = 1.571</em> gives p = 1.004. In the picture of <em>x from 0.001 to 1.571</em> the error stays
within the scatter of rounding (about 0.05 %) until about x = 1, and then climbs.</p>`,
    `<p>The series' coefficients are right for x near 0, where every term after the first is tiny.
The card limits the worst error over the whole interval, and that error sits at the far end, where
the terms left out still add up to about 0.4 %.</p>`,
    `<p>Change the coefficients so that the error is spread out. Lower k[2] a little: the error at the
end drops, and a dip appears in the middle. The best set makes the peaks of the error about the same
size, alternating in sign (rounding blurs them a little). Edit, run, and watch the picture move.</p>`,
  ],
  precision: P, features: [], disabled: NO_UNITS, library: [], dims: [], exports: [],
  routines: [{ name: 'coeffs', params: [vector('k', 'out', [3])], starter: '' }],
  *driver(ctx, test) {
    yield* ctx.call('coeffs');
    const k = ctx.read('k');
    const rows = [];
    for (const x of test.values) {
      let p;
      try { p = evenPoly(k, x); } catch { p = NaN; }
      const row = { at: x, value: p, error: (p - Math.sin(x)) / Math.sin(x) };
      ctx.keep(row);
      rows.push(row);
    }
    return rows;
  },
  table: { by: 'error', limit: 2000 },
  check(test, mem, info) {
    const label = 'the largest error of p over the deck, in % of sin x,';
    let worst = -1, at = null;
    for (const r of info.table) { const e = Number.isNaN(r.error) ? Infinity : Math.abs(r.error); if (e > worst) { worst = e; at = r; } }
    if (!Number.isFinite(worst)) return { ok: false, label, message: `At x = ${fmtValue(at.at)} the machine could not evaluate p (a result overflowed)` };
    return verdict(worst, EVEN_TOL, label, `It is at x = ${fmtValue(at.at)}, where p = ${fmtValue(at.value)} and sin x = ${fmtValue(Math.sin(at.at))}`, { percent: true });
  },
  views: [
    { kind: 'plot', title: 'error at each x',
      about: 'One point for each value of x on the deck: the error of p(x), in % of sin x. The dashed lines are the 0.15 % allowed.',
      data(test, mem, info) {
        const rows = info.table;
        if (!rows.length) return null;
        return { x: rows.map((r) => r.at), series: [{ label: 'error of p, % of sin x', y: rows.map((r) => (Number.isFinite(r.error) ? 100 * Math.max(-0.015, Math.min(0.015, r.error)) : null)) }],
          lines: [{ y: 100 * EVEN_TOL, label: 'allowed' }, { y: -100 * EVEN_TOL }], xlabel: 'x', ylabel: '%' };
      } },
  ],
  tests() {
    const d = (name, values) => ({ name, values, inputs: { k: [9, 9, 9] } });
    return [d('x = 0.1', [0.1]), d('x = 1', [1]), d('x = 1.571', [1.571]), d('x from 0.001 to 1.571', [...grid(0.001, 1.571), 1.571])];
  },
  limits: {},
  par: { cycles: 0, size: 3, error: 0.3368 },
  solutions: {
    intended: { sources: { coeffs: EVEN_SRC.intended }, expect: 'pass' },
    naive: { sources: { coeffs: EVEN_SRC.naive }, expect: 'fail', failsOn: 'x from 0.001 to 1.571' },
    'only the last tuned': { sources: { coeffs: EVEN_SRC.last }, expect: 'pass' },
    'k[0] = 1, two tuned': { sources: { coeffs: EVEN_SRC.two }, expect: 'pass' },
    'the series to x^7, folded in': { sources: { coeffs: EVEN_SRC.econ }, expect: 'pass' },
    'leaves k[2] as it was': { sources: { coeffs: `k[0] = 1.0\nk[1] = -0.1667\n` }, expect: 'fail', failsOn: 'x = 1' },
  },
};

// ------------------------------------------------------------------ 12.9 TAKINGS

const TAKE_TOL = 0.008;
const TAKE_SRC = {
  intended: `n = len(v)\ntop = -1\nfor i in range(n):\n    t = v[i]\n    c = i + 1\n    while c % 2 == 0:\n        t = w[top] + t\n        top -= 1\n        c = c // 2\n    top += 1\n    w[top] = t\ns = w[top]\nfor j in range(top - 1, -1, -1):\n    s = w[j] + s\nreturn s\n`,
  naive: `n = len(v)\ns = 0.0\nfor i in range(n):\n    s = s + v[i]\nreturn s\n`,
  ledger: `n = len(v)\ns = 0.0\nc = 0.0\nfor i in range(n):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - y\n    s = t\nreturn s\n`,
  halve: `n = len(v)\nfor i in range(n):\n    w[i] = v[i]\nm = n\nwhile m > 1:\n    h = m // 2\n    for i in range(h):\n        w[i] = w[2 * i] + w[2 * i + 1]\n    if m % 2 == 1:\n        w[h] = w[m - 1]\n        h += 1\n    m = h\ns = w[0]\nreturn s\n`,
  two: `n = len(v)\na = 0.0\nb = 0.0\nfor i in range(n):\n    if i % 2 == 0:\n        a = a + v[i]\n    else:\n        b = b + v[i]\ns = a + b\nreturn s\n`,
};
const fanout = (B, reversed = false) => `n = len(v)\nfor i in range(n):\n    w[i] = v[${reversed ? 'n - 1 - i' : 'i'}]\nm = n\nwhile m > 1:\n    h = 0\n    i = 0\n    while i < m:\n        t = w[i]\n        for j in range(i + 1, min(i + ${B}, m)):\n            t = t + w[j]\n        w[h] = t\n        h += 1\n        i += ${B}\n    m = h\ns = w[0]\nreturn s\n`;
const blocks = (B, backwards = false) => `n = len(v)\ns = 0.0\nnb = 0\ni = 0\nwhile i < n:\n    t = 0.0\n    for j in range(i, min(i + ${B}, n)):\n        t = t + v[${backwards ? 'n - 1 - j' : 'j'}]\n    w[nb] = t\n    nb += 1\n    i += ${B}\nfor j in range(nb):\n    s = s + w[j]\nreturn s\n`;
const blocksThenPairs = (B) => `n = len(v)\nnb = 0\ni = 0\nwhile i < n:\n    t = v[i]\n    for j in range(i + 1, min(i + ${B}, n)):\n        t = t + v[j]\n    w[nb] = t\n    nb += 1\n    i += ${B}\nm = nb\nwhile m > 1:\n    h = m // 2\n    for i in range(h):\n        w[i] = w[2 * i] + w[2 * i + 1]\n    if m % 2 == 1:\n        w[h] = w[m - 1]\n        h += 1\n    m = h\ns = w[0]\nreturn s\n`;
/** One large value, 0.499 at the first index of each sibling group along index 0's path in a tree of fan-out B, 10⁻¹⁰ elsewhere. */
export function advPairs(B, n = 1024) {
  return Array.from({ length: n }, (_, i) => {
    if (i === 0) return 1000;
    for (let p = 1; p < n; p *= B) if (i % p === 0 && Math.floor(i / p) % B !== 0 && i < p * B) return 0.499;
    return 1e-10;
  });
}
/** Widths per level, as [13, 2, 2, …]: v[0] large, 0.499 at every sibling of v[0]'s path, 10⁻¹⁰ elsewhere. */
export function advLevels(widths, n = 1024) {
  const v = Array(n).fill(1e-10); v[0] = 1000;
  let p = 1;
  for (const w of widths) { for (let j = 1; j < w; j++) if (j * p < n) v[j * p] = 0.499; p *= w; if (p >= n) break; }
  return v;
}

/** Σv in float64 with Neumaier's compensation: the correctly rounded sum here (0.1 + 0.2 + 0.3 gives 0.6). */
export function exactSum(v) {
  let s = 0, c = 0;
  for (const x of v) { const t = s + x; c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s; s = t; }
  return s + c;
}

export const takings = {
  id: 'takings', chapter: 12, order: 9, title: 'TAKINGS',
  brief: card({
    ret: `Return <code>s</code>, the sum v[0] + v[1] + &hellip; + v[n &minus; 1].`,
    budget: `At most 1.6n + 4 cycles on a deck of <code>n</code> numbers (rounded down), and SIZE at most 30.`,
    given: `<code>v</code>, a vector of <code>n</code> numbers, 1 &le; n &le; 1024 (<code>n</code> is the
length of <code>v</code>), each with 0 &lt; v[i] &le; 1000; <code>w</code>, a scratch vector of n
entries that arrives holding old numbers. No <code>/</code>, no <code>sqrt</code>.`,
    accept: `|s &minus; exact sum| &le; ${TAKE_TOL} &times; exact sum.`,
    acceptPlain: `<code>s</code> must be within 0.8 % of the exact sum.`,
    from: 'Gas Board, accounts',
    body: `<p>Quarterly takings: up to 1024 meter readings for a district, from a few pence to a large
works. Machine time is charged to us at 1.6 cycles a reading, and the total must be right to 0.8 %.</p>`,
    acceptedNote: `Adding in pairs is pairwise summation. NumPy's <code>sum</code> does it above blocks of 128
numbers, each added with eight running totals.`,
  }),
  hints: [
    `<p>On the deck <em>one large, then pence</em> (999.9, then 1000 readings of 0.04999; the exact sum
is 1049.89) a plain loop returns 999.9: after the first reading, 999.9 + 0.04999 rounds back to 999.9
every time. On <em>steady takings</em> (1024 readings of 0.7777) it returns 816.6 instead of
796.4.</p>`,
    `<p>Each addition is rounded to the last digit of the total, and late in a long loop the total is
far larger than the reading being added. Small readings vanish, and equal readings make the same
rounding error in the same direction a thousand times. LEDGER's correction would fix it, but costs 4
cycles a reading.</p>`,
    `<p>Add in pairs, then add the pair sums in pairs, and so on: a tree. Each reading then passes
through about ten additions (2<sup>10</sup> = 1024) instead of up to a thousand, and each addition
is between partial sums of similar length. You can do it in one pass: keep one partial sum for each
level in <code>w</code>, and after reading number i (counting from 1) merge as many times as 2
divides i.</p>`,
  ],
  precision: P, features: [], disabled: NO_UNITS, library: [], dims: ['n'], exports: [],
  routines: [{ name: 'takings', params: [vector('v', 'in'), vector('w', 'scratch'), scalar('s', 'out')], starter: '' }],
  tests(rng) {
    const d = (name, v) => ({ name, dims: { n: v.length }, inputs: { v, w: v.map((x, i) => (i % 2 ? 9 : -9)) }, cycleCap: Math.floor(1.6 * v.length) + 4, stepCap: 2e6 });
    const above = (B) => [B, ...Array(12).fill(2)];
    const decks = [
      d('four numbers', [1.5, 2.25, 0.125, 4]),
      d('steady takings', Array(1024).fill(0.7777)),
      d('one large, then pence', [999.9, ...Array(1000).fill(0.04999)]),
      d('growing amounts', Array.from({ length: 1000 }, (_, i) => round(0.05 * 1.0069 ** i, P))),
      d('odd length', Array(1023).fill(0.3333)),
      d('one reading', [5.5]), d('two readings', [999.9, 0.04999]), d('three readings', [0.1, 0.2, 0.3]),
      ...[3, 4, 5, 6, 7, 8, 16, 32].map((B) => d(`large, halves, dust (${B})`, advPairs(B))),
      ...[3, 4, 5, 6, 7, 8, 16, 32].map((B) => d(`dust, halves, large (${B})`, advPairs(B).reverse())),
      ...[10, 13, 16].map((B) => d(`large, block, pairs (${B})`, advLevels(above(B)))),
      ...[10, 13, 16].map((B) => d(`pairs, block, large (${B})`, advLevels(above(B)).reverse())),
    ];
    for (let t = 0; t < 4; t++) {
      const n = rng.int(500, 1024);
      let name = `random, n = ${n}`;
      for (let k = 2; decks.some((x) => x.name === name); k++) name = `random, n = ${n} (${k})`;
      decks.push(d(name, Array.from({ length: n }, () => round(Math.exp(rng.uniform(Math.log(0.01), Math.log(999))), P))));
    }
    return decks;
  },
  check(test, mem, info) {
    const label = 'the error in s, in % of the exact sum,';
    if (mem.s === undefined) return { ok: false, label, message: 'the routine did not return s' };
    const t = exactSum(info.loaded.v);
    return verdict(Math.abs(mem.s - t) / t, TAKE_TOL, label, `The exact sum is ${fmtValue(t)}`, { percent: true });
  },
  limits: { size: 30 },
  par: { cycles: 29817, size: 14, error: 0.4941 },
  solutions: {
    intended: { sources: { takings: TAKE_SRC.intended }, expect: 'pass' },
    naive: { sources: { takings: TAKE_SRC.naive }, expect: 'fail', failsOn: 'odd length' },
    "LEDGER's correction": { sources: { takings: TAKE_SRC.ledger }, expect: 'fail', failsOn: 'steady takings' },
    'copy, then halve the list': { sources: { takings: TAKE_SRC.halve }, expect: 'pass' },
    'adds into w as it arrives': { sources: { takings: TAKE_SRC.halve.replace('for i in range(n):\n    w[i] = v[i]', 'w[0] += v[0]\nfor i in range(1, n):\n    w[i] = v[i]') }, expect: 'fail', failsOn: 'one reading' },
    'tree of fan-out 3': { sources: { takings: fanout(3) }, expect: 'pass' },
    'tree of fan-out 4': { sources: { takings: fanout(4) }, expect: 'pass' },
    'tree of fan-out 5': { sources: { takings: fanout(5) }, expect: 'fail' },
    'tree of fan-out 6, read backwards': { sources: { takings: fanout(6, true) }, expect: 'fail' },
    'tree of fan-out 8': { sources: { takings: fanout(8) }, expect: 'fail' },
    'blocks of 32, then their sums': { sources: { takings: blocks(32) }, expect: 'fail', failsOn: 'large, halves, dust (32)' },
    'blocks of 32 from the end': { sources: { takings: blocks(32, true) }, expect: 'fail', failsOn: 'dust, halves, large (32)' },
    'blocks of 16, then their sums': { sources: { takings: blocks(16) }, expect: 'fail' },
    'blocks of 10, then pairs': { sources: { takings: blocksThenPairs(10) }, expect: 'pass' },
    'blocks of 13, then pairs': { sources: { takings: blocksThenPairs(13) }, expect: 'fail' },
    'two running totals': { sources: { takings: TAKE_SRC.two }, expect: 'fail', failsOn: 'odd length' },
  },
};

// ------------------------------------------------------------------ ★ TWO ROOTS

const QUAD_TOL = 0.003;
const QUAD_SRC = {
  intended: `acc = b * b\nacc -= 4 * a * c\nd = acc\ns = sqrt(d)\nif b >= 0:\n    q = -0.5 * (b + s)\nelse:\n    q = -0.5 * (b - s)\nif q == 0:\n    return 0.0, 0.0\nu = q / a\nw = c / q\nx1 = min(u, w)\nx2 = max(u, w)\nreturn x1, x2\n`,
  naive: `d = b * b - 4 * a * c\ns = sqrt(d)\nu = (-b - s) / (2 * a)\nw = (-b + s) / (2 * a)\nx1 = min(u, w)\nx2 = max(u, w)\nreturn x1, x2\n`,
  stable: `d = b * b - 4 * a * c\ns = sqrt(d)\nif b >= 0:\n    q = -0.5 * (b + s)\nelse:\n    q = -0.5 * (b - s)\nif q == 0:\n    return 0.0, 0.0\nu = q / a\nw = c / q\nx1 = min(u, w)\nx2 = max(u, w)\nreturn x1, x2\n`,
  accTextbook: `acc = b * b\nacc -= 4 * a * c\nd = acc\ns = sqrt(d)\nu = (-b - s) / (2 * a)\nw = (-b + s) / (2 * a)\nx1 = min(u, w)\nx2 = max(u, w)\nreturn x1, x2\n`,
};
QUAD_SRC.switch = `if abs(b) <= 1:\n` + QUAD_SRC.accTextbook.split('\n').filter(Boolean).map((l) => `    ${l}`).join('\n') + '\n' + QUAD_SRC.intended;
/** Both roots of ax² + bx + c in float64 (b² ≥ 4ac), smaller first, computed stably. */
export function quadRoots(a, b, c) {
  const D = b * b - 4 * a * c, s = Math.sqrt(Math.max(D, 0));
  const q = -0.5 * (b + (b >= 0 ? s : -s));
  if (q === 0) return [0, 0];
  const u = q / a, w = c / q;
  return [Math.min(u, w), Math.max(u, w)];
}

export const twoRoots = {
  id: 'two-roots', chapter: 12, order: 10, title: 'TWO ROOTS', optional: true, after: [3],
  brief: card({
    ret: `Return <code>x1</code> and <code>x2</code>, the two real roots of a&middot;x&sup2; + b&middot;x + c = 0,
with x1 &le; x2 (a double root twice).`,
    given: `<code>a</code>, <code>b</code>, <code>c</code>, three numbers with a &ne; 0 and b&sup2; &ge;
4ac; each of |a|, |b|, |c| is 0 or between 10<sup>&minus;50</sup> and 10<sup>50</sup>. This job runs on the
Bureau's main Mark II, which has <code>/</code>, <code>sqrt</code> and <code>acc</code>.`,
    accept: `x1 &le; x2, and |x1 &minus; r1| &le; ${QUAD_TOL} &times; |r1| and |x2 &minus; r2| &le; ${QUAD_TOL} &times; |r2|,
where r1 &le; r2 are the exact roots (so a root that is exactly 0 must be 0).`,
    acceptPlain: `The roots must come smaller first, and each must be within 0.3 % of the exact root.`,
    from: 'Ballistics Section',
    body: `<p>Times of flight from a quadratic, and the client wants both roots, the short one as well
as the long one.</p>`,
    acceptedNote: `The formula with q = &minus;(b + sign(b)&middot;&radic;D)/2 is in every numerical
library; computing D = b&sup2; &minus; 4ac in extra precision is the second repair, made today with a fused
multiply&ndash;add.`,
  }),
  hints: [
    `<p>On the deck <em>one large, one small</em> (x&sup2; &minus; 1000x + 1, roots 0.001 and 999.999)
the small root comes out 0. If the larger root is right, the textbook formula is not wrong: look at
which of its two subtractions loses the digits.</p>`,
    `<p>&minus;b &minus; &radic;D or &minus;b + &radic;D: one of them subtracts two numbers that agree in
every digit, as in SMALL DIFFERENCE. The product of the roots is c/a, so the root that cancels can be
had from the other. On <em>nearly equal roots</em> (b&sup2; and 4ac agree in three digits) D itself
has no correct digit, and both roots move.</p>`,
    `<p>Compute q = &minus;(b + sign(b)&middot;&radic;D)/2, which adds two numbers of the same sign, and
take the roots q/a and c/q (if q is 0, both roots are 0). Form D = b&sup2; &minus; 4ac in
<code>acc</code>, which works to eight digits, so the subtraction cancels digits the four-digit
answer does not need (Kahan's repair). Only when b&sup2; and 4ac agree in nearly all eight digits
does D still round to 0.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'two-roots:two-results', manual: 'control',
        html: `A routine with two results returns both on one line, in the order of the signature:
<code>return x1, x2</code>.`,
        code: `u = -b\nw = -c\nreturn u, w` },
    ],
  },
  precision: P, features: ['acc'], library: [], dims: [], exports: [],
  routines: [{ name: 'roots', params: [scalar('a', 'in'), scalar('b', 'in'), scalar('c', 'in'), scalar('x1', 'out'), scalar('x2', 'out')], starter: '' }],
  tests(rng) {
    const d = (name, [a, b, c]) => ({ name, inputs: { a, b, c }, cycleCap: 1000 });
    const decks = [
      d('x squared, -3x, 2', [1, -3, 2]), d('one large, one small', [1, -1000, 1]), d('large b, tiny c', [1, 2.5e8, 3e-8]),
      d('nearly equal roots', [1, -13.29, 44.14]), d('nearly equal, smaller', [1, -3.608, 3.254]), d('equal roots', [4, -12, 9]),
      d('a zero root', [2, 5, 0]), d('no middle term', [1, 0, -4]), d('all zero but a', [3, 0, 0]),
      d('scaled family', [2.5e-30, 1e-20, -4e-11]), d('one large, scaled down', [1e-6, -0.001, 1e-6]), d('one large, scaled up', [1e6, -1e9, 1e6]),
      d('large b, scaled down', [1e-10, 0.025, 3e-18]),
    ];
    for (let t = 0; t < 24; t++) {
      // two roots of random size and sign, gap from 10^-3.5 to 10 relative, then rounded coefficients that keep b² ≥ 4ac
      for (;;) {
        const r1 = (rng.next() < 0.5 ? -1 : 1) * 10 ** rng.uniform(-3, 3);
        const r2 = r1 * (1 + (rng.next() < 0.5 ? -1 : 1) * 10 ** rng.uniform(-3.5, 1));
        const a = round(10 ** rng.uniform(-2, 2) * (rng.next() < 0.3 ? -1 : 1), P);
        const b = round(-a * (r1 + r2), P), c = round(a * r1 * r2, P);
        if (b * b - 4 * a * c >= 0 && c !== 0) { decks.push(d(`random (${t + 1})`, [a, b, c])); break; }
      }
    }
    return decks;
  },
  check(test, mem, info) {
    const label = 'the larger error of the two roots, in % of that root,';
    if (mem.x1 === undefined || mem.x2 === undefined) return { ok: false, label, message: 'the routine did not return x1 and x2' };
    if (!(mem.x1 <= mem.x2)) return { ok: false, label, message: `x1 = ${fmtValue(mem.x1)} is larger than x2 = ${fmtValue(mem.x2)}; the smaller root comes first` };
    const { a, b, c } = info.loaded;
    const [r1, r2] = quadRoots(a, b, c);
    const e = (x, r) => (r === 0 ? (x === 0 ? 0 : Infinity) : Math.abs(x - r) / Math.abs(r));
    const e1 = e(mem.x1, r1), e2 = e(mem.x2, r2);
    if (!Number.isFinite(e1) || !Number.isFinite(e2)) return { ok: false, label, message: `one root is exactly 0, so it must be returned as 0; got x1 = ${fmtValue(mem.x1)}, x2 = ${fmtValue(mem.x2)}` };
    return verdict(Math.max(e1, e2), QUAD_TOL, label, `The exact roots are ${fmtValue(r1)} and ${fmtValue(r2)}; got ${fmtValue(mem.x1)} and ${fmtValue(mem.x2)}`, { percent: true });
  },
  limits: {},
  par: { cycles: 952, size: 13, error: 0.2218 },
  solutions: {
    intended: { sources: { roots: QUAD_SRC.intended }, expect: 'pass' },
    naive: { sources: { roots: QUAD_SRC.naive }, expect: 'fail', failsOn: 'one large, one small' },
    'stable q, plain D': { sources: { roots: QUAD_SRC.stable }, expect: 'fail', failsOn: 'nearly equal roots' },
    'textbook formula, D in acc': { sources: { roots: QUAD_SRC.accTextbook }, expect: 'fail', failsOn: 'one large, one small' },
    'textbook when |b| <= 1 (control)': { sources: { roots: QUAD_SRC.switch }, expect: 'fail', failsOn: 'one large, scaled down' },
  },
};

export const jobs = [nearOne, noDivider, root, length, growth, tenToTheK, angle, evenError, takings, twoRoots];

// The input families on the cards: [largest dimension, smallest nonzero size, largest size] of any
// number on a deck's inputs (table values are checked by test/curriculum-ch12.test.js).
export const family = {
  'near-one': [0, 0, 0], 'no-divider': [0, 0, 0], root: [0, 0, 0], length: [10, 1e-200, 1e200],
  growth: [0, 1e-48, 1], 'ten-to-the-k': [0, 1e-48, 1], angle: [0, 1e-48, 1], 'even-error': [0, 0, 0],
  takings: [1024, 1e-10, 1000], 'two-roots': [0, 1e-50, 1e50],
};
