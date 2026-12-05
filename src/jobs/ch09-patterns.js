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
const SECTION_D = [];
const FAMILY_D = {};
// ============================================================================ end of SECTION D

// ============================================================================ SECTION E: 9.10 THREE PROBES, 9.11 PROBES BY PATTERN, 9.12 RANKING
// An import declaration is hoisted wherever it stands; the alias keeps it clear of other sections.
import { operatorNative as sealedOperatorE } from './util.js';

const PROBE_TOL_E = 1e-6;
const PROBE_LABEL_E = 'in the worst entry, the difference from the sealed matrix, as a fraction of the size of that entry,';

/** A sealed number for a pattern deck: ±10^u with u uniform in [−spread, spread], 6 digits. */
const sealedNumberE = (rng, spread) => r6((rng.next() < 0.5 ? -1 : 1) * 10 ** rng.uniform(-spread, spread));

// ---------------------------------------------------------------------------- 9.10 THREE PROBES

/** A three-diagonal T as its diagonals; T[i, i+1] and T[i+1, i] always differ. */
function sealedTridiagE(rng, n, spread) {
  const td = [], tlo = [0], tup = [];
  for (let i = 0; i < n; i++) td.push(sealedNumberE(rng, spread));
  for (let i = 0; i + 1 < n; i++) {
    const u = sealedNumberE(rng, spread);
    let l; do { l = sealedNumberE(rng, spread); } while (Math.abs(l) === Math.abs(u));
    tup.push(u); tlo.push(l);
  }
  tup.push(0);
  return { td, tlo, tup };
}
/** The dense T of a THREE PROBES deck (for the sealed operator only). */
function tridiagDenseE(test) {
  const n = test.td.length, T = zeros(n);
  for (let i = 0; i < n; i++) {
    T[i][i] = test.td[i];
    if (i > 0) T[i][i - 1] = test.tlo[i];
    if (i + 1 < n) T[i][i + 1] = test.tup[i];
  }
  return T;
}

const RECOVER = `for k in range(3):
    v[:] = 0
    for j in range(k, n, 3):
        v[j] = 1
    apply(v, y)
    for j in range(k, n, 3):
        d[j] = y[j]
        if j > 0:
            up[j - 1] = y[j - 1]
        if j < n - 1:
            lo[j + 1] = y[j + 1]
`;
const RECOVER_UNIT = `for j in range(n):
    v[:] = 0
    v[j] = 1
    apply(v, y)
    d[j] = y[j]
    if j > 0:
        up[j - 1] = y[j - 1]
    if j < n - 1:
        lo[j + 1] = y[j + 1]
`;

