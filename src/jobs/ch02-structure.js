// Chapter 2 · Banded and symmetric systems (Mark II, 4 digits, vector unit).
import { ref } from '../engine/index.js';
import { card, round, verdict, vector, matrix } from './util.js';

const P = 4;
const TOL = 0.02;
/** The balance test shared by the Chapter 2 cards. */
const BALANCE = `|b[i] &minus; A[i, :]&middot;x| &le; ${TOL} &times; (&Sigma;<sub>j</sub> |A[i, j]| &times; max<sub>j</sub> |x[j]| + |b[i]|)`;
const BALANCE_LINE = `Each equation's residual (b[i] minus its left side) is at most ${TOL * 100}% of its size.`;
const BALANCE_DETAIL = `<p>The size of equation i is &Sigma;<sub>j</sub> |A[i, j]| &times; max<sub>j</sub> |x[j]| + |b[i]|. For every row i: ${BALANCE}.</p>`;
const LABEL = "the worst equation's residual, in % of its size,";
/** Name a random deck by its size; a repeated size gets a suffix so that names stay unique. */
function randomName(decks, n) {
  const base = `random, n = ${n}`;
  let name = base;
  for (let k = 2; decks.some((d) => d.name === name); k++) name = `${base} (${k})`;
  return name;
}

/**
 * The Chapter 2 balance: each equation's imbalance against the size of its coefficients times the
 * largest unknown (plus |b[i]|). Unlike the term-by-term measure it does not demand relative
 * accuracy in an equation whose own terms happen to cancel or vanish.
 */
export function rowScaledError(A, x, b) {
  const big = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  let worst = 0;
  for (let i = 0; i < A.length; i++) {
    let r = b[i], rowSum = 0;
    for (let j = 0; j < x.length; j++) { r -= A[i][j] * x[j]; rowSum += Math.abs(A[i][j]); }
    const scale = rowSum * big + Math.abs(b[i]);
    const e = scale === 0 ? (r === 0 ? 0 : Infinity) : Math.abs(r) / scale;
    if (!(e <= worst)) worst = Number.isNaN(e) ? Infinity : e;
  }
  return worst;
}

export const chapter = {
  id: 'ch2', number: 2, title: 'Banded and symmetric systems', machine: 'Mark II', precision: P,
  intro: `<p>Linear systems whose matrix is sparse (mostly zeros) with its nonzeros in a fixed pattern, such as a band about the diagonal, or symmetric with only its lower half stored. From here the machine keeps 4 significant digits.</p>`,
};

// ----------------------------------------------------------------------------- deck helpers

const r4 = (x) => round(x, P);
const zeros = (n) => Array.from({ length: n }, () => new Array(n).fill(0));
/** A random figure in [lo, hi], never closer to zero than 0.01 (so the cards' lower bounds hold). */
function fig(rng, lo, hi) {
  for (;;) { const v = r4(rng.uniform(lo, hi)); if (Math.abs(v) >= 0.01) return v; }
}
const randVec = (rng, n, lo = -99.99, hi = 99.99) => Array.from({ length: n }, () => fig(rng, lo, hi));
const sgn = (rng) => (rng.next() < 0.5 ? -1 : 1);
/** A coupling: zero now and then, otherwise between 0.05 and `hi` in size. */
const coupling = (rng, hi, zeroChance) => (rng.next() < zeroChance ? 0 : sgn(rng) * r4(rng.uniform(0.05, hi)));

/** Each diagonal is nonzero and at least DOM times the sum of the sizes of the rest of its row. */
export const DOM = 1.1;
const DOMINANT_CORE = `A is diagonally dominant: each |A[i, i]| is nonzero and at least ${DOM} times the sum of the other |A[i, j]| in row i`;
const DOMINANT = `${DOMINANT_CORE}.`;
export function rowDominant(A, f = DOM) {
  return A.every((row, i) => row[i] !== 0 && Math.abs(row[i]) >= f * row.reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0));
}

/** Diagonal entry at least DOM times `off`, by a random margin, with a random sign. */
function dominantDiag(rng, off, lo = 0.5, hi = 4) {
  let d = r4(DOM * off + rng.uniform(lo, hi));
  if (d < DOM * off) d = r4(DOM * off * 1.01 + 0.01);
  return sgn(rng) * d;
}

/** Tridiagonal with a dominance margin; rows optionally written to different scales. */
export function randTridiag(rng, n, { scaled = false, zeroChance = 0.05 } = {}) {
  for (;;) {
    const A = zeros(n);
    for (let i = 0; i < n; i++) {
      if (i > 0) A[i][i - 1] = coupling(rng, 5, zeroChance);
      if (i < n - 1) A[i][i + 1] = coupling(rng, 5, zeroChance);
      A[i][i] = dominantDiag(rng, Math.abs(A[i][i - 1] || 0) + Math.abs(A[i][i + 1] || 0));
    }
    if (scaled) A.forEach((row) => { const s = 10 ** rng.int(-1, 1); row.forEach((v, j) => { row[j] = r4(v * s); }); });
    if (rowDominant(A)) return A;
  }
}

/** Arrow: dense first row, first column and diagonal, with a dominance margin. */
function randArrow(rng, n) {
  for (;;) {
    const A = zeros(n);
    for (let j = 1; j < n; j++) {
      A[0][j] = coupling(rng, 5, 0.05);
      A[j][0] = coupling(rng, 5, 0.05);
      A[j][j] = dominantDiag(rng, Math.abs(A[j][0]));
    }
    A[0][0] = dominantDiag(rng, A[0].reduce((s, v, j) => (j ? s + Math.abs(v) : s), 0), 1, 10);
    if (rowDominant(A)) return A;
  }
}

