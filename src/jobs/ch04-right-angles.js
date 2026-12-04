// Chapter 4 · Right angles (Mark III, 6 digits, vector unit and accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';

const P = 6;
const r6 = (x) => round(x, P);

export const chapter = {
  id: 'ch4', number: 4, title: 'Right angles', machine: 'Mark III', precision: P,
  intro: `<p>The Mark III has arrived: six significant figures, the vector unit and the
double-length accumulator. Six figures will not make a careless calculation careful. They only
mean that it takes longer for anyone to notice.</p>
<p>This chapter's clients want lengths and angles kept, not just equations balanced.</p>`,
};

// ----------------------------------------------------------------------------- helpers

/** |M|: square root of the sum of the squares of all entries (overflow-safe). */
const fro = (M) => ref.normFro(M);
const colOf = (M, j) => M.map((row) => row[j]);

/**
 * A verdict from several measures, each with its own tolerance: reports the one nearest to
 * (or furthest over) its limit, so the scoreboard shows the measure that matters.
 */
export function worstOf(parts, message = '') {
  let best = null;
  for (const [q, tol, label] of parts) {
    if (!(q >= 0) || !Number.isFinite(q)) return verdict(q, tol, label, message);
    if (!best || q / tol > best[0] / best[1]) best = [q, tol, label];
  }
  return verdict(best[0], best[1], best[2], message);
}

/** A random m×m orthogonal matrix (float64, Gram–Schmidt twice on a Gaussian matrix). */
export function randomOrthogonal(rng, m) {
  const Q = Array.from({ length: m }, () => Array.from({ length: m }, () => rng.normal()));
  for (let k = 0; k < m; k++) {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < k; i++) {
        let d = 0; for (let t = 0; t < m; t++) d += Q[t][i] * Q[t][k];
        for (let t = 0; t < m; t++) Q[t][k] -= d * Q[t][i];
      }
    }
    let s = 0; for (let t = 0; t < m; t++) s += Q[t][k] ** 2;
    s = Math.sqrt(s); for (let t = 0; t < m; t++) Q[t][k] /= s;
  }
  return Q;
}

/** m×n matrix U·diag(sig)·Vᵀ with random orthogonal U, V, rounded to p digits; tiny entries to 0. */
export function withSpectrum(rng, m, n, sig, p = P, floor = 1e-3) {
  const U = randomOrthogonal(rng, m), W = randomOrthogonal(rng, n);
  return Array.from({ length: m }, (_, i) => Array.from({ length: n }, (_, j) => {
    let s = 0; for (let k = 0; k < sig.length; k++) s += U[i][k] * sig[k] * W[j][k];
    const v = round(s, p);
    return Math.abs(v) < floor ? 0 : v;
  }));
}

/** Singular values of A (descending), from the eigenvalues of AᵀA in float64. */
export function singularValues(A) {
  const G = ref.matmul(ref.transpose(A), A);
  return ref.symEig(G).values.map((l) => Math.sqrt(Math.max(l, 0))).reverse();
}

/** How far apart A's columns are, as SURVEY's card states it: |A| / (smallest |A·y| with |y| = 1). */
export const apartness = (A) => { const s = singularValues(A); return fro(A) / s[s.length - 1]; };

/**
 * How nearly parallel A's columns are, as the frame cards state it: with every column scaled to
 * length 1 (table B), 1 / (smallest |B·y| with |y| = 1). Does not depend on the columns' lengths.
 */
export function parallelism(A) {
  const n = A[0].length;
  const len = Array.from({ length: n }, (_, j) => ref.norm2(colOf(A, j)));
  const s = singularValues(A.map((row) => row.map((v, j) => v / len[j])));
  return 1 / s[s.length - 1];
}

/** Least-squares solution in float64 (Gram–Schmidt twice, then back-substitution). */
export function leastSquares(A, b) {
  const m = A.length, n = A[0].length;
  const Q = A.map((row) => row.slice()), R = ref.zeros(n, n);
  for (let k = 0; k < n; k++) {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < k; i++) {
        let d = 0; for (let t = 0; t < m; t++) d += Q[t][i] * Q[t][k];
        R[i][k] += d; for (let t = 0; t < m; t++) Q[t][k] -= d * Q[t][i];
      }
    }
    let s = 0; for (let t = 0; t < m; t++) s += Q[t][k] ** 2;
    R[k][k] = Math.sqrt(s); for (let t = 0; t < m; t++) Q[t][k] /= R[k][k];
  }
  const z = Array.from({ length: n }, (_, j) => { let d = 0; for (let t = 0; t < m; t++) d += Q[t][j] * b[t]; return d; });
  // one refinement step against the residual, for full float64 accuracy
  const x = ref.solveUpper(R, z);
  const res = ref.residual(A, x, b);
  const dz = Array.from({ length: n }, (_, j) => { let d = 0; for (let t = 0; t < m; t++) d += Q[t][j] * res[t]; return d; });
  return ref.add(x, ref.solveUpper(R, dz));
}

// ----------------------------------------------------------------------------- sources

export const SRC = {
  survey: `for j = 1 to n
  for k = 1 to n
    G[j,k] = dot(A[:,j], A[:,k])
  z[j] = dot(A[:,j], b)
gsolve(G, z, x)
`,
  squareup: `for k = 1 to n
  Q[:,k] = A[:,k]
  for i = 1 to k-1
    R[i,k] = dot(Q[:,i], A[:,k])
    Q[:,k] = Q[:,k] - R[i,k] * Q[:,i]
  R[k,k] = sqrt(dot(Q[:,k], Q[:,k]))
  Q[:,k] = Q[:,k] / R[k,k]
`,
  orthonorm: `for k = 1 to n
  Q[:,k] = A[:,k]
  for i = 1 to k-1
    R[i,k] = dot(Q[:,i], Q[:,k])
    Q[:,k] = Q[:,k] - R[i,k] * Q[:,i]
  R[k,k] = sqrt(dot(Q[:,k], Q[:,k]))
  Q[:,k] = Q[:,k] / R[k,k]
`,
  curve: `for i = 1 to m
  A[i,1] = 1
  for j = 2 to n
    A[i,j] = A[i,j-1] * t[i]
orthonorm(A, Q, R)
w = y
for j = 1 to n
  z[j] = dot(Q[:,j], w)
  w = w - z[j] * Q[:,j]
for i = n downto 1
  d = z[i]
  for j = i+1 to n
    d = d - R[i,j] * c[j]
  c[i] = d / R[i,i]
`,
  mirror: `s = sqrt(dot(x, x))
alpha = -sign(x[1]) * s
v[1:n] = x[1:n]
v[1] = x[1] - alpha
beta = 2 / dot(v, v)
`,
};

/** Gram–Schmidt with the whole removal done twice (a sound alternative in 4.2 and 4.3). */
const TWICE = `for k = 1 to n
  Q[:,k] = A[:,k]
  for i = 1 to k
    R[i,k] = 0
  for pass = 1 to 2
    for i = 1 to k-1
      d = dot(Q[:,i], Q[:,k])
      R[i,k] = R[i,k] + d
      Q[:,k] = Q[:,k] - d * Q[:,i]
  R[k,k] = sqrt(dot(Q[:,k], Q[:,k]))
  Q[:,k] = Q[:,k] / R[k,k]
`;

// ----------------------------------------------------------------------------- 4.1 SURVEY

const SURVEY_TOL = 1e-3;
const SURVEY_APART = 8;

function surveyCheck(test, mem, info) {
  const { A, b } = info.loaded, x = mem.x;
  const r = ref.residual(A, x, b);
  const scale = fro(A) * ref.norm2(b);
  let worst = 0;
  for (let j = 0; j < A[0].length; j++) worst = Math.max(worst, Math.abs(ref.dot(colOf(A, j), r)));
  return verdict(worst / scale, SURVEY_TOL, 'worst |A[:,j]·(b − Ax)| / (|A|·|b|)');
}

function surveyDeck(rng, name, m, n, kappa) {
  for (;;) {
    const sig = Array.from({ length: n }, (_, i) => kappa ** (-i / Math.max(1, n - 1)));
    const A = withSpectrum(rng, m, n, sig.map((s) => s * rng.uniform(5, 40)));
    if (apartness(A) > SURVEY_APART) continue;
    const xt = Array.from({ length: n }, () => rng.uniform(-5, 5));
    const Ax = ref.matvec(A, xt);
    const spread = ref.norm2(Ax) / Math.sqrt(m) * rng.uniform(0.01, 0.2);
    const b = Ax.map((v) => { const w = r6(v + spread * rng.normal()); return Math.abs(w) < 1e-3 ? 0 : w; });
    if (b.some((w) => Math.abs(w) > 100)) continue;
    return { name, dims: { m, n }, inputs: { A, b } };
  }
}

