// Track 9 · Patterns (Mark III, 6 digits, vector unit). Most matrices arrive as lists of their nonzero
// entries. Design: docs/expansion/track-09.md; departures from it are listed in the chapter's report
// and in the comments at each job.
import { ref } from '../engine/index.js';
import { card, round, verdict, vector, scalar, matrix, fmtMeasure } from './util.js';

const P = 6;
export const r6 = (x) => round(x, P);
const n0 = (x) => x.toLocaleString('en-US');

export const chapter = {
  id: 'ch9', number: 9, title: 'Sparse matrices', machine: 'Mark III', precision: P, track: 'patterns', after: [2],
  intro: `<p>Most matrices in this chapter are sparse (most of their entries are zero) and arrive in compressed sparse row (CSR) form: their nonzero entries, listed row by row. Some jobs also limit steps or calls.</p>`,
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


// ============================================================================ 9.1 LISTS

const LIST_TOL = 1e-3;
const LIST_LABEL = 'the worst entry of y\'s error, as a fraction of the sum of the sizes of its products,';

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
          const what = transpose ? 'column' : 'row';
          return { ok: false, label: LIST_LABEL, message: `y[${i}] is ${fmtMeasure(y, 6)}; every product in ${what} ${i} of A is 0, so it must be 0` };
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

/**
 * A random pattern of n rows with one row (`row`) and one column (`column`) holding the card's
 * largest count, 20 entries each; every other row and column keeps at most 6.
 */
function crowdedLists(rng, n, row, column) {
  const A = randomLists(rng, n, 2, { cap: 4 });
  const value = () => { for (;;) { const v = r6(rng.uniform(-5, 5)); if (Math.abs(v) >= 0.01) return v; } };
  const pick = (skip) => { const ks = Array.from({ length: n }, (_, k) => k).filter((k) => k !== skip); rng.shuffle(ks); return [skip, ...ks.slice(0, 19)]; };
  A[row].fill(0);
  for (const j of pick(column)) A[row][j] = value();
  for (let i = 0; i < n; i++) if (i !== row) A[i][column] = 0;
  for (const i of pick(row).slice(1)) A[i][column] = value();
  return A;
}

const LISTMUL = `n = len(x)
for i in range(n):
    s = 0.0
    for k in range(rowstart[i], rowstart[i + 1]):
        s += val[k] * x[col[k]]
    y[i] = s
`;

export const lists = {
  id: 'lists', chapter: 9, order: 1, title: 'LISTS',
  brief: card({
    summary: 'Multiply a sparse matrix in CSR form by a vector',
    task: `Set <code>y</code> = A&middot;x, where A is n &times; n and given in CSR form.`,
    accept: `The error in each y[i] is at most 0.001 &times; &Sigma;<sub>j</sub> |A[i, j]&middot;x[j]|, so y[i] is exactly 0 where every product in row i is 0.`,
    inputs: `<code>y</code> arrives holding old numbers. A row of A can have no entries.`,
  }),
  intro: [
    { name: 'CSR form',
      text: `In compressed sparse row (CSR) form, row i of A is entries k = rowstart[i] to rowstart[i + 1] &minus; 1, with A[i, col[k]] = val[k]. Entries not listed are 0, and a row's columns come in any order.`,
      code: `# A = [[2, 0, 1], [0, 0, 0], [4, 5, 0]] can arrive as\n# rowstart = [0, 2, 2, 4], col = [2, 0, 1, 0], val = [1., 2., 5., 4.]\nfor k in range(rowstart[2], rowstart[3]):    # row 2\n    a = val[k]                               # A[2, col[k]]` },
  ],
  hints: [
    `<p>On <em>old numbers in y</em>, y arrives holding 7 in every entry, and row 2 of A has no entries. Adding products into y[i] leaves y[2] = 7 where it should be 0.</p>`,
    `<p>This is the CSR matrix&ndash;vector product: for each row i, start a sum at 0, add val[k]&middot;x[col[k]] over the row's entries, then store the sum in y[i]. That is 2 cycles per listed entry.</p>`,
  ],
  precision: P, features: [], library: [], dims: [],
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
    // Drawn after the others so that their numbers stay as they were, then shown in place. Zeros in x
    // where the row has other entries (x[0] = x[2] = 0), and x[4] far below 10⁻⁶: a routine that
    // skips row i when x[i] is 0, or treats a tiny x as 0, fails here.
    const zerosInX = deck('zeros in x', [[0, 2, 0, 0, 1], [3, 0, 0, 0, 0], [0, 0, 4, 1, 0], [0, 0, 0, 0, -2], [1, 0, 0, 5, 0]],
      { x: [0, 1.5, 0, 2.5, 3.1e-12] });
    // row 5 and column 7 hold 20 entries each, the card's largest count
    const crowded = deck('twenty in a row', crowdedLists(rng, 40, 5, 7));
    decks.splice(2, 0, zerosInX);
    decks.splice(decks.findIndex((d) => d.name === 'random, n = 60') + 1, 0, crowded);
    return decks;
  },
  check: productCheck(false),
  views: [spyOfA()],
  par: { cycles: 7878, size: 6, error: 0.00685 },
  reference: {
    listmul: `# Bureau standard routine: tests each entry for zero before multiplying
n = len(x)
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
      sources: { listmul: `n = len(x)\nfor i in range(n):\n    for k in range(rowstart[i], rowstart[i + 1]):\n        y[i] += val[k] * x[col[k]]\n` },
      expect: 'fail', failsOn: 'old numbers in y',
    },
    'skips empty rows': {
      sources: { listmul: `n = len(x)\nfor i in range(n):\n    if rowstart[i + 1] > rowstart[i]:\n        s = 0.0\n        for k in range(rowstart[i], rowstart[i + 1]):\n            s += val[k] * x[col[k]]\n        y[i] = s\n` },
      expect: 'fail', failsOn: 'old numbers in y',
    },
    'clears y first': {
      sources: { listmul: `n = len(x)\ny[:] = 0\nfor i in range(n):\n    for k in range(rowstart[i], rowstart[i + 1]):\n        y[i] += val[k] * x[col[k]]\n` },
      expect: 'pass',
    },
    'skips row i when x[i] is 0': {
      sources: { listmul: `n = len(x)\nfor i in range(n):\n    s = 0.0\n    if x[i] != 0:\n        for k in range(rowstart[i], rowstart[i + 1]):\n            s += val[k] * x[col[k]]\n    y[i] = s\n` },
      expect: 'fail', failsOn: 'zeros in x',
    },
    'treats a tiny x as 0': {
      sources: { listmul: `n = len(x)\nfor i in range(n):\n    s = 0.0\n    for k in range(rowstart[i], rowstart[i + 1]):\n        if abs(x[col[k]]) >= 1e-6:\n            s += val[k] * x[col[k]]\n    y[i] = s\n` },
      expect: 'fail', failsOn: 'zeros in x',
    },
    'first eight entries of a row': {
      sources: { listmul: `n = len(x)\nfor i in range(n):\n    s = 0.0\n    for k in range(rowstart[i], min(rowstart[i + 1], rowstart[i] + 8)):\n        s += val[k] * x[col[k]]\n    y[i] = s\n` },
      expect: 'fail', failsOn: 'twenty in a row',
    },
  },
};

// ============================================================================ 9.2 OTHER WAY

const STEPS_PER = 20;
const OTHERMUL = `n = len(x)
y[:] = 0
for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        y[col[k]] += val[k] * x[i]
`;
const GATHER_SEARCH = `for j in range(len(x)):
    s = 0.0
    for i in range(len(x)):
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] == j:
                s += val[k] * x[i]
    y[j] = s
`;

export const otherWay = {
  id: 'other-way', chapter: 9, order: 2, title: 'OTHER WAY',
  brief: card({
    summary: 'Multiply by the transpose of a matrix in CSR form',
    task: `Set <code>y</code> = A<sup>T</sup>&middot;x, that is y[j] = &Sigma;<sub>i</sub> A[i, j]&middot;x[i], where A is given in CSR form.`,
    accept: `The error in each y[j] is at most 0.001 &times; &Sigma;<sub>i</sub> |A[i, j]&middot;x[i]|, so y[j] is exactly 0 where every product in column j is 0.`,
    limit: `${STEPS_PER}&middot;(n + nz) steps per test, nz = len(col): ${n0(1900)} on <em>random, n = 20</em>, which lists 75 entries.`,
    inputs: `<code>y</code> arrives holding old numbers. A need not be symmetric, and a column can have no entries.`,
  }),
  intro: [
    { name: 'Steps',
      text: `A step is one statement run or one loop test (k + 1 tests for k passes). A slice store and <code>dot</code> add one step per entry, and the call to your routine is one step.`,
      code: `s = 0.0               # 1 step\nfor k in range(3):    # 4 steps: one per test\n    s += val[k]       # 3 steps\ny[:] = 0              # 1 + len(y) steps` },
  ],
  hints: [
    `<p>Searching every list for the entries of column j, once for each j, stops at the limit on <em>random, n = 20</em> (20 rows, 75 entries, ${n0(1900)} steps). It reads all nz entries for each of the n columns: ${n0(1500)} reads here, over 900,000 on <em>random, n = 400</em>.</p>`,
    `<p>y[j] needs column j of A, which is spread over many rows. Entry k of row i is A[i, col[k]], so val[k]&middot;x[i] (not x[col[k]]) is part of y[col[k]].</p>`,
    `<p>This is the transpose product by scattering: set y to 0, then read the lists once, row by row, adding val[k]&middot;x[i] into y[col[k]]. That is about 2.5 steps per listed entry.</p>`,
  ],
  precision: P, features: [], library: [], dims: [],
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
    // Drawn after the others so that their numbers stay as they were, then shown in place. Column 3
    // has no entries and y arrives holding 7s: a routine that clears only the listed columns fails.
    const emptyColumn = deck('an empty column', [[2, 0, 0, 0, 1], [0, 0, 3, 0, 0], [1, 0, 0, 0, 0], [0, 4, 0, 0, 2], [0, 0, 5, 0, 0]],
      { y: [7, 7, 7, 7, 7] });
    // row 5 and column 7 hold 20 entries each, the card's largest count
    const crowded = deck('twenty in a row', crowdedLists(rng, 40, 5, 7));
    // Round 5, drawn last: x[1] = 0 while row 3, whose x[3] is not 0, has an entry in column 1. A
    // routine that skips an entry when x[col[k]] is 0 (the x of the wrong side) loses y[1] here.
    const zeroInX = deck('a zero in x', [[2, 0, 1, 0], [0, 3, 0, 0], [1, 0, 0, 4], [0, 5, 0, 1]], { x: [1.5, 0, -2, 2.5] });
    decks.splice(2, 0, emptyColumn, zeroInX);
    decks.splice(decks.findIndex((d) => d.name === 'random, n = 60') + 1, 0, crowded);
    return decks;
  },
  check: productCheck(true),
  views: [spyOfA()],
  par: { cycles: 7842, size: 5, error: 0.00742 },
  reference: {
    othermul: `# Bureau standard routine: tests each entry for zero before multiplying
n = len(x)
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
      sources: { othermul: `n = len(x)\nfor i in range(n):\n    for k in range(rowstart[i], rowstart[i + 1]):\n        y[col[k]] += val[k] * x[i]\n` },
      expect: 'fail', failsOn: 'old numbers in y',
    },
    'clears y in a loop': {
      sources: { othermul: `n = len(x)\nfor j in range(n):\n    y[j] = 0\nfor i in range(n):\n    xi = x[i]\n    for k in range(rowstart[i], rowstart[i + 1]):\n        y[col[k]] += val[k] * xi\n` },
      expect: 'pass',
    },
    'clears only the listed columns': {
      sources: { othermul: `n = len(x)\nnz = len(col)\nfor k in range(nz):\n    y[col[k]] = 0\nfor i in range(n):\n    for k in range(rowstart[i], rowstart[i + 1]):\n        y[col[k]] += val[k] * x[i]\n` },
      expect: 'fail', failsOn: 'an empty column',
    },
    'first eight entries of a row': {
      sources: { othermul: `n = len(x)\ny[:] = 0\nfor i in range(n):\n    for k in range(rowstart[i], min(rowstart[i + 1], rowstart[i] + 8)):\n        y[col[k]] += val[k] * x[i]\n` },
      expect: 'fail', failsOn: 'twenty in a row',
    },
    'skips an entry when x[col[k]] is 0': {
      sources: { othermul: `n = len(x)\ny[:] = 0\nfor i in range(n):\n    for k in range(rowstart[i], rowstart[i + 1]):\n        if x[col[k]] != 0:\n            y[col[k]] += val[k] * x[i]\n` },
      expect: 'fail', failsOn: 'a zero in x',
    },
    'skips row i when x[i] is 0': {
      sources: { othermul: `n = len(x)\ny[:] = 0\nfor i in range(n):\n    if x[i] != 0:\n        for k in range(rowstart[i], rowstart[i + 1]):\n            y[col[k]] += val[k] * x[i]\n` },
      expect: 'pass',
    },
  },
};

// ============================================================================ 9.3 ENVELOPE

const ENV_TOL = 1e-2;
const ENV_FACTOR_TOL = 1e-2;
const ENV_LABEL = 'the worst residual of the three solves, as a fraction of |A|·|x| + |b|,';
const SMALL_CAP = 2000;
const ENV_RING_CAP = 3500;    // as the larger decks: the intended's cycles / 0.6, rounded up to 100 (2,042)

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

const ENVFACTOR = `n = len(iw)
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
const ENVSOLVE = `n = len(b)
for i in range(n):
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
const PACKFACTOR = `n = len(iw)
for i in range(n):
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
/** Drops every entry more than 25 columns left of the diagonal (Codex's shortcut; "a ring, n = 30" catches it). */
const ENVFACTOR_NEAR25 = ENVFACTOR.replace('        if col[k] < f:', '        if col[k] < f and col[k] >= i - 25:')
  .replace('        if col[k] <= i:', '        if col[k] <= i and col[k] >= i - 25:');
/** Copy A's envelope into w and sweep (Gauss–Seidel) in envsolve: no factor. */
const COPY_ONLY = ENVFACTOR.split('for i in range(n):\n    fi = iw[i]')[0];
const GS_SOLVE = (stop) => `n = len(b)
x[:] = 0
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
const ENVSOLVE_GATHER = `n = len(b)
for i in range(n):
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

/** A ring of n cells, each joined to the next and the last to the first, so row n − 1 reaches back to column 0; 5–50 % dominant. */
function ringSPD(rng, n) {
  const A = zeros(n);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, v = -r6(rng.uniform(0.5, 2)); A[i][j] = A[j][i] = v; }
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
  if (fe.reason) return { ok: false, label: ENV_LABEL, message: `w does not hold L in the layout: ${fe.reason}` };
  // L·Lᵀ cannot tell L from L with some rows' signs turned over: the card asks for a positive diagonal
  const lay = readLayout(mem.w, mem.iw, mem.jw, n);
  for (let i = 0; i < n; i++) {
    const d = lay.L(i, i);
    if (!(d > 0)) return { ok: false, label: ENV_LABEL, message: `L[${i}, ${i}] is ${fmtMeasure(d, 6)}; it must be positive` };
  }
  if (!(fe.error <= ENV_FACTOR_TOL)) {
    return { ok: false, label: ENV_LABEL, message: `w does not hold the factor: an entry of L·Lᵀ − A is ${fmtMeasure(fe.error)} of √(A[i, i]·A[j, j]); at most 0.01 is allowed` };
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
    summary: 'Factor A = L·Lᵀ in envelope storage, then solve A·x = b',
    task: `<code>envfactor</code>: store in <code>w</code> the Cholesky factor of A, the lower triangular L with positive diagonal and L&middot;L<sup>T</sup> = A. <code>envsolve</code>: set <code>x</code> so that A&middot;x = b, using only <code>w</code>, <code>iw</code>, <code>jw</code> and <code>b</code>.`,
    accept: `Every entry of L&middot;L<sup>T</sup> &minus; A within 0.01&middot;&radic;(A[i, i]&middot;A[j, j]), and each solve within 1% (see details).`,
    limit: `Each test's cycle limit covers one <code>envfactor</code> call and three <code>envsolve</code> calls: ${n0(SMALL_CAP)} when n &le; 10, ${n0(68700)} on <em>plate 10 × 12</em>.`,
    inputs: `A is symmetric positive definite. Its envelope (or profile) is, in each row i, the entries from f<sub>i</sub>, the first column with a nonzero entry, to the diagonal. <code>w</code> has at least &Sigma;<sub>i</sub> (i &minus; f<sub>i</sub> + 1) places, the size of the envelope; on <em>no room to spare</em> it has exactly that many.`,
    detail: `<p>On the other tests with n &le; 10, w has room for the whole lower triangle, n(n + 1)/2 places. On the larger ones it has less: ${n0(1547)} places on <em>plate 10 × 12</em>, where the triangle needs ${n0(7260)}. <code>w</code>, <code>iw</code> and <code>jw</code> start at 0. The machine calls envfactor once, then envsolve with three different b.</p>
<p>L is read from w in the layout of the intro, over the stored rows and A's nonzero entries. Each solve passes when |b &minus; A&middot;x|<sub>max</sub> &le; 0.01 &times; (|A|<sub>&infin;</sub>&middot;|x|<sub>max</sub> + |b|<sub>max</sub>).</p>`,
  }),
  intro: [
    { name: 'Rows of L in w',
      text: `In envelope storage, row i of L is stored from column iw[i] to the diagonal, starting at w[jw[i]]. Entries left of column iw[i] are 0.`,
      code: `for i in range(len(iw)):\n    f = iw[i]\n    a = w[jw[i]]            # L[i, f], the row's first entry\n    d = w[jw[i] + i - f]    # L[i, i], its last; L[i, j] is w[jw[i] + j - f]` },
  ],
  hints: [
    `<p>Storing the whole lower triangle stops on <em>plate 10 × 12</em> with an index out of range for w: w has ${n0(1547)} places and the triangle needs ${n0(7260)}. In the picture "Pattern of A", A has bandwidth 12: every nonzero entry lies within 12 columns of the diagonal.</p>`,
    `<p>L[i, j] = (A[i, j] &minus; &Sigma;<sub>k&lt;j</sub> L[i, k]&middot;L[j, k]) / L[j, j], so where A[i, j] and everything left of it in row i of L is 0, L[i, j] is 0 too. Fill-in (entries of L where A is 0) appears only inside the envelope, so row i of L needs room only from A's first nonzero column in row i to the diagonal.</p>`,
    `<p>This is Cholesky factorization in envelope (skyline) storage: in envfactor, set iw[i] to that first column and put the rows end to end in w (jw[0] = 0, and each row starts where the one before ended), copy row i of A into its span (0 elsewhere), then work each row left to right, summing over k from max(iw[i], iw[j]) to j &minus; 1, with L[i, i] = sqrt(A[i, i] &minus; &Sigma; L[i, k]<sup>2</sup>). In envsolve, solve L&middot;y = b by forward substitution, then L<sup>T</sup>&middot;x = y by back substitution: once x[i] is known, subtract x[i]&middot;L[i, k] from entry k for each earlier column k in row i's span.</p>`,
  ],
  precision: P, features: [], library: [], dims: [],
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
  limits: { cyclesStated: true, stepsStated: true, stepsPerTest: 5e7 },
  tests(rng) {
    const deck = (name, A, { ns = null, cap = SMALL_CAP } = {}) => {
      const c = toCSR(A, { rng }), n = A.length, B = [0, 1, 2].map(() => rhs(rng, n));
      return { name, dims: { n, nz: c.col.length, ns: ns ?? (profile(A) + n) }, inputs: { ...c, x: new Array(n).fill(9) }, B, cycleCap: cap };
    };
    const packed = (n) => (n * (n + 1)) / 2;
    const decks = [
      deck('three by three', [[4, 2, 0], [2, 5, 1], [0, 1, 3]], { ns: packed(3) }),
      deck('a long reach', [[4, 0, 0, 1], [0, 4, 0, 0], [0, 0, 4, 1], [1, 0, 1, 4]], { ns: packed(4) }),
      deck('one unknown', [[2.5]], { ns: 1 }),
      deck('ragged, n = 10', raggedSPD(rng, 10, 6), { ns: packed(10) }),
      deck('plate 10 × 12', leakingPlate(10, 12), { cap: 68700 }),
      deck('ragged, n = 60', raggedSPD(rng, 60, 12), { cap: 16100 }),
      deck('ragged, n = 150', raggedSPD(rng, 150, 25), { cap: 108400 }),
    ];
    // Drawn after the others so that their numbers stay as they were, then shown after the plate (so
    // the packed triangle still fails first on the plate, as memo 1 says): row 29 reaches back to
    // column 0, so a factor that drops entries far below the diagonal fails here.
    decks.splice(5, 0, deck('a ring, n = 30', ringSPD(rng, 30), { cap: ENV_RING_CAP }));
    // Round 5, drawn last. "no room to spare": w has exactly the envelope's places, so a routine that
    // stores the whole triangle when n is small, or pads its rows, runs out of w (shown after the plate,
    // where memo 1's packed triangle still fails first). "a zero in b": the third loading has a 0 in a
    // row that reaches back, so a solve that sets x[i] = 0 where b[i] = 0 fails.
    const tight = raggedSPD(rng, 10, 5);
    const zeroB = deck('a zero in b', [[5, 1, 0, 2], [1, 4, 1, 0], [0, 1, 3, 1], [2, 0, 1, 6]], { ns: packed(4) });
    zeroB.B[2][3] = 0;
    decks.splice(3, 0, zeroB);
    decks.splice(decks.findIndex((d) => d.name === 'plate 10 × 12') + 1, 0, deck('no room to spare', tight, { ns: profile(tight) }));
    return decks;
  },
  check: envCheck,
  views: [
    spyOfA(),
    { kind: 'spy', title: 'Your factor L', about: 'L as read from w through iw and jw. Fill-in (entries where A is 0) is in the warning colour; cells outside the stored rows are hatched.',
      data(test, mem, info) {
        const { rowstart, col, val } = info.loaded, n = rowstart.length - 1;
        const lay = readLayout(mem.w, mem.iw, mem.jw, n);
        if (!lay.L) return null;
        const A = fromCSR(rowstart, col, val, n);
        const cells = zeros(n).map((r, i) => r.map((_, j) => (j > i ? 0 : j < lay.rows[i].f ? null : lay.L(i, j))));
        return { cells, base: A.map((r, i) => r.map((v, j) => j <= i && v !== 0)), caption: `w has ${n0(mem.w.length)} places` };
      } },
  ],
  par: { cycles: 119958, size: 38, error: 0.000267 },
  reference: {
    envfactor: `# Bureau standard routine: tests each product for zero before subtracting it
n = len(iw)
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
n = len(b)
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
    'drops entries far below the diagonal': { sources: { envfactor: ENVFACTOR_NEAR25, envsolve: ENVSOLVE }, expect: 'fail', failsOn: 'a ring, n = 30' },
    'whole triangle when n ≤ 10': { sources: { envfactor: 'if len(iw) <= 10:\n' + PACKFACTOR.replace(/^/gm, '    ').trimEnd() + '\n    return\n' + ENVFACTOR, envsolve: ENVSOLVE }, expect: 'fail', failsOn: 'no room to spare' },
    'rows started at even places': { sources: { envfactor: ENVFACTOR.replace('    jw[i] = pos\n', '    pos += pos % 2\n    jw[i] = pos\n'), envsolve: ENVSOLVE }, expect: 'fail', failsOn: 'no room to spare' },
    'x[i] = 0 where b[i] is 0': { sources: { envfactor: ENVFACTOR, envsolve: ENVSOLVE.replace(`    s = b[i]
    if fi < i:
        s -= dot(w[jw[i]:jw[i] + i - fi], x[fi:i])
    x[i] = s / w[jw[i] + i - fi]
for i in range(n - 1`, `    if b[i] == 0:
        x[i] = 0
        continue
    s = b[i]
    if fi < i:
        s -= dot(w[jw[i]:jw[i] + i - fi], x[fi:i])
    x[i] = s / w[jw[i] + i - fi]
for i in range(n - 1`) }, expect: 'fail', failsOn: 'a zero in b' },
    'negative diagonal': { sources: { envfactor: ENVFACTOR.replace('w[jw[i] + i - fi] = sqrt(s)', 'w[jw[i] + i - fi] = -sqrt(s)'), envsolve: ENVSOLVE }, expect: 'fail', failsOn: 'three by three' },
  },
};

// ============================================================================ SECTION B: 9.4 RENUMBER, 9.5 FEWEST NEW ENTRIES
// Networks shared by 9.4 and 9.5: a graph's matrix (weights on the links, the diagonal raised above
// the row's sum), numbered at random. A numbering p is new → old: p[r] is the old index of the
// unknown numbered r, so the renumbered matrix is B[r][s] = A[p[r]][p[s]].
// Departures from the design (docs/expansion/track-09.md §2.4, §2.5), with the engine figures, are in
// the comments at each job.

/** A network matrix: link weights from [0.5, 3] to 3 digits (1 when rng is null); A[i][i] = max(1.02·s, s + 0.2) for the row's link sum s. */
export function netMatrix(n, edges, rng) {
  const A = zeros(n);
  for (const [a, b] of edges) { if (a !== b) { const c = rng ? round(rng.uniform(0.5, 3), 3) : 1; A[a][b] = A[b][a] = -c; } }
  for (let i = 0; i < n; i++) { const s = A[i].reduce((t, v, j) => (j === i ? t : t - v), 0); A[i][i] = r6(Math.max(1.02 * s, s + 0.2)); }
  return A;
}
const netChain = (n) => Array.from({ length: n - 1 }, (_, i) => [i, i + 1]);
const netStar = (n) => Array.from({ length: n - 1 }, (_, i) => [0, i + 1]);
const netWheel = (k) => Array.from({ length: k }, (_, i) => [[k, i], [i, (i + 1) % k]]).flat();
/** A triangulated survey net, m × mc stations: each square of the grid cut by one diagonal at random. */
function netTriangles(rng, m, mc = m) {
  const id = (i, j) => i * mc + j, e = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) {
    if (j + 1 < mc) e.push([id(i, j), id(i, j + 1)]);
    if (i + 1 < m) e.push([id(i, j), id(i + 1, j)]);
    if (i + 1 < m && j + 1 < mc) e.push(rng.next() < 0.5 ? [id(i, j), id(i + 1, j + 1)] : [id(i, j + 1), id(i + 1, j)]);
  }
  return e;
}
/** An m × m grid of unknowns, each linked to the ones beside it. */
function netGrid(m) {
  const id = (i, j) => i * m + j, e = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { if (j + 1 < m) e.push([id(i, j), id(i, j + 1)]); if (i + 1 < m) e.push([id(i, j), id(i + 1, j)]); }
  return e;
}
/** A c × c grid of mains with feeder trees (up to `depth` levels, 1 to `branch` children each) hung from every junction. */
function netFeeders(rng, c, depth, branch) {
  const e = netGrid(c);
  let n = c * c;
  const grow = (parent, d) => { if (d === 0) return; const kids = rng.int(1, branch); for (let t = 0; t < kids; t++) { const v = n++; e.push([parent, v]); grow(v, d - 1); } };
  for (let k = 0; k < c * c; k++) grow(k, depth);
  return { n, e };
}
/** The same matrix numbered at random; `keep(q)` may refuse a numbering (q new → old), and another is drawn. */
function netScramble(rng, A, keep = () => true) {
  const q = A.map((_, i) => i);
  do rng.shuffle(q); while (!keep(q));
  return permute(A, q);
}

/** Each row's links in list order (the diagonal left out), from row lists. */
function netLinks({ rowstart, col }) {
  const n = rowstart.length - 1;
  return Array.from({ length: n }, (_, i) => { const s = []; for (let k = rowstart[i]; k < rowstart[i + 1]; k++) if (col[k] !== i) s.push(col[k]); return s; });
}
/** Breadth-first order from s, taking links in list order, or (byFewest) each row's new links sorted stably by their number of links. */
function netBreadth(nb, s, byFewest = false) {
  const seen = new Array(nb.length).fill(false), q = [s];
  seen[s] = true;
  for (let h = 0; h < q.length; h++) {
    const fresh = nb[q[h]].filter((j) => !seen[j]);
    if (byFewest) fresh.sort((a, b) => nb[a].length - nb[b].length);
    for (const j of fresh) { seen[j] = true; q.push(j); }
  }
  return q;
}
/** RENUMBER's far start, as its intended program finds it: from 0, repeat breadth-first passes, moving to the farthest unknown with fewest links, until the depth stops growing. */
function netFarStart(nb) {
  let s0 = 0, depth = -1;
  for (let rnd = 0; rnd < nb.length; rnd++) {
    const lev = new Array(nb.length).fill(0), q = [s0];
    lev[s0] = 1;
    for (let h = 0; h < q.length; h++) for (const j of nb[q[h]]) if (!lev[j]) { lev[j] = lev[q[h]] + 1; q.push(j); }
    const d = lev[q[q.length - 1]];
    if (d <= depth) break;
    depth = d;
    let c = q[q.length - 1];
    for (const j of q) if (lev[j] === d && nb[j].length < nb[c].length) c = j;
    s0 = c;
  }
  return s0;
}
/** The first unknown with fewest links. */
const netFewestStart = (nb) => nb.reduce((s, l, i) => (l.length < nb[s].length ? i : s), 0);
/** Numberings p (new → old) of a deck's lists, exactly as the order-code programs below compute them. */
export const NUMBERINGS = {
  /** 9.4's intended: breadth-first from the far start, reversed. */
  far: (nb) => netBreadth(nb, netFarStart(nb)).reverse(),
  /** The same with each row's new links taken fewest-links first (9.4's passing variant). */
  farFewest: (nb) => netBreadth(nb, netFarStart(nb), true).reverse(),
  /** 9.4's v1: breadth-first from the first unknown with fewest links, reversed. */
  fewestStart: (nb) => netBreadth(nb, netFewestStart(nb)).reverse(),
  /** v1 not reversed. */
  forward: (nb) => netBreadth(nb, netFewestStart(nb)),
};
export const netNumbering = (lists, kind) => NUMBERINGS[kind](netLinks(lists));

/** The envelope of the lists' matrix renumbered by p: the sum over rows r of (r − first column + 1), the places envfactor needs. */
export function envelopeOf({ rowstart, col }, p) {
  const n = p.length, inv = new Array(n);
  p.forEach((o, r) => { inv[o] = r; });
  let total = 0;
  for (let r = 0; r < n; r++) {
    let f = r;
    for (let k = rowstart[p[r]]; k < rowstart[p[r] + 1]; k++) f = Math.min(f, inv[col[k]]);
    total += r - f + 1;
  }
  return total;
}

/** Null when p lists each of 0 … n − 1 once; else the first problem, in the player's words. */
export function numberingProblem(p, n) {
  if (!p || p.length !== n) return 'p does not have n entries';
  const at = new Array(n).fill(-1);
  for (let r = 0; r < n; r++) {
    const v = p[r];
    if (!Number.isInteger(v) || v < 0 || v >= n) return `p[${r}] is ${v}, which is not one of 0 to ${n - 1}`;
    if (at[v] >= 0) return `p[${at[v]}] and p[${r}] are both ${v}`;
    at[v] = r;
  }
  return null;
}

/**
 * The pattern of the factor L of the lists' matrix renumbered by p: for each row r, the columns
 * s < r where L[r, s] is not zero (by the elimination tree, in time proportional to the entries of L).
 */
export function factorRows({ rowstart, col }, p) {
  const n = p.length, inv = new Int32Array(n);
  p.forEach((o, r) => { inv[o] = r; });
  const parent = new Int32Array(n).fill(-1), anc = new Int32Array(n).fill(-1), mark = new Int32Array(n).fill(-1), rows = [];
  for (let r = 0; r < n; r++) {
    const row = [], o = p[r];
    mark[r] = r;
    for (let k = rowstart[o]; k < rowstart[o + 1]; k++) {
      const s = inv[col[k]];
      if (s >= r) continue;
      for (let i = s; i !== -1 && i < r;) { const up = anc[i]; anc[i] = r; if (up === -1) { parent[i] = r; break; } i = up; }
      for (let j = s; mark[j] !== r; j = parent[j]) { row.push(j); mark[j] = r; }
    }
    rows.push(row);
  }
  return rows;
}
/** Entries below the diagonal in each column of L. */
export function columnCounts(rows) {
  const c = new Array(rows.length).fill(0);
  for (const row of rows) for (const s of row) c[s]++;
  return c;
}
/** The Bureau's charge for factoring and solving with column counts c: Σ (8 + 4c + c(c + 1)) + 4·Σ c + 8n. */
export const tariff = (counts) => counts.reduce((s, c) => s + 8 + 4 * c + c * (c + 1) + 4 * c + 8, 0);
export const tariffOf = (lists, p) => tariff(columnCounts(factorRows(lists, p)));

/** For each elimination step t in the order p, the new entries it creates: pairs of p[t]'s later neighbours not yet joined. */
export function freshPerStep({ rowstart, col }, p) {
  const n = p.length, inv = new Array(n), g = new Uint8Array(n * n), fresh = new Array(n);
  p.forEach((o, r) => { inv[o] = r; });
  for (let i = 0; i < n; i++) for (let k = rowstart[i]; k < rowstart[i + 1]; k++) if (col[k] !== i) g[inv[i] * n + inv[col[k]]] = 1;
  for (let t = 0; t < n; t++) {
    const later = [];
    for (let j = t + 1; j < n; j++) if (g[t * n + j]) later.push(j);
    let f = 0;
    for (let a = 0; a < later.length; a++) for (let b = a + 1; b < later.length; b++) {
      const u = later[a], v = later[b];
      if (!g[u * n + v]) { g[u * n + v] = g[v * n + u] = 1; f++; }
    }
    fresh[t] = f;
  }
  return fresh;
}

/**
 * The lower half of the lists' matrix renumbered by p, for a spy: entries of B as numbers, entries
 * the factor creates as 1 (outside `base`), and with `hatch` the cells left of a row's first entry as
 * null (outside the envelope, not stored).
 */
function lowerSpy(lists, p, { hatch }) {
  const { rowstart, col, val } = lists, n = p.length, inv = new Array(n);
  p.forEach((o, r) => { inv[o] = r; });
  const cells = zeros(n), base = cells.map((row) => row.map(() => false)), rows = factorRows(lists, p);
  let envelope = 0;
  for (let r = 0; r < n; r++) {
    let f = r;
    for (const s of rows[r]) { cells[r][s] = 1; f = Math.min(f, s); }
    for (let k = rowstart[p[r]]; k < rowstart[p[r] + 1]; k++) { const s = inv[col[k]]; if (s <= r) { cells[r][s] = val[k]; base[r][s] = true; } }
    if (hatch) for (let s = 0; s < f; s++) cells[r][s] = null;
    envelope += r - f + 1;
  }
  return { cells, base, rows, envelope };
}
const netIdentity = (n) => Array.from({ length: n }, (_, i) => i);

// ============================================================================ 9.4 RENUMBER
// Departures from the design (§2.4), with engine figures at 6 digits:
// - The cycle limit is stated as 30·ns per deck; the design's ⌈1.3 × intended / 0.6⌉ is not a rule a card
//   can state. The intended uses at most 55 % of it (feeders 110,026 / 198,660). Composed with the
//   Bureau's envfactor and envsolve (bureauLibrary) it passes every deck within 61 % (the centre leaf,
//   137,649 / 224,400); the stand-ins cost 1.11–1.39 × the intended's library calls, and 0.66 × on the
//   feeders, whose envelope is mostly zeros that the stand-ins skip.
// - ns = ⌈1.7 × max(envelope of the intended numbering, envelope of the same with each row's new links
//   taken fewest first)⌉: the second is reverse Cuthill–McKee from the intended's far start, the
//   design's P_RCM. Both use 55–59 % of ns.
// - On the centre leaf a centre unknown of the grid is unknown 0, so the other natural start (breadth-
//   first from unknown 0, reversed) fails there like v1: it needs 8,249 places, v1 8,196, w has 7,480.
//   (304 of the 325 starts fit; only those near the centre fail.)
// - The exchange's hub is drawn into the first half of the given numbering, so A as given needs 782
//   places against 135. A as given fails every deck with an index out of range for w.
// - Round 4 (Codex accuracy review): the step limit is stated, 50,000,000 a deck as in FEWEST (it was an
//   unstated 20,000,000); a local search that recomputes the whole envelope per swap (64 M) is over it,
//   one that recomputes only the rows a swap touches (2.8 M) fits; p arrives holding 9s, so a
//   routine must write every entry; the card promises some numbering fits in ns / 1.7.
// - Round 5 (second review): a seventh deck, survey net n = 36 (drawn last, shown third), has about a
//   quarter of its links positive, so copying each link as −|A[i, j]| fails (ERROR 27.9; intended 3,466
//   / 11,550 cycles, composed with the Bureau 4,303). Memo 3 says the numbering is shown to fit these
//   decks only: on a 127-unknown binary tree in heap order it needs 1,239 places, a depth-first
//   postorder 511 (with ns = 869 the intended faults in envfactor; notes-b/r5/rn_tree.mjs).

const RN_TOL = 1e-2;
const RN_PER_PLACE = 30;      // the cycle limit: 30 cycles per place of w
const RN_NS = 1.7;            // w holds 1.7 × the larger envelope of two good numberings (the author's; not on the card)
const RN_LABEL = 'the residual as a fraction of |A|·|x| + |b|,';
const RN_STEPS = 5e7;         // the step limit, stated (50 M, as FEWEST; a runaway loop stops in ~2.5 s): the intended takes at most 123,878 steps a deck; a search that tries
                              // swaps up to 15 apart and works the whole envelope out afresh for each takes 64,431,049 on the
                              // centre leaf (notes-b/r4/rn_full.mjs; one that works out only the rows a swap touches, 2,802,825)

/** The far start of the intended program, in order code. */
const RN_FARSTART = `n = len(p)
s0 = 0
depth = -1
for rnd in range(n):
    kb[:] = 0
    ka[0] = s0
    kb[s0] = 1
    head = 0
    tail = 1
    while head < tail:
        i = ka[head]
        head += 1
        for k in range(rowstart[i], rowstart[i + 1]):
            j = col[k]
            if kb[j] == 0:
                kb[j] = kb[i] + 1
                ka[tail] = j
                tail += 1
    d = kb[ka[tail - 1]]
    if d <= depth:
        break
    depth = d
    c = ka[tail - 1]
    for t in range(tail):
        j = ka[t]
        if kb[j] == d and rowstart[j + 1] - rowstart[j] < rowstart[c + 1] - rowstart[c]:
            c = j
    s0 = c
`;
/** A start with fewest links (v1). */
const RN_FEWESTSTART = `n = len(p)
s0 = 0
for i in range(n):
    if rowstart[i + 1] - rowstart[i] < rowstart[s0 + 1] - rowstart[s0]:
        s0 = i
`;
/** Breadth-first from s0 into ka. */
const RN_BREADTH = `kb[:] = 0
ka[0] = s0
kb[s0] = 1
head = 0
tail = 1
while head < tail:
    i = ka[head]
    head += 1
    for k in range(rowstart[i], rowstart[i + 1]):
        j = col[k]
        if kb[j] == 0:
            kb[j] = 1
            ka[tail] = j
            tail += 1
`;
/** The same, with the unknowns each row adds sorted stably by their number of links. */
const RN_BREADTH_FEWEST = `kb[:] = 0
ka[0] = s0
kb[s0] = 1
head = 0
tail = 1
while head < tail:
    i = ka[head]
    head += 1
    t0 = tail
    for k in range(rowstart[i], rowstart[i + 1]):
        j = col[k]
        if kb[j] == 0:
            kb[j] = 1
            ka[tail] = j
            tail += 1
    for a in range(t0 + 1, tail):
        j = ka[a]
        c = a
        while c > t0 and rowstart[ka[c - 1] + 1] - rowstart[ka[c - 1]] > rowstart[j + 1] - rowstart[j]:
            ka[c] = ka[c - 1]
            c -= 1
        ka[c] = j
`;
/** Number the unknowns reached (in reverse: the last reached gets 0), build the renumbered lists, solve, put x back. */
const RN_SOLVE = ({ forward = false, hide = false } = {}) => `for t in range(n):
    kb[ka[t]] = ${forward ? 't' : 'n - 1 - t'}
pos = 0
for r in range(n):
    i = ka[${forward ? 'r' : 'n - 1 - r'}]
    p[r] = ${hide ? 'r' : 'i'}
    ia[r] = pos
    for k in range(rowstart[i], rowstart[i + 1]):
        ja[pos] = kb[col[k]]
        va[pos] = val[k]
        pos += 1
    u[r] = b[i]
ia[n] = pos
envfactor(ia, ja, va, w, iw, jw)
envsolve(w, iw, jw, u, v)
for j in range(n):
    x[j] = v[kb[j]]
`;
const RSOLVE = RN_FARSTART + RN_BREADTH + RN_SOLVE();
const RSOLVE_AS_GIVEN = `n = len(p)
for r in range(n):
    p[r] = r
envfactor(rowstart, col, val, w, iw, jw)
envsolve(w, iw, jw, b, x)
`;

/** The RENUMBER check, in three parts: p is a numbering, its envelope fits w, then the residual. */
function rnCheck(test, mem, info) {
  const { rowstart, col, val, b } = info.loaded, n = b.length, ns = test.dims.ns;
  const bad = numberingProblem(mem.p, n);
  if (bad) return { ok: false, label: RN_LABEL, message: `p must list 0 to ${n - 1} once each: ${bad}` };
  const need = envelopeOf({ rowstart, col }, mem.p);
  if (need > ns) return { ok: false, label: RN_LABEL, message: `the envelope of A renumbered by your p is ${n0(need)} places; w has ${n0(ns)}` };
  return verdict(ref.scaledResidual(fromCSR(rowstart, col, val, n), mem.x, b), RN_TOL, RN_LABEL);
}

const RN_ABOUT = 'Hatched cells, left of a row\'s first entry, are not stored by envfactor. Fill-in (entries the factor creates where A is 0) is in the warning colour.';

export const renumber = {
  id: 'renumber', chapter: 9, order: 4, title: 'RENUMBER',
  brief: card({
    summary: 'Renumber the unknowns so the factor fits, then solve',
    task: `Set <code>p</code> to a numbering of the unknowns, a permutation with p[r] the old number of the unknown numbered r, for which the Cholesky factor fits in <code>w</code>, and set <code>x</code> so that A&middot;x = b.`,
    accept: `p lists 0 to n &minus; 1 once each, the envelope of A renumbered by p is at most len(w), and the residual is within 1% (see details).`,
    limit: `${RN_PER_PLACE} cycles per place of w (${n0(RN_PER_PLACE * 40)} on <em>a chain</em>, where w has 40), and ${n0(RN_STEPS)} steps per test, counting those inside envfactor and envsolve.`,
    inputs: `A is symmetric, positive definite and connected: in the graph of A (the unknowns, with an edge between i and j wherever A[i, j] &ne; 0) every unknown can be reached from every other. Some numbering has an envelope of at most len(w) / 1.7 places. <code>x</code> and <code>p</code> arrive holding old numbers.`,
    detail: `<p>A renumbered by p is B with B[r, s] = A[p[r], p[s]]. Its envelope is &Sigma;<sub>r</sub> (r &minus; f<sub>r</sub> + 1), where f<sub>r</sub> is the first column of row r of B with a nonzero entry: the places envfactor needs in w. The check works it out from p alone. The residual passes when |b &minus; A&middot;x|<sub>max</sub> &le; 0.01 &times; (|A|<sub>&infin;</sub>&middot;|x|<sub>max</sub> + |b|<sub>max</sub>).</p>`,
  }),
  intro: [
    { name: 'envfactor(rowstart, col, val, w, iw, jw)',
      text: `Your ENVELOPE routine: stores in w, iw and jw the Cholesky factor of the matrix whose CSR lists it is given. It faults if w is too short.`,
      code: `envfactor(ia, ja, va, w, iw, jw)` },
    { name: 'envsolve(w, iw, jw, b, x)',
      text: `Your ENVELOPE routine: solves the system of the matrix envfactor last stored, for one right-hand side.`,
      code: `envsolve(w, iw, jw, u, v)    # v solves B·v = u` },
  ],
  hints: [
    `<p>Called on A as given, <em>a chain</em> (12 unknowns in a line, numbered at random) stops in envfactor with w out of range: its envelope is 48 places, and w has 40. In the picture "A as given", some rows reach back 7 or 8 columns, though each unknown has at most two neighbours.</p>`,
    `<p>Row r of the factor reaches back to the smallest of r and the new numbers of r's neighbours (the unknowns j with A[r, j] &ne; 0), so neighbours need close numbers, and an unknown with many neighbours should come after them. Numbering outward from one unknown, level by level, makes each row reach back about one level's width, so a start on the outside of the graph does better than one in the middle.</p>`,
    `<p>This is the reverse Cuthill&ndash;McKee ordering from a pseudo-peripheral start. Find the start: list the unknowns breadth-first from unknown 0 (in ka, adding each unknown's unlisted neighbours in order of fewest neighbours first), move to an unknown of the last level (the farthest) with fewest neighbours, and repeat while the number of levels grows; then list breadth-first from there and number in reverse, p[r] = ka[n &minus; 1 &minus; r], and build row r of the renumbered lists in ia, ja, va from old row p[r] with each column renumbered, set u[r] = b[p[r]], call envfactor and envsolve, and set x[p[r]] = v[r].</p>`,
  ],
  precision: P, features: [], library: ['envfactor', 'envsolve'], dims: [], exports: [],
  routines: [{ name: 'rsolve', starter: '', params: [...LIST_PARAMS(), vector('b', 'in'), vector('x', 'out'), vector('p', 'out', ['n'], 'int'),
    vector('w', 'scratch', ['ns']), vector('iw', 'scratch', ['n'], 'int'), vector('jw', 'scratch', ['n'], 'int'),
    vector('ia', 'scratch', ['n+1'], 'int'), vector('ja', 'scratch', ['nz'], 'int'), vector('va', 'scratch', ['nz']),
    vector('ka', 'scratch', ['n'], 'int'), vector('kb', 'scratch', ['n'], 'int'), vector('u', 'scratch'), vector('v', 'scratch')] }],
  limits: { cyclesStated: true, stepsStated: true, stepsPerTest: RN_STEPS },
  tests(rng) {
    const deck = (name, A0, keep) => {
      const A = netScramble(rng, A0, keep), n = A.length, lists = toCSR(A, { rng });
      const ns = Math.ceil(RN_NS * Math.max(envelopeOf(lists, netNumbering(lists, 'far')), envelopeOf(lists, netNumbering(lists, 'farFewest'))));
      // x and p arrive holding old numbers (p all 9s, not a numbering): a routine must write every entry
      return { name, dims: { n, nz: lists.col.length, ns }, inputs: { ...lists, b: rhs(rng, n), x: new Array(n).fill(9), p: new Array(n).fill(9) }, cycleCap: RN_PER_PLACE * ns, stepCap: RN_STEPS };
    };
    const fe = netFeeders(rng, 4, 3, 3), leaf = netGrid(18);
    leaf.push([9 * 18 + 9, 324]);
    const decks = [
      deck('a chain', netMatrix(12, netChain(12), rng)),
      // the exchange (unknown 0 before the scramble) lands in the first half, so A as given does not fit
      deck('the exchange again', netMatrix(40, netStar(40), rng), (q) => q.indexOf(0) < 20),
      deck('survey net, n = 144', netMatrix(144, netTriangles(rng, 12), rng)),
      deck('survey net, n = 200', netMatrix(200, netTriangles(rng, 10, 20), rng)),
      deck(`feeders, n = ${fe.n}`, netMatrix(fe.n, fe.e, rng)),
      // unknown 0 is a centre unknown of the grid (old 152, at row 8, column 8), so a numbering that
      // starts from unknown 0 fails here as v1 does, by 7 % (the far start passes from any start)
      deck('the centre leaf, n = 325', netMatrix(325, leaf, null), (q) => q[0] === 8 * 18 + 8),
    ];
    // Round 5, drawn last and shown third: about a quarter of the links are positive (FEWEST's fixed
    // hash), so a routine that copies each link as −|A[i, j]| solves the wrong system here.
    decks.splice(2, 0, deck('survey net, n = 36', fwSomePositive(netMatrix(36, netTriangles(rng, 6), rng))));
    return decks;
  },
  check: rnCheck,
  views: [
    { kind: 'spy', title: 'A as given', about: `The lower half of A as given. ${RN_ABOUT}`,
      data(test, mem, info) {
        const s = lowerSpy(info.loaded, netIdentity(info.loaded.b.length), { hatch: true });
        return { cells: s.cells, base: s.base, caption: `envelope ${n0(s.envelope)} places; w has ${n0(test.dims.ns)}` };
      } },
    { kind: 'spy', title: 'Your numbering', about: `The lower half of A renumbered by p (row r is old row p[r]), drawn when p lists each unknown once. ${RN_ABOUT}`,
      data(test, mem, info) {
        if (numberingProblem(mem.p, info.loaded.b.length)) return null;
        const s = lowerSpy(info.loaded, mem.p, { hatch: true });
        return { cells: s.cells, base: s.base, caption: `envelope ${n0(s.envelope)} places; w has ${n0(test.dims.ns)}` };
      } },
  ],
  par: { cycles: 301290, size: 59, error: 0.000378 },
  solutions: {
    intended: { sources: { rsolve: RSOLVE }, expect: 'pass' },
    naive: { sources: { rsolve: RSOLVE_AS_GIVEN }, expect: 'fail', failsOn: 'a chain' },
    'forward from fewest links': { sources: { rsolve: RN_FEWESTSTART + RN_BREADTH + RN_SOLVE({ forward: true }) }, expect: 'fail', failsOn: 'the exchange again' },
    'reversed, from fewest links': { sources: { rsolve: RN_FEWESTSTART + RN_BREADTH + RN_SOLVE() }, expect: 'fail', failsOn: 'the centre leaf, n = 325' },
    'reversed, from unknown 0': { sources: { rsolve: 'n = len(p)\ns0 = 0\n' + RN_BREADTH + RN_SOLVE() }, expect: 'fail', failsOn: 'the centre leaf, n = 325' },
    'hides its numbering': { sources: { rsolve: RN_FEWESTSTART + RN_BREADTH + RN_SOLVE({ hide: true }) }, expect: 'fail', failsOn: 'a chain' },
    'links taken fewest first': { sources: { rsolve: RN_FARSTART + RN_BREADTH_FEWEST + RN_SOLVE() }, expect: 'pass' },
    'copies each link as minus its size': { sources: { rsolve: RSOLVE.replace('        va[pos] = val[k]\n', '        if col[k] == i:\n            va[pos] = val[k]\n        else:\n            va[pos] = -abs(val[k])\n') }, expect: 'fail', failsOn: 'survey net, n = 36' },
    'leaves p alone where the old number is 0': { sources: { rsolve: RSOLVE.replace('    p[r] = i\n', '    if i != 0:\n        p[r] = i\n') }, expect: 'fail', failsOn: 'a chain' },
  },
};

// ============================================================================ 9.5 FEWEST NEW ENTRIES
// Departure from the design: the large decks' cycle limit is 0.8 × the charge for the band numbering
// (RENUMBER's variant that takes links fewest first), not 0.75 ×. At 0.75 a dissection by breadth-first
// levels (the design's open question 5) fails both 14 × 14 nets, one of them by 21 cycles (0.04 %);
// at 0.8 it passes all three (94–95 % and 70 %), and every band numbering still fails all three large
// decks by 18–31 %. The intended uses 58 %, 57 % and 45 % of the limits.
// Second departure: a stated step limit of 50,000,000 per deck (the design relied on the unstated default
// of 5,000,000). The design's intended takes at most 594,830 steps, but least degree with every count
// worked out afresh at each step takes about n³ (35,251,337 on the 18 × 18 net) and stopped at the
// default with the endless-loop message. The job is about the order, not how it is found, so that
// program passes (kept as a solution), and so does least new entries first (42,249,587 steps; pilot
// notes-b/fw_steps.mjs). Controls (charge / limit, from the tariff the native charges): least new
// entries first 41–58 %; least degree, worst of 20 random tie-breaks 49–64 %; dissection by breadth-
// first levels 70–95 %; static degree (sorted once by initial count) 383–463 %; v1 118–121 %.
// Round 4 (Codex accuracy review): about a quarter of the second net's links are positive (a fixed hash,
// no random draws, so every pattern and limit is as before), and a routine that knows a link by
// val[k] < 0 charges 174,410 / 56,964 there; p arrives holding n − 1 in every entry; bureausolve faults
// on a singular A (outside the card) instead of throwing.

const FW_TOL = 1e-4;
const FW_LABEL = 'the residual as a fraction of |A|·|x| + |b|,';
const FW_SMALL = 1.5;         // decks with n ≤ 40: 1.5 × the charge for least degree
const FW_LARGE = 0.8;         // larger decks: 0.8 × the charge for the band numbering
const FW_STEPS = 5e7;         // the step limit, stated: the intended takes at most 594,830; least degree with every count
                              // worked out afresh at each step 35,251,337 and least new entries first 42,249,587 (both pass)

/** Turns about a quarter of A's links positive, chosen by a fixed hash of the pair (no random draws), keeping A symmetric. */
function fwSomePositive(A) {
  const n = A.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (A[i][j] !== 0 && (i * 7919 + j * 104729) % 1000 < 250) { A[i][j] = -A[i][j]; A[j][i] = -A[j][i]; }
  }
  return A;
}

