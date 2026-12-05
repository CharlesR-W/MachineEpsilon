// Track 9 · Patterns (Mark III, 6 digits, vector unit). Matrices arrive as lists of their nonzero
// entries. Design: docs/expansion/track-09.md; departures from it are listed in the chapter's report
// and in the comments at each job.
import { ref } from '../engine/index.js';
import { card, round, verdict, vector, scalar, matrix, fmtMeasure } from './util.js';

const P = 6;
export const r6 = (x) => round(x, P);
const n0 = (x) => x.toLocaleString('en-US');

export const chapter = {
  id: 'ch9', number: 9, title: 'Patterns', machine: 'Mark III', precision: P, track: 'patterns', after: [2],
  intro: `<p>Every matrix in this track arrives as lists of its nonzero entries. For each row the
lists give the column and the number of every entry that is not zero; the zeros are not sent at all.
A matrix with 400 rows and 5 nonzero entries in a row is sent as about 2,000 numbers, where the whole
matrix would be 160,000.</p>
<p>Work on the integer lists (indices, counts, comparisons of whole numbers) costs no cycles. Only
arithmetic on real numbers does. Some jobs limit what is free in other ways: steps, or the room you
are given to store results.</p>
<p>The machine is the Mark III: 6 significant digits and the vector unit.</p>`,
};

// ============================================================================ shared helpers
// Exported for the chapter's tests. Dense matrices are number[][] (rows); lists are 0-based.

export const zeros = (n, m = n) => Array.from({ length: n }, () => new Array(m).fill(0));

/** Row lists of a dense matrix: { rowstart, col, val }. `lower`: only j <= i. `rng`: shuffle each row's order. */
export function toCSR(A, { lower = false, rng = null } = {}) {
  const rowstart = [0], col = [], val = [];
  A.forEach((row, i) => {
    const ks = [];
    row.forEach((v, j) => { if (v !== 0 && (!lower || j <= i)) ks.push(j); });
    if (rng) rng.shuffle(ks);
    for (const j of ks) { col.push(j); val.push(row[j]); }
    rowstart.push(col.length);
  });
  return { rowstart, col, val };
}

/** Dense n×n matrix from row lists (as loaded: numbers). */
export function fromCSR(rowstart, col, val, n = rowstart.length - 1) {
  const A = zeros(n);
  for (let i = 0; i < n; i++) for (let k = rowstart[i]; k < rowstart[i + 1]; k++) A[i][col[k]] += val[k];
  return A;
}

/** The nonzero pattern of a dense matrix as booleans. */
export const patternOf = (A) => A.map((row) => row.map((v) => v !== 0));

/** First column of each row with a nonzero entry at or left of the diagonal (i if none). */
export const firstCols = (A) => A.map((row, i) => { for (let j = 0; j < i; j++) if (row[j] !== 0) return j; return i; });
/** The envelope size: the sum over rows of (i − first column + 1). */
export const profile = (A) => firstCols(A).reduce((s, f, i) => s + i - f + 1, 0);

/** Neighbour lists of a symmetric pattern (off-diagonal entries). */
export const adjacency = (A) => A.map((row, i) => row.reduce((s, v, j) => { if (j !== i && v !== 0) s.push(j); return s; }, []));

/**
 * Symbolic elimination of a symmetric pattern in its own numbering: the pattern of the factor L
 * (lower, diagonal included) as booleans, and the number of off-diagonal entries per column.
 */
export function symbolicFactor(A) {
  const n = A.length, adj = adjacency(A).map((s) => new Set(s));
  const L = zeros(n).map((r) => r.map(() => false)), counts = new Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    L[k][k] = true;
    const later = [...adj[k]].filter((j) => j > k);
    counts[k] = later.length;
    for (const a of later) L[a][k] = true;
    for (const a of later) for (const b of later) if (a !== b) adj[a].add(b);
  }
  return { L, counts };
}

/** P·A·Pᵀ for a numbering p (p[r] = old index of the unknown numbered r). */
export const permute = (A, p) => p.map((oi) => p.map((oj) => A[oi][oj]));

/** A 5-point plate of `rows` × `cols` cells numbered row by row; cond(i, j, a, b) is the conductance between cells (i, j) and (a, b), and (i, j, i, j) to the edge. */
export function gridLaplacian(rows, cols, cond = () => 1) {
  const n = rows * cols, A = zeros(n), id = (i, j) => i * cols + j;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const k = id(i, j);
    for (const [di, dj] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const a = i + di, b = j + dj, out = a < 0 || b < 0 || a >= rows || b >= cols;
      const c = out ? cond(i, j, i, j) : cond(i, j, a, b);
      A[k][k] += c;
      if (!out) A[k][id(a, b)] = -c;
    }
  }
  return A;
}

/** Row by row: the largest |A[i, j]| / A[i, i] summed off the diagonal, inverted (≥ 1.01 means 1 % dominant). */
export function dominance(A) {
  let worst = Infinity;
  A.forEach((row, i) => {
    const off = row.reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0);
    worst = Math.min(worst, off === 0 ? Infinity : row[i] / off);
  });
  return worst;
}

/** Most nonzero entries in any row and in any column. */
export function degrees(A) {
  const n = A.length;
  let row = 0, colMax = 0;
  for (let i = 0; i < n; i++) row = Math.max(row, A[i].filter((v) => v !== 0).length);
  for (let j = 0; j < n; j++) { let c = 0; for (let i = 0; i < n; i++) if (A[i][j] !== 0) c++; colMax = Math.max(colMax, c); }
  return { row, col: colMax };
}

/** A random vector of 6-digit numbers in [−9, 9], none closer to zero than 0.01. */
export function rhs(rng, n, lo = -9, hi = 9) {
  return Array.from({ length: n }, () => { for (;;) { const v = r6(rng.uniform(lo, hi)); if (Math.abs(v) >= 0.01) return v; } });
}

/** A spy view of the deck's A, read from the loaded lists. */
const spyOfA = (title = 'Pattern of A', about = 'One dot for each entry of A that is listed.') => ({
  kind: 'spy', title, about,
  data(test, mem, info) {
    const { rowstart, col, val } = info.loaded;
    return { cells: fromCSR(rowstart, col, val) };
  },
});

/** Declarations shared by the list jobs. */
const LIST_PARAMS = () => [vector('rowstart', 'in', ['n+1'], 'int'), vector('col', 'in', ['nz'], 'int'), vector('val', 'in', ['nz'])];

/** The row lists of A in words, for the cards (no "as in LISTS": every card stands alone). */
const LISTS_GIVEN = `<code>rowstart</code>, <code>col</code> and <code>val</code> list the nonzero
entries of an <code>n</code> by <code>n</code> matrix A row by row. Row i's entries are val[k] for k
from rowstart[i] to rowstart[i + 1] &minus; 1, and val[k] is in column col[k]: A[i, col[k]] = val[k].
<code>rowstart</code> has n + 1 entries, with rowstart[0] = 0 and rowstart[n] = nz, the number of
entries listed (the length of <code>col</code> and <code>val</code>). Every other entry of A is
zero.`;

// ============================================================================ 9.1 LISTS

const LIST_TOL = 1e-3;
const LIST_LABEL = 'in the worst row, the difference from the exact product, as a fraction of the sum of the sizes of that row\'s products,';

/**
 * The LISTS / OTHER WAY check: each y[i] against row i of op(A) times x, relative to the sum of the
 * sizes of that row's products. A row whose products are all zero must give exactly 0.
 */
function productCheck(transpose) {
  return (test, mem, info) => {
    const { rowstart, col, val, x } = info.loaded, n = x.length;
    const exact = new Array(n).fill(0), scale = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let k = rowstart[i]; k < rowstart[i + 1]; k++) {
      const [r, c] = transpose ? [col[k], i] : [i, col[k]];
      const p = val[k] * x[c];
      exact[r] += p; scale[r] += Math.abs(p);
    }
    let worst = 0;
    for (let i = 0; i < n; i++) {
      const y = mem.y[i];
      if (scale[i] === 0) {
        if (y !== 0) {
          const what = transpose ? `column ${i} of A has no entries, or only products that are zero` : `row ${i} of A has no entries, or only products that are zero`;
          return { ok: false, label: LIST_LABEL, message: `${what}, so y[${i}] must be 0; it holds ${fmtMeasure(y, 6)}` };
        }
        continue;
      }
      const e = Math.abs(y - exact[i]) / scale[i];
      if (!(e <= worst)) worst = Number.isFinite(e) ? e : Infinity;
    }
    if (!Number.isFinite(worst)) return { ok: false, label: LIST_LABEL, message: 'y holds a number that is not finite' };
    return verdict(worst, LIST_TOL, LIST_LABEL);
  };
}

/** A random unsymmetric pattern: `per` entries a row on average, at most `cap` in any row and column. */
function randomLists(rng, n, per, { cap = 20, lo = 0.01, hi = 5, wide = false } = {}) {
  const A = zeros(n), rowCount = new Array(n).fill(0), colCount = new Array(n).fill(0);
  const value = () => {
    if (wide) return r6((rng.next() < 0.5 ? -1 : 1) * 10 ** rng.uniform(-6, 6));
    for (;;) { const v = r6(rng.uniform(-hi, hi)); if (Math.abs(v) >= lo) return v; }
  };
  const put = (i, j) => {
    if (A[i][j] !== 0 || rowCount[i] >= cap || colCount[j] >= cap) return;
    A[i][j] = value(); rowCount[i]++; colCount[j]++;
  };
  for (let i = 0; i < n; i++) {
    if (rng.next() < 0.8) put(i, i);
    if (i > 0 && rng.next() < 0.6) put(i, i - 1);          // a one-sided coupling: never mirrored
    const m = rng.int(Math.max(0, per - 2), per + 1);
    for (let t = 0; t < m; t++) put(i, rng.int(0, n - 1));
  }
  return A;
}

const LISTMUL = `for i in range(n):
    s = 0.0
    for k in range(rowstart[i], rowstart[i + 1]):
        s += val[k] * x[col[k]]
    y[i] = s
`;

