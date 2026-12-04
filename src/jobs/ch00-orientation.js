// Chapter 0 · Orientation (Mark I, 3 digits).
import { ref } from '../engine/index.js';
import { card, round, scalar, vector, matrix, verdict, sizedError } from './util.js';

const P = 3;

export const chapter = {
  id: 'ch0', number: 0, title: 'Orientation', machine: 'Mark I', precision: P,
  intro: `<p>Welcome to the Bureau. EPSILON Mark I keeps every number to three significant
figures: 1.23, 45.6, 0.00789. Each sum, product and quotient is rounded back to three
figures before it is stored. Most days nobody notices.</p>
<p>These first cards are routine work, to get you used to the order code. Keep an eye on the
drift display while your programs run: it shows how far each figure has wandered from where
an unrounded machine would have put it.</p>`,
};

// ---------------------------------------------------------------- 0.1 TOTAL

const TOTAL_TOL = 0.02;

export const total = {
  id: 'total', chapter: 0, order: 1, title: 'TOTAL',
  brief: card({
    from: 'Stores Department, monthly returns',
    body: `<p>Please add up the column of figures on the attached card.</p>`,
    given: `<code>v</code>, a column of <code>n</code> figures (1 &le; n &le; 20), none larger than 1000 in size.`,
    ret: `<code>s</code> = v[1] + v[2] + &hellip; + v[n].`,
    accept: `|s &minus; true total| &le; ${TOTAL_TOL} &times; (|v[1]| + &hellip; + |v[n]|).`,
  }),
  hints: [
    `<p>Start <code>s</code> at nothing and take the figures one at a time. The manual's
section on <code>for</code> covers the rest.</p>`,
    `<p>The result is an <code>out</code> figure: it holds no value until you give it one. A
running total needs a starting value before the first addition.</p>`,
  ],
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{
    name: 'total',
    params: [vector('v', 'in'), scalar('s', 'out')],
    starter: `# s = v[1] + v[2] + ... + v[n]\n`,
  }],
  tests(rng) {
    const decks = [
      { name: 'four figures', dims: { n: 4 }, inputs: { v: [1, 2, 3, 4] } },
      { name: 'credits and debits', dims: { n: 3 }, inputs: { v: [2.5, -1.25, 0.75] } },
      { name: 'one figure', dims: { n: 1 }, inputs: { v: [7.5] } },
      { name: 'nothing to report', dims: { n: 2 }, inputs: { v: [0, 0] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(5, 20);
      const v = Array.from({ length: n }, () => round(rng.uniform(-20, 100), P));
      decks.push({ name: `return ${k}`, dims: { n }, inputs: { v } });
    }
    return decks;
  },
  check(test, mem, info) {
    const v = info.loaded.v;
    const exact = v.reduce((a, b) => a + b, 0);
    const scale = v.reduce((a, b) => a + Math.abs(b), 0);
    if (mem.s === undefined) return { ok: false, message: 's was never given a value' };
    return sizedError(mem.s - exact, scale, TOTAL_TOL, 'error / sum of sizes');
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 61, size: 3, error: 0.096 },
  solutions: {
    intended: { sources: { total: `s = 0\nfor i = 1 to n\n  s = s + v[i]\n` }, expect: 'pass' },
    'no start value': { sources: { total: `for i = 1 to n\n  s = s + v[i]\n` }, expect: 'fail', failsOn: 'four figures' },
    'backwards': { sources: { total: `s = 0\nfor i = n downto 1\n  s += v[i]\n` }, expect: 'pass' },
  },
};

// ---------------------------------------------------------------- 0.2 PRODUCT

const DOT_TOL = 0.02;

export const product = {
  id: 'product', chapter: 0, order: 2, title: 'PRODUCT',
  brief: card({
    from: 'Stores Department, valuation',
    body: `<p>Two columns: quantities held, and the price of each item. We need the value of
the stock.</p>`,
    given: `<code>x</code> and <code>y</code>, two columns of <code>n</code> figures each (1 &le; n &le; 20), none larger than 1000 in size.`,
    ret: `<code>s</code> = x[1]&middot;y[1] + x[2]&middot;y[2] + &hellip; + x[n]&middot;y[n].`,
    accept: `|s &minus; true value| &le; ${DOT_TOL} &times; (|x[1]&middot;y[1]| + &hellip; + |x[n]&middot;y[n]|).`,
    note: `Once accepted, this routine is filed in the Bureau library as <code>inner(x, y, s)</code>.`,
  }),
  hints: [
    `<p>Much like TOTAL, but each term is a product.</p>`,
    `<p>Note how the card measures error: against the sizes of the terms, not against the
answer. When the terms cancel, as in the deck where returns offset sales, the answer may be
near zero and still be accepted.</p>`,
  ],
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{
    name: 'inner',
    params: [vector('x', 'in'), vector('y', 'in'), scalar('s', 'out')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'three lines', dims: { n: 3 }, inputs: { x: [1, 2, 3], y: [4, 5, 6] } },
      { name: 'returns offset sales', dims: { n: 4 }, inputs: { x: [12, -5, 3, -10], y: [1.5, 2.4, 2, 1.2] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(4, 16);
      decks.push({ name: `inventory ${k}`, dims: { n }, inputs: {
        x: Array.from({ length: n }, () => rng.int(-20, 200)),
        y: Array.from({ length: n }, () => round(rng.uniform(0.1, 30), P)),
      } });
    }
    return decks;
  },
  check(test, mem, info) {
    const { x, y } = info.loaded;
    let exact = 0, scale = 0;
    for (let i = 0; i < x.length; i++) { exact += x[i] * y[i]; scale += Math.abs(x[i] * y[i]); }
    if (mem.s === undefined) return { ok: false, message: 's was never given a value' };
    return sizedError(mem.s - exact, scale, DOT_TOL, 'error / sum of term sizes');
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 88, size: 3, error: 0.139 },
  solutions: {
    intended: { sources: { inner: `s = 0\nfor i = 1 to n\n  s = s + x[i] * y[i]\n` }, expect: 'pass' },
    'first term then the rest': { sources: { inner: `s = x[1] * y[1]\nfor i = 2 to n\n  s += x[i] * y[i]\n` }, expect: 'pass' },
  },
};

// ---------------------------------------------------------------- 0.3 TABLE

const MATVEC_TOL = 0.02;

export const table = {
  id: 'table', chapter: 0, order: 3, title: 'TABLE',
  brief: card({
    from: 'Ministry of Supply, cost tables',
    body: `<p>Each row of the table <code>A</code> gives the amount of each material that goes
into one product. Column <code>x</code> gives the cost of each material. Please work out the
cost of each product.</p>
<p>The output sheet <code>y</code> is reused from job to job. Whatever it holds on arrival is
not ours.</p>`,
    given: `<code>A</code>, a table of <code>m</code> rows and <code>n</code> columns (m, n &le; 8); <code>x</code>, a column of <code>n</code> figures; none larger than 1000 in size.`,
    ret: `<code>y</code>, the column of <code>m</code> figures with y[i] = A[i,1]&middot;x[1] + &hellip; + A[i,n]&middot;x[n].`,
    accept: `for every row i, |y[i] &minus; true value| &le; ${MATVEC_TOL} &times; (|A[i,1]&middot;x[1]| + &hellip; + |A[i,n]&middot;x[n]|).`,
    note: `Filed in the library as <code>matvec(A, x, y)</code>.`,
  }),
  hints: [
    `<p>One row of the answer is exactly the job you did for PRODUCT.</p>`,
    `<p>Look at <code>y</code> before your program touches it on the deck called
<em>last week's sheet</em>. An <code>out</code> array is yours to fill completely; never assume
it starts at zero.</p>`,
  ],
  precision: P, features: [], library: [], dims: ['m', 'n'],
  routines: [{
    name: 'matvec',
    params: [matrix('A', 'in', ['m', 'n']), vector('x', 'in', ['n']), vector('y', 'out', ['m'])],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'two by two', dims: { m: 2, n: 2 }, inputs: { A: [[1, 2], [3, 4]], x: [10, 1] } },
      { name: 'last week\'s sheet', dims: { m: 3, n: 2 }, inputs: {
        A: [[2, 1], [0, 3], [1, 1]], x: [1.5, 2], y: [41, 7.5, 13] } },
      { name: 'wide table', dims: { m: 2, n: 4 }, inputs: { A: [[1, 0, 2, 1], [0.5, 1, 0, 3]], x: [4, 3, 2, 1], y: [9, 9] } },
    ];
    for (let k = 1; k <= 3; k++) {
      const m = rng.int(2, 6), n = rng.int(2, 6);
      const A = Array.from({ length: m }, () => Array.from({ length: n }, () => round(rng.uniform(-5, 9), P)));
      const x = Array.from({ length: n }, () => round(rng.uniform(0.5, 20), P));
      const y = Array.from({ length: m }, () => round(rng.uniform(-50, 50), P));
      decks.push({ name: `costing ${k}`, dims: { m, n }, inputs: { A, x, y } });
    }
    return decks;
  },
  check(test, mem, info) {
    const { A, x } = info.loaded;
    let worst = 0;
    for (let i = 0; i < A.length; i++) {
      let exact = 0, scale = 0;
      for (let j = 0; j < x.length; j++) { exact += A[i][j] * x[j]; scale += Math.abs(A[i][j] * x[j]); }
      const e = scale === 0 ? (mem.y[i] === 0 ? 0 : Infinity) : Math.abs(mem.y[i] - exact) / scale;
      worst = Math.max(worst, e);
    }
    return verdict(worst, MATVEC_TOL, 'worst row error / row term sizes', worst === Infinity ? 'a row with no terms must come to 0' : '');
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 146, size: 5, error: 0.301 },
  solutions: {
    intended: { sources: { matvec: `for i = 1 to m\n  s = 0\n  for j = 1 to n\n    s = s + A[i,j] * x[j]\n  y[i] = s\n` }, expect: 'pass' },
    'accumulates into y': { sources: { matvec: `for i = 1 to m\n  for j = 1 to n\n    y[i] = y[i] + A[i,j] * x[j]\n` }, expect: 'fail', failsOn: 'last week\'s sheet' },
    'clears y first, by columns': { sources: { matvec: `for i = 1 to m\n  y[i] = 0\nfor j = 1 to n\n  for i = 1 to m\n    y[i] += A[i,j] * x[j]\n` }, expect: 'pass' },
  },
};

// ---------------------------------------------------------------- 0.4 SMALL DIFFERENCE

const EXCESS_TOL = 0.03;
const excessExact = (x) => 1 / (Math.sqrt(x * x + 1) + x); // stable in float64 for x >= 0

export const smallDifference = {
  id: 'small-difference', chapter: 0, order: 4, title: 'SMALL DIFFERENCE',
  brief: card({
    from: 'County Surveyor\'s Office',
    body: `<p>Our chainmen measure a level run <code>x</code> to a stake, and the stake stands one
unit off the line. We need to know by how much the slant distance to the stake exceeds the run:</p>
<p class="formula">e = &radic;(x&sup2; + 1) &minus; x</p>
<p>Runs up to a few thousand units occur.</p>`,
    given: `<code>x</code>, one figure, 0 &le; x &le; 5000.`,
    ret: `<code>e</code> as above.`,
    accept: `|e &minus; true value| &le; ${EXCESS_TOL} &times; true value (three per cent).`,
  }),
  hints: [
    `<p>Step through the deck where x = 40 and keep the tape in view. Each of
<code>x&middot;x</code>, <code>+ 1</code> and the root is rounded to three figures. Which of them
is still carrying the information that the stake is off the line?</p>`,
    `<p>By the time the root is taken, the 1 has been rounded away; subtracting x then leaves
nothing, and the drift display shows the result glowing red. No ordering of the same three
operations will save it. The figure has to be obtained without ever subtracting two nearly
equal numbers.</p>`,
    `<p>Multiply and divide by the same thing: (&radic;(x&sup2;+1) &minus; x) &middot;
(&radic;(x&sup2;+1) + x) = 1. So e = 1 / (&radic;(x&sup2;+1) + x), and that expression only
ever adds positive numbers.</p>`,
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
      decks.push({ name: `run ${k}`, inputs: { x } });
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.e === undefined) return { ok: false, message: 'e was never given a value' };
    const t = excessExact(info.loaded.x);
    return verdict(Math.abs(mem.e - t) / t, EXCESS_TOL, 'relative error');
  },
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 165, size: 1, error: 0.101 },
  solutions: {
    intended: { sources: { excess: `e = 1 / (sqrt(x * x + 1) + x)\n` }, expect: 'pass' },
    naive: { sources: { excess: `e = sqrt(x * x + 1) - x\n` }, expect: 'fail', failsOn: 'x = 40' },
    'naive, rearranged': { sources: { excess: `t = x * x + 1\nr = sqrt(t)\ne = r - x\n` }, expect: 'fail', failsOn: 'x = 40' },
    'series, switched too late': {
      sources: { excess: `if x > 10\n  e = 0.5 / x - 0.125 / (x * x * x)\nelse\n  e = sqrt(x * x + 1) - x\n` },
      expect: 'fail', failsOn: 'x = 10',
    },
    'series for large x': {
      // 1/(2x) - 1/(8x^3) is within 1 % of the excess for x > 2, where the direct form is still good
      sources: { excess: `if x > 2\n  e = 0.5 / x - 0.125 / (x * x * x)\nelse\n  e = sqrt(x * x + 1) - x\n` },
      expect: 'pass',
    },
  },
};

