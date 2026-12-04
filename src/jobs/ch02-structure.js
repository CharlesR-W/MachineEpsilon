// Chapter 2 · Structure (Mark II, 4 digits, vector unit).
import { ref } from '../engine/index.js';
import { card, round, verdict, vector, matrix } from './util.js';

const P = 4;
const TOL = 0.02;
const BALANCE = `every equation balances to within ${TOL} of the size of its coefficients times the
largest unknown: |b[i] &minus; (A[i,1]x[1] + &hellip; + A[i,n]x[n])| &le; ${TOL} &times;
((|A[i,1]| + &hellip; + |A[i,n]|) &times; (largest |x[j]|) + |b[i]|) for every i`;
const LABEL = 'worst equation imbalance / (its coefficients × largest unknown)';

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
  id: 'ch2', number: 2, title: 'Structure', machine: 'Mark II', precision: P,
  intro: `<p>The Mark II is installed: four significant figures, and a vector unit that takes a
whole row or column in one order. The unit saves statements, not time. Every element still costs
what it cost before.</p>
<p>The equations now coming in are larger, and most of their coefficients are zero. A clerk
does not add up columns of noughts. The machine will, if it is told to.</p>`,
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
  return verdict(rowScaledError(info.loaded.A, mem.x, info.loaded.b), TOL, LABEL);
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
  bandsolve: `for i = 2 to n
  m = A[i,i-1] / A[i-1,i-1]
  A[i,i] = A[i,i] - m * A[i-1,i]
  b[i] = b[i] - m * b[i-1]
x[n] = b[n] / A[n,n]
for i = n-1 downto 1
  x[i] = (b[i] - A[i,i+1] * x[i+1]) / A[i,i]
`,
  arrowsolve: `for j = 2 to n
  m = A[1,j] / A[j,j]
  A[1,1] = A[1,1] - m * A[j,1]
  b[1] = b[1] - m * b[j]
x[1] = b[1] / A[1,1]
for i = 2 to n
  x[i] = (b[i] - A[i,1] * x[1]) / A[i,i]
`,
  symfactor: `for k = 1 to n
  A[k,k] = sqrt(A[k,k])
  A[k+1:n, k] = A[k+1:n, k] / A[k,k]
  for j = k+1 to n
    A[j:n, j] = A[j:n, j] - A[j,k] * A[j:n, k]
`,
  symsolve: `for i = 1 to n
  x[i] = (b[i] - dot(A[i, 1:i-1], x[1:i-1])) / A[i,i]
for i = n downto 1
  x[i] = (x[i] - dot(A[i+1:n, i], x[i+1:n])) / A[i,i]
`,
  // symmetric elimination keeping each pivot apart (no square roots)
  signfactor: `for k = 1 to n
  for j = k+1 to n
    m = A[j,k] / A[k,k]
    A[j:n, j] = A[j:n, j] - m * A[j:n, k]
    A[j,k] = m
`,
  signsolve: `for i = 1 to n
  x[i] = b[i] - dot(A[i, 1:i-1], x[1:i-1])
for i = n downto 1
  x[i] = x[i] / A[i,i] - dot(A[i+1:n, i], x[i+1:n])
`,
  invert: `for i = 2 to n
  A[i,i-1] = A[i,i-1] / A[i-1,i-1]
  A[i,i] = A[i,i] - A[i,i-1] * A[i-1,i]
for j = 1 to n
  e = 0
  e[j] = 1
  for i = j+1 to n
    e[i] = -A[i,i-1] * e[i-1]
  X[n,j] = e[n] / A[n,n]
  for i = n-1 downto 1
    X[i,j] = (e[i] - A[i,i+1] * X[i+1,j]) / A[i,i]
`,
};

/** Dense elimination that skips rows whose multiplier would be zero (a control for BAND and ARROW). */
const SKIP_ZEROS = `for k = 1 to n-1
  for i = k+1 to n
    if A[i,k] != 0
      m = A[i,k] / A[k,k]
      for j = k+1 to n
        A[i,j] = A[i,j] - m * A[k,j]
      b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`;