export const lists = {
  id: 'lists', chapter: 9, order: 1, title: 'LISTS',
  brief: card({
    ret: `Set <code>y</code> = A&middot;x, where the matrix A is given as lists of its nonzero
entries.`,
    given: `${LISTS_GIVEN} The entries of a row may be listed in any column order, a row may have no
entries at all, and A need not be symmetric. n &le; 400, nz &le; 4,000, and no row and no column of A
has more than 20 nonzero entries. <code>x</code> has n numbers and is read only. Every nonzero number
in <code>val</code> and <code>x</code> is between 10<sup>&minus;6</sup> and 10<sup>6</sup> in size.
<code>y</code> has n entries and may hold old numbers when your routine starts: write every entry.`,
    accept: `|y[i] &minus; (A[i, 0]x[0] + &hellip; + A[i, n&minus;1]x[n&minus;1])| &le; 10<sup>&minus;3</sup>
&times; (|A[i, 0]x[0]| + &hellip; + |A[i, n&minus;1]x[n&minus;1]|) for every i; where that sum is 0,
y[i] must be 0`,
    acceptPlain: `Each y[i] must agree with row i of A times x to within 0.1 % of the sum of the sizes
of that row's products, and be exactly 0 for a row with no entries.`,
    note: `Once accepted, this routine is filed in the library as
<code>listmul(rowstart, col, val, x, y)</code>.`,
    from: 'Water Board, distribution mains',
    body: `<p>The Board's network has up to 400 junctions, and each junction is joined by a main to
only a few others, so most entries of A are zero. The Board punches one card for each nonzero entry,
with its row and column. It wants A&middot;x for many different x.</p>`,
    acceptedNote: `Filed in the library as <code>listmul(rowstart, col, val, x, y)</code>. Lists of
this kind are still the usual way to store a sparse matrix: compressed sparse rows.`,
  }),
  hints: [
    `<p>Run the deck <em>old numbers in y</em> (a 4 by 4 matrix whose row 2 has no entries, with
y holding 7 in every entry when your routine starts) and look at y in memory afterwards. Work out
row i of A times x by hand from the lists and compare it with y[i], row by row.</p>`,
    `<p>y is not cleared before your routine starts. A row with no entries has
rowstart[i] = rowstart[i + 1], so a loop over its entries runs zero times, but y[i] must still be set
(to 0). Adding products into y[i] keeps whatever y[i] held before.</p>`,
    `<p>For each row i, start a sum at 0, add val[k]&middot;x[col[k]] for k from rowstart[i] to
rowstart[i + 1] &minus; 1, then store the sum in y[i]. That costs 2 cycles for each listed
entry.</p>`,
  ],
  notes: {
    tips: [
      { id: 'old-y', on: 'checked', accepted: false, failedDeck: 'old numbers in y',
        html: `In <em>old numbers in y</em>, y holds 7 in every entry before your routine runs, and row
2 of A has no entries.` },
    ],
  },
  precision: P, features: ['vector'], library: [], dims: [],
  routines: [{ name: 'listmul', params: [...LIST_PARAMS(), vector('x', 'in'), vector('y', 'out')], starter: '' }],
  tests(rng) {
    const deck = (name, A, extra = {}) => {
      const c = toCSR(A, { rng }), n = A.length;
      return { name, dims: { n, nz: c.col.length }, inputs: { ...c, x: rhs(rng, n), ...extra } };
    };
    const decks = [
      deck('three by three', [[2, 0, 1], [0, 0, 0], [4, 5, 0]]),
      deck('old numbers in y', [[1.5, 0, -2, 0], [0, 3, 0, 0], [0, 0, 0, 0], [4, 0, 0, 1]], { y: [7, 7, 7, 7] }),
      deck('one entry', [[2.5]]),
      deck('random, n = 20', randomLists(rng, 20, 3)),
      deck('random, n = 60', randomLists(rng, 60, 3)),
      deck('sizes far apart', randomLists(rng, 30, 4, { wide: true })),
      deck('random, n = 200', randomLists(rng, 200, 4)),
      deck('random, n = 400', randomLists(rng, 400, 5)),
    ];
    // the widest x the card allows, on the deck whose entries are spread widest
    const wideDeck = decks.find((d) => d.name === 'sizes far apart');
    wideDeck.inputs.x = wideDeck.inputs.x.map((v) => r6(Math.sign(v) * 10 ** (Math.abs(v) / 9 * 12 - 6)));
    return decks;
  },
  check: productCheck(false),
  views: [spyOfA()],
  par: { cycles: 7592, size: 5, error: 0.00685 },
  reference: {
    listmul: `# Bureau standard routine: tests each entry for zero before multiplying
for i in range(n):
    s = 0.0
    for k in range(rowstart[i], rowstart[i + 1]):
        if val[k] != 0:
            s += val[k] * x[col[k]]
    y[i] = s
`,
  },
  solutions: {
    intended: { sources: { listmul: LISTMUL }, expect: 'pass' },
    naive: {
      sources: { listmul: `for i in range(n):\n    for k in range(rowstart[i], rowstart[i + 1]):\n        y[i] += val[k] * x[col[k]]\n` },
      expect: 'fail', failsOn: 'old numbers in y',
    },
    'skips empty rows': {
      sources: { listmul: `for i in range(n):\n    if rowstart[i + 1] > rowstart[i]:\n        s = 0.0\n        for k in range(rowstart[i], rowstart[i + 1]):\n            s += val[k] * x[col[k]]\n        y[i] = s\n` },
      expect: 'fail', failsOn: 'old numbers in y',
    },
    'clears y first': {
      sources: { listmul: `y[:] = 0\nfor i in range(n):\n    for k in range(rowstart[i], rowstart[i + 1]):\n        y[i] += val[k] * x[col[k]]\n` },
      expect: 'pass',
    },
  },
};

// ============================================================================ 9.2 OTHER WAY

const STEPS_PER = 20;
const OTHERMUL = `y[:] = 0
for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        y[col[k]] += val[k] * x[i]
`;
const GATHER_SEARCH = `for j in range(n):
    s = 0.0
    for i in range(n):
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] == j:
                s += val[k] * x[i]
    y[j] = s
`;

export const otherWay = {
  id: 'other-way', chapter: 9, order: 2, title: 'OTHER WAY',
  brief: card({
    ret: `Set <code>y</code> = A<sup>T</sup>&middot;x, that is
y[j] = A[0, j]x[0] + &hellip; + A[n&minus;1, j]x[n&minus;1] for every j, where A is given as lists of
its nonzero entries row by row.`,
    budget: `At most ${STEPS_PER}&middot;(n + nz) steps per deck (1,900 on <em>random, n = 20</em>, which
lists 75 entries). A step
is one statement executed; each loop test counts as one, and a slice or <code>dot</code> of k entries
as k more.`,
    given: `${LISTS_GIVEN} The entries of a row may be listed in any column order, and a row or a
column may have no entries. A is not symmetric: where A[i, j] is listed, A[j, i] is usually zero.
n &le; 400, nz &le; 4,000, and no row and no column of A has more than 20 nonzero entries.
<code>x</code> has n numbers and is read only. Every nonzero number in <code>val</code> and
<code>x</code> is between 10<sup>&minus;6</sup> and 10<sup>6</sup> in size. <code>y</code> has n
entries and may hold old numbers when your routine starts: write every entry.`,
    accept: `|y[j] &minus; (A[0, j]x[0] + &hellip; + A[n&minus;1, j]x[n&minus;1])| &le; 10<sup>&minus;3</sup>
&times; (|A[0, j]x[0]| + &hellip; + |A[n&minus;1, j]x[n&minus;1]|) for every j; where that sum is 0,
y[j] must be 0`,
    acceptPlain: `Each y[j] must agree with column j of A times x to within 0.1 % of the sum of the
sizes of that column's products, and be exactly 0 for a column with no entries.`,
    note: `Once accepted, this routine is filed in the library as
<code>othermul(rowstart, col, val, x, y)</code>.`,
    from: 'Water Board, distribution mains',
    body: `<p>The Board also needs the flows the other way round the network, which is the product
with A turned over (rows read as columns). Its cards are punched row by row and it will not punch a
second set. The machine is booked by the step for this work.</p>`,
    acceptedNote: `Filed in the library as <code>othermul(rowstart, col, val, x, y)</code>. Each
entry is sent to where it belongs (a scatter), so one pass over the lists does it.`,
  }),
  hints: [
    `<p>A routine that searches every list for the entries of column j, once for each j, passes the
small decks. On <em>random, n = 20</em> (20 rows, 75 entries) it stops at its limit of 1,900 steps.
Look at y in memory: only the first few entries were reached.</p>`,
    `<p>The search reads all nz listed entries once for every one of the n columns: n&middot;nz
reads, each taking two or three steps. That is 1,500 reads on <em>random, n = 20</em> and over
900,000 on <em>random, n = 400</em>. Yet each listed entry, when you read
it, already says which y it belongs to: entry k in row i is A[i, col[k]], so its product with x[i] is
part of y[col[k]].</p>`,
    `<p>Set every y[j] to 0. Then read the lists once, row by row: for each entry k of row i, add
val[k]&middot;x[i] into y[col[k]]. Each listed entry is read once, for about 2.5 steps.</p>`,
  ],
  notes: {
    tips: [
      { id: 'over-steps', on: 'fault', kind: 'step-cap',
        html: `This job allows ${STEPS_PER} steps for each row and each listed entry of A. A loop
that runs through all the lists once for every j uses about n&middot;nz.` },
      { id: 'product-not-turned', on: 'checked', accepted: false, failedDeck: 'three by three',
        source: 'x\\s*\\[\\s*col', html: `x[col[k]] is the product with A itself: row i of A times x.
Here y[j] needs column j of A, which is spread over many rows.` },
    ],
  },
  precision: P, features: ['vector'], library: [], dims: [],
  routines: [{ name: 'othermul', params: [...LIST_PARAMS(), vector('x', 'in'), vector('y', 'out')], starter: '' }],
  limits: { stepsStated: true },
  tests(rng) {
    const deck = (name, A, extra = {}) => {
      const c = toCSR(A, { rng }), n = A.length;
      return { name, dims: { n, nz: c.col.length }, inputs: { ...c, x: rhs(rng, n), ...extra }, stepCap: STEPS_PER * (n + c.col.length) };
    };
    const decks = [
      deck('three by three', [[2, 0, 1], [0, 0, 0], [4, 5, 0]]),
      deck('old numbers in y', [[1.5, 0, -2, 0], [0, 3, 0, 0], [0, 0, 0, 0], [4, 0, 0, 1]], { y: [7, 7, 7, 7] }),
      deck('random, n = 20', randomLists(rng, 20, 3)),
      deck('random, n = 60', randomLists(rng, 60, 3)),
      deck('sizes far apart', randomLists(rng, 30, 4, { wide: true })),
      deck('random, n = 200', randomLists(rng, 200, 4)),
      deck('random, n = 400', randomLists(rng, 400, 5)),
    ];
    return decks;
  },
  check: productCheck(true),
  views: [spyOfA()],
  par: { cycles: 7524, size: 4, error: 0.00742 },
  reference: {
    othermul: `# Bureau standard routine: tests each entry for zero before multiplying
y[:] = 0
for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        if val[k] != 0:
            y[col[k]] += val[k] * x[i]
`,
  },
  solutions: {
    intended: { sources: { othermul: OTHERMUL }, expect: 'pass' },
    naive: { sources: { othermul: GATHER_SEARCH }, expect: 'fail', failsOn: 'random, n = 20' },
    'the product with A': { sources: { othermul: LISTMUL }, expect: 'fail', failsOn: 'three by three' },
    'does not clear y': {
      sources: { othermul: `for i in range(n):\n    for k in range(rowstart[i], rowstart[i + 1]):\n        y[col[k]] += val[k] * x[i]\n` },
      expect: 'fail', failsOn: 'old numbers in y',
    },
    'clears y in a loop': {
      sources: { othermul: `for j in range(n):\n    y[j] = 0\nfor i in range(n):\n    xi = x[i]\n    for k in range(rowstart[i], rowstart[i + 1]):\n        y[col[k]] += val[k] * xi\n` },
      expect: 'pass',
    },
  },
};

// ============================================================================ 9.3 ENVELOPE

const ENV_TOL = 1e-2;
const ENV_FACTOR_TOL = 1e-2;
const ENV_LABEL = 'in the worst of the three solves, the residual as a fraction of |A|·|x| + |b|,';
const SMALL_CAP = 2000;

/**
 * Read row i of L through the card's layout: L[i, j] for iw[i] ≤ j ≤ i is w[jw[i] + j − iw[i]].
 * Returns null and a reason when iw, jw do not describe rows inside w.
 */
export function readLayout(w, iw, jw, n) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const f = iw[i], s = jw[i];
    if (!Number.isInteger(f) || f < 0 || f > i) return { reason: `iw[${i}] is ${f}; it must be a column from 0 to ${i}` };
    if (!Number.isInteger(s) || s < 0 || s + i - f + 1 > w.length) return { reason: `row ${i} of L would run from w[${s}] to w[${s + i - f}], outside w (w[0] to w[${w.length - 1}])` };
    rows.push({ f, s });
  }
  return { L: (i, j) => (j < rows[i].f || j > i ? 0 : w[rows[i].s + j - rows[i].f]), rows };
}