export const threeProbes = {
  id: 'three-probes', chapter: 9, order: 10, title: 'THREE PROBES',
  brief: card({
    ret: `Set <code>d</code>, <code>lo</code> and <code>up</code> to the three diagonals of the sealed
matrix T, d[i] = T[i, i], lo[i] = T[i, i &minus; 1] and up[i] = T[i, i + 1], calling
<code>apply</code> at most 3 times.`,
    budget: `At most 3 calls of <code>apply</code> on each deck. A fourth call stops the machine
with a call quota fault.`,
    given: `T is an <code>n</code> by <code>n</code> matrix, 2 &le; n &le; 90, that is zero except on
its three middle diagonals: T[i, j] = 0 when j &lt; i &minus; 1 or j &gt; i + 1. Every entry on those
three diagonals is nonzero and between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size, and T is not
symmetric: T[i, i + 1] and T[i + 1, i] always differ. T is not stored anywhere you can read.
<code>n</code> is the length of <code>d</code>. lo[0] and up[n &minus; 1] are not checked. <code>v</code>
and <code>y</code> are spare vectors of n entries. Every vector may hold old numbers when your routine
starts.`,
    accept: `|d[i] &minus; T[i, i]| &le; 10<sup>&minus;6</sup> &times; |T[i, i]| for every i, and the same
for lo[i] against T[i, i &minus; 1] (i &ge; 1) and up[i] against T[i, i + 1] (i &le; n &minus; 2)`,
    acceptPlain: `Every entry you return must agree with the entry of T it stands for to within one
millionth of that entry's size.`,
    note: `You may call <code>apply(v, y)</code>, a Bureau routine that you cannot read: it sets
y = T&middot;v, each entry rounded to 6 digits, and costs 5&middot;n cycles. v and y must be different
vectors.`,
    from: 'Telephone Board, repeater chains',
    body: `<p>A repeater chain is sealed in its cabinet: each station passes signal only to the station
on either side, and the Board can measure the chain only by feeding test voltages in at stations of
its choosing and reading what comes out at every station (one feed is one call of <code>apply</code>). Each feed takes a morning,
and we may book three.</p>`,
    acceptedNote: `Recovering a sparse matrix from a few products, with columns that share no row
added into one vector, is how sparse Jacobians are estimated (Curtis, Powell and Reid, 1974).`,
  }),
  hints: [
    `<p>One vector per column (v = 1 at column j and 0 elsewhere) gives column j of T in y. That
passes <em>two</em> and <em>three</em>. On <em>four</em> (T[i, j] = i + 1 + (j + 1)/10, so
T[2, 1] = 3.2) the fourth call stops the machine: call quota: apply may be called 3 times on this deck;
this was call 4. Step through it and look at y after each call. After the first call (v[0] = 1, every
other v[j] = 0) only y[0] and y[1] are nonzero, because column 0 of T has entries only in rows 0
and 1.</p>`,
    `<p>apply gives y = T&middot;v, the sum of the columns of T, each multiplied by its v[j]. Column j
of T is zero except in rows j &minus; 1, j and j + 1. Columns 0 and 3 have no row in common, so with
v[0] = v[3] = 1 and every other v[j] = 0, each y[i] is a single entry of T: y[0] = T[0, 0],
y[1] = T[1, 0], y[2] = T[2, 3], y[3] = T[3, 3]. Both columns are read in one call.</p>`,
    `<p>Use three vectors. For k = 0, 1 and 2: set v to 0, then v[j] = 1 for j = k, k + 3, k + 6,
&hellip;; call apply(v, y); then for each of those j, d[j] = y[j], up[j &minus; 1] = y[j &minus; 1]
(if j &ge; 1) and lo[j + 1] = y[j + 1] (if j &le; n &minus; 2). Columns 3 apart never share a row,
because a row of T reaches only one column either side of the diagonal. Each entry of y is one entry of
T times 1, so nothing is rounded.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'three-probes:apply', manual: 'calls',
        html: `<code>apply(v, y)</code> is a Bureau routine that you cannot read. It sets y to
T&middot;v and costs 5&middot;n cycles. You call it like one of your own routines, at most 3 times on
each deck; the deck list shows how many calls you have used.`,
        code: `v[:] = 0\nv[1] = 1\napply(v, y)       # now y is column 1 of T` },
    ],
    tips: [
      { id: 'quota', on: 'checked', accepted: false, failedDeck: 'four',
        html: `On <em>four</em>, T is 4 by 4 and apply may be called only 3 times, so one call has to
read more than one column of T.` },
    ],
  },
  precision: P, features: ['vector'], library: [], dims: [], exports: [],
  routines: [{ name: 'recover', params: [vector('lo', 'out'), vector('d', 'out'), vector('up', 'out'), vector('v', 'scratch'), vector('y', 'scratch')], starter: '' }],
  natives: { apply: sealedOperatorE({ matrix: tridiagDenseE, cost: ({ n }) => 5 * n, x: 'v', y: 'y' }) },
  limits: { calls: { apply: 3 } },
  tests(rng) {
    const deck = (name, t, extra = {}) => ({ name, dims: { n: t.td.length }, inputs: { ...extra }, ...t });
    const hand = (rows) => ({ td: rows.map((r, i) => r[i]), tlo: rows.map((r, i) => (i > 0 ? r[i - 1] : 0)), tup: rows.map((r, i) => (i + 1 < rows.length ? r[i + 1] : 0)) });
    const four = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (__, j) => (Math.abs(i - j) <= 1 ? r6(i + 1 + (j + 1) / 10) : 0)));
    const old = (n) => ({ lo: new Array(n).fill(9), d: new Array(n).fill(9), up: new Array(n).fill(9), v: new Array(n).fill(9), y: new Array(n).fill(9) });
    return [
      deck('two', hand([[3, -1.5], [0.25, 2]])),
      deck('three', sealedTridiagE(rng, 3, 1)),
      deck('four', hand(four)),
      deck('twelve, old numbers', sealedTridiagE(rng, 12, 1), old(12)),
      deck('forty, wide range', sealedTridiagE(rng, 40, 3)),
      deck('ninety', sealedTridiagE(rng, 90, 2)),
    ];
  },
  check(test, mem) {
    const n = test.td.length;
    let worst = 0, where = '';
    const see = (got, want, name) => {
      const e = Math.abs(got - want) / Math.abs(want);
      if (!(e <= worst)) { worst = Number.isFinite(e) ? e : Infinity; where = name; }
    };
    for (let i = 0; i < n; i++) {
      see(mem.d[i], test.td[i], `d[${i}]`);
      if (i > 0) see(mem.lo[i], test.tlo[i], `lo[${i}]`);
      if (i + 1 < n) see(mem.up[i], test.tup[i], `up[${i}]`);
    }
    return verdict(worst, PROBE_TOL_E, PROBE_LABEL_E, worst > PROBE_TOL_E ? `The worst is ${where}` : '');
  },
  par: { cycles: 2265, size: 11, error: 0 },
  solutions: {
    intended: { sources: { recover: RECOVER }, expect: 'pass' },
    naive: { sources: { recover: RECOVER_UNIT }, expect: 'fail', failsOn: 'four' },
    'every other column': {
      sources: { recover: RECOVER.replace('range(3)', 'range(2)').replaceAll('n, 3)', 'n, 2)') },
      expect: 'fail', failsOn: 'three',
    },
    'does not clear v': { sources: { recover: RECOVER.replace('    v[:] = 0\n', '') }, expect: 'fail', failsOn: 'two' },
  },
};

