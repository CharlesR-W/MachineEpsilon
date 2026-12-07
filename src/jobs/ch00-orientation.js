// Chapter 0 · Rounding (Mark I, 3 digits).
import { card, round, scalar, vector, verdict, sizedError, fmtMeasure } from './util.js';

const P = 3;

export const chapter = {
  id: 'ch0', number: 0, title: 'Rounding', machine: 'Mark I', precision: P,
  intro: `<p>How rounding every result to 3 significant digits puts rounding error into a sum or a difference, and how to keep that error small.</p>`,
};

/**
 * A name for a random deck: `random, n = 12`. If an earlier deck already has that name, a
 * counter is added (`random, n = 12 (2)`) so that every deck name in a job is unique.
 */
function randomName(decks, what) {
  const base = `random, ${what}`;
  let name = base;
  for (let k = 2; decks.some((d) => d.name === name); k++) name = `${base} (${k})`;
  return name;
}

const unsetMessage = (name) => `the routine did not return ${name}`;

// ---------------------------------------------------------------- 0.1 ADD

const ADD_TOL = 0.02;

export const add = {
  id: 'add', chapter: 0, order: 1, title: 'ADD',
  brief: card({
    summary: 'Add four numbers and see how the sum is rounded',
    task: `Return <code>v[0] + v[1] + v[2] + v[3]</code>.`,
    accept: `Within 2% of the exact sum.`,
    reference: { 'four numbers': { s: '107.5' } },
  }),
  intro: [
    { name: '3 significant digits',
      text: `Every real result is rounded to 3 significant digits before anything else uses it. A tie (exactly halfway) is rounded half to even: the last digit kept is even.`,
      code: `s = 7.50 + 100      # 107.5   → 108\ns = 104 + 2.50      # 106.5   → 106\ns = 1000 + 4.56     # 1004.56 → 1000\ns = 0.01 + 0.00456  # 0.01456 → 0.0146` },
    { name: 'Tape',
      text: `Lists each real operation as exact result → stored result. Press Step to run one line at a time.`,
      code: `s = v[3] + v[2]     # Tape: 100 + 3.75 = 103.75 → 104` },
  ],
  hints: [
    `<p>Line 1 adds only v[0] to v[2], giving 7.50; it leaves out <code>v[3]</code>, which is 100. With it, the Tape shows 7.50 + 100 = 107.5 &rarr; 108.</p>`,
  ],
  precision: P, features: [], library: [], dims: ['n'],
  // Practice only: nothing is filed in the library.
  exports: [],
  routines: [{
    name: 'add',
    params: [vector('v', 'in'), scalar('s', 'out')],
    starter: `s = v[0] + v[1] + v[2]\nreturn s\n`,
  }],
  tests() {
    return [{ name: 'four numbers', dims: { n: 4 }, inputs: { v: [1.25, 2.5, 3.75, 100] } }];
  },
  check(test, mem, info) {
    const v = info.loaded.v;
    if (mem.s === undefined) return { ok: false, message: unsetMessage('s') };
    const exact = v.reduce((a, b) => a + b, 0);
    const scale = v.reduce((a, b) => a + Math.abs(b), 0);
    const out = sizedError(mem.s - exact, scale, ADD_TOL, 'the error in s, in % of the exact sum,', { percent: true, explain: false });
    return { ...out, message: `s = ${fmtMeasure(mem.s, 4)}; the exact sum is ${fmtMeasure(exact, 4)}` };
  },
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 3, size: 1, error: 0.233 },
  solutions: {
    intended: { sources: { add: `s = v[0] + v[1] + v[2] + v[3]\nreturn s\n` }, expect: 'pass' },
    starter: { sources: { add: `s = v[0] + v[1] + v[2]\nreturn s\n` }, expect: 'fail', failsOn: 'four numbers' },
    'other order': { sources: { add: `s = v[3] + v[2] + v[1] + v[0]\nreturn s\n` }, expect: 'pass' },
  },
};

// ---------------------------------------------------------------- 0.2 SMALL DIFFERENCE

const EXCESS_TOL = 0.03;
const excessExact = (x) => 1 / (Math.sqrt(x * x + 1) + x); // stable in float64 for x >= 0