/**
 * The ENVELOPE factor check: max over j ≤ i in row i's stored span or A's pattern of
 * |(L·Lᵀ − A)[i, j]| / √(A[i, i]·A[j, j]).
 */
export function envFactorError(A, w, iw, jw) {
  const n = A.length, lay = readLayout(w, iw, jw, n);
  if (!lay.L) return { error: Infinity, reason: lay.reason };
  const { L, rows } = lay, firsts = firstCols(A);
  let worst = 0;
  for (let i = 0; i < n; i++) {
    for (let j = Math.min(rows[i].f, firsts[i]); j <= i; j++) {
      let t = 0;
      for (let k = Math.max(rows[i].f, rows[j].f); k <= j; k++) t += L(i, k) * L(j, k);
      const e = Math.abs(t - A[i][j]) / Math.sqrt(A[i][i] * A[j][j]);
      if (!(e <= worst)) worst = Number.isFinite(e) ? e : Infinity;
    }
  }
  return { error: worst };
}

const ENVFACTOR = `pos = 0
for i in range(n):
    f = i
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] < f:
            f = col[k]
    iw[i] = f
    jw[i] = pos
    w[pos:pos + i - f + 1] = 0
    pos = pos + i - f + 1
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] <= i:
            w[jw[i] + col[k] - f] = val[k]
for i in range(n):
    fi = iw[i]
    for j in range(fi, i):
        lo = max(fi, iw[j])
        s = w[jw[i] + j - fi]
        if lo < j:
            s -= dot(w[jw[i] + lo - fi:jw[i] + j - fi], w[jw[j] + lo - iw[j]:jw[j] + j - iw[j]])
        w[jw[i] + j - fi] = s / w[jw[j] + j - iw[j]]
    s = w[jw[i] + i - fi]
    if fi < i:
        s -= dot(w[jw[i]:jw[i] + i - fi], w[jw[i]:jw[i] + i - fi])
    w[jw[i] + i - fi] = sqrt(s)
`;
const ENVSOLVE = `for i in range(n):
    fi = iw[i]
    s = b[i]
    if fi < i:
        s -= dot(w[jw[i]:jw[i] + i - fi], x[fi:i])
    x[i] = s / w[jw[i] + i - fi]
for i in range(n - 1, -1, -1):
    fi = iw[i]
    x[i] = x[i] / w[jw[i] + i - fi]
    if fi < i:
        x[fi:i] = x[fi:i] - x[i] * w[jw[i]:jw[i] + i - fi]
`;
/** The whole lower triangle, packed row after row: iw[i] = 0. Fits the small decks only. */
const PACKFACTOR = `for i in range(n):
    iw[i] = 0
    jw[i] = i * (i + 1) // 2
w[0:n * (n + 1) // 2] = 0
for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] <= i:
            w[jw[i] + col[k]] = val[k]
for i in range(n):
    for j in range(i):
        s = w[jw[i] + j]
        if j > 0:
            s -= dot(w[jw[i]:jw[i] + j], w[jw[j]:jw[j] + j])
        w[jw[i] + j] = s / w[jw[j] + j]
    s = w[jw[i] + i]
    if i > 0:
        s -= dot(w[jw[i]:jw[i] + i], w[jw[i]:jw[i] + i])
    w[jw[i] + i] = sqrt(s)
`;
/** The dot product starts at row i's first column for both rows (a bug that "a long reach" catches). */
const ENVFACTOR_BADSTART = ENVFACTOR.replace('lo = max(fi, iw[j])', 'lo = fi');
/** Copy A's envelope into w and sweep (Gauss–Seidel) in envsolve: no factor. */
const COPY_ONLY = ENVFACTOR.split('for i in range(n):\n    fi = iw[i]')[0];
const GS_SOLVE = (stop) => `x[:] = 0
for sweep in range(500):
    e = 0.0
    big = 0.0
    for i in range(n):
        fi = iw[i]
        s = b[i]
        if fi < i:
            s -= dot(w[jw[i]:jw[i] + i - fi], x[fi:i])
        for k in range(i + 1, n):
            if iw[k] <= i:
                s -= w[jw[k] + i - iw[k]] * x[k]
        t = s / w[jw[i] + i - fi]
        e = max(e, abs(t - x[i]))
        big = max(big, abs(t))
        x[i] = t
    if e <= ${stop} * big:
        return
`;
/** The solve with Lᵀ as a gather: for x[i], search the later rows for column i. Passes (it is a storage job). */
const ENVSOLVE_GATHER = `for i in range(n):
    fi = iw[i]
    s = b[i]
    if fi < i:
        s -= dot(w[jw[i]:jw[i] + i - fi], x[fi:i])
    x[i] = s / w[jw[i] + i - fi]
for i in range(n - 1, -1, -1):
    s = x[i]
    for k in range(i + 1, n):
        if iw[k] <= i:
            s -= w[jw[k] + i - iw[k]] * x[k]
    x[i] = s / w[jw[i] + i - iw[i]]
`;

/** A symmetric matrix with a ragged envelope: row i reaches back up to `maxReach` columns; 5–50 % dominant. */
function raggedSPD(rng, n, maxReach, zeroInside = 0.3) {
  const A = zeros(n);
  for (let i = 1; i < n; i++) {
    const f = Math.max(0, i - rng.int(0, maxReach));
    for (let j = f; j < i; j++) {
      if (j === f || rng.next() > zeroInside) {
        let v; do { v = r6(rng.uniform(-2, 2)); } while (Math.abs(v) < 0.01);
        A[i][j] = A[j][i] = v;
      }
    }
  }
  for (let i = 0; i < n; i++) A[i][i] = r6(A[i].reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0) * rng.uniform(1.05, 1.5) + 0.1);
  return A;
}

/** A leaking plate: conductances 1 and 4, every diagonal entry raised by 1 %. */
export function leakingPlate(rows, cols) {
  return gridLaplacian(rows, cols, (i, j, a, b) => 1 + 3 * ((i + j + a + b) % 3 === 0))
    .map((r, i) => r.map((v, j) => r6(i === j ? 1.01 * v : v)));
}

function envCheck(test, mem, info) {
  const { rowstart, col, val } = info.loaded, n = rowstart.length - 1;
  const A = fromCSR(rowstart, col, val, n);
  const fe = envFactorError(A, mem.w, mem.iw, mem.jw);
  if (fe.reason) return { ok: false, label: ENV_LABEL, message: `w does not hold L as the card lays it out: ${fe.reason}` };
  if (!(fe.error <= ENV_FACTOR_TOL)) {
    return { ok: false, label: ENV_LABEL, message: `w does not hold the factor: an entry of L·Lᵀ − A reaches ${fmtMeasure(fe.error)} of the diagonal (at most 0.01 is allowed)` };
  }
  const xs = info.result || [];
  if (xs.length !== test.B.length) return { ok: false, label: ENV_LABEL, message: 'envsolve did not finish all three solves' };
  let worst = 0;
  test.B.forEach((b, k) => { worst = Math.max(worst, ref.scaledResidual(A, xs[k], b)); });
  return verdict(worst, ENV_TOL, ENV_LABEL);
}