// ---------------------------------------------------------------------------- 9.11 ★ PROBES BY PATTERN

/** Sorted column lists of a symmetric pattern on n unknowns: the diagonal and both ends of every edge. */
function patternRowsE(n, edges) {
  const rows = Array.from({ length: n }, (_, i) => new Set([i]));
  for (const [a, b] of edges) { rows[a].add(b); rows[b].add(a); }
  return rows.map((s) => [...s].sort((a, b) => a - b));
}
/** Edges of an m × m grid of cells: right and down neighbours, plus the diagonal ones for nine points. */
function gridEdgesE(m, nine = false) {
  const id = (i, j) => i * m + j, e = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
    const steps = nine ? [[0, 1], [1, -1], [1, 0], [1, 1]] : [[0, 1], [1, 0]];
    for (const [di, dj] of steps) { const a = i + di, b = j + dj; if (a < m && b >= 0 && b < m) e.push([id(i, j), id(a, b)]); }
  }
  return e;
}
/** A triangulated net: an m × m grid with one diagonal, in a random direction, across each square. */
function netEdgesE(rng, m) {
  const id = (i, j) => i * m + j, e = gridEdgesE(m);
  for (let i = 0; i + 1 < m; i++) for (let j = 0; j + 1 < m; j++) {
    e.push(rng.next() < 0.5 ? [id(i, j), id(i + 1, j + 1)] : [id(i, j + 1), id(i + 1, j)]);
  }
  return e;
}
/** The rows of a pattern renumbered by p (p[r] = old number of the unknown numbered r). */
function renumberRowsE(rows, p) {
  const at = new Array(p.length);
  p.forEach((old, r) => { at[old] = r; });
  return p.map((old) => rows[old].map((c) => at[c]).sort((a, b) => a - b));
}
/** Probes used by first-fit grouping of the columns in natural order (the per-deck quota). */
export function greedyProbes(rows, order = rows.map((_, j) => j)) {
  const n = rows.length, byCol = Array.from({ length: n }, () => []);
  rows.forEach((cols, i) => cols.forEach((c) => byCol[c].push(i)));
  const group = new Array(n).fill(-1);
  for (const j of order) {
    const used = new Set();
    for (const i of byCol[j]) for (const c of rows[i]) if (group[c] >= 0) used.add(group[c]);
    let g = 0; while (used.has(g)) g++;
    group[j] = g;
  }
  return Math.max(...group) + 1;
}

const RECOVERALL = `work[:] = -1
ng = 0
for j in range(n):
    for i in range(n):
        hit = 0
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] == j:
                hit = 1
        if hit == 1:
            for k in range(rowstart[i], rowstart[i + 1]):
                if col[k] < j:
                    work[group[col[k]]] = j
    g = 0
    while g < ng and work[g] == j:
        g += 1
    group[j] = g
    if g == ng:
        ng += 1
for g in range(ng):
    for j in range(n):
        if group[j] == g:
            v[j] = 1
        else:
            v[j] = 0
    apply(v, y)
    for i in range(n):
        for k in range(rowstart[i], rowstart[i + 1]):
            if group[col[k]] == g:
                val[k] = y[i]
`;
/** Columns s apart share a probe, with s = 2·(widest reach from the diagonal) + 1, or a fixed s. */
const strideProbes = (s) => `${s === null ? `w = 0
for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        if abs(col[k] - i) > w:
            w = abs(col[k] - i)
s = 2 * w + 1` : `s = ${s}`}
for g in range(s):
    v[:] = 0
    for j in range(g, n, s):
        v[j] = 1
    apply(v, y)
    for i in range(n):
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] % s == g:
                val[k] = y[i]
`;
/** First-fit grouping with the columns taken in another order: column (a·t + b) % n at turn t. */
const orderedGreedy = (expr) => RECOVERALL.replace('for j in range(n):\n    for i in range(n):', `for t in range(n):\n    j = ${expr}\n    for i in range(n):`)
  .replace('                if col[k] < j:\n                    work[group[col[k]]] = j', '                if group[col[k]] >= 0:\n                    work[group[col[k]]] = j')
  .replace('work[:] = -1\n', 'work[:] = -1\ngroup[:] = -1\n');