export const smallDifference = {
  id: 'small-difference', chapter: 0, order: 2, title: 'SMALL DIFFERENCE',
  brief: card({
    summary: 'Compute √(x² + 1) − x for x up to 5000',
    task: `Return <code>e</code> = &radic;(x&sup2; + 1) &minus; x.`,
    accept: `Within 3% of the exact value: for x = 40, e &asymp; 0.0125, so within 0.0004.`,
    inputs: `0 &le; x &le; 5000.`,
  }),
  intro: [
    { name: 'sqrt(x)',
      text: `Square root, built in. There is no <code>**</code>: write <code>x * x</code>.`,
      code: `e = sqrt(x * x + 1)` },
  ],
  hints: [
    `<p>On <em>x = 40</em> the Tape shows 1600 + 1.00 = 1601 &rarr; 1600, then &radic;1600 = 40 and 40.0 &minus; 40.0 = 0. The 1 is rounded away before the subtraction, so e = 0 instead of 0.0125.</p>`,
    `<p>Splitting the formula into more lines rounds in the same places, so you need a form of e that does not subtract two nearly equal numbers (cancellation). Try multiplying e by (&radic;(x&sup2; + 1) + x) / (&radic;(x&sup2; + 1) + x).</p>`,
    `<p>This is rationalizing the numerator: (&radic;(x&sup2; + 1) &minus; x)&middot;(&radic;(x&sup2; + 1) + x) = (x&sup2; + 1) &minus; x&sup2; = 1, so e = 1 / (&radic;(x&sup2; + 1) + x), which has no subtraction.</p>`,
  ],
  precision: P, features: [], library: [], dims: [],
  routines: [{
    name: 'excess',
    params: [scalar('x', 'in'), scalar('e', 'out')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'x = 0.75', inputs: { x: 0.75 } },
      { name: 'x = 3', inputs: { x: 3 } },
      { name: 'x = 40', inputs: { x: 40 } },
      { name: 'x = 10', inputs: { x: 10 } },
      { name: 'x = 0', inputs: { x: 0 } },
    ];
    for (let k = 1; k <= 6; k++) {
      const x = round(Math.exp(rng.uniform(Math.log(0.2), Math.log(5000))), P);
      decks.push({ name: randomName(decks, `x = ${x}`), inputs: { x } });
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.e === undefined) return { ok: false, message: unsetMessage('e') };
    const t = excessExact(info.loaded.x);
    return verdict(Math.abs(mem.e - t) / t, EXCESS_TOL, 'the error in e, in % of its exact value,', `e = ${fmtMeasure(mem.e, 3)}; the exact value is ${fmtMeasure(t, 3)}`, { percent: true });
  },
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 165, size: 1, error: 0.101 },
  reference: { excess: `# Bureau standard routine: takes x outside the square root when x > 1, against overflow of x * x
if x > 1:
    t = 1 / x
    e = 1 / (x * sqrt(1 + t * t) + x)
else:
    e = 1 / (sqrt(x * x + 1) + x)
return e
` },
  solutions: {
    intended: { sources: { excess: `e = 1 / (sqrt(x * x + 1) + x)\nreturn e\n` }, expect: 'pass' },
    naive: { sources: { excess: `e = sqrt(x * x + 1) - x\nreturn e\n` }, expect: 'fail', failsOn: 'x = 40' },
    'naive, rearranged': { sources: { excess: `t = x * x + 1\nr = sqrt(t)\ne = r - x\nreturn e\n` }, expect: 'fail', failsOn: 'x = 40' },
    'series, switched too late': {
      sources: { excess: `if x > 10:\n    e = 0.5 / x - 0.125 / (x * x * x)\nelse:\n    e = sqrt(x * x + 1) - x\nreturn e\n` },
      expect: 'fail', failsOn: 'x = 10',
    },
    'series for large x': {
      // 1/(2x) - 1/(8x^3) is within 1 % of the excess for x > 2, where the direct form is still good
      sources: { excess: `if x > 2:\n    e = 0.5 / x - 0.125 / (x * x * x)\nelse:\n    e = sqrt(x * x + 1) - x\nreturn e\n` },
      expect: 'pass',
    },
  },
};

// ---------------------------------------------------------------- 0.3 LEDGER

const LEDGER_TOL = 2; // units in the third significant digit
/** The size of one unit in the third significant digit of x (x > 0). */
const unit3 = (x) => 10 ** (Math.floor(Math.log10(x)) - (P - 1));

