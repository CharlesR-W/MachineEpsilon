// Track 10 · The drum (Mark II, 4 digits, vector unit, with the drum).
// Design: docs/expansion/track-10.md. The memory cost model is the engine's `store` field
// (src/engine/API.md §10.7): 32 lines of 8 numbers, 100 cycles a miss, least recently used out,
// each vector and each row of a matrix starting a fresh line; at most 16 names per routine; a TIME
// allowance per deck with a runaway ceiling at five allowances (§10.8).
import { card, round, verdict, vector, matrix, scalar, fmtMeasure, machineOps } from './util.js';
import { ref } from '../engine/index.js';

const P = 4;
const W = 8;                                        // numbers per line
const STORE = { lines: 32, words: W, miss: 100 };
const REGISTERS = 16;
const lines = (rows, cols) => rows * Math.ceil(cols / W);   // a vector of n is lines(1, n)
const n0 = (x) => x.toLocaleString('en-GB');

export const chapter = {
  id: 'ch10', number: 10, title: 'The drum', machine: 'Mark II', precision: P, track: 'drum', after: [1],
  intro: `<p>The Bureau's Mark II has been given a magnetic drum, and in this track every array is
kept on it. The machine computes only with numbers in its fast store, which holds 32 lines. A line
is 8 numbers that sit next to each other in one vector, or in one row of a matrix; each vector and
each row starts a new line. Reading or writing a number whose line is not in the store first
fetches the whole line from the drum, which costs 100 cycles. When the store is full, the line that
has gone longest without use goes back to the drum, at no cost.</p>
<p>Arithmetic costs what it did, and numbers already in the store cost nothing to reach. Named
numbers, counters and sizes are not on the drum, but a routine may use at most 16 names. The
picture beside memory shows the lines now in the store, newest first, and counts how many times
each array's lines have been fetched. Each deck has an allowance of cycles. A deck that goes over
its allowance still runs to its end, so that you can see the whole bill, and then fails. A runaway is
stopped after the first statement that takes it over five times its allowance.</p>`,
};

/** The rule every card of the track states (design §2.8), at the end of `given`. */
const DRUM = `All arrays are on the drum. The machine works only on numbers in its fast store, which
holds 32 lines of 8 numbers. Each vector, and each row of a matrix, starts a new line (a row of 21
numbers fills 3 lines). Reading or writing a number whose line is not in the store first fetches
that line from the drum: 100 cycles. When the store is full, the line that has gone longest without
use goes back to the drum, free. The store is empty when each deck starts.`;
/** The limits every card of the track states, after the deck's allowance. */
const RUNS_ON = `A deck that goes over its allowance still runs to its end, so that you can see the
whole bill, and then fails; a runaway is stopped after the first statement that takes it over five
times its allowance. A routine may use at most ${REGISTERS} names (named
numbers, counters and sizes together).`;

const r4 = (x) => round(x, P);
/** An r by c matrix of numbers with `dec` decimals, uniform in [lo, hi], each loading exactly. */
const randMat = (rng, r, c, lo, hi, dec = 2) => Array.from({ length: r }, () => Array.from({ length: c },
  () => r4(Math.round(rng.uniform(lo, hi) * 10 ** dec) / 10 ** dec)));
const filled = (r, c, x) => Array.from({ length: r }, () => new Array(c).fill(x));
const storeView = (about) => ({ kind: 'store', title: 'The drum', about });
const deepCopy = (x) => JSON.parse(JSON.stringify(x));

// ============================================================================ 10.1 ROWS OR COLUMNS

const TOL1 = 0.04;
const LABEL1 = 'in the worst column, the error in the total, in % of the sum of the sizes of its numbers,';

function totalsCheck(test, mem, info) {
  const A = info.loaded.A, m = A.length, n = A[0].length;
  let worst = 0, zeroBad = 0;
  for (let j = 0; j < n; j++) {
    let s = 0, a = 0;
    for (let i = 0; i < m; i++) { s += A[i][j]; a += Math.abs(A[i][j]); }
    if (a === 0) { if (mem.c[j] !== 0) zeroBad++; } else worst = Math.max(worst, Math.abs(mem.c[j] - s) / a);
  }
  if (zeroBad) return { ok: false, label: LABEL1, message: `${zeroBad === 1 ? 'the total of a column whose numbers are all zero is' : `${zeroBad} totals of columns whose numbers are all zero are`} not 0` };
  return verdict(worst, TOL1, LABEL1, '', { percent: true });
}

/** Named sums for k columns per walk down the ledger, the leftover columns as a vector (optionally alternating direction). */
function namedSums(k, snake = false) {
  const s = Array.from({ length: k }, (_, t) => `s${t}`), at = (t) => (t ? `j + ${t}` : 'j');
  const walk = (ind) => (snake
    ? [`${ind}for ii in range(m):`, `${ind}    i = ii`, `${ind}    if g % 2 == 1:`, `${ind}        i = m - 1 - ii`]
    : [`${ind}for i in range(m):`]);
  return [
    'm, n = A.shape', 'j = 0', ...(snake ? ['g = 0'] : []),
    `while j + ${k} <= n:`,
    ...s.map((x) => `    ${x} = 0`),
    ...walk('    '),
    ...s.map((x, t) => `        ${x} += A[i, ${at(t)}]`),
    ...s.map((x, t) => `    c[${at(t)}] = ${x}`),
    `    j = j + ${k}`, ...(snake ? ['    g = g + 1'] : []),
    'if j < n:',
    '    c[j:n] = 0',
    ...walk('    '),
    '        c[j:n] += A[i, j:n]',
  ].join('\n') + '\n';
}

const SRC1 = {
  intended: `m = len(A)
c[:] = 0
for i in range(m):
    c[:] += A[i, :]
`,
  naive: `m, n = A.shape
for j in range(n):
    s = 0
    for i in range(m):
        s += A[i, j]
    c[j] = s
`,
  snake: `m, n = A.shape
for j in range(n):
    s = 0
    if j % 2 == 0:
        for i in range(m):
            s += A[i, j]
    else:
        for i in range(m - 1, -1, -1):
            s += A[i, j]
    c[j] = s
`,
  scalarRows: `m, n = A.shape
for j in range(n):
    c[j] = 0
for i in range(m):
    for j in range(n):
        c[j] += A[i, j]
`,
  noClear: `m = len(A)
for i in range(m):
    c[:] += A[i, :]
`,
};

export const rowsOrColumns = {
  id: 'rows-or-columns', chapter: 10, order: 1, title: 'ROWS OR COLUMNS',
  brief: card({
    ret: `Set <code>c[j]</code> to the total of column j of <code>A</code>, for every column j.`,
    budget: `Each deck allows m&middot;n + 150 &times; (the lines of A and c) + 1,000 cycles. A has
m&middot;&lceil;n/8&rceil; lines and c has &lceil;n/8&rceil;, so a ledger of 64 rows and 16 columns
is allowed 21,524 cycles. ${RUNS_ON}`,
    given: `<code>A</code>, an <code>m</code> by <code>n</code> matrix: <code>m</code> (1 to 64) is
the number of rows and <code>n</code> (1 to 24) the number of columns. Each entry of A has at most
two decimals and is less than 100 in size. You may not change A. <code>c</code>, a vector of
<code>n</code> numbers, may hold old numbers when your routine starts: write every entry. ${DRUM}`,
    accept: `for every column j that holds a number other than zero, |c[j] &minus; (A[0, j] + &hellip;
+ A[m&minus;1, j])| &le; ${TOL1} &times; (|A[0, j]| + &hellip; + |A[m&minus;1, j]|); c[j] = 0 exactly
for every column of zeros; and each deck within its allowance.`,
    acceptPlain: `Each total must be within ${TOL1 * 100} % of the sum of the sizes of the numbers in
its column (exactly 0 for a column of zeros), and each deck must finish within its allowance of
cycles.`,
    from: `County Treasurer's office, ledgers`,
    body: `<p>The ledger has a column for each account and a row for each day. We want each
account's total.</p>
<p>The ledgers now come in on the drum, and the Treasurer pays for the time the machine spends
fetching from it as well as for the additions.</p>`,
    acceptedNote: `C and NumPy (by default) store a matrix by rows, as the drum does; Fortran and
NumPy's <code>order='F'</code> store it by columns. Either way, a loop that runs along the order of
storage uses every number of a line while the line is in the store.`,
  }),
  hints: [
    `<p>Run <em>long ledger</em> (64 rows of 16 numbers) with a walk down each column, one column
after another, and open the picture of the drum. It counts 1,024 fetches of A's 128 lines: every line came from the drum 8 times. On <em>short
ledger</em> (8 rows of 24) A fitted in the store, and each of its lines came once.</p>`,
    `<p>A line arrives whole, 8 numbers, but a walk down a column uses one of them and goes on to the
next row. By the time the walk for the next column comes back to that row, it has fetched a line
from each of the other 63 rows, and the store holds only 32 lines.</p>`,
    `<p>Add the ledger into the totals a whole row at a time: set c to zero, then for each row i add
A[i, :] into c. Every number in each line of A is then used while that line is in the store,
and A comes from the drum once.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'rows-or-columns:drum', manual: 'timing',
        html: `In this track every array is on the drum, in lines of 8 numbers, and each row of a
matrix starts a new line. Touching a line that is not in the store costs 100 cycles; touching it again while it is
still in the store costs nothing. The picture beside memory (<code>The drum</code>) lists the lines
in the store and counts the fetches.`,
        code: `s = A[0, 0]      # fetches the first line of row 0 (up to 8 numbers): 100 cycles
s = s + A[0, 0]  # that line is still in the store: no fetch` },
    ],
  },
  precision: P, features: ['vector'], library: [], dims: ['m', 'n'], exports: [],
  routines: [{ name: 'totals', params: [matrix('A', 'in', ['m', 'n']), vector('c', 'out', ['n'])], starter: '' }],
  store: STORE, limits: { registers: REGISTERS },
  allowance: ({ m, n }) => m * n + 150 * (lines(m, n) + lines(1, n)) + 1000,
  tests(rng) {
    const d = (name, A, extra = {}) => ({ name, dims: { m: A.length, n: A[0].length }, inputs: { A, ...extra } });
    const decks = [
      d('three weeks', [[12.5, 3, 40, 7.25], [10, 3.5, 38, 7], [11.75, 2.5, 41.5, 6.5]]),
      d('one account', [[4], [7.5], [3], [9.25], [1], [6]]),
      d('old numbers in c', [[1, 2, 3], [4, 5, 6]], { c: [99, 99, 99] }),
      d('a closed account', [[3.5, 0, 2], [1.25, 0, 4], [6, 0, 0.5], [2, 0, 1]], { c: [99, 99, 99] }),
      d('short ledger', randMat(rng, 8, 24, -99.99, 99.99)),
      d('long ledger', randMat(rng, 64, 16, -99.99, 99.99)),
      d('long, odd width', randMat(rng, 61, 13, -99.99, 99.99)),
    ];
    for (let k = 0; k < 3; k++) {
      const m = rng.int(40, 64), n = rng.int(9, 24);
      decks.push(d(`random, ${m} by ${n}`, randMat(rng, m, n, -99.99, 99.99)));
    }
    return decks;
  },
  check: totalsCheck,
  views: [storeView('The fast store, newest line first, and the fetches of each array.')],
  par: { cycles: 82295, size: 4, error: 0.0093 },
  solutions: {
    intended: { sources: { totals: SRC1.intended }, expect: 'pass' },
    naive: { sources: { totals: SRC1.naive }, expect: 'fail', failsOn: 'long ledger' },
    'down one column and up the next': { sources: { totals: SRC1.snake }, expect: 'fail', failsOn: 'long ledger' },
    'two columns per walk': { sources: { totals: namedSums(2) }, expect: 'fail', failsOn: 'long ledger' },
    'two columns per walk, alternating': { sources: { totals: namedSums(2, true) }, expect: 'fail', failsOn: 'long ledger' },
    'four named sums per walk': { sources: { totals: namedSums(4) }, expect: 'fail', failsOn: 'long ledger' },
    'adds into c without clearing it': { sources: { totals: SRC1.noClear }, expect: 'fail', failsOn: 'old numbers in c' },
    'along the rows, one number at a time': { sources: { totals: SRC1.scalarRows }, expect: 'pass' },
    'eight named sums per walk': { sources: { totals: namedSums(8) }, expect: 'pass' },
    'four named sums per walk, alternating': { sources: { totals: namedSums(4, true) }, expect: 'pass' },
  },
};