/** Each deck's quota (greedy grouping in natural column order; the chapter test recomputes them). */
export const PBP_QUOTAS = { 'three diagonals, n = 12': 3, 'five diagonals, n = 20': 5, 'plate 10 × 10': 7, 'nine-point plate 10 × 10': 9, 'net 10 × 10': 11, 'plate, renumbered': 9 };

export const probesByPattern = {
  id: 'probes-by-pattern', chapter: 9, order: 11, title: 'PROBES BY PATTERN', optional: true,
  brief: card({
    ret: `Set val[k] = A[i, col[k]] for every entry k listed in row i of the sealed matrix A, within
each deck's quota of calls of <code>apply</code>.`,
    budget: `Each deck has its own quota of calls of <code>apply</code> (each call is one probe), shown
with the deck:
${Object.entries(PBP_QUOTAS).map(([name, q]) => `${q} on <em>${name}</em>`).join(', ')}. One call more
stops the machine with a call quota fault.`,
    given: `<code>rowstart</code> and <code>col</code> list where the nonzero entries of an
<code>n</code> by <code>n</code> matrix A are, row by row: row i's entries are k = rowstart[i] to
rowstart[i + 1] &minus; 1, and entry k is in column col[k]. <code>rowstart</code> has n + 1 entries,
with rowstart[0] = 0 and rowstart[n] = nz, the length of <code>col</code> and <code>val</code>. The
entries of a row are listed in any column order. Every A[i, i] is listed, every listed entry is nonzero
and between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size, and every entry not listed is zero.
A[i, j] is listed exactly when A[j, i] is, but the two numbers differ. n &le; 100, nz &le; 1,000, and
no row has more than 9 entries. A is not stored anywhere you can read. <code>v</code>, <code>y</code>
(n reals), <code>group</code> (n integers) and <code>work</code> (nz integers) are spare.
<code>group</code> starts with &minus;1 in every entry; once every group[j] is 0 or more, the picture
"Your probes" colours the entries of column j by group[j]. <code>val</code> may hold old numbers when
your routine starts.`,
    accept: `|val[k] &minus; A[i, col[k]]| &le; 10<sup>&minus;6</sup> &times; |A[i, col[k]]| for every
listed entry k, where i is its row`,
    acceptPlain: `Every entry you return must agree with the entry of A it stands for to within one
millionth of that entry's size.`,
    note: `You may call <code>apply(v, y)</code>, a Bureau routine that you cannot read: it sets
y = A&middot;v, each entry rounded to 6 digits, and costs 5&middot;n cycles. v and y must be different
vectors.`,
    from: 'Telephone Board, exchange networks',
    body: `<p>The Board's exchange networks are sealed like its repeater chains, but each exchange is
wired to several others, and the wiring charts are on file. A test voltage fed in at one exchange shows
at that exchange and at the exchanges wired to it.</p>`,
    acceptedNote: `Sorting columns into groups that share no row is colouring a graph (the columns are
the points, and two columns that share a row are joined). Taking the columns in order and giving each
the first colour its neighbours do not use is the greedy colouring of Curtis, Powell and Reid (1974).`,
  }),
  hints: [
    `<p>Columns a fixed stride apart, as in THREE PROBES but with a stride of 2w + 1 when rows reach w
columns either side of the diagonal, pass the first two decks. On <em>plate 10 × 10</em> (100 cells in
a 10 by 10 square; each row has the cell and its up to 4 neighbours, 10 columns either side) that
stride is 21, and the eighth call stops the machine: the quota there is 7. Look at the picture "Your
probes" for row 11: its entries are in columns 1, 10, 11, 12 and 21.</p>`,
    `<p>Two columns may share a probe exactly when no row has entries in both. Whether they do depends
only on which entries are listed. On the plate, column 0 shares a row
with columns 1, 2, 10, 11 and 20 only, so column 3 or column 30 could join it in a probe, although a
stride of 21 keeps them apart. A probe can carry any set of columns no two of which share a
row.</p>`,
    `<p>Give each column a group number, taking the columns in order j = 0, 1, &hellip;, n &minus; 1.
For column j, find every row i that lists column j, and mark the groups already given to the other
columns listed in those rows. Give column j the smallest group number that is not marked (0 if none).
The number of groups this makes on each deck is its quota. Then for each group g: set v[j] = 1 for
the columns of group g and v[j] = 0 for the others, call apply(v, y), and for every listed entry k of
every row i whose column col[k] is in group g, set val[k] = y[i].</p>`,
  ],
  notes: {
    tips: [
      { id: 'quota-plate', on: 'checked', accepted: false, failedDeck: 'plate 10 × 10',
        html: `On <em>plate 10 × 10</em> apply may be called 7 times. Rows there reach 10 columns either
side of the diagonal, but each row lists at most 5 entries.` },
      { id: 'stride-mixes', on: 'checked', accepted: false, failedDeck: 'five diagonals, n = 20',
        html: `On <em>five diagonals, n = 20</em> each row reaches 2 columns either side of the
diagonal, so columns 0 and 3 both have entries in rows 1 and 2.` },
    ],
  },
  precision: P, features: ['vector'], library: [], dims: [], exports: [],
  // A runaway guard, not a rule: the intended grouping takes at most 235,526 steps, but a sound grouping
  // that tests each pair of columns by scanning every row takes 7.3 million on the nine-point plate.
  limits: { stepsPerTest: 2e7 },
  routines: [{ name: 'recoverall', params: [vector('rowstart', 'in', ['n+1'], 'int'), vector('col', 'in', ['nz'], 'int'), vector('val', 'out', ['nz']),
    vector('v', 'scratch'), vector('y', 'scratch'), vector('group', 'scratch', ['n'], 'int'), vector('work', 'scratch', ['nz'], 'int')], starter: '' }],
  natives: {
    apply: sealedOperatorE({
      matrix: (test) => { const { rowstart, col } = test.inputs; return fromCSR(rowstart, col, test.sealed); },
      cost: ({ n }) => 5 * n, x: 'v', y: 'y',
    }),
  },
  tests(rng) {
    const deck = (name, rows, { spread = 1, shuffle = true, old = false } = {}) => {
      const n = rows.length, rowstart = [0], col = [], sealed = [];
      const vals = new Map();
      for (let i = 0; i < n; i++) {
        const cs = [...rows[i]];
        if (shuffle) rng.shuffle(cs);
        for (const c of cs) {
          let a; do { a = sealedNumberE(rng, spread); } while (c !== i && vals.has(`${c},${i}`) && Math.abs(vals.get(`${c},${i}`)) === Math.abs(a));
          vals.set(`${i},${c}`, a); col.push(c); sealed.push(a);
        }
        rowstart.push(col.length);
      }
      const inputs = { rowstart, col, group: new Array(n).fill(-1), ...(old ? { val: new Array(col.length).fill(9) } : {}) };
      return { name, dims: { n, nz: col.length }, inputs, sealed, calls: { apply: greedyProbes(rows) } };
    };
    const band = (n, w) => patternRowsE(n, Array.from({ length: n }, (_, i) => Array.from({ length: w }, (__, d) => [i, i + d + 1])).flat().filter(([, b]) => b < n));
    const plate = patternRowsE(100, gridEdgesE(10));
    const p = Array.from({ length: 100 }, (_, i) => i); rng.shuffle(p);
    return [
      deck('three diagonals, n = 12', band(12, 1), { shuffle: false }),
      deck('five diagonals, n = 20', band(20, 2), { old: true }),
      deck('plate 10 × 10', plate),
      deck('nine-point plate 10 × 10', patternRowsE(100, gridEdgesE(10, true))),
      deck('net 10 × 10', patternRowsE(100, netEdgesE(rng, 10)), { spread: 3 }),
      deck('plate, renumbered', renumberRowsE(plate, p)),
    ];
  },
  check(test, mem, info) {
    const { rowstart, col } = info.loaded, n = rowstart.length - 1;
    let worst = 0, where = '';
    for (let i = 0; i < n; i++) for (let k = rowstart[i]; k < rowstart[i + 1]; k++) {
      const a = test.sealed[k], e = Math.abs(mem.val[k] - a) / Math.abs(a);
      if (!(e <= worst)) { worst = Number.isFinite(e) ? e : Infinity; where = `val[${k}], the entry A[${i}, ${col[k]}]`; }
    }
    return verdict(worst, PROBE_TOL_E, PROBE_LABEL_E, worst > PROBE_TOL_E ? `The worst is ${where}` : '');
  },
  views: [{
    kind: 'spy', title: 'Your probes',
    about: 'One dot for each listed entry that val holds, coloured by the group of its column; a ring for one val does not hold yet.',
    data(test, mem, info) {
      const { rowstart, col } = info.loaded, n = rowstart.length - 1;
      const cells = zeros(n), base = zeros(n).map((r) => r.map(() => false));
      for (let i = 0; i < n; i++) for (let k = rowstart[i]; k < rowstart[i + 1]; k++) { cells[i][col[k]] = mem.val[k]; base[i][col[k]] = true; }
      const g = mem.group, ok = g.every((x) => Number.isInteger(x) && x >= 0);
      const used = ok ? new Set(g).size : 0;
      return { cells, base, ...(ok ? { groups: g } : {}), caption: ok ? `columns in ${used} group${used === 1 ? '' : 's'}` : 'no colours until every group[j] is 0 or more' };
    },
  }],
  par: { cycles: 18680, size: 28, error: 0 },
  solutions: {
    intended: { sources: { recoverall: RECOVERALL }, expect: 'pass' },
    naive: { sources: { recoverall: strideProbes(null) }, expect: 'fail', failsOn: 'plate 10 × 10' },
    'stride 3, as in THREE PROBES': { sources: { recoverall: strideProbes(3) }, expect: 'fail', failsOn: 'five diagonals, n = 20' },
    'one column a probe': { sources: { recoverall: strideProbes('n') }, expect: 'fail', failsOn: 'three diagonals, n = 12' },
    'first fit, last column first': { sources: { recoverall: orderedGreedy('n - 1 - t') }, expect: 'pass' },
    'first fit, jumbled order': { sources: { recoverall: orderedGreedy('(37 * t) % n') }, expect: 'fail', failsOn: 'plate 10 × 10' },
  },
};

