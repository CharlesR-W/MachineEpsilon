// Chapter 0 · Orientation (Mark I, 3 digits).
import { card, round, scalar, vector, matrix, verdict, sizedError } from './util.js';

const P = 3;

export const chapter = {
  id: 'ch0', number: 0, title: 'Orientation', machine: 'Mark I', precision: P,
  // ONBOARDING §3.6: no Chapter 0 introduction; job 0.0 ADD does its work.
  intro: '',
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

// ---------------------------------------------------------------- 0.0 ADD (guided)

const ADD_TOL = 0.02;

export const add = {
  id: 'add', chapter: 0, order: 0, title: 'ADD',
  brief: card({
    ret: `Return <code>s</code>, the sum v[0] + v[1] + v[2] + v[3].`,
    given: `<code>v</code>, a vector of 4 numbers (so <code>n</code>, the length of <code>v</code>, is 4).`,
    accept: `|s &minus; exact sum| &le; ${ADD_TOL} &times; (|v[0]| + |v[1]| + |v[2]| + |v[3]|).`,
    acceptPlain: `<code>s</code> must be within 2 % of the exact sum.`,
    from: 'Stores Department, petty cash',
    body: `<p>Four amounts from this week's petty cash book. We need the total.</p>`,
    reference: { 'four numbers': { s: '107.5' } },
  }),
  hints: [
    `<p>Line 1 of the program adds v[0], v[1] and v[2]. It leaves out v[3], which is 100 on this
deck, so <code>s</code> comes out about 100 too small.</p>`,
    `<p>Change line 1 to <code>s = v[0] + v[1] + v[2] + v[3]</code> and press RUN.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'statements', manual: 'names',
        html: `A program is one statement per line. <code>s = &hellip;</code> stores a number in the
variable <code>s</code>, and <code>return s</code> ends the routine and hands <code>s</code> back as
its result. <code>v[0]</code> is the first number in <code>v</code>: arrays count from 0, so the
fourth number is <code>v[3]</code>.`,
        code: `s = v[0] + v[1]      # adds the first two numbers of v\nreturn s` },
    ],
    steps: [
      { html: `Press RUN. The machine runs your program on the numbers in memory, then checks
the result against the card.`,
        point: 'run',
        done: { on: 'checked' } },
      { html: `Not accepted: your routine returned <code>s</code> = {s}, but the four numbers add up
to 107.5. The starter's line 1 adds only v[0], v[1] and v[2]. Make line 1 read <code>s = v[0] +
v[1] + v[2] + v[3]</code> and press RUN again.`,
        point: 'editor',
        done: { on: 'checked', accepted: true } },
      { variants: [
        { when: { out: { s: 108 } },
          html: `Accepted. Your routine returned 108, and the exact sum is 107.5. EPSILON keeps 3
significant digits and rounds every result to the nearest number it can hold, so 107.5 was stored
as 108. In every later job, part of the work is to keep this rounding from spoiling the answer.` },
        { html: `Accepted. Your routine returned {s}, and the exact sum is 107.5. EPSILON keeps 3
significant digits and rounds the result of every addition, so the answer depends on the order of
the additions: v[3] + v[2] + v[1] + v[0] gives 107. In every later job, part of the work is to keep
this rounding from spoiling the answer.` },
      ],
        done: { on: 'next' },
        button: { label: 'Next job ▸', goto: 'next-job' } },
    ],
  },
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
    return sizedError(mem.s - exact, scale, ADD_TOL, 'the error in s, in % of the exact sum,', { percent: true, explain: false });
  },
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 3, size: 1, error: 0.233 },
  solutions: {
    intended: { sources: { add: `s = v[0] + v[1] + v[2] + v[3]\nreturn s\n` }, expect: 'pass' },
    starter: { sources: { add: `s = v[0] + v[1] + v[2]\nreturn s\n` }, expect: 'fail', failsOn: 'four numbers' },
    'other order': { sources: { add: `s = v[3] + v[2] + v[1] + v[0]\nreturn s\n` }, expect: 'pass' },
  },
};

// ---------------------------------------------------------------- 0.1 TOTAL