/** Least degree as the intended program computes it (ties to the lowest index), for the small decks' limits. */
function fwLeastDegree(nb) {
  const n = nb.length, adj = nb.map((l) => new Set(l)), alive = new Array(n).fill(true), p = [];
  for (let t = 0; t < n; t++) {
    let v = -1;
    for (let i = 0; i < n; i++) if (alive[i] && (v < 0 || adj[i].size < adj[v].size)) v = i;
    p.push(v); alive[v] = false;
    const near = [...adj[v]];
    for (const a of near) { adj[a].delete(v); for (const b of near) if (a !== b) adj[a].add(b); }
  }
  return p;
}

/** The Bureau's solve: charges the tariff of p's factor (computed before it runs); x is a float64 solve rounded to 6 digits. */
const bureausolve = {
  description: 'The Bureau\'s exact solve of A·x = b in the order p; charges by the entries of the factor.',
  costText: '8 + 4c + c(c + 1) + 4c + 8 per column of the factor with c entries below the diagonal',
  params: [vector('p', 'in', ['n'], 'int'), vector('b', 'in'), vector('x', 'out')],
  cost(io) {
    const n = io.args.p.length, p = Array.from({ length: n }, (_, r) => io.args.p.get(r));
    const bad = numberingProblem(p, n);
    if (bad) io.fault(`p is not a numbering: every unknown must appear once (${bad})`);
    return tariffOf(io.test.inputs, p);
  },
  run(io) {
    const { rowstart, col, val } = io.test.inputs, n = io.args.b.length;
    let x;
    // the card's A is positive definite; a deck outside it must fault, not throw out of the run
    try { x = ref.solve(fromCSR(rowstart, col, val, n), Array.from({ length: n }, (_, i) => io.args.b.get(i))); } catch { io.fault('A is singular: bureausolve has no answer for it'); }
    x.forEach((v, i) => io.args.x.set(i, v));
  },
};