// ----------------------------------------------------------------------------- 2.1 BAND

const PER_UNKNOWN = 25;

export const band = {
  id: 'band', chapter: 2, order: 1, title: 'BAND',
  brief: card({
    from: 'Bridge Office, continuous girders',
    body: `<p>A girder carried over a long row of supports. The bending moment at each support is
tied by one equation to the moments at the supports either side of it and to nothing else, so
each row of <code>A</code> has at most three coefficients that are not zero: on the diagonal and
next to it on either side.</p>
<p>The viaduct job has forty supports. Machine time is charged to the Office at
${PER_UNKNOWN} cycles per support, and that is all it will pay.</p>
<p>You may write over <code>A</code> and <code>b</code>.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 40), with A[i,j] = 0 whenever
i and j differ by more than 1, and A[i,i] not zero and |A[i,i]| at least ${DOM} times the sum of the other |A[i,j]| in row i;
<code>b</code>, a column of <code>n</code> figures. Every figure is zero or between
10<sup>&minus;3</sup> and 10<sup>3</sup> in size.`,
    ret: `<code>x</code> with A&middot;x = b.`,
    accept: `${BALANCE}; and the deck takes at most ${PER_UNKNOWN}&middot;n cycles.`,
    note: `Library available: <code>gsolve</code>, <code>backsolve</code>. Filed as
<code>bandsolve(A, b, x)</code>.`,
  }),
  hints: [
    `<p>Run <em>forty supports</em> and look at the memory display while the machine works.
Most of the table is noughts. How many of the cycles went on arithmetic with a nought in it?</p>`,
    `<p>Step through <em>four supports</em> and watch which figures elimination changes. Below the
diagonal there is only one coefficient to remove in each column, and removing it changes only
two figures of its row, and <code>b</code>. The noughts stay noughts, so nothing else needs
touching, before or during the working back.</p>`,
    `<p>Go down the rows once: subtract from row i the multiple of row i&minus;1 that removes
A[i,i&minus;1], which changes only A[i,i] and b[i]. Then work back up: x[n] from the last row,
and each x[i] from b[i], A[i,i+1]&middot;x[i+1] and A[i,i]. A few operations per row in all, which
is what the Office is paying for. The library <code>backsolve</code> reads every figure above the
diagonal, noughts included.</p>`,
  ],
  precision: P, features: ['vector'], library: ['gsolve', 'backsolve'], dims: ['n'],
  routines: [{ name: 'bandsolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const deck = (name, A, b, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, b, ...extra }, cycleCap: PER_UNKNOWN * A.length });
    const decks = [
      deck('three supports', [[2, 1, 0], [1, 4, 1], [0, 1, 2]], [3, 6, 3]),
      deck('four supports', [[4, 1, 0, 0], [1, 4, 1, 0], [0, 1, 4, 1], [0, 0, 1, 4]], [5, 6, 6, 5]),
      deck('figures left on the sheet', [[3, -1, 0], [-1, 3, -1], [0, -1, 3]], [2, 1, 2], { x: [9, 9, 9] }),
    ];
    decks.push(deck('forty supports', randTridiag(rng, 40, { zeroChance: 0 }), randVec(rng, 40)));
    decks.push(deck('one support', [[4]], [2]));
    decks.push(deck('a hinge', [[2, 1, 0, 0, 0], [1, 3, 0, 0, 0], [0, 0, 2, -1, 0], [0, 0, 1, 3, 1], [0, 0, 0, 1, 2]], [3, 4, 1, 5, 3]));
    decks.push(deck('fine and coarse', randTridiag(rng, 12, { scaled: true }), randVec(rng, 12, -9.999, 9.999)));
    decks.push(deck('no load', randTridiag(rng, 8), new Array(8).fill(0)));
    decks.push(deck('a long fall', longFall(40), [1, ...new Array(39).fill(0)]));
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(10, 40);
      decks.push(deck(`viaduct ${k}`, randTridiag(rng, n), randVec(rng, n)));
    }
    return decks;
  },
  check: solveCheck,
  par: { cycles: 2526, size: 7, error: 0.008 },
  solutions: {
    intended: { sources: { bandsolve: SRC.bandsolve }, expect: 'pass' },
    naive: { sources: { bandsolve: 'gsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'forty supports' },
    'skips the noughts below': { sources: { bandsolve: SKIP_ZEROS }, expect: 'fail', failsOn: 'forty supports' },
    'narrow elimination, library back substitution': {
      sources: { bandsolve: `for i = 2 to n\n  m = A[i,i-1] / A[i-1,i-1]\n  A[i,i] = A[i,i] - m * A[i-1,i]\n  b[i] = b[i] - m * b[i-1]\nbacksolve(A, b, x)\n` },
      expect: 'fail', failsOn: 'forty supports',
    },
    'whole rows with the vector unit': {
      sources: { bandsolve: `for i = 2 to n\n  m = A[i,i-1] / A[i-1,i-1]\n  A[i,i-1:n] = A[i,i-1:n] - m * A[i-1,i-1:n]\n  b[i] = b[i] - m * b[i-1]\n` + SRC.bandsolve.split('\n').slice(4).join('\n') },
      expect: 'fail', failsOn: 'forty supports',
    },
    'one loop back up': {
      sources: { bandsolve: `for i = 2 to n\n  m = A[i,i-1] / A[i-1,i-1]\n  A[i,i] = A[i,i] - m * A[i-1,i]\n  b[i] = b[i] - m * b[i-1]\nfor i = n downto 1\n  s = b[i]\n  if i < n\n    s = s - A[i,i+1] * x[i+1]\n  x[i] = s / A[i,i]\n` },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 2.2 ARROW

export const arrow = {
  id: 'arrow', chapter: 2, order: 2, title: 'ARROW',
  brief: card({
    from: 'Post Office Engineering Department, trunk exchanges',
    body: `<p>A trunk exchange and its outlying stations. Every station is wired to the exchange
and to no other station. So the exchange's own equation (the first) and its unknown (the first
column) involve everybody, while each station's equation involves only itself and the
exchange.</p>
<p>The large exchanges have forty lines. Machine time is charged at ${PER_UNKNOWN} cycles per
line, as for the Bridge Office.</p>
<p>You may write over <code>A</code> and <code>b</code>.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 40), with A[i,j] = 0 unless
i = 1, j = 1 or i = j, and A[i,i] not zero and |A[i,i]| at least ${DOM} times the sum of the other |A[i,j]| in row i;
<code>b</code>, a column of <code>n</code> figures. Every figure is zero or between
10<sup>&minus;4</sup> and 10<sup>4</sup> in size.`,
    ret: `<code>x</code> with A&middot;x = b.`,
    accept: `${BALANCE}; and the deck takes at most ${PER_UNKNOWN}&middot;n cycles.`,
    note: `Library available: <code>gsolve</code>, <code>backsolve</code>, <code>bandsolve</code>. Filed as
<code>arrowsolve(A, b, x)</code>.`,
  }),
  hints: [
    `<p><em>Forty lines</em> runs out of time. Step through <em>four lines</em> with the memory
display on and watch the noughts during the first round of elimination.</p>`,
    `<p>Removing x[1] from the station equations with the exchange's equation pours the
exchange's whole row into every one of them: all the noughts fill in, and the rest of the job is
a full table. The order in which unknowns are removed is yours to choose. Is there an order in
which removing one unknown disturbs only one other equation?</p>`,
    `<p>Use each station's equation to remove its unknown from the exchange's equation: for
j = 2 to n, subtract (A[1,j]/A[j,j]) times row j from row 1. That changes only A[1,1] and b[1],
and leaves row 1 with x[1] alone. Then every station's equation has a single unknown left.
Put another way: had the exchange been numbered last instead of first, plain elimination from
the top would have filled in nothing.</p>`,
  ],
  precision: P, features: ['vector'], library: ['gsolve', 'backsolve', 'bandsolve'], dims: ['n'],
  routines: [{ name: 'arrowsolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const deck = (name, A, b, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, b, ...extra }, cycleCap: PER_UNKNOWN * A.length });
    const decks = [
      deck('three lines', [[4, 1, 1], [1, 2, 0], [1, 0, 2]], [6, 3, 3]),
      deck('four lines', [[6, 1, 2, 1], [1, 3, 0, 0], [2, 0, 4, 0], [-1, 0, 0, 2]], [10, 4, 6, 1]),
      deck('figures left on the sheet', [[5, 1, -2], [2, 3, 0], [1, 0, -4]], [4, 5, -3], { x: [7, 7, 7] }),
      deck('one line', [[2, 1], [1, 3]], [3, 4]),
    ];
    decks.push(deck('forty lines', randArrow(rng, 40), randVec(rng, 40)));
    decks.push(deck('a station cut off', [[5, 0, 2, 1], [0, 2, 0, 0], [1, 0, 3, 0], [0, 0, 0, 4]], [8, 2, 4, 4]));
    decks.push(deck('just the exchange', [[3]], [6]));
    decks.push(deck('one heavy line', heavyStar(), [1, 2, 3, 4, 5, 6]));
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(10, 40);
      decks.push(deck(`exchange ${k}`, randArrow(rng, n), randVec(rng, n)));
    }
    return decks;
  },
  check: solveCheck,
  par: { cycles: 1724, size: 7, error: 0.013 },
  solutions: {
    intended: { sources: { arrowsolve: SRC.arrowsolve }, expect: 'pass' },
    naive: { sources: { arrowsolve: 'gsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'forty lines' },
    'the band routine': { sources: { arrowsolve: 'bandsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'three lines' },
    'skips the noughts below': { sources: { arrowsolve: SKIP_ZEROS }, expect: 'fail', failsOn: 'forty lines' },
    'exchange first and last': {
      // renumber so the exchange is last: then elimination from the top fills nothing
      sources: { arrowsolve: `swap A[1,:], A[n,:]
swap A[:,1], A[:,n]
swap b[1], b[n]
for k = 1 to n-1
  m = A[n,k] / A[k,k]
  A[n,n] = A[n,n] - m * A[k,n]
  b[n] = b[n] - m * b[k]
x[n] = b[n] / A[n,n]
for i = 1 to n-1
  x[i] = (b[i] - A[i,n] * x[n]) / A[i,i]
swap x[1], x[n]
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
  if (!info.result) return { ok: false, message: 'not finished' };
  const A = fromLower(info.loaded.A);
  let worst = 0;
  info.result.forEach((x, k) => { worst = Math.max(worst, rowScaledError(A, x, test.rhs[k].map(r4))); });
  return verdict(worst, TOL, LABEL);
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
  if (!info.result) return { ok: false, message: 'not finished' };
  const A = fromLower(info.loaded.A);
  let worst = 0;
  info.result.forEach((x, k) => { worst = Math.max(worst, halfError(A, x, test.rhs[k].map(r4))); });
  return verdict(worst, TOL, 'worst rescaled equation imbalance / (its coefficients × largest unknown)');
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
    from: 'Ordnance Survey, triangulation adjustment',
    body: `<p>Normal equations from the adjustment of a triangulation. They are symmetric,
A[i,j] = A[j,i], so our computers copy out only the coefficients on and below the diagonal: the
upper half of the sheet does not exist. They are also positive definite. In the surveyors' terms,
the sum of squares the adjustment minimises grows in every direction, whatever corrections are
tried.</p>
<p>Each week brings one set of coefficients and ${HALF_RHS} sets of observations.
<code>symfactor</code> is run once, on <code>A</code>, and may leave in its lower half whatever it
likes. <code>symsolve</code> is then run once for each <code>b</code>. It may read
<code>A</code> but not alter it. There are no other sheets.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 12), symmetric and positive
definite (x&middot;Ax &gt; 0 for every x not all zero) and not nearly singular: with row and
column i each divided by &radic;A[i,i], &Vert;A&Vert;&middot;&Vert;A<sup>&minus;1</sup>&Vert; is at most ${SPD_KMAX}
(largest column sum of sizes, for both). It is stored as its lower
half only; then ${HALF_RHS} columns <code>b</code> in turn. Every figure is zero or between
10<sup>&minus;4</sup> and 10<sup>4</sup> in size.`,
    ret: `for each <code>b</code>, <code>x</code> with A&middot;x = b (A as it was sent, both
halves).`,
    accept: `for every <code>b</code>, with the equations rescaled as above (row and column i of A,
and b[i], divided by &radic;A[i,i]; so x[i] is multiplied by it), ${BALANCE}; and each week takes at most
${HALF_CAP.toLocaleString('en-GB')} cycles.`,
    note: `Library available: <code>lowersolve</code>, <code>backsolve</code>. Filed as
<code>symfactor(A)</code> and <code>symsolve(A, b, x)</code>, for any table of this card's kind
kept as its lower half.`,
  }),
  hints: [
    `<p>Wherever your old elimination reads A[i,j] above the diagonal, the same figure is
waiting at A[j,i]. Step through <em>two by hand</em>: after the first round of elimination, is
what remains still symmetric?</p>`,
    `<p>It is: removing x[1] from a symmetric set leaves a symmetric set, so only the lower half
of the remaining equations ever needs working. The upper triangle needed for working back up
is the problem: its row k holds the same figures as column k of the working before that column
was turned into multipliers. Keep one, and the other can be had from it.</p>`,
    `<p>One tidy way to keep both at once: look for a lower triangle L with L&middot;Lᵀ = A. Write it
out for two rows and match entries: L[1,1]&sup2; = A[1,1], L[2,1]&middot;L[1,1] = A[2,1],
L[2,1]&sup2; + L[2,2]&sup2; = A[2,2]. Taken column by column, each entry of A gives one new entry of
L, and for tables like these positive definiteness keeps every figure under a root positive.
Then solve
L&middot;y = b downwards and Lᵀ&middot;x = y upwards, reading Lᵀ[i,j] as L[j,i].</p>`,
  ],
  precision: P, features: ['vector'], library: ['lowersolve', 'backsolve'], dims: ['n'],
  routines: symParams('symfactor', 'symsolve'),
  tests(rng) {
    const decks = [
      symDeck(rng, 'two by hand', [[4, 2], [2, 5]], { rhs: [[6, 7], [2, 1], [0, 3]] }),
      symDeck(rng, 'three by hand', [[4, 2, 2], [2, 5, 3], [2, 3, 6]], { rhs: [[8, 10, 11], [1, 0, 0], [0, 0, 1]] }),
      symDeck(rng, 'figures left on the sheet', [[9, 3, 0], [3, 5, 2], [0, 2, 2]], { x: [8, 8, 8] }),
      symDeck(rng, 'small corner', [[0.0001, 0.01], [0.01, 2]]),
      symDeck(rng, 'one station', [[2.5]]),
      symDeck(rng, 'nothing observed', randSPD(rng, 5), { rhs: [[0, 0, 0, 0, 0], [1, 0, 0, 0, 0], [0, 0, 0, 0, 0]] }),
    ];
    for (let k = 1; k <= 4; k++) decks.push(symDeck(rng, `net ${k}`, randSPD(rng, k === 1 ? 12 : rng.int(4, 12))));
    return decks.map((d) => ({ ...d, cycleCap: HALF_CAP }));
  },
  *driver(ctx, test) { return yield* factorThenSolve(ctx, test, 'symfactor', 'symsolve'); },
  check: halfCheck,
  par: { cycles: 5846, size: 9, error: 0.016 },
  solutions: {
    intended: { sources: { symfactor: SRC.symfactor, symsolve: SRC.symsolve }, expect: 'pass' },
    'eliminates as before': {
      sources: {
        symfactor: `for k = 1 to n-1\n  for i = k+1 to n\n    A[i,k] = A[i,k] / A[k,k]\n    for j = k+1 to n\n      A[i,j] = A[i,j] - A[i,k] * A[k,j]\n`,
        symsolve: `lowersolve(A, b, x)\n`,
      },
      expect: 'fail', failsOn: 'two by hand',
    },
    'multipliers too soon': {
      sources: {
        symfactor: `for k = 1 to n\n  A[k+1:n, k] = A[k+1:n, k] / A[k,k]\n  for j = k+1 to n\n    A[j:n, j] = A[j:n, j] - A[j,k] * A[j:n, k]\n`,
        symsolve: SRC.signsolve,
      },
      expect: 'fail', failsOn: 'two by hand',
    },
    'pivots kept apart': { sources: { symfactor: SRC.signfactor, symsolve: SRC.signsolve }, expect: 'pass' },
    'relaxation': {
      // no factor at all: sweep the equations in turn until they settle (converges for these tables)
      sources: {
        symfactor: '',
        symsolve: `x = 0\nfor t = 1 to 40\n  for i = 1 to n\n    s = b[i] - dot(A[i, 1:i-1], x[1:i-1]) - dot(A[i+1:n, i], x[i+1:n])\n    x[i] = s / A[i,i]\n`,
      },
      expect: 'fail', failsOn: 'net 1',
    },
  },
};

// ----------------------------------------------------------------------------- 2.4 ★ NO ROOTS

export const noRoots = {
  id: 'no-roots', chapter: 2, order: 4, title: 'NO ROOTS', optional: true,
  brief: card({
    from: 'Post Office Research Station, radio laboratory',
    body: `<p>Node equations for filter networks of coils and condensers, worked at a single
frequency. They are symmetric, and we send only the lower half as before. But a coil and a
condenser pull in opposite directions, so a diagonal coefficient may be of either sign. Each one
is nevertheless larger than the rest of its row put together.</p>
<p>The arrangement is the Survey's: <code>signfactor</code> once, then
<code>signsolve</code> for each of ${HALF_RHS} columns <code>b</code>.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 8), symmetric, with
A[i,i] not zero and |A[i,i]| at least ${DOM} times the sum of the other |A[i,j]| in row i, stored as its lower half only; then
${HALF_RHS} columns <code>b</code> in turn. Every figure is zero or between 10<sup>&minus;4</sup>
and 10<sup>4</sup> in size.`,
    ret: `for each <code>b</code>, <code>x</code> with A&middot;x = b (A as it was sent, both
halves).`,
    accept: `for every <code>b</code>, ${BALANCE}; and each set takes at most
${HALF_CAP.toLocaleString('en-GB')} cycles.`,
    note: `Library available: <code>symfactor</code>, <code>symsolve</code>, <code>lowersolve</code>,
<code>backsolve</code>. Filed as <code>signfactor(A)</code> and <code>signsolve(A, b, x)</code>.`,
  }),
  hints: [
    `<p>If the machine stopped on a square root, look at the figure it was given, and at the
diagonal of <em>a negative corner</em>.</p>`,
    `<p>A negative pivot has no square root, but elimination does not need one: it only ever
divides by the pivot. The root was a way of sharing each pivot equally between the triangle and
its mirror image. Keep the pivot whole instead, in a place of its own.</p>`,
    `<p>Eliminate as in HALF, working only the lower half, but store the multipliers
A[j,k]/A[k,k] below the diagonal and leave each pivot on the diagonal. Then A = L&middot;D&middot;Lᵀ
with L unit lower triangular and D the diagonal of pivots. Note that each update needs the column
<em>before</em> it is divided. To solve, go down through L, divide by the pivots, and come back
up through Lᵀ. With every diagonal at least ${DOM} times the rest of its row, each pivot stays
well clear of zero, whatever its sign, rounding included.</p>`,
  ],
  precision: P, features: ['vector'], library: ['symfactor', 'symsolve', 'lowersolve', 'backsolve'], dims: ['n'],
  routines: symParams('signfactor', 'signsolve'),
  tests(rng) {
    const decks = [
      symDeck(rng, 'all positive', [[4, 1, -1], [1, 3, 1], [-1, 1, 5]], { rhs: [[4, 5, 5], [1, 0, 0], [0, 2, 0]] }),
      symDeck(rng, 'a negative corner', [[-4, 1], [1, 3]], { rhs: [[-3, 4], [1, 0], [0, 1]] }),
      symDeck(rng, 'negative later', [[4, 1, 1], [1, -5, 2], [1, 2, 6]], { rhs: [[6, -2, 9], [0, 1, 0], [3, 3, 3]] }),
      symDeck(rng, 'all negative', [[-4, 1, 0], [1, -3, 1], [0, 1, -2]]),
      symDeck(rng, 'figures left on the sheet', [[3, 1], [1, -2]], { x: [5, 5] }),
      symDeck(rng, 'one heavy line', heavyStar([1, -1, 1, -1, -1])),
      symDeck(rng, 'two close lines', [[1.11, 1], [1, 1.11]], { rhs: [[1, 0], [0, 1], [1, -1]] }),
      symDeck(rng, 'a slow chain', [[1.11, 1, 0], [1, -11.01, 9], [0, 9, 9.91]], { rhs: [[0, 5, 3], [1, 0, 0], [0, 0, 1]] }),
    ];
    for (let k = 1; k <= 4; k++) decks.push(symDeck(rng, `filter ${k}`, randSymDominant(rng, k === 1 ? 8 : rng.int(4, 8))));
    return decks.map((d) => ({ ...d, cycleCap: HALF_CAP }));
  },
  *driver(ctx, test) { return yield* factorThenSolve(ctx, test, 'signfactor', 'signsolve'); },
  check: symCheck,
  par: { cycles: 2684, size: 9, error: 0.014 },
  solutions: {
    intended: { sources: { signfactor: SRC.signfactor, signsolve: SRC.signsolve }, expect: 'pass' },
    naive: { sources: { signfactor: 'symfactor(A)\n', signsolve: 'symsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'a negative corner' },
    'roots of the sizes': {
      sources: { signfactor: SRC.symfactor.replace('sqrt(A[k,k])', 'sqrt(abs(A[k,k]))'), signsolve: SRC.symsolve },
      expect: 'fail', failsOn: 'a negative corner',
    },
  },
};

// ----------------------------------------------------------------------------- 2.5 INVERSE

const PER_FIGURE = 12;

export const inverse = {
  id: 'inverse', chapter: 2, order: 5, title: 'INVERSE',
  brief: card({
    from: 'Bridge Office, continuous girders',
    body: `<p>The viaduct again, and this time the drawing office wants a table of influence
figures: for every support j, the moments at all the supports when a unit load stands over
support j alone and nothing else is loaded. Column j of the table <code>X</code> is that answer.
In other words, <code>X</code> is the inverse of <code>A</code>.</p>
<p>The Office will pay ${PER_FIGURE} cycles for each figure in the table. You may write over
<code>A</code>; <code>p</code>, <code>e</code> and <code>w</code> are spare.</p>`,
    given: `<code>A</code>, as for BAND: <code>n</code> by <code>n</code> (n &le; 40), at most
three coefficients not zero in each row (on and next to the diagonal), A[i,i] not zero and |A[i,i]| at least ${DOM}
times the sum of the other |A[i,j]| in row i, every figure zero or between 10<sup>&minus;3</sup> and
10<sup>3</sup> in size. <code>X</code>, <code>n</code> by <code>n</code>, which may still hold last
year's table.`,
    ret: `<code>X</code> with A&middot;X = I: column j of X solves A&middot;x = e<sub>j</sub>, where
e<sub>j</sub> is 1 in place j and 0 elsewhere.`,
    accept: `for every column j, with x the column: ${BALANCE.replace('every equation', 'every equation of A&middot;x = e<sub>j</sub>')}; and the deck takes at most ${PER_FIGURE}&middot;n&sup2;
cycles.`,
    note: `Library available: <code>bandsolve</code>, <code>factor</code>, <code>solve</code>,
<code>lowersolve</code>, <code>backsolve</code>. Filed as <code>invert(A, X, p, e, w)</code>.`,
  }),
  hints: [
    `<p>If the first column came out right and the second did not, look at what the first solve
left in <code>A</code>.</p>`,
    `<p>Every column is the same set of equations with a different right-hand side. That was
the Gas Board's standing order: do the elimination once, keep what it found where the noughts
were, and repeat only <code>b</code>'s share for each column. Here the elimination is the Bridge
Office's short one, so keep it short.</p>`,
    `<p>Go down the rows once, storing the multiplier in A[i,i&minus;1] and updating A[i,i]. Then,
for each j: set e to e<sub>j</sub>; carry it down through the stored multipliers (nothing happens
above place j, where it is all noughts); work back up as in BAND, writing into column j of X.
When it passes, look at <code>X</code> on <em>forty supports</em>: fewer than a hundred and twenty
coefficients went in, and sixteen hundred figures came out, not one of them nought.</p>`,
  ],
  precision: P, features: ['vector'], library: ['bandsolve', 'factor', 'solve', 'lowersolve', 'backsolve'], dims: ['n'],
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
      deck('three supports', [[4, 1, 0], [1, 4, 1], [0, 1, 4]], { X: old(3) }),
      deck('forty supports', randTridiag(rng, 40, { zeroChance: 0 }), { X: old(40) }),
      deck('a hinge', [[2, 1, 0, 0], [1, 3, 0, 0], [0, 0, 2, -1], [0, 0, 1, 3]]),
      deck('one support', [[0.25]]),
      deck('fine and coarse', randTridiag(rng, 10, { scaled: true })),
      deck('a long fall', longFall(40)),
      deck('a slow fall', Array.from({ length: 40 }, (_, i) => Array.from({ length: 40 }, (_, j) => (i === j ? 1.1 : i === j + 1 ? 1 : 0)))),
    ];
    for (let k = 1; k <= 2; k++) { const n = rng.int(10, 30); decks.push(deck(`viaduct ${k}`, randTridiag(rng, n))); }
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
    return verdict(worst, TOL, `${LABEL}, any column`);
  },
  par: { cycles: 35020, size: 11, error: 0.015 },
  solutions: {
    intended: { sources: { invert: SRC.invert }, expect: 'pass' },
    naive: {
      sources: { invert: `for j = 1 to n\n  e = 0\n  e[j] = 1\n  bandsolve(A, e, X[:, j])\n` },
      expect: 'fail', failsOn: 'two supports',
    },
    'full table, factored once': {
      sources: { invert: `factor(A, p)\nfor j = 1 to n\n  e = 0\n  e[j] = 1\n  solve(A, p, e, X[:, j], w)\n` },
      expect: 'fail', failsOn: 'forty supports',
    },
    'every column from the top': {
      sources: { invert: SRC.invert.replace('for i = j+1 to n\n    e[i] = -A[i,i-1] * e[i-1]', 'for i = 2 to n\n    e[i] = e[i] - A[i,i-1] * e[i-1]') },
      expect: 'pass',
    },
    'only the band': {
      sources: { invert: SRC.invert.replace('  for i = n-1 downto 1\n    X[i,j]', '  for i = n-1 downto max(1, j-1)\n    X[i,j]') },
      expect: 'fail', failsOn: 'three supports',
    },
  },
};

export const jobs = [band, arrow, half, noRoots, inverse];
