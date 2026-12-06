// Chapter 2 · Structure (Mark II, 4 digits, vector unit).
import { ref } from '../engine/index.js';
import { card, round, verdict, vector, matrix } from './util.js';

const P = 4;
const TOL = 0.02;
/** The acceptance formula shared by the Chapter 2 cards. */
const BALANCE = `|b[i] &minus; (A[i, 0]x[0] + &hellip; + A[i, n&minus;1]x[n&minus;1])| &le; ${TOL} &times;
((|A[i, 0]| + &hellip; + |A[i, n&minus;1]|) &times; (largest |x[j]|) + |b[i]|) for every i`;
/** The same rule in words (acceptPlain). */
const BALANCE_PLAIN = `Put <code>x</code> into each equation: the two sides must agree to within
${TOL * 100} % of that equation's size, which is the sum of its |A[i, j]| times the largest |x[j]|, plus |b[i]|.`;
const LABEL = 'in the worst equation, the difference between the two sides, in % of that equation\'s size,';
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
  id: 'ch2', number: 2, title: 'Structure', machine: 'Mark II', precision: P,
  intro: `<p>This chapter runs on the Mark II. It keeps 4 significant digits. It also has a vector
unit: one statement can work on a whole row or column (the box in BAND shows how). The vector unit
shortens your program (SIZE). It does not reduce TIME: each entry costs the same cycles as it would
in a loop.</p>
<p>Most matrices in this chapter are larger (up to 40 by 40), and in BAND, ARROW and INVERSE most
of their entries are zero.
Multiplying by zero still costs a cycle, so a routine that works through every entry goes over the
cycle limit. Skip the entries you know are zero.</p>`,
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
    ret: `Solve A&middot;x = b for <code>x</code>, where each row of A has at most three nonzero entries:
on the diagonal and next to it.`,
    budget: `At most ${PER_UNKNOWN} cycles per unknown: ${PER_UNKNOWN}&middot;n cycles per deck
(1,000 for n = 40).`,
    given: `<code>A</code>, <code>n</code> by <code>n</code>, where <code>n</code> (at most 40) is
the number of equations, with A[i, j] = 0 whenever i and j differ by more than 1. Each A[i, i] is
nonzero, and |A[i, i]| is at least ${DOM} times the sum of the other |A[i, j]| in row i.
<code>b</code>, a vector of <code>n</code> numbers. Every number is
zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size. You may write over <code>A</code>
and <code>b</code>. <code>x</code> may hold old numbers when your routine starts: write every entry.`,
    accept: BALANCE,
    acceptPlain: BALANCE_PLAIN,
    note: `You may call <code>gsolve</code> and <code>backsolve</code>. Once accepted, this
routine is filed in the library as <code>bandsolve(A, b, x)</code>.`,
    from: 'Bridge Office, continuous girders',
    body: `<p>A girder rests on a long row of supports. The bending moment at each support depends
only on the moments at the two supports next to it, so each equation has at most three
unknowns.</p>
<p>The viaduct job has 40 supports. The Office pays for ${PER_UNKNOWN} cycles per support and no
more.</p>`,
    acceptedNote: `Filed in the library as <code>bandsolve(A, b, x)</code>.`,
  }),
  hints: [
    `<p>Run the deck <em>random, n = 40</em> (a 40 by 40 matrix with three nonzero entries in
most rows) with a routine that works on the whole matrix, such as a call to <code>gsolve</code>. It
stops over its limit of 1,000 cycles. Look at A in memory: of its 1,600 entries,
only 118 are nonzero. Most of the cycles went on multiplying or subtracting zeros.</p>`,
    `<p>Step through <em>four supports</em> (4 by 4) and watch which entries elimination changes.
Each column has only one entry below the diagonal, A[i, i&minus;1]. Subtracting a multiple of row
i&minus;1 to remove it sets A[i, i&minus;1] to zero (which you never need to store) and changes only
one other entry of A, A[i, i], plus b[i]. That is because row i&minus;1 is zero to the right of
A[i&minus;1, i]. No zero ever becomes nonzero, so the rest of the matrix never needs to be touched, either
during elimination or when you work back up. The library <code>backsolve</code> reads every entry
above the diagonal, zeros included. The vector unit does not help either: a slice costs the same
cycles per entry as a loop.</p>`,
    `<p>Go down the rows once. For i = 1 to n&minus;1, compute the multiplier
m = A[i, i&minus;1] / A[i&minus;1, i&minus;1], subtract m&middot;A[i&minus;1, i] from A[i, i], and
subtract m&middot;b[i&minus;1] from b[i]. Then work back up: x[n&minus;1] = b[n&minus;1] /
A[n&minus;1, n&minus;1], and for i = n&minus;2 down to 0, x[i] = (b[i] &minus; A[i, i+1]&middot;x[i+1]) /
A[i, i]. That costs about 14 cycles per row, inside the ${PER_UNKNOWN} allowed.</p>`,
  ],
  notes: {
    syntax: [
      {
        id: 'vector-unit', manual: 'vector',
        html: `The vector unit works on a slice as one quantity: <code>v[a:b]</code> is entries a
to b&minus;1 of v (b&minus;a entries; none when b &le; a), <code>A[i, a:b]</code> is part of row i, <code>A[a:b, j]</code>
is part of column j. A bound left out means the start or the end, so <code>:</code> alone is the
whole row or column. It shortens programs (SIZE), but each entry costs the same cycles as in a
loop.`,
        code: `x[0:len(b)] = 0                  # x[0] to x[n - 1]: every entry of x
A[1, :] -= 0.5 * A[0, :]    # row 1 minus 0.5 times row 0
s = dot(A[0, :], b)         # row 0 times b, added left to right`,
      },
    ],
    tips: [
      {
        id: 'over-limit', on: 'fault', kind: 'cycle-cap',
        html: `This deck allows ${PER_UNKNOWN}&middot;n cycles. Most entries of A are zero, and
arithmetic on a zero costs the same cycles as on any other number.`,
      },
    ],
  },
  precision: P, features: ['vector'], library: ['gsolve', 'backsolve'], dims: ['n'],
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
    ret: `Solve A&middot;x = b for <code>x</code>, where A is nonzero only in row 0, column 0 and on the
diagonal.`,
    budget: `At most ${PER_UNKNOWN} cycles per unknown: ${PER_UNKNOWN}&middot;n cycles per deck
(1,000 for n = 40).`,
    given: `<code>A</code>, <code>n</code> by <code>n</code>, where <code>n</code> (at most 40) is
the number of equations, with A[i, j] = 0 unless i = 0, j = 0 or i = j. Each A[i, i] is nonzero, and
|A[i, i]| is at least ${DOM} times the sum of the other |A[i, j]| in row i. <code>b</code>, a vector
of <code>n</code> numbers. Every number is zero
or between 10<sup>&minus;4</sup> and 10<sup>4</sup> in size. You may write over <code>A</code> and
<code>b</code>. <code>x</code> may hold old numbers when your routine starts: write every entry.`,
    accept: BALANCE,
    acceptPlain: BALANCE_PLAIN,
    note: `You may call <code>gsolve</code>, <code>backsolve</code> and <code>bandsolve</code>.
Once accepted, this routine is filed in the library as <code>arrowsolve(A, b, x)</code>.`,
    from: 'Post Office Engineering Department, trunk exchanges',
    body: `<p>A trunk exchange is wired to each of its outlying stations, and no station is wired to
another. The first unknown and the first equation belong to the exchange, so they involve every station. Each
station's equation involves only that station and the exchange.</p>
<p>The large exchanges have 40 lines. Machine time is charged at ${PER_UNKNOWN} cycles per line,
the same rate as the Bridge Office pays in BAND.</p>`,
    acceptedNote: `Filed in the library as <code>arrowsolve(A, b, x)</code>.`,
  }),
  hints: [
    `<p>With a routine that works on the whole matrix, such as a call to <code>gsolve</code>, the
deck <em>random, n = 40</em> (40 by 40) goes over its limit of 1,000 cycles. Step
through <em>four lines</em> (4 by 4) and watch A in memory while elimination works on column 0:
the zeros in rows 1 to 3 become nonzero.</p>`,
    `<p>Elimination from the top uses row 0 to remove x[0] from every other row. Row 0 is nonzero in
almost every column, so the rows below it fill up too, and the rest of the work is that of a full
40 by 40 matrix.
You may remove the unknowns in any order. Row j (for j &ge; 1) has at most two nonzero entries,
A[j, 0] and A[j, j]. So using row j to remove x[j] from row 0 changes only row 0, and leaves every
other zero in place.</p>`,
    `<p>For j = 1 to n&minus;1, subtract (A[0, j] / A[j, j]) times row j from row 0. Each step changes
only A[0, 0] and b[0]. Afterwards row 0 has x[0] as its only unknown, so x[0] = b[0] / A[0, 0]. Then
each row i &ge; 1 has two unknowns, x[0] and x[i], so x[i] = (b[i] &minus; A[i, 0]&middot;x[0]) /
A[i, i]. Put another way: if the exchange were numbered last instead of first, ordinary
elimination from the top would create no new nonzeros.</p>`,
  ],
  notes: {
    tips: [
      {
        id: 'over-limit', on: 'fault', kind: 'cycle-cap',
        html: `This deck allows ${PER_UNKNOWN}&middot;n cycles. Most entries of A are zero, and
arithmetic on a zero costs the same cycles as on any other number.`,
      },
      {
        id: 'band-routine', on: 'checked', accepted: false, source: '(^|\\n)[ \\t]*bandsolve\\s*\\(',
        html: `<code>bandsolve</code> was written for BAND's matrices, which are nonzero only on and
next to the diagonal. This matrix also has nonzero entries along row 0 and column 0.`,
      },
    ],
  },
  precision: P, features: ['vector'], library: ['gsolve', 'backsolve', 'bandsolve'], dims: ['n'],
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
  if (!info.result) return { ok: false, message: 'not finished: x has not been found for every b yet' };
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
  if (!info.result) return { ok: false, message: 'not finished: x has not been found for every b yet' };
  const A = fromLower(info.loaded.A);
  let worst = 0;
  info.result.forEach((x, k) => { worst = Math.max(worst, halfError(A, x, test.rhs[k].map(r4))); });
  return verdict(worst, TOL, 'in the worst rescaled equation, the difference between the two sides, in % of that equation\'s size,', '', { percent: true });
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
    ret: `Solve A&middot;x = b for <code>x</code>, for ${HALF_RHS} vectors <code>b</code> and the same
symmetric matrix A (as sent, both halves), with two routines: <code>symfactor(A)</code> runs once, then
<code>symsolve(A, b, x)</code> runs once for each b.`,
    budget: `At most ${HALF_CAP.toLocaleString('en-GB')} cycles per deck, for
<code>symfactor</code> once and <code>symsolve</code> ${HALF_RHS} times.`,
    given: `<code>A</code>, <code>n</code> by <code>n</code>, where <code>n</code> (at most 12) is
the number of equations, symmetric (A[i, j] = A[j, i])
and positive definite (x&middot;Ax &gt; 0 for every x that is not all zeros). Only the lower half is
stored: an entry A[i, j] with j &gt; i does not exist, and reading it stops the machine. A is not
nearly singular: after row i and column i are divided by &radic;A[i, i] for every i,
&Vert;A&Vert;&middot;&Vert;A<sup>&minus;1</sup>&Vert; is at most ${SPD_KMAX}, where &Vert;M&Vert; is
the largest column sum of the sizes of M's entries. Every number is zero or between
10<sup>&minus;4</sup> and 10<sup>4</sup> in size. <code>symfactor</code> may leave anything it likes
in the lower half of A. <code>symsolve</code> may read A and <code>b</code> (<code>n</code>
numbers) but not change them, and there is no scratch array. <code>x</code> (<code>n</code> numbers) may hold old numbers when <code>symsolve</code> starts: write every entry.`,
    accept: `for every <code>b</code>, after row i and column i of A, and b[i], are divided by
&radic;A[i, i] (so x[i] is multiplied by &radic;A[i, i]): ${BALANCE}.`,
    acceptPlain: `For every <code>b</code>, put <code>x</code> into each equation: the two sides
must agree to within ${TOL * 100} % of that equation's size. The equations are first rescaled so
that every diagonal entry is 1; this stops a row of tiny entries being judged against a row of huge
ones.`,
    note: `You may call <code>lowersolve</code> and <code>backsolve</code>. Once accepted, these
routines are filed in the library as <code>symfactor(A)</code> and <code>symsolve(A, b, x)</code>,
for any matrix that meets the conditions on this card, stored as its lower half.`,
    from: 'Ordnance Survey, triangulation adjustment',
    body: `<p>Normal equations from the adjustment of a triangulation. They are symmetric, so our
computers copy out only the entries on and below the diagonal. They are also positive definite: in
the surveyors' terms, the sum of squares that the adjustment minimises grows in every
direction.</p>
<p>Each week brings one matrix and ${HALF_RHS} sets of observations (the vectors b).</p>`,
    acceptedNote: `Filed in the library as <code>symfactor(A)</code> and
<code>symsolve(A, b, x)</code>.`,
  }),
  hints: [
    `<p>If the machine stops with an index fault on an entry above the diagonal, your routine
read an entry that is not stored. A[j, i] holds the same number as A[i, j], so read that instead.
Then step through <em>three by three</em> (A = [[4, 2, 2], [2, 5, 3], [2, 3, 6]]) and eliminate
x[0] by hand: what remains of rows 1 and 2 is [[4, 2], [2, 5]], which is symmetric again. In memory
you see its lower half: A[1, 1] = 4, A[2, 1] = 2, A[2, 2] = 5.</p>`,
    `<p>Removing x[0] from a symmetric matrix always leaves a symmetric matrix, so elimination
needs only the lower half. The difficulty is working back up, which needs the upper triangle U.
Row k of U holds the same numbers that column k held below the diagonal just before you divided
them by the pivot A[k, k] to make the multipliers (the pivot is the number you divide by). So each multiplier
is an entry of U divided by a pivot: if you store one triangle in the right form, you can get
both from it.</p>`,
    `<p>Look for a lower triangular L with L&middot;Lᵀ = A, and store it over the lower half of A.
Write it out for two rows and match entries: L[0, 0]&sup2; = A[0, 0], L[1, 0]&middot;L[0, 0] = A[1, 0],
L[1, 0]&sup2; + L[1, 1]&sup2; = A[1, 1]. Work column by column. Each entry of A gives one new entry of
L: a diagonal entry through a square root, and an entry below the diagonal through a division. For a
positive definite matrix every number under a square root is positive. Then
<code>symsolve</code> solves L&middot;y = b from the top down, and Lᵀ&middot;x = y from the bottom
up, reading Lᵀ[i, j] as L[j, i]. y can be kept in x.</p>`,
  ],
  notes: {
    tips: [
      {
        id: 'upper-half', on: 'fault', kind: 'index',
        html: `Only the lower half of A is stored, so A[i, j] with j &gt; i does not exist. If that is
what stopped the machine, read A[j, i] instead: it holds the same number.`,
      },
    ],
  },
  precision: P, features: ['vector'], library: ['lowersolve', 'backsolve'], dims: ['n'],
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
    ret: `Solve A&middot;x = b for <code>x</code>, for ${HALF_RHS} vectors <code>b</code> and the same
symmetric matrix A (as sent, both halves; diagonal entries may be negative), with two routines:
<code>signfactor(A)</code> runs once, then <code>signsolve(A, b, x)</code> runs once for each b.`,
    budget: `At most ${HALF_CAP.toLocaleString('en-GB')} cycles per deck, for
<code>signfactor</code> once and <code>signsolve</code> ${HALF_RHS} times.`,
    given: `<code>A</code>, <code>n</code> by <code>n</code>, where <code>n</code> (at most 8) is the
number of equations, symmetric (A[i, j] = A[j, i]).
Only the lower half is stored, as in HALF: an entry A[i, j] with j &gt; i does not exist. Each A[i, i]
is nonzero and may be positive or negative, and |A[i, i]| is at least ${DOM} times the sum of the
other |A[i, j]| in row i. Every number is zero or between 10<sup>&minus;4</sup> and 10<sup>4</sup> in
size. <code>signfactor</code> may leave anything it likes in the lower half of A.
<code>signsolve</code> may read A and <code>b</code> but not change them. <code>x</code> may hold old numbers when <code>signsolve</code> starts: write every entry.`,
    accept: `for every <code>b</code>: ${BALANCE}.`,
    acceptPlain: `For every <code>b</code>, put <code>x</code> into each equation: the two sides must
agree to within ${TOL * 100} % of that equation's size, which is the sum of its |A[i, j]| times the
largest |x[j]|, plus |b[i]|.`,
    note: `You may call <code>symfactor</code>, <code>symsolve</code>, <code>lowersolve</code> and
<code>backsolve</code>. Once accepted, these routines are filed in the library as
<code>signfactor(A)</code> and <code>signsolve(A, b, x)</code>.`,
    from: 'Post Office Research Station, radio laboratory',
    body: `<p>Node equations for filter networks of coils and condensers, worked at a single
frequency. They are symmetric, and we send only the lower half, as the Survey did in HALF. A coil
and a condenser pull in opposite directions, so a diagonal entry may be negative. Each diagonal
entry is still larger in size than the rest of its row put together.</p>`,
    acceptedNote: `Filed in the library as <code>signfactor(A)</code> and
<code>signsolve(A, b, x)</code>.`,
  }),
  hints: [
    `<p>If your <code>symfactor</code> from HALF takes square roots, the deck <em>first diagonal negative</em>
(A = [[&minus;4, 1], [1, 3]]) stops with <em>square root of a negative</em> on the first pivot,
&minus;4. Look at the diagonal of A in memory.</p>`,
    `<p>Elimination only ever divides by a pivot. It never needs the pivot's square root. HALF's
square root split each pivot into two equal factors, one for L and one for Lᵀ, but a negative pivot
has no square root. So keep each pivot whole on the diagonal, and store the multipliers
below it.</p>`,
    `<p>Eliminate as in HALF, using only the lower half. For each k, and each row j below it, the
multiplier is A[j, k] / A[k, k]. Subtract the multiplier times A[j:n, k] from A[j:n, j] first, and
only then replace A[j, k] by the multiplier, because the update needs the entry before it is
divided. Leave each pivot on the diagonal. This gives A = L&middot;D&middot;Lᵀ, where L has 1s on its
diagonal and the multipliers below it, and D is the diagonal of pivots. To solve, go down through L,
divide by the pivots, then come back up through Lᵀ. Because each |A[i, i]| is at least ${DOM} times
the rest of its row, no pivot comes close to zero, whatever its sign, even with rounding.</p>`,
  ],
  notes: {
    tips: [
      {
        id: 'negative-root', on: 'fault', kind: 'sqrt-negative',
        html: `Some diagonal entries in this job are negative, so a pivot can be negative, and the
square root of a negative number stops the machine.`,
      },
    ],
  },
  precision: P, features: ['vector'], library: ['symfactor', 'symsolve', 'lowersolve', 'backsolve'], dims: ['n'],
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
    ret: `Set <code>X</code> to the inverse of A, so that A&middot;X = I: column j of X is the solution of
A&middot;x = e<sub>j</sub>, where e<sub>j</sub> has 1 in entry j and 0 elsewhere.`,
    budget: `At most ${PER_FIGURE} cycles per entry of X: ${PER_FIGURE}&middot;n&sup2; cycles per deck
(19,200 for n = 40).`,
    given: `<code>A</code>, the same kind of matrix as in BAND: <code>n</code> by <code>n</code>,
where <code>n</code> (at most 40) is the number of equations, with A[i, j] = 0 whenever i and j
differ by more than 1. Each A[i, i] is nonzero, and
|A[i, i]| is at least ${DOM} times the sum of the other |A[i, j]| in row i. Every number is zero or
between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size. You may write over <code>A</code>.
<code>X</code>, <code>n</code> by <code>n</code>, may hold old numbers when your routine starts: write every entry. <code>p</code> (<code>n</code> integers), <code>e</code> and <code>w</code>
(<code>n</code> numbers each) are scratch vectors for your own use.`,
    accept: `for every column j of X, with x = column j and b = e<sub>j</sub>: ${BALANCE}.`,
    acceptPlain: `Each column of <code>X</code> is checked as a solution of its own equations
A&middot;x = e<sub>j</sub>: the two sides of each equation must agree to within ${TOL * 100} % of
that equation's size.`,
    note: `You may call <code>bandsolve</code>, <code>factor</code>, <code>solve</code>,
<code>lowersolve</code> and <code>backsolve</code>. Once accepted, this routine is filed in the
library as <code>invert(A, X, p, e, w)</code>.`,
    from: 'Bridge Office, continuous girders',
    body: `<p>The viaduct from BAND again. This time the drawing office wants a table of influence
numbers: for each support j, the moments at every support when a unit load stands over support j
alone. Column j of <code>X</code> is that answer, so <code>X</code> is the inverse of
<code>A</code>.</p>
<p>The Office will pay ${PER_FIGURE} cycles for each entry in the table.</p>`,
    acceptedNote: `Filed in the library as <code>invert(A, X, p, e, w)</code>.`,
  }),
  hints: [
    `<p>Run <em>two supports</em> (A = [[2, 1], [1, 2]]). If the first column of X is right and the
second is wrong, look at A in memory after the first column is done: the first solve has written
over it.</p>`,
    `<p>Every column of X solves equations with the same A and a different right-hand side. So
eliminate once, keep the multipliers in the entries that elimination sets to zero
(A[i, i&minus;1]), and for each column repeat only the work on the right-hand side. This is what
<code>factor</code> and <code>solve</code> did in STANDING ORDER. Calling them here goes over the
limit on <em>random, n = 40</em>, because they work on A as a full matrix. Use BAND's short
elimination instead.</p>`,
    `<p>Go down the rows once: for i = 1 to n&minus;1, store m = A[i, i&minus;1] / A[i&minus;1, i&minus;1] in
A[i, i&minus;1] and subtract m&middot;A[i&minus;1, i] from A[i, i]. Then, for each column j: set e to
e<sub>j</sub>; for i = j+1 to n&minus;1, set e[i] = &minus;A[i, i&minus;1]&middot;e[i&minus;1] (before
entry j, e stays zero, so start at j+1). Then work back up into column j of X: X[n&minus;1, j] =
e[n&minus;1] / A[n&minus;1, n&minus;1], and for i = n&minus;2 down to 0, X[i, j] = (e[i] &minus;
A[i, i+1]&middot;X[i+1, j]) / A[i, i]. When it
passes, look at X on <em>random, n = 40</em>: A had 118 nonzero entries, and its exact inverse has
1,600, none of them zero.</p>`,
  ],
  notes: {
    tips: [
      {
        id: 'bandsolve-overwrites', on: 'checked', failedDeck: 'two supports', source: '(^|\\n)[ \\t]*bandsolve\\s*\\(',
        html: `<code>bandsolve</code> may write over A as it works. If you call it for each column,
then after the first column A no longer holds the matrix you were given.`,
      },
    ],
  },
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
    return verdict(worst, TOL, 'over every column of X, in the worst equation, the difference between the two sides, in % of that equation\'s size,', '', { percent: true });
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