const ORDER = `n = len(p)
for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] != i:
            g[i, col[k]] = 1
    deg[i] = rowstart[i + 1] - rowstart[i] - 1
for t in range(n):
    v = -1
    for i in range(n):
        if e[i] == 0:
            if v == -1:
                v = i
            elif deg[i] < deg[v]:
                v = i
    p[t] = v
    e[v] = 1
    m = 0
    for j in range(n):
        if g[v, j] == 1 and e[j] == 0:
            nb[m] = j
            m += 1
    for a in range(m):
        deg[nb[a]] -= 1
        for c in range(a + 1, m):
            if g[nb[a], nb[c]] == 0:
                g[nb[a], nb[c]] = 1
                g[nb[c], nb[a]] = 1
                deg[nb[a]] += 1
                deg[nb[c]] += 1
`;
/** Least degree with every count worked out afresh from g at each step: about n³ steps (35,251,337 on the 18 × 18 net), within the step limit. */
const ORDER_RECOUNT = `n = len(p)
for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] != i:
            g[i, col[k]] = 1
for t in range(n):
    v = -1
    best = n + 1
    for i in range(n):
        if e[i] == 0:
            c = 0
            for j in range(n):
                if g[i, j] == 1 and e[j] == 0:
                    c += 1
            if c < best:
                best = c
                v = i
    p[t] = v
    e[v] = 1
    m = 0
    for j in range(n):
        if g[v, j] == 1 and e[j] == 0:
            nb[m] = j
            m += 1
    for a in range(m):
        for c in range(a + 1, m):
            g[nb[a], nb[c]] = 1
            g[nb[c], nb[a]] = 1
`;
/** RENUMBER's numberings written as order routines (nb and deg in the places of ka and kb). */
const ORDER_FROM_RENUMBER = (start) => `${start.replace(/ka\[/g, 'nb[').replace(/kb\[/g, 'deg[')}deg[:] = 0
nb[0] = s0
deg[s0] = 1
head = 0
tail = 1
while head < tail:
    i = nb[head]
    head += 1
    for k in range(rowstart[i], rowstart[i + 1]):
        j = col[k]
        if deg[j] == 0:
            deg[j] = 1
            nb[tail] = j
            tail += 1
for r in range(n):
    p[r] = nb[n - 1 - r]
`;