const TOTAL_TOL = 0.02;

export const total = {
  id: 'total', chapter: 0, order: 1, title: 'TOTAL',
  brief: card({
    ret: `Return <code>s</code>, the sum v[0] + v[1] + &hellip; + v[n &minus; 1].`,
    given: `<code>v</code>, a vector of <code>n</code> numbers (1 &le; n &le; 20), none larger than
1000 in size. <code>n</code> is the length of <code>v</code>, and is different on each deck.`,
    accept: `|s &minus; exact sum| &le; ${TOTAL_TOL} &times; (|v[0]| + &hellip; + |v[n &minus; 1]|).`,
    acceptPlain: `<code>s</code> may differ from the exact sum by at most 2 % of |v[0]| + &hellip; +
|v[n &minus; 1]|, the sum of the sizes of the numbers.`,
    from: 'Stores Department, monthly returns',
    body: `<p>Please add up each month's column of numbers. The number of entries changes from
month to month.</p>`,
  }),
  hints: [
    `<p>The deck list shows which decks failed and why. Two mistakes are common here. If a deck
stopped with <em>s has no value</em>, the routine read <code>s</code> before it had a value (as in
<code>s = s + v[i]</code>). If only <em>the numbers 1 to 4</em> passed, the routine names v[0]
to v[3], which works only when n = 4.</p>`,
    `<p>Set <code>s</code> to 0, then add the numbers to it one at a time with a loop
<code>for i in range(n):</code> (see the example in <em>New in this job</em>). End with
<code>return s</code>.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'for', manual: 'control',
        html: `A <code>for</code> loop runs the indented lines under it once for each value of
<code>i</code>. <code>range(n)</code> gives 0, 1, &hellip;, n &minus; 1, which are the indices of
<code>v</code>. The <code>for</code> line ends with a colon, and the block is the lines indented
under it: it ends where the indentation ends. <code>#</code> starts a remark. A variable exists
once you assign to it. The manual (F1) lists the whole order code.`,
        code: `p = 1\nfor i in range(n):           # i = 0, 1, …, n - 1\n    p = p * v[i]\nreturn p                     # v[0] × v[1] × … × v[n - 1]` },
    ],
    tips: [
      { id: 'unset-s', on: 'fault', kind: 'unassigned',
        html: `<code>s</code> has no value until you assign one. Set it to 0 before the loop.` },
      { id: 'no-loop', on: 'checked', accepted: false, source: '^(?![\\s\\S]*\\b(for|while)\\b)',
        html: `Each deck has a different <code>n</code>. A program that names v[0] to v[3] works
only when n = 4. Use a loop over <code>range(n)</code>.` },
      { id: 'index-zero', on: 'fault', kind: 'index',
        html: `Arrays count from 0: the first number is v[0] and the last is v[n &minus; 1].
<code>range(n)</code> stops before n.` },
    ],
  },
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{
    name: 'total',
    params: [vector('v', 'in'), scalar('s', 'out')],
    starter: `# s = v[0] + v[1] + ... + v[n - 1], then: return s\n`,
  }],
  tests(rng) {
    const decks = [
      { name: 'the numbers 1 to 4', dims: { n: 4 }, inputs: { v: [1, 2, 3, 4] } },
      { name: 'a negative number', dims: { n: 3 }, inputs: { v: [2.5, -1.25, 0.75] } },
      { name: 'one number', dims: { n: 1 }, inputs: { v: [7.5] } },
      { name: 'two zeros', dims: { n: 2 }, inputs: { v: [0, 0] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(5, 20);
      const v = Array.from({ length: n }, () => round(rng.uniform(-20, 100), P));
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: { v } });
    }
    return decks;
  },
  check(test, mem, info) {
    const v = info.loaded.v;
    const exact = v.reduce((a, b) => a + b, 0);
    const scale = v.reduce((a, b) => a + Math.abs(b), 0);
    if (mem.s === undefined) return { ok: false, message: unsetMessage('s') };
    return sizedError(mem.s - exact, scale, TOTAL_TOL, 'the error in s, in % of the sum of the sizes of the numbers,', { percent: true, explain: false });
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 61, size: 3, error: 0.096 },
  reference: { total: `# Bureau standard routine: adds the column down, adds it again up as a check footing, and files the downward sum
s = 0
for i in range(n):
    s = s + v[i]
t = 0
for i in range(n - 1, -1, -1):
    t = t + v[i]
return s
` },
  solutions: {
    intended: { sources: { total: `s = 0\nfor i in range(n):\n    s = s + v[i]\nreturn s\n` }, expect: 'pass' },
    'no start value': { sources: { total: `for i in range(n):\n    s = s + v[i]\nreturn s\n` }, expect: 'fail', failsOn: 'the numbers 1 to 4' },
    'four terms': { sources: { total: `s = v[0] + v[1] + v[2] + v[3]\nreturn s\n` }, expect: 'fail', failsOn: 'a negative number' },
    'backwards': { sources: { total: `s = 0\nfor i in range(n - 1, -1, -1):\n    s += v[i]\nreturn s\n` }, expect: 'pass' },
  },
};