export const envelope = {
  id: 'envelope', chapter: 9, order: 3, title: 'ENVELOPE',
  brief: card({
    ret: `Write <code>envfactor</code> to store in <code>w</code>, as laid out below, the lower
triangular L with positive diagonal and L&middot;L<sup>T</sup> = A; and <code>envsolve</code> to set
<code>x</code> so that A&middot;x = b, using only what <code>envfactor</code> stored.`,
    budget: `Each deck has its own cycle limit, shown with the deck: 2,000 on the decks with
n &le; 10, and ${n0(68700)} on <em>plate 10 × 12</em>. The limit covers one
<code>envfactor</code> and three <code>envsolve</code>.`,
    given: `${LISTS_GIVEN} A is symmetric (both A[i, j] and A[j, i] are listed), n &le; 400, the
entries of a row are listed in any column order, and every row is dominated by its diagonal by at
least 1 %: A[i, i] &ge; 1.01 &times; (the sum of the other |A[i, j]| in row i). Every nonzero number
is between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size.
The layout of L in <code>w</code>: <code>iw[i]</code> is the first column of row i that you store and
<code>jw[i]</code> is where it starts in w, so row i occupies w[jw[i]] to w[jw[i] + i &minus; iw[i]]:
L[i, iw[i]] first, L[i, i] last. Entries of row i left of column iw[i] count as zero.
<code>w</code> has ns places, at most 20,000. On the decks with n &le; 10, ns = n(n + 1)/2, room for
the whole lower triangle; on the larger decks ns is smaller than that (${n0(1547)} on
<em>plate 10 × 12</em>, where the triangle has ${n0(7260)}).
<code>w</code>, <code>iw</code> and <code>jw</code> start at zero. <code>envsolve</code> may read
<code>w</code>, <code>iw</code>, <code>jw</code> and <code>b</code> but change none of them; it is
called three times after one <code>envfactor</code>, with three different b, and x may hold the
previous answer when it starts.`,
    accept: `max |(L&middot;L<sup>T</sup> &minus; A)[i, j]| / &radic;(A[i, i]&middot;A[j, j]) &le; 10<sup>&minus;2</sup>
over the stored rows and A's entries, with L read from w as laid out above; and for each of the
three solves |b &minus; A&middot;x|<sub>max</sub> / (|A|<sub>&infin;</sub>&middot;|x|<sub>max</sub> + |b|<sub>max</sub>) &le; 10<sup>&minus;2</sup>`,
    acceptPlain: `w must hold L with L&middot;L<sup>T</sup> equal to A to within 1 % of the diagonal,
and each solve's residual must be within 1 % of the size of A&middot;x plus b.`,
    note: `Once accepted, these routines are filed in the library as
<code>envfactor(rowstart, col, val, w, iw, jw)</code> and <code>envsolve(w, iw, jw, b, x)</code>.`,
    from: 'Gas Board, heated floor slabs',
    body: `<p>Each slab is divided into cells, and each cell's temperature depends on its neighbours',
so A is symmetric and most of its entries are zero. The Board solves the same slab for three loadings
at a time and has only a short stretch of drum for the factor.</p>`,
    acceptedNote: `Filed in the library as <code>envfactor(rowstart, col, val, w, iw, jw)</code> and
<code>envsolve(w, iw, jw, b, x)</code>. Keeping each row of the factor from its first nonzero entry
is called envelope, profile or skyline storage.`,
  }),
  hints: [
    `<p>Store the whole lower triangle (iw[i] = 0 for every row) and <em>plate 10 × 12</em>
stops with an index out of range for w: w has ${n0(1547)} places and the triangle needs
${n0(7260)}. Look at the picture "Pattern of A": in every row, the nonzero entries lie within
12 columns of the diagonal. After a run that finishes, the picture "Your factor L" shows where L is
not zero.</p>`,
    `<p>Row i of L is worked out from the left: L[i, j] = (A[i, j] &minus; the sum of
L[i, k]&middot;L[j, k] for k &lt; j) / L[j, j]. Where A[i, j] is zero and every L[i, k] to its left is
zero, L[i, j] comes out zero. So in each row, L is zero to the left of A's first nonzero entry, and
only the span from there to the diagonal needs room.</p>`,
    `<p>In <code>envfactor</code>: set iw[i] to the first column with a nonzero entry in row i of A,
put the rows end to end in w (jw[0] = 0 and jw[i + 1] = jw[i] + i &minus; iw[i] + 1), copy row i's
entries at or left of the diagonal into place and set the rest of its span to 0. Then for each row i,
for j from iw[i] to i &minus; 1, set L[i, j] = (A[i, j] &minus; the sum of L[i, k]&middot;L[j, k] over
k from max(iw[i], iw[j]) to j &minus; 1) / L[j, j], and then L[i, i] = sqrt(A[i, i] &minus; the sum of
L[i, k]<sup>2</sup>). The products start at max(iw[i], iw[j]) because row j is not stored to the left of
iw[j]. In <code>envsolve</code>: go down solving L&middot;y = b, then go up solving
L<sup>T</sup>&middot;x = y. Row i of L is column i of L<sup>T</sup>: once x[i] is known, subtract
x[i]&middot;L[i, k] from the right-hand side of each earlier unknown k in row i's span.</p>`,
  ],
  notes: {
    tips: [
      { id: 'w-range', on: 'fault', kind: 'index',
        html: `w is shorter than the whole lower triangle on the larger decks. The length of w is
<code>ns</code> in the line above the program.` },
      { id: 'negative-root', on: 'fault', kind: 'sqrt-negative',
        html: `Every A in this job is positive definite, so each L[i, i]<sup>2</sup> comes out
positive when the products are summed over the right range of k.` },
    ],
  },
  precision: P, features: ['vector'], library: [], dims: [],
  routines: [
    { name: 'envfactor', params: [...LIST_PARAMS(), vector('w', 'scratch', ['ns']), vector('iw', 'scratch', ['n'], 'int'), vector('jw', 'scratch', ['n'], 'int')], starter: '' },
    { name: 'envsolve', params: [vector('w', 'in', ['ns']), vector('iw', 'in', ['n'], 'int'), vector('jw', 'in', ['n'], 'int'), vector('b', 'in'), vector('x', 'out')], starter: '' },
  ],
  memory: [
    ...LIST_PARAMS(), vector('w', 'scratch', ['ns']), vector('iw', 'scratch', ['n'], 'int'), vector('jw', 'scratch', ['n'], 'int'),
    vector('b', 'inout'), vector('x', 'inout'),
  ],
  *driver(ctx, test) {
    yield* ctx.call('envfactor');
    const xs = [];
    for (const b of test.B) {
      ctx.load('b', b);
      yield* ctx.call('envsolve');
      xs.push(ctx.read('x'));
    }
    return xs;
  },
  limits: { cyclesStated: true, stepsPerTest: 2e7 },
  tests(rng) {
    const deck = (name, A, { ns = null, cap = SMALL_CAP } = {}) => {
      const c = toCSR(A, { rng }), n = A.length, B = [0, 1, 2].map(() => rhs(rng, n));
      return { name, dims: { n, nz: c.col.length, ns: ns ?? (profile(A) + n) }, inputs: { ...c, x: new Array(n).fill(9) }, B, cycleCap: cap };
    };
    const packed = (n) => (n * (n + 1)) / 2;
    return [
      deck('three by three', [[4, 2, 0], [2, 5, 1], [0, 1, 3]], { ns: packed(3) }),
      deck('a long reach', [[4, 0, 0, 1], [0, 4, 0, 0], [0, 0, 4, 1], [1, 0, 1, 4]], { ns: packed(4) }),
      deck('one unknown', [[2.5]], { ns: 1 }),
      deck('ragged, n = 10', raggedSPD(rng, 10, 6), { ns: packed(10) }),
      deck('plate 10 × 12', leakingPlate(10, 12), { cap: 68700 }),
      deck('ragged, n = 60', raggedSPD(rng, 60, 12), { cap: 16100 }),
      deck('ragged, n = 150', raggedSPD(rng, 150, 25), { cap: 108400 }),
    ];
  },
  check: envCheck,
  views: [
    spyOfA(),
    { kind: 'spy', title: 'Your factor L', about: 'L as read from w through iw and jw. Entries where A is zero are drawn in the warning colour; cells outside the stored rows are hatched.',
      data(test, mem, info) {
        const { rowstart, col, val } = info.loaded, n = rowstart.length - 1;
        const lay = readLayout(mem.w, mem.iw, mem.jw, n);
        if (!lay.L) return null;
        const A = fromCSR(rowstart, col, val, n);
        const cells = zeros(n).map((r, i) => r.map((_, j) => (j > i ? 0 : j < lay.rows[i].f ? null : lay.L(i, j))));
        return { cells, base: A.map((r, i) => r.map((v, j) => j <= i && v !== 0)), caption: `w has ${n0(mem.w.length)} places` };
      } },
  ],
  par: { cycles: 116894, size: 36, error: 0.000267 },
  reference: {
    envfactor: `# Bureau standard routine: tests each product for zero before subtracting it
pos = 0
for i in range(n):
    f = i
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] < f:
            f = col[k]
    iw[i] = f
    jw[i] = pos
    w[pos:pos + i - f + 1] = 0
    pos = pos + i - f + 1
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] <= i:
            w[jw[i] + col[k] - f] = val[k]
for i in range(n):
    fi = iw[i]
    for j in range(fi, i + 1):
        s = w[jw[i] + j - fi]
        for k in range(max(fi, iw[j]), j):
            if w[jw[i] + k - fi] != 0:
                s -= w[jw[i] + k - fi] * w[jw[j] + k - iw[j]]
        if j < i:
            w[jw[i] + j - fi] = s / w[jw[j] + j - iw[j]]
        else:
            w[jw[i] + i - fi] = sqrt(s)
`,
    envsolve: `# Bureau standard routine: tests each entry of L for zero before using it
for i in range(n):
    s = b[i]
    for k in range(iw[i], i):
        if w[jw[i] + k - iw[i]] != 0:
            s -= w[jw[i] + k - iw[i]] * x[k]
    x[i] = s / w[jw[i] + i - iw[i]]
for i in range(n - 1, -1, -1):
    x[i] = x[i] / w[jw[i] + i - iw[i]]
    for k in range(iw[i], i):
        if w[jw[i] + k - iw[i]] != 0:
            x[k] -= x[i] * w[jw[i] + k - iw[i]]
`,
  },
  solutions: {
    intended: { sources: { envfactor: ENVFACTOR, envsolve: ENVSOLVE }, expect: 'pass' },
    naive: { sources: { envfactor: PACKFACTOR, envsolve: ENVSOLVE }, expect: 'fail', failsOn: 'plate 10 × 12' },
    'products from row i\'s first column': { sources: { envfactor: ENVFACTOR_BADSTART, envsolve: ENVSOLVE }, expect: 'fail', failsOn: 'a long reach' },
    'copy A, sweep in the solve': { sources: { envfactor: COPY_ONLY, envsolve: GS_SOLVE('0.03') }, expect: 'fail', failsOn: 'three by three' },
    'solve with Lt as a search': { sources: { envfactor: ENVFACTOR, envsolve: ENVSOLVE_GATHER }, expect: 'pass' },
  },
};

// ============================================================================ SECTION B: 9.4 RENUMBER, 9.5 FEWEST NEW ENTRIES
const SECTION_B = [];
const FAMILY_B = {};
// ============================================================================ end of SECTION B

// ============================================================================ SECTION C: 9.6 WEAK LINKS
const SECTION_C = [];
const FAMILY_C = {};
// ============================================================================ end of SECTION C

// ============================================================================ SECTION D: 9.7 HELPER, 9.8 PARTIAL FACTOR, 9.9 BREAKDOWN
// The second ladder (design §2.7–2.9). Chapter 6's conjugate directions are assumed (`after: [6]`).
// HELPER hands over a partial factor L (L·Lᵀ = A on A's pattern) through the native `helper`;
// PARTIAL FACTOR builds L; BREAKDOWN gives trusses on which L does not exist until the diagonal is
// made heavier. Departures from the design are listed in the comments at each job.
import { fp as fpSecD, makeRng as makeRngSecD } from '../engine/index.js';

/** The lower half of a symmetric pattern as lists, columns increasing (so the diagonal is last). */
export function lowerListsSecD(A) {
  const lstart = [0], lcol = [];
  A.forEach((row, i) => { for (let j = 0; j <= i; j++) if (row[j] !== 0 || j === i) lcol.push(j); lstart.push(lcol.length); });
  return { lstart, lcol };
}

/**
 * PARTIAL FACTOR's program in the machine's 6-digit arithmetic: L on the lists lstart, lcol with
 * (L·Lᵀ)[i, j] = A[i, j] there, after A[i, i] is multiplied by (1 + c). Each product is subtracted
 * in increasing column order, as the merge does. Returns lval (numbers), or null at a pivot ≤ 0.
 */
export function machinePartialSecD(A, lstart, lcol, c = 0) {
  const R = (x) => fpSecD.fromValue(x, P), L = new Array(lcol.length), n = A.length;
  for (let i = 0; i < n; i++) {
    for (let t = lstart[i]; t < lstart[i + 1]; t++) {
      const j = lcol[t];
      let s = R(A[i][j]);
      if (j === i) s = fpSecD.add(s, fpSecD.mul(R(c), s, P), P);
      let u = lstart[i], v = lstart[j];
      while (u < t && v < lstart[j + 1] - 1) {
        if (lcol[u] === lcol[v]) { s = fpSecD.sub(s, fpSecD.mul(L[u], L[v], P), P); u++; v++; } else if (lcol[u] < lcol[v]) u++; else v++;
      }
      if (j === i) {
        if (s.m <= 0) return null;
        L[t] = fpSecD.sqrt(s, P);
      } else L[t] = fpSecD.div(s, L[lstart[j + 1] - 1], P);
    }
  }
  return L.map((x) => fpSecD.toNumber(x));
}

/** Dense L (number[][]) from its row lists. */
function denseLowerSecD(lstart, lcol, lval, n) {
  const L = zeros(n);
  for (let i = 0; i < n; i++) for (let t = lstart[i]; t < lstart[i + 1]; t++) L[i][lcol[t]] = lval[t];
  return L;
}

/** max over the listed (i, j) of |(L·Lᵀ − A)[i, j]| / √(A[i, i]·A[j, j]); A dense, L as lists. */
export function patternErrorSecD(A, lstart, lcol, lval) {
  const n = A.length, rows = [];
  for (let i = 0; i < n; i++) { const m = new Map(); for (let t = lstart[i]; t < lstart[i + 1]; t++) m.set(lcol[t], lval[t]); rows.push(m); }
  let worst = 0;
  for (let i = 0; i < n; i++) {
    for (const j of rows[i].keys()) {
      let s = 0;
      for (const [k, v] of rows[i]) { const w = rows[j].get(k); if (w !== undefined && k <= j) s += v * w; }
      const e = Math.abs(s - A[i][j]) / Math.sqrt(A[i][i] * A[j][j]);
      if (!(e <= worst)) worst = Number.isFinite(e) ? e : Infinity;
    }
  }
  return worst;
}

/**
 * The native helper(lstart, lcol, lval, r, z): z = (L·Lᵀ)⁻¹·r by one pass down L (each row gathers
 * the z already found) and one pass up (each row scatters its z into the earlier ones), in the
 * machine's arithmetic and in exactly the order of HELPER_PROGRAM below, shadows alongside.
 * Cost 4·(nl − n) + 8·n. Built once here and installed in HELPER and BREAKDOWN.
 */