export const fewest = {
  id: 'fewest', chapter: 9, order: 5, title: 'LEAST FILL-IN',
  brief: card({
    summary: 'Choose an elimination order that keeps fill-in small',
    task: `Set <code>p</code> to an order of elimination: p[t] is the unknown eliminated at step t. The machine then calls <code>bureausolve</code>, which charges by the entries of the factor in that order.`,
    accept: `p lists 0 to n &minus; 1 once each, and the residual of bureausolve's x is within 0.01% (see details).`,
    limit: `Each test's cycle limit, from ${n0(588)} on <em>wheel of 8</em> to ${n0(158554)} on <em>survey net 18 × 18</em>, covers the Bureau's charge plus your routine's real arithmetic. At most ${n0(FW_STEPS)} steps per test.`,
    inputs: `A is symmetric and positive definite. <code>p</code> arrives holding old numbers; <code>g</code>, <code>deg</code>, <code>e</code> and <code>nb</code> start at 0.`,
    detail: `<p>bureausolve solves A&middot;x = b to about 16 digits and writes x rounded to 6. Its charge counts the entries of L, the factor of B[r, s] = A[p[r], p[s]], by where B's nonzero entries lie: an entry that cancels to exactly 0 is still charged. It charges nothing and faults if p does not list 0 to n &minus; 1 once each. The check: |b &minus; A&middot;x|<sub>max</sub> &le; 10<sup>&minus;4</sup> &times; (|A|<sub>&infin;</sub>&middot;|x|<sub>max</sub> + |b|<sub>max</sub>).</p>`,
  }),
  intro: [
    { name: 'bureausolve(p, b, x)',
      text: `The Bureau's solve, called by the machine after your routine. A column of the factor with c entries below the diagonal costs 8 + 4c + c(c + 1) cycles to factor and 4c + 8 to solve with.`,
      code: `# wheel of 8, hub first: column 0 has c = 8 entries\n# 8 + 32 + 72 to factor, 32 + 8 to solve: 152 cycles` },
  ],
  hints: [
    `<p>RENUMBER's numbering goes over on <em>survey net 14 × 14</em>: ${n0(68066)} cycles against ${n0(55708)}. In the picture "Your factor", ${n0(2066)} of L's ${n0(2599)} entries below the diagonal are new (fill-in: 0 in A), and "Fill-in per step" shows them created at 144 of the 196 steps.</p>`,
    `<p>In the graph of A, eliminating an unknown joins all its remaining neighbours to each other, and a column with c entries costs about c<sup>2</sup>. On <em>wheel of 8</em> (a hub joined to 8 rim stations, each also joined to the two beside it) eliminating the hub first creates 20 new entries (8&middot;7/2 = 28 pairs, 8 of them joined already); a rim station first creates 1.</p>`,
    `<p>This is the minimum degree ordering, built one unknown at a time: keep g[i, j] = 1 for joined pairs and deg[i] = the degree of i (the number of remaining unknowns joined to i), and at each step take a remaining unknown with the smallest deg. Join each pair of its remaining neighbours not yet joined (set g both ways, add 1 to both deg), and subtract 1 from the deg of each of its remaining neighbours.</p>`,
  ],
  precision: P, features: [], library: [], dims: [], exports: [],
  routines: [{ name: 'order', starter: '', params: [...LIST_PARAMS(), vector('p', 'out', ['n'], 'int'),
    { ...matrix('g', 'scratch'), type: 'int' }, vector('deg', 'scratch', ['n'], 'int'), vector('e', 'scratch', ['n'], 'int'), vector('nb', 'scratch', ['n'], 'int')] }],
  natives: { bureausolve },
  memory: [...LIST_PARAMS(), vector('p', 'inout', ['n'], 'int'), { ...matrix('g', 'scratch'), type: 'int' }, vector('deg', 'scratch', ['n'], 'int'),
    vector('e', 'scratch', ['n'], 'int'), vector('nb', 'scratch', ['n'], 'int'), vector('b', 'inout'), vector('x', 'inout')],
  *driver(ctx) {
    yield* ctx.call('order');
    yield* ctx.call('bureausolve');
  },
  limits: { cyclesStated: true, stepsStated: true, stepsPerTest: FW_STEPS },
  tests(rng) {
    const deck = (name, A0, keep) => {
      const A = netScramble(rng, A0, keep), n = A.length, lists = toCSR(A, { rng });
      const cap = n <= 40 ? Math.ceil(FW_SMALL * tariffOf(lists, fwLeastDegree(netLinks(lists)))) : Math.ceil(FW_LARGE * tariffOf(lists, netNumbering(lists, 'farFewest')));
      // p arrives holding old numbers (all n − 1, not a numbering): a routine must write every entry
      return { name, dims: { n, nz: lists.col.length }, inputs: { ...lists, b: rhs(rng, n), p: new Array(n).fill(n - 1) }, cycleCap: cap, bandFresh: freshPerStep(lists, netNumbering(lists, 'far')) };
    };
    return [
      // the hub (old 8) is unknown 0, so the order as given eliminates it first: 672 cycles against 588
      deck('wheel of 8', netMatrix(9, netWheel(8), rng), (q) => q[0] === 8),
      deck('net 6 × 6', netMatrix(36, netTriangles(rng, 6), rng)),
      deck('survey net 14 × 14', netMatrix(196, netTriangles(rng, 14), rng)),
      // about a quarter of its links are positive: a routine that knows a link by its sign fails here
      deck('second net 14 × 14', fwSomePositive(netMatrix(196, netTriangles(rng, 14), rng))),
      deck('survey net 18 × 18', netMatrix(324, netTriangles(rng, 18), rng)),
    ];
  },
  check(test, mem, info) {
    const { rowstart, col, val, b } = info.loaded;
    return verdict(ref.scaledResidual(fromCSR(rowstart, col, val, b.length), mem.x, b), FW_TOL, FW_LABEL);
  },
  views: [
    { kind: 'spy', title: 'Your factor', about: 'The lower half of the factor L of A renumbered by p, drawn when p lists each unknown once. Fill-in (entries that are 0 in A but not in L) is in the warning colour.',
      data(test, mem, info) {
        if (numberingProblem(mem.p, info.loaded.b.length)) return null;
        const s = lowerSpy(info.loaded, mem.p, { hatch: false });
        return { cells: s.cells, base: s.base, caption: `the Bureau charges ${n0(tariff(columnCounts(s.rows)))} cycles for this order; this test allows ${n0(test.cycleCap)}` };
      } },
    { kind: 'plot', title: 'Fill-in per step', about: 'The fill-in created at each step t, when unknown p[t] is eliminated. The faint line is RENUMBER\'s numbering, for comparison.',
      data(test, mem, info) {
        const n = info.loaded.b.length, x = netIdentity(n);
        const series = [{ label: 'RENUMBER\'s numbering', y: [...test.bandFresh], faint: true }];
        if (!numberingProblem(mem.p, n)) series.push({ label: 'your order', y: freshPerStep(info.loaded, mem.p) });
        return { x, series, xlabel: 'step t', ylabel: 'fill-in' };
      } },
  ],
  par: { cycles: 139152, size: 29, error: 0.0053 },
  solutions: {
    intended: { sources: { order: ORDER }, expect: 'pass' },
    naive: { sources: { order: ORDER_FROM_RENUMBER(RN_FARSTART) }, expect: 'fail', failsOn: 'survey net 14 × 14' },
    'as given': { sources: { order: 'n = len(p)\nfor t in range(n):\n    p[t] = t\n' }, expect: 'fail', failsOn: 'wheel of 8' },
    'reversed, from fewest links': { sources: { order: ORDER_FROM_RENUMBER(RN_FEWESTSTART) }, expect: 'fail', failsOn: 'survey net 14 × 14' },
    'counts afresh at every step': { sources: { order: ORDER_RECOUNT }, expect: 'pass' },
    'knows a link by its sign': {
      sources: { order: ORDER.replace('        if col[k] != i:\n            g[i, col[k]] = 1\n    deg[i] = rowstart[i + 1] - rowstart[i] - 1', '        if val[k] < 0:\n            g[i, col[k]] = 1\n            deg[i] += 1') },
      expect: 'fail', failsOn: 'second net 14 × 14',
    },
    'leaves p alone where v is 0': { sources: { order: ORDER.replace('    p[t] = v\n', '    if v != 0:\n        p[t] = v\n') }, expect: 'fail', failsOn: 'wheel of 8' },
  },
};

const SECTION_B = [renumber, fewest];
const FAMILY_B = { renumber: [20000, 1e-3, 1e5], fewest: [4000, 1e-3, 1e4] };
// ============================================================================ end of SECTION B

// ============================================================================ SECTION C: 9.6 WEAK LINKS
// An unsymmetric arrow with the exchange numbered last (stations 0 … n − 2 on the diagonal, row and
// column n − 1 full), stored as a full table as in Chapter 2. Design: track-09.md §2.6. Departures
// (see the chapter report): b is A times loads in [−1, 1] instead of uniform(−9, 9), because with a
// random b the solution is dominated by one huge x[j] and Chapter 2's balance then forgives a lost
// last row (no exchanges failed "one cut off" by 1.9× in the design); "one cut off" has its tie at
// station 2 with |A[2, 39]|, |A[39, 2]| near 5; A may be scaled by any number from 1e-4 to 1e5.
import { rowScaledError as weakLinksBalance } from './ch02-structure.js';

const WL_TOL = 3e-3;   // design: 1e-3; raised in round 5 (coherent arrows of identical stations reach 1.44e-3 with the intended)
const WL_PER = 40;
const WL_LABEL = 'the worst equation\'s imbalance, in % of its size,';

/** The arrow with stations d (diagonal), c (column n − 1), a (row n − 1) and corner h. */
export function weakLinksArrow(d, c, a, h) {
  const n = d.length + 1, A = zeros(n);
  d.forEach((v, j) => { A[j][j] = v; A[j][n - 1] = c[j]; A[n - 1][j] = a[j]; });
  A[n - 1][n - 1] = h;
  return A;
}