export const ledger = {
  id: 'ledger', chapter: 0, order: 3, title: 'LEDGER',
  brief: card({
    summary: 'Sum a long list without losing the small entries',
    task: `Return the sum of <code>v</code>.`,
    accept: `Within 2 ulps (units in the last place, here the 3rd significant digit): for a sum of 1.48, within 0.02.`,
    limit: `6 cycles per entry of <code>v</code>.`,
    detail: `<p>The ulp is one unit in the 3rd digit of T = max(|exact sum|, &Sigma;|v[i]| / 10), so when the entries cancel the result is measured against a tenth of their total size.</p>`,
  }),
  intro: [
    { name: 'Cycles',
      text: `Real <code>+ - *</code> and comparisons cost 1 cycle, <code>/</code> costs 4, <code>sqrt</code> 8. Ints, indexing, assignment and loops are free.`,
      code: `s = v[0] + v[1]   # 1 cycle\nq = v[0] / 2      # 4 cycles\nk = len(v) - 1    # free` },
    { name: 'int and real',
      text: `An int is exact and never rounded; a real has 3 digits. A variable takes the type of the last value stored in it.`,
      code: `s = 0           # int\ns = s + v[0]    # now real` },
  ],
  hints: [
    `<p>On <em>pence after pounds</em> (1, then 120 entries of 0.004; exact sum 1.48) each addition is 1.00 + 0.004 = 1.004 &rarr; 1.00, so a plain loop returns 1.00. Adding in reverse order fails on <em>pence either side</em>.</p>`,
    `<p>After <code>t = s + y</code>, <code>(t - s) - y</code> recovers the rounding error of that addition: here (1.00 &minus; 1.00) &minus; 0.004 = &minus;0.004.</p>`,
    `<p>This is compensated (Kahan) summation: keep a correction <code>c = 0</code> beside <code>s</code>. For each entry <code>a</code>: <code>y = a - c</code>, <code>t = s + y</code>, <code>c = (t - s) - y</code>, <code>s = t</code>; that is 4 cycles per entry.</p>`,
  ],
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{
    name: 'ledger',
    params: [vector('v', 'in'), scalar('s', 'out')],
    starter: '',
  }],
  tests(rng) {
    const deck = (name, v) => ({ name, dims: { n: v.length }, inputs: { v }, cycleCap: 6 * v.length });
    const decks = [
      deck('pence after pounds', [1, ...Array(120).fill(0.004)]),
      // small entries at both ends: summing backwards does not help
      deck('pence either side', [...Array(40).fill(0.031), 12.5, ...Array(40).fill(0.047)]),
      // many entries of the same size: no split by size helps
      deck('steady takings', Array.from({ length: 200 }, () => round(rng.uniform(0.55, 0.95), P))),
      // receipts and refunds that cancel exactly: the zero-total rule
      deck('balanced books', [3.75, 0.042, -0.042, -3.75, 1.25, -1.25]),
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(120, 200);
      const v = [];
      for (let i = 0; i < n; i++) {
        const mag = Math.exp(rng.uniform(Math.log(0.01), Math.log(40)));
        v.push(round(mag * (rng.next() < 0.15 ? -1 : 1), P));
      }
      decks.push(deck(randomName(decks, `n = ${n}`), v));
    }
    return decks;
  },
  check(test, mem, info) {
    const v = info.loaded.v;
    if (mem.s === undefined) return { ok: false, message: unsetMessage('s') };
    const exact = v.reduce((a, b) => a + b, 0);
    const size = v.reduce((a, b) => a + Math.abs(b), 0);
    const label = 'the error in s, in ulps (units of the 3rd significant digit),';
    if (size === 0) return mem.s === 0 ? verdict(0, LEDGER_TOL, label) : { ok: false, label, message: 'every entry is 0, so s must be 0' };
    return verdict(Math.abs(mem.s - exact) / unit3(Math.max(Math.abs(exact), size / 10)), LEDGER_TOL, label);
  },
  limits: {},
  par: { cycles: 4088, size: 8, error: 0.273 },
  reference: { ledger: `# Bureau standard routine: carries a correction as Accounts do, skips blank lines, and forms each correction from the larger term
n = len(v)
s = 0
c = 0
for i in range(n):
    if v[i] != 0:
        y = v[i] - c
        t = s + y
        if abs(s) >= abs(y):
            c = (t - s) - y
        else:
            c = (t - y) - s
        s = t
return s
` },
  solutions: {
    intended: { sources: { ledger: `n = len(v)\ns = 0\nc = 0\nfor i in range(n):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - y\n    s = t\nreturn s\n` }, expect: 'pass' },
    naive: { sources: { ledger: `n = len(v)\ns = 0\nfor i in range(n):\n    s = s + v[i]\nreturn s\n` }, expect: 'fail', failsOn: 'pence after pounds' },
    'backwards': { sources: { ledger: `n = len(v)\ns = 0\nfor i in range(n - 1, -1, -1):\n    s = s + v[i]\nreturn s\n` }, expect: 'fail', failsOn: 'pence either side' },
    'reversed, with correction': {
      sources: { ledger: `n = len(v)\ns = 0\nc = 0\nfor i in range(n - 1, -1, -1):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - y\n    s = t\nreturn s\n` },
      expect: 'pass',
    },
    'correction against the raw entry': {
      sources: { ledger: `n = len(v)\ns = 0\nc = 0\nfor i in range(n):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - v[i]\n    s = t\nreturn s\n` },
      expect: 'fail', failsOn: 'pence after pounds',
    },
    'small and large apart': {
      sources: { ledger: `n = len(v)\na = 0\nb = 0\nfor i in range(n):\n    if abs(v[i]) < 1:\n        a = a + v[i]\n    else:\n        b = b + v[i]\ns = a + b\nreturn s\n` },
      expect: 'fail', failsOn: 'steady takings',
    },
  },
};

export const jobs = [add, smallDifference, ledger];