export const HELPER_PROGRAM = `for i in range(n):
    s = r[i]
    for k in range(lstart[i], lstart[i + 1] - 1):
        s -= lval[k] * z[lcol[k]]
    z[i] = s / lval[lstart[i + 1] - 1]
for i in range(n - 1, -1, -1):
    z[i] = z[i] / lval[lstart[i + 1] - 1]
    for k in range(lstart[i], lstart[i + 1] - 1):
        z[lcol[k]] -= lval[k] * z[i]
`;
const helperCost = ({ n, nl }) => 4 * (nl - n) + 8 * n;
function makeHelperNative() {
  return {
    params: [vector('lstart', 'in', ['n+1'], 'int'), vector('lcol', 'in', ['nl'], 'int'), vector('lval', 'in', ['nl']), vector('r', 'in'), vector('z', 'out')],
    cost(io) {
      const { lstart, lcol, r } = io.args, n = r.length, nl = lcol.length;
      if (io.overlaps('r', 'z')) io.fault(`${io.name}: r and z must be different vectors`);
      for (let i = 0; i < n; i++) {
        const a = lstart.get(i), b = lstart.get(i + 1);
        if (a < 0 || b > nl || b <= a) io.fault(`${io.name}: row ${i} of L runs from lval[${a}] to lval[${b - 1}]; each row must hold at least its diagonal entry, inside lval (lval[0] to lval[${nl - 1}])`, 'index');
        for (let k = a; k < b; k++) {
          const c = lcol.get(k);
          if (c < 0 || c >= n) io.fault(`${io.name}: lcol[${k}] is ${c}; a column must be from 0 to ${n - 1}`, 'index');
        }
      }
      return helperCost(io.dims);
    },
    run(io) {
      const { lstart, lcol, lval, r, z } = io.args, n = r.length, p = io.p, F = fpSecD;
      const real = (arr, k) => { const x = F.fromValue(arr.get(k), p); x.s = arr.shadow(k); return x; };
      const st = Array.from({ length: n + 1 }, (_, i) => lstart.get(i));
      const lc = Array.from({ length: lcol.length }, (_, k) => lcol.get(k));
      const lv = Array.from({ length: lval.length }, (_, k) => real(lval, k));
      const zz = Array.from({ length: n }, (_, i) => real(z, i));
      let at = '';
      try {
        for (let i = 0; i < n; i++) {
          let s = real(r, i);
          for (let k = st[i]; k < st[i + 1] - 1; k++) s = F.sub(s, F.mul(lv[k], zz[lc[k]], p), p);
          at = ` (L[${i}, ${i}] is ${F.toText(lv[st[i + 1] - 1])}, in the pass down)`;
          zz[i] = F.div(s, lv[st[i + 1] - 1], p);
        }
        for (let i = n - 1; i >= 0; i--) {
          at = ` (L[${i}, ${i}] is ${F.toText(lv[st[i + 1] - 1])}, in the pass up)`;
          zz[i] = F.div(zz[i], lv[st[i + 1] - 1], p);
          at = '';
          for (let k = st[i]; k < st[i + 1] - 1; k++) zz[lc[k]] = F.sub(zz[lc[k]], F.mul(lv[k], zz[i], p), p);
        }
      } catch (e) {
        if (e instanceof F.MachineFault) io.fault(`${io.name}: ${e.message}${e.kind === 'divide-by-zero' ? at : ''}`, e.kind);
        throw e;
      }
      zz.forEach((x, i) => z.set(i, F.toNumber(x), x.s));
    },
  };
}

const HELPER_COST_TEXT = `It costs 4&middot;(nl &minus; n) + 8&middot;n cycles: a multiplication and a
subtraction for each entry of L off the diagonal and a division for each row, once on the way down and
once on the way up.`;

/** A plate of rows × cols cells: conductance (cell(i, j) + cell(a, b))/2 between neighbours, cell(i, j) to the edge. */
const conductionPlateSecD = (rows, cols, cell) =>
  gridLaplacian(rows, cols, (i, j, a, b) => (a === i && b === j ? cell(i, j) : (cell(i, j) + cell(a, b)) / 2)).map((r) => r.map(r6));

/** ‖v‖₂ without overflow. */
const norm2SecD = (v) => ref.norm2(v);

/** b − A·x from the lists, in float64. */
function listResidualSecD(rowstart, col, val, x, b) {
  return b.map((bi, i) => { let s = bi; for (let k = rowstart[i]; k < rowstart[i + 1]; k++) s -= val[k] * x[col[k]]; return s; });
}

/** Declarations of L's lists (the pattern, and the numbers). */
const L_PATTERN_SECD = () => [vector('lstart', 'in', ['n+1'], 'int'), vector('lcol', 'in', ['nl'], 'int')];

/** L's lists in words, for the cards. */
const L_GIVEN_SECD = `<code>lstart</code>, <code>lcol</code> and <code>lval</code> list a lower triangular
matrix L in the same way, row by row: row i's entries are lval[k] for k from lstart[i] to
lstart[i + 1] &minus; 1, in column lcol[k]. In each row the columns increase, so the last entry of row i
is L[i, i]. L has nl entries: one wherever the lower half of A (the entries A[i, j] with j &le; i) has
one, and nowhere else.`;

// ============================================================================ 9.7 HELPER

const HELP_TOL = 1e-3;
const HELP_PER = 1200;
const HELP_LABEL = 'the length of b − A·x, in % of the length of b,';

/** Conjugate directions steered by the helper (design §2.7, 0-based). */
const HELPSOLVE_SECD = `x[:] = 0
r[:] = b
bb = dot(b, b)
helper(lstart, lcol, lval, r, z)
p[:] = z
rz = dot(r, z)
for it in range(2000):
    if dot(r, r) <= 1e-8 * bb:
        return
    listmul(rowstart, col, val, p, w)
    alpha = rz / dot(p, w)
    x[:] = x + alpha * p
    r[:] = r - alpha * w
    helper(lstart, lcol, lval, r, z)
    rn = dot(r, z)
    p[:] = z + (rn / rz) * p
    rz = rn
`;
/** Chapter 6's conjugate directions, written with listmul (no helper). */
const PLAIN_CD_SECD = (stop = '1e-8') => `x[:] = 0
r[:] = b
bb = dot(b, b)
p[:] = r
rr = bb
for it in range(4000):
    if rr <= ${stop} * bb:
        return
    listmul(rowstart, col, val, p, w)
    alpha = rr / dot(p, w)
    x[:] = x + alpha * p
    r[:] = r - alpha * w
    rn = dot(r, r)
    p[:] = r + (rn / rr) * p
    rr = rn
`;
/** The helper used as the solver: x ← x + (L·Lᵀ)⁻¹(b − A·x), with the true residual each time. */
const CORRECTIONS_SECD = (stop = '1e-6') => `x[:] = 0
bb = dot(b, b)
for it in range(4000):
    listmul(rowstart, col, val, x, w)
    r[:] = b - w
    if dot(r, r) <= ${stop} * bb:
        return
    helper(lstart, lcol, lval, r, z)
    x[:] = x + z
`;
/** Conjugate directions steered by the diagonal of A (each z[i] = r[i] / A[i, i]). */
const DIAGONAL_CD_SECD = (stop = '1e-8') => HELPSOLVE_SECD.replace('1e-8', stop).replaceAll('helper(lstart, lcol, lval, r, z)', 'XX')
  .replace('\nXX\n', `\nfor i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] == i:
            z[i] = r[i] / val[k]
`).replace('\n    XX\n', `\n    for i in range(n):
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] == i:
                z[i] = r[i] / val[k]
`);

function helperDecks(rng) {
  const deck = (name, A, extra = {}) => {
    const n = A.length, c = toCSR(A, { rng }), { lstart, lcol } = lowerListsSecD(A), lval = machinePartialSecD(A, lstart, lcol);
    return { name, dims: { n, nz: c.col.length, nl: lcol.length }, inputs: { ...c, lstart, lcol, lval, b: rhs(rng, n), ...extra }, cycleCap: HELP_PER * n };
  };
  const patch = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => r6(10 ** rng.uniform(-1, 1))));
  return [
    deck('plate 3 × 3, old x', conductionPlateSecD(3, 3, () => 1), { x: new Array(9).fill(9) }),
    deck('even plate 12 × 12', conductionPlateSecD(12, 12, () => 1)),
    deck('copper inlay 16 × 16', conductionPlateSecD(16, 16, (i, j) => (i >= 5 && i < 11 && j >= 5 && j < 11 ? 100 : 1))),
    deck('patchwork 16 × 16', conductionPlateSecD(16, 16, (i, j) => patch[i][j])),
    deck('long strip 8 × 40', conductionPlateSecD(8, 40, () => 1)),
    deck('layers 20 × 20', conductionPlateSecD(20, 20, (i) => (i % 4 < 2 ? 1 : 30))),
  ];
}

function helperCheck(test, mem, info) {
  const { rowstart, col, val, b } = info.loaded;
  if (!mem.x.every(Number.isFinite)) return { ok: false, label: HELP_LABEL, message: 'x holds a number that is not finite' };
  return verdict(norm2SecD(listResidualSecD(rowstart, col, val, mem.x, b)) / norm2SecD(b), HELP_TOL, HELP_LABEL, '', { percent: true });
}