/**
 * The card's conditions on an arrow (after removing a whole-matrix scale): the scale s that brings
 * the exchange row into [0.5, 5], the number of weak stations (|d/a| < 0.2), the smallest and largest
 * |d/a|, the no-cancellation ratio rho and the 1-norm condition number.
 */
export function weakLinksFamily(A) {
  const n = A.length, m = n - 1;
  let lo = Infinity, hi = 0, weak = 0, s = A[m][m], t = Math.abs(s), sumA = 0, edges = [];
  for (let j = 0; j < m; j++) {
    const r = Math.abs(A[j][j] / A[m][j]);
    lo = Math.min(lo, r); hi = Math.max(hi, r); if (r < 0.2) weak++;
    const q = A[j][m] * A[m][j] / A[j][j];
    s -= q; t += Math.abs(q); sumA += Math.abs(A[m][j]);
    edges.push(Math.abs(A[m][j]), Math.abs(A[j][m]));
  }
  let offPattern = 0;
  A.forEach((row, i) => row.forEach((v, j) => { if (v !== 0 && i !== j && i !== m && j !== m) offPattern++; }));
  return { n, edgeMin: Math.min(...edges), edgeMax: Math.max(...edges), ratioMin: lo, ratioMax: hi, weak,
    corner: m ? Math.abs(A[m][m]) / (1.5 * sumA) : 1, rho: Math.abs(s) / t, cond: ref.cond1(A), offPattern };
}

/**
 * A random arrow of the family: |a_j|, |c_j| uniform in [lo, 5] (lo = 0.5 unless given per station),
 * |d_j| = ratio(j)·|a_j|, corner 1.5·Σ|a_j|, random signs, then the whole matrix times `scale`.
 * b = A·x for loads x uniform in [−1, 1] (with |x[n − 1]| ≥ lastAtLeast), redrawn until no |b[i]| is
 * below 10⁻³ of the scale. Retries until the card's conditions hold (rho ≥ 0.01, cond ≤ 1e7, ≤ 3 weak).
 */
export function weakLinksDeck(rng, n, ratio, { scale = 1, edgeLo = () => 0.5, lastAtLeast = 0 } = {}) {
  const sg = () => (rng.next() < 0.5 ? -1 : 1);
  for (;;) {
    const a = [], c = [], d = [];
    for (let j = 0; j < n - 1; j++) {
      a.push(r6(sg() * rng.uniform(edgeLo(j), 5)));
      c.push(r6(sg() * rng.uniform(edgeLo(j), 5)));
      d.push(r6(sg() * Math.abs(a[j]) * ratio(j)));
    }
    const h = r6(sg() * 1.5 * a.reduce((s, v) => s + Math.abs(v), 0));
    const A = weakLinksArrow(d, c, a, h).map((row) => row.map((v) => r6(v * scale)));
    const f = weakLinksFamily(A);
    if (f.rho < 0.01 || f.cond > 1e7 || f.weak > 3) continue;
    for (;;) {
      const x = Array.from({ length: n }, () => rng.uniform(-1, 1));
      if (n > 1) x[n - 1] = sg() * rng.uniform(lastAtLeast, 1);
      const b = A.map((row) => r6(row.reduce((s, v, j) => s + v * x[j], 0)));
      if (b.every((v) => Math.abs(v) >= 1e-3 * scale)) return { A, b };
    }
  }
}

/** The program for a pivot rule `swap` (a condition on row j); k[i] = 1 marks a row full to its right. */
const weakLinksProgram = (swap, first = '') => `n = len(b)
${first}k[:] = 0
k[n - 1] = 1
for j in range(n - 1):
    if ${swap}:
        A[j, :], A[n - 1, :] = A[n - 1, :], A[j, :]
        b[j], b[n - 1] = b[n - 1], b[j]
        k[j], k[n - 1] = k[n - 1], k[j]
    m = A[n - 1, j] / A[j, j]
    if k[j] == 1:
        A[n - 1, j + 1:n] = A[n - 1, j + 1:n] - m * A[j, j + 1:n]
        k[n - 1] = 1
    else:
        A[n - 1, n - 1] -= m * A[j, n - 1]
    b[n - 1] -= m * b[j]
x[n - 1] = b[n - 1] / A[n - 1, n - 1]
for j in range(n - 2, -1, -1):
    if k[j] == 1:
        x[j] = (b[j] - dot(A[j, j + 1:n], x[j + 1:n])) / A[j, j]
    else:
        x[j] = (b[j] - A[j, n - 1] * x[n - 1]) / A[j, j]
`;
const WL_LINKSOLVE = weakLinksProgram('abs(A[j, j]) < 0.1 * abs(A[n - 1, j])');
/** ARROW's elimination with the exchange last: no row exchanges. */
const WL_NO_EXCHANGES = `n = len(b)
for j in range(n - 1):
    m = A[n - 1, j] / A[j, j]
    A[n - 1, n - 1] -= m * A[j, n - 1]
    b[n - 1] -= m * b[j]
x[n - 1] = b[n - 1] / A[n - 1, n - 1]
for j in range(n - 1):
    x[j] = (b[j] - A[j, n - 1] * x[n - 1]) / A[j, j]
`;
/** Exchange whenever the entry below is larger (SMALL PIVOT's rule), keeping the arrow's cheap steps. */
const WL_EXCHANGE_SMALLER = weakLinksProgram('abs(A[j, j]) < abs(A[n - 1, j])');
/** SMALL PIVOT's rule with whole rows at every step: no use of the arrow's zeros. */
const WL_WHOLE_ROWS = `n = len(b)
for j in range(n - 1):
    if abs(A[j, j]) < abs(A[n - 1, j]):
        A[j, :], A[n - 1, :] = A[n - 1, :], A[j, :]
        b[j], b[n - 1] = b[n - 1], b[j]
    m = A[n - 1, j] / A[j, j]
    A[n - 1, j + 1:n] = A[n - 1, j + 1:n] - m * A[j, j + 1:n]
    b[n - 1] -= m * b[j]
x[n - 1] = b[n - 1] / A[n - 1, n - 1]
for j in range(n - 2, -1, -1):
    x[j] = (b[j] - dot(A[j, j + 1:n], x[j + 1:n])) / A[j, j]
`;
/** The intended rule, but no exchange after the first one. */
const WL_FIRST_EXCHANGE_ONLY = WL_LINKSOLVE.replace('k[:] = 0\n', 'k[:] = 0\ne = 0\n')
  .replace('    if abs(A[j, j]) < 0.1 * abs(A[n - 1, j]):\n', '    if e == 0 and abs(A[j, j]) < 0.1 * abs(A[n - 1, j]):\n        e = 1\n');
/** The review's passing alternative: move the weakest station to the front, then SMALL PIVOT's rule. */
const WL_WEAKEST_FIRST = weakLinksProgram('abs(A[j, j]) < abs(A[n - 1, j])', `q = 0
for j in range(1, n - 1):
    if abs(A[j, j]) * abs(A[n - 1, q]) < abs(A[q, q]) * abs(A[n - 1, j]):
        q = j
A[q, :], A[0, :] = A[0, :], A[q, :]
A[:, q], A[:, 0] = A[:, 0], A[:, q]
b[q], b[0] = b[0], b[q]
`) + 'x[q], x[0] = x[0], x[q]\n';

export const weakLinks = {
  id: 'weak-links', chapter: 9, order: 6, title: 'WEAK LINKS',
  brief: card({
    summary: 'Solve an arrowhead system whose diagonal can be tiny',
    task: `Solve A&middot;x = b for <code>x</code>. A is stored in full and is an arrowhead matrix: zero except on the diagonal, in the last row and in the last column.`,
    accept: `Each equation balances to within 0.3% of its size.`,
    limit: `${WL_PER}&middot;n cycles per test (80 on <em>two by two</em>).`,
    inputs: `For a station j (an unknown j &lt; n &minus; 1), |A[j, j]| can be as small as 10<sup>&minus;6</sup>&middot;|A[n &minus; 1, j]|, but at most three stations have |A[j, j]| &lt; 0.2&middot;|A[n &minus; 1, j]|. <code>x</code> arrives holding old numbers.`,
    detail: `<p>Equation i balances when |b[i] &minus; A[i, :]&middot;x| &le; 0.003 &times; (&Sigma;<sub>j</sub> |A[i, j]| &times; max<sub>j</sub> |x[j]| + |b[i]|). For each station j, |A[j, n&minus;1]| and |A[n&minus;1, j]| are 0.5 to 5, |A[j, j]| is at most 3&middot;|A[n&minus;1, j]|, and |A[n&minus;1, n&minus;1]| is 1.5 &times; &Sigma;<sub>j</sub> |A[n&minus;1, j]|. In exact arithmetic, eliminating every station without exchanges leaves |A[n&minus;1, n&minus;1]| at least 1% of the sizes of the numbers it is made of, and the condition number |A|<sub>1</sub>&middot;|A<sup>&minus;1</sup>|<sub>1</sub> is at most 10<sup>7</sup>. A test may multiply such a matrix through by a number from 10<sup>&minus;4</sup> to 10<sup>5</sup>. <em>two by two</em> (A = [[0.000001, 2], [3, 1]]) is outside these bounds.</p>`,
  }),
  hints: [
    `<p>Without row exchanges, <em>two by two</em> (b = [2, 4], exact x near [1, 1]) gives x = [0, 1]: the multiplier is 3,000,000, and both 1 &minus; 6,000,000 and 4 &minus; 6,000,000 are stored as &minus;6,000,000. Station 2 of <em>one cut off, n = 40</em> is like that: A[39, 39] goes from &minus;180.039 to 4,967,300, and x[2] comes out 4.18 where it should be 0.104.</p>`,
    `<p>An exchange moves the full last row up into row j; eliminating with it fills the new last row, and going back up then needs all of row j. Exchanging whenever |A[j, j]| &lt; |A[n &minus; 1, j]| takes 39 exchanges and ${n0(3553)} cycles on <em>weaker down the line</em> (|A[j, j]| / |A[n &minus; 1, j]| falls from 0.9 to 0.2), where the limit is ${n0(1600)} and no exchanges at all pass in 550 cycles.</p>`,
    `<p>This is threshold pivoting with threshold 0.1: exchange rows j and n &minus; 1 (and b[j], b[n &minus; 1]) only when |A[j, j]| &lt; 0.1&middot;|A[n &minus; 1, j]|, and set k[j] = 1: such a row is full to the right of column j, so eliminate with all of it, while any other row changes only A[n &minus; 1, n &minus; 1] and b[n &minus; 1]. Going back up, x[j] = (b[j] &minus; dot(A[j, j + 1:n], x[j + 1:n])) / A[j, j] where k[j] = 1, and (b[j] &minus; A[j, n &minus; 1]&middot;x[n &minus; 1]) / A[j, j] elsewhere.</p>`,
  ],
  precision: P, features: [], library: [], dims: [], exports: [],
  routines: [{ name: 'linksolve', params: [matrix('A', 'inout'), vector('b', 'inout'), vector('x', 'out'), vector('k', 'scratch', ['n'], 'int')], starter: '' }],
  limits: { cyclesStated: true },
  tests(rng) {
    const deck = (name, { A, b }, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, b, ...extra }, cycleCap: WL_PER * A.length });
    const tie = () => 1e-5 * rng.uniform(1, 9);
    const decks = [
      deck('three stations', { A: weakLinksArrow([2, -3, 2.5], [1, 2, -1], [1.5, -1, 2], 6.75), b: [3, 5, 0.25, 10.25] }, { x: [9, 9, 9, 9] }),
      deck('two by two', { A: [[0.000001, 2], [3, 1]], b: [2, 4] }),
      deck('strong stations, n = 40', weakLinksDeck(rng, 40, () => rng.uniform(1.2, 3))),
      deck('weak ties, n = 40', weakLinksDeck(rng, 40, () => rng.uniform(0.2, 0.9))),
      deck('one cut off, n = 40', weakLinksDeck(rng, 40, (j) => (j === 2 ? 1e-6 : rng.uniform(1.2, 3)),
        { edgeLo: (j) => (j === 2 ? 4.5 : 0.5), lastAtLeast: 0.5 })),
      deck('three cut off, n = 40', weakLinksDeck(rng, 40, (j) => ([5, 20, 33].includes(j) ? tie() : rng.uniform(1.2, 3)))),
      deck('weaker down the line', weakLinksDeck(rng, 40, (j) => 0.9 * (0.2 / 0.9) ** (j / 38))),
      deck('tiny everywhere', weakLinksDeck(rng, 40, () => rng.uniform(0.2, 0.9), { scale: 1e-4 })),
      deck('large everywhere', weakLinksDeck(rng, 20, (j) => (j === 3 ? 1e-6 : rng.uniform(1.2, 3)), { scale: 1e5 })),
    ];
    for (const n of [30, 40, 50]) decks.push(deck(`random, n = ${n}`, weakLinksDeck(rng, n, () => (rng.next() < 0.05 ? tie() : rng.uniform(0.2, 3)))));
    // station 3 is exchanged (|d/a| = 0.05); the exchange row it leaves behind meets station 24 (|d/a| = 10⁻⁶)
    decks.push(deck('one weak, one cut off', weakLinksDeck(rng, 40, (j) => (j === 3 ? 0.05 : j === 24 ? 1e-6 : rng.uniform(1.2, 3)),
      { edgeLo: (j) => (j === 24 ? 4.5 : 0.5) })));
    return decks;
  },
  check(test, mem, info) {
    return verdict(weakLinksBalance(info.loaded.A, mem.x, info.loaded.b), WL_TOL, WL_LABEL, '', { percent: true });
  },
  views: [
    { kind: 'spy', title: 'Pattern of A', about: 'A as it is in memory now: the last row in full, and every other row from its diagonal entry to the right. Dots in the warning colour are entries that were 0 in the input; entries below 10⁻⁹ of the largest are not drawn.',
      data(test, mem, info) {
        const n = mem.A.length;
        return { cells: mem.A.map((row, i) => row.map((v, j) => (j < i && i < n - 1 ? 0 : v))), base: patternOf(info.loaded.A), threshold: 1e-9 };
      } },
  ],
  par: { cycles: 7512, size: 19, error: 0.00242 },
  solutions: {
    intended: { sources: { linksolve: WL_LINKSOLVE }, expect: 'pass' },
    naive: { sources: { linksolve: WL_NO_EXCHANGES }, expect: 'fail', failsOn: 'two by two' },
    'exchange whenever smaller': { sources: { linksolve: WL_EXCHANGE_SMALLER }, expect: 'fail', failsOn: 'weaker down the line' },
    'exchange below 0.001': { sources: { linksolve: weakLinksProgram('abs(A[j, j]) < 0.001') }, expect: 'fail', failsOn: 'large everywhere' },
    'exchange only on a zero': { sources: { linksolve: weakLinksProgram('A[j, j] == 0') }, expect: 'fail', failsOn: 'two by two' },
    'whole rows every step': { sources: { linksolve: WL_WHOLE_ROWS }, expect: 'fail', failsOn: 'strong stations, n = 40' },
    'threshold 0.01': { sources: { linksolve: weakLinksProgram('abs(A[j, j]) < 0.01 * abs(A[n - 1, j])') }, expect: 'pass' },
    'weakest station first': { sources: { linksolve: WL_WEAKEST_FIRST }, expect: 'pass' },
    'only the first exchange': { sources: { linksolve: WL_FIRST_EXCHANGE_ONLY }, expect: 'fail', failsOn: 'one weak, one cut off' },
  },
};