// ============================================================================ 10.2 TURN THE TABLE

function copyCheck(test, mem, info) {
  const A = info.loaded.A, m = A.length, n = A[0].length;
  let bad = 0, first = null;
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
    if (mem.B[j][i] !== A[i][j]) { bad++; if (!first) first = `B[${j}, ${i}]`; }
  }
  const label = 'the number of entries of B that differ from A,';
  if (bad) return { ok: false, label, message: `${bad === 1 ? `1 entry of B differs` : `${bad} entries of B differ`} from the entry of A it should copy (the first is ${first})` };
  return verdict(0, 1, label);
}

const bandsOf = (k) => `m, n = A.shape
for i0 in range(0, m, ${k}):
    i1 = min(i0 + ${k}, m)
    for j in range(n):
        B[j, i0:i1] = A[i0:i1, j]
`;
const squaresOf = (k) => `m, n = A.shape
for i0 in range(0, m, ${k}):
    for j0 in range(0, n, ${k}):
        for i in range(i0, min(i0 + ${k}, m)):
            for j in range(j0, min(j0 + ${k}, n)):
                B[j, i] = A[i, j]
`;
const SRC2 = {
  naive: `m, n = A.shape
for i in range(m):
    for j in range(n):
        B[j, i] = A[i, j]
`,
  alongB: `m, n = A.shape
for j in range(n):
    for i in range(m):
        B[j, i] = A[i, j]
`,
  vectorRow: `m = len(A)
for i in range(m):
    B[:, i] = A[i, :]
`,
  snake: `m, n = A.shape
for i in range(m):
    for jj in range(n):
        j = jj
        if i % 2 == 1:
            j = n - 1 - jj
        B[j, i] = A[i, j]
`,
  viaW: `n = A.shape[1]
for j in range(n):
    w[:] = A[:, j]
    B[j, :] = w[:]
`,
  eightNamed: `m, n = A.shape
i0 = 0
while i0 + 8 <= m:
    for j in range(n):
        s0 = A[i0, j]
        s1 = A[i0 + 1, j]
        s2 = A[i0 + 2, j]
        s3 = A[i0 + 3, j]
        s4 = A[i0 + 4, j]
        s5 = A[i0 + 5, j]
        s6 = A[i0 + 6, j]
        s7 = A[i0 + 7, j]
        B[j, i0] = s0
        B[j, i0 + 1] = s1
        B[j, i0 + 2] = s2
        B[j, i0 + 3] = s3
        B[j, i0 + 4] = s4
        B[j, i0 + 5] = s5
        B[j, i0 + 6] = s6
        B[j, i0 + 7] = s7
    i0 = i0 + 8
for j in range(n):
    for i in range(i0, m):
        B[j, i] = A[i, j]
`,
  bandsAssumeEight: `m, n = A.shape
for i0 in range(0, m, 8):
    for j in range(n):
        B[j, i0:i0 + 8] = A[i0:i0 + 8, j]
`,
};

export const turnTheTable = {
  id: 'turn-the-table', chapter: 10, order: 2, title: 'TURN THE TABLE',
  brief: card({
    ret: `Set <code>B[j, i]</code> = A[i, j] for every i and j: B is A turned, so that its rows are
A's columns.`,
    budget: `Each deck allows 160 &times; (the lines of A and B) + 1,000 cycles. A has
m&middot;&lceil;n/8&rceil; lines and B has n&middot;&lceil;m/8&rceil;, so two 64 by 64 matrices are
allowed 164,840 cycles. ${RUNS_ON}`,
    given: `<code>A</code>, an <code>m</code> by <code>n</code> matrix, with <code>m</code> rows and
<code>n</code> columns, each from 1 to 64. Each entry of A has at most two decimals and is less than
100 in size. You may not change A. <code>B</code>, an n by m matrix, may hold old numbers: write
every entry. <code>w</code>, a vector of m numbers, is scratch space. ${DRUM}`,
    accept: `B[j, i] = A[i, j] exactly, for every i and j; and each deck within its allowance.`,
    acceptPlain: `Every entry of B must equal the entry of A it copies (copying does not round), and
each deck must finish within its allowance of cycles.`,
    from: 'Census office, returns',
    body: `<p>The returns are tabled by district, a row for each district and a column for each
year. The Ministry wants the same numbers by year: a row for each year and a column for each
district.</p>`,
    acceptedNote: `This is a cache-blocked transpose: a fast out-of-place transpose of a large
matrix works on small blocks, so that the lines of both matrices are used whole while they are in
the cache.`,
  }),
  hints: [
    `<p>Run <em>square, 64</em> (64 by 64) taking A along its rows. The picture of the drum counts
every line of A fetched once and every line of B fetched 8 times: 4,096 fetches of B's 512 lines.
Go along the rows of B instead, and it is the other way round.</p>`,
    `<p>Going along a row of A goes down a column of B. Each line of B gets one number and is pushed
out of the store before its next number comes. Going along a row of B does the same to A. Whichever matrix
you take along its rows, the other is taken down its columns.</p>`,
    `<p>Work on a band of 8 rows of A at a time (the last band may be shorter). For each column j,
copy the band's 8 numbers from column j into row j of B, where they sit side by side in one line.
Only the band's current line in each of its 8 rows and that one line of B need to stay in the store,
so every line is fetched once. A band of 32 rows is too large:
its lines and the lines of B no longer fit together.</p>`,
  ],
  precision: P, features: ['vector'], library: [], dims: ['m', 'n'], exports: [],
  routines: [{ name: 'crosscopy', params: [matrix('A', 'in', ['m', 'n']), matrix('B', 'out', ['n', 'm']), vector('w', 'scratch', ['m'])], starter: '' }],
  store: STORE, limits: { registers: REGISTERS },
  allowance: ({ m, n }) => 160 * (lines(m, n) + lines(n, m)) + 1000,
  tests(rng) {
    const d = (name, A, extra = {}) => ({ name, dims: { m: A.length, n: A[0].length }, inputs: { A, ...extra } });
    const decks = [
      d('two by three', [[1, 2, 3], [4, 5, 6]]),
      d('one row', [[3, 1, 4, 1, 5, 9, 2]]),
      d('one column', [[2], [7], [1], [8], [2], [8], [1], [8], [3]]),
      d('old numbers in B', [[1, 2], [3, 4], [5, 6]], { B: [[9, 9, 9], [9, 9, 9]] }),
      d('short and wide, 7 by 64', Array.from({ length: 7 }, (_, i) => Array.from({ length: 64 }, (_, j) => ((i + j) % 5 === 0 ? 0 : r4(((i * 64 + j) % 97) / 4 - 12)))), { B: filled(64, 7, 9) }),
      d('square, 64', randMat(rng, 64, 64, -99.99, 99.99)),
      d('wide, 56 by 64', randMat(rng, 56, 64, -99.99, 99.99)),
      d('tall, 64 by 56', randMat(rng, 64, 56, -99.99, 99.99)),
      d('odd sizes, 59 by 61', randMat(rng, 59, 61, -99.99, 99.99)),
    ];
    for (let k = 0; k < 2; k++) {
      const m = rng.int(50, 64), n = rng.int(50, 64);
      decks.push(d(`random, ${m} by ${n}`, randMat(rng, m, n, -99.99, 99.99)));
    }
    return decks;
  },
  check: copyCheck,
  views: [storeView('The fast store, newest line first, and the fetches of each array.')],
  par: { cycles: 552100, size: 5, error: 0 },
  solutions: {
    intended: { sources: { crosscopy: bandsOf(8) }, expect: 'pass' },
    naive: { sources: { crosscopy: SRC2.naive }, expect: 'fail', failsOn: 'square, 64' },
    'along the rows of B': { sources: { crosscopy: SRC2.alongB }, expect: 'fail', failsOn: 'square, 64' },
    'a row of A into a column of B': { sources: { crosscopy: SRC2.vectorRow }, expect: 'fail', failsOn: 'square, 64' },
    'along the rows of A, alternating': { sources: { crosscopy: SRC2.snake }, expect: 'fail', failsOn: 'square, 64' },
    'squares of 32': { sources: { crosscopy: squaresOf(32) }, expect: 'fail', failsOn: 'square, 64' },
    'a column of A through w': { sources: { crosscopy: SRC2.viaW }, expect: 'fail', failsOn: 'square, 64' },
    'skips the zeros': { sources: { crosscopy: bandsOf(8).replace('        B[j, i0:i1] = A[i0:i1, j]\n', '        for i in range(i0, i1):\n            if A[i, j] != 0:\n                B[j, i] = A[i, j]\n') }, expect: 'fail', failsOn: 'short and wide, 7 by 64' },
    'bands of 8, assuming whole bands': { sources: { crosscopy: SRC2.bandsAssumeEight }, expect: 'fail', failsOn: 'odd sizes, 59 by 61' },
    'bands of 4': { sources: { crosscopy: bandsOf(4) }, expect: 'pass' },
    'bands of 16': { sources: { crosscopy: bandsOf(16) }, expect: 'pass' },
    'squares of 4': { sources: { crosscopy: squaresOf(4) }, expect: 'pass' },
    'squares of 8': { sources: { crosscopy: squaresOf(8) }, expect: 'pass' },
    'squares of 16': { sources: { crosscopy: squaresOf(16) }, expect: 'pass' },
    'eight named numbers down a column': { sources: { crosscopy: SRC2.eightNamed }, expect: 'pass' },
  },
};

// ============================================================================ 10.3 EIGHT FORECASTS

const TOL3 = 0.02;
const LABEL3 = 'in the worst entry, the error, in % of the sum of the sizes of its terms,';
/** Per entry |Y − A·X| against Σ|A[i, j]·X[j, t]|; an entry whose terms are all zero must be 0 exactly. */
function productCheck(A, X, Y) {
  let worst = 0, zeroBad = 0;
  for (let i = 0; i < A.length; i++) for (let t = 0; t < X[0].length; t++) {
    let s = 0, a = 0;
    for (let j = 0; j < X.length; j++) { s += A[i][j] * X[j][t]; a += Math.abs(A[i][j] * X[j][t]); }
    if (a === 0) { if (Y[i][t] !== 0) zeroBad++; } else worst = Math.max(worst, Math.abs(Y[i][t] - s) / a);
  }
  if (zeroBad) return { ok: false, label: LABEL3, message: `${zeroBad === 1 ? 'an entry whose terms are all zero is' : `${zeroBad} entries whose terms are all zero are`} not 0` };
  return verdict(worst, TOL3, LABEL3, '', { percent: true });
}