// ---------------------------------------------------------------------------- 9.12 ★ RANKING

// The design asked for 10⁻³ on each share and on the sum. At 6 digits that is out of reach in the card's
// family: a sum of about 1,000 equal shares rounds the same way at every addition, and a ring of papers
// that cite each other keeps the error. Engine runs (round 3): the intended program reaches 3.8·10⁻³ on
// family members with at most 200 citations of one paper, 1.9·10⁻² with 996. Hence 10⁻² and the cap.
const RANK_TOL_E = 1e-2;
const RANK_SUM_TOL_E = 1e-2;
const RANK_MAX_CITED_E = 200;
const RANK_LABEL_E = 'for the worst paper, the difference from its true share, as a fraction of that share,';

/**
 * A citation index grown one paper at a time: each paper cites 1 to `per` earlier papers, chosen with
 * probability in proportion to 1 + the citations they have so far; a fraction `quiet` cite nothing.
 * Returns row lists (row i: the papers paper i cites).
 */
function citationRowsE(rng, n, per, quiet) {
  const rows = Array.from({ length: n }, () => []), tickets = [];
  for (let i = 0; i < n; i++) {
    if (i > 0 && rng.next() >= quiet) {
      const k = Math.min(i, rng.int(1, per)), set = new Set();
      while (set.size < k) set.add(tickets[rng.int(0, tickets.length - 1)]);
      rows[i] = [...set];
      tickets.push(...set);
    }
    tickets.push(i);
  }
  return rows;
}