const SECTION_C = [weakLinks];
const FAMILY_C = { 'weak-links': [50, 1e-11, 1e8] };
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
export const HELPER_PROGRAM = `n = len(r)
for i in range(n):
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
    description: 'Sets z to the solution of L·Lᵀ·z = r.',
    costText: '4·(nl − n) + 8·n cycles',
    params: [vector('lstart', 'in', ['n+1'], 'int'), vector('lcol', 'in', ['nl'], 'int'), vector('lval', 'in', ['nl']), vector('r', 'in'), vector('z', 'out')],
    cost(io) {
      const { lstart, lcol, r } = io.args, n = r.length, nl = lcol.length;
      if (io.overlaps('r', 'z')) io.fault(`${io.name}: r and z must be different vectors`);
      for (let i = 0; i < n; i++) {
        const a = lstart.get(i), b = lstart.get(i + 1);
        if (a < 0 || b > nl || b <= a) io.fault(`${io.name}: row ${i} of L runs from lval[${a}] to lval[${b - 1}]; it must hold at least L[${i}, ${i}], within lval[0] to lval[${nl - 1}]`, 'index');
        for (let k = a; k < b; k++) {
          const c = lcol.get(k);
          if (c < 0 || c >= n) io.fault(`${io.name}: lcol[${k}] is ${c}; a column must be from 0 to ${n - 1}`, 'index');
        }
      }
      return helperCost({ n, nl });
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


// ============================================================================ 9.7 HELPER

const HELP_TOL = 1e-3;
/** The rounding allowance: 10⁻⁵·||A|·|x||, twice what rounding the exact x to 6 digits can leave. */
const HELP_ROUND = 1e-5;
const HELP_PER = 1200;
/** The intended stop on the updated r: r·r ≤ 2.5·10⁻⁷ b·b, i.e. |r| ≤ 5·10⁻⁴|b|, half of what the acceptance allows (the
 * updated r drifts from b − A·x: on copper squares |r| is 4.3·10⁻⁴|b| at the stop and b − A·x is 1.3·10⁻³|b|). A stricter
 * 10⁻⁸ ran Codex's 20 × 20 checkerboard plate (κ 825) to 101 % of its cap; 2.5·10⁻⁷ passes it at 95 % (ERROR 0.30). */
const HELP_STOP = '2.5e-7';
const HELP_LABEL = 'the length of b − A·x, in % of |b| + |u|/100,';

/** Conjugate directions steered by the helper (design §2.7, 0-based). */
const HELPSOLVE_SECD = `x[:] = 0
r[:] = b
bb = dot(b, b)
helper(lstart, lcol, lval, r, z)
p[:] = z
rz = dot(r, z)
for it in range(2000):
    if dot(r, r) <= ${HELP_STOP} * bb:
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
/** The intended loop with no stopping test: exactly `k` steps. */
const HELPER_FIXED_STEPS_SECD = (k) => HELPSOLVE_SECD.replace(`for it in range(2000):\n    if dot(r, r) <= ${HELP_STOP} * bb:\n        return\n`, `for it in range(${k}):\n`);
/** Chapter 6's conjugate directions, written with listmul (no helper). */
const PLAIN_CD_SECD = (stop = HELP_STOP) => `x[:] = 0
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
const DIAGONAL_CD_SECD = (stop = HELP_STOP) => 'n = len(b)\n' + HELPSOLVE_SECD.replace(`${HELP_STOP} * bb`, `${stop} * bb`).replaceAll('helper(lstart, lcol, lval, r, z)', 'XX')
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
    deck('plate 3 × 3, old x', conductionPlateSecD(3, 3, () => 1), { x: [0, 9, 9, 9, 9, 9, 9, 9, 9] }),
    deck('even plate 12 × 12', conductionPlateSecD(12, 12, () => 1)),
    deck('copper inlay 16 × 16', conductionPlateSecD(16, 16, (i, j) => (i >= 5 && i < 11 && j >= 5 && j < 11 ? 100 : 1))),
    deck('patchwork 16 × 16', conductionPlateSecD(16, 16, (i, j) => patch[i][j])),
    deck('long strip 8 × 40', conductionPlateSecD(8, 40, () => 1)),
    deck('layers 20 × 20', conductionPlateSecD(20, 20, (i) => (i % 4 < 2 ? 1 : 30))),
    // nine 3 × 3 copper squares: the helper leaves a few slow directions, so a fixed 16 or 18 steps is too few
    deck('copper squares 18 × 18', conductionPlateSecD(18, 18, (i, j) => (i % 6 < 3 && j % 6 < 3 ? 100 : 1))),
  ];
}

/** |A|·|x| from the lists: entry i is |A[i, 0]·x[0]| + … + |A[i, n − 1]·x[n − 1]|, in float64. */
export function absProductSecD(rowstart, col, val, x) {
  return x.map((_, i) => { let s = 0; for (let k = rowstart[i]; k < rowstart[i + 1]; k++) s += Math.abs(val[k] * x[col[k]]); return s; });
}

/** HELPER's measure: |b − A·x| / (|b| + (10⁻⁵/10⁻³)·||A|·|x||), against 10⁻³. */
export function helperMeasureSecD({ rowstart, col, val, b }, x) {
  const scale = norm2SecD(b) + (HELP_ROUND / HELP_TOL) * norm2SecD(absProductSecD(rowstart, col, val, x));
  return norm2SecD(listResidualSecD(rowstart, col, val, x, b)) / scale;
}

function helperCheck(test, mem, info) {
  if (!mem.x.every(Number.isFinite)) return { ok: false, label: HELP_LABEL, message: 'x holds a number that is not finite' };
  return verdict(helperMeasureSecD(info.loaded, mem.x), HELP_TOL, HELP_LABEL, '', { percent: true });
}

export const helperSolve = {
  id: 'helper-solve', chapter: 9, order: 7, title: 'HELPER', after: [6],
  brief: card({
    summary: 'Solve a large sparse system with four spare vectors',
    task: `Solve A&middot;x = b for <code>x</code>, where A is symmetric positive definite and given in CSR form.`,
    accept: `|b &minus; A&middot;x| &le; 0.1% of |b| plus 0.001% of |u|, where u[i] = &Sigma;<sub>j</sub> |A[i, j]&middot;x[j]| and |v| is the length of v.`,
    limit: `${n0(HELP_PER)}&middot;n cycles per test (${n0(HELP_PER * 144)} on <em>even plate 12 × 12</em>).`,
    inputs: `A is a plate's conduction matrix, at most 5 entries a row. L (lstart, lcol, lval) is close to a factor of A: L&middot;L<sup>T</sup> &asymp; A. <code>x</code> arrives holding old numbers.`,
    detail: `<p>L has a positive diagonal, and wherever L has an entry, (L&middot;L<sup>T</sup>)[i, j] is within 2&middot;10<sup>&minus;5</sup>&middot;&radic;(A[i, i]&middot;A[j, j]) of A[i, j]. The conductances are 0.1 to 100, and A's condition number (its largest eigenvalue over its smallest) is at most ${n0(11000)}.</p>`,
  }),
  intro: [
    { name: 'lstart, lcol, lval',
      text: `A lower triangular L in CSR form, as A is, but each row's columns increase, so its last entry is L[i, i]. L has an entry wherever the lower half of A has one.`,
      code: `for i in range(len(r)):\n    d = lval[lstart[i + 1] - 1]                    # L[i, i]\n    for k in range(lstart[i], lstart[i + 1] - 1):\n        a = lval[k]                                # L[i, lcol[k]]` },
    { name: 'helper(lstart, lcol, lval, r, z)',
      text: `A Bureau routine: sets z to the solution of L&middot;L<sup>T</sup>&middot;z = r. It costs 4&middot;(nl &minus; n) + 8&middot;n cycles; r and z must be different vectors.`,
      code: `helper(lstart, lcol, lval, r, z)    # z solves L·Lt·z = r` },
    { name: 'listmul(rowstart, col, val, x, y)',
      text: `Your LISTS routine: sets y = A&middot;x.`,
      code: `listmul(rowstart, col, val, p, w)    # w = A·p` },
  ],
  hints: [
    `<p>Conjugate gradients (CONJUGATE's method) with listmul for A&middot;p hits the limit on <em>copper inlay 16 × 16</em> (a 6 &times; 6 patch of conductance 100 in a plate of 1): in the 61 steps that fit in ${n0(307200)} cycles, with a listmul of 2 cycles per entry, b &minus; A&middot;x falls only to 24% of b. One call of helper(lstart, lcol, lval, b, x) costs ${n0(3968)} cycles and leaves b &minus; A&middot;x at 21% of b.</p>`,
    `<p>Repeating x &larr; x + z, with z from helper applied to r = b &minus; A&middot;x, gains less each round: the 41 rounds that fit leave b &minus; A&middot;x at 6.8% of b on the inlay. Conjugate gradients needs 170 steps there to bring r to 5&middot;10<sup>&minus;4</sup> of b; build each new direction from helper's z where it uses r.</p>`,
    `<p>This is the preconditioned conjugate gradient method, with L&middot;L<sup>T</sup> as the preconditioner: start x = 0, r = b, z from helper applied to r, and p = z. Each step: w = A&middot;p by listmul, t = (r&middot;z) / (p&middot;w), x &larr; x + t&middot;p, r &larr; r &minus; t&middot;w, z from helper applied to r, &beta; = (new r&middot;z) / (old r&middot;z), p &larr; z + &beta;&middot;p; stop when r&middot;r &le; 2.5&middot;10<sup>&minus;7</sup> b&middot;b, which is |r| &le; half the 0.1% of |b| allowed, because the updated r drifts from b &minus; A&middot;x (the inlay needs 13 steps).</p>`,
  ],
  precision: P, features: [], library: ['listmul'], dims: [],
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
    about: '|b − A·x| / |b| for the x in memory after each call of listmul. The check uses x as your routine leaves it.',
    data: () => ({ series: [{ label: 'x when listmul was called', from: 'samples' }], x: { calls: 'listmul' }, logy: true }) }],
  par: { cycles: 914087, size: 17, error: 0.369 },
  reference: {
    helpsolve: `# Bureau standard routine: preconditioned conjugate gradients, steps on until |r| <= 10^-5 |b|, where 5 x 10^-4 is enough
${HELPSOLVE_SECD.replace(`${HELP_STOP} * bb`, '1e-10 * bb')}`,
  },
  solutions: {
    intended: { sources: { helpsolve: HELPSOLVE_SECD }, expect: 'pass' },
    naive: { sources: { helpsolve: PLAIN_CD_SECD() }, expect: 'fail', failsOn: 'copper inlay 16 × 16' },
    'helper corrections only': { sources: { helpsolve: CORRECTIONS_SECD() }, expect: 'fail', failsOn: 'copper inlay 16 × 16' },
    'diagonal helper': { sources: { helpsolve: DIAGONAL_CD_SECD() }, expect: 'fail', failsOn: 'layers 20 × 20' },
    'a fixed 16 steps': { sources: { helpsolve: HELPER_FIXED_STEPS_SECD(16) }, expect: 'fail', failsOn: 'copper squares 18 × 18' },
  },
};

// ============================================================================ 9.8 PARTIAL FACTOR

const PART_TOL = 1e-4;
const PART_LABEL = 'the worst |L·Lᵀ − A| on the pattern, as a fraction of √(A[i, i]·A[j, j]),';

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
const PARTIAL_SRC_SECD = `n = len(rowstart) - 1
for i in range(n):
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
/** Only the first common column is taken off an entry below the diagonal (a break after the first match). */
const FIRST_MATCH_SECD = PARTIAL_SRC_SECD.replace(`                s -= lval[u] * lval[v]
                u += 1
                v += 1
`, `                s -= lval[u] * lval[v]
                u += 1
                v += 1
                if j != i:
                    break
`);
/** The walk along the two rows given up at the first column that does not match, once one has (consecutive matches only). */
const MATCHED_RUN_SECD = PARTIAL_SRC_SECD.replace('        u = lstart[i]\n', '        matched = 0\n        u = lstart[i]\n')
  .replace('                v += 1\n            elif lcol[u] < lcol[v]:', '                v += 1\n                matched = 1\n            elif matched == 1:\n                break\n            elif lcol[u] < lcol[v]:');
/** The lower half of A scaled: L[i, j] = A[i, j] / √A[j, j], L[i, i] = √A[i, i] (no products at all). */
const SCALED_LOWER_SECD = `n = len(rowstart) - 1
for i in range(n):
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
  const deck = (name, A, extra = {}, g = rng) => {
    const n = A.length, c = toCSR(A, { rng: g }), { lstart, lcol } = lowerListsSecD(A);
    return { name, dims: { n, nz: c.col.length, nl: lcol.length }, inputs: { ...c, lstart, lcol, ...extra } };
  };
  const plate = (rows, cols, cell) => secdLeak(conductionPlateSecD(rows, cols, cell));
  const ring = [[4, -1, -1], [-1, 4, -1], [-1, -1, 4]];
  // the survey net again with its even-numbered stations first: rows of L then share columns with others between them
  const evensFirst = (n) => [...Array(n).keys()].sort((a, b) => (a % 2) - (b % 2) || a - b);
  let net;
  return [
    deck('three by three plate', plate(3, 3, () => 1)),
    deck('three in a ring', ring, { lval: [9, 9, 9, 9, 9, 9] }),
    // L[3, 2] needs the products of two earlier columns (0 and 1); its own rng keeps the later decks as they were
    deck('four, all tied', [[4, -1, -1, -1], [-1, 4, -1, -1], [-1, -1, 4, -1], [-1, -1, -1, 4]], {}, makeRngSecD('partial four')),
    deck('one unknown', [[2.5]], { lval: [9] }),
    deck('copper inlay 16 × 16', plate(16, 16, (i, j) => (i >= 5 && i < 11 && j >= 5 && j < 11 ? 100 : 1))),
    deck('survey net 12 × 12', net = surveyNetSecD(rng, 12)),
    deck('survey net, evens first', permute(net, evensFirst(144)), {}, makeRngSecD('partial evens first')),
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
  for (let i = 0; i < n; i++) {
    const d = mem.lval[lstart[i + 1] - 1];
    if (!(d > 0)) return { ok: false, label: PART_LABEL, message: `L[${i}, ${i}] is ${fmtMeasure(d)}; it must be positive` };
  }
  return verdict(patternErrorSecD(fromCSR(rowstart, col, val, n), lstart, lcol, mem.lval), PART_TOL, PART_LABEL);
}