export const helperSolve = {
  id: 'helper-solve', chapter: 9, order: 7, title: 'HELPER', after: [6],
  brief: card({
    ret: `Solve A&middot;x = b for <code>x</code>, where A is given as lists of its nonzero entries and
the only room you have is four spare vectors.`,
    budget: `At most ${n0(HELP_PER)}&middot;n cycles on each deck, shown with the deck
(${n0(HELP_PER * 144)} on <em>even plate 12 × 12</em>, where n = 144).`,
    given: `${LISTS_GIVEN} A is the matrix of a plate of cells numbered row by row: A[i, i] is the sum
of the conductances from cell i to its neighbours and to the edge, and A[i, j] = &minus;(the
conductance between cells i and j) for neighbouring cells. Conductances are between 0.1 and 100,
n &le; 400, and a row of A has at most 5 entries. A is symmetric and positive definite, and its largest
eigenvalue is at most 11,000 times its smallest. ${L_GIVEN_SECD} L is the Bureau's partial factor of A: its
diagonal is positive, and (L&middot;L<sup>T</sup>)[i, j] = A[i, j] wherever L has an entry (to 6 digits).
<code>b</code> has n numbers, each between 0.01 and 9 in size. <code>x</code> may hold old numbers
when your routine starts: write every entry. <code>r</code>, <code>p</code>, <code>w</code> and
<code>z</code> are spare vectors of n entries, and there is no other room.`,
    accept: `|b &minus; A&middot;x| &le; 10<sup>&minus;3</sup> &times; |b|, where |v| is the square
root of the sum of the squares of the entries of v`,
    acceptPlain: `The residual b &minus; A&middot;x must be no longer than 0.1 % of b.`,
    note: `You may call <code>listmul(rowstart, col, val, x, y)</code> (LISTS: y = A&middot;x) and the
Bureau's <code>helper(lstart, lcol, lval, r, z)</code>, which sets z to the solution of
L&middot;L<sup>T</sup>&middot;z = r. ${HELPER_COST_TEXT} r and z must be different vectors. Once
accepted, this routine is filed in the library as
<code>helpsolve(rowstart, col, val, lstart, lcol, lval, b, x, r, p, w, z)</code>.`,
    from: 'Gas Board, heated floor slabs (larger slabs)',
    body: `<p>The Board now sends slabs of up to 400 cells, some with copper strips laid in them. The
drum holds the lists and four working vectors and nothing more, so no factor of A can be kept. The
Bureau has worked out a partial factor for each slab and lends the routine that solves with it.</p>`,
    acceptedNote: `Filed in the library as
<code>helpsolve(rowstart, col, val, lstart, lcol, lval, b, x, r, p, w, z)</code>. Steering conjugate
directions with an approximate solve is called preconditioning; L here is the incomplete factor
IC(0), and the method is the preconditioned conjugate gradient method.`,
  }),
  hints: [
    `<p>Chapter 6's conjugate directions (CONJUGATE), with <code>listmul</code> for A&middot;p, pass
<em>even plate 12 × 12</em> but stop over the cycle limit on <em>copper inlay 16 × 16</em> (a plate
of 16 by 16 cells with conductance 1, and a 6 by 6 patch of conductance 100 in the middle). In the 61
steps that fit in its ${n0(307200)} cycles, b &minus; A&middot;x only falls to 24 % of b: the picture
"Residual of x" shows it falling slowly. Now try a routine that does nothing but
<code>helper(lstart, lcol, lval, b, x)</code> on that deck: one call, ${n0(3968)} cycles, and
b &minus; A&middot;x is 21 % of b.</p>`,
    `<p>L&middot;L<sup>T</sup> is close to A, so the z that <code>helper</code> gives for a residual r
is close to the correction A<sup>&minus;1</sup>r that would make b &minus; A&middot;x zero. Adding
that correction again and again (x &larr; x + z, with r = b &minus; A&middot;x each time) gains less and
less: on the inlay, the 41 rounds that fit in the limit leave b &minus; A&middot;x at 6.8 % of b.
Conjugate directions keep what each step gains, because every new direction is chosen so that it does
not undo the earlier ones. But they search along the residuals, and on the inlay they need 201 steps
to get r down to 10<sup>&minus;4</sup> of b. The two can be combined: search along the helper's z
where conjugate directions search along r.</p>`,
    `<p>Run CONJUGATE's method with z in place of r wherever a direction is chosen. Start with x = 0,
r = b, z from <code>helper</code> applied to r, and p = z. In each step: w = A&middot;p with
<code>listmul</code>; t = (r&middot;z) / (p&middot;w); x &larr; x + t&middot;p; r &larr; r &minus;
t&middot;w; then z from <code>helper</code> applied to the new r; &beta; = (new r&middot;z) / (old
r&middot;z); p &larr; z + &beta;&middot;p. Stop when r&middot;r &le; 10<sup>&minus;8</sup>
b&middot;b. Each step costs one <code>listmul</code> and one <code>helper</code>, and the inlay needs 14
steps. This is the preconditioned conjugate gradient method, with <code>helper</code> as the
preconditioner.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'helper-solve:helper', manual: 'calls',
        html: `<code>helper(lstart, lcol, lval, r, z)</code> is a Bureau routine that you cannot read.
It sets z to the solution of L&middot;L<sup>T</sup>&middot;z = r and costs 4&middot;(nl &minus; n) +
8&middot;n cycles.`,
        code: `helper(lstart, lcol, lval, r, z)    # now z holds the solution of L·Lt·z = r\ns = dot(r, z)` },
    ],
    tips: [
      { id: 'cycle-cap', on: 'fault', kind: 'cycle-cap',
        html: `This deck allows ${n0(HELP_PER)} cycles for each unknown. One <code>listmul</code> costs
2 cycles for each entry of A, and one <code>helper</code> about 16 cycles for each unknown.` },
    ],
  },
  precision: P, features: ['vector'], library: ['listmul'], dims: [],
  routines: [{ name: 'helpsolve', params: [...LIST_PARAMS(), ...L_PATTERN_SECD(), vector('lval', 'in', ['nl']), vector('b', 'in'), vector('x', 'out'),
    vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch'), vector('z', 'scratch')], starter: '' }],
  natives: { helper: makeHelperNative() },
  limits: { cyclesStated: true },
  tests: helperDecks,
  check: helperCheck,
  samples: {
    at: ['listmul'], channels: ['residual'],
    measure(test, mem, info) {
      const { rowstart, col, val, b } = info.loaded;
      if (!mem.x.every(Number.isFinite)) return null;
      return norm2SecD(listResidualSecD(rowstart, col, val, mem.x, b)) / norm2SecD(b);
    },
  },
  views: [{ kind: 'trace', title: 'Residual of x',
    about: '|b − A·x| / |b| for the x in memory each time a call of listmul finished, against the number of calls. A diagnostic: the check measures the x you leave.',
    data: () => ({ series: [{ label: 'x when listmul was called', from: 'samples' }], x: { calls: 'listmul' }, logy: true }) }],
  par: { cycles: 774392, size: 17, error: 0.393 },
  reference: {
    helpsolve: `# Bureau standard routine: preconditioned conjugate gradients, steps on until |r| <= 10^-5 |b|, where 10^-4 is enough
${HELPSOLVE_SECD.replace('1e-8 * bb', '1e-10 * bb')}`,
  },
  solutions: {
    intended: { sources: { helpsolve: HELPSOLVE_SECD }, expect: 'pass' },
    naive: { sources: { helpsolve: PLAIN_CD_SECD() }, expect: 'fail', failsOn: 'copper inlay 16 × 16' },
    'helper corrections only': { sources: { helpsolve: CORRECTIONS_SECD() }, expect: 'fail', failsOn: 'copper inlay 16 × 16' },
    'diagonal helper': { sources: { helpsolve: DIAGONAL_CD_SECD() }, expect: 'fail', failsOn: 'layers 20 × 20' },
  },
};

// ============================================================================ 9.8 PARTIAL FACTOR

const PART_TOL = 1e-4;
const PART_LABEL = 'on the worst entry of the pattern, the difference between L·Lᵀ and A, as a fraction of √(A[i, i]·A[j, j]),';

/** Every diagonal entry raised to at least 1.01 × the sum of the other sizes in its row, kept so after rounding to 6 digits. */
function secdLeak(A) {
  return A.map((r, i) => r.map((v, j) => {
    if (j !== i) return v;
    const off = r.reduce((s, u, k) => (k === i ? s : s + Math.abs(u)), 0);
    let d = r6(1.01 * Math.max(v, off));
    while (d < 1.01 * off) d = r6(d + 10 ** (Math.floor(Math.log10(d)) - 5));
    return d;
  }));
}

/** A triangulated survey net of m × m stations: grid ties and one diagonal in each square, ties 0.5 to 3, 1 % dominant. */
function surveyNetSecD(rng, m) {
  const n = m * m, A = zeros(n), id = (i, j) => i * m + j;
  const tie = (a, b) => { const c = r6(10 ** rng.uniform(Math.log10(0.5), Math.log10(3))); A[a][b] = A[b][a] = -c; };
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
    if (j + 1 < m) tie(id(i, j), id(i, j + 1));
    if (i + 1 < m) tie(id(i, j), id(i + 1, j));
    if (i + 1 < m && j + 1 < m) { if (rng.next() < 0.5) tie(id(i, j), id(i + 1, j + 1)); else tie(id(i, j + 1), id(i + 1, j)); }
  }
  return secdLeak(A);
}

/** The partial factor in order code (design §2.8, 0-based): each entry from the products of the two rows' common columns. */
const PARTIAL_SRC_SECD = `for i in range(n):
    for t in range(lstart[i], lstart[i + 1]):
        j = lcol[t]
        s = 0.0
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] == j:
                s = val[k]
        u = lstart[i]
        v = lstart[j]
        while u < t and v < lstart[j + 1] - 1:
            if lcol[u] == lcol[v]:
                s -= lval[u] * lval[v]
                u += 1
                v += 1
            elif lcol[u] < lcol[v]:
                u += 1
            else:
                v += 1
        if j == i:
            lval[t] = sqrt(s)
        else:
            lval[t] = s / lval[lstart[j + 1] - 1]
`;
/** The lower half of A scaled: L[i, j] = A[i, j] / √A[j, j], L[i, i] = √A[i, i] (no products at all). */
const SCALED_LOWER_SECD = `for i in range(n):
    for t in range(lstart[i], lstart[i + 1]):
        j = lcol[t]
        s = 0.0
        d = 0.0
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] == j:
                s = val[k]
        for k in range(rowstart[j], rowstart[j + 1]):
            if col[k] == j:
                d = val[k]
        lval[t] = s / sqrt(d)
`;
/** The products subtracted on the diagonal only (enough on a 5-point plate, where off-diagonal updates are empty). */
const DIAGONAL_ONLY_SECD = PARTIAL_SRC_SECD.replace('        u = lstart[i]\n', '        u = lstart[i]\n        if j != i:\n            u = t\n');

function partialDecks(rng) {
  const deck = (name, A, extra = {}) => {
    const n = A.length, c = toCSR(A, { rng }), { lstart, lcol } = lowerListsSecD(A);
    return { name, dims: { n, nz: c.col.length, nl: lcol.length }, inputs: { ...c, lstart, lcol, ...extra } };
  };
  const plate = (rows, cols, cell) => secdLeak(conductionPlateSecD(rows, cols, cell));
  const ring = [[4, -1, -1], [-1, 4, -1], [-1, -1, 4]];
  return [
    deck('three by three plate', plate(3, 3, () => 1)),
    deck('three in a ring', ring, { lval: [9, 9, 9, 9, 9, 9] }),
    deck('one unknown', [[2.5]], { lval: [9] }),
    deck('copper inlay 16 × 16', plate(16, 16, (i, j) => (i >= 5 && i < 11 && j >= 5 && j < 11 ? 100 : 1))),
    deck('survey net 12 × 12', surveyNetSecD(rng, 12)),
    deck('long strip 8 × 40', plate(8, 40, () => 1)),
    deck('layers 20 × 20', plate(20, 20, (i) => (i % 4 < 2 ? 1 : 30))),
  ];
}

/** |(L·Lᵀ − A)[i, j]| / √(A[i, i]·A[j, j]) over the whole matrix, L from its lists (lstart, lcol as sent). */
function partialMisfit(A, lstart, lcol, lval) {
  const n = A.length, M = zeros(n), cols = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) for (let t = lstart[i]; t < lstart[i + 1]; t++) cols[lcol[t]].push([i, lval[t]]);
  for (const c of cols) for (const [i, a] of c) for (const [j, b] of c) M[i][j] += a * b;
  return M.map((r, i) => r.map((v, j) => Math.abs(v - A[i][j]) / Math.sqrt(A[i][i] * A[j][j])));
}

function partialCheck(test, mem, info) {
  const { rowstart, col, val, lstart, lcol } = info.loaded, n = rowstart.length - 1;
  if (!mem.lval.every(Number.isFinite)) return { ok: false, label: PART_LABEL, message: 'lval holds a number that is not finite' };
  return verdict(patternErrorSecD(fromCSR(rowstart, col, val, n), lstart, lcol, mem.lval), PART_TOL, PART_LABEL);
}