export const survey = {
  id: 'survey', chapter: 4, order: 1, title: 'SURVEY',
  brief: card({
    from: 'County Surveyor, triangulation office',
    body: `<p>A careful surveyor always takes more observations than there are unknowns, and
they never quite agree. Each row of <code>A</code> and <code>b</code> is one observation,
A[i,1]x[1] + &hellip; + A[i,n]x[n] = b[i], true only up to a small misfit. We want the
<code>x</code> that makes the sum of the squares of the misfits as small as it can be.</p>
<p>Our own test of the best answer: the column of misfits b &minus; A&middot;x shows no trend
along any column of A. Multiply it term by term against a column of A and add up, and you get
nothing.</p>`,
    given: `<code>A</code>, <code>m</code> rows by <code>n</code> columns with n &lt; m &le; 12 and
n &le; 5, not all zero; its columns well apart: |A&middot;y| &ge; |A|&middot;|y| / ${SURVEY_APART} for every column y
of n figures. <code>b</code>, a column of <code>m</code> figures, not all zero. Every figure zero
or between 10<sup>&minus;3</sup> and 100 in size. Here and throughout, |M| is the square
root of the sum of the squares of all the entries of M.`,
    ret: `<code>x</code>, the <code>n</code> unknowns. A spare table <code>G</code> (n by n) and
column <code>z</code> (n) are yours to use.`,
    accept: `for every column j, |A[:,j]&middot;(b &minus; A&middot;x)| &le; ${SURVEY_TOL} &times;
|A| &times; |b|, computed from the A and b loaded and the x returned.`,
    note: `Library available: <code>gsolve</code>. Filed in the library as
<code>survey(A, b, x, G, z)</code>.`,
  }),
  hints: [
    `<p>Begin with <em>one length, four readings</em>: one unknown, measured four times, so A is
a column of ones. Which single figure leaves misfits that add up to nothing? You knew the answer
before you joined the Bureau.</p>`,
    `<p>The card's test is a set of n equations, one for each column j:
A[:,j]&middot;(b &minus; A&middot;x) = 0. Write one of them out in full. It is linear in
x[1], &hellip;, x[n]: the coefficient of x[k] is A[:,j]&middot;A[:,k], and the figure on the
right is A[:,j]&middot;b.</p>`,
    `<p>Fill G[j,k] = A[:,j]&middot;A[:,k] and z[j] = A[:,j]&middot;b, and hand G and z to
<code>gsolve</code>. The misfits then stand at right angles (are <em>normal</em>) to every
column of A, which is why Gauss called these the normal equations. G is symmetric; a solver
that used that would do half the work.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['gsolve'], dims: ['m', 'n'],
  routines: [{ name: 'survey', params: [matrix('A', 'in', ['m', 'n']), vector('b', 'in', ['m']), vector('x', 'out'),
    matrix('G', 'scratch'), vector('z', 'scratch')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'one length, four readings', dims: { m: 4, n: 1 }, inputs: { A: [[1], [1], [1], [1]], b: [10.24, 10.41, 10.33, 10.18] } },
      { name: 'a line through five points', dims: { m: 5, n: 2 }, inputs: { A: [[1, 0], [1, 1], [1, 2], [1, 3], [1, 4]], b: [1.1, 2.9, 5.2, 6.8, 9.1] } },
      { name: 'figures left on the sheet', dims: { m: 4, n: 2 }, inputs: { A: [[2, 1], [1, 3], [1, -1], [3, 2]], b: [3, 4, 0.5, 5], x: [9, 9] } },
      { name: 'readings that agree', dims: { m: 4, n: 2 }, inputs: { A: [[1, 2], [3, 1], [2, 2], [1, -1]], b: [5, 5, 6, -1] } },
      { name: 'misfits only', dims: { m: 3, n: 1 }, inputs: { A: [[1], [1], [1]], b: [1, -2, 1] } },
      { name: 'two instruments nearly alike', dims: { m: 12, n: 2 }, inputs: { A: Array.from({ length: 12 }, (_, i) => [1.02, i < 6 ? 1.018 : 0.58]), b: Array.from({ length: 12 }, (_, i) => (i < 6 ? 1 : -1)) } },
      { name: 'one long sight, many short', dims: { m: 12, n: 2 }, inputs: { A: [[1.01, 1.01], ...Array.from({ length: 11 }, () => [0.0384, -0.0384])], b: [0, ...Array(11).fill(1)] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(2, 5), m = rng.int(n + 2, 12);
      decks.push(surveyDeck(rng, `traverse ${k}`, m, n, rng.uniform(2, 12)));
    }
    return decks;
  },
  check: surveyCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 1679, size: 5, error: 0.274 },
  solutions: {
    intended: { sources: { survey: SRC.survey }, expect: 'pass' },
    naive: {
      // solve the first n observations exactly and ignore the rest
      sources: { survey: `for j = 1 to n\n  for k = 1 to n\n    G[j,k] = A[j,k]\n  z[j] = b[j]\ngsolve(G, z, x)\n` },
      expect: 'fail', failsOn: 'one length, four readings',
    },
    'double-length sums': {
      sources: { survey: `for j = 1 to n\n  for k = 1 to n\n    acc = dot(A[:,j], A[:,k])\n    G[j,k] = acc\n  acc = dot(A[:,j], b)\n  z[j] = acc\ngsolve(G, z, x)\n` },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 4.2 SQUARE UP, 4.3 NEARLY PARALLEL

const ORTH_TOL = 0.01;
const FAC_TOL = 1e-4;
const SQUARE_APART = 10;
const PARALLEL_APART = 250;

function qrCheck(test, mem, info) {
  const A = info.loaded.A, Q = mem.Q, R = mem.R;
  const orth = ref.orthogonalityError(Q);
  const fac = fro(ref.matsub(A, ref.matmul(Q, R))) / fro(A);
  return worstOf([[orth, ORTH_TOL, '|QᵀQ − I|'], [fac, FAC_TOL, '|A − QR| / |A|']]);
}

const qrAccept = `|Q<sup>T</sup>Q &minus; I| &le; ${ORTH_TOL} (Q<sup>T</sup>Q is the table of products
Q[:,i]&middot;Q[:,j]; I has 1 on its diagonal and 0 elsewhere) and |A &minus; Q&middot;R| &le;
${FAC_TOL} &times; |A|, from the A loaded and the Q and R returned. |M| is the square root of
the sum of the squares of all the entries of M.`;

const qrParams = () => [matrix('A', 'in', ['m', 'n']), matrix('Q', 'out', ['m', 'n']), matrix('R', 'out', ['n', 'n'], { mask: 'upper' })];

function randomFrameDeck(rng, name, m, n, kappa, apartMax) {
  for (;;) {
    const sig = Array.from({ length: n }, (_, i) => kappa ** (-i / Math.max(1, n - 1)));
    const A = withSpectrum(rng, m, n, sig.map((s) => s * rng.uniform(2, 50)));
    if (parallelism(A) <= apartMax) return { name, dims: { m, n }, inputs: { A } };
  }
}

/** Columns 1, t, t², … at m evenly spaced points from −1 to 1 (the CURVE job's tables). */
export function powersTable(m, n) {
  const t = Array.from({ length: m }, (_, i) => r6(-1 + (2 * i) / (m - 1)));
  return { t, A: t.map((x) => Array.from({ length: n }, (_, j) => r6(x ** j))) };
}

const QR_BYHAND = [[3, 7, 1], [4, 1, 2], [0, 12, 2]];

export const squareUp = {
  id: 'square-up', chapter: 4, order: 2, title: 'SQUARE UP',
  brief: card({
    from: 'Aeronautical Establishment, stress office',
    body: `<p>Our strain gauges are mounted at awkward angles, one column of <code>A</code> for
each gauge direction. For the calculations we want a square frame instead: columns of length 1,
each at right angles to all the others, spanning the same directions.</p>
<p>Build them in order. The first new column is made from the first gauge alone, the second
from the first two gauges, and so on; so that the old columns can be recovered as A = Q&middot;R
with R upper triangular.</p>`,
    given: `<code>A</code>, <code>m</code> rows by <code>n</code> columns, n &le; m &le; 10 and
n &le; 6, its columns well apart: scaled each to length 1, they make a table B with
|B&middot;y| &ge; |y| / ${SQUARE_APART} for every column y of n figures. Every figure zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in
size.`,
    ret: `<code>Q</code> (m by n) with columns of length 1 at right angles, and <code>R</code>
(n by n, only the entries on and above its diagonal exist) with Q&middot;R = A. Both sheets are
reused and may hold old figures on arrival.`,
    accept: qrAccept,
    note: `Filed in the library as <code>squareup(A, Q, R)</code>.`,
  }),
  hints: [
    `<p>Two columns first. The first new column can only point along the first gauge: scale it
to length 1. What must you take away from the second gauge's column to leave something at right
angles to the first?</p>`,
    `<p>The part of a column a that lies along a column q of length 1 is (q&middot;a) q, and
a &minus; (q&middot;a) q is at right angles to q. Take away from each column its parts along every
new column made so far, then scale what is left to length 1. The figures q&middot;a you took away,
and the length you divided by, are the entries of R in that column.</p>`,
    `<p>For k = 1, &hellip;, n: for each i &lt; k, R[i,k] = Q[:,i]&middot;A[:,k]; then
Q[:,k] = A[:,k] &minus; R[1,k]Q[:,1] &minus; &hellip; &minus; R[k&minus;1,k]Q[:,k&minus;1];
R[k,k] = the length of that; and divide Q[:,k] by it. (Gram and Schmidt, around 1900.)</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['m', 'n'],
  routines: [{ name: 'squareup', params: qrParams(), starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'two gauges', dims: { m: 3, n: 2 }, inputs: { A: QR_BYHAND.map((r) => r.slice(0, 2)) } },
      { name: 'three gauges', dims: { m: 3, n: 3 }, inputs: { A: QR_BYHAND } },
      { name: 'one gauge', dims: { m: 4, n: 1 }, inputs: { A: [[2], [-1], [0], [2]] } },
      { name: 'already square', dims: { m: 4, n: 3 }, inputs: { A: [[0, 5, 0], [2, 0, 0], [0, 0, -0.5], [0, 0, 0]] } },
      { name: 'figures left on the sheet', dims: { m: 4, n: 3 }, inputs: { A: [[1, 2, 0], [1, 0, 3], [1, 2, 1], [1, 0, 0]], Q: [[7, 7, 7], [7, 7, 7], [7, 7, 7], [7, 7, 7]], R: [[7, 7, 7], [0, 7, 7], [0, 0, 7]] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(2, 6), m = rng.int(n, 10);
      decks.push(randomFrameDeck(rng, `gauges ${k}`, m, n, rng.uniform(1.5, 5), SQUARE_APART));
    }
    return decks;
  },
  check: qrCheck,
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 2015, size: 7, error: 0.0209 },
  solutions: {
    intended: { sources: { squareup: SRC.squareup }, expect: 'pass' },
    naive: {
      // lengths only: every column scaled to 1, nothing taken away
      sources: { squareup: `for k = 1 to n\n  for i = 1 to k-1\n    R[i,k] = 0\n  R[k,k] = sqrt(dot(A[:,k], A[:,k]))\n  Q[:,k] = A[:,k] / R[k,k]\n` },
      expect: 'fail', failsOn: 'two gauges',
    },
    'takes away only the last': {
      sources: { squareup: `for k = 1 to n\n  Q[:,k] = A[:,k]\n  for i = 1 to k-1\n    R[i,k] = 0\n  if k > 1\n    R[k-1,k] = dot(Q[:,k-1], A[:,k])\n    Q[:,k] = Q[:,k] - R[k-1,k] * Q[:,k-1]\n  R[k,k] = sqrt(dot(Q[:,k], Q[:,k]))\n  Q[:,k] = Q[:,k] / R[k,k]\n` },
      expect: 'fail', failsOn: 'three gauges',
    },
    'measures against the old columns': {
      // takes away multiples of the original columns rather than of the new ones
      sources: { squareup: `for k = 1 to n\n  Q[:,k] = A[:,k]\n  for i = 1 to k-1\n    R[i,k] = dot(A[:,i], A[:,k]) / dot(A[:,i], A[:,i])\n    Q[:,k] = Q[:,k] - R[i,k] * A[:,i]\n  R[k,k] = sqrt(dot(Q[:,k], Q[:,k]))\n  Q[:,k] = Q[:,k] / R[k,k]\n` },
      expect: 'fail', failsOn: 'three gauges',
    },
    'measured on what is left': { sources: { squareup: SRC.orthonorm }, expect: 'pass' },
    'all of it twice': { sources: { squareup: TWICE }, expect: 'pass' },
    'R left uncleared': {
      sources: { squareup: SRC.squareup.replace('    R[i,k] = dot(Q[:,i], A[:,k])\n', '    R[i,k] = R[i,k] + dot(Q[:,i], A[:,k])\n') },
      expect: 'fail', failsOn: 'figures left on the sheet',
    },
  },
};

export const nearlyParallel = {
  id: 'nearly-parallel', chapter: 4, order: 3, title: 'NEARLY PARALLEL',
  brief: card({
    from: 'Aeronautical Establishment, stress office',
    body: `<p>The same work as SQUARE UP, for the new wing. Several of its gauges were mounted
nearly in line with one another, so some columns of <code>A</code> very nearly lie along the
others. They do not lie exactly along them, and the frame must still be square.</p>`,
    given: `<code>A</code>, <code>m</code> rows by <code>n</code> columns, n &le; m &le; 16 and
n &le; 8, its columns independent: scaled each to length 1, they make a table B with
|B&middot;y| &ge; |y| / ${PARALLEL_APART} for every column y of n figures. Every figure zero or between 10<sup>&minus;10</sup> and 10<sup>3</sup> in
size.`,
    ret: `as for SQUARE UP: <code>Q</code> (m by n) with columns of length 1 at right angles, and
upper triangular <code>R</code> with Q&middot;R = A. Both sheets may hold old figures on
arrival.`,
    accept: qrAccept,
    note: `Filed in the library as <code>orthonorm(A, Q, R)</code>, for later cards that need a
square frame for awkward columns.`,
  }),
  hints: [
    `<p>Run <em>three nearly parallel</em> to the end and type <code>dot(Q[:,2], Q[:,3])</code>
on the immediate line. Columns at right angles give 0.</p>`,
    `<p>The third column is nearly all made of the first two. What remains when their parts are
taken away is a small difference of large figures, so the sixth-figure rounding in the parts is
large beside it. And the parts were both measured on the original column, as though q1 and q2
were exactly at right angles, which in six figures they are not. Nothing afterwards corrects
either error.</p>`,
    `<p>Measure each part on what is left, not on the original: take away the part along q1, then
measure the part along q2 on the remainder, and so on. In exact arithmetic this changes nothing;
in six figures each measurement now sees, and removes, what the earlier steps left behind. (This
rearrangement is the modified Gram&ndash;Schmidt process. Doing the whole removal a second time
also works, at twice the price.)</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['m', 'n'],
  routines: [{ name: 'orthonorm', params: qrParams(), starter: '' }],
  tests(rng) {
    const e = 0.0041;
    const decks = [
      { name: 'well apart', dims: { m: 3, n: 3 }, inputs: { A: QR_BYHAND } },
      { name: 'three nearly parallel', dims: { m: 4, n: 3 }, inputs: { A: [[1, 1, 1], [e, 0, 0], [0, e, 0], [0, 0, e]] } },
      { name: 'five nearly parallel', dims: { m: 7, n: 5 }, inputs: { A: [[2, 2, 2, 2, 2], [0.01, 0, 0, 0, 0], [0, 0.01, 0, 0, 0], [0, 0, 0.01, 0, 0], [0, 0, 0, 0.01, 0], [0, 0, 0, 0, 0.01], [1, 1, 1, 1, 1]] } },
      { name: 'figures left on the sheet', dims: { m: 4, n: 2 }, inputs: { A: [[1, 1], [0.005, 0], [0, 0.005], [0, 0]], Q: [[5, 5], [5, 5], [5, 5], [5, 5]], R: [[5, 5], [0, 5]] } },
      { name: 'the curve-fitter\'s columns', dims: { m: 10, n: 8 }, inputs: { A: powersTable(10, 8).A } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(3, 8), m = rng.int(n, 16);
      decks.push(randomFrameDeck(rng, `gauges ${k}`, m, n, 10 ** rng.uniform(1.5, 2.4), PARALLEL_APART));
    }
    return decks;
  },
  check: qrCheck,
  limits: { cyclesPerTest: 5e4 },
  par: { cycles: 6201, size: 7, error: 0.1 },
  solutions: {
    intended: { sources: { orthonorm: SRC.orthonorm }, expect: 'pass' },
    naive: { sources: { orthonorm: SRC.squareup }, expect: 'fail', failsOn: 'three nearly parallel' },
    'all of it twice': { sources: { orthonorm: TWICE }, expect: 'pass' },
    'double-length measures': {
      // the parts measured in the accumulator: the measurement is exact, the trouble is not there
      sources: { orthonorm: SRC.squareup.replace('    R[i,k] = dot(Q[:,i], A[:,k])\n', '    acc = dot(Q[:,i], A[:,k])\n    R[i,k] = acc\n') },
      expect: 'fail', failsOn: 'three nearly parallel',
    },
  },
};

// ----------------------------------------------------------------------------- 4.4 CURVE

const CURVE_TOL = 1e-3;

function curveCheck(test, mem, info) {
  const { t, y } = info.loaded, n = test.dims.n;
  const A = t.map((x) => Array.from({ length: n }, (_, j) => x ** j));
  const cs = leastSquares(A, y);
  return verdict(ref.norm2(ref.sub(mem.c, cs)) / ref.norm2(cs), CURVE_TOL, '|c − best c| / |best c|');
}

function curveDeck(name, m, n, f, noise, rng, extra = {}) {
  const t = Array.from({ length: m }, (_, i) => r6(-1 + (2 * i) / (m - 1)));
  let y = t.map((x) => f(x));
  const big = Math.max(...y.map(Math.abs));
  y = y.map((v) => { const w = r6(v + (rng ? noise * big * rng.uniform(-1, 1) : 0)); return Math.abs(w) < 1e-3 ? 0 : w; });
  return { name, dims: { m, n }, inputs: { t, y, ...extra } };
}

/** How far the best curve misses the worst reading, as a fraction of the largest reading. */
function curveMiss({ dims: { n }, inputs: { t, y } }) {
  const A = t.map((x) => Array.from({ length: n }, (_, j) => x ** j));
  const res = ref.residual(A, leastSquares(A, y), y);
  return Math.max(...res.map(Math.abs)) / Math.max(...y.map(Math.abs));
}

const CURVES = [
  (x) => 20 * Math.exp(x), (x) => 50 * Math.sin(3 * x), (x) => 100 / (1 + 4 * x * x), (x) => 10 - 20 * x + 5 * x ** 3,
  (x) => 300 * Math.log(2 + x), (x) => 8 * Math.cos(2 * x) + x, (x) => 40 * Math.exp(-x * x),
];

export const curve = {
  id: 'curve', chapter: 4, order: 4, title: 'CURVE',
  brief: card({
    from: 'Physical Laboratory, thermometry section',
    body: `<p>Calibration of a platinum resistance thermometer. Readings <code>y</code> were taken
at <code>m</code> evenly spaced settings <code>t</code> across the instrument's range, which we
have scaled to run from &minus;1 to 1. We want the curve</p>
<p class="formula">c[1] + c[2] t + c[3] t<sup>2</sup> + &hellip; + c[n] t<sup>n&minus;1</sup></p>
<p>that makes the sum of the squares of the misfits y[i] &minus; (curve at t[i]) as small as it
can be, and we want its coefficients to go into the printed tables: taken together, to three
figures, in the sense given below.</p>`,
    given: `<code>t</code>, <code>m</code> settings evenly spaced from t[1] = &minus;1 to
t[m] = 1; <code>y</code>, the <code>m</code> readings, not all zero, each zero or between
10<sup>&minus;3</sup> and 10<sup>3</sup> in size; n &le; 8 and n + 2 &le; m &le; 16. The readings
lie close to a curve of the kind wanted: the best one misses no reading by more than 1/100 of the
largest |y[i]|.`,
    ret: `<code>c</code>, the <code>n</code> coefficients. Spare: tables <code>A</code> and
<code>Q</code> (m by n), <code>R</code> and <code>G</code> (n by n), columns <code>w</code> (m)
and <code>z</code> (n).`,
    accept: `|c &minus; c&#770;| &le; ${CURVE_TOL} &times; |c&#770;|, where c&#770; are the
coefficients of the best curve for the t and y loaded, worked out by the Bureau to sixteen
figures.`,
    note: `Library available: <code>survey</code>, <code>orthonorm</code>,
<code>backsolve</code>, <code>gsolve</code>. Filed as <code>curve(t, y, c, A, Q, R, G, w, z)</code>.`,
  }),
  hints: [
    `<p>If you handed the powers of t to <code>survey</code>, step through <em>degree seven</em>
with the drift display on and watch <code>c</code> come out of the solve. The table G is
far touchier than the fit itself: rounding in the sixth figure of G is enough to move the third
figure of c, and sometimes the second. Forming G squares the trouble that is already in A's
columns, which are the curve-fitter's columns from NEARLY PARALLEL.</p>`,
    `<p>Suppose A = Q&middot;R with Q's columns of length 1 at right angles. Lengths along Q do not
change when you multiply by Q, so the misfit y &minus; Q&middot;R&middot;c is shortest when
R&middot;c equals the parts of y along Q's columns, and R is triangular. You have a routine that
makes Q and R without forming G.</p>`,
    `<p>Q from <code>orthonorm</code> is only nearly square on these columns, and if you measure
each part of y on the original y, z[j] = Q[:,j]&middot;y, you are back in NEARLY PARALLEL's
trouble. Treat y as one more column: take away its parts one at a time, measuring each on what is
left. z[1] = Q[:,1]&middot;y, w = y &minus; z[1]Q[:,1], z[2] = Q[:,2]&middot;w, and so on. Then
solve R&middot;c = z, working upwards as in TRIANGLE. What is left in w at the end is the misfit
itself.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['survey', 'orthonorm', 'backsolve', 'gsolve'], dims: ['m', 'n'],
  routines: [{ name: 'curve', params: [vector('t', 'in', ['m']), vector('y', 'in', ['m']), vector('c', 'out'),
    matrix('A', 'scratch', ['m', 'n']), matrix('Q', 'scratch', ['m', 'n']), matrix('R', 'scratch'), matrix('G', 'scratch'),
    vector('w', 'scratch', ['m']), vector('z', 'scratch')], starter: '' }],
  tests(rng) {
    const decks = [
      curveDeck('a straight line', 5, 2, (x) => 100 + 38.5 * x + (x === 0 ? 0.4 : 0), 0, null),
      curveDeck('a parabola', 7, 3, (x) => 12 - 3 * x + 4.5 * x * x, 0.004, rng),
      curveDeck('figures left on the sheet', 6, 3, (x) => 5 + x - 2 * x * x, 0.002, rng, { c: [1, 1, 1] }),
      curveDeck('degree seven', 12, 8, (x) => 20 * Math.exp(x), 0, null),
      curveDeck('degree seven, sixteen readings', 16, 8, (x) => 10 - 20 * x + 5 * x ** 3, 0.001, rng),
    ];
    for (let k = 1; k <= 5; k++) {
      for (;;) {
        const n = rng.int(4, 8), m = rng.int(n + 2, 16);
        const deck = curveDeck(`calibration ${k}`, m, n, rng.choice(CURVES), rng.uniform(0, 0.005), rng);
        if (curveMiss(deck) <= 0.008) { decks.push(deck); break; }
      }
    }
    return decks;
  },
  check: curveCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 17289, size: 14, error: 0.0863 },
  solutions: {
    intended: { sources: { curve: SRC.curve }, expect: 'pass' },
    naive: {
      sources: { curve: `for i = 1 to m\n  A[i,1] = 1\n  for j = 2 to n\n    A[i,j] = A[i,j-1] * t[i]\nsurvey(A, y, c, G, z)\n` },
      expect: 'fail', failsOn: 'degree seven',
    },
    'parts measured on the original': {
      sources: { curve: SRC.curve.replace('w = y\n', '').replace('  z[j] = dot(Q[:,j], w)\n  w = w - z[j] * Q[:,j]\n', '  z[j] = dot(Q[:,j], y)\n') },
      expect: 'fail', failsOn: 'degree seven',
    },
    'normal equations at double length': {
      sources: { curve: `for i = 1 to m\n  A[i,1] = 1\n  for j = 2 to n\n    A[i,j] = A[i,j-1] * t[i]\nfor j = 1 to n\n  for k = 1 to n\n    acc = dot(A[:,j], A[:,k])\n    G[j,k] = acc\n  acc = dot(A[:,j], y)\n  z[j] = acc\ngsolve(G, z, c)\n` },
      expect: 'fail', failsOn: 'degree seven',
    },
  },
};

// ----------------------------------------------------------------------------- 4.5 MIRROR

const MIRROR_TOL = 5e-5;

function mirrorCheck(test, mem, info) {
  const x = info.loaded.x, v = mem.v, { alpha, beta } = mem;
  if (alpha === undefined || beta === undefined) return { ok: false, message: 'alpha and beta must both be given values' };
  const vv = ref.dot(v, v);
  if (!(vv > 0)) return { ok: false, message: 'v is zero: that is no mirror' };
  if (!(Math.abs(v[0]) >= 1e-100 * ref.norm2(v))) return { ok: false, label: '|v[1]| / |v|', message: 'v[1] is too small for the computing room to file this mirror' };
  const nx = ref.norm2(x);
  const vx = ref.dot(v, x);
  const hx = x.map((xi, i) => xi - beta * v[i] * vx - (i === 0 ? alpha : 0));
  const eMirror = Math.abs(beta * vv / 2 - 1);
  const eMap = ref.norm2(hx) / nx;
  return verdict(Math.max(eMirror, eMap), MIRROR_TOL, 'max(|β·(v·v)/2 − 1|, |Hx − αe₁| / |x|)');
}

export const mirror = {
  id: 'mirror', chapter: 4, order: 5, title: 'MIRROR',
  brief: card({
    from: 'Royal Observatory, instrument workshop',
    body: `<p>We are setting heliostats. Each one has a plane mirror that must turn the incoming
ray, direction <code>x</code>, so that it leaves exactly along the first axis of the instrument,
either way along it. We describe a mirror by a vector <code>v</code> at right angles to its face;
it sends any ray y to</p>
<p class="formula">H y = y &minus; &beta; v (v&middot;y),&nbsp;&nbsp; with &beta;&middot;(v&middot;v) = 2.</p>
<p>Several of this season's rays arrive almost along the axis already.</p>`,
    given: `<code>x</code>, a column of <code>n</code> figures (2 &le; n &le; 10), not all zero; each
figure is zero or between 10<sup>&minus;30</sup> and 10<sup>30</sup> in size.`,
    ret: `<code>v</code>, <code>beta</code> and <code>alpha</code> with
H x = (alpha, 0, &hellip;, 0). The computing room files each mirror with v rescaled so that its
first entry is 1, so v[1] must not be too small to divide by: |v[1]| at least 10<sup>&minus;100</sup>
times |v|. Write the whole of <code>v</code>: the sheet is
reused and may hold old figures on arrival.`,
    accept: `|v[1]| &ge; 10<sup>&minus;100</sup>&middot;|v|; |&beta;&middot;(v&middot;v)/2 &minus; 1| &le; ${MIRROR_TOL} and
|H x &minus; (alpha, 0, &hellip;, 0)| &le; ${MIRROR_TOL} &times; |x|, lengths measured
straight (square root of the sum of squares), computed from the x loaded and the v, alpha, beta
returned.`,
    note: `Filed in the library as <code>mirror(x, v, alpha, beta)</code>.`,
  }),
  hints: [
    `<p>Try <em>three, four</em> with pencil first. A mirror keeps lengths, so the ray can only
leave along the axis as (5, 0) or as (&minus;5, 0). The card's formula says H x is x less some
multiple of v; so v must point from x towards where it is sent, along x &minus; (5, 0) or along
x &minus; (&minus;5, 0). Either gives a mirror.</p>`,
    `<p>Now step through <em>nearly along the axis</em> with the drift display on and look at
v[1]. Sending x to the near end of the axis makes v[1] = x[1] &minus; |x|: the difference of two
nearly equal numbers, the SMALL DIFFERENCE trouble again. And v[1] is the figure that sets how far
the mirror is tilted. Compare <em>nearly along, backwards</em>.</p>`,
    `<p>Send x to the far end: alpha = &minus;sign(x[1])&middot;|x|. Then v[1] = x[1] &minus; alpha
adds two figures of the same sign and nothing cancels, even when x lies exactly on the axis. The
other entries of v are those of x, and &beta; = 2/(v&middot;v). (Householder's choice, 1958.)</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n'],
  routines: [{ name: 'mirror', params: [vector('x', 'in'), vector('v', 'out'), scalar('alpha', 'out'), scalar('beta', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'three, four', dims: { n: 2 }, inputs: { x: [3, 4] } },
      { name: 'leaning back', dims: { n: 3 }, inputs: { x: [-2, 1, 2] } },
      { name: 'nearly along the axis', dims: { n: 3 }, inputs: { x: [2, 0.003, 0.004] } },
      { name: 'nearly along, backwards', dims: { n: 3 }, inputs: { x: [-2, 0.003, 0.004] } },
      { name: 'on the axis', dims: { n: 4 }, inputs: { x: [5, 0, 0, 0], v: [0, 0.5, 0, 0] } },
      { name: 'square to the axis', dims: { n: 3 }, inputs: { x: [0, 3, 4] } },
      { name: 'a faint ray', dims: { n: 3 }, inputs: { x: [3e-25, -1.2e-24, 4e-25] } },
      { name: 'a blinding ray', dims: { n: 4 }, inputs: { x: [-2e27, 1e26, 0, 7.5e27] } },
      { name: 'the last of the light', dims: { n: 10 }, inputs: { x: [0.0812, 3e-30, 0, -2.5e-29, 0, 0, 1e-30, 0, 0, 0] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(2, 6);
      decks.push({ name: `ray ${k}`, dims: { n }, inputs: { x: Array.from({ length: n }, () => r6(rng.uniform(-10, 10))) } });
    }
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(2, 6);
      const big = r6(rng.choice([-1, 1]) * rng.uniform(1, 10));
      const x = [big, ...Array.from({ length: n - 1 }, () => r6(big * rng.choice([-1, 1]) * rng.uniform(1e-3, 3e-3)))];
      decks.push({ name: `low sun ${k}`, dims: { n }, inputs: { x } });
    }
    return decks;
  },
  check: mirrorCheck,
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 452, size: 5, error: 0.402 },
  solutions: {
    intended: { sources: { mirror: SRC.mirror }, expect: 'pass' },
    naive: {
      sources: { mirror: `s = sqrt(dot(x, x))\nalpha = s\nv[1:n] = x[1:n]\nv[1] = x[1] - s\nbeta = 2 / dot(v, v)\n` },
      expect: 'fail', failsOn: 'nearly along the axis',
    },
    'always the far end the other way': {
      sources: { mirror: `s = sqrt(dot(x, x))\nalpha = -s\nv[1:n] = x[1:n]\nv[1] = x[1] + s\nbeta = 2 / dot(v, v)\n` },
      expect: 'fail', failsOn: 'nearly along, backwards',
    },
    'short cut on the axis': {
      sources: { mirror: `t = dot(x[2:n], x[2:n])\nif t == 0\n  v[1] = 2 * x[1]\n  alpha = -x[1]\n  beta = 2 / (v[1] * v[1])\n  return\n` + SRC.mirror },
      expect: 'fail', failsOn: 'on the axis',
    },
    'turned across the second axis': {
      // a true mirror, but v[1] = 0 on the axis: MIRRORS could not file it (a composition regression)
      sources: { mirror: `t = dot(x[2:n], x[2:n])\nif t == 0\n  v[:] = 0\n  v[2] = 1\n  beta = 2\n  alpha = x[1]\n  return\n` + SRC.mirror },
      expect: 'fail', failsOn: 'on the axis',
    },
    'turned nearly across the second axis': {
      // v[1] not zero, but too small to file: β·v[1]² would vanish (a composition regression)
      sources: { mirror: `t = dot(x[2:n], x[2:n])\nif t == 0\n  v[:] = 0\n  v[1] = 1e-200\n  v[2] = 1\n  beta = 2\n  alpha = x[1]\n  return\n` + SRC.mirror },
      expect: 'fail', failsOn: 'on the axis',
    },
    'sign by division': {
      sources: { mirror: SRC.mirror.replace('-sign(x[1]) * s', '-(x[1] / abs(x[1])) * s') },
      expect: 'fail', failsOn: 'square to the axis',
    },
    'naive at double length': {
      // the cancelling subtraction done in the 12-digit accumulator: sound, but still no mirror on the axis
      sources: { mirror: `acc = dot(x, x)\nacc = x[1] - sqrt(acc)\nv[1:n] = x[1:n]\nv[1] = acc\nalpha = sqrt(dot(x, x))\nbeta = 2 / dot(v, v)\n` },
      expect: 'fail', failsOn: 'on the axis',
    },
    'double length, axis handled': {
      // a sound alternative: the lost figures are recovered by the accumulator
      sources: { mirror: `acc = dot(x, x)\ns = acc\nacc = x[1] - sqrt(acc)\nv[1:n] = x[1:n]\nv[1] = acc\nalpha = sqrt(s)\nif v[1] == 0\n  v[1] = x[1] + alpha\n  alpha = -alpha\nbeta = 2 / dot(v, v)\n` },
      expect: 'pass',
    },
    // Two mirrors that only just meet the card: every job that calls mirror must still pass with them
    // (the shared composition test pins each). They are why MIRROR's tolerance is 5e-5, not 1e-4.
    'beta a shade small': { sources: { mirror: SRC.mirror.replace('beta = 2 / dot(v, v)', 'beta = 1.99996 / dot(v, v)') }, expect: 'pass' },
    'length by halving': {
      sources: { mirror: SRC.mirror.replace('s = sqrt(dot(x, x))', `g = dot(x, x)
l = abs(x[1])
for i = 2 to n
  l = max(l, abs(x[i]))
h = l * n
while h - l > 0.00004 * l
  z = (h + l) / 2
  if z * z > g
    h = z
  else
    l = z
s = h`) },
      expect: 'pass',
    },
    'near end without cancelling': {
      // v[1] = x1 - |x| rewritten as -(x2^2 + ... + xn^2) / (x1 + |x|) when x1 > 0 (Parlett)
      sources: { mirror: `t = dot(x[2:n], x[2:n])
s = sqrt(x[1] * x[1] + t)
v[1:n] = x[1:n]
if x[1] <= 0
  alpha = s
  v[1] = x[1] - s
else if t == 0
  alpha = -s
  v[1] = x[1] + s
else
  alpha = s
  v[1] = -t / (x[1] + s)
beta = 2 / dot(v, v)
` },
      expect: 'pass',
    },
  },
};


// ----------------------------------------------------------------------------- 4.6 MIRRORS

const MIRRORS_TOL = 4e-4;
const MIRRORS_APART = 100;

/** The mirrors stored in A's lower part and beta, as the card defines them (float64). */
function storedMirrors(Aret, beta) {
  const m = Aret.length, n = Aret[0].length;
  return Array.from({ length: n }, (_, j) => ({
    u: Array.from({ length: m }, (_, i) => (i < j ? 0 : i === j ? 1 : Aret[i][j])),
    beta: beta[j],
  }));
}

/** y ← H y for the mirror {u, beta}, in place. */
function applyMirror({ u, beta }, y) {
  const d = beta * ref.dot(u, y);
  for (let i = 0; i < y.length; i++) y[i] -= d * u[i];
}

function mirrorsCheck(test, mem, info) {
  const A0 = info.loaded.A, b0 = info.loaded.b, Aret = mem.A;
  const m = A0.length, n = A0[0].length;
  const Hs = storedMirrors(Aret, mem.beta);
  // Q = H1 H2 … Hn, column by column: Q e_i = H1(H2(…Hn e_i))
  const Q = ref.zeros(m, m);
  for (let i = 0; i < m; i++) {
    const y = ref.zeros(m); y[i] = 1;
    for (let j = n - 1; j >= 0; j--) applyMirror(Hs[j], y);
    for (let r = 0; r < m; r++) Q[r][i] = y[r];
  }
  const R = Aret.map((row, i) => row.map((v, j) => (j >= i ? v : 0)));
  const orth = ref.orthogonalityError(Q);
  const fac = fro(ref.matsub(A0, ref.matmul(Q, R))) / fro(A0);
  const qtb = b0.slice(); for (let j = 0; j < n; j++) applyMirror(Hs[j], qtb);
  const nb = ref.norm2(b0);
  const eb = ref.norm2(ref.sub(mem.b, qtb));
  const parts = [[orth, MIRRORS_TOL, '|QᵀQ − I|'], [fac, MIRRORS_TOL, '|A − QR| / |A|']];
  if (nb === 0) { if (eb !== 0) return { ok: false, label: '|b − Qᵀb|', message: 'b was all zero, so Qᵀb is all zero' }; } else parts.push([eb / nb, MIRRORS_TOL, '|b returned − Qᵀb| / |b|']);
  return worstOf(parts);
}

SRC.mirrors = `for j = 1 to n
  mirror(A[j:m, j], v[j:m], alpha, bj)
  for k = j+1 to n
    d = bj * dot(v[j:m], A[j:m, k])
    A[j:m, k] = A[j:m, k] - d * v[j:m]
  d = bj * dot(v[j:m], b[j:m])
  b[j:m] = b[j:m] - d * v[j:m]
  A[j, j] = alpha
  A[j+1:m, j] = v[j+1:m] / v[j]
  beta[j] = bj * v[j] * v[j]
`;

function mirrorsDeck(rng, name, m, n) {
  for (;;) {
    const kappa = 10 ** rng.uniform(0.3, 1.6);
    const sig = Array.from({ length: n }, (_, i) => kappa ** (-i / Math.max(1, n - 1)));
    const A = withSpectrum(rng, m, n, sig.map((s) => s * rng.uniform(5, 200)));
    if (parallelism(A) > MIRRORS_APART) continue;
    const b = Array.from({ length: m }, () => r6(rng.uniform(-50, 50)));
    return { name, dims: { m, n }, inputs: { A, b } };
  }
}

export const mirrors = {
  id: 'mirrors', chapter: 4, order: 6, title: 'TRIANGLE BY MIRRORS',
  brief: card({
    from: 'Royal Observatory, computing room',
    body: `<p>Our reductions need tables brought to upper triangular form R by a succession of
<code>n</code> plane mirrors of the workshop's kind, H&nbsp;y = y &minus; &beta;&nbsp;u&nbsp;(u&middot;y):
first H<sub>1</sub>, then H<sub>2</sub>, and so on, so that
H<sub>n</sub>&middot;&hellip;&middot;H<sub>2</sub>&middot;H<sub>1</sub>&middot;A = R. Mirror j must
leave the first j &minus; 1 rows alone, so its vector u<sub>j</sub> has zeros above row j. Where
a column needs no mirror, H<sub>j</sub> may be the identity, written as &beta; = 0.</p>
<p>We have no room for a second table, so return everything in <code>A</code>'s own sheet: R on
and above the diagonal; below the diagonal in column j, the rest of u<sub>j</sub>, written to
the scale at which its j-th entry is exactly 1 (that 1 is understood and not written); and the
mirror's &beta; in beta[j]. Send <code>b</code> through the same mirrors in the same order, and
return the result in <code>b</code>.</p>`,
    given: `<code>A</code>, <code>m</code> rows by <code>n</code> columns, n &lt; m &le; 10 and
n &le; 6, its columns well apart: scaled each to length 1, they make a table B with
|B&middot;y| &ge; |y| / ${MIRRORS_APART} for every y. <code>b</code>, a column of <code>m</code>
figures. Every figure zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size.
<code>beta</code> and the spare column <code>v</code> (m) may hold old figures on arrival.`,
    ret: `in <code>A</code>, R and the mirrors as above; in <code>beta</code>, the n figures
&beta;; in <code>b</code>, H<sub>n</sub>&middot;&hellip;&middot;H<sub>1</sub>&middot;b.`,
    accept: `The Bureau rebuilds the mirrors from what you return and forms
Q = H<sub>1</sub>&middot;H<sub>2</sub>&middot;&hellip;&middot;H<sub>n</sub> (m by m). Then
|Q<sup>T</sup>Q &minus; I| &le; ${MIRRORS_TOL}, |A &minus; Q&middot;R| &le; ${MIRRORS_TOL} &times; |A|
and |b returned &minus; Q<sup>T</sup>b| &le; ${MIRRORS_TOL} &times; |b| (exactly 0 if b is all
zero), for the A and b loaded, where R is the part of the returned sheet on and above the
diagonal.`,
    note: `Library available: <code>mirror</code>. Filed as <code>mirrors(A, beta, b, v)</code>.`,
  }),
  hints: [
    `<p>Do <em>by hand, two columns</em> in pencil. The first mirror has to send A's first column
to (alpha, 0, 0): that is exactly the workshop's MIRROR job. Then every other column, and
<code>b</code>, must go through the same mirror. What is left to do is the same problem one row
and one column smaller.</p>`,
    `<p>Nobody needs the m by m table H. H&nbsp;y = y &minus; &beta;&nbsp;u&nbsp;(u&middot;y) costs
one product u&middot;y and one subtraction of a multiple of u, and u is zero above row j, so only
rows j to m of each column change. Handed rows j to m of column j, and rows j to m of the spare
column v to write in, <code>mirror</code> gives you mirror j.</p>`,
    `<p>A mirror is set by the direction of its vector, not its length: if u is multiplied by
any figure &lambda;, the same mirror needs &beta; divided by &lambda;<sup>2</sup>. So divide
<code>mirror</code>'s v by its first entry, which MIRROR's card promises is not too small (with
the far-end choice it is never small at all), and multiply its &beta; by v[1]<sup>2</sup>. Put alpha on the diagonal, the
scaled tail below it, and the scaled &beta; in beta[j]. Use the mirror on the remaining columns and
on b before you overwrite column j.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['mirror'], dims: ['m', 'n'],
  routines: [{ name: 'mirrors', params: [matrix('A', 'inout', ['m', 'n']), vector('beta', 'out'), vector('b', 'inout', ['m']), vector('v', 'scratch', ['m'])], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'by hand, two columns', dims: { m: 3, n: 2 }, inputs: { A: [[3, 1], [4, 2], [0, 5]], b: [1, 1, 1] } },
      { name: 'already triangular', dims: { m: 4, n: 3 }, inputs: { A: [[2, 1, -1], [0, -3, 2], [0, 0, 4], [0, 0, 0]], b: [1, 2, 3, 4] } },
      { name: 'figures left on the sheet', dims: { m: 4, n: 2 }, inputs: { A: [[1, 2], [1, 0], [1, 2], [1, 0]], b: [3, 1, 3, 1], beta: [9, 9], v: [9, 9, 9, 9] } },
      { name: 'nothing owed', dims: { m: 4, n: 2 }, inputs: { A: [[2, -1], [1, 3], [-2, 1], [1, 1]], b: [0, 0, 0, 0] } },
      { name: 'lands on the axis', dims: { m: 4, n: 3 }, inputs: { A: [[1, 1, 0], [1, 1, 2], [1, -1, 1], [1, -1, 0]], b: [2, 4, 1, -1] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(2, 6), m = rng.int(n + 1, 10);
      decks.push(mirrorsDeck(rng, `plate ${k}`, m, n));
    }
    return decks;
  },
  check: mirrorsCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 2624, size: 10, error: 0.131 },
  solutions: {
    intended: { sources: { mirrors: SRC.mirrors }, expect: 'pass' },
    naive: {
      // mirror's v stored as it comes, without rescaling to a leading 1
      sources: { mirrors: SRC.mirrors.replace('  A[j+1:m, j] = v[j+1:m] / v[j]\n  beta[j] = bj * v[j] * v[j]\n', '  A[j+1:m, j] = v[j+1:m]\n  beta[j] = bj\n') },
      expect: 'fail', failsOn: 'by hand, two columns',
    },
    'first column only': {
      sources: { mirrors: SRC.mirrors.replace('  for k = j+1 to n\n    d = bj * dot(v[j:m], A[j:m, k])\n    A[j:m, k] = A[j:m, k] - d * v[j:m]\n', '') },
      expect: 'fail', failsOn: 'by hand, two columns',
    },
    'b left alone': {
      sources: { mirrors: SRC.mirrors.replace('  d = bj * dot(v[j:m], b[j:m])\n  b[j:m] = b[j:m] - d * v[j:m]\n', '') },
      expect: 'fail', failsOn: 'by hand, two columns',
    },
    'b through the stored mirror, unscaled': {
      // a correct factorisation, but b sent through the rescaled vector with the unscaled beta
      sources: { mirrors: `for j = 1 to n
  mirror(A[j:m, j], v[j:m], alpha, bj)
  for k = j+1 to n
    d = bj * dot(v[j:m], A[j:m, k])
    A[j:m, k] = A[j:m, k] - d * v[j:m]
  A[j, j] = alpha
  A[j+1:m, j] = v[j+1:m] / v[j]
  beta[j] = bj * v[j] * v[j]
  d = bj * (b[j] + dot(A[j+1:m, j], b[j+1:m]))
  b[j] = b[j] - d
  b[j+1:m] = b[j+1:m] - d * A[j+1:m, j]
` },
      expect: 'fail', failsOn: 'by hand, two columns',
    },
    'b through the stored mirror': {
      sources: { mirrors: `for j = 1 to n
  mirror(A[j:m, j], v[j:m], alpha, bj)
  for k = j+1 to n
    d = bj * dot(v[j:m], A[j:m, k])
    A[j:m, k] = A[j:m, k] - d * v[j:m]
  A[j, j] = alpha
  A[j+1:m, j] = v[j+1:m] / v[j]
  beta[j] = bj * v[j] * v[j]
  d = beta[j] * (b[j] + dot(A[j+1:m, j], b[j+1:m]))
  b[j] = b[j] - d
  b[j+1:m] = b[j+1:m] - d * A[j+1:m, j]
` },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 4.7 TURN

const TURN_TOL = 1e-4;

/** max over j of |got − want| / (|x_j| + |y_j|); a place where both are zero must come out 0. */
function rowsError(got, want, x, y) {
  let worst = 0;
  for (let j = 0; j < got.length; j++) {
    const scale = Math.abs(x[j]) + Math.abs(y[j]);
    const d = Math.abs(got[j] - want[j]);
    const e = scale === 0 ? (d === 0 ? 0 : Infinity) : d / scale;
    if (!(e <= worst)) worst = Number.isNaN(e) ? Infinity : e;
  }
  return worst;
}

function turnCheck(test, mem, info) {
  const { c, s } = mem;
  if (c === undefined || s === undefined) return { ok: false, message: 'c and s must both be given values' };
  const L = info.loaded, k = test.inputs.k - 1;
  const a = L.x[k], b = L.y[k];
  const turned = (x, y) => [x.map((v, j) => c * v + s * y[j]), x.map((v, j) => -s * v + c * y[j])];
  const [x1, y1] = turned(L.x, L.y), [u1, w1] = turned(L.u, L.w);
  const h = Math.hypot(a, b);
  const zeroed = h === 0 ? 0 : Math.abs(-s * (a / h) + c * (b / h));
  return worstOf([
    [Math.abs(c * c + s * s - 1), TURN_TOL, '|c² + s² − 1|'],
    [zeroed, TURN_TOL, '|−s·x[k] + c·y[k]| / |(x[k], y[k])|'],
    [Math.max(rowsError(mem.x, x1, L.x, L.y), rowsError(mem.y, y1, L.x, L.y)), TURN_TOL, 'worst figure of x, y against the turn'],
    [Math.max(rowsError(mem.u, u1, L.u, L.w), rowsError(mem.w, w1, L.u, L.w)), TURN_TOL, 'worst figure of u, w against the turn'],
  ]);
}

SRC.turn = `a = x[k]
b = y[k]
if b == 0
  c = 1
  s = 0
else if abs(b) > abs(a)
  t = a / b
  s = 1 / sqrt(1 + t * t)
  c = t * s
else
  t = b / a
  c = 1 / sqrt(1 + t * t)
  s = t * c
rotate(x, y, c, s)
`;
SRC.rotate = `for j = 1 to n
  t = x[j]
  x[j] = c * t + s * y[j]
  y[j] = c * y[j] - s * t
`;

function turnDeck(name, x, y, k, u, w) { return { name, dims: { n: x.length }, inputs: { x, y, k, u, w } }; }

export const turn = {
  id: 'turn', chapter: 4, order: 7, title: 'TURN',
  brief: card({
    from: 'Royal Observatory, computing room',
    body: `<p>Another way of making zeros. A turn of the plane through an angle, applied to a pair
of rows x and y figure by figure, sends them to</p>
<p class="formula">x[j] &larr; c&middot;x[j] + s&middot;y[j],&nbsp;&nbsp; y[j] &larr; &minus;s&middot;x[j] + c&middot;y[j],&nbsp;&nbsp; with c<sup>2</sup> + s<sup>2</sup> = 1.</p>
<p>Two routines, please. <code>turn</code> chooses the turn that makes y[k] zero and applies it to
x and y. <code>rotate</code> applies a given turn to any other pair of rows; we will use it to
send the pair <code>u</code>, <code>w</code> through the turn just chosen. Our figures run from
the very large to the very small.</p>`,
    given: `rows <code>x</code>, <code>y</code>, <code>u</code>, <code>w</code> of
<code>n</code> figures (1 &le; n &le; 12) and a place <code>k</code> (1 &le; k &le; n). Every figure
zero or between 10<sup>&minus;200</sup> and 10<sup>200</sup> in size. <code>turn(x, y, k, c, s)</code>
is run first; then <code>rotate(u, w, c, s)</code> with the c and s it returned.`,
    ret: `from <code>turn</code>: c and s, and x, y turned; from <code>rotate</code>: u, w
turned.`,
    accept: `|c<sup>2</sup> + s<sup>2</sup> &minus; 1| &le; ${TURN_TOL};
|&minus;s&middot;x[k] + c&middot;y[k]| &le; ${TURN_TOL} &times; |(x[k], y[k])|; and every figure
of the four turned rows within ${TURN_TOL} &times; (|x[j]| + |y[j]|) of its value worked out in
long hand from the c and s returned (likewise u, w), all for the rows loaded.`,
    note: `Filed in the library as <code>turn(x, y, k, c, s)</code> and
<code>rotate(x, y, c, s)</code>.`,
  }),
  hints: [
    `<p>Draw the pair (x[k], y[k]) as a point in the plane. The turn sends it to
(c&middot;x[k] + s&middot;y[k], &minus;s&middot;x[k] + c&middot;y[k]); the second figure is zero when
(c, s) points the same way as (x[k], y[k]). In <em>three, four</em>, c = 0.6 and s = 0.8. When you
turn the rows, check that x[j] is still the old one when you make the new y[j].</p>`,
    `<p>If the machine stopped on <em>astronomical</em> or <em>microscopic</em>, look at what
x[k]&middot;x[k] came to. The Mark III's figures stop at 10<sup>300</sup> and vanish below
10<sup>&minus;300</sup>, yet the length of (x[k], y[k]) is a perfectly ordinary figure in either
deck. Divide before you multiply.</p>`,
    `<p>If |x[k]| &ge; |y[k]|: t = y[k]/x[k], c = 1/&radic;(1 + t<sup>2</sup>), s = t&middot;c;
otherwise the same with the roles of the two exchanged. t is never larger than 1, so nothing
overflows, and a t too small to square only means the turn lies almost along one of the two
axes. When
x[k] = y[k] = 0 any turn will do: c = 1, s = 0. (These are Givens rotations.)</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n'],
  routines: [
    { name: 'turn', params: [vector('x', 'inout'), vector('y', 'inout'), scalar('k', 'in', 'int'), scalar('c', 'out'), scalar('s', 'out')], starter: '' },
    { name: 'rotate', params: [vector('x', 'inout'), vector('y', 'inout'), scalar('c', 'in'), scalar('s', 'in')], starter: '' },
  ],
  memory: [vector('x', 'inout'), vector('y', 'inout'), vector('u', 'inout'), vector('w', 'inout'), scalar('k', 'in', 'int'), scalar('c', 'inout'), scalar('s', 'inout')],
  *driver(ctx) {
    yield* ctx.call('turn');
    yield* ctx.call('rotate', { x: 'u', y: 'w' });
  },
  tests(rng) {
    const decks = [
      turnDeck('three, four', [3, 1, 2], [4, 2, -1], 1, [1, 0, 2], [0, 1, 2]),
      turnDeck('second place', [1, -5, 2, 0], [2, 12, 1, 3], 2, [1, 1, 1, 1], [2, -2, 2, -2]),
      turnDeck('already level', [2, 7], [5, 0], 2, [1, 2], [3, 4]),
      turnDeck('nothing to turn', [0, 4, 1], [0, 3, 2], 1, [1, 1, 0], [0, 1, 1]),
      turnDeck('upright', [0, 1, 2], [-3, 4, 5], 1, [1, 2, 3], [4, 5, 6]),
      turnDeck('astronomical', [3e199, 1e198, -2e199], [4e199, 5e197, 1e199], 1, [1e199, 2e199, 0], [-3e198, 0, 4e199]),
      turnDeck('microscopic', [6e-200, 2e-199, 0], [-8e-200, 1e-199, 5e-200], 1, [2e-199, 0, 1e-199], [1e-199, 3e-199, 0]),
      turnDeck('one figure', [-7], [24], 1, [1], [2]),
      turnDeck('a long pair', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1], 12, [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0], [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]),
      turnDeck('a giant and a dwarf', [1e150, 2, 3e-150], [-3e-150, 5, 7e150], 3, [1, 1e100, 1e-100], [2e-100, 3, 4e100]),
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(2, 8);
      const e = rng.int(-150, 150);
      const fig = () => r6(rng.uniform(-9.99, 9.99) * 10 ** (e + rng.int(-3, 3)));
      const row = () => Array.from({ length: n }, fig);
      decks.push(turnDeck(`pair ${k}`, row(), row(), rng.int(1, n), row(), row()));
    }
    return decks;
  },
  check: turnCheck,
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 902, size: 17, error: 0.125 },
  solutions: {
    intended: { sources: { turn: SRC.turn, rotate: SRC.rotate }, expect: 'pass' },
    naive: {
      sources: { turn: `r = sqrt(x[k] * x[k] + y[k] * y[k])\nc = x[k] / r\ns = y[k] / r\nrotate(x, y, c, s)\n`, rotate: SRC.rotate },
      expect: 'fail', failsOn: 'astronomical',
    },
    'turned in place': {
      sources: { turn: SRC.turn, rotate: `x[1:n] = c * x[1:n] + s * y[1:n]\ny[1:n] = c * y[1:n] - s * x[1:n]\n` },
      expect: 'fail', failsOn: 'three, four',
    },
    'guarded for nothing to turn': {
      sources: { turn: `r = sqrt(x[k] * x[k] + y[k] * y[k])\nif r == 0\n  c = 1\n  s = 0\nelse\n  c = x[k] / r\n  s = y[k] / r\nrotate(x, y, c, s)\n`, rotate: SRC.rotate },
      expect: 'fail', failsOn: 'microscopic',
    },
    'divided by the larger, unguarded': {
      sources: { turn: SRC.turn.replace('if b == 0\n  c = 1\n  s = 0\nelse if abs(b) > abs(a)', 'if abs(b) > abs(a)'), rotate: SRC.rotate },
      expect: 'fail', failsOn: 'nothing to turn',
    },
    'scaled by the sum': {
      sources: { turn: `h = abs(x[k]) + abs(y[k])\nif h == 0\n  c = 1\n  s = 0\nelse\n  a = x[k] / h\n  b = y[k] / h\n  r = sqrt(a * a + b * b)\n  c = a / r\n  s = b / r\nrotate(x, y, c, s)\n`, rotate: SRC.rotate },
      expect: 'pass',
    },
    'vector unit with a spare figure each': {
      sources: { turn: SRC.turn, rotate: `for j = 1 to n\n  t = x[j]\n  x[j] = c * x[j] + s * y[j]\n  y[j] = c * y[j] - s * t\n` },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 4.8 ★ STAIRCASE

const STAIR_TOL = 1e-4;
const stairCap = (n) => 20 * n * n + 60;

function staircaseCheck(test, mem, info) {
  const H0 = info.loaded.H, Q = mem.Q;
  const R = mem.H.map((row, i) => row.map((v, j) => (j >= i ? v : 0)));
  const nH = fro(H0), miss = fro(ref.matsub(H0, ref.matmul(Q, R)));
  if (nH === 0 && miss !== 0) return { ok: false, label: '|H − QR|', message: 'H was all zero, so Q·R must be all zero' };
  return worstOf([
    [ref.orthogonalityError(Q), STAIR_TOL, '|QᵀQ − I|'],
    [nH === 0 ? 0 : miss / nH, STAIR_TOL, '|H − QR| / |H|'],
  ]);
}

SRC.staircase = `for i = 1 to n
  Q[i, :] = 0
  Q[i, i] = 1
for k = 1 to n-1
  turn(H[k, k:n], H[k+1, k:n], 1, c, s)
  rotate(Q[1:k+1, k], Q[1:k+1, k+1], c, s)
`;

function stairDeck(rng, name, n) {
  const H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (j >= i - 1 ? r6(rng.uniform(-9.99, 9.99)) : 0)));
  return { name, dims: { n }, inputs: { H }, cycleCap: stairCap(n) };
}

/** The control: a general triangularisation by turns, every entry below the diagonal, Q built as it goes. */
const ALL_BELOW = `for i = 1 to n
  Q[i, 1:n] = 0
  Q[i, i] = 1
for k = 1 to n-1
  for i = k+1 to n
    turn(H[k, k:n], H[i, k:n], 1, c, s)
    rotate(Q[:, k], Q[:, i], c, s)
`;

export const staircase = {
  id: 'staircase', chapter: 4, order: 8, title: 'STAIRCASE', optional: true,
  brief: card({
    from: 'Royal Observatory, computing room',
    body: `<p>Tables of a special shape: nothing below the diagonal except the one line just
below it, so that the figures come down the left like a staircase. We want each written as
H = Q&middot;R, Q with columns of length 1 at right angles and R upper triangular, as in SQUARE UP
but square.</p>
<p>They come in long runs, and the machine time allowed for each table is
20n<sup>2</sup> + 60 cycles.</p>`,
    given: `<code>H</code>, <code>n</code> by <code>n</code> (2 &le; n &le; 12), with
H[i,j] = 0 whenever i &gt; j + 1; every figure zero or between 10<sup>&minus;3</sup> and
10<sup>3</sup> in size. <code>Q</code> may hold old figures on arrival.`,
    ret: `R in <code>H</code>, on and above the diagonal (what you leave below it is ignored);
<code>Q</code>, n by n.`,
    accept: `|Q<sup>T</sup>Q &minus; I| &le; ${STAIR_TOL} and |H &minus; Q&middot;R| &le;
${STAIR_TOL} &times; |H| for the H loaded; and no table takes more than 20n<sup>2</sup> + 60
cycles.`,
    note: `Library available: <code>turn</code>, <code>rotate</code>. Filed as
<code>staircase(H, Q)</code>.`,
  }),
  hints: [
    `<p>Count the figures below the diagonal that must become zero. Then count what a general
method spends on each one.</p>`,
    `<p>Turning rows k and k + 1 so that H[k+1,k] becomes zero does it in one turn per column, and
the part of those rows left of column k is zero already and stays zero: hand <code>turn</code>
only H[k, k:n] and H[k+1, k:n], with the place 1.</p>`,
    `<p>Q is the product of the turns taken backwards, Q = G<sub>1</sub><sup>T</sup>&middot;&hellip;&middot;G<sub>n&minus;1</sub><sup>T</sup>.
Start Q as the unit table and, after turn k, apply the same turn to columns k and k + 1 of Q
with <code>rotate</code>. Before that turn only rows 1 to k + 1 of those columns can be other
than zero.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['turn', 'rotate'], dims: ['n'],
  routines: [{ name: 'staircase', params: [matrix('H', 'inout'), matrix('Q', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'three steps', dims: { n: 3 }, inputs: { H: [[3, 1, 2], [4, 2, -1], [0, 5, 1]] }, cycleCap: stairCap(3) },
      { name: 'already flat', dims: { n: 3 }, inputs: { H: [[2, 1, 1], [0, 3, 1], [0, 0, 4]] }, cycleCap: stairCap(3) },
      { name: 'a hole in the diagonal', dims: { n: 4 }, inputs: { H: [[0, 1, 2, 3], [2, 1, 0, 1], [0, 3, 0, 2], [0, 0, 1, 1]] }, cycleCap: stairCap(4) },
      { name: 'figures left on the sheet', dims: { n: 3 }, inputs: { H: [[1, 2, 3], [1, 2, 3], [0, 1, 2]], Q: [[7, 7, 7], [7, 7, 7], [7, 7, 7]] }, cycleCap: stairCap(3) },
      { name: 'a blank table', dims: { n: 3 }, inputs: { H: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Q: [[7, 7, 7], [7, 7, 7], [7, 7, 7]] }, cycleCap: stairCap(3) },
    ];
    for (let k = 1; k <= 4; k++) decks.push(stairDeck(rng, `run ${k}`, k === 1 ? 12 : rng.int(5, 12)));
    return decks;
  },
  check: staircaseCheck,
  limits: { cyclesPerTest: stairCap(12) },
  par: { cycles: 3637, size: 6, error: 0.309 },
  solutions: {
    intended: { sources: { staircase: SRC.staircase }, expect: 'pass' },
    naive: { sources: { staircase: ALL_BELOW }, expect: 'fail', failsOn: 'run 1' },
    'whole columns of Q': { sources: { staircase: SRC.staircase.replace('rotate(Q[1:k+1, k], Q[1:k+1, k+1], c, s)', 'rotate(Q[:, k], Q[:, k+1], c, s)') }, expect: 'pass' },
    'Q left as found': { sources: { staircase: SRC.staircase.replace('  Q[i, :] = 0\n', '') }, expect: 'fail', failsOn: 'figures left on the sheet' },
    'Q turned the wrong way': {
      sources: { staircase: SRC.staircase.replace('rotate(Q[1:k+1, k], Q[1:k+1, k+1], c, s)', 'rotate(Q[k, 1:n], Q[k+1, 1:n], c, s)') },
      expect: 'fail', failsOn: 'three steps',
    },
  },
};

export const jobs = [survey, squareUp, nearlyParallel, curve, mirror, mirrors, turn, staircase];