/** The true shares in float64: the iteration with the lost share spread evenly, run to the last bit. */
export function rankingShares(rowstart, col) {
  const n = rowstart.length - 1;
  let s = new Array(n).fill(1 / n);
  for (let it = 0; it < 5000; it++) {
    let lost = 0;
    for (let i = 0; i < n; i++) if (rowstart[i + 1] === rowstart[i]) lost += s[i];
    const t = new Array(n).fill((0.15 + 0.85 * lost) / n);
    for (let i = 0; i < n; i++) {
      const c = rowstart[i + 1] - rowstart[i];
      for (let k = rowstart[i]; k < rowstart[i + 1]; k++) t[col[k]] += (0.85 * s[i]) / c;
    }
    const sum = t.reduce((a, b) => a + b, 0), change = t.reduce((m, v, j) => Math.max(m, Math.abs(v / sum - s[j])), 0);
    s = t.map((v) => v / sum);
    if (change <= 1e-16) break;
  }
  return s;
}
const rankingCacheE = new WeakMap();
const rankingTruthE = (test, rowstart, col) => {
  if (!rankingCacheE.has(test)) rankingCacheE.set(test, rankingShares(rowstart, col));
  return rankingCacheE.get(test);
};

const SHARES = `s[:] = 1.0 / n
for it in range(200):
    lost = 0.0
    for i in range(n):
        if rowstart[i + 1] == rowstart[i]:
            lost += s[i]
    t[:] = (0.15 + 0.85 * lost) / n
    for i in range(n):
        c = rowstart[i + 1] - rowstart[i]
        if c > 0:
            p = 0.85 * s[i] / c
            for k in range(rowstart[i], rowstart[i + 1]):
                t[col[k]] += p
    e = 0.0
    for j in range(n):
        e = max(e, abs(t[j] - s[j]) / t[j])
    s[:] = t
    if e <= 0.0001:
        return
`;
/** Pass 0.85 along the citations and add 0.15/n: the share of papers that cite nothing is lost. */
const SHARES_LEAKY = SHARES.replace(/    lost = 0\.0\n[\s\S]*?    t\[:\] = \(0\.15 \+ 0\.85 \* lost\) \/ n\n/, '    t[:] = 0.15 / n\n');
/** The same, then every share divided by the total: a sound repair (the shares are right up to a common factor). */
const SHARES_SCALED = `${SHARES_LEAKY.replace('        return\n', '        break\n')}tot = 0.0
for j in range(n):
    tot += s[j]
s[:] = s / tot
`;
/** A paper that cites nothing keeps 0.85 of its own share: the total stays 1, but the shares are wrong. */
const SHARES_KEEPS = SHARES_LEAKY.replace('        if c > 0:\n', '        if c == 0:\n            t[i] += 0.85 * s[i]\n        if c > 0:\n');
/** A fixed number of rounds and no test of the change. */
const SHARES_FIXED = (rounds) => SHARES.replace('range(200)', `range(${rounds})`)
  .replace('    e = 0.0\n    for j in range(n):\n        e = max(e, abs(t[j] - s[j]) / t[j])\n', '').replace('    if e <= 0.0001:\n        return\n', '');