/** Symmetric positive definite with modest condition, figures to 4 digits. */
const SPD_KMAX = 100;
function randSPD(rng, n, kmax = 100) {
  for (;;) {
    const B = Array.from({ length: n }, () => Array.from({ length: n }, () => rng.uniform(-3, 3)));
    const A = zeros(n);
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = 0; for (let k = 0; k < n; k++) s += B[i][k] * B[j][k];
      A[i][j] = A[j][i] = r4(s + (i === j ? rng.uniform(0.5, 3) : 0));
    }
    const { values } = ref.symEig(A);
    const tidy = A.flat().every((v) => v === 0 || Math.abs(v) >= 1e-3);
    if (tidy && values[0] > 0 && values[n - 1] / values[0] < kmax && scaledCond(A) <= SPD_KMAX / 2) return A;
  }
}

/** κ₁ of A after dividing row and column i by √A[i,i]: the measure HALF's card states. */
export function scaledCond(A) {
  const d = A.map((row, i) => Math.sqrt(row[i]));
  return ref.cond1(A.map((row, i) => row.map((v, j) => v / (d[i] * d[j]))));
}

/** Symmetric, with a dominance margin, diagonal of either sign (at least one of each when n > 1). */
function randSymDominant(rng, n) {
  for (;;) {
    const A = zeros(n);
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i] = coupling(rng, 3, 0.1);
    for (let i = 0; i < n; i++) A[i][i] = dominantDiag(rng, A[i].reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0), 0.5, 3);
    const neg = A.filter((r, i) => r[i] < 0).length;
    if (rowDominant(A) && (n === 1 || (neg > 0 && neg < n))) return A;
  }
}

/** The full symmetric matrix from a loaded lower triangle (cells above the diagonal load as 0). */
const fromLower = (L) => L.map((row, i) => row.map((v, j) => (j <= i ? v : L[j][i])));
/** The lower triangle of a full symmetric matrix, for loading (cells above are ignored anyway). */
const lowerOf = (A) => A.map((row, i) => row.map((v, j) => (j <= i ? v : 0)));

function solveCheck(test, mem, info) {
  return verdict(rowScaledError(info.loaded.A, mem.x, info.loaded.b), TOL, LABEL, '', { percent: true });
}

/** Right-hand side b = A·x for a chosen x, rounded to the machine. */
const rhsFor = (A, x) => A.map((row) => r4(row.reduce((s, v, j) => s + v * x[j], 0)));

/** A star whose hub is barely dominant and one line carries almost all its weight (rounding test). */
function heavyStar(leafSigns = [1, 1, 1, 1, 1]) {
  const c = [0.51, 0.51, 0.51, 0.51, 5000], d = [0.5611, 0.5611, 0.5611, 0.5611, 5500];
  const n = c.length + 1, A = zeros(n);
  A[0][0] = 5503;
  c.forEach((v, k) => { A[0][k + 1] = A[k + 1][0] = v; A[k + 1][k + 1] = leafSigns[k] * d[k]; });
  return A;
}

/** Diagonal 1000, couplings 0.001: every answer falls by a factor of a million a row (BAND's extreme). */
const longFall = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1000 : Math.abs(i - j) === 1 ? 0.001 : 0)));

const systemParams = () => [matrix('A', 'inout'), vector('b', 'inout'), vector('x', 'out')];

// ----------------------------------------------------------------------------- sources

export const SRC = {
  bandsolve: `n = len(b)
for i in range(1, n):
    m = A[i, i - 1] / A[i - 1, i - 1]
    A[i, i] = A[i, i] - m * A[i - 1, i]
    b[i] = b[i] - m * b[i - 1]
x[n - 1] = b[n - 1] / A[n - 1, n - 1]
for i in range(n - 2, -1, -1):
    x[i] = (b[i] - A[i, i + 1] * x[i + 1]) / A[i, i]
`,
  arrowsolve: `n = len(b)
for j in range(1, n):
    m = A[0, j] / A[j, j]
    A[0, 0] = A[0, 0] - m * A[j, 0]
    b[0] = b[0] - m * b[j]
x[0] = b[0] / A[0, 0]
for i in range(1, n):
    x[i] = (b[i] - A[i, 0] * x[0]) / A[i, i]
`,
  symfactor: `n = len(A)
for k in range(n):
    A[k, k] = sqrt(A[k, k])
    A[k + 1:n, k] = A[k + 1:n, k] / A[k, k]
    for j in range(k + 1, n):
        A[j:n, j] = A[j:n, j] - A[j, k] * A[j:n, k]
`,
  symsolve: `n = len(b)
for i in range(n):
    x[i] = (b[i] - dot(A[i, :i], x[:i])) / A[i, i]
for i in range(n - 1, -1, -1):
    x[i] = (x[i] - dot(A[i + 1:n, i], x[i + 1:n])) / A[i, i]
`,
  // symmetric elimination keeping each pivot apart (no square roots)
  signfactor: `n = len(A)
for k in range(n):
    for j in range(k + 1, n):
        m = A[j, k] / A[k, k]
        A[j:n, j] = A[j:n, j] - m * A[j:n, k]
        A[j, k] = m
`,
  signsolve: `n = len(b)
for i in range(n):
    x[i] = b[i] - dot(A[i, :i], x[:i])
for i in range(n - 1, -1, -1):
    x[i] = x[i] / A[i, i] - dot(A[i + 1:n, i], x[i + 1:n])
`,
  invert: `n = len(A)
for i in range(1, n):
    A[i, i - 1] = A[i, i - 1] / A[i - 1, i - 1]
    A[i, i] = A[i, i] - A[i, i - 1] * A[i - 1, i]
for j in range(n):
    e[:] = 0
    e[j] = 1
    for i in range(j + 1, n):
        e[i] = -A[i, i - 1] * e[i - 1]
    X[n - 1, j] = e[n - 1] / A[n - 1, n - 1]
    for i in range(n - 2, -1, -1):
        X[i, j] = (e[i] - A[i, i + 1] * X[i + 1, j]) / A[i, i]
`,
};