// ---------------------------------------------------------------- 0.5 ★ LEDGER

const LEDGER_TOL = 2; // units in the third figure
/** The size of one unit in the third significant figure of x (x > 0). */
const unit3 = (x) => 10 ** (Math.floor(Math.log10(x)) - (P - 1));

export const ledger = {
  id: 'ledger', chapter: 0, order: 5, title: 'LEDGER', optional: true,
  brief: card({
    from: 'Accounts, year-end ledger',
    body: `<p>The ledger is a long column of entries of every size, from large receipts down to
odd pence. The auditors want the total right in its third figure. The routine from TOTAL does
not manage it.</p>
<p>The ledger may be read but not altered, and there is no spare column to copy it into. Machine
time is charged to Accounts at no more than six cycles an entry.</p>`,
    given: `<code>v</code>, a column of <code>n</code> figures (n &le; 200), none larger than
1000 in size.`,
    ret: `<code>s</code> = v[1] + &hellip; + v[n].`,
    accept: `s is within ${LEDGER_TOL} units of the third figure of the true total: for a total
of 12.7&hellip;, within 0.2 of it. When the entries largely cancel, so that the magnitude of the
total is less than a tenth of |v[1]| + &hellip; + |v[n]|, the units are those of a tenth of that
sum; if every entry is zero, s must be zero. The run takes at most 6 cycles per entry.`,
  }),
  hints: [
    `<p>Step through <em>pence after pounds</em> with the tape open. Each small entry is added
to the total, and the tape shows exactly what part of it fell off the end of the total's three
figures.</p>`,
    `<p>What falls off need not be lost. The difference between the new total and the old one
is what was actually added. Compare it with what you meant to add.</p>`,
    `<p>Keep a second figure, a running correction, starting at 0. For each entry, first take the
correction off it; call the result y. Add y to the total. Then (new total &minus; old total)
&minus; y is what the rounding added or dropped this time: that is the new correction. Most of
what would otherwise fall off the end is carried forward this way and lands in the total
later.</p>`,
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
      decks.push(deck(`ledger ${k}`, v));
    }
    return decks;
  },
  check(test, mem, info) {
    const v = info.loaded.v;
    if (mem.s === undefined) return { ok: false, message: 's was never given a value' };
    const exact = v.reduce((a, b) => a + b, 0);
    const size = v.reduce((a, b) => a + Math.abs(b), 0);
    const label = 'error in units of the third figure';
    if (size === 0) return mem.s === 0 ? { quantity: 0, tolerance: LEDGER_TOL, label } : { ok: false, label, message: 'every entry is zero, so the total is 0' };
    return verdict(Math.abs(mem.s - exact) / unit3(Math.max(Math.abs(exact), size / 10)), LEDGER_TOL, label);
  },
  limits: {},
  par: { cycles: 4088, size: 7, error: 0.273 },
  solutions: {
    intended: { sources: { ledger: `s = 0\nc = 0\nfor i = 1 to n\n  y = v[i] - c\n  t = s + y\n  c = (t - s) - y\n  s = t\n` }, expect: 'pass' },
    naive: { sources: { ledger: `s = 0\nfor i = 1 to n\n  s = s + v[i]\n` }, expect: 'fail', failsOn: 'pence after pounds' },
    'backwards': { sources: { ledger: `s = 0\nfor i = n downto 1\n  s = s + v[i]\n` }, expect: 'fail', failsOn: 'pence either side' },
    'reversed, with correction': {
      sources: { ledger: `s = 0\nc = 0\nfor i = n downto 1\n  y = v[i] - c\n  t = s + y\n  c = (t - s) - y\n  s = t\n` },
      expect: 'pass',
    },
    'correction against the raw entry': {
      sources: { ledger: `s = 0\nc = 0\nfor i = 1 to n\n  y = v[i] - c\n  t = s + y\n  c = (t - s) - v[i]\n  s = t\n` },
      expect: 'fail', failsOn: 'pence after pounds',
    },
    'small and large apart': {
      sources: { ledger: `a = 0\nb = 0\nfor i = 1 to n\n  if abs(v[i]) < 1\n    a = a + v[i]\n  else\n    b = b + v[i]\ns = a + b\n` },
      expect: 'fail', failsOn: 'steady takings',
    },
  },
};

export const jobs = [total, product, table, smallDifference, ledger];