/** Pass 0.85 along the citations, add 0.15/n, then divide by the total every round: the total is 1, but the lost share goes to every paper in proportion to its own share. */
const SHARES_RESCALED = SHARES_LEAKY.replace('    e = 0.0\n', '    tot = 0.0\n    for j in range(n):\n        tot += t[j]\n    t[:] = t / tot\n    e = 0.0\n');

export const ranking = {
  id: 'ranking', chapter: 9, order: 12, title: 'RANKING', optional: true,
  brief: card({
    ret: `Set <code>s</code> to the shares of the n papers: n numbers that sum to 1, such that
s[j] &minus; 0.85 &times; (the share passed to paper j) is the same number for every paper j.`,
    given: `<code>rowstart</code> and <code>col</code> list the citations, paper by paper: paper i
cites the papers col[k] for k from rowstart[i] to rowstart[i + 1] &minus; 1, so it cites
c[i] = rowstart[i + 1] &minus; rowstart[i] papers. <code>rowstart</code> has n + 1 entries, with
rowstart[0] = 0 and rowstart[n] = nz, the length of <code>col</code>. A paper may cite nothing
(c[i] = 0); no paper cites itself or the same paper twice, and no paper is cited by more than
${RANK_MAX_CITED_E} papers. The share passed to paper j is the sum of s[i]/c[i] over the papers i that
cite j (0 if none does). <code>n</code> is the length of <code>s</code>, n &le; 1,000, and
nz &le; 5,000. <code>t</code> is a spare vector of n entries. Both
<code>s</code> and <code>t</code> may hold old numbers when your routine starts.`,
    accept: `|s[0] + &hellip; + s[n &minus; 1] &minus; 1| &le; 10<sup>&minus;2</sup>, and
|s[j] &minus; s*[j]| &le; 10<sup>&minus;2</sup> &times; s*[j] for every j, where s* is the exact
solution of the task`,
    acceptPlain: `The shares must sum to 1 within 0.01, and every share must be within 1 % of the true
share.`,
    from: 'Science Abstracts, citation index',
    body: `<p>The index wants one number for each paper: the share of a reader's time spent on it,
for a reader who picks up a paper, follows one of its citations chosen at random 85 times in 100, and
otherwise picks up any paper at random. We have the citations punched paper by paper.</p>`,
    acceptedNote: `These shares are PageRank (Brin and Page, 1998), with the damping 0.85 they used.
A paper that cites nothing is a dangling node, and spreading its share evenly is the usual
remedy.`,
  }),
  hints: [
    `<p>Starting from s[j] = 1/n and repeating t[j] = 0.15/n + 0.85 &times; (the share passed to
paper j), then s = t, passes <em>every paper cites</em>. On <em>papers citing nothing</em> (6 papers,
of which papers 0 and 4 cite nothing) the check reports that the shares sum to 0.2818, not 1. Step
through it and look at the total of s after each round (the picture "Your shares" prints it under the
plot): it starts at 1 and is 0.7167, 0.4959 and 0.3253 after the first three rounds, then 0.2818 from
the fourth round on.</p>`,
    `<p>A paper that cites nothing passes its share to no one. In a round, the papers hand on 0.85
times the shares of the papers that cite something, and 0.15 is added back, so the total drops by
0.85 times the shares of the papers that cite nothing. The card allows any amount to be added to every
paper, as long as it is the same amount for all of them.</p>`,
    `<p>In each round, first add up L, the shares of the papers that cite nothing. Set every
t[j] = (0.15 + 0.85&middot;L)/n. Then for each paper i that cites something, add
0.85&middot;s[i]/c[i] into t[col[k]] for each paper col[k] it cites. Copy t into s. The total of s
then stays 1 (up to rounding), and the rounds settle: the remaining error falls by about a factor 0.85
each round. Stop when no share changes by more than 1/10,000 of itself in a round. On these decks
that takes 10 to 57 rounds.</p>`,
  ],
  notes: {
    tips: [
      { id: 'sum', on: 'checked', accepted: false, failedDeck: 'papers citing nothing',
        html: `In <em>papers citing nothing</em>, papers 0 and 4 cite nothing: rowstart[1] = rowstart[0]
and rowstart[5] = rowstart[4].` },
    ],
  },
  precision: P, features: ['vector'], library: [], dims: [], exports: [],
  limits: { stepsPerTest: 2e7 },
  routines: [{ name: 'shares', params: [vector('rowstart', 'in', ['n+1'], 'int'), vector('col', 'in', ['nz'], 'int'), vector('s', 'out'), vector('t', 'scratch')], starter: '' }],
  tests(rng) {
    const deck = (name, rows, old = false) => {
      const n = rows.length, rowstart = [0], col = [];
      for (const r of rows) { const cs = [...r]; rng.shuffle(cs); col.push(...cs); rowstart.push(col.length); }
      return { name, dims: { n, nz: col.length }, inputs: { rowstart, col, ...(old ? { s: new Array(n).fill(9), t: new Array(n).fill(9) } : {}) } };
    };
    return [
      deck('every paper cites', [[1], [2, 3], [0], [0, 2]]),
      deck('papers citing nothing', [[], [0], [0, 1], [1], [], [2, 3, 4]], true),
      deck('random, n = 30', citationRowsE(rng, 30, 3, 0.1)),
      deck('random, n = 200', citationRowsE(rng, 200, 4, 0.05)),
      deck('many cite nothing', citationRowsE(rng, 200, 4, 0.3)),
      deck('a long chain', Array.from({ length: 300 }, (_, i) => (i === 0 ? [] : [i - 1]))),
      deck('random, n = 1000', citationRowsE(rng, 1000, 5, 0.2)),
    ];
  },
  check(test, mem, info) {
    const { rowstart, col } = info.loaded, n = rowstart.length - 1, truth = rankingTruthE(test, rowstart, col);
    const sum = mem.s.reduce((a, b) => a + b, 0);
    if (!Number.isFinite(sum)) return { ok: false, label: RANK_LABEL_E, message: 's holds a number that is not finite' };
    if (!(Math.abs(sum - 1) <= RANK_SUM_TOL_E)) {
      return { ok: false, label: RANK_LABEL_E, message: `your shares sum to ${fmtMeasure(sum, 4)}; they must sum to 1, within 0.01` };
    }
    let worst = 0, where = 0;
    for (let j = 0; j < n; j++) {
      const e = Math.abs(mem.s[j] - truth[j]) / truth[j];
      if (!(e <= worst)) { worst = e; where = j; }
    }
    return verdict(worst, RANK_TOL_E, RANK_LABEL_E, worst > RANK_TOL_E ? `The worst is s[${where}]` : '');
  },
  views: [{
    kind: 'plot', title: 'Your shares',
    about: 'The share in s of each paper, on a log scale. The dashed line is 0.15/n.',
    data(test, mem, info) {
      const n = info.loaded.rowstart.length - 1, sum = mem.s.reduce((a, b) => a + b, 0);
      return {
        x: mem.s.map((_, j) => j), series: [{ label: 'your share', y: mem.s }], points: true, logy: true, floor: 1e-6,
        lines: [{ y: 0.15 / n, label: '0.15/n' }], xlabel: 'paper', caption: `the shares sum to ${fmtMeasure(sum, 6)}`,
      };
    },
  }],
  par: { cycles: 438199, size: 19, error: 0.0081 },
  solutions: {
    intended: { sources: { shares: SHARES }, expect: 'pass' },
    naive: { sources: { shares: SHARES_LEAKY }, expect: 'fail', failsOn: 'papers citing nothing' },
    'a paper citing nothing keeps its share': { sources: { shares: SHARES_KEEPS }, expect: 'fail', failsOn: 'papers citing nothing' },
    'fifteen rounds': { sources: { shares: SHARES_FIXED(15) }, expect: 'fail', failsOn: 'a long chain' },
    'loses the share, then scales to 1': { sources: { shares: SHARES_SCALED }, expect: 'pass' },
    'loses the share, rescales every round': { sources: { shares: SHARES_RESCALED }, expect: 'fail', failsOn: 'papers citing nothing' },
  },
};

const SECTION_E = [threeProbes, probesByPattern, ranking];
const FAMILY_E = { 'three-probes': [90, 1e-3, 1e3], 'probes-by-pattern': [1000, 1e-3, 1e3], ranking: [5000, 1, 5000] };
// ============================================================================ end of SECTION E

export const jobs = [lists, otherWay, envelope, ...SECTION_B, ...SECTION_C, ...SECTION_D, ...SECTION_E];

export const family = {
  // [largest dimension (n, nz or ns), smallest nonzero size, largest size]; index lists count as numbers here
  lists: [4000, 1e-6, 1e6], 'other-way': [4000, 1e-6, 1e6], envelope: [20000, 1e-3, 1e5],
  ...FAMILY_B, ...FAMILY_C, ...FAMILY_D, ...FAMILY_E,
};