/** Dense elimination that skips rows whose multiplier would be zero (a control for BAND and ARROW). */
const SKIP_ZEROS = `n = len(b)
for k in range(n - 1):
    for i in range(k + 1, n):
        if A[i, k] != 0:
            m = A[i, k] / A[k, k]
            for j in range(k + 1, n):
                A[i, j] = A[i, j] - m * A[k, j]
            b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`;

// ----------------------------------------------------------------------------- 2.1 BAND

const PER_UNKNOWN = 25;

export const band = {
  id: 'band', chapter: 2, order: 1, title: 'BAND',
  brief: card({
    summary: 'Solve A·x = b with A tridiagonal',
    task: `Solve A&middot;x = b for <code>x</code>. A is tridiagonal: nonzero only on the diagonal and the two next to it, so A[i, j] = 0 whenever |i &minus; j| &gt; 1.`,
    accept: BALANCE_LINE,
    limit: `${PER_UNKNOWN} cycles per unknown: 1,000 for n = 40.`,
    inputs: DOMINANT,
    detail: BALANCE_DETAIL,
  }),
  intro: [
    { name: 'Slices',
      text: `A slice such as <code>A[i, a:b]</code> can be read, written and combined with another of the same length in one statement. Each entry costs the same cycles as in a loop, zeros included.`,
      code: `A[1, :] -= 0.5 * A[0, :]   # 2 cycles per entry of row 1\nx[:] = 0                   # free` },
    { name: 'gsolve(A, b, x)',
      text: `The SMALL PIVOT routine: solves A&middot;x = b for a square A by Gaussian elimination with partial pivoting. It can overwrite A and b.`,
      code: `gsolve(A, b, x)` },
  ],
  hints: [
    `<p>On <em>random, n = 40</em> a call to <code>gsolve</code> goes over the 1,000-cycle limit. A is sparse: only 118 of its 1,600 entries are nonzero, and arithmetic on a zero costs as much as on any other number.</p>`,
    `<p>Row i&minus;1 is zero to the right of A[i&minus;1, i], so removing A[i, i&minus;1] with a multiple of it changes only A[i, i] and b[i]. Working back up, x[i] needs only x[i+1].</p>`,
    `<p>This is the Thomas algorithm, Gaussian elimination restricted to the three diagonals. For i = 1 to n&minus;1: m = A[i, i&minus;1] / A[i&minus;1, i&minus;1], A[i, i] &minus;= m&middot;A[i&minus;1, i], b[i] &minus;= m&middot;b[i&minus;1]. Then x[n&minus;1] = b[n&minus;1] / A[n&minus;1, n&minus;1], and for i = n&minus;2 down to 0, x[i] = (b[i] &minus; A[i, i+1]&middot;x[i+1]) / A[i, i]: about 14 cycles per row.</p>`,
  ],
  precision: P, features: [], library: ['gsolve', 'backsolve'], dims: ['n'],
  routines: [{ name: 'bandsolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const deck = (name, A, b, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, b, ...extra }, cycleCap: PER_UNKNOWN * A.length });
    const decks = [
      deck('three supports', [[2, 1, 0], [1, 4, 1], [0, 1, 2]], [3, 6, 3]),
      deck('four supports', [[4, 1, 0, 0], [1, 4, 1, 0], [0, 1, 4, 1], [0, 0, 1, 4]], [5, 6, 6, 5]),
      deck('old numbers in x', [[3, -1, 0], [-1, 3, -1], [0, -1, 3]], [2, 1, 2], { x: [9, 9, 9] }),
    ];
    decks.push(deck('random, n = 40', randTridiag(rng, 40, { zeroChance: 0 }), randVec(rng, 40)));
    decks.push(deck('one support', [[4]], [2]));
    decks.push(deck('a zero off the diagonal', [[2, 1, 0, 0, 0], [1, 3, 0, 0, 0], [0, 0, 2, -1, 0], [0, 0, 1, 3, 1], [0, 0, 0, 1, 2]], [3, 4, 1, 5, 3]));
    decks.push(deck('rows of mixed scale', randTridiag(rng, 12, { scaled: true }), randVec(rng, 12, -9.999, 9.999)));
    decks.push(deck('b all zero', randTridiag(rng, 8), new Array(8).fill(0)));
    decks.push(deck('tiny off-diagonals', longFall(40), [1, ...new Array(39).fill(0)]));
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(10, 40);
      decks.push(deck(randomName(decks, n), randTridiag(rng, n), randVec(rng, n)));
    }
    return decks;
  },
  check: solveCheck,
  par: { cycles: 2526, size: 8, error: 0.008 },
  reference: {
    bandsolve: `# Bureau standard routine: divides by the pivot afresh in every term
n = len(b)
for i in range(1, n):
    A[i, i] = A[i, i] - A[i, i - 1] / A[i - 1, i - 1] * A[i - 1, i]
    b[i] = b[i] - A[i, i - 1] / A[i - 1, i - 1] * b[i - 1]
x[n - 1] = b[n - 1] / A[n - 1, n - 1]
for i in range(n - 2, -1, -1):
    x[i] = b[i] / A[i, i] - A[i, i + 1] / A[i, i] * x[i + 1]
`,
  },
  solutions: {
    intended: { sources: { bandsolve: SRC.bandsolve }, expect: 'pass' },
    naive: { sources: { bandsolve: 'gsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'random, n = 40' },
    'skips the zeros below': { sources: { bandsolve: SKIP_ZEROS }, expect: 'fail', failsOn: 'random, n = 40' },
    'narrow elimination, library back substitution': {
      sources: { bandsolve: `n = len(b)\nfor i in range(1, n):\n    m = A[i, i - 1] / A[i - 1, i - 1]\n    A[i, i] = A[i, i] - m * A[i - 1, i]\n    b[i] = b[i] - m * b[i - 1]\nbacksolve(A, b, x)\n` },
      expect: 'fail', failsOn: 'random, n = 40',
    },
    'whole rows with the vector unit': {
      sources: { bandsolve: `n = len(b)\nfor i in range(1, n):\n    m = A[i, i - 1] / A[i - 1, i - 1]\n    A[i, i - 1:n] = A[i, i - 1:n] - m * A[i - 1, i - 1:n]\n    b[i] = b[i] - m * b[i - 1]\n` + SRC.bandsolve.split('\n').slice(5).join('\n') },
      expect: 'fail', failsOn: 'random, n = 40',
    },
    'one loop back up': {
      sources: { bandsolve: `n = len(b)\nfor i in range(1, n):\n    m = A[i, i - 1] / A[i - 1, i - 1]\n    A[i, i] = A[i, i] - m * A[i - 1, i]\n    b[i] = b[i] - m * b[i - 1]\nfor i in range(n - 1, -1, -1):\n    s = b[i]\n    if i < n - 1:\n        s = s - A[i, i + 1] * x[i + 1]\n    x[i] = s / A[i, i]\n` },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 2.2 ARROW

export const arrow = {
  id: 'arrow', chapter: 2, order: 2, title: 'ARROW',
  brief: card({
    summary: 'Solve A·x = b with A an arrowhead matrix',
    task: `Solve A&middot;x = b for <code>x</code>. A is an arrowhead matrix: A[i, j] = 0 unless i = 0, j = 0 or i = j.`,
    accept: BALANCE_LINE,
    limit: `${PER_UNKNOWN} cycles per unknown: 1,000 for n = 40.`,
    inputs: DOMINANT,
    detail: BALANCE_DETAIL,
  }),
  hints: [
    `<p>On <em>random, n = 40</em> a call to <code>gsolve</code> goes over the 1,000-cycle limit. Step through it on <em>four lines</em>: clearing column 0 with row 0 turns the zeros of rows 1 to 3 into nonzeros (fill-in).</p>`,
    `<p>Row j &ge; 1 is zero except for A[j, 0] and A[j, j]. Using it to remove x[j] from row 0 changes only A[0, 0] and b[0].</p>`,
    `<p>Eliminate x[1] to x[n&minus;1] from row 0 and leave x[0] for last, which causes no fill-in. For j = 1 to n&minus;1: m = A[0, j] / A[j, j], A[0, 0] &minus;= m&middot;A[j, 0], b[0] &minus;= m&middot;b[j]. Then x[0] = b[0] / A[0, 0], and x[i] = (b[i] &minus; A[i, 0]&middot;x[0]) / A[i, i] for each i &ge; 1.</p>`,
  ],
  precision: P, features: [], library: ['gsolve', 'backsolve', 'bandsolve'], dims: ['n'],
  routines: [{ name: 'arrowsolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const deck = (name, A, b, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, b, ...extra }, cycleCap: PER_UNKNOWN * A.length });
    const decks = [
      deck('three lines', [[4, 1, 1], [1, 2, 0], [1, 0, 2]], [6, 3, 3]),
      deck('four lines', [[6, 1, 2, 1], [1, 3, 0, 0], [2, 0, 4, 0], [-1, 0, 0, 2]], [10, 4, 6, 1]),
      deck('old numbers in x', [[5, 1, -2], [2, 3, 0], [1, 0, -4]], [4, 5, -3], { x: [7, 7, 7] }),
      deck('one line', [[2, 1], [1, 3]], [3, 4]),
    ];
    decks.push(deck('random, n = 40', randArrow(rng, 40), randVec(rng, 40)));
    decks.push(deck('a station cut off', [[5, 0, 2, 1], [0, 2, 0, 0], [1, 0, 3, 0], [0, 0, 0, 4]], [8, 2, 4, 4]));
    decks.push(deck('just the exchange', [[3]], [6]));
    decks.push(deck('one large off-diagonal', heavyStar(), [1, 2, 3, 4, 5, 6]));
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(10, 40);
      decks.push(deck(randomName(decks, n), randArrow(rng, n), randVec(rng, n)));
    }
    return decks;
  },
  check: solveCheck,
  par: { cycles: 1724, size: 8, error: 0.013 },
  reference: {
    arrowsolve: `# Bureau standard routine: divides by each diagonal afresh in every term
n = len(b)
for j in range(1, n):
    A[0, 0] = A[0, 0] - A[0, j] / A[j, j] * A[j, 0]
    b[0] = b[0] - A[0, j] / A[j, j] * b[j]
x[0] = b[0] / A[0, 0]
for i in range(1, n):
    x[i] = b[i] / A[i, i] - A[i, 0] / A[i, i] * x[0]
`,
  },
  solutions: {
    intended: { sources: { arrowsolve: SRC.arrowsolve }, expect: 'pass' },
    naive: { sources: { arrowsolve: 'gsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'random, n = 40' },
    'the band routine': { sources: { arrowsolve: 'bandsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'three lines' },
    'skips the zeros below': { sources: { arrowsolve: SKIP_ZEROS }, expect: 'fail', failsOn: 'random, n = 40' },
    'exchange first and last': {
      // renumber so the exchange is last: then elimination from the top fills nothing
      sources: { arrowsolve: `n = len(b)
A[0, :], A[n - 1, :] = A[n - 1, :], A[0, :]
A[:, 0], A[:, n - 1] = A[:, n - 1], A[:, 0]
b[0], b[n - 1] = b[n - 1], b[0]
for k in range(n - 1):
    m = A[n - 1, k] / A[k, k]
    A[n - 1, n - 1] = A[n - 1, n - 1] - m * A[k, n - 1]
    b[n - 1] = b[n - 1] - m * b[k]
x[n - 1] = b[n - 1] / A[n - 1, n - 1]
for i in range(n - 1):
    x[i] = (b[i] - A[i, n - 1] * x[n - 1]) / A[i, i]
x[0], x[n - 1] = x[n - 1], x[0]
` },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 2.3 HALF

const HALF_RHS = 3;
const HALF_CAP = 4000;

/** Factor once, then solve for each right-hand side; returns the answers. */
function* factorThenSolve(ctx, test, factor, solve) {
  yield* ctx.call(factor);
  const xs = [];
  for (const b of test.rhs) {
    ctx.load('b', b);
    yield* ctx.call(solve);
    xs.push(ctx.read('x'));
  }
  return xs;
}

function symCheck(test, mem, info) {
  if (!info.result) return { ok: false, message: 'the run ended before x was found for every b' };
  const A = fromLower(info.loaded.A);
  let worst = 0;
  info.result.forEach((x, k) => { worst = Math.max(worst, rowScaledError(A, x, test.rhs[k].map(r4))); });
  return verdict(worst, TOL, LABEL, '', { percent: true });
}

/**
 * HALF's balance is judged on the rescaled equations its card describes (row and column i divided
 * by √A[i,i]; unknown i multiplied by it), so a row of tiny coefficients is not held to the scale
 * of a row of huge ones. Elimination on these tables does not depend on that scaling.
 */
export function halfError(A, x, b) {
  const d = A.map((row, i) => Math.sqrt(row[i]));
  return rowScaledError(A.map((row, i) => row.map((v, j) => v / (d[i] * d[j]))), x.map((v, i) => v * d[i]), b.map((v, i) => v / d[i]));
}

function halfCheck(test, mem, info) {
  if (!info.result) return { ok: false, message: 'the run ended before x was found for every b' };
  const A = fromLower(info.loaded.A);
  let worst = 0;
  info.result.forEach((x, k) => { worst = Math.max(worst, halfError(A, x, test.rhs[k].map(r4))); });
  return verdict(worst, TOL, "the worst rescaled equation's residual, in % of its size,", '', { percent: true });
}

const symParams = (factor, solve) => [
  { name: factor, params: [matrix('A', 'inout', ['n', 'n'], { mask: 'lower' })], starter: '' },
  { name: solve, params: [matrix('A', 'in', ['n', 'n'], { mask: 'lower' }), vector('b', 'in'), vector('x', 'out')], starter: '' },
];

/** A deck for a factor-once job: lower triangle loaded, HALF_RHS right-hand sides. */
function symDeck(rng, name, A, extra = {}) {
  const n = A.length;
  const rhs = extra.rhs || Array.from({ length: HALF_RHS }, () => randVec(rng, n, -9.999, 9.999));
  return { name, dims: { n }, inputs: { A: lowerOf(A), ...(extra.x ? { x: extra.x } : {}) }, rhs };
}

export const half = {
  id: 'half', chapter: 2, order: 3, title: 'HALF',
  brief: card({
    summary: 'Solve A·x = b for one symmetric A and three vectors b',
    task: `<code>symfactor(A)</code> runs once and may leave anything in A. Then <code>symsolve(A, b, x)</code> gets that A with each of ${HALF_RHS} vectors b in turn and sets x to the solution of A&middot;x = b, for A as sent.`,
    accept: `Each equation's residual (b[i] minus its left side) is at most ${TOL * 100}% of its size, after rescaling A to have 1s on its diagonal.`,
    inputs: `A is symmetric and positive definite (v&middot;A&middot;v &gt; 0 for every v &ne; 0). Only its lower half exists: reading A[i, j] with j &gt; i faults.`,
    detail: `<p>Rescaling: row i and column i of A, and b[i], are divided by &radic;A[i, i], and x[i] is multiplied by it. Then, for every b and row i: ${BALANCE}.</p>
<p>After the same rescaling, &Vert;A&Vert;&middot;&Vert;A<sup>&minus;1</sup>&Vert; &le; ${SPD_KMAX}, where &Vert;M&Vert; is the largest column sum of |M[i, j]|.</p>`,
  }),
  intro: [
    { name: 'dot(u, v)',
      text: `u[0]&middot;v[0] + u[1]&middot;v[1] + &hellip;, added left to right and rounded at each step: 2n &minus; 1 cycles. Two empty slices give 0, free.`,
      code: `k = len(A) - 1\ns = dot(A[k, :k], A[k, :k])   # A[k, 0]*A[k, 0] + ... + A[k, k-1]*A[k, k-1]` },
  ],
  hints: [
    `<p>If the run stops on A[i, j] with j &gt; i, read A[j, i] instead: it holds the same number. On <em>three by three</em> (A = [[4, 2, 2], [2, 5, 3], [2, 3, 6]]), removing x[0] leaves [[4, 2], [2, 5]], which is symmetric again.</p>`,
    `<p>Look for a lower triangular L with L&middot;L&#7488; = A, stored over the lower half of A. For two rows: L[0, 0]&sup2; = A[0, 0], L[1, 0]&middot;L[0, 0] = A[1, 0], L[1, 0]&sup2; + L[1, 1]&sup2; = A[1, 1].</p>`,
    `<p>This is the Cholesky factorization. For each k: A[k, k] = &radic;A[k, k], divide A[k+1:n, k] by it, then subtract A[j, k]&middot;A[j:n, k] from A[j:n, j] for every j &gt; k. <code>symsolve</code> solves L&middot;y = b from the top down, then L&#7488;&middot;x = y from the bottom up, reading L&#7488;[i, j] as L[j, i]; y can be kept in x.</p>`,
  ],
  precision: P, features: [], library: ['lowersolve', 'backsolve'], dims: ['n'],
  routines: symParams('symfactor', 'symsolve'),
  tests(rng) {
    const decks = [
      symDeck(rng, 'two by two', [[4, 2], [2, 5]], { rhs: [[6, 7], [2, 1], [0, 3]] }),
      symDeck(rng, 'three by three', [[4, 2, 2], [2, 5, 3], [2, 3, 6]], { rhs: [[8, 10, 11], [1, 0, 0], [0, 0, 1]] }),
      symDeck(rng, 'old numbers in x', [[9, 3, 0], [3, 5, 2], [0, 2, 2]], { x: [8, 8, 8] }),
      symDeck(rng, 'tiny top-left entry', [[0.0001, 0.01], [0.01, 2]]),
      symDeck(rng, 'one by one', [[2.5]]),
      symDeck(rng, 'two zero vectors b', randSPD(rng, 5), { rhs: [[0, 0, 0, 0, 0], [1, 0, 0, 0, 0], [0, 0, 0, 0, 0]] }),
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k === 1 ? 12 : rng.int(4, 12);
      decks.push(symDeck(rng, randomName(decks, n), randSPD(rng, n)));
    }
    return decks.map((d) => ({ ...d, cycleCap: HALF_CAP }));
  },
  *driver(ctx, test) { return yield* factorThenSolve(ctx, test, 'symfactor', 'symsolve'); },
  check: halfCheck,
  par: { cycles: 5846, size: 11, error: 0.016 },
  reference: {
    symfactor: `# Bureau standard routine: divides by the root afresh for every entry it touches
n = len(A)
for k in range(n):
    A[k, k] = sqrt(A[k, k])
    for j in range(k + 1, n):
        A[j:n, j] = A[j:n, j] - (A[j, k] / A[k, k]) * (A[j:n, k] / A[k, k])
    A[k + 1:n, k] = A[k + 1:n, k] / A[k, k]
`,
    symsolve: `# Bureau standard routine: plain substitution down, then up
n = len(b)
for i in range(n):
    x[i] = (b[i] - dot(A[i, :i], x[:i])) / A[i, i]
for i in range(n - 1, -1, -1):
    x[i] = (x[i] - dot(A[i + 1:n, i], x[i + 1:n])) / A[i, i]
`,
  },
  solutions: {
    intended: { sources: { symfactor: SRC.symfactor, symsolve: SRC.symsolve }, expect: 'pass' },
    'eliminates as before': {
      sources: {
        symfactor: `n = len(A)\nfor k in range(n - 1):\n    for i in range(k + 1, n):\n        A[i, k] = A[i, k] / A[k, k]\n        for j in range(k + 1, n):\n            A[i, j] = A[i, j] - A[i, k] * A[k, j]\n`,
        symsolve: `lowersolve(A, b, x)\n`,
      },
      expect: 'fail', failsOn: 'two by two',
    },
    'multipliers too soon': {
      sources: {
        symfactor: `n = len(A)\nfor k in range(n):\n    A[k + 1:n, k] = A[k + 1:n, k] / A[k, k]\n    for j in range(k + 1, n):\n        A[j:n, j] = A[j:n, j] - A[j, k] * A[j:n, k]\n`,
        symsolve: SRC.signsolve,
      },
      expect: 'fail', failsOn: 'two by two',
    },
    'pivots kept apart': { sources: { symfactor: SRC.signfactor, symsolve: SRC.signsolve }, expect: 'pass' },
    'relaxation': {
      // no factor at all: sweep the equations in turn until they settle (converges for these tables)
      sources: {
        symfactor: '',
        symsolve: `n = len(b)\nx[:] = 0\nfor t in range(40):\n    for i in range(n):\n        s = b[i] - dot(A[i, :i], x[:i]) - dot(A[i + 1:n, i], x[i + 1:n])\n        x[i] = s / A[i, i]\n`,
      },
      expect: 'fail', failsOn: 'random, n = 12',
    },
  },
};

// ----------------------------------------------------------------------------- 2.4 ★ NO ROOTS

export const noRoots = {
  id: 'no-roots', chapter: 2, order: 4, title: 'NO ROOTS', optional: true,
  brief: card({
    summary: 'Solve with a symmetric A whose diagonal can be negative',
    task: `<code>signfactor(A)</code> runs once and may leave anything in A. Then <code>signsolve(A, b, x)</code> gets that A with each of ${HALF_RHS} vectors b in turn and sets x to the solution of A&middot;x = b, for A as sent.`,
    accept: BALANCE_LINE,
    inputs: `A is symmetric, with only its lower half stored, as in HALF. A diagonal entry may be negative, and ${DOMINANT_CORE}.`,
    detail: `<p>For every b: ${BALANCE}.</p>`,
  }),
  hints: [
    `<p>With HALF's Cholesky factorization, <em>first diagonal negative</em> (A = [[&minus;4, 1], [1, 3]]) stops with <em>square root of a negative</em> on &radic;&minus;4.</p>`,
    `<p>Elimination divides by each pivot A[k, k] and never needs its square root. Keep each pivot whole on the diagonal and store the multipliers A[j, k] / A[k, k] below it.</p>`,
    `<p>This is the LDL&#7488; factorization: D (the pivots) on the diagonal, L (the multipliers) below it. For each k and each j &gt; k: m = A[j, k] / A[k, k], A[j:n, j] &minus;= m&middot;A[j:n, k], and only then A[j, k] = m. To solve, go down, <code>x[i] = b[i] - dot(A[i, :i], x[:i])</code>, then up, <code>x[i] = x[i] / A[i, i] - dot(A[i+1:n, i], x[i+1:n])</code>.</p>`,
  ],
  precision: P, features: [], library: ['symfactor', 'symsolve', 'lowersolve', 'backsolve'], dims: ['n'],
  routines: symParams('signfactor', 'signsolve'),
  tests(rng) {
    const decks = [
      symDeck(rng, 'all diagonals positive', [[4, 1, -1], [1, 3, 1], [-1, 1, 5]], { rhs: [[4, 5, 5], [1, 0, 0], [0, 2, 0]] }),
      symDeck(rng, 'first diagonal negative', [[-4, 1], [1, 3]], { rhs: [[-3, 4], [1, 0], [0, 1]] }),
      symDeck(rng, 'second diagonal negative', [[4, 1, 1], [1, -5, 2], [1, 2, 6]], { rhs: [[6, -2, 9], [0, 1, 0], [3, 3, 3]] }),
      symDeck(rng, 'all diagonals negative', [[-4, 1, 0], [1, -3, 1], [0, 1, -2]]),
      symDeck(rng, 'old numbers in x', [[3, 1], [1, -2]], { x: [5, 5] }),
      symDeck(rng, 'one large off-diagonal', heavyStar([1, -1, 1, -1, -1])),
      symDeck(rng, 'narrow margin, 2 by 2', [[1.11, 1], [1, 1.11]], { rhs: [[1, 0], [0, 1], [1, -1]] }),
      symDeck(rng, 'narrow margin, 3 by 3', [[1.11, 1, 0], [1, -11.01, 9], [0, 9, 9.91]], { rhs: [[0, 5, 3], [1, 0, 0], [0, 0, 1]] }),
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k === 1 ? 8 : rng.int(4, 8);
      decks.push(symDeck(rng, randomName(decks, n), randSymDominant(rng, n)));
    }
    return decks.map((d) => ({ ...d, cycleCap: HALF_CAP }));
  },
  *driver(ctx, test) { return yield* factorThenSolve(ctx, test, 'signfactor', 'signsolve'); },
  check: symCheck,
  par: { cycles: 2684, size: 11, error: 0.014 },
  reference: {
    signfactor: `# Bureau standard routine: keeps no multipliers; divides by the pivot afresh for every entry
n = len(A)
for k in range(n):
    for j in range(k + 1, n):
        A[j:n, j] = A[j:n, j] - A[j, k] * (A[j:n, k] / A[k, k])
`,
    signsolve: `# Bureau standard routine: no multipliers on file, so each is divided out afresh for every b
n = len(b)
for i in range(n):
    s = b[i]
    for j in range(i):
        s = s - A[i, j] / A[j, j] * x[j]
    x[i] = s
for i in range(n - 1, -1, -1):
    x[i] = (x[i] - dot(A[i + 1:n, i], x[i + 1:n])) / A[i, i]
`,
  },
  solutions: {
    intended: { sources: { signfactor: SRC.signfactor, signsolve: SRC.signsolve }, expect: 'pass' },
    naive: { sources: { signfactor: 'symfactor(A)\n', signsolve: 'symsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'first diagonal negative' },
    'roots of the sizes': {
      sources: { signfactor: SRC.symfactor.replace('sqrt(A[k, k])', 'sqrt(abs(A[k, k]))'), signsolve: SRC.symsolve },
      expect: 'fail', failsOn: 'first diagonal negative',
    },
  },
};

// ----------------------------------------------------------------------------- 2.5 INVERSE

const PER_FIGURE = 12;

export const inverse = {
  id: 'inverse', chapter: 2, order: 5, title: 'INVERSE',
  brief: card({
    summary: 'Find the inverse of a tridiagonal matrix',
    task: `Set <code>X</code> to A<sup>&minus;1</sup>: column j of X is the solution of A&middot;x = e<sub>j</sub>, where e<sub>j</sub> has 1 in entry j and 0 elsewhere.`,
    accept: `For each column x of X, each equation of A&middot;x = e<sub>j</sub> has a residual at most ${TOL * 100}% of its size.`,
    limit: `${PER_FIGURE} cycles per entry of X: 19,200 for n = 40.`,
    inputs: `A is tridiagonal, as in BAND (A[i, j] = 0 whenever |i &minus; j| &gt; 1). ${DOMINANT}`,
    detail: `<p>For every column j, with x = X[:, j] and b = e<sub>j</sub>: ${BALANCE}.</p>`,
  }),
  hints: [
    `<p>On <em>two supports</em> (A = [[2, 1], [1, 2]]), a first call of <code>bandsolve</code> changes A[1, 1] from 2 to 1.5, so a second call solves different equations. Each column needs the A that was sent.</p>`,
    `<p>Eliminate once, keeping each multiplier in A[i, i&minus;1], then repeat only the right-hand side's part for each column, as <code>factor</code> and <code>solve</code> do with the LU factors. Those two treat A as full and go over the limit on <em>random, n = 40</em>.</p>`,
    `<p>This is the LU factorization of a tridiagonal A, then forward and back substitution for each column. For i = 1 to n&minus;1: A[i, i&minus;1] = A[i, i&minus;1] / A[i&minus;1, i&minus;1], A[i, i] &minus;= A[i, i&minus;1]&middot;A[i&minus;1, i]. For each column j: e = e<sub>j</sub>, e[i] = &minus;A[i, i&minus;1]&middot;e[i&minus;1] for i = j+1 to n&minus;1, X[n&minus;1, j] = e[n&minus;1] / A[n&minus;1, n&minus;1], and X[i, j] = (e[i] &minus; A[i, i+1]&middot;X[i+1, j]) / A[i, i] for i = n&minus;2 down to 0.</p>`,
  ],
  precision: P, features: [], library: ['bandsolve', 'factor', 'solve', 'lowersolve', 'backsolve'], dims: ['n'],
  routines: [{
    name: 'invert',
    params: [matrix('A', 'inout'), matrix('X', 'out'), vector('p', 'scratch', ['n'], 'int'), vector('e', 'scratch'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const deck = (name, A, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, ...extra }, cycleCap: PER_FIGURE * A.length * A.length });
    const old = (n) => Array.from({ length: n }, () => randVec(rng, n, -9.999, 9.999));
    const decks = [
      deck('two supports', [[2, 1], [1, 2]]),
      deck('old numbers in X', [[4, 1, 0], [1, 4, 1], [0, 1, 4]], { X: old(3) }),
      deck('random, n = 40', randTridiag(rng, 40, { zeroChance: 0 }), { X: old(40) }),
      deck('a zero off the diagonal', [[2, 1, 0, 0], [1, 3, 0, 0], [0, 0, 2, -1], [0, 0, 1, 3]]),
      deck('one support', [[0.25]]),
      deck('rows of mixed scale', randTridiag(rng, 10, { scaled: true })),
      deck('tiny off-diagonals', longFall(40)),
      deck('diagonal 1.1, below 1', Array.from({ length: 40 }, (_, i) => Array.from({ length: 40 }, (_, j) => (i === j ? 1.1 : i === j + 1 ? 1 : 0)))),
    ];
    for (let k = 1; k <= 2; k++) { const n = rng.int(10, 30); decks.push(deck(randomName(decks, n), randTridiag(rng, n))); }
    return decks;
  },
  check(test, mem, info) {
    const A = info.loaded.A, n = A.length;
    let worst = 0;
    for (let j = 0; j < n; j++) {
      const x = mem.X.map((row) => row[j]);
      const e = Array.from({ length: n }, (_, i) => (i === j ? 1 : 0));
      worst = Math.max(worst, rowScaledError(A, x, e));
    }
    return verdict(worst, TOL, "over all columns of X, the worst equation's residual, in % of its size,", '', { percent: true });
  },
  par: { cycles: 35020, size: 12, error: 0.015 },
  reference: {
    invert: `# Bureau standard routine: divides by the diagonal afresh in every term of the back substitution
n = len(A)
for i in range(1, n):
    A[i, i - 1] = A[i, i - 1] / A[i - 1, i - 1]
    A[i, i] = A[i, i] - A[i, i - 1] * A[i - 1, i]
for j in range(n):
    e[:] = 0
    e[j] = 1
    for i in range(j + 1, n):
        e[i] = -A[i, i - 1] * e[i - 1]
    X[n - 1, j] = e[n - 1] / A[n - 1, n - 1]
    for i in range(n - 2, -1, -1):
        X[i, j] = e[i] / A[i, i] - A[i, i + 1] / A[i, i] * X[i + 1, j]
`,
  },
  solutions: {
    intended: { sources: { invert: SRC.invert }, expect: 'pass' },
    naive: {
      sources: { invert: `n = len(A)\nfor j in range(n):\n    e[:] = 0\n    e[j] = 1\n    bandsolve(A, e, X[:, j])\n` },
      expect: 'fail', failsOn: 'two supports',
    },
    'full table, factored once': {
      sources: { invert: `n = len(A)\nfactor(A, p)\nfor j in range(n):\n    e[:] = 0\n    e[j] = 1\n    solve(A, p, e, X[:, j], w)\n` },
      expect: 'fail', failsOn: 'random, n = 40',
    },
    'every column from the top': {
      sources: { invert: SRC.invert.replace('for i in range(j + 1, n):\n        e[i] = -A[i, i - 1] * e[i - 1]', 'for i in range(1, n):\n        e[i] = e[i] - A[i, i - 1] * e[i - 1]') },
      expect: 'pass',
    },
    'only the band': {
      // works back up only as far as row j - 1: the rows above it keep whatever X held
      sources: { invert: SRC.invert.replace('    for i in range(n - 2, -1, -1):\n        X[i, j]', '    for i in range(n - 2, max(-1, j - 2), -1):\n        X[i, j]') },
      expect: 'fail', failsOn: 'old numbers in X',
    },
  },
};

export const jobs = [band, arrow, half, noRoots, inverse];