export const partialFactor = {
  id: 'partial-factor', chapter: 9, order: 8, title: 'PARTIAL FACTOR', after: [6],
  brief: card({
    summary: 'Find L on the sparsity pattern of A with L·Lᵀ = A there',
    task: `Set <code>lval</code> so that the L it lists on the sparsity pattern <code>lstart</code>, <code>lcol</code> (the positions of A's nonzero entries on and below the diagonal) has a positive diagonal and (L&middot;L<sup>T</sup>)[i, j] = A[i, j] at every entry (i, j) of the pattern.`,
    accept: `|(L&middot;L<sup>T</sup> &minus; A)[i, j]| &le; 10<sup>&minus;4</sup>&middot;&radic;(A[i, i]&middot;A[j, j]) on the pattern.`,
    inputs: `A is symmetric, A[i, i] &gt; 0, every other entry is 0 or negative, and A[i, i] &ge; 1.01 &times; &Sigma;<sub>j&ne;i</sub> |A[i, j]| (strictly diagonally dominant). Such an A is an M-matrix, and for it this L exists. <code>lval</code> arrives holding old numbers.`,
  }),
  hints: [
    `<p>L[i, j] = A[i, j] / &radic;A[j, j] and L[i, i] = &radic;A[i, i] fails <em>three by three plate</em> (4.04 on the diagonal, &minus;1 between neighbours): the picture "L·Lᵀ − A" shows 0.061 or 0.12 on each diagonal entry after the first, where 0.0001 is allowed. Row 4 of L has entries in columns 1, 3 and 4: work out (L&middot;L<sup>T</sup>)[4, 4] from them.</p>`,
    `<p>(L&middot;L<sup>T</sup>)[i, j] = &Sigma;<sub>k</sub> L[i, k]&middot;L[j, k] over the columns where both rows have an entry, so on the diagonal the squares of row i's other entries add on: in row 4, 2 &times; 1/4.04 = 0.495, which is 0.12 of 4.04. Off the diagonal, earlier columns shared by rows i and j count too; <em>three in a ring</em> (3 unknowns, each tied to both others) is the smallest case.</p>`,
    `<p>Fill L row by row, left to right, only at the entries of the pattern: s = A[i, j] &minus; &Sigma; L[i, k]&middot;L[j, k] over the columns k &lt; j that rows i and j share (walk the two rows' increasing columns together), then L[i, j] = s / L[j, j], or L[i, i] = &radic;s. Entries outside the pattern count as 0: this is incomplete Cholesky factorization with no fill-in, IC(0).</p>`,
  ],
  precision: P, features: [], library: [], dims: [],
  routines: [{ name: 'partial', params: [...LIST_PARAMS(), ...L_PATTERN_SECD(), vector('lval', 'out', ['nl'])], starter: '' }],
  // room for memo 2's dot products done column by column (5.86 M steps on layers 20 × 20)
  limits: { stepsStated: true, stepsPerTest: 5e7 },
  tests: partialDecks,
  check: partialCheck,
  views: [
    { kind: 'heat', title: 'L·Lᵀ − A',
      about: '|(L·Lᵀ − A)[i, j]| / √(A[i, i]·A[j, j]) for the L in lval: at most 10⁻⁴ on the pattern; off it, what L leaves out.',
      data(test, mem, info) {
        const { rowstart, col, val, lstart, lcol } = info.loaded, n = rowstart.length - 1;
        if (!mem.lval.every(Number.isFinite)) return null;
        const A = fromCSR(rowstart, col, val, n), M = partialMisfit(A, lstart, lcol, mem.lval);
        let on = 0, off = 0;
        M.forEach((r, i) => r.forEach((e, j) => { if (A[i][j] !== 0 || i === j) on = Math.max(on, e); else off = Math.max(off, e); }));
        return { cells: M, log: true, caption: `largest on the pattern ${fmtMeasure(on)}; off it ${fmtMeasure(off)}` };
      } },
  ],
  par: { cycles: 26964, size: 21, error: 0.0991 },
  reference: {
    partial: `# Bureau standard routine: multiplies across row i's whole span left of column j, zeros included
n = len(rowstart) - 1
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
    'one common column only': { sources: { partial: FIRST_MATCH_SECD }, expect: 'fail', failsOn: 'four, all tied' },
    'common columns side by side only': { sources: { partial: MATCHED_RUN_SECD }, expect: 'fail', failsOn: 'survey net, evens first' },
  },
};

// ============================================================================ 9.9 BREAKDOWN
import { rowScaledError as rowScaledErrorSecD } from './ch02-structure.js';

const BREAK_TOL = 1e-4;
const BREAK_LABEL = 'the worst equation\'s imbalance, as a fraction of its size,';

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
const SHIFTED_ATTEMPT = (onFail = '                        ok = 0\n                        break\n') => `n = len(b)
ok = 0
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
const DIAG_LOOP = (stop) => 'n = len(b)\n' + HELPER_LOOP(stop).replace('helper(lstart, lcol, lval, r, z)\n', `for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        if col[k] == i:
            z[i] = r[i] / val[k]
`).replace('    helper(lstart, lcol, lval, r, z)\n', `    for i in range(n):
        for k in range(rowstart[i], rowstart[i + 1]):
            if col[k] == i:
                z[i] = r[i] / val[k]
`);

const TWO_JOINTS_SECD = [[4.7, 4, 1, -1], [4, 4.7, 0, -3], [1, 0, 4.7, 2], [-1, -3, 2, 4.7]];
/** The second check case: its partial factor exists only once each A[i, i] is made at least 19.3 % larger. */
const CHECK_TWO_SECD = [[6, 3, 4, -1], [3, 3.5, 0, -3], [4, 0, 5, 2], [-1, -3, 2, 3.5]];
/** Per-deck cycle limits, from the intended run composed with the Bureau's listmul (see the job's comment). */
const BREAK_CAPS = { 'check case 1': 1700, 'check case 2': 2300, 'truss 1': 309000, 'truss 2': 294200, 'truss 3': 450700, 'truss 4': 227700, 'truss 5': 364700, 'wide truss 6 × 14': 1176500 };

function breakdownDecks(rng) {
  const deck = (name, A, h = rng) => {
    const n = A.length, c = toCSR(A, { rng: h }), { lstart, lcol } = lowerListsSecD(A);
    return { name, dims: { n, nz: c.col.length, nl: lcol.length }, inputs: { ...c, lstart, lcol, b: rhs(h, n), x: new Array(n).fill(9) }, cycleCap: BREAK_CAPS[name] };
  };
  const g = makeRngSecD('breakdown trusses');
  // check case 2 draws from its own rng, so the trusses' b and list order are as before it was added
  const decks = [deck('check case 1', TWO_JOINTS_SECD), deck('check case 2', CHECK_TWO_SECD, makeRngSecD('breakdown check case 2'))];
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
// "check case 1": its cross-joint block [[1, −1], [0, −3]] is not symmetric, so no pin-jointed truss gives
// it, and the card calls it a check case. "Check case 2" (round 4) needs each A[i, i] at least 19.3 %
// heavier: every fixed c of 0.195 or more takes truss 4 over its cap (105–121 % at stops 10⁻⁴ to 10⁻⁶) or
// fails another deck's check, so only a retry passes every deck. The player writes the attempt inline
// (a second routine with a result must always be written, so it is not declared).
export const breakdown = {
  id: 'breakdown', chapter: 9, order: 9, title: 'BREAKDOWN', after: [6],
  brief: card({
    summary: 'Solve truss systems whose factor on the pattern can fail',
    task: `Solve A&middot;x = b for <code>x</code>, where A is symmetric positive definite and given in CSR form.`,
    accept: `Each equation balances to within 10<sup>&minus;4</sup> of its size.`,
    limit: `Each test has its own cycle limit: ${n0(BREAK_CAPS['check case 1'])} on <em>check case 1</em>, ${n0(BREAK_CAPS['check case 2'])} on <em>check case 2</em>, and ${n0(BREAK_CAPS['truss 4'])} to ${n0(BREAK_CAPS['wide truss 6 × 14'])} on the trusses.`,
    inputs: `<code>lval</code> is room for one L on the pattern lstart, lcol (A's entries on and below the diagonal). Entries off the diagonal can be positive or negative. <code>x</code> arrives holding old numbers.`,
    detail: `<p>Equation i balances when |b[i] &minus; A[i, :]&middot;x| &le; 10<sup>&minus;4</sup> &times; (&Sigma;<sub>j</sub> |A[i, j]| &times; max<sub>j</sub> |x[j]| + |b[i]|). helper works with any L on the pattern whose diagonal has no zeros.</p>`,
  }),
  intro: [
    { name: 'partial(rowstart, col, val, lstart, lcol, lval)',
      text: `Your PARTIAL FACTOR routine: sets lval to the incomplete Cholesky factor, L on the pattern with L&middot;L<sup>T</sup> = A there, where such an L exists.`,
      code: `partial(rowstart, col, val, lstart, lcol, lval)` },
  ],
  hints: [
    `<p>Calling partial (incomplete Cholesky, built as in PARTIAL FACTOR) and then preconditioned conjugate gradients as in HELPER stops on <em>check case 1</em> with "square root of a negative number: sqrt(-0.167830)". Its A = [[4.7, 4, 1, &minus;1], [4, 4.7, 0, &minus;3], [1, 0, 4.7, 2], [&minus;1, &minus;3, 2, 4.7]] is positive definite (smallest eigenvalue 0.14), but the pivots (the numbers under the square roots) are 4.7, 1.29575, 4.48724 and &minus;0.16783.</p>`,
    `<p>Rounding is not the cause: with every digit kept the last is &minus;0.167853, because the pattern leaves out L[2, 1] = &minus;0.748; the full factor, which has it, has 0.760 under its last root. Taking each A[i, i] as (1 + c)&middot;A[i, i] shrinks what is subtracted, but a small c need not be enough (on <em>check case 1</em>, c = 0.004 still leaves &minus;0.067 and c = 0.008 gives 0.030), and L&middot;L<sup>T</sup> from that nearby matrix is still a good enough preconditioner.</p>`,
    `<p>This is shifted incomplete Cholesky (Manteuffel's diagonal shift): compute as partial does, with each A[i, i] taken as (1 + c)&middot;A[i, i], starting with c = 0, and when a pivot comes out &le; 0, set c to 0.001 (or double it) and start again from row 0. Then run preconditioned conjugate gradients as in HELPER with that L, stopping at r&middot;r &le; 10<sup>&minus;8</sup> b&middot;b; <em>check case 1</em> needs c = 0.008, <em>check case 2</em> needs 0.256, and the trusses that break need 0.008 to 0.032.</p>`,
  ],
  precision: P, features: [], library: ['listmul', 'partial'], dims: [], exports: [],
  routines: [{ name: 'trusssolve', params: [...LIST_PARAMS(), ...L_PATTERN_SECD(), vector('b', 'in'), vector('x', 'out'), vector('lval', 'scratch', ['nl']),
    vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch'), vector('z', 'scratch')], starter: '' }],
  natives: { helper: makeHelperNative() },
  // room for the factor's dot products done column by column, `for k in range(j)` over both rows (7.2 M steps on truss 5)
  limits: { cyclesStated: true, stepsStated: true, stepsPerTest: 5e7 },
  tests: breakdownDecks,
  check: breakdownCheck,
  par: { cycles: 1703162, size: 53, error: 0.0878 },
  solutions: {
    intended: { sources: { trusssolve: TRUSSSOLVE('1e-8') }, expect: 'pass' },
    naive: { sources: { trusssolve: `partial(rowstart, col, val, lstart, lcol, lval)\n${HELPER_LOOP('1e-8')}` }, expect: 'fail', failsOn: 'check case 1' },
    'a tiny pivot where one fails': { sources: { trusssolve: TINY_PIVOT('1e-8') }, expect: 'fail', failsOn: 'truss 1' },
    'always c = 0.01': { sources: { trusssolve: FIXED_SHIFT('0.01', '1e-8') }, expect: 'fail', failsOn: 'truss 5' },
    'always c = 0.03': { sources: { trusssolve: FIXED_SHIFT('0.03', '1e-8') }, expect: 'fail', failsOn: 'check case 2' },
    'always c = 0.2': { sources: { trusssolve: FIXED_SHIFT('0.2', '1e-8') }, expect: 'fail', failsOn: 'truss 4' },
    'no helper': { sources: { trusssolve: PLAIN_LOOP('1e-8') }, expect: 'fail', failsOn: 'truss 1' },
    'diagonal helper': { sources: { trusssolve: DIAG_LOOP('1e-8') }, expect: 'fail', failsOn: 'truss 1' },
  },
};

const SECTION_D = [helperSolve, partialFactor, breakdown];
const FAMILY_D = { 'helper-solve': [1920, 1e-3, 1e4], 'partial-factor': [1920, 1e-3, 1e4], breakdown: [4000, 1e-6, 1e4] };
// ============================================================================ end of SECTION D

// ============================================================================ SECTION E: 9.10 THREE PROBES, 9.11 PROBES BY PATTERN, 9.12 RANKING
// An import declaration is hoisted wherever it stands; the alias keeps it clear of other sections.
import { operatorNative as sealedOperatorE } from './util.js';

const PROBE_TOL_E = 1e-6;
const PROBE_LABEL_E = 'the worst entry\'s error, as a fraction of the true entry,';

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

const RECOVER = `n = len(v)
for k in range(3):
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

/** Unit vectors up to n = 3; above, columns 3 apart, but a last group of fewer than three columns gets only its first column (Codex, round 5). */
const RECOVER_SHORT_TAIL_E = `n = len(v)
if n <= 3:
${RECOVER_UNIT.trimEnd().split('\n').map((l) => `    ${l}`).join('\n')}
else:
    for k in range(3):
        v[:] = 0
        for j in range(k, n, 3):
            if j - j % 3 + 2 < n or j % 3 == 0:
                v[j] = 1
        apply(v, y)
        for j in range(k, n, 3):
            if j - j % 3 + 2 < n or j % 3 == 0:
                d[j] = y[j]
                if j > 0:
                    up[j - 1] = y[j - 1]
                if j < n - 1:
                    lo[j + 1] = y[j + 1]
`;

export const threeProbes = {
  id: 'three-probes', chapter: 9, order: 10, title: 'THREE PROBES',
  brief: card({
    summary: 'Recover a tridiagonal matrix from three products',
    task: `Set <code>d</code>, <code>lo</code> and <code>up</code> to the diagonals of the matrix T, which is available only through products with <code>apply</code>: d[i] = T[i, i], lo[i] = T[i, i &minus; 1], up[i] = T[i, i + 1].`,
    accept: `Each entry within one millionth of the entry of T it stands for. lo[0] and up[n &minus; 1] are not checked.`,
    limit: `3 calls of <code>apply</code> per test.`,
    inputs: `T is tridiagonal (zero except on the diagonal and the two diagonals next to it), and every entry on those three diagonals is nonzero. T is not symmetric.`,
  }),
  intro: [
    { name: 'apply(v, y)',
      text: `A Bureau routine, the only access to T: sets y = T&middot;v, each entry worked out exactly and rounded once to 6 digits. It costs 5&middot;n cycles; v and y must be different vectors.`,
      code: `v[:] = 0\nv[1] = 1\napply(v, y)    # y is now column 1 of T` },
    { name: 'Call quota',
      text: `A job can limit the calls of a routine on each test. The test shows the count, and the call over the quota stops the machine.`,
      code: `apply(v, y)    # call 4 of 3: "call quota" fault` },
  ],
  hints: [
    `<p>One call per column passes <em>two</em> and <em>three</em>, but on <em>four</em> the fourth call stops with "call quota: apply may be called 3 times on this test; this was call 4". After the first call (v[0] = 1) only y[0] and y[1] are nonzero, because column 0 of T has entries only in rows 0 and 1.</p>`,
    `<p>y = T&middot;v is the sum of T's columns, each times its v[j]. Columns 0 and 3 share no row (they are structurally orthogonal), so with v[0] = v[3] = 1 and every other v[j] = 0, each y[i] is one entry of T: y[0] = T[0, 0], y[1] = T[1, 0], y[2] = T[2, 3], y[3] = T[3, 3].</p>`,
    `<p>This is the Curtis&ndash;Powell&ndash;Reid method for a tridiagonal matrix: for k = 0, 1, 2, set v[j] = 1 for j = k, k + 3, k + 6, &hellip; and 0 elsewhere, call apply(v, y), and for each such j copy d[j] = y[j], up[j &minus; 1] = y[j &minus; 1] and lo[j + 1] = y[j + 1] where they exist. Each copied entry is one entry of T times 1, so nothing is lost to rounding.</p>`,
  ],
  precision: P, features: [], library: [], dims: [], exports: [],
  routines: [{ name: 'recover', params: [vector('lo', 'out'), vector('d', 'out'), vector('up', 'out'), vector('v', 'scratch'), vector('y', 'scratch')], starter: '' }],
  natives: { apply: { ...sealedOperatorE({ matrix: tridiagDenseE, cost: ({ cols }) => 5 * cols, x: 'v', y: 'y' }), description: 'Sets y = T·v; T is available only through this product.', costText: '5·n cycles' } },
  limits: { calls: { apply: 3 } },
  tests(rng) {
    const deck = (name, t, extra = {}) => ({ name, dims: { n: t.td.length }, inputs: { ...extra }, ...t });
    const hand = (rows) => ({ td: rows.map((r, i) => r[i]), tlo: rows.map((r, i) => (i > 0 ? r[i - 1] : 0)), tup: rows.map((r, i) => (i + 1 < rows.length ? r[i + 1] : 0)) });
    const four = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (__, j) => (Math.abs(i - j) <= 1 ? r6(i + 1 + (j + 1) / 10) : 0)));
    const old = (n) => ({ lo: new Array(n).fill(9), d: new Array(n).fill(9), up: new Array(n).fill(9), v: new Array(n).fill(9), y: new Array(n).fill(9) });
    const [two, three, fourD, twelve, forty, ninety] = [
      deck('two', hand([[3, -1.5], [0.25, 2]])),
      deck('three', sealedTridiagE(rng, 3, 1)),
      deck('four', hand(four)),
      deck('twelve, old numbers', sealedTridiagE(rng, 12, 1), old(12)),
      deck('forty, wide range', sealedTridiagE(rng, 40, 3)),
      deck('ninety', sealedTridiagE(rng, 90, 2)),
    ];
    // round 5: n = 5 ends with a group of two columns (3 and 4); drawn last, so the other decks keep their numbers
    const five = deck('five', sealedTridiagE(rng, 5, 1));
    return [two, three, fourD, five, twelve, forty, ninety];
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
  par: { cycles: 2340, size: 12, error: 0 },
  solutions: {
    intended: { sources: { recover: RECOVER }, expect: 'pass' },
    naive: { sources: { recover: 'n = len(v)\n' + RECOVER_UNIT }, expect: 'fail', failsOn: 'four' },
    'every other column': {
      sources: { recover: RECOVER.replace('range(3)', 'range(2)').replaceAll('n, 3)', 'n, 2)') },
      expect: 'fail', failsOn: 'three',
    },
    'does not clear v': { sources: { recover: RECOVER.replace('    v[:] = 0\n', '') }, expect: 'fail', failsOn: 'two' },
    'a last group of two gets one column': { sources: { recover: RECOVER_SHORT_TAIL_E }, expect: 'fail', failsOn: 'five' },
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

const FIRST_FIT_GROUPING = `work[:] = -1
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
`;
const GROUP_PROBES = `for g in range(ng):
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
const RECOVERALL = 'n = len(v)\n' + FIRST_FIT_GROUPING + GROUP_PROBES;

/** Columns s apart share a probe, with s = 2·(widest reach from the diagonal) + 1, or a fixed s. */
const strideProbes = (s) => `n = len(v)
${s === null ? `w = 0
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
/** First fit over the columns reached through shared rows from column 0, smallest reached column next, with no new
 * start when none is left (Codex, round 5): v marks the columns reached, y marks groups. On a connected pattern it
 * takes the columns in the same order as first fit, j = 0, 1, …. */
const reachedFromZeroE = `n = len(v)
v[:] = 0
y[:] = -1
ng = 0
v[0] = 1
j = 0
while j < n:
    for kk in range(rowstart[j], rowstart[j + 1]):
        i = col[kk]
        v[i] = 1
        for k in range(rowstart[i], rowstart[i + 1]):
            if group[col[k]] >= 0:
                y[group[col[k]]] = j
    g = 0
    while g < ng and y[g] == j:
        g += 1
    group[j] = g
    if g == ng:
        ng += 1
    nxt = n
    for c in range(n):
        if v[c] == 1 and group[c] < 0 and c < nxt:
            nxt = c
    j = nxt
${GROUP_PROBES}`;
/** Columns j % 3 share a probe when no row lists more than 3 entries (THREE PROBES' rule), first fit otherwise. */
const threeWhenNarrowE = (() => {
  return `n = len(v)
wide = 0
for i in range(n):
    if rowstart[i + 1] - rowstart[i] > 3:
        wide = 1
if wide == 0:
    for j in range(n):
        group[j] = j % 3
    ng = 3
else:
${FIRST_FIT_GROUPING.trimEnd().split('\n').map((l) => `    ${l}`).join('\n')}
${GROUP_PROBES}`;
})();

/** The step limit, stated (round 4): the intended takes at most 235,526 steps; first fit that tests each pair of
 * columns by going through every row's list takes 14,317,807 on the nine-point plate (Codex's variant 26,600,514). */
const PBP_STEPS_E = 5e7;

/** Each deck's quota (greedy grouping in natural column order; the chapter test recomputes them). */
export const PBP_QUOTAS = { 'three diagonals, n = 12': 3, 'five diagonals, n = 20': 5, 'plate 10 × 10': 7, 'nine-point plate 10 × 10': 9, 'net 10 × 10': 11, 'plate, renumbered': 9, 'chain, renumbered': 4, 'two networks, n = 40': 7 };

export const probesByPattern = {
  id: 'probes-by-pattern', chapter: 9, order: 11, title: 'PROBES BY PATTERN', optional: true,
  brief: card({
    summary: 'Recover a sparse matrix from as few products as allowed',
    task: `Set val[k] = A[i, col[k]] for every entry k listed in row i of A, which is available only through products: <code>apply(v, y)</code> sets y = A&middot;v.`,
    accept: `Each entry within one millionth of the entry of A it stands for.`,
    limit: `Each test has its own quota of <code>apply</code> calls: 3 on <em>three diagonals, n = 12</em>, up to 11 on <em>net 10 × 10</em>.`,
    inputs: `rowstart and col give A's sparsity pattern (where its nonzero entries are) in CSR form. Every A[i, i] is listed, and the pattern is symmetric (A[i, j] is listed exactly when A[j, i] is), though the two entries differ. <code>group</code> starts at &minus;1; once every group[j] &ge; 0, the picture "Your probes" colours column j by group[j].`,
  }),
  hints: [
    `<p>Grouping columns 2w + 1 apart, as THREE PROBES does for w = 1, where w is the bandwidth (rows reach at most w columns from the diagonal), passes the first two tests. On <em>plate 10 × 10</em> (each of 100 cells tied to up to 4 neighbours, at most 10 columns away) that stride is 21, and the eighth call stops the machine: the quota is 7, and row 11 has entries only in columns 1, 10, 11, 12 and 21.</p>`,
    `<p>Two columns can share a probe when no row has entries in both (they are structurally orthogonal), and that depends only on the sparsity pattern. On the plate, column 0 shares rows only with columns 1, 2, 10, 11 and 20, so column 3 or column 30 could join its probe.</p>`,
    `<p>This is greedy graph colouring, the Curtis&ndash;Powell&ndash;Reid grouping for any pattern (colour the graph whose nodes are columns, joined when some row has entries in both): take the columns in order j = 0, 1, &hellip;, and for each mark the groups of the other columns listed in every row that lists column j, and give j the smallest unmarked group (the number of groups is each test's quota). Then for each group g, set v[j] = 1 on its columns and 0 elsewhere, call apply(v, y), and set val[k] = y[i] for every entry k of row i whose column is in group g.</p>`,
  ],
  precision: P, features: [], library: [], dims: [], exports: [],
  limits: { stepsStated: true, stepsPerTest: PBP_STEPS_E },
  routines: [{ name: 'recoverall', params: [vector('rowstart', 'in', ['n+1'], 'int'), vector('col', 'in', ['nz'], 'int'), vector('val', 'out', ['nz']),
    vector('v', 'scratch'), vector('y', 'scratch'), vector('group', 'scratch', ['n'], 'int'), vector('work', 'scratch', ['nz'], 'int')], starter: '' }],
  natives: {
    apply: {
      ...sealedOperatorE({
        matrix: (test) => { const { rowstart, col } = test.inputs; return fromCSR(rowstart, col, test.sealed); },
        cost: ({ cols }) => 5 * cols, x: 'v', y: 'y',
      }),
      description: 'Sets y = A·v; A is available only through this product.', costText: '5·n cycles',
    },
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
      // a chain of 12 (three diagonals) numbered at random: rows of at most 3 entries whose columns j % 3 share rows
      deck('chain, renumbered', renumberRowsE(band(12, 1), rng.shuffle([...Array(12).keys()]))),
      // round 5: two networks with no wire between them, a 5 × 5 plate (0 to 24) and a chain of 15 (25 to 39), so a
      // grouping that follows shared rows out from column 0 never reaches the chain
      deck('two networks, n = 40', patternRowsE(40, [...gridEdgesE(5), ...Array.from({ length: 14 }, (_, i) => [25 + i, 26 + i])])),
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
    about: 'A dot for each listed entry, coloured by its column\'s group; a ring (a grey square when small) where val does not hold the entry yet.',
    data(test, mem, info) {
      const { rowstart, col } = info.loaded, n = rowstart.length - 1;
      const cells = zeros(n), base = zeros(n).map((r) => r.map(() => false));
      for (let i = 0; i < n; i++) for (let k = rowstart[i]; k < rowstart[i + 1]; k++) { cells[i][col[k]] = mem.val[k]; base[i][col[k]] = true; }
      const g = mem.group, ok = g.every((x) => Number.isInteger(x) && x >= 0);
      const used = ok ? new Set(g).size : 0;
      return { cells, base, ...(ok ? { groups: g } : {}), caption: ok ? `columns in ${used} group${used === 1 ? '' : 's'}` : 'no colours until every group[j] is 0 or more' };
    },
  }],
  par: { cycles: 20320, size: 29, error: 0 },
  solutions: {
    intended: { sources: { recoverall: RECOVERALL }, expect: 'pass' },
    naive: { sources: { recoverall: strideProbes(null) }, expect: 'fail', failsOn: 'plate 10 × 10' },
    'stride 3, as in THREE PROBES': { sources: { recoverall: strideProbes(3) }, expect: 'fail', failsOn: 'five diagonals, n = 20' },
    'one column a probe': { sources: { recoverall: strideProbes('n') }, expect: 'fail', failsOn: 'three diagonals, n = 12' },
    'first fit, last column first': { sources: { recoverall: orderedGreedy('n - 1 - t') }, expect: 'pass' },
    'first fit, jumbled order': { sources: { recoverall: orderedGreedy('(37 * t) % n') }, expect: 'fail', failsOn: 'plate 10 × 10' },
    'j % 3 when rows are short': { sources: { recoverall: threeWhenNarrowE }, expect: 'fail', failsOn: 'chain, renumbered' },
    'first fit, out from column 0': { sources: { recoverall: reachedFromZeroE }, expect: 'fail', failsOn: 'two networks, n = 40' },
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
// The step limit, stated (round 4). The intended takes at most 222,945 steps; a program that goes through
// every list once for each paper, every round (the card's sum read literally), takes 88,903,063 on
// random, n = 1000 (Codex's variant 101,903,076): over the stated 50,000,000 (as FEWEST), which keeps a
// runaway loop to a few seconds a deck; the tip says how to fit.
const RANK_STEPS_E = 5e7;
// Round 5: papers 0 and 1 cite each other, and paper 2 cites nothing (Codex's three papers).
const RANK_RING_NAME_E = 'two cite each other';
const RANK_RING_E = [[1], [0], []];
const RANK_LABEL_E = 'the worst share\'s error, as a fraction of the true share,';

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

const SHARE_ROUNDS = `s[:] = 1.0 / n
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
const SHARES = 'n = len(s)\n' + SHARE_ROUNDS;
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
/** Hand each paper's unspent share along its citations, last paper first, for ten sweeps, then scale to 1. The random
 * decks cite only earlier papers, so one such sweep reaches every paper; the long chain's numbers are scrambled so it does not. */
const SHARES_SWEEPS_E = `n = len(s)
s[:] = 0
t[:] = 0.15 / n
for sweep in range(10):
    for q in range(n):
        i = n - 1 - q
        s[i] += t[i]
        c = rowstart[i + 1] - rowstart[i]
        if c > 0:
            p = 0.85 * t[i] / c
            for k in range(rowstart[i], rowstart[i + 1]):
                t[col[k]] += p
        t[i] = 0
tot = 0.0
for j in range(n):
    tot += s[j]
s[:] = s / tot
`;
/** Papers that no remaining paper cites are taken out one by one, each handing 0.85·s[i]/c[i] on (exact when no
 * citations go round in a ring), then the shares are scaled to 1; the rounds run only when no paper could be taken
 * out at all (Codex, round 5): a ring left behind after some papers are taken out is treated as finished. */
const SHARES_PEELED_E = `n = len(s)
t[:] = 0
for i in range(n):
    for k in range(rowstart[i], rowstart[i + 1]):
        t[col[k]] += 1
s[:] = 1
removed = 0
more = 1
while more == 1:
    more = 0
    for q in range(n):
        i = n - 1 - q
        if t[i] == 0:
            t[i] = -1
            removed += 1
            more = 1
            c = rowstart[i + 1] - rowstart[i]
            for k in range(rowstart[i], rowstart[i + 1]):
                s[col[k]] += 0.85 * s[i] / c
                t[col[k]] -= 1
if removed == 0:
${SHARE_ROUNDS.trimEnd().split('\n').map((l) => `    ${l}`).join('\n')}
else:
    tot = 0.0
    for j in range(n):
        tot += s[j]
    s[:] = s / tot
`;
/** Pass 0.85 along the citations, add 0.15/n, then divide by the total every round: the total is 1, but the lost share goes to every paper in proportion to its own share. */
const SHARES_RESCALED = SHARES_LEAKY.replace('    e = 0.0\n', '    tot = 0.0\n    for j in range(n):\n        tot += t[j]\n    t[:] = t / tot\n    e = 0.0\n');

export const ranking = {
  id: 'ranking', chapter: 9, order: 12, title: 'RANKING', optional: true,
  brief: card({
    summary: 'Rank papers by the citations that reach them',
    task: `Set <code>s</code> to n shares that sum to 1, with s[j] &minus; 0.85&middot;(the share passed to paper j) the same for every j. The share passed to j is &Sigma; s[i]/c[i] over the papers i that cite j, where c[i] is the number of papers i cites.`,
    accept: `The shares sum to 1 within 0.01, and each is within 1% of the exact share.`,
    limit: `${n0(RANK_STEPS_E)} steps per test.`,
    inputs: `Paper i cites papers col[k] for k from rowstart[i] to rowstart[i + 1] &minus; 1, so c[i] = rowstart[i + 1] &minus; rowstart[i]. A paper can cite nothing.`,
  }),
  hints: [
    `<p>Repeating t[j] = 0.15/n + 0.85&middot;(the share passed to j), then s = t, from s[j] = 1/n, fails <em>papers citing nothing</em> (6 papers; 0 and 4 cite nothing): the shares sum to 0.2818, not 1. The total, shown under "Your shares", is 0.7167, 0.4959 and 0.3253 after the first three rounds, then 0.2818 from the fourth round on.</p>`,
    `<p>A paper that cites nothing passes its share to no one, so each round loses 0.85 times those papers' shares: 0.85 &times; 2/6 = 0.2833 in the first round, which leaves 0.7167. The task allows adding the same amount to every paper.</p>`,
    `<p>This is PageRank with damping factor 0.85, computed by power iteration: in each round, add up the shares of the papers that cite nothing into L, set every t[j] = (0.15 + 0.85&middot;L)/n, add 0.85&middot;s[i]/c[i] into t[col[k]] for each citation, then copy t into s. The total stays 1, and the errors added up over all papers shrink each round to at most 0.85 of what they were; stop when no share changes by more than 1/10,000 of itself (10 to 57 rounds on these tests).</p>`,
  ],
  precision: P, features: [], library: [], dims: [], exports: [],
  limits: { stepsStated: true, stepsPerTest: RANK_STEPS_E },
  routines: [{ name: 'shares', params: [vector('rowstart', 'in', ['n+1'], 'int'), vector('col', 'in', ['nz'], 'int'), vector('s', 'out'), vector('t', 'scratch')], starter: '' }],
  tests(rng) {
    const deck = (name, rows, old = false) => {
      const n = rows.length, rowstart = [0], col = [];
      for (const r of rows) { const cs = [...r]; rng.shuffle(cs); col.push(...cs); rowstart.push(col.length); }
      return { name, dims: { n, nz: col.length }, inputs: { rowstart, col, ...(old ? { s: new Array(n).fill(9), t: new Array(n).fill(9) } : {}) } };
    };
    const first = [
      deck('every paper cites', [[1], [2, 3], [0], [0, 2]]),
      deck('papers citing nothing', [[], [0], [0, 1], [1], [], [2, 3, 4]], true),
      deck('random, n = 30', citationRowsE(rng, 30, 3, 0.1)),
      deck('random, n = 200', citationRowsE(rng, 200, 4, 0.05)),
      deck('many cite nothing', citationRowsE(rng, 200, 4, 0.3)),
    ];
    const big = deck('random, n = 1000', citationRowsE(rng, 1000, 5, 0.2));
    // The chain's papers are numbered at random (paper p[t] cites paper p[t − 1]), so that no sweep order
    // follows it; drawn after the big deck, which keeps its numbers.
    const p = Array.from({ length: 300 }, (_, i) => i); rng.shuffle(p);
    const chain = Array.from({ length: 300 }, () => []);
    for (let t = 1; t < 300; t++) chain[p[t]] = [p[t - 1]];
    const chainDeck = deck('a long chain', chain);
    // round 5: citations that go round in a ring, and a paper that cites nothing; drawn last, so the others keep their numbers
    const ring = deck(RANK_RING_NAME_E, RANK_RING_E);
    return [...first.slice(0, 2), ring, ...first.slice(2), chainDeck, big];
  },
  check(test, mem, info) {
    const { rowstart, col } = info.loaded, n = rowstart.length - 1, truth = rankingTruthE(test, rowstart, col);
    const sum = mem.s.reduce((a, b) => a + b, 0);
    if (!Number.isFinite(sum)) return { ok: false, label: RANK_LABEL_E, message: 's holds a number that is not finite' };
    if (!(Math.abs(sum - 1) <= RANK_SUM_TOL_E)) {
      return { ok: false, label: RANK_LABEL_E, message: `your shares sum to ${fmtMeasure(sum, 4)}; they must sum to 1 within 0.01` };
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
    about: 'Each paper\'s share in s, on a log scale. The dashed line is 0.15/n.',
    data(test, mem, info) {
      const n = info.loaded.rowstart.length - 1, sum = mem.s.reduce((a, b) => a + b, 0);
      return {
        x: mem.s.map((_, j) => j), series: [{ label: 'your share', y: mem.s }], points: true, logy: true, floor: 1e-6,
        lines: [{ y: 0.15 / n, label: '0.15/n' }], xlabel: 'paper', caption: `the shares sum to ${fmtMeasure(sum, 6)}`,
      };
    },
  }],
  par: { cycles: 438583, size: 20, error: 0.0081 },
  solutions: {
    intended: { sources: { shares: SHARES }, expect: 'pass' },
    naive: { sources: { shares: SHARES_LEAKY }, expect: 'fail', failsOn: 'papers citing nothing' },
    'a paper citing nothing keeps its share': { sources: { shares: SHARES_KEEPS }, expect: 'fail', failsOn: 'papers citing nothing' },
    'fifteen rounds': { sources: { shares: SHARES_FIXED(15) }, expect: 'fail', failsOn: 'a long chain' },
    'loses the share, then scales to 1': { sources: { shares: SHARES_SCALED }, expect: 'pass' },
    'loses the share, rescales every round': { sources: { shares: SHARES_RESCALED }, expect: 'fail', failsOn: 'papers citing nothing' },
    'ten sweeps, last paper first': { sources: { shares: SHARES_SWEEPS_E }, expect: 'fail', failsOn: 'a long chain' },
    'papers taken out in turn, rounds only if none can be': { sources: { shares: SHARES_PEELED_E }, expect: 'fail', failsOn: RANK_RING_NAME_E },
  },
};

const SECTION_E = [threeProbes, probesByPattern, ranking];
const FAMILY_E = { 'three-probes': [90, 1e-3, 1e3], 'probes-by-pattern': [1000, 1e-3, 1e3], ranking: [5000, 1, 5000] };
// ============================================================================ end of SECTION E

export const jobs = [lists, otherWay, envelope, ...SECTION_B, ...SECTION_C, ...SECTION_D, ...SECTION_E];

export const family = {
  // [largest dimension (n, nz or ns), smallest nonzero size, largest size]; index lists count as numbers here
  lists: [4000, 1e-30, 1e6], 'other-way': [4000, 1e-6, 1e6], envelope: [20000, 1e-3, 1e5],
  ...FAMILY_B, ...FAMILY_C, ...FAMILY_D, ...FAMILY_E,
};