export const partialFactor = {
  id: 'partial-factor', chapter: 9, order: 8, title: 'PARTIAL FACTOR', after: [6],
  brief: card({
    ret: `Set <code>lval</code> so that the lower triangular L it lists, on the pattern given by
<code>lstart</code> and <code>lcol</code>, has (L&middot;L<sup>T</sup>)[i, j] = A[i, j] for every
entry (i, j) of that pattern.`,
    given: `${LISTS_GIVEN} A is symmetric (both A[i, j] and A[j, i] are listed), n &le; 400, and the
entries of a row are listed in any column order. A[i, i] is positive and every other entry is negative
or zero. Every row is dominated by its diagonal by at least 1 %: A[i, i] &ge; 1.01 &times; (the sum of
the other |A[i, j]| in row i), and no row has more than 8 entries off the diagonal. Every nonzero number
is between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size.
<code>lstart</code> and <code>lcol</code> give the pattern of L: the entries of A on and below the
diagonal, and the diagonal itself. Row i of L has its entries in columns lcol[k] for k from lstart[i]
to lstart[i + 1] &minus; 1, and in each row the columns increase, so the last entry of row i is
L[i, i]. Write L[i, lcol[k]] into lval[k]; every other entry of L is zero. <code>lstart</code> has
n + 1 entries, and <code>lcol</code> and <code>lval</code> have nl. <code>lval</code> may hold old
numbers when your routine starts: write every entry. For every A of this kind such an L exists, with a
positive diagonal.`,
    accept: `|(L&middot;L<sup>T</sup> &minus; A)[i, j]| / &radic;(A[i, i]&middot;A[j, j]) &le;
10<sup>&minus;4</sup> for every entry (i, j) of the pattern`,
    acceptPlain: `On every entry of the pattern, L&middot;L<sup>T</sup> must equal A to within
10<sup>&minus;4</sup> of &radic;(A[i, i]&middot;A[j, j]).`,
    note: `Once accepted, this routine is filed in the library as
<code>partial(rowstart, col, val, lstart, lcol, lval)</code>.`,
    from: 'Survey Office, triangulation nets',
    body: `<p>The Gas Board's slabs in HELPER came with a partial factor L that the Bureau worked out.
The Survey Office now wants the same for its triangulation nets, whose stations are tied to as many as
8 others, and the Bureau's routine for it has to be written. L keeps exactly the pattern of A's lower
half, so it fits in the room A's lists take.</p>`,
    acceptedNote: `Filed in the library as <code>partial(rowstart, col, val, lstart, lcol, lval)</code>.
This L is the incomplete factor with no fill, IC(0); for matrices like these it exists (Meijerink and
van der Vorst, 1977).`,
  }),
  hints: [
    `<p>Take L[i, j] = A[i, j] / &radic;A[j, j] below the diagonal and L[i, i] = &radic;A[i, i], and
the deck <em>three by three plate</em> fails (9 cells numbered row by row: 4.04 on the diagonal, and
&minus;1 for each pair of neighbouring cells). The picture "L·Lᵀ − A" shows 0.061 or 0.12 on every
diagonal entry after the first, where at most 0.0001 is allowed. Row 4 of L (the middle cell) has
entries in columns 1, 3 and 4. Work out (L&middot;L<sup>T</sup>)[4, 4] by hand from them.</p>`,
    `<p>(L&middot;L<sup>T</sup>)[i, j] is the dot product of rows i and j of L: the sum of
L[i, k]&middot;L[j, k] over the columns k where both rows have an entry. On the diagonal that is
L[i, i]<sup>2</sup> plus the squares of the other entries of row i, so L[i, i] = &radic;A[i, i] is too
large by those squares: in row 4, 2 &times; 1/4.04 = 0.495, which is 0.12 of 4.04. Off the diagonal,
L[i, j]&middot;L[j, j] is only the last term of the sum. Where rows i and j both have entries in an
earlier column, their products must be taken off too. The deck <em>three in a ring</em> (three unknowns,
each tied to both others) is the smallest case of that.</p>`,
    `<p>Fill L row by row, and each row from left to right along its pattern, as ENVELOPE's factor
does, but only at the entries of the pattern. For each entry (i, j): s = A[i, j] minus the sum of
L[i, k]&middot;L[j, k] over the columns k &lt; j where both row i and row j of L have an entry. The
columns of each row increase, so walk the two rows together, one position in each, and move on in the
row whose column is smaller. Then L[i, j] = s / L[j, j] for j &lt; i, and L[i, i] = &radic;s. Every
entry outside the pattern is taken as zero, even where a full factor would have one. This L is the
incomplete factor with no fill, IC(0).</p>`,
  ],
  notes: {
    tips: [
      { id: 'ring', on: 'checked', accepted: false, failedDeck: 'three in a ring',
        html: `In <em>three in a ring</em> every unknown is tied to both others, so rows 1 and 2 of L
both have an entry in column 0: (L&middot;L<sup>T</sup>)[2, 1] = L[2, 0]&middot;L[1, 0] +
L[2, 1]&middot;L[1, 1].` },
      { id: 'negative-root', on: 'fault', kind: 'sqrt-negative',
        html: `For every A in this job, A[i, i] minus the sum of the squares of the other entries of row i
of L comes out positive. A negative number under the root means an entry of L to its left is wrong.` },
    ],
  },
  precision: P, features: ['vector'], library: [], dims: [],
  routines: [{ name: 'partial', params: [...LIST_PARAMS(), ...L_PATTERN_SECD(), vector('lval', 'out', ['nl'])], starter: '' }],
  tests: partialDecks,
  check: partialCheck,
  views: [
    { kind: 'heat', title: 'L·Lᵀ − A',
      about: '|(L·Lᵀ − A)[i, j]| / √(A[i, i]·A[j, j]) over the whole matrix, for the L in lval. On the pattern it must be at most 10⁻⁴; off it, it is what L leaves out.',
      data(test, mem, info) {
        const { rowstart, col, val, lstart, lcol } = info.loaded, n = rowstart.length - 1;
        if (!mem.lval.every(Number.isFinite)) return null;
        const A = fromCSR(rowstart, col, val, n), M = partialMisfit(A, lstart, lcol, mem.lval);
        let on = 0, off = 0;
        M.forEach((r, i) => r.forEach((e, j) => { if (A[i][j] !== 0 || i === j) on = Math.max(on, e); else off = Math.max(off, e); }));
        return { cells: M, log: true, caption: `largest on the pattern ${fmtMeasure(on)}; off it ${fmtMeasure(off)}` };
      } },
  ],
  par: { cycles: 22942, size: 20, error: 0.0991 },
  reference: {
    partial: `# Bureau standard routine: multiplies across row i's whole span left of column j, zeros included
for i in range(n):
    for t in range(lstart[i], lstart[i + 1]):
        j = lcol[t]
        s = 0.0
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] == j:
                s = val[k]
        u = lstart[i]
        v = lstart[j]
        for c in range(lcol[lstart[i]], j):
            a = 0.0
            if u < t and lcol[u] == c:
                a = lval[u]
                u += 1
            e = 0.0
            while v < lstart[j + 1] - 1 and lcol[v] < c:
                v += 1
            if v < lstart[j + 1] - 1 and lcol[v] == c:
                e = lval[v]
            s -= a * e
        if j == i:
            lval[t] = sqrt(s)
        else:
            lval[t] = s / lval[lstart[j + 1] - 1]
`,
  },
  solutions: {
    intended: { sources: { partial: PARTIAL_SRC_SECD }, expect: 'pass' },
    naive: { sources: { partial: SCALED_LOWER_SECD }, expect: 'fail', failsOn: 'three by three plate' },
    'products on the diagonal only': { sources: { partial: DIAGONAL_ONLY_SECD }, expect: 'fail', failsOn: 'three in a ring' },
  },
};

// ============================================================================ 9.9 BREAKDOWN
import { rowScaledError as rowScaledErrorSecD } from './ch02-structure.js';

const BREAK_TOL = 1e-4;
const BREAK_LABEL = 'in the worst equation, the difference between the two sides, as a fraction of that equation\'s size,';

/**
 * A pin-jointed truss on an m × mc grid of joints, each moved off the grid by up to `jitter`; bars along
 * the grid edges and one diagonal (chosen at random) in each square; the joints of column 0 are held.
 * Two unknowns per free joint (its x and y movement), interleaved. stiff() gives each bar's stiffness.
 */
export function trussSecD(rng, m, mc, stiff, jitter = 0.15) {
  const pts = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) pts.push([j + jitter * rng.uniform(-1, 1), i + jitter * rng.uniform(-1, 1)]);
  const id = (i, j) => i * mc + j, free = (k) => k % mc !== 0, dof = new Map();
  let n = 0;
  for (let k = 0; k < m * mc; k++) if (free(k)) { dof.set(k, n); n += 2; }
  const bars = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) {
    if (j + 1 < mc) bars.push([id(i, j), id(i, j + 1)]);
    if (i + 1 < m) bars.push([id(i, j), id(i + 1, j)]);
    if (i + 1 < m && j + 1 < mc) bars.push(rng.next() < 0.5 ? [id(i, j), id(i + 1, j + 1)] : [id(i, j + 1), id(i + 1, j)]);
  }
  const K = zeros(n);
  for (const [a, b] of bars) {
    const dx = pts[b][0] - pts[a][0], dy = pts[b][1] - pts[a][1], len = Math.hypot(dx, dy), u = [dx / len, dy / len], k = stiff() / len;
    for (const [p, sp] of [[a, 1], [b, -1]]) for (const [q, sq] of [[a, 1], [b, -1]]) {
      if (!free(p) || !free(q)) continue;
      for (let s = 0; s < 2; s++) for (let t = 0; t < 2; t++) K[dof.get(p) + s][dof.get(q) + t] += sp * sq * k * u[s] * u[t];
    }
  }
  return K.map((r) => r.map((v) => (Math.abs(v) < 1e-6 ? 0 : r6(v))));
}

/** The smallest of 0, 0.001, 0.002, 0.004, … for which machinePartialSecD of A (diagonal × (1 + α)) exists. */
export function neededShiftSecD(A) {
  const { lstart, lcol } = lowerListsSecD(A);
  if (machinePartialSecD(A, lstart, lcol, 0)) return 0;
  for (let a = 0.001; a < 100; a *= 2) if (machinePartialSecD(A, lstart, lcol, a)) return a;
  return Infinity;
}

/** The conjugate-direction loop of HELPER with the helper on L in lval, stopping at |r| ≤ `stop`·|b|. */
const HELPER_LOOP = (stop = '1e-8') => `x[:] = 0
r[:] = b
bb = dot(b, b)
helper(lstart, lcol, lval, r, z)
p[:] = z
rz = dot(r, z)
for it in range(3000):
    if dot(r, r) <= ${stop} * bb:
        return
    listmul(rowstart, col, val, p, w)
    alpha = rz / dot(p, w)
    x[:] = x + alpha * p
    r[:] = r - alpha * w
    helper(lstart, lcol, lval, r, z)
    rn = dot(r, z)
    p[:] = z + (rn / rz) * p
    rz = rn
`;
/** PARTIAL FACTOR's program on A with its diagonal × (1 + c), stopping the attempt at a pivot ≤ 0 (ok = 0). */
const SHIFTED_ATTEMPT = (onFail = '                        ok = 0\n                        break\n') => `ok = 0
c = 0.0
while ok == 0:
    ok = 1
    for i in range(n):
        if ok == 1:
            for t in range(lstart[i], lstart[i + 1]):
                j = lcol[t]
                s = 0.0
                for k in range(rowstart[i], rowstart[i + 1]):
                    if col[k] == j:
                        s = val[k]
                if j == i:
                    d = s
                    s = s + c * s
                u = lstart[i]
                v = lstart[j]
                while u < t and v < lstart[j + 1] - 1:
                    if lcol[u] == lcol[v]:
                        s -= lval[u] * lval[v]
                        u += 1
                        v += 1
                    elif lcol[u] < lcol[v]:
                        u += 1
                    else:
                        v += 1
                if j == i:
                    if s <= 0:
${onFail}                    lval[t] = sqrt(s)
                else:
                    lval[t] = s / lval[lstart[j + 1] - 1]
    if ok == 0:
        if c == 0:
            c = 0.001
        else:
            c = 2 * c
`;
const TRUSSSOLVE = (stop) => SHIFTED_ATTEMPT() + HELPER_LOOP(stop);
/** A fixed shift: one attempt with c given and no retry (the square root of a pivot ≤ 0 faults). */
const FIXED_SHIFT = (c, stop) => SHIFTED_ATTEMPT('                        pass\n').replace('c = 0.0\n', `c = ${c}\n`) + HELPER_LOOP(stop);
/** At a pivot ≤ 0, use the original diagonal entry instead (no retry). */
const ORIGINAL_DIAGONAL = (stop) => SHIFTED_ATTEMPT('                        s = d\n') + HELPER_LOOP(stop);
/** At a pivot ≤ 0, use 10⁻⁶ of the original diagonal entry (no retry). */
const TINY_PIVOT = (stop) => SHIFTED_ATTEMPT('                        s = 0.000001 * d\n') + HELPER_LOOP(stop);
/** Conjugate directions with no helper at all. */
const PLAIN_LOOP = (stop) => HELPER_LOOP(stop).replace('helper(lstart, lcol, lval, r, z)\n', 'z[:] = r\n').replace('    helper(lstart, lcol, lval, r, z)\n', '    z[:] = r\n');
/** The helper z[i] = r[i] / A[i, i]. */
const DIAG_LOOP = (stop) => HELPER_LOOP(stop).replace('helper(lstart, lcol, lval, r, z)\n', `for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] == i:
            z[i] = r[i] / val[k]
`).replace('    helper(lstart, lcol, lval, r, z)\n', `    for i in range(n):
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] == i:
                z[i] = r[i] / val[k]
`);