// ---------------------------------------------------------------- 0.2 PRODUCT

const DOT_TOL = 0.02;

export const product = {
  id: 'product', chapter: 0, order: 2, title: 'PRODUCT',
  brief: card({
    ret: `Return <code>s</code> = x[0]&middot;y[0] + x[1]&middot;y[1] + &hellip; + x[n &minus; 1]&middot;y[n &minus; 1].`,
    given: `<code>x</code> and <code>y</code>, two vectors of <code>n</code> numbers each (1 &le; n
&le; 20; <code>n</code> is the length of <code>x</code>), none larger than 1000 in size.`,
    accept: `|s &minus; exact value| &le; ${DOT_TOL} &times; (|x[0]&middot;y[0]| + &hellip; + |x[n &minus; 1]&middot;y[n &minus; 1]|).`,
    acceptPlain: `<code>s</code> may differ from the exact value by at most 2 % of
|x[0]&middot;y[0]| + &hellip; + |x[n &minus; 1]&middot;y[n &minus; 1]|, the sum of the sizes of the products.`,
    note: `Once accepted, this routine is filed in the library as <code>s = inner(x, y)</code>.`,
    from: 'Stores Department, valuation',
    body: `<p>Two columns: the quantity held of each item, and its price. We need the value of the
stock.</p>`,
    acceptedNote: `Later jobs can call this as <code>s = inner(x, y)</code>.`,
    reference: { 'three items': { s: '8.634' } },
  }),
  hints: [
    `<p>This is TOTAL with one change: each term is a product, x[i]&middot;y[i], instead of a
single number. If a deck stopped with <em>s has no value</em>, set <code>s</code> to 0 before the
loop, as in TOTAL.</p>`,
    `<p>Set <code>s</code> to 0. Then, for each i in <code>range(n)</code>, add <code>x[i] * y[i]</code>
to <code>s</code>. End with <code>return s</code>.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'compound-assign', manual: 'names',
        html: `<code>+=</code>, <code>-=</code>, <code>*=</code> and <code>/=</code> are shorthand:
<code>t += a</code> means <code>t = t + a</code>.`,
        code: `t = 0\nfor i in range(n):\n    t += 2 * x[i]        # the same as  t = t + 2 * x[i]\nreturn t` },
    ],
    steps: [
      { html: `Write the routine, then press STEP instead of RUN. STEP runs one statement and
stops.`,
        point: 'step',
        done: { on: 'step', source: '\\S' } },
      { html: `Keep pressing STEP and watch the tape. For each multiplication and addition it shows
the exact result, then the 3-digit number that was stored.`,
        point: 'tape',
        done: { on: 'step', rounded: true } },
      { html: `Press RUN to finish this deck and check the others.`,
        point: 'run',
        done: { on: 'checked', accepted: true } },
    ],
    tips: [
      { id: 'unset-s', on: 'fault', kind: 'unassigned',
        html: `<code>s</code> has no value until you assign one. Set it to 0 before the loop.` },
    ],
  },
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{
    name: 'inner',
    params: [vector('x', 'in'), vector('y', 'in'), scalar('s', 'out')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      // ONBOARDING §7.2: the first deck rounds (2.50 × 1.11 = 2.775 → 2.78; 7.64 + 0.999 → 8.64).
      { name: 'three items', dims: { n: 3 }, inputs: { x: [2.5, 1.2, 3], y: [1.11, 4.05, 0.333] } },
      // products 18, −12, 6, −12: the exact value is 0
      { name: 'terms that cancel', dims: { n: 4 }, inputs: { x: [12, -5, 3, -10], y: [1.5, 2.4, 2, 1.2] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(4, 16);
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: {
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
    if (mem.s === undefined) return { ok: false, message: unsetMessage('s') };
    return sizedError(mem.s - exact, scale, DOT_TOL, 'the error in s, in % of the sum of the sizes of the products,', { percent: true, explain: false });
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 88, size: 3, error: 0.139 },
  reference: { inner: `# Bureau standard routine: tests each quantity and each price for zero before multiplying
s = 0
for i in range(n):
    if x[i] != 0 and y[i] != 0:
        s = s + x[i] * y[i]
return s
` },
  solutions: {
    intended: { sources: { inner: `s = 0\nfor i in range(n):\n    s = s + x[i] * y[i]\nreturn s\n` }, expect: 'pass' },
    'first term then the rest': { sources: { inner: `s = x[0] * y[0]\nfor i in range(1, n):\n    s += x[i] * y[i]\nreturn s\n` }, expect: 'pass' },
    'no start value': { sources: { inner: `for i in range(n):\n    s = s + x[i] * y[i]\nreturn s\n` }, expect: 'fail', failsOn: 'three items' },
  },
};

// ---------------------------------------------------------------- 0.3 TABLE

const MATVEC_TOL = 0.02;

export const table = {
  id: 'table', chapter: 0, order: 3, title: 'TABLE',
  brief: card({
    ret: `Set <code>y</code> = A&middot;x: for each row i, y[i] = A[i, 0]&middot;x[0] + &hellip; +
A[i, n &minus; 1]&middot;x[n &minus; 1].`,
    given: `<code>A</code>, a matrix of <code>m</code> rows and <code>n</code> columns (m, n &le;
8); <code>x</code>, a vector of <code>n</code> numbers; none larger than 1000 in size.
<code>y</code> may hold old numbers when your routine starts: write every entry.`,
    accept: `for every row i, |y[i] &minus; exact value| &le; ${MATVEC_TOL} &times; (|A[i, 0]&middot;x[0]| + &hellip; + |A[i, n &minus; 1]&middot;x[n &minus; 1]|).`,
    acceptPlain: `Each y[i] may differ from its exact value by at most 2 % of
|A[i, 0]&middot;x[0]| + &hellip; + |A[i, n &minus; 1]&middot;x[n &minus; 1]|, the sum of the sizes of the products in
row i.`,
    note: `Once accepted, this routine is filed in the library as <code>matvec(A, x, y)</code>.`,
    from: 'Ministry of Supply, cost tables',
    body: `<p>Each row of <code>A</code> gives the amount of each material that goes into one
product, and <code>x</code> gives the cost of each material. Please work out the cost of each
product.</p>`,
    acceptedNote: `Later jobs can call this as <code>matvec(A, x, y)</code>.`,
  }),
  hints: [
    `<p>Click the deck <em>old numbers in y</em> to load it, and look at <code>y</code> before
running anything: it already holds 41, 7.50 and 13. A routine that adds to y[i] without first
setting it keeps those numbers in its answer.</p>`,
    `<p>For each row i: set a running total to 0, add A[i, j]&middot;x[j] to it for j from 0 to
n &minus; 1, and store the total in y[i]. Each row is the PRODUCT job, done on row i of
<code>A</code> and on <code>x</code>.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'matrix-index', manual: 'arrays',
        html: `<code>A[i, j]</code> is the entry in row <code>i</code>, column <code>j</code>, both
counted from 0. <code>A</code> has two dimensions: <code>m</code> rows and <code>n</code> columns. Programs cannot create
arrays: every array you may use is shown in memory. `,
        code: `t = 0\nfor i in range(m):\n    for j in range(n):\n        t += A[i, j]           # adds up every entry of A` },
    ],
    tips: [
      { id: 'old-y', on: 'run', deck: 'old numbers in y', passed: false,
        html: `On this deck <code>y</code> starts with 41, 7.50 and 13 from an earlier job. Set each
<code>y[i]</code> before you add to it.` },
    ],
  },
  precision: P, features: [], library: [], dims: ['m', 'n'],
  routines: [{
    name: 'matvec',
    params: [matrix('A', 'in', ['m', 'n']), vector('x', 'in', ['n']), vector('y', 'out', ['m'])],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'two by two', dims: { m: 2, n: 2 }, inputs: { A: [[1, 2], [3, 4]], x: [10, 1] } },
      { name: 'old numbers in y', dims: { m: 3, n: 2 }, inputs: {
        A: [[2, 1], [0, 3], [1, 1]], x: [1.5, 2], y: [41, 7.5, 13] } },
      { name: 'wide matrix', dims: { m: 2, n: 4 }, inputs: { A: [[1, 0, 2, 1], [0.5, 1, 0, 3]], x: [4, 3, 2, 1], y: [9, 9] } },
    ];
    for (let k = 1; k <= 3; k++) {
      const m = rng.int(2, 6), n = rng.int(2, 6);
      const A = Array.from({ length: m }, () => Array.from({ length: n }, () => round(rng.uniform(-5, 9), P)));
      const x = Array.from({ length: n }, () => round(rng.uniform(0.5, 20), P));
      const y = Array.from({ length: m }, () => round(rng.uniform(-50, 50), P));
      decks.push({ name: randomName(decks, `m = ${m}, n = ${n}`), dims: { m, n }, inputs: { A, x, y } });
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
    return verdict(worst, MATVEC_TOL, 'the largest error in a y[i], in % of the sum of the sizes of the products in its row,',
      worst === Infinity ? 'a row whose products are all zero must give y[i] = 0' : '', { percent: true, explain: false });
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 146, size: 5, error: 0.301 },
  reference: { matvec: `# Bureau standard routine: works column by column, passing over any column whose x is zero and the blank ends of the rest
for i in range(m):
    y[i] = 0
for j in range(n):
    if x[j] != 0:
        a = 0
        while a < m - 1 and A[a, j] == 0:
            a = a + 1
        z = m - 1
        while z > a and A[z, j] == 0:
            z = z - 1
        for i in range(a, z + 1):
            y[i] = y[i] + A[i, j] * x[j]
` },
  solutions: {
    intended: { sources: { matvec: `for i in range(m):\n    s = 0\n    for j in range(n):\n        s = s + A[i, j] * x[j]\n    y[i] = s\n` }, expect: 'pass' },
    'accumulates into y': { sources: { matvec: `for i in range(m):\n    for j in range(n):\n        y[i] = y[i] + A[i, j] * x[j]\n` }, expect: 'fail', failsOn: 'old numbers in y' },
    'clears y first, by columns': { sources: { matvec: `for i in range(m):\n    y[i] = 0\nfor j in range(n):\n    for i in range(m):\n        y[i] += A[i, j] * x[j]\n` }, expect: 'pass' },
  },
};

// ---------------------------------------------------------------- 0.4 SMALL DIFFERENCE

const EXCESS_TOL = 0.03;
const excessExact = (x) => 1 / (Math.sqrt(x * x + 1) + x); // stable in float64 for x >= 0

export const smallDifference = {
  id: 'small-difference', chapter: 0, order: 4, title: 'SMALL DIFFERENCE',
  brief: card({
    ret: `Return <code>e</code> = &radic;(x&sup2; + 1) &minus; x.`,
    given: `<code>x</code>, one number, 0 &le; x &le; 5000.`,
    accept: `|e &minus; exact value| &le; ${EXCESS_TOL} &times; exact value.`,
    acceptPlain: `<code>e</code> must be within 3 % of its exact value.`,
    from: 'County Surveyor\'s Office',
    body: `<p>Our chainmen measure a level distance <code>x</code> to a stake that stands 1 unit
off the line. The slanting distance to the stake is &radic;(x&sup2; + 1). We need
to know how much longer it is than x. Distances of up to 5000 units occur.</p>`,
  }),
  hints: [
    `<p>On the deck <em>x = 40</em>, the tape shows <code>x * x + 1</code> = 1601 stored as 1600.
The square root of 1600 is exactly 40, so <code>e</code> = 40 &minus; 40 = 0, and DRIFT shows
<code>e</code> in red. The exact answer is about 0.0125.</p>`,
    `<p>The 1 is lost when 1601 is rounded to 1600. After that, &radic;(x&sup2; + 1) and x agree in
all 3 digits, and their difference has no correct digit. Writing the formula in more steps does not
help, because each step is rounded in the same way. You need a formula for <code>e</code> that does
not subtract two nearly equal numbers.</p>`,
    `<p>Multiply and divide by &radic;(x&sup2; + 1) + x. Since (&radic;(x&sup2; + 1) &minus; x)
&middot; (&radic;(x&sup2; + 1) + x) = (x&sup2; + 1) &minus; x&sup2; = 1, the excess is
e = 1 / (&radic;(x&sup2; + 1) + x). This formula only adds positive numbers, so nothing
cancels.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'sqrt-divide', manual: 'builtins',
        html: `<code>sqrt(x)</code> is the square root. There is no power operator: write
<code>x * x</code>. <code>/</code> always gives a real. <code>1</code> is an integer and
<code>1.0</code> a real, and you can mix them freely.`,
        code: `h = sqrt(x + 2)\nt = 1.5 / h\nreturn t` },
    ],
    steps: [
      { html: `Compute <code>e</code> exactly as the card gives it, end with <code>return e</code>,
and press RUN.`,
        point: 'run',
        done: { on: 'checked' } },
      { html: `It failed on the deck <em>{failedDeck}</em>, which is shown as it ended. Switch memory
to DRIFT. DRIFT compares each number with its value when the same program runs without rounding:
pale cells are close, and red cells have no correct digit.`,
        point: 'drift',
        needs: 'failed-run',
        done: { state: 'view', is: 'drift' } },
      { html: `Click the deck <em>x = 40</em> to load its inputs afresh (a deck that failed during the
check was run without the tape). Then press STEP, one statement at a time, and watch the tape. Look
at the number stored for <code>x * x + 1</code> and at the value of <code>e</code>. The hints explain what goes
wrong and how to avoid it.`,
        point: 'deck:x = 40',
        done: { on: 'checked', accepted: true } },
    ],
    tips: [
      { id: 'why-direct-fails', on: 'after-accept',
        html: `Accepted. To see why the card's formula fails, load the deck <em>x = 40</em>, switch
memory to DRIFT, and STEP through <code>e = sqrt(x * x + 1) - x</code>.` },
    ],
  },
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
    return verdict(Math.abs(mem.e - t) / t, EXCESS_TOL, 'the error in e, in % of its exact value,', '', { percent: true });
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

// ---------------------------------------------------------------- 0.5 ★ LEDGER

const LEDGER_TOL = 2; // units in the third significant digit
/** The size of one unit in the third significant digit of x (x > 0). */
const unit3 = (x) => 10 ** (Math.floor(Math.log10(x)) - (P - 1));

export const ledger = {
  id: 'ledger', chapter: 0, order: 5, title: 'LEDGER', optional: true,
  brief: card({
    ret: `Return <code>s</code>, the sum v[0] + v[1] + &hellip; + v[n &minus; 1].`,
    budget: `At most 6 cycles per number in <code>v</code>: a deck of <code>n</code> numbers is
stopped after 6n cycles.`,
    given: `<code>v</code>, a vector of <code>n</code> numbers (n &le; 200; <code>n</code> is the
length of <code>v</code>), none larger than 1000 in size. <code>v</code> may be read but not
changed, and there are no other arrays.`,
    accept: `|s &minus; exact sum| &le; ${LEDGER_TOL} units in the 3rd significant digit of T, where T
is the larger of |exact sum| and (|v[0]| + &hellip; + |v[n &minus; 1]|) / 10. If every entry is 0,
s must be 0. The deck must take at most 6n cycles.`,
    acceptPlain: `<code>s</code> must be within 2 units of the exact sum in its 3rd significant
digit: for a sum of 12.7&hellip;, within 0.2. When the entries nearly cancel, the unit is taken from
a tenth of the sum of their sizes instead.`,
    from: 'Accounts, year-end ledger',
    body: `<p>The ledger is a long column of entries of every size, from large receipts down to odd
pence. The auditors want the total right to 3 significant digits, and the routine from TOTAL does
not manage it.</p>
<p>Machine time is charged to Accounts at no more than 6 cycles an entry.</p>`,
  }),
  hints: [
    `<p>Load <em>pence after pounds</em> (1, then 120 entries of 0.004; the exact sum is 1.48) and
STEP through a few additions with the tape in view. Each addition is 1.00 + 0.004 = 1.004, stored
as 1.00, so the whole 0.004 is lost every time. A plain loop ends with <code>s</code> = 1.00.
Adding in reverse order does not help: <em>pence either side</em> has small entries before and
after one large one (12.5).</p>`,
    `<p>You can measure what each addition lost. If t = s + y is the rounded new total, then
t &minus; s is what was actually added, and (t &minus; s) &minus; y measures the rounding error of that
addition (usually exactly, as here). On <em>pence after pounds</em>, t &minus; s is 0 and y is 0.004,
so the error is &minus;0.004.</p>`,
    `<p>Keep a correction <code>c</code>, starting at 0, beside the total <code>s</code>. For each
entry: set y = v[i] &minus; c; set t = s + y; set c = (t &minus; s) &minus; y; set s = t. The
correction holds most of what the last addition dropped, and the next addition puts it back. This costs 4
cycles per entry.</p>`,
  ],
  notes: {
    tips: [
      { id: 'cycle-limit', on: 'fault', kind: 'cycle-cap',
        html: `This deck stopped at its cycle limit, 6 cycles for each number in <code>v</code>.
Each real addition, subtraction or multiplication costs 1 cycle and a division costs 4, so the
loop can do at most 6 cycles of arithmetic per entry.` },
    ],
  },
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
    const label = 'the error in s, in units of the 3rd significant digit,';
    if (size === 0) return mem.s === 0 ? verdict(0, LEDGER_TOL, label) : { ok: false, label, message: 'every entry is 0, so s must be 0' };
    return verdict(Math.abs(mem.s - exact) / unit3(Math.max(Math.abs(exact), size / 10)), LEDGER_TOL, label);
  },
  limits: {},
  par: { cycles: 4088, size: 7, error: 0.273 },
  reference: { ledger: `# Bureau standard routine: carries a correction as Accounts do, skips blank lines, and forms each correction from the larger term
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
    intended: { sources: { ledger: `s = 0\nc = 0\nfor i in range(n):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - y\n    s = t\nreturn s\n` }, expect: 'pass' },
    naive: { sources: { ledger: `s = 0\nfor i in range(n):\n    s = s + v[i]\nreturn s\n` }, expect: 'fail', failsOn: 'pence after pounds' },
    'backwards': { sources: { ledger: `s = 0\nfor i in range(n - 1, -1, -1):\n    s = s + v[i]\nreturn s\n` }, expect: 'fail', failsOn: 'pence either side' },
    'reversed, with correction': {
      sources: { ledger: `s = 0\nc = 0\nfor i in range(n - 1, -1, -1):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - y\n    s = t\nreturn s\n` },
      expect: 'pass',
    },
    'correction against the raw entry': {
      sources: { ledger: `s = 0\nc = 0\nfor i in range(n):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - v[i]\n    s = t\nreturn s\n` },
      expect: 'fail', failsOn: 'pence after pounds',
    },
    'small and large apart': {
      sources: { ledger: `a = 0\nb = 0\nfor i in range(n):\n    if abs(v[i]) < 1:\n        a = a + v[i]\n    else:\n        b = b + v[i]\ns = a + b\nreturn s\n` },
      expect: 'fail', failsOn: 'steady takings',
    },
  },
};

export const jobs = [add, total, product, table, smallDifference, ledger];