const columnsAtATime = (s, snake = false) => `n, k = X.shape
for t0 in range(0, k, ${s}):
    t1 = min(t0 + ${s}, k)
    for ii in range(n):
        i = ii
${snake ? `        if (t0 // ${s}) % 2 == 1:\n            i = n - 1 - ii\n` : ''}        Y[i, t0:t1] = 0
        for j in range(n):
            Y[i, t0:t1] += A[i, j] * X[j, t0:t1]
`;
const SRC3 = {
  intended: `n = len(A)
for i in range(n):
    Y[i, :] = 0
    for j in range(n):
        Y[i, :] += A[i, j] * X[j, :]
`,
  naive: `n, k = X.shape
for t in range(k):
    for i in range(n):
        s = 0
        for j in range(n):
            s += A[i, j] * X[j, t]
        Y[i, t] = s
`,
  naiveDot: `n, k = X.shape
for t in range(k):
    for i in range(n):
        Y[i, t] = dot(A[i, :], X[:, t])
`,
  snakeDot: `n, k = X.shape
for t in range(k):
    for ii in range(n):
        i = ii
        if t % 2 == 1:
            i = n - 1 - ii
        Y[i, t] = dot(A[i, :], X[:, t])
`,
  byColumnsOfA: `n, k = X.shape
for t in range(k):
    Y[:, t] = 0
    for j in range(n):
        Y[:, t] += X[j, t] * A[:, j]
`,
  rankOne: `n = len(A)
for i in range(n):
    Y[i, :] = 0
for j in range(n):
    for i in range(n):
        Y[i, :] += A[i, j] * X[j, :]
`,
  viaW: `n, k = X.shape
for t in range(k):
    w[:] = X[:, t]
    for i in range(n):
        Y[i, t] = dot(A[i, :], w)
`,
  eightDots: `n, k = X.shape
for i in range(n):
    for t in range(k):
        Y[i, t] = dot(A[i, :], X[:, t])
`,
  heldNumber: `n, k = X.shape
for i in range(n):
    for t in range(k):
        Y[i, t] = 0
    for j in range(n):
        a = A[i, j]
        for t in range(k):
            Y[i, t] += a * X[j, t]
`,
  noClear: `n = len(A)
for i in range(n):
    for j in range(n):
        Y[i, :] += A[i, j] * X[j, :]
`,
};
/** Eight named sums for a row of Y (k = 8 only; fewer columns by the vector unit). */
SRC3.eightNamed = `n, k = X.shape
for i in range(n):
    if k == 8:
        y0 = 0
        y1 = 0
        y2 = 0
        y3 = 0
        y4 = 0
        y5 = 0
        y6 = 0
        y7 = 0
        for j in range(n):
            a = A[i, j]
            y0 += a * X[j, 0]
            y1 += a * X[j, 1]
            y2 += a * X[j, 2]
            y3 += a * X[j, 3]
            y4 += a * X[j, 4]
            y5 += a * X[j, 5]
            y6 += a * X[j, 6]
            y7 += a * X[j, 7]
        Y[i, 0] = y0
        Y[i, 1] = y1
        Y[i, 2] = y2
        Y[i, 3] = y3
        Y[i, 4] = y4
        Y[i, 5] = y5
        Y[i, 6] = y6
        Y[i, 7] = y7
    else:
        Y[i, :] = 0
        for j in range(n):
            Y[i, :] += A[i, j] * X[j, :]
`;
const BUREAU_EIGHT = `# Bureau standard routine: takes the columns of X four at a time
n, k = X.shape
for t0 in range(0, k, 4):
    t1 = min(t0 + 4, k)
    for i in range(n):
        Y[i, t0:t1] = 0
        for j in range(n):
            Y[i, t0:t1] += A[i, j] * X[j, t0:t1]
`;

export const eightForecasts = {
  id: 'eight-forecasts', chapter: 10, order: 3, title: 'EIGHT FORECASTS',
  brief: card({
    ret: `Set <code>Y</code> = A&middot;X: each column of Y is A times the matching column of X.`,
    budget: `Each deck allows 2&middot;n&sup2;&middot;k + 200 &times; (the lines of A, X and Y) + 1,000
cycles. A has n&middot;&lceil;n/8&rceil; lines; X and Y have n lines each (a row of at most 8 numbers
is one line). So n = 24 with k = 8 is allowed 34,216 cycles. ${RUNS_ON}`,
    given: `<code>A</code>, an <code>n</code> by <code>n</code> matrix, where <code>n</code> is 1 to
24. <code>X</code>, an n by <code>k</code> matrix, where <code>k</code> (1 to 8) is the number of
columns. Every entry of A and X has at most two decimals and is at most 10 in size. You may not
change A or X. <code>Y</code>, n by k, may hold old numbers: write every entry. <code>w</code>, a
vector of n numbers, is scratch space. ${DRUM}`,
    accept: `for every entry Y[i, t] whose terms A[i, j]&middot;X[j, t] are not all zero,
|Y[i, t] &minus; &Sigma;<sub>j</sub> A[i, j]&middot;X[j, t]| &le; ${TOL3} &times; &Sigma;<sub>j</sub>
|A[i, j]&middot;X[j, t]|; every entry whose terms are all zero is 0 exactly; and each deck within its
allowance.`,
    acceptPlain: `Each entry of Y must be within ${TOL3 * 100} % of the sum of the sizes of its terms
(exactly 0 when every term is zero), and each deck must finish within its allowance of cycles.`,
    note: `Once accepted, this routine is filed in the library as <code>eight(A, X, Y, w)</code>,
for n &le; 24 and k &le; 8.`,
    from: 'Board of Trade, input&ndash;output section',
    body: `<p>One matrix of what each industry buys from each other industry, and eight years'
forecast demand, one column a year. We want the eight columns of requirements.</p>`,
    acceptedNote: `Filed in the library as <code>eight(A, X, Y, w)</code>. With k columns, each number of A can be used k times for each fetch; that is why libraries prefer matrix&ndash;matrix
kernels (BLAS-3) to matrix&ndash;vector ones.`,
  }),
  hints: [
    `<p>Run <em>full size, 24</em> (24 by 24, eight columns) computing one column of Y at a time,
and open the picture of the drum. It counts 576 fetches of A's 72 lines: 8 each, one for every column of X. On <em>one column,
24</em> it counts 72.</p>`,
    `<p>A is 72 lines and does not fit in the store, so each column of X sends all of A through the
store again. But each number of A is wanted by every column of X: A[i, j] multiplies X[j, t] for
every t.</p>`,
    `<p>Work through A a row at a time. For row i, set Y[i, :] to zero, and for each j add A[i, j]
times row j of X into row i of Y, all k columns at once. X (24 lines) stays in the store beside a
row of A, and A comes from the drum once.</p>`,
  ],
  precision: P, features: ['vector'], library: [], dims: ['n', 'k'],
  routines: [{ name: 'eight', params: [matrix('A', 'in', ['n', 'n']), matrix('X', 'in', ['n', 'k']), matrix('Y', 'out', ['n', 'k']), vector('w', 'scratch', ['n'])], starter: '' }],
  store: STORE, limits: { registers: REGISTERS },
  allowance: ({ n, k }) => 2 * n * n * k + 200 * (lines(n, n) + 2 * lines(n, k)) + 1000,
  tests(rng) {
    const d = (name, A, X, extra = {}) => ({ name, dims: { n: A.length, k: X[0].length }, inputs: { A, X, ...extra } });
    const decks = [
      d('two by two, two columns', [[2, 1], [1, 3]], [[1, 0], [0, 1]]),
      d('three by three, k = 1', [[1, 2, 3], [4, 5, 6], [7, 8, 9.5]], [[1], [1], [1]]),
      d('old numbers in Y', [[1, 2], [3, 4]], [[1, 2, 3], [4, 5, 6]], { Y: filled(2, 3, 9) }),
      d('one by one', [[2]], [[3, -1.5]], { Y: filled(1, 2, 9) }),
      d('zero row and column', [[1, 2, 3], [0, 0, 0], [4, 0.5, 6]], [[1, 0, 2], [3, 0, 1], [0.5, 0, 2]], { Y: filled(3, 3, 9) }),
      d('full size, 24', randMat(rng, 24, 24, -9.99, 9.99), randMat(rng, 24, 8, -9.99, 9.99)),
      d('odd size, 21', randMat(rng, 21, 21, -9.99, 9.99), randMat(rng, 21, 8, -9.99, 9.99)),
      d('five columns, 24', randMat(rng, 24, 24, -9.99, 9.99), randMat(rng, 24, 5, -9.99, 9.99)),
      d('one column, 24', randMat(rng.fork('one'), 24, 24, -9.99, 9.99), randMat(rng.fork('one-x'), 24, 1, -9.99, 9.99)),
    ];
    for (const [lo, hi] of [[16, 19], [20, 24]]) {
      const n = rng.int(lo, hi);
      decks.push(d(`random, n = ${n}`, randMat(rng, n, n, -9.99, 9.99), randMat(rng, n, 8, -9.99, 9.99)));
    }
    return decks;
  },
  check: (test, mem, info) => productCheck(info.loaded.A, info.loaded.X, mem.Y),
  views: [storeView('The fast store, newest line first, and the fetches of each array.')],
  par: { cycles: 104812, size: 5, error: 0.0474 },
  reference: { eight: BUREAU_EIGHT },
  solutions: {
    intended: { sources: { eight: SRC3.intended }, expect: 'pass' },
    naive: { sources: { eight: SRC3.naive }, expect: 'fail', failsOn: 'full size, 24' },
    'one column at a time, by dots': { sources: { eight: SRC3.naiveDot }, expect: 'fail', failsOn: 'full size, 24' },
    'one column at a time, alternating': { sources: { eight: SRC3.snakeDot }, expect: 'fail', failsOn: 'full size, 24' },
    'two columns at a time': { sources: { eight: columnsAtATime(2) }, expect: 'fail', failsOn: 'full size, 24' },
    'two columns at a time, alternating': { sources: { eight: columnsAtATime(2, true) }, expect: 'fail', failsOn: 'full size, 24' },
    'a column of Y by columns of A': { sources: { eight: SRC3.byColumnsOfA }, expect: 'fail', failsOn: 'full size, 24' },
    'a column of A at a time': { sources: { eight: SRC3.rankOne }, expect: 'fail', failsOn: 'full size, 24' },
    'a column of X through w': { sources: { eight: SRC3.viaW }, expect: 'fail', failsOn: 'full size, 24' },
    'assumes two terms': { sources: { eight: `n = len(A)
for i in range(n):
    Y[i, :] = A[i, 0] * X[0, :] + A[i, 1] * X[1, :]
    for j in range(2, n):
        Y[i, :] += A[i, j] * X[j, :]
` }, expect: 'fail', failsOn: 'one by one' },
    'adds into Y without clearing it': { sources: { eight: SRC3.noClear }, expect: 'fail', failsOn: 'old numbers in Y' },
    'a row of A against eight dots': { sources: { eight: SRC3.eightDots }, expect: 'pass' },
    'one number of A held': { sources: { eight: SRC3.heldNumber }, expect: 'pass' },
    'eight named sums per row': { sources: { eight: SRC3.eightNamed }, expect: 'pass' },
    'four columns at a time': { sources: { eight: columnsAtATime(4) }, expect: 'pass' },
  },
};

// ============================================================================ 10.4 PRODUCT OF TABLES

const strips = (s) => `n = len(A)
for j0 in range(0, n, ${s}):
    j1 = min(j0 + ${s}, n)
    for i in range(n):
        C[i, j0:j1] = 0
        for k in range(n):
            C[i, j0:j1] += A[i, k] * B[k, j0:j1]
`;
const bandsOfRows = (r, snake = false) => `n = len(A)
for i0 in range(0, n, ${r}):
    i1 = min(i0 + ${r}, n)
    for i in range(i0, i1):
        C[i, :] = 0
    for kk in range(n):
        k = kk
${snake ? `        if (i0 // ${r}) % 2 == 1:\n            k = n - 1 - kk\n` : ''}        for i in range(i0, i1):
            C[i, :] += A[i, k] * B[k, :]
`;
const squares = (b) => `n = len(A)
for i in range(n):
    C[i, :] = 0
for i0 in range(0, n, ${b}):
    for j0 in range(0, n, ${b}):
        j1 = min(j0 + ${b}, n)
        for k0 in range(0, n, ${b}):
            for i in range(i0, min(i0 + ${b}, n)):
                for k in range(k0, min(k0 + ${b}, n)):
                    C[i, j0:j1] += A[i, k] * B[k, j0:j1]
`;
const SRC4 = {
  intended: `n = len(A)
for j0 in range(0, n, 8):
    j1 = min(j0 + 8, n)
    eight(A, B[:, j0:j1], C[:, j0:j1], w)
`,
  naive: `n = len(A)
for i in range(n):
    C[i, :] = 0
    for k in range(n):
        C[i, :] += A[i, k] * B[k, :]
`,
  naiveCall: `eight(A, B, C, w)
`,
  snake: `n = len(A)
for i in range(n):
    C[i, :] = 0
    for kk in range(n):
        k = kk
        if i % 2 == 1:
            k = n - 1 - kk
        C[i, :] += A[i, k] * B[k, :]
`,
  dots: `n = len(A)
for i in range(n):
    for j in range(n):
        C[i, j] = dot(A[i, :], B[:, j])
`,
  dotsSnake: `n = len(A)
for i in range(n):
    for jj in range(n):
        j = jj
        if i % 2 == 1:
            j = n - 1 - jj
        C[i, j] = dot(A[i, :], B[:, j])
`,
  kij: `n = len(A)
for i in range(n):
    C[i, :] = 0
for k in range(n):
    for i in range(n):
        C[i, :] += A[i, k] * B[k, :]
`,
  kijSnake: `n = len(A)
for i in range(n):
    C[i, :] = 0
for k in range(n):
    for ii in range(n):
        i = ii
        if k % 2 == 1:
            i = n - 1 - ii
        C[i, :] += A[i, k] * B[k, :]
`,
  jki: `n = len(A)
for i in range(n):
    C[i, :] = 0
for j in range(n):
    for k in range(n):
        C[:, j] += B[k, j] * A[:, k]
`,
  rowThroughW: `n = len(A)
for i in range(n):
    w[:] = A[i, :]
    C[i, :] = 0
    for k in range(n):
        C[i, :] += w[k] * B[k, :]
`,
  columnThroughW: `n = len(A)
for j in range(n):
    w[:] = B[:, j]
    for i in range(n):
        C[i, j] = dot(A[i, :], w)
`,
  // review round 3: two rows of C per pass over B's columns, direction alternating by band, the
  // second dot's operands turned so that the two reads of B's column come next to each other
  pairDots: `n = len(A)
for i0 in range(0, n - 1, 2):
    for jj in range(n):
        j = jj
        if (i0 // 2) % 2 == 1:
            j = n - 1 - jj
        C[i0, j] = dot(A[i0, :], B[:, j])
        C[i0 + 1, j] = dot(B[:, j], A[i0 + 1, :])
if n % 2 == 1:
    for j in range(n):
        C[n - 1, j] = dot(A[n - 1, :], B[:, j])
`,
  eightNamed: `n = len(A)
for j0 in range(0, n - 7, 8):
    for i in range(n):
        c0 = 0
        c1 = 0
        c2 = 0
        c3 = 0
        c4 = 0
        c5 = 0
        c6 = 0
        c7 = 0
        for k in range(n):
            a = A[i, k]
            c0 += a * B[k, j0]
            c1 += a * B[k, j0 + 1]
            c2 += a * B[k, j0 + 2]
            c3 += a * B[k, j0 + 3]
            c4 += a * B[k, j0 + 4]
            c5 += a * B[k, j0 + 5]
            c6 += a * B[k, j0 + 6]
            c7 += a * B[k, j0 + 7]
        C[i, j0] = c0
        C[i, j0 + 1] = c1
        C[i, j0 + 2] = c2
        C[i, j0 + 3] = c3
        C[i, j0 + 4] = c4
        C[i, j0 + 5] = c5
        C[i, j0 + 6] = c6
        C[i, j0 + 7] = c7
j0 = n - n % 8
if j0 < n:
    for i in range(n):
        C[i, j0:n] = 0
        for k in range(n):
            C[i, j0:n] += A[i, k] * B[k, j0:n]
`,
};
/** Fully unrolled register blocks of C (the pilot's, design §2.6): r rows by 8 columns of named sums. */
function registerBlock(r) {
  const L = ['n = len(A)', 'for i0 in range(0, n - ' + (r - 1) + ', ' + r + '):', '    for j0 in range(0, n - 7, 8):'];
  for (let a = 0; a < r; a++) for (let b = 0; b < 8; b++) L.push(`        c${a}${b} = 0`);
  L.push('        for k in range(n):');
  for (let a = 0; a < r; a++) L.push(`            a${a} = A[i0 + ${a}, k]`);
  for (let b = 0; b < 8; b++) {
    L.push(`            b${b} = B[k, j0 + ${b}]`);
    for (let a = 0; a < r; a++) L.push(`            c${a}${b} += a${a} * b${b}`);
  }
  for (let a = 0; a < r; a++) for (let b = 0; b < 8; b++) L.push(`        C[i0 + ${a}, j0 + ${b}] = c${a}${b}`);
  return L.join('\n') + '\n';
}

export const productOfTables = {
  id: 'product-of-tables', chapter: 10, order: 4, title: 'PRODUCT OF TABLES',
  brief: card({
    ret: `Set <code>C</code> = A&middot;B, for n by n matrices A and B.`,
    budget: `Each deck allows 2&middot;n&sup3; + 350 &times; (the lines of A, B and C) + 1,000 cycles,
where each matrix has n&middot;&lceil;n/8&rceil; lines. So n = 24 is allowed 104,248 cycles.
${RUNS_ON}`,
    given: `<code>A</code> and <code>B</code>, <code>n</code> by <code>n</code> matrices, where n is 1
to 24. Every entry has at most two decimals and is at most 10 in size. You may not change A or B.
<code>C</code>, n by n, may hold old numbers: write every entry. <code>w</code>, a vector of n
numbers, is scratch space. ${DRUM}`,
    accept: `for every entry C[i, j] whose terms A[i, k]&middot;B[k, j] are not all zero,
|C[i, j] &minus; &Sigma;<sub>k</sub> A[i, k]&middot;B[k, j]| &le; ${TOL3} &times; &Sigma;<sub>k</sub>
|A[i, k]&middot;B[k, j]|; every entry whose terms are all zero is 0 exactly; and each deck within its
allowance.`,
    acceptPlain: `Each entry of C must be within ${TOL3 * 100} % of the sum of the sizes of its terms
(exactly 0 when every term is zero), and each deck must finish within its allowance of cycles.`,
    note: `You may call <code>eight(A, X, Y, w)</code> from EIGHT FORECASTS, which sets Y = A&middot;X
for an n by n matrix A with n &le; 24 and n by k matrices X and Y with k &le; 8.`,
    from: 'Board of Trade, input&ndash;output section',
    body: `<p>Two matrices in a chain: what the first stage needs from the second, and what the second
needs from the raw materials. We want the combined matrix.</p>`,
    acceptedNote: `This is a blocked matrix product. Real libraries block at several levels (the
registers, then each level of cache) for the same reason: keep the reused block in the fast store, and do enough work with each fetch.`,
  }),
  hints: [
    `<p>Run <em>full size, 24</em> with the EIGHT FORECASTS program on all 24 columns, and open the
picture of the drum. It counts 1,728 fetches of B's 72 lines: 24 each, one for every row of A.</p>`,
    `<p>Each row of A needs all of B, which is 72 lines. With a row of A and a row of C, 3 lines each,
that is 78, and the store holds 32, so B comes through the store again for every row of A. In EIGHT
FORECASTS, X had at most 8 columns: 24 lines, which stayed.</p>`,
    `<p>Take B eight columns at a time, and give each strip of eight, with the matching strip of C,
to <code>eight</code> (the last strip may have fewer than eight columns). Each strip of B is at
most 24 lines and stays in the store. If your <code>eight</code> takes each row of A against all
the strip's columns at once, A comes from the drum once for each strip, and B and C once in all.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'product-of-tables:part', manual: 'arrays',
        html: `A rectangular part of a matrix, <code>A[a:b, c:d]</code>, can be passed to a routine
whose parameter is a matrix. The routine sees a matrix of b &minus; a rows and d &minus; c columns,
and what it writes goes into that part. Here, when n is at least 3, the top-left 2 by 3 part of C is
set to the top-left 2 by 2 part of A times the top-left 2 by 3 part of B; the scratch vector passed
must have as many numbers as the part of A has rows.`,
        code: `n = len(A)
if n >= 3:
    eight(A[0:2, 0:2], B[0:2, 0:3], C[0:2, 0:3], w[0:2])` },
    ],
  },
  precision: P, features: ['vector'], library: ['eight'], dims: ['n'], exports: [],
  routines: [{ name: 'product', params: [matrix('A', 'in'), matrix('B', 'in'), matrix('C', 'out'), vector('w', 'scratch')], starter: '' }],
  store: STORE, limits: { registers: REGISTERS },
  allowance: ({ n }) => 2 * n ** 3 + 350 * 3 * lines(n, n) + 1000,
  tests(rng) {
    const d = (name, A, B, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, B, ...extra } });
    const decks = [
      d('two by two', [[1, 2], [3, 4]], [[5, 6], [7, 8]]),
      d('three by three', [[2, 0, 1], [1, 3, 0], [0, 1, 4]], [[1, 1, 0], [0, 2, 1], [3, 0, 1]]),
      d('old numbers in C', [[1, 0], [0, 1]], [[2, 3], [4, 5]], { C: filled(2, 2, 9) }),
      d('one by one', [[2]], [[3]], { C: filled(1, 1, 9) }),
      d('zero rows and columns', [[1, 2, 3], [0, 0, 0], [4, 0.5, 6]], [[1, 0, 2], [3, 0, 1], [0.5, 0, 2]], { C: filled(3, 3, 9) }),
      d('full size, 24', randMat(rng, 24, 24, -9.99, 9.99), randMat(rng, 24, 24, -9.99, 9.99)),
      d('odd size, 21', randMat(rng, 21, 21, -9.99, 9.99), randMat(rng, 21, 21, -9.99, 9.99)),
      d('half size, 16', randMat(rng, 16, 16, -9.99, 9.99), randMat(rng, 16, 16, -9.99, 9.99)),
    ];
    for (let q = 0; q < 2; q++) {
      const n = rng.int(17, 24);
      decks.push(d(`random, n = ${n}`, randMat(rng, n, n, -9.99, 9.99), randMat(rng, n, n, -9.99, 9.99)));
    }
    return decks;
  },
  check: (test, mem, info) => productCheck(info.loaded.A, info.loaded.B, mem.C),
  views: [storeView('The fast store, newest line first, and the fetches of each array.')],
  par: { cycles: 235602, size: 4, error: 0.0404 },
  rejects: [1, 2, 4, 8].map((r) => ({ label: `registers: a ${r} by 8 block of C`, sources: { product: registerBlock(r) }, error: 'too many names' })),
  solutions: {
    intended: { sources: { product: SRC4.intended }, expect: 'pass' },
    naive: { sources: { product: SRC4.naive }, expect: 'fail', failsOn: 'full size, 24' },
    'eight on all of B': { sources: { product: SRC4.naiveCall }, expect: 'fail', failsOn: 'full size, 24' },
    'alternating the order of B\'s rows': { sources: { product: SRC4.snake }, expect: 'fail', failsOn: 'full size, 24' },
    'dots with columns of B': { sources: { product: SRC4.dots }, expect: 'fail', failsOn: 'full size, 24' },
    'dots with columns of B, alternating': { sources: { product: SRC4.dotsSnake }, expect: 'fail', failsOn: 'full size, 24' },
    'a row of B at a time': { sources: { product: SRC4.kij }, expect: 'fail', failsOn: 'full size, 24' },
    'a row of B at a time, alternating': { sources: { product: SRC4.kijSnake }, expect: 'fail', failsOn: 'full size, 24' },
    'by columns of C': { sources: { product: SRC4.jki }, expect: 'fail', failsOn: 'full size, 24' },
    'a row of A through w': { sources: { product: SRC4.rowThroughW }, expect: 'fail', failsOn: 'full size, 24' },
    'a column of B through w': { sources: { product: SRC4.columnThroughW }, expect: 'fail', failsOn: 'full size, 24' },
    'assumes two terms': { sources: { product: `n = len(A)
for j0 in range(0, n, 8):
    j1 = min(j0 + 8, n)
    for i in range(n):
        C[i, j0:j1] = A[i, 0] * B[0, j0:j1] + A[i, 1] * B[1, j0:j1]
        for k in range(2, n):
            C[i, j0:j1] += A[i, k] * B[k, j0:j1]
` }, expect: 'fail', failsOn: 'one by one' },
    'strips of 2': { sources: { product: strips(2) }, expect: 'fail', failsOn: 'full size, 24' },
    'strips of 16': { sources: { product: strips(16) }, expect: 'fail', failsOn: 'full size, 24' },
    'bands of 2 rows of C': { sources: { product: bandsOfRows(2) }, expect: 'fail', failsOn: 'full size, 24' },
    'bands of 2 rows of C, alternating': { sources: { product: bandsOfRows(2, true) }, expect: 'fail', failsOn: 'full size, 24' },
    'bands of 2 rows by dots, operands turned': { sources: { product: SRC4.pairDots }, expect: 'pass' },
    'bands of 3 rows of C': { sources: { product: bandsOfRows(3) }, expect: 'pass' },
    'strips of 8 by hand': { sources: { product: strips(8) }, expect: 'pass' },
    'strips of 4': { sources: { product: strips(4) }, expect: 'pass' },
    'bands of 4 rows of C': { sources: { product: bandsOfRows(4) }, expect: 'pass' },
    'bands of 6 rows of C': { sources: { product: bandsOfRows(6) }, expect: 'pass' },
    'squares of 8': { sources: { product: squares(8) }, expect: 'pass' },
    'squares of 12': { sources: { product: squares(12) }, expect: 'pass' },
    'eight named sums of a row of C': { sources: { product: SRC4.eightNamed }, expect: 'pass' },
  },
};

// ============================================================================ 10.5 THE FRAME

const TOL5 = 0.02;
const LABEL5 = 'the backward error, the largest difference between a row of the original A and the same row of L·U, in % of the largest |entry| of A,';
const ops = machineOps(P);

/** Growth of elimination with the largest pivot (float64): largest entry met over the largest entry of A. */
export function growth(A0) {
  const A = A0.map((r) => r.slice()), n = A.length;
  let big0 = 0, big = 0;
  for (const r of A) for (const x of r) big0 = Math.max(big0, Math.abs(x));
  for (let k = 0; k < n - 1; k++) {
    let q = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[q][k])) q = i;
    [A[k], A[q]] = [A[q], A[k]];
    if (A[k][k] === 0) return Infinity;
    for (let i = k + 1; i < n; i++) {
      const l = A[i][k] / A[k][k];
      for (let j = k; j < n; j++) { A[i][j] -= l * A[k][j]; big = Math.max(big, Math.abs(A[i][j])); }
    }
  }
  return big0 === 0 ? 1 : Math.max(1, big / big0);
}

/** A finite float64 as an exact binary fraction [m, e] with x = m·2^e (m a BigInt). */
function exactOf(x) {
  if (x === 0) return [0n, 0];
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, x);
  const hi = dv.getUint32(0), lo = dv.getUint32(4), ex = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  if (ex) m |= 1n << 52n;
  return [x < 0 ? -m : m, (ex || 1) - 1075];
}
/** The float64 nearest to the exact sum of the binary fractions `terms`. */
function exactSum(terms) {
  const live = terms.filter(([m]) => m !== 0n);
  if (!live.length) return 0;
  const e0 = Math.min(...live.map(([, e]) => e));
  let M = 0n;
  for (const [m, e] of live) M += m << BigInt(e - e0);
  if (M === 0n) return 0;
  const bits = (M < 0n ? -M : M).toString(2).length, shift = Math.max(0, bits - 64);
  return Number(M >> BigInt(shift)) * 2 ** (e0 + shift);
}
/**
 * The backward error of a factorisation held in F with row order p, against A0. Each residual
 * A0[p[i], j] − (L·U)[i, j] is formed exactly (no cancellation or overflow inside the sum), then
 * rounded once to float64, so huge factors that cancel are judged by what L·U really is.
 */
export function backwardError(A0, F, p) {
  const n = A0.length;
  let worst = 0, an = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const [ma, ea] = exactOf(A0[p[i]][j]), terms = [[-ma, ea]];
    for (let t = 0; t <= Math.min(i, j); t++) {
      const [ml, el] = t === i ? [1n, 0] : exactOf(F[i][t]), [mu, eu] = exactOf(F[t][j]);
      terms.push([ml * mu, el + eu]);
    }
    worst = Math.max(worst, Math.abs(exactSum(terms)));
    an = Math.max(an, Math.abs(A0[p[i]][j]));
  }
  return an === 0 ? (worst === 0 ? 0 : Infinity) : worst / an;
}

/** ERROR of the Bureau's elimination (one step at a time, largest pivot) at 4 digits, by the machine's own arithmetic. */
export function bureauEliminationError(A0) {
  const n = A0.length, A = A0.map((r) => r.slice()), p = [...Array(n).keys()];
  for (let k = 0; k < n - 1; k++) {
    let q = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[q][k])) q = i;
    [A[k], A[q]] = [A[q], A[k]]; [p[k], p[q]] = [p[q], p[k]];
    if (A[k][k] === 0) return Infinity;
    for (let i = k + 1; i < n; i++) {
      A[i][k] = ops.div(A[i][k], A[k][k]);
      for (let j = k + 1; j < n; j++) A[i][j] = ops.sub(A[i][j], ops.mul(A[i][k], A[k][j]));
    }
  }
  return backwardError(A0, A, p) / TOL5;
}

const SCREEN = 0.5;          // a random deck is kept only if the Bureau's routine has ERROR ≤ 0.5 on it
const KAPPA5 = 1e4, GROWTH5 = 8;
/** A random n by n matrix with three decimals, |a| < 10, kept only if it passes the screen of the card. */
export function screenedGeneral(rng, n) {
  for (;;) {
    const A = randMat(rng, n, n, -9.999, 9.999, 3);
    if (ref.cond1(A) < KAPPA5 && growth(A) <= GROWTH5 && bureauEliminationError(A) <= SCREEN) return A;
  }
}
/** Diagonal 5 to 10, every other entry below 0.01 in size, rows in reverse order: each large pivot is far below. */
function pivotFarBelow(rng, n) {
  const D = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j
    ? r4(Math.round(rng.uniform(5, 9.999) * 1000) / 1000)
    : r4(Math.round(rng.uniform(-0.009, 0.009) * 1000) / 1000))));
  return D.reverse();
}

function luCheck(test, mem, info) {
  const A0 = info.loaded.A, F = mem.A, p = mem.p, n = A0.length;
  if (new Set(p).size !== n || p.some((v) => !(Number.isInteger(v) && v >= 0 && v < n))) {
    return { ok: false, label: LABEL5, message: 'p is not a row order: it must list each of the numbers 0 to n − 1 once' };
  }
  if (F.some((r) => r.some((x) => !Number.isFinite(x)))) return { ok: false, label: LABEL5, message: 'A holds a number that is not finite' };
  if (A0.every((r) => r.every((x) => x === 0)) && backwardError(A0, F, p) !== 0) return { ok: false, label: LABEL5, message: 'A was all zeros, but L·U is not' };
  return verdict(backwardError(A0, F, p), TOL5, LABEL5, '', { percent: true });
}

const PERM5 = `for k in range(n):
    p[k] = k
`;
const INIT5 = `n = len(p)\n` + PERM5;
const PIVOT5 = (ind) => `${ind}q = k
${ind}for i in range(k + 1, n):
${ind}    if abs(A[i, k]) > abs(A[q, k]):
${ind}        q = i
${ind}if q != k:
${ind}    A[k, :], A[q, :] = A[q, :], A[k, :]
${ind}    p[k], p[q] = p[q], p[k]
`;
/** Panels of b columns: eliminate within the panel, finish the panel's rows, then each row below once. */
const panelsOf = (b, { snake = false, formed = false } = {}) => INIT5 + `for k0 in range(0, n, ${b}):
    k1 = min(k0 + ${b}, n)
    for k in range(k0, k1):
${PIVOT5('        ')}        for ii in range(k + 1, n):
            i = ii
${snake ? '            if k % 2 == 1:\n                i = n + k - ii\n' : ''}            A[i, k] = A[i, k] / A[k, k]
            A[i, k + 1:k1] -= A[i, k] * A[k, k + 1:k1]
    if k1 < n:
        for k in range(k0, k1):
            for i in range(k + 1, k1):
                A[i, k1:] -= A[i, k] * A[k, k1:]
        for i in range(k1, n):
${formed ? `            w[k1:] = 0
            for k in range(k0, k1):
                w[k1:] += A[i, k] * A[k, k1:]
            A[i, k1:] -= w[k1:]
` : `            for k in range(k0, k1):
                A[i, k1:] -= A[i, k] * A[k, k1:]
`}`;
const SRC5 = {
  naive: INIT5 + `for k in range(n - 1):
${PIVOT5('    ')}    for i in range(k + 1, n):
        A[i, k] = A[i, k] / A[k, k]
        for j in range(k + 1, n):
            A[i, j] = A[i, j] - A[i, k] * A[k, j]
`,
  naiveVector: INIT5 + `for k in range(n - 1):
${PIVOT5('    ')}    for i in range(k + 1, n):
        A[i, k] = A[i, k] / A[k, k]
        A[i, k + 1:] -= A[i, k] * A[k, k + 1:]
`,
  noExchange: INIT5 + `for k in range(n - 1):
    for i in range(k + 1, n):
        A[i, k] = A[i, k] / A[k, k]
        A[i, k + 1:] -= A[i, k] * A[k, k + 1:]
`,
  fused: (snake) => INIT5 + `q = 0
for i in range(1, n):
    if abs(A[i, 0]) > abs(A[q, 0]):
        q = i
for k in range(n - 1):
    if q != k:
        A[k, :], A[q, :] = A[q, :], A[k, :]
        p[k], p[q] = p[q], p[k]
    q = k + 1
    big = 0
    r = 1 / A[k, k]
    for ii in range(k + 1, n):
        i = ii
${snake ? '        if k % 2 == 1:\n            i = n + k - ii\n' : ''}        A[i, k] = A[i, k] * r
        A[i, k + 1:] -= A[i, k] * A[k, k + 1:]
        if abs(A[i, k + 1]) > big:
            big = abs(A[i, k + 1])
            q = i
`,
  upLooking: INIT5 + `for i in range(1, n):
    for k in range(i):
        A[i, k] = A[i, k] / A[k, k]
        A[i, k + 1:] -= A[i, k] * A[k, k + 1:]
`,
  crout: INIT5 + `for j in range(n):
    for k in range(j):
        A[k + 1:, j] -= A[k, j] * A[k + 1:, k]
    q = j
    for i in range(j + 1, n):
        if abs(A[i, j]) > abs(A[q, j]):
            q = i
    if q != j:
        A[j, :], A[q, :] = A[q, :], A[j, :]
        p[j], p[q] = p[q], p[j]
    if j < n - 1:
        A[j + 1:, j] = A[j + 1:, j] / A[j, j]
`,
};
/** The review's controls (design §4, 10.5): right-looking with the last 8 entries of the pivot row in names. */
const EIGHT_U = [...Array(8).keys()];
const PRE_U = `        if k < n - 9:\n            A[i, k + 1:n - 8] -= A[i, k] * A[k, k + 1:n - 8]\n`;
const TAIL_U = EIGHT_U.map((t) => `        if k < n - ${1 + t}:\n            A[i, n - ${1 + t}] -= A[i, k] * u${t}\n`).join('');
const visit = (rev, near) => `    for i in range(${rev ? 'n - 1, k, -1' : 'k + 1, n'}):
        A[i, k] = A[i, k] * r
${rev ? PRE_U + TAIL_U : TAIL_U + PRE_U}        if ${near ? 'i < k + 4 and ' : ''}abs(A[i, k + 1]) > big:
            big = abs(A[i, k + 1])
            q = i
`.replace(/^ {4}/gm, '    ');
const HOLD_U = EIGHT_U.map((t) => `    if k < n - ${1 + t}:\n        u${t} = A[k, n - ${1 + t}]\n`).join('');
SRC5.heldFull = INIT5 + `q = 0
for i in range(1, n):
    if abs(A[i, 0]) > abs(A[q, 0]):
        q = i
for k in range(n - 1):
    if q != k:
        A[k, :], A[q, :] = A[q, :], A[k, :]
        p[k], p[q] = p[q], p[k]
    q = k + 1
    big = 0
    r = 1 / A[k, k]
${HOLD_U}    if k % 2 == 0:
${visit(true, false).replace(/^/gm, '    ').replace(/^ {4}$/gm, '')}    else:
${visit(false, false).replace(/^/gm, '    ').replace(/^ {4}$/gm, '')}`;
SRC5.heldNear = `n = len(p)
lo = 0
hi = 0
q = 0
for i in range(1, min(n, 3)):
    if abs(A[i, 0]) > abs(A[q, 0]):
        q = i
big = abs(A[q, 0])
for k in range(n - 1):
    i = 0
    if q != k and abs(A[k, k]) < 0.25 * big:
        A[k, :], A[q, :] = A[q, :], A[k, :]
        i = q - k
    if k < 16:
        lo = 3 * lo + i
    else:
        hi = 3 * hi + i
    q = k + 1
    big = 0
    r = 1 / A[k, k]
${HOLD_U}    if k % 2 == 0:
${visit(true, true).replace(/^/gm, '    ').replace(/^ {4}$/gm, '')}    else:
${visit(false, true).replace(/^/gm, '    ').replace(/^ {4}$/gm, '')}for k in range(n):
    p[k] = k
for k in range(n - 1):
    q = 1
    if k < 16:
        for i in range(k + 1, min(n - 1, 16)):
            q = q * 3
        i = k + lo // q
        lo = lo % q
    else:
        for i in range(k + 1, n - 1):
            q = q * 3
        i = k + hi // q
        hi = hi % q
    p[k], p[i] = p[i], p[k]
`;
/** The held control with a full search, swapping rows only when the pivot is under a quarter of the largest (threshold pivoting). */
SRC5.heldThreshold = SRC5.heldFull.replace('        q = i\nfor k in range(n - 1):\n    if q != k:\n',
  '        q = i\nbig = abs(A[q, 0])\nfor k in range(n - 1):\n    if q != k and abs(A[k, k]) < 0.25 * big:\n');
/**
 * The review's switch (design §4, 10.5, round 3), rebuilt in 16 names: the 3-row search, unless a
 * row below the third holds a first-column entry over 10 times the largest of the first three, when
 * every row is searched (and p is kept directly); 7 numbers of the pivot row held instead of 8.
 */
SRC5.heldSwitch = SRC5.heldNear
  .replace(/ {4}if k < n - 8:\n {8}u7 = A\[k, n - 8\]\n/, '')
  .replace(/ {12}if k < n - 8:\n {16}A\[i, n - 8\] -= A\[i, k\] \* u7\n/g, '')
  .replace(/k < n - 9:\n(\s+)A\[i, k \+ 1:n - 8\] -= A\[i, k\] \* A\[k, k \+ 1:n - 8\]/g, 'k < n - 8:\n$1A[i, k + 1:n - 7] -= A[i, k] * A[k, k + 1:n - 7]')
  .replace('lo = 0\nhi = 0\nq = 0\nfor i in range(1, min(n, 3)):\n    if abs(A[i, 0]) > abs(A[q, 0]):\n        q = i\nbig = abs(A[q, 0])\n',
    `${PERM5}lo = 0
hi = 0
q = 0
for i in range(1, min(n, 3)):
    if abs(A[i, 0]) > abs(A[q, 0]):
        q = i
big = abs(A[q, 0])
wide = 0
for i in range(3, n):
    if abs(A[i, 0]) > 10 * big:
        wide = 1
if wide == 1:
    for i in range(3, n):
        if abs(A[i, 0]) > abs(A[q, 0]):
            q = i
    big = abs(A[q, 0])
`)
  .replace('        i = q - k\n', '        i = q - k\n        if wide == 1:\n            p[k], p[q] = p[q], p[k]\n            i = 0\n')
  .replace(/if i < k \+ 4 and abs/g, 'if (wide == 1 or i < k + 4) and abs')
  .replace('for k in range(n):\n    p[k] = k\nfor k in range(n - 1):\n    q = 1', 'for k in range(n - 1):\n    q = 1');

let frameDecks = null;     // the screened decks, drawn once (the draw is deterministic and slow)
export const theFrame = {
  id: 'the-frame', chapter: 10, order: 5, title: 'THE FRAME', optional: true,
  brief: card({
    ret: `Overwrite <code>A</code> with its factors L and U, with row exchanges recorded in
<code>p</code>, so that row i of L&middot;U is row p[i] of the original A.`,
    budget: `Each deck allows n&sup3; + 700 &times; (the lines of A and p) + 1,000 cycles. A has
n&middot;&lceil;n/8&rceil; lines and p has &lceil;n/8&rceil;, so n = 32 is allowed 126,168 cycles.
${RUNS_ON}`,
    given: `<code>A</code>, an n by n matrix, where <code>n</code> (1 to 32) is the length of
<code>p</code>. Every entry of A has at most three decimals and is less than 10 in size (the 2 by 2
deck <em>tiny corner</em> has one entry of 0.0001). On return A must hold L below the diagonal (L
has 1s on its diagonal, which are not stored) and U on and above it. <code>p</code>, a vector of n
whole numbers, may hold old numbers: write every entry. <code>w</code>, a vector of n numbers, is
scratch space. On every matrix, the hand-made decks included, elimination by the book comes out within half the
acceptance limit at 4 digits: one column at a time, with the largest pivot (the number you divide by)
in the column. ${DRUM}`,
    accept: `p lists each of 0, &hellip;, n&minus;1 once, and max over i, j of |A<sub>0</sub>[p[i], j]
&minus; (L&middot;U)[i, j]| &le; ${TOL5} &times; max |A<sub>0</sub>[i, j]|, where A<sub>0</sub> is the
A that was sent; and each deck within its allowance.`,
    acceptPlain: `Multiplying your L and U back together must give the rows of the original A in the
order p lists them, to within ${TOL5 * 100} % of the largest entry of A, and each deck must finish
within its allowance of cycles.`,
    from: 'Bridge Office, frame analysis',
    body: `<p>The new frame has 32 joints, and its equations no longer fit in the fast store. Factor
them on the drum, so that each load case can then be solved from the factors.</p>`,
    acceptedNote: `This is blocked (panel) elimination, as in LAPACK's <code>getrf</code>: the update
of the rows below a panel is a matrix product. Applied in the same order, the delayed steps give the same digits as doing one step at a time; a pivot search that skips rows to save fetches is not
safe.`,
  }),
  hints: [
    `<p>Run <em>full size, 32</em> with elimination one column at a time and open the picture of
the drum. It counts 1,867 fetches of A's 128 lines. Under <code>Fetches</code>, row 0's lines came
from the drum once each, and the lines of the lower rows up to 28 times: about once for every step
that changed them.</p>`,
    `<p>Each step of elimination changes every remaining row. The remaining rows do not fit in the store, so each step drags them all through the store. EIGHT FORECASTS had the same trouble
with A, and gained by using each fetched number for several columns at once.</p>`,
    `<p>Eliminate 8 columns at a time (a panel). Within the panel, for each column k: choose the
largest pivot in column k from row k down, exchange rows as before, and change only the panel's own
columns of each row below. Then finish the panel's own rows to the right of the panel. Then bring in each row i below the panel once, and apply all 8 of the panel's steps to its remaining columns,
in the same order as before: for k from the panel's first column to its last,
A[i, k1:] &minus;= A[i, k]&middot;A[k, k1:], where k1 is the first column after the panel. Applied in
the same order, the steps give the same digits.</p>`,
  ],
  precision: P, features: ['vector'], library: [], dims: ['n'], exports: [],
  routines: [{ name: 'drumfactor', params: [matrix('A', 'inout'), vector('p', 'out', ['n'], 'int'), vector('w', 'scratch')], starter: '' }],
  store: STORE, limits: { registers: REGISTERS },
  allowance: ({ n }) => n ** 3 + 700 * (lines(n, n) + lines(1, n)) + 1000,
  tests(rng) {
    if (!frameDecks) {
      const d = (name, A, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, ...extra } });
      frameDecks = [
        d('tiny corner', [[0.0001, 1], [1, 1.234]]),
        d('zero pivot, second step', [[4, 2, 3], [2, 1, 1], [1, 3, 4]]),
        d('one entry', [[3]]),
        d('old numbers in p', [[2, 1], [4, 3]], { p: [7, 7] }),
        d('full size, 32', screenedGeneral(rng, 32)),
        d('odd size, 29', screenedGeneral(rng, 29)),
        d('half size, 16', screenedGeneral(rng, 16)),
      ];
      for (let q = 0; q < 2; q++) { const n = rng.int(20, 32); frameDecks.push(d(`random, n = ${n}`, screenedGeneral(rng, n))); }
      frameDecks.push(d('pivot far below', pivotFarBelow(rng.fork('far'), 12)));
    }
    return deepCopy(frameDecks);
  },
  check: luCheck,
  views: [storeView('The fast store, newest line first, and the fetches of each array.')],
  par: { cycles: 281118, size: 26, error: 0.1533 },
  solutions: {
    // The design's plain panels of 8 come to 71.5 % on 'full size, 32', over the 70 % rule; the
    // design's fallback, the same with the row direction alternating inside the panel, is the
    // reference (64.5 %), and plain panels are a passing alternative.
    intended: { sources: { drumfactor: panelsOf(8, { snake: true }) }, expect: 'pass' },
    naive: { sources: { drumfactor: SRC5.naive }, expect: 'fail', failsOn: 'full size, 32' },
    'one step at a time, by the vector unit': { sources: { drumfactor: SRC5.naiveVector }, expect: 'fail', failsOn: 'full size, 32' },
    'no row exchanges': { sources: { drumfactor: SRC5.noExchange }, expect: 'fail', failsOn: 'tiny corner' },
    'pivot search fused into the step': { sources: { drumfactor: SRC5.fused(false) }, expect: 'fail', failsOn: 'full size, 32' },
    'fused, alternating': { sources: { drumfactor: SRC5.fused(true) }, expect: 'fail', failsOn: 'full size, 32' },
    'fused, alternating, 8 numbers held': { sources: { drumfactor: SRC5.heldFull }, expect: 'fail', failsOn: 'full size, 32' },
    'pivot searched in 3 rows only': { sources: { drumfactor: SRC5.heldNear }, expect: 'fail', failsOn: 'pivot far below' },
    'held, rows swapped only if needed': { sources: { drumfactor: SRC5.heldThreshold }, expect: 'fail', failsOn: 'full size, 32' },
    '3 rows, all rows if the first column says': { sources: { drumfactor: SRC5.heldSwitch }, expect: 'fail', failsOn: 'full size, 32' },
    'row by row, no exchanges': { sources: { drumfactor: SRC5.upLooking }, expect: 'fail', failsOn: 'tiny corner' },
    'by columns': { sources: { drumfactor: SRC5.crout }, expect: 'fail', failsOn: 'full size, 32' },
    'panels of 2': { sources: { drumfactor: panelsOf(2) }, expect: 'fail', failsOn: 'full size, 32' },
    'panels of 2, alternating': { sources: { drumfactor: panelsOf(2, { snake: true }) }, expect: 'fail', failsOn: 'full size, 32' },
    'panels of 16': { sources: { drumfactor: panelsOf(16) }, expect: 'fail', failsOn: 'full size, 32' },
    'panels of 4': { sources: { drumfactor: panelsOf(4) }, expect: 'pass' },
    'panels of 8': { sources: { drumfactor: panelsOf(8) }, expect: 'pass' },
    'panels of 4, alternating': { sources: { drumfactor: panelsOf(4, { snake: true }) }, expect: 'pass' },
    'panels of 8, product formed first': { sources: { drumfactor: panelsOf(8, { formed: true }) }, expect: 'pass' },
  },
};

// ============================================================================ 10.6 CHANNEL BY CHANNEL

const TOL6 = 0.01;
const LABEL6 = 'after the worst call, the larger of the largest entry of QᵀQ − I and the largest error in Q·R divided by the largest |entry| of the channels,';

/** max(|QᵀQ − I|, |A − Q·R| / max|A|) over the first c columns (float64), and |QᵀQ − I| itself. */
export function prefixError(A, Q, R, c) {
  const n = A.length;
  let orth = 0, res = 0, an = 0;
  const G = Array.from({ length: c }, () => new Array(c).fill(0));
  for (let a = 0; a < c; a++) for (let b = 0; b < c; b++) {
    let d = 0;
    for (let r = 0; r < n; r++) d += Q[r][a] * Q[r][b];
    G[a][b] = Math.abs(d - (a === b ? 1 : 0));
    orth = Math.max(orth, G[a][b]);
    if (!Number.isFinite(G[a][b])) orth = Infinity;
  }
  for (let r = 0; r < n; r++) for (let cc = 0; cc < c; cc++) {
    let s = 0;
    for (let t = 0; t <= cc; t++) s += Q[r][t] * R[t][cc];
    const e = Math.abs(A[r][cc] - s);
    res = Number.isFinite(e) ? Math.max(res, e) : Infinity;
    an = Math.max(an, Math.abs(A[r][cc]));
  }
  return { error: Math.max(orth, an === 0 ? (res === 0 ? 0 : Infinity) : res / an), gram: G };
}

/** ERROR of the Bureau's routine (the intended method) at 4 digits, worst over the calls. */
export function bureauSweepError(A) {
  const n = A.length, k = A[0].length;
  const Q = Array.from({ length: n }, () => new Array(k).fill(0)), R = Array.from({ length: k }, () => new Array(k).fill(0));
  let worst = 0;
  for (let j = 0; j < k; j++) {
    const v = A.map((row) => row[j]), rr = new Array(j + 1).fill(0);
    for (let rep = 0; rep < 2 && j > 0; rep++) {
      const h = new Array(j).fill(0);
      for (let r = 0; r < n; r++) for (let i = 0; i < j; i++) h[i] = ops.add(h[i], ops.mul(v[r], Q[r][i]));
      for (let r = 0; r < n; r++) {
        let d = ops.mul(Q[r][0], h[0]);
        for (let i = 1; i < j; i++) d = ops.add(d, ops.mul(Q[r][i], h[i]));
        v[r] = ops.sub(v[r], d);
      }
      for (let i = 0; i < j; i++) rr[i] = rep === 0 ? h[i] : ops.add(rr[i], h[i]);
    }
    let ss = ops.mul(v[0], v[0]);
    for (let r = 1; r < n; r++) ss = ops.add(ss, ops.mul(v[r], v[r]));
    if (ss === 0) return Infinity;
    const s = ops.sqrt(ss);
    rr[j] = s;
    for (let r = 0; r < n; r++) Q[r][j] = ops.div(v[r], s);
    for (let i = 0; i <= j; i++) R[i][j] = rr[i];
    worst = Math.max(worst, prefixError(A, Q, R, j + 1).error);
  }
  return worst / TOL6;
}

/** n by k channels 10·U·diag(σ)·Vᵀ with σ from 1 down to 1/κ (geometric), random orientation, 4 digits. */
export function channels(rng, n, k, kappa) {
  const orth = (m, c) => {
    const M = Array.from({ length: m }, () => Array.from({ length: c }, () => rng.normal()));
    for (let j = 0; j < c; j++) for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < j; i++) {
        let d = 0;
        for (let r = 0; r < m; r++) d += M[r][i] * M[r][j];
        for (let r = 0; r < m; r++) M[r][j] -= d * M[r][i];
      }
      let s = 0;
      for (let r = 0; r < m; r++) s += M[r][j] ** 2;
      s = Math.sqrt(s);
      for (let r = 0; r < m; r++) M[r][j] /= s;
    }
    return M;
  };
  const U = orth(n, k), V = orth(k, k);
  const sig = Array.from({ length: k }, (_, t) => (k === 1 ? 1 : kappa ** (-t / (k - 1))));
  return Array.from({ length: n }, (_, r) => Array.from({ length: k }, (_, c) => r4(10 * U[r].reduce((s, u, t) => s + u * sig[t] * V[c][t], 0))));
}
/** Channels kept only if the Bureau's routine has ERROR ≤ 0.5 on them; redrawn from a fresh fork otherwise. */
export function screenedChannels(rng, n, k, kappa) {
  for (let t = 0; ; t++) {
    const A = channels(t ? rng.fork(`again ${t}`) : rng, n, k, kappa);
    if (A.flat().every((x) => x === 0 || Math.abs(x) >= SMALLEST6) && bureauSweepError(A) <= SCREEN) return A;
  }
}
const SMALLEST6 = 1e-6;

const FIN6 = `s = sqrt(dot(v, v))
c[j] = s
v[:] = v / s
`;
const CGS_PASS = (op, ind = '    ') => `${ind}h[:j] = 0
${ind}for r in range(n):
${ind}    h[:j] += v[r] * Q[r, :j]
${ind}for r in range(n):
${ind}    v[r] -= dot(Q[r, :j], h[:j])
${ind}c[:j] ${op} h[:j]
`;
const MGS_COLS = (op) => `    for i in range(j):
        t = dot(Q[:, i], v)
        c[i] ${op} t
        v[:] -= t * Q[:, i]
`;
const SRC6 = {
  intended: `n = len(v)
if j > 0:
    for rep in range(2):
        h[:j] = 0
        for r in range(n):
            h[:j] += v[r] * Q[r, :j]
        for r in range(n):
            v[r] -= dot(Q[r, :j], h[:j])
        if rep == 0:
            c[:j] = h[:j]
        else:
            c[:j] += h[:j]
` + FIN6,
  naive: `for i in range(j):
    t = dot(Q[:, i], v)
    c[i] = t
    v[:] -= t * Q[:, i]
` + FIN6,
  mgsTwice: `if j > 0:
` + MGS_COLS('=') + MGS_COLS('+=') + FIN6,
  cgsOnce: `n = len(v)
if j > 0:
` + CGS_PASS('=') + FIN6,
  cgsFused: `n = len(v)
if j > 0:
    h[:j] = 0
    for r in range(n):
        h[:j] += v[r] * Q[r, :j]
    c[:j] = h[:j]
    w[:j] = 0
    for r in range(n):
        v[r] -= dot(Q[r, :j], h[:j])
        w[:j] += v[r] * Q[r, :j]
    for r in range(n):
        v[r] -= dot(Q[r, :j], w[:j])
    c[:j] += w[:j]
` + FIN6,
  cgsIfNeeded: `n = len(v)
if j > 0:
    before = sqrt(dot(v, v))
` + CGS_PASS('=') + `    if sqrt(dot(v, v)) < 0.7 * before:
` + CGS_PASS('+=', '        ') + FIN6,
};
/** Modified projections with the next projection's measurement taken during the current walk (passes 1 or 2, optionally alternating). */
const mgsFused = (passes, snake) => `n = len(v)
for rep in range(${passes}):
    if j > 0:
        t = dot(Q[:, 0], v)
        for i in range(j):
            if rep == 0:
                c[i] = t
            else:
                c[i] += t
            t2 = 0
            for rr in range(n):
                r = rr
${snake ? '                if i % 2 == 0:\n                    r = n - 1 - rr\n' : ''}                v[r] -= t * Q[r, i]
                if i < j - 1:
                    t2 += Q[r, i + 1] * v[r]
            t = t2
` + FIN6;
/** Block projections twice: the earlier columns in groups of g, each group measured and taken off in one walk. */
const blockTwice = (g) => `n = len(v)
for rep in range(2):
    for i0 in range(0, j, ${g}):
        i1 = min(i0 + ${g}, j)
        h[i0:i1] = 0
        for r in range(n):
            h[i0:i1] += v[r] * Q[r, i0:i1]
        for r in range(n):
            v[r] -= dot(Q[r, i0:i1], h[i0:i1])
        if rep == 0:
            c[i0:i1] = h[i0:i1]
        else:
            c[i0:i1] += h[i0:i1]
` + FIN6;

const sweepParams = () => [matrix('Q', 'in', ['n', 'k']), vector('v', 'inout', ['n']), vector('c', 'out', ['k']),
  vector('h', 'scratch', ['k']), vector('w', 'scratch', ['n']), scalar('j', 'in', 'int')];

let channelDecks = null;
export const channelByChannel = {
  id: 'channel-by-channel', chapter: 10, order: 6, title: 'CHANNEL BY CHANNEL', after: [4],
  brief: card({
    ret: `Write the new channel, made at right angles to the earlier columns of <code>Q</code> and of
length 1, into <code>v</code>, and set <code>c[0]</code>, &hellip;, <code>c[j]</code> so that the channel as
it came in equals Q[:, 0]&middot;c[0] + &hellip; + Q[:, j&minus;1]&middot;c[j&minus;1] + v&middot;c[j].`,
    budget: `Each deck (all k calls together) allows 4&middot;n&middot;k&sup2; +
100&middot;n&middot;k&middot;(k/2 + 3) + 1,000 cycles, so n = 128 with k = 16 is allowed 2,384,872 cycles.
${RUNS_ON}`,
    given: `A deck is a record of <code>k</code> channels (1 to 16), each a column of <code>n</code>
numbers (n from k to 128, the length of <code>v</code>; k is the length of <code>c</code>). Your
routine is called k times, once for each channel, with <code>j</code> = 0, 1, &hellip;, k&minus;1. On call j, the first j columns of <code>Q</code> (n by k) hold the columns your routine returned on
the earlier calls, and the rest are zeros; you may not change Q. <code>v</code> holds channel j: write the
new column over it. <code>c</code> may hold old numbers: write c[0] to c[j] (the rest is not read).
<code>h</code> (k numbers) and <code>w</code> (n numbers) are scratch space. The channels are
mixtures of k independent signals, some nearly parallel. Every number is at most 10 in size, and
every number other than zero is at least 0.000001 in size. On every record, the small hand-made ones included, the Bureau's own routine comes within half the
acceptance limit at 4 digits after every channel. ${DRUM}`,
    accept: `after each call j, with Q<sub>j</sub> the first j+1 columns returned and R<sub>j</sub> the
c's arranged as the columns of an upper triangle: max |Q<sub>j</sub>&#7488;Q<sub>j</sub> &minus; I| &le;
${TOL6} and max |A<sub>j</sub> &minus; Q<sub>j</sub>R<sub>j</sub>| &le; ${TOL6} &times; max |A<sub>j</sub>|,
where A<sub>j</sub> is the first j+1 channels; and each deck within its allowance.`,
    acceptPlain: `After every call, the columns returned so far must be at right angles and of length 1
to within ${TOL6} in every entry of Q&#7488;Q, and multiplying them by the c's must give back the
channels so far to within ${TOL6 * 100} % of their largest entry. Each deck must finish within its
allowance of cycles.`,
    from: 'Aeronautical Establishment, telemetry',
    body: `<p>The gauge records come off the tape one channel at a time. Each must be made at right
angles to those before it as it arrives; the earlier ones wait on the drum.</p>`,
    acceptedNote: `This is classical Gram&ndash;Schmidt done twice (CGS2): when the basis is stored by
rows it takes four walks over the basis instead of 2j. Twice is enough to keep the right angles
when the columns are clearly independent, as on these records; nearly dependent columns can need a
third pass. GMRES and block methods use CGS2.`,
  }),
  hints: [
    `<p>Run <em>well apart</em> (128 numbers, 16 channels) with Chapter 4's way of taking off one
earlier column at a time, and open the picture of the drum. Its table counts 30,720 fetches of
Q's 256 lines over the 16 calls, and its call counter shows that the last call alone fetched 4,336
lines, though Q and v together are only 272. Then run <em>nearly parallel</em> and open the picture of
QᵀQ &minus; I: it is dark along the last columns.</p>`,
    `<p>Taking off one earlier column at a time needs two walks down a column of Q for each: one to
measure how much of that column is in the channel, one to take it off. A walk down a column fetches
one line in every row and uses one number from it. And each measurement must wait until the column
before has been taken off.</p>`,
    `<p>In one walk along the rows of Q, measure how much of every earlier column is in the new
channel at once: h[:j] += v[r]&middot;Q[r, :j] for each row r. In a second walk, take all of them
off: v[r] &minus;= dot(Q[r, :j], h[:j]). At 4 digits, one round of the two walks leaves the new column leaning
when the channels are nearly parallel, so do both walks again on what is left, and add the second
measurements into c. On these records, twice is enough.</p>`,
  ],
  precision: P, features: ['vector'], library: [], dims: ['n', 'k'], exports: [],
  memory: sweepParams().slice(0, 5),
  routines: [{ name: 'extend', params: sweepParams(), starter: '' }],
  store: STORE, limits: { registers: REGISTERS },
  allowance: ({ n, k }) => 4 * n * k * k + 50 * n * k * k + 300 * n * k + 1000,
  tests(rng) {
    if (!channelDecks) {
      const d = (name, A, extra = {}) => ({ name, dims: { n: A.length, k: A[0].length }, inputs: { ...extra }, A });
      channelDecks = [
        d('two columns', [[1, 1], [1, 0], [0, 1]]),
        d('one column', [[3], [4]]),
        d('old numbers in c', [[2, 0], [0, 3], [1, 0]], { c: [9, 9] }),
        d('well apart', screenedChannels(rng.fork('a'), 128, 16, 3)),
        d('somewhat parallel', screenedChannels(rng.fork('b'), 128, 16, 30)),
        d('nearly parallel', screenedChannels(rng.fork('c'), 128, 16, 1000)),
        d('eight columns', screenedChannels(rng.fork('d'), 120, 8, 300)),
      ];
      for (let q = 0; q < 2; q++) {
        const n = rng.int(96, 128), k = rng.int(10, 16), kap = Math.round(10 ** rng.uniform(1, 3));
        channelDecks.push(d(`random, ${n} by ${k}`, screenedChannels(rng.fork(`r${q}`), n, k, kap)));
      }
    }
    return deepCopy(channelDecks);
  },
  *driver(ctx, test) {
    const { n, k } = test.dims, A = test.A.map((row) => row.slice());
    const Q = Array.from({ length: n }, () => new Array(k).fill(0)), R = Array.from({ length: k }, () => new Array(k).fill(0));
    let worst = 0, worstCall = 0;
    for (let j = 0; j < k; j++) {
      ctx.load('Q', Q.map((row) => row.slice()));
      ctx.load('v', A.map((row) => row[j]));
      const sent = ctx.read('v');                  // channel j as loaded (rounded), which the check measures against
      for (let i = 0; i < n; i++) A[i][j] = sent[i];
      yield* ctx.call('extend', ['Q', 'v', 'c', 'h', 'w', j]);
      const v = ctx.read('v'), c = ctx.read('c');
      for (let i = 0; i < n; i++) Q[i][j] = v[i];
      for (let i = 0; i <= j; i++) R[i][j] = c[i];
      const { error, gram } = prefixError(A, Q, R, j + 1);
      ctx.publish('gram', { calls: j + 1, cells: gram.map((row) => row.map((x) => (Number.isFinite(x) ? x : null))) });
      if (!Number.isFinite(error)) ctx.fail(`after call ${j} the columns so far are too large to measure`);
      if (error > worst) { worst = error; worstCall = j; }
    }
    return { worst, worstCall };
  },
  check(test, mem, info) {
    const res = info.result;
    if (!res) return { ok: false, label: LABEL6, message: 'the calls did not finish' };
    return verdict(res.worst, TOL6, LABEL6, `the worst was after call ${res.worstCall}`);
  },
  views: [
    storeView('The fast store, newest line first, and the fetches of each array. Each call is counted on its own.'),
    { kind: 'heat', title: 'QᵀQ − I', about: 'How far the columns returned so far are from being at right angles and of length 1: darker is further, on a log scale.',
      data(test, mem, info) {
        const g = info.published && info.published.gram;
        if (!g) return null;
        const stopped = info.status === 'faulted' || (info.fault != null);
        return { cells: g.cells, log: true, floor: 1e-6, caption: `${g.calls === 1 ? 'one column' : `${g.calls} columns`} returned${stopped ? ', stopped' : ''}` };
      } },
  ],
  par: { cycles: 6359773, size: 14, error: 0.2968 },
  rejects: [
    { label: 'writes the earlier basis', sources: { extend: `Q[0, 0] = Q[0, 0]\n` + FIN6 }, error: 'read-only' },
  ],
  solutions: {
    intended: { sources: { extend: SRC6.intended }, expect: 'pass' },
    naive: { sources: { extend: SRC6.naive }, expect: 'fail', failsOn: 'nearly parallel' },
    'one column at a time, twice': { sources: { extend: SRC6.mgsTwice }, expect: 'fail', failsOn: 'well apart' },
    'all columns at once, once': { sources: { extend: SRC6.cgsOnce }, expect: 'fail', failsOn: 'nearly parallel' },
    'one at a time, walks fused': { sources: { extend: mgsFused(1, false) }, expect: 'fail', failsOn: 'nearly parallel' },
    'one at a time, fused, alternating': { sources: { extend: mgsFused(1, true) }, expect: 'fail', failsOn: 'nearly parallel' },
    'one at a time twice, fused': { sources: { extend: mgsFused(2, false) }, expect: 'fail', failsOn: 'well apart' },
    'one at a time twice, fused, alternating': { sources: { extend: mgsFused(2, true) }, expect: 'fail', failsOn: 'well apart' },
    'writes only the measurements that are not zero': { sources: { extend: SRC6.intended.replace('            c[:j] = h[:j]\n', '            for i in range(j):\n                if h[i] != 0:\n                    c[i] = h[i]\n') }, expect: 'fail', failsOn: 'old numbers in c' },
    'returns a huge column once': { sources: { extend: SRC6.intended + `if j == 0:\n    v[0] = 1e200\n` }, expect: 'fail', failsOn: 'well apart' },
    'all at once twice, walks fused': { sources: { extend: SRC6.cgsFused }, expect: 'pass' },
    'all at once, again if the length fell': { sources: { extend: SRC6.cgsIfNeeded }, expect: 'pass' },
    'groups of 8, twice': { sources: { extend: blockTwice(8) }, expect: 'pass' },
    'groups of 4, twice': { sources: { extend: blockTwice(4) }, expect: 'pass' },
  },
};

export const jobs = [rowsOrColumns, turnTheTable, eightForecasts, productOfTables, theFrame, channelByChannel];

// The input family each card states: [largest dimension, smallest nonzero size, largest size].
export const family = {
  'rows-or-columns': [64, 0.01, 99.99],
  'turn-the-table': [64, 0.01, 99.99],
  'eight-forecasts': [24, 0.01, 9.99],
  'product-of-tables': [24, 0.01, 9.99],
  'the-frame': [32, 1e-4, 9.999],
  'channel-by-channel': [128, SMALLEST6, 10],
};