const TWO_JOINTS_SECD = [[4.7, 4, 1, -1], [4, 4.7, 0, -3], [1, 0, 4.7, 2], [-1, -3, 2, 4.7]];
/** Per-deck cycle limits, from the intended run composed with the Bureau's listmul (see the job's comment). */
const BREAK_CAPS = { 'two joints': 1700, 'truss 1': 309000, 'truss 2': 294200, 'truss 3': 450700, 'truss 4': 227700, 'truss 5': 364700, 'wide truss 6 × 14': 1176500 };

function breakdownDecks(rng) {
  const deck = (name, A) => {
    const n = A.length, c = toCSR(A, { rng }), { lstart, lcol } = lowerListsSecD(A);
    return { name, dims: { n, nz: c.col.length, nl: lcol.length }, inputs: { ...c, lstart, lcol, b: rhs(rng, n), x: new Array(n).fill(9) }, cycleCap: BREAK_CAPS[name] };
  };
  const g = makeRngSecD('breakdown trusses');
  const decks = [deck('two joints', TWO_JOINTS_SECD)];
  const want = [true, true, true, false, true];
  for (let k = 0; k < want.length; k++) {
    for (;;) {
      const A = trussSecD(g, 7, 9, () => (g.next() < 0.15 ? 30 : 1));
      const { lstart, lcol } = lowerListsSecD(A);
      if ((machinePartialSecD(A, lstart, lcol, 0) === null) === want[k]) { decks.push(deck(`truss ${k + 1}`, A)); break; }
    }
  }
  decks.push(deck('wide truss 6 × 14', trussSecD(g, 6, 14, () => 10 ** g.uniform(-1.5, 1.5))));
  return decks;
}

function breakdownCheck(test, mem, info) {
  const { rowstart, col, val, b } = info.loaded;
  if (!mem.x.every(Number.isFinite)) return { ok: false, label: BREAK_LABEL, message: 'x holds a number that is not finite' };
  return verdict(rowScaledErrorSecD(fromCSR(rowstart, col, val), mem.x, b), BREAK_TOL, BREAK_LABEL);
}

// Departures from the design (§2.9): the decks are drawn afresh with this file's generator (one diagonal per
// square, as the design says; the pilot's generator could put two), so the trusses and their figures differ from
// E8d. The caps are ⌈(intended composed with the Bureau's listmul) / 0.7⌉ per deck, rounded up to a hundred,
// not 1.15 × intended / 0.7. "Original diagonal at a failed pivot" passes every deck here at stops from
// 10⁻⁶ to 10⁻⁸ (E8d had it failing truss 5); it is a sound repair and is not listed. "Four joints" is named
// "two joints": its 4 unknowns are two joints moving across and up. The player writes the attempt inline
// (a second routine with a result must always be written, so it is not declared).
export const breakdown = {
  id: 'breakdown', chapter: 9, order: 9, title: 'BREAKDOWN', after: [6],
  brief: card({
    ret: `Solve A&middot;x = b for <code>x</code>, where A is given as lists of its nonzero entries, with
room for one lower triangular L on the pattern of A's lower half and four spare vectors.`,
    budget: `Each deck has its own cycle limit, shown with the deck: ${n0(BREAK_CAPS['two joints'])} on
<em>two joints</em>, and from ${n0(BREAK_CAPS['truss 4'])} to ${n0(BREAK_CAPS['wide truss 6 × 14'])} on
the trusses.`,
    given: `${LISTS_GIVEN} A is symmetric and positive definite, n &le; 400, the entries of a row are
listed in any column order, no row or column of A has more than 20 entries, and every nonzero number is
between 10<sup>&minus;6</sup> and 10<sup>3</sup> in size. Other entries of A may be positive or
negative.
<code>lstart</code> and <code>lcol</code> give the pattern of L: the entries of A on and below the
diagonal, and the diagonal itself. Row i of L has its entries in columns lcol[k] for k from lstart[i]
to lstart[i + 1] &minus; 1, and in each row the columns increase, so the last entry of row i is
L[i, i]. <code>lstart</code> has n + 1 entries and <code>lcol</code> has nl. <code>lval</code> is a
spare vector of nl entries, one for each entry of L. <code>b</code> has n numbers, each between 0.01
and 9 in size. <code>x</code> may hold old numbers when your routine starts: write every entry.
<code>r</code>, <code>p</code>, <code>w</code> and <code>z</code> are spare vectors of n entries, and
there is no other room.`,
    accept: `|b[i] &minus; (A[i, 0]x[0] + &hellip; + A[i, n&minus;1]x[n&minus;1])| &le; 10<sup>&minus;4</sup>
&times; ((|A[i, 0]| + &hellip; + |A[i, n&minus;1]|) &times; (largest |x[j]|) + |b[i]|) for every i`,
    acceptPlain: `Put <code>x</code> into each equation: the two sides must agree to within
10<sup>&minus;4</sup> of that equation's size, which is the sum of its |A[i, j]| times the largest
|x[j]|, plus |b[i]|.`,
    note: `You may call <code>listmul(rowstart, col, val, x, y)</code> (LISTS: y = A&middot;x),
<code>partial(rowstart, col, val, lstart, lcol, lval)</code> (PARTIAL FACTOR: lval such that
L&middot;L<sup>T</sup> = A on the pattern) and the Bureau's <code>helper(lstart, lcol, lval, r, z)</code>,
which sets z to the solution of L&middot;L<sup>T</sup>&middot;z = r for any L on the pattern whose diagonal
entries are not zero. ${HELPER_COST_TEXT} r and z must be different vectors.`,
    from: 'Bridge Office, steel trusses',
    body: `<p>The Office's trusses are frames of bars pinned together at joints. Each joint can move across
and up, so it has two unknowns, and the joints at the left end are held fast. In each truss a few braces
are 30 times stiffer than the other bars. The Office keeps the lists, one partial factor and four
working vectors on the drum.</p>`,
    acceptedNote: `Making the diagonal heavier until the incomplete factor exists is called a diagonal
shift (Manteuffel, 1980). The factor is of a nearby matrix, which is all a helper needs.`,
  }),
  hints: [
    `<p>Call <code>partial</code> and then HELPER's loop, and the deck <em>two joints</em> stops in
<code>partial</code> with "square root of a negative number: sqrt(-0.167830)". Its A is
[[4.7, 4, 1, &minus;1], [4, 4.7, 0, &minus;3], [1, 0, 4.7, 2], [&minus;1, &minus;3, 2, 4.7]] (two
joints, each moving across and up), and it is positive definite: its smallest eigenvalue is 0.14. Work
out PARTIAL FACTOR's L for it by hand. The numbers under the square roots (the pivots) are 4.7,
1.29574, 4.48723 and &minus;0.16783.</p>`,
    `<p>Rounding is not the cause: with every digit kept, the last pivot is &minus;0.167853. A[2, 1] is
zero, so the pattern has no L[2, 1], but the full factor of A has one: L[2, 1] = (0 &minus;
L[2, 0]&middot;L[1, 0]) / L[1, 1] = &minus;0.748. Dropping it changes what is subtracted from the later
pivots, and the full factor's last pivot, 0.760, becomes &minus;0.168. A positive definite A does not
make L&middot;L<sup>T</sup> on a smaller pattern positive definite. Adding to the diagonal of A before
the factor makes every pivot larger. The L is then the factor of a slightly different matrix, but
HELPER's loop still solves A&middot;x = b with <code>listmul</code>: the helper only has to be close.</p>`,
    `<p>Factor A + c&middot;D, where D holds A's diagonal: compute as <code>partial</code> does, but with
each A[i, i] taken as (1 + c)&middot;A[i, i]. Start with c = 0. When a pivot comes out &le; 0, stop that
attempt, set c to 0.001 (or double it if it is already above 0) and factor again from row 0. Then run
HELPER's loop with <code>helper</code> on that L, stopping when r&middot;r &le; 10<sup>&minus;8</sup>
b&middot;b. <em>two joints</em> needs c = 0.008, and the trusses that break need 0.008 to 0.032. This
is the diagonally shifted incomplete factor (Manteuffel's shift).</p>`,
  ],
  notes: {
    tips: [
      { id: 'not-rounding', on: 'fault', kind: 'sqrt-negative',
        html: `Every A in this job is positive definite, and on <em>two joints</em> the same pivot comes out
negative with every digit kept. Work out its pivots by hand, keeping only the entries of the
pattern.` },
      { id: 'limit', on: 'fault', kind: 'cycle-cap',
        html: `Each deck's limit is shown with the deck. One <code>listmul</code> costs 2 cycles for each
entry of A, and one <code>helper</code> about 30 cycles for each unknown on a truss.` },
    ],
  },
  precision: P, features: ['vector'], library: ['listmul', 'partial'], dims: [], exports: [],
  routines: [{ name: 'trusssolve', params: [...LIST_PARAMS(), ...L_PATTERN_SECD(), vector('b', 'in'), vector('x', 'out'), vector('lval', 'scratch', ['nl']),
    vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch'), vector('z', 'scratch')], starter: '' }],
  natives: { helper: makeHelperNative() },
  limits: { cyclesStated: true },
  tests: breakdownDecks,
  check: breakdownCheck,
  par: { cycles: 1701687, size: 52, error: 0.0878 },
  solutions: {
    intended: { sources: { trusssolve: TRUSSSOLVE('1e-8') }, expect: 'pass' },
    naive: { sources: { trusssolve: `partial(rowstart, col, val, lstart, lcol, lval)\n${HELPER_LOOP('1e-8')}` }, expect: 'fail', failsOn: 'two joints' },
    'a tiny pivot where one fails': { sources: { trusssolve: TINY_PIVOT('1e-8') }, expect: 'fail', failsOn: 'truss 1' },
    'always c = 0.01': { sources: { trusssolve: FIXED_SHIFT('0.01', '1e-8') }, expect: 'fail', failsOn: 'truss 5' },
    'always c = 0.03': { sources: { trusssolve: FIXED_SHIFT('0.03', '1e-8') }, expect: 'pass' },
    'no helper': { sources: { trusssolve: PLAIN_LOOP('1e-8') }, expect: 'fail', failsOn: 'truss 1' },
    'diagonal helper': { sources: { trusssolve: DIAG_LOOP('1e-8') }, expect: 'fail', failsOn: 'truss 1' },
  },
};

const SECTION_D = [helperSolve, partialFactor, breakdown];
const FAMILY_D = { 'helper-solve': [1920, 1e-3, 1e4], 'partial-factor': [1920, 1e-3, 1e4], breakdown: [4000, 1e-6, 1e4] };
// ============================================================================ end of SECTION D

// ============================================================================ SECTION E: 9.10 THREE PROBES, 9.11 PROBES BY PATTERN, 9.12 RANKING
const SECTION_E = [];
const FAMILY_E = {};
// ============================================================================ end of SECTION E

export const jobs = [lists, otherWay, envelope, ...SECTION_B, ...SECTION_C, ...SECTION_D, ...SECTION_E];

export const family = {
  // [largest dimension (n, nz or ns), smallest nonzero size, largest size]; index lists count as numbers here
  lists: [4000, 1e-6, 1e6], 'other-way': [4000, 1e-6, 1e6], envelope: [20000, 1e-3, 1e5],
  ...FAMILY_B, ...FAMILY_C, ...FAMILY_D, ...FAMILY_E,
};
