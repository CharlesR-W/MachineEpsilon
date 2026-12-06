// Chapter 4 · Right angles (Mark III, 6 digits, vector unit and accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';

const P = 6;
const r6 = (x) => round(x, P);

export const chapter = {
  id: 'ch4', number: 4, title: 'Right angles', machine: 'Mark III', precision: P,
  intro: `<p>The Mark III keeps 6 significant digits, and <code>acc</code> keeps 12. The vector
unit carries over from the Mark II. Each rounding error is now about 1000 times smaller than on
the Mark I, but a method that loses digits still loses them.</p>
<p>This chapter works with lengths and angles. The length of a vector x is |x| = &radic;(x&middot;x),
the square root of the sum of the squares of its entries. Two vectors are at right angles when
their dot product is 0. Several checks in this chapter measure lengths and angles: for example,
whether the columns of a matrix Q have length 1 and are at right angles to each other.</p>`,
};

/** Random-deck names: the number of the deck and its size (ONBOARDING §6.5). */
const randName = (k, dims) => (dims.m !== undefined ? `random ${k}, ${dims.m} by ${dims.n}` : `random ${k}, n = ${dims.n}`);

/** Shared card wording. */
const LENGTH = `|y| is the length of a vector y, the square root of the sum of the squares of its entries`;
const FROB = `|M| is the square root of the sum of the squares of all the entries of a matrix M`;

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
  for (const [q, tol, label, opts] of parts) {
    if (!(q >= 0) || !Number.isFinite(q)) return verdict(q, tol, label, message, opts);
    if (!best || q / tol > best[0] / best[1]) best = [q, tol, label, opts];
  }
  return verdict(best[0], best[1], best[2], message, best[3]);
}
/** verdict() option: the card states this limit in %. */
const PCT = { percent: true };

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
  survey: `n = A.shape[1]
for j in range(n):
    for k in range(n):
        G[j, k] = dot(A[:, j], A[:, k])
    z[j] = dot(A[:, j], b)
gsolve(G, z, x)
`,
  squareup: `n = A.shape[1]
for k in range(n):
    Q[:, k] = A[:, k]
    for i in range(k):
        R[i, k] = dot(Q[:, i], A[:, k])
        Q[:, k] -= R[i, k] * Q[:, i]
    R[k, k] = sqrt(dot(Q[:, k], Q[:, k]))
    Q[:, k] /= R[k, k]
`,
  orthonorm: `n = A.shape[1]
for k in range(n):
    Q[:, k] = A[:, k]
    for i in range(k):
        R[i, k] = dot(Q[:, i], Q[:, k])
        Q[:, k] -= R[i, k] * Q[:, i]
    R[k, k] = sqrt(dot(Q[:, k], Q[:, k]))
    Q[:, k] /= R[k, k]
`,
  curve: `m, n = A.shape
for i in range(m):
    A[i, 0] = 1
    for j in range(1, n):
        A[i, j] = A[i, j - 1] * t[i]
orthonorm(A, Q, R)
w[:] = y
for j in range(n):
    z[j] = dot(Q[:, j], w)
    w -= z[j] * Q[:, j]
for i in range(n - 1, -1, -1):
    d = z[i]
    for j in range(i + 1, n):
        d -= R[i, j] * c[j]
    c[i] = d / R[i, i]
`,
  mirror: `s = sqrt(dot(x, x))
alpha = -sign(x[0]) * s
v[:] = x
v[0] = x[0] - alpha
beta = 2 / dot(v, v)
return alpha, beta
`,
};

/** Gram–Schmidt with the whole removal done twice (a sound alternative in 4.2 and 4.3). */
const TWICE = `n = A.shape[1]
for k in range(n):
    Q[:, k] = A[:, k]
    for i in range(k + 1):
        R[i, k] = 0
    for sweep in range(2):
        for i in range(k):
            d = dot(Q[:, i], Q[:, k])
            R[i, k] += d
            Q[:, k] -= d * Q[:, i]
    R[k, k] = sqrt(dot(Q[:, k], Q[:, k]))
    Q[:, k] /= R[k, k]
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
  return verdict(worst / scale, SURVEY_TOL, 'the largest |A[:,j]·(b − A·x)|, as a fraction of |A| × |b|,');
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
    ret: `Find <code>x</code> (n numbers) that makes the sum of the squares of the misfits as small as
possible, where each misfit is b[i] &minus; (A[i, 0]x[0] + &hellip; + A[i, n &minus; 1]x[n &minus; 1]) for
i = 0 to m &minus; 1.`,
    given: `<code>A</code>, m rows by n columns (n &lt; m &le; 12, n &le; 5), not all zero.
<code>b</code>, m numbers, not all zero. Every number is zero or between 10<sup>&minus;3</sup> and
100 in size. No column of A is close to a combination of the others: |A&middot;y| &ge;
|A|&middot;|y| / ${SURVEY_APART} for every vector y of n numbers. Here ${LENGTH}, and ${FROB}.
<code>x</code> may hold old numbers when your routine starts: write every entry. <code>G</code> (n by n)
and <code>z</code> (n numbers) are scratch arrays for your own use.`,
    accept: `for every column j of A, |A[:,j]&middot;(b &minus; A&middot;x)| &le; ${SURVEY_TOL} &times;
|A| &times; |b|, computed from the A and b loaded and the x returned.`,
    acceptPlain: `The misfits b &minus; A&middot;x must be at right angles to every column of A: each |A[:,j]&middot;(b &minus; A&middot;x)| must be at most 0.001 &times; |A| &times; |b|. At
the best x these dot products are exactly 0.`,
    note: `You may call <code>gsolve(A, b, x)</code> (SMALL PIVOT: solves A&middot;x = b for a
square A). Once accepted, this routine is filed in the library as
<code>survey(A, b, x, G, z)</code>.`,
    from: 'County Surveyor, triangulation office',
    body: `<p>We always take more observations than there are unknowns, and they never quite
agree. Each row of A and b is one observation, A[i, 0]x[0] + &hellip; + A[i, n &minus; 1]x[n &minus; 1] = b[i], true
only up to a small misfit. We want the x that fits all the observations best.</p>`,
  }),
  hints: [
    `<p>Look at the deck <em>one length, 4 readings</em>. A is a column of four 1s and b holds
four measurements of one length: 10.24, 10.41, 10.33 and 10.18. There is one unknown, x[0], and
the misfits are b[i] &minus; x[0]. The acceptance test requires that their sum (the dot product with the column of 1s) be 0, to
within the tolerance. It is exactly 0 when x[0] is the average of the readings, 10.29. A routine
that solves only the first n rows returns 10.24 and fails.</p>`,
    `<p>The acceptance test is a set of n equations, one for each column j:
A[:, j]&middot;(b &minus; A&middot;x) = 0. Each is linear in x[0], &hellip;, x[n &minus; 1]. Written out,
equation j is (A[:, j]&middot;A[:, 0])&middot;x[0] + &hellip; + (A[:, j]&middot;A[:, n &minus; 1])&middot;x[n &minus; 1] =
A[:, j]&middot;b. So the best x solves an n by n system of equations.</p>`,
    `<p>For j and k from 0 to n &minus; 1, set G[j, k] = A[:, j]&middot;A[:, k] and z[j] = A[:, j]&middot;b.
Then call <code>gsolve(G, z, x)</code>. These n equations are called the normal equations:
<em>normal</em> means at right angles, and their solution leaves the misfits at right angles to
every column of A.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'survey:mark-iii', manual: 'numbers',
        html: `The Mark III stores every number to 6 significant digits. A statement that assigns to
<code>acc</code> is worked out to 12 digits.`,
        code: `t = 1 / 3        # stored as 0.333333\nacc = 1 / 3      # 0.333333333333 inside acc` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['gsolve'], dims: ['m', 'n'],
  routines: [{ name: 'survey', params: [matrix('A', 'in', ['m', 'n']), vector('b', 'in', ['m']), vector('x', 'out'),
    matrix('G', 'scratch'), vector('z', 'scratch')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'one length, 4 readings', dims: { m: 4, n: 1 }, inputs: { A: [[1], [1], [1], [1]], b: [10.24, 10.41, 10.33, 10.18] } },
      { name: 'a line, five points', dims: { m: 5, n: 2 }, inputs: { A: [[1, 0], [1, 1], [1, 2], [1, 3], [1, 4]], b: [1.1, 2.9, 5.2, 6.8, 9.1] } },
      { name: 'old numbers in x', dims: { m: 4, n: 2 }, inputs: { A: [[2, 1], [1, 3], [1, -1], [3, 2]], b: [3, 4, 0.5, 5], x: [9, 9] } },
      { name: 'readings that agree', dims: { m: 4, n: 2 }, inputs: { A: [[1, 2], [3, 1], [2, 2], [1, -1]], b: [5, 5, 6, -1] } },
      { name: 'best x is 0', dims: { m: 3, n: 1 }, inputs: { A: [[1], [1], [1]], b: [1, -2, 1] } },
      { name: 'two similar columns', dims: { m: 12, n: 2 }, inputs: { A: Array.from({ length: 12 }, (_, i) => [1.02, i < 6 ? 1.018 : 0.58]), b: Array.from({ length: 12 }, (_, i) => (i < 6 ? 1 : -1)) } },
      { name: 'one large row, 11 small', dims: { m: 12, n: 2 }, inputs: { A: [[1.01, 1.01], ...Array.from({ length: 11 }, () => [0.0384, -0.0384])], b: [0, ...Array(11).fill(1)] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(2, 5), m = rng.int(n + 2, 12);
      decks.push(surveyDeck(rng, randName(k, { m, n }), m, n, rng.uniform(2, 12)));
    }
    return decks;
  },
  check: surveyCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 1679, size: 6, error: 0.274 },
  reference: {
    survey: `# Bureau standard routine: scales every column to length 1 before forming the normal equations
n = A.shape[1]
for j in range(n):
    z[j] = sqrt(dot(A[:, j], A[:, j]))
for j in range(n):
    for k in range(n):
        G[j, k] = dot(A[:, j], A[:, k]) / (z[j] * z[k])
for j in range(n):
    x[j] = dot(A[:, j], b) / z[j]
for j in range(n):
    z[j] = x[j]
gsolve(G, z, x)
for j in range(n):
    x[j] /= sqrt(dot(A[:, j], A[:, j]))
`,
  },
  solutions: {
    intended: { sources: { survey: SRC.survey }, expect: 'pass' },
    naive: {
      // solve the first n observations exactly and ignore the rest
      sources: { survey: `n = A.shape[1]\nfor j in range(n):\n    for k in range(n):\n        G[j, k] = A[j, k]\n    z[j] = b[j]\ngsolve(G, z, x)\n` },
      expect: 'fail', failsOn: 'one length, 4 readings',
    },
    'double-length sums': {
      sources: { survey: `n = A.shape[1]\nfor j in range(n):\n    for k in range(n):\n        acc = dot(A[:, j], A[:, k])\n        G[j, k] = acc\n    acc = dot(A[:, j], b)\n    z[j] = acc\ngsolve(G, z, x)\n` },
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
  return worstOf([[orth, ORTH_TOL, 'how far the columns of Q are from length 1 and right angles (all dot products together)'], [fac, FAC_TOL, 'the difference between Q·R and A, in % of |A|,', PCT]]);
}

const qrAccept = `|Q<sup>T</sup>Q &minus; I| &le; ${ORTH_TOL} and |A &minus; Q&middot;R| &le;
${FAC_TOL} &times; |A|, from the A loaded and the Q and R returned. Q<sup>T</sup>Q is the n by n
matrix whose (i, j) entry is Q[:,i]&middot;Q[:,j]; I is the identity matrix (1 on the diagonal, 0
elsewhere); ${FROB}.`;
const qrAcceptPlain = `The columns of Q must have length 1 and be at right angles to each other
(their dot products within ${ORTH_TOL} of 1 and 0, measured over all pairs together), and
Q&middot;R must equal A to within 0.01 % of |A|.`;
const qrRet = `Find <code>Q</code> (m by n) and <code>R</code> (n by n, upper triangular) with
Q&middot;R = A, where the columns of Q have length 1 and are at right angles to each other.`;
const qrSheets = `Only the entries of <code>R</code> on and above the diagonal exist. <code>Q</code> and <code>R</code> may hold old numbers when your routine starts: write every entry.`;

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
    ret: qrRet,
    given: `<code>A</code>, m rows by n columns (n &le; m &le; 10, n &le; 6). Every number is
zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size. The columns of A point in
clearly different directions: if each column is scaled to length 1, giving a matrix B, then
|B&middot;y| &ge; |y| / ${SQUARE_APART} for every vector y of n numbers (${LENGTH}). ${qrSheets}`,
    accept: qrAccept,
    acceptPlain: qrAcceptPlain,
    note: `Once accepted, this routine is filed in the library as <code>squareup(A, Q, R)</code>.`,
    from: 'Aeronautical Establishment, stress office',
    body: `<p>Our strain gauges are mounted at awkward angles, one column of A for each gauge
direction. For the stress calculations we need directions of length 1 at right angles to each
other, covering the same directions as the gauges. R records how to rebuild each gauge's
direction from the new ones.</p>`,
  }),
  hints: [
    `<p>Look at the deck <em>two columns</em>: A has columns (3, 4, 0) and (7, 1, 12). Scaling
each column to length 1 is not enough, because their dot product is 3&middot;7 + 4&middot;1 = 25,
so they are not at right angles. Take Q[:, 0] to be the first column scaled to length 1: (0.6, 0.8, 0), with R[0, 0] = 5. Q[:, 1] has to be built from the second column with its part along
Q[:, 0] removed.</p>`,
    `<p>For a column a and a vector q of length 1, the part of a along q is (q&middot;a)&middot;q,
and a &minus; (q&middot;a)&middot;q is at right angles to q. On <em>two columns</em>,
q&middot;a = 0.6&middot;7 + 0.8&middot;1 = 5 and a &minus; 5q = (4, &minus;3, 12), which has length
13. So R[0, 1] = 5, R[1, 1] = 13 and Q[:, 1] = (4, &minus;3, 12) / 13. With three or more columns,
remove from each column its part along every earlier column of Q, not only the last one.</p>`,
    `<p>This is the Gram&ndash;Schmidt process. For k = 0 to n &minus; 1: start from A[:,k]. For each
i &lt; k, set R[i,k] = Q[:,i]&middot;A[:,k] and subtract R[i,k]&middot;Q[:,i]. Then R[k,k] is the
length of what is left, and Q[:,k] is what is left divided by R[k,k]. Assign every R[i,k] that you use; do not add to the old number in it.</p>`,
  ],
  notes: {
    tips: [
      { id: 'old-r', on: 'run', deck: 'old numbers in Q and R', passed: false,
        html: `This deck starts with 7 in every entry of Q and R. If your routine adds to R[i,k]
instead of assigning it, the 7 stays in the sum.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], dims: ['m', 'n'],
  routines: [{ name: 'squareup', params: qrParams(), starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'two columns', dims: { m: 3, n: 2 }, inputs: { A: QR_BYHAND.map((r) => r.slice(0, 2)) } },
      { name: 'three columns', dims: { m: 3, n: 3 }, inputs: { A: QR_BYHAND } },
      { name: 'one column', dims: { m: 4, n: 1 }, inputs: { A: [[2], [-1], [0], [2]] } },
      { name: 'already at right angles', dims: { m: 4, n: 3 }, inputs: { A: [[0, 5, 0], [2, 0, 0], [0, 0, -0.5], [0, 0, 0]] } },
      { name: 'old numbers in Q and R', dims: { m: 4, n: 3 }, inputs: { A: [[1, 2, 0], [1, 0, 3], [1, 2, 1], [1, 0, 0]], Q: [[7, 7, 7], [7, 7, 7], [7, 7, 7], [7, 7, 7]], R: [[7, 7, 7], [0, 7, 7], [0, 0, 7]] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(2, 6), m = rng.int(n, 10);
      decks.push(randomFrameDeck(rng, randName(k, { m, n }), m, n, rng.uniform(1.5, 5), SQUARE_APART));
    }
    return decks;
  },
  check: qrCheck,
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 2015, size: 8, error: 0.0209 },
  reference: {
    squareup: `# Bureau standard routine: takes the earlier columns away twice over, then checks each length
n = A.shape[1]
for k in range(n):
    Q[:, k] = A[:, k]
    for i in range(k + 1):
        R[i, k] = 0
    for sweep in range(2):
        for i in range(k):
            d = dot(Q[:, i], Q[:, k])
            R[i, k] += d
            Q[:, k] -= d * Q[:, i]
    R[k, k] = sqrt(dot(Q[:, k], Q[:, k]))
    Q[:, k] /= R[k, k]
    t = sqrt(dot(Q[:, k], Q[:, k]))
    if abs(t - 1) > 0.000005:
        Q[:, k] /= t
        R[k, k] *= t
`,
  },
  solutions: {
    intended: { sources: { squareup: SRC.squareup }, expect: 'pass' },
    naive: {
      // lengths only: every column scaled to 1, nothing taken away
      sources: { squareup: `n = A.shape[1]\nfor k in range(n):\n    for i in range(k):\n        R[i, k] = 0\n    R[k, k] = sqrt(dot(A[:, k], A[:, k]))\n    Q[:, k] = A[:, k] / R[k, k]\n` },
      expect: 'fail', failsOn: 'two columns',
    },
    'takes away only the last': {
      sources: { squareup: `n = A.shape[1]\nfor k in range(n):\n    Q[:, k] = A[:, k]\n    for i in range(k):\n        R[i, k] = 0\n    if k > 0:\n        R[k - 1, k] = dot(Q[:, k - 1], A[:, k])\n        Q[:, k] -= R[k - 1, k] * Q[:, k - 1]\n    R[k, k] = sqrt(dot(Q[:, k], Q[:, k]))\n    Q[:, k] /= R[k, k]\n` },
      expect: 'fail', failsOn: 'three columns',
    },
    'measures against the old columns': {
      // takes away multiples of the original columns rather than of the new ones
      sources: { squareup: `n = A.shape[1]\nfor k in range(n):\n    Q[:, k] = A[:, k]\n    for i in range(k):\n        R[i, k] = dot(A[:, i], A[:, k]) / dot(A[:, i], A[:, i])\n        Q[:, k] -= R[i, k] * A[:, i]\n    R[k, k] = sqrt(dot(Q[:, k], Q[:, k]))\n    Q[:, k] /= R[k, k]\n` },
      expect: 'fail', failsOn: 'three columns',
    },
    'measured on what is left': { sources: { squareup: SRC.orthonorm }, expect: 'pass' },
    'all of it twice': { sources: { squareup: TWICE }, expect: 'pass' },
    'R left uncleared': {
      sources: { squareup: SRC.squareup.replace('        R[i, k] = dot(Q[:, i], A[:, k])\n', '        R[i, k] += dot(Q[:, i], A[:, k])\n') },
      expect: 'fail', failsOn: 'old numbers in Q and R',
    },
  },
};

export const nearlyParallel = {
  id: 'nearly-parallel', chapter: 4, order: 3, title: 'NEARLY PARALLEL',
  brief: card({
    ret: qrRet,
    given: `<code>A</code>, m rows by n columns (n &le; m &le; 16, n &le; 8). Every number is
zero or between 10<sup>&minus;10</sup> and 10<sup>3</sup> in size. Some columns of A are nearly
parallel (they point in almost the same direction), but no column is exactly a combination of the
others: if each column is scaled to length 1, giving a matrix B, then |B&middot;y| &ge;
|y| / ${PARALLEL_APART} for every vector y of n numbers (${LENGTH}). ${qrSheets}`,
    accept: qrAccept,
    acceptPlain: qrAcceptPlain,
    note: `Once accepted, this routine is filed in the library as <code>orthonorm(A, Q, R)</code>.
Later jobs call it for matrices with nearly parallel columns.`,
    from: 'Aeronautical Establishment, stress office',
    body: `<p>The same work as SQUARE UP, for the new wing. Several of its gauges were mounted
nearly in line with each other.</p>`,
  }),
  hints: [
    `<p>Run the deck <em>three nearly parallel</em> with the method of the SQUARE UP hints (each
R[i,k] measured on the original column A[:,k]). Its columns are
(1, e, 0, 0), (1, 0, e, 0) and (1, 0, 0, e) with e = 0.0041. When the run ends, type
<code>dot(Q[:, 1], Q[:, 2])</code> on the immediate line. Columns at right angles give 0; here
the result is about &minus;0.11.</p>`,
    `<p>The third column is almost entirely made of its parts along Q[:, 0] and Q[:, 1]. What
remains after you subtract them is a small difference of large numbers, so the rounding in the
6th digit of each part is large compared with the remainder. Also, each part is measured on the
original column A[:, 2], as if Q[:, 0] and Q[:, 1] were exactly at right angles. In 6 digits they
are not, and no later step corrects the error.</p>`,
    `<p>Measure each part on what is left, not on the original column. Start with
Q[:,k] = A[:,k]. For i = 0 to k &minus; 1, set R[i,k] = Q[:,i]&middot;Q[:,k] (the dot product with
the current remainder) and then subtract R[i,k]&middot;Q[:,i] from Q[:,k]. Finish as in SQUARE UP: R[k,k] is the length
of what is left, and Q[:,k] is what is left divided by R[k,k]. In exact arithmetic
this gives the same R as before. In 6 digits, each step also removes the error that the earlier steps left behind. This is the modified Gram&ndash;Schmidt process. Doing the whole removal a second
time also works, at twice the cost.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['m', 'n'],
  routines: [{ name: 'orthonorm', params: qrParams(), starter: '' }],
  tests(rng) {
    const e = 0.0041;
    const decks = [
      { name: 'columns well apart', dims: { m: 3, n: 3 }, inputs: { A: QR_BYHAND } },
      { name: 'three nearly parallel', dims: { m: 4, n: 3 }, inputs: { A: [[1, 1, 1], [e, 0, 0], [0, e, 0], [0, 0, e]] } },
      { name: 'five nearly parallel', dims: { m: 7, n: 5 }, inputs: { A: [[2, 2, 2, 2, 2], [0.01, 0, 0, 0, 0], [0, 0.01, 0, 0, 0], [0, 0, 0.01, 0, 0], [0, 0, 0, 0.01, 0], [0, 0, 0, 0, 0.01], [1, 1, 1, 1, 1]] } },
      { name: 'old numbers in Q and R', dims: { m: 4, n: 2 }, inputs: { A: [[1, 1], [0.005, 0], [0, 0.005], [0, 0]], Q: [[5, 5], [5, 5], [5, 5], [5, 5]], R: [[5, 5], [0, 5]] } },
      { name: 'powers of t, 10 by 8', dims: { m: 10, n: 8 }, inputs: { A: powersTable(10, 8).A } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(3, 8), m = rng.int(n, 16);
      decks.push(randomFrameDeck(rng, randName(k, { m, n }), m, n, 10 ** rng.uniform(1.5, 2.4), PARALLEL_APART));
    }
    return decks;
  },
  check: qrCheck,
  limits: { cyclesPerTest: 5e4 },
  par: { cycles: 6201, size: 8, error: 0.1 },
  reference: {
    orthonorm: `# Bureau standard routine: the whole removal done twice, then each length checked again
n = A.shape[1]
for k in range(n):
    Q[:, k] = A[:, k]
    for i in range(k + 1):
        R[i, k] = 0
    for sweep in range(2):
        for i in range(k):
            d = dot(Q[:, i], Q[:, k])
            R[i, k] += d
            Q[:, k] -= d * Q[:, i]
    R[k, k] = sqrt(dot(Q[:, k], Q[:, k]))
    Q[:, k] /= R[k, k]
    t = sqrt(dot(Q[:, k], Q[:, k]))
    if abs(t - 1) > 0.000005:
        Q[:, k] /= t
        R[k, k] *= t
`,
  },
  solutions: {
    intended: { sources: { orthonorm: SRC.orthonorm }, expect: 'pass' },
    naive: { sources: { orthonorm: SRC.squareup }, expect: 'fail', failsOn: 'three nearly parallel' },
    'all of it twice': { sources: { orthonorm: TWICE }, expect: 'pass' },
    'double-length measures': {
      // the parts measured in the accumulator: the measurement is exact, the trouble is not there
      sources: { orthonorm: SRC.squareup.replace('        R[i, k] = dot(Q[:, i], A[:, k])\n', '        acc = dot(Q[:, i], A[:, k])\n        R[i, k] = acc\n') },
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
  return verdict(ref.norm2(ref.sub(mem.c, cs)) / ref.norm2(cs), CURVE_TOL, 'the distance from c to the best coefficients, in % of their size,', '', PCT);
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
    ret: `Find <code>c</code> (n numbers), the coefficients of the polynomial
c[0] + c[1]&middot;t + c[2]&middot;t<sup>2</sup> + &hellip; + c[n &minus; 1]&middot;t<sup>n&minus;1</sup>.
Choose c to make the sum of the squares of the misfits as small as possible, where each misfit is
y[i] &minus; (polynomial at t[i]) for i = 0 to m &minus; 1.`,
    given: `<code>t</code>, m points evenly spaced from t[0] = &minus;1 to t[m &minus; 1] = 1.
<code>y</code>, m readings, not all zero, each zero or between 10<sup>&minus;3</sup> and
10<sup>3</sup> in size. n is the number of coefficients (the length of <code>c</code>): n &le; 8
and n + 2 &le; m &le; 16. The best polynomial misses no reading
by more than 1/100 of the largest |y[i]|. <code>c</code> may hold old numbers when your routine starts: write every entry. Scratch arrays for your own use: <code>A</code> and <code>Q</code> (m by n),
<code>R</code> and <code>G</code> (n by n), <code>w</code> (m numbers) and <code>z</code>
(n numbers).`,
    accept: `|c &minus; c&#770;| &le; ${CURVE_TOL} &times; |c&#770;|, where c&#770; holds the
coefficients of the best polynomial for the t and y loaded, computed by the Bureau to 16 digits,
and ${LENGTH}.`,
    acceptPlain: `c must match the best coefficients to within 0.1 %, measured over all n
coefficients together.`,
    note: `You may call <code>survey(A, b, x, G, z)</code> (SURVEY),
<code>orthonorm(A, Q, R)</code> (NEARLY PARALLEL), <code>backsolve(U, b, x)</code> (TRIANGLE:
solves U&middot;x = b for an upper triangular U) and <code>gsolve(A, b, x)</code> (SMALL PIVOT).
Once accepted, this routine is filed in the library as
<code>curve(t, y, c, A, Q, R, G, w, z)</code>.`,
    from: 'Physical Laboratory, thermometry section',
    body: `<p>Calibration of a platinum resistance thermometer. The readings were taken at evenly
spaced settings across the instrument's range, which we have scaled to run from &minus;1 to 1.
The coefficients go into the printed tables.</p>`,
  }),
  hints: [
    `<p>Suppose you filled A with the powers of t (A[i, j] = t[i]<sup>j</sup>) and called
<code>survey</code>. Then the deck <em>degree 7, 12 readings</em> fails: it holds 12 readings of
20&middot;e<sup>t</sup> to be fitted with 8 coefficients, and c comes out wrong by more than the 0.1 % allowed (about 0.6 % with ordinary sums, and
worse with sums in <code>acc</code>). The columns 1, t, t<sup>2</sup>, &hellip;, t<sup>7</sup> at points between
&minus;1 and 1 are nearly parallel, like the deck <em>powers of t, 10 by 8</em> in NEARLY
PARALLEL.</p>`,
    `<p><code>survey</code> forms the matrix G with G[j,k] = A[:,j]&middot;A[:,k]. G is much more
sensitive to rounding than the fit itself: rounding G to 6 digits can change the 3rd digit of c,
and sometimes the 2nd. Use Q and R instead. If A = Q&middot;R and the columns of Q have length 1 and are at right angles, the sum of the squared misfits is smallest when R&middot;c = z, where
z[j] = Q[:,j]&middot;y. R is upper triangular, so R&middot;c = z is solved by working upward from
c[n &minus; 1], as in TRIANGLE.</p>`,
    `<p>Fill A with the powers of t and call <code>orthonorm(A, Q, R)</code>. Then compute z by
treating y as one more column: remove its parts one at a time, each measured on what is left.
Copy y into the scratch vector w (<code>w[:] = y</code>). Then for j = 0 to n &minus; 1, set
z[j] = Q[:,j]&middot;w and subtract z[j]&middot;Q[:,j] from w.
(Computing z[j] = Q[:,j]&middot;y from the original y loses accuracy, for the reason in NEARLY
PARALLEL.) Finally solve R&middot;c = z, either by working upward or with
<code>backsolve(R, z, c)</code>. This is least squares by QR factorisation.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['survey', 'orthonorm', 'backsolve', 'gsolve'], dims: ['m', 'n'],
  routines: [{ name: 'curve', params: [vector('t', 'in', ['m']), vector('y', 'in', ['m']), vector('c', 'out'),
    matrix('A', 'scratch', ['m', 'n']), matrix('Q', 'scratch', ['m', 'n']), matrix('R', 'scratch'), matrix('G', 'scratch'),
    vector('w', 'scratch', ['m']), vector('z', 'scratch')], starter: '' }],
  tests(rng) {
    const decks = [
      curveDeck('a straight line', 5, 2, (x) => 100 + 38.5 * x + (x === 0 ? 0.4 : 0), 0, null),
      curveDeck('a parabola', 7, 3, (x) => 12 - 3 * x + 4.5 * x * x, 0.004, rng),
      curveDeck('old numbers in c', 6, 3, (x) => 5 + x - 2 * x * x, 0.002, rng, { c: [1, 1, 1] }),
      curveDeck('degree 7, 12 readings', 12, 8, (x) => 20 * Math.exp(x), 0, null),
      curveDeck('degree 7, 16 readings', 16, 8, (x) => 10 - 20 * x + 5 * x ** 3, 0.001, rng),
    ];
    for (let k = 1; k <= 5; k++) {
      for (;;) {
        const n = rng.int(4, 8), m = rng.int(n + 2, 16);
        const deck = curveDeck(`random ${k}, m = ${m}, n = ${n}`, m, n, rng.choice(CURVES), rng.uniform(0, 0.005), rng);
        if (curveMiss(deck) <= 0.008) { decks.push(deck); break; }
      }
    }
    return decks;
  },
  check: curveCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 17289, size: 15, error: 0.0863 },
  reference: {
    curve: `# Bureau standard routine: works out every power of t afresh
m, n = A.shape
for i in range(m):
    for j in range(n):
        p = 1
        for q in range(j):
            p *= t[i]
        A[i, j] = p
orthonorm(A, Q, R)
w[:] = y
for j in range(n):
    z[j] = dot(Q[:, j], w)
    w -= z[j] * Q[:, j]
for i in range(n - 1, -1, -1):
    d = z[i]
    for j in range(i + 1, n):
        d -= R[i, j] * c[j]
    c[i] = d / R[i, i]
`,
  },
  solutions: {
    intended: { sources: { curve: SRC.curve }, expect: 'pass' },
    naive: {
      sources: { curve: `m, n = A.shape\nfor i in range(m):\n    A[i, 0] = 1\n    for j in range(1, n):\n        A[i, j] = A[i, j - 1] * t[i]\nsurvey(A, y, c, G, z)\n` },
      expect: 'fail', failsOn: 'degree 7, 12 readings',
    },
    'parts measured on the original': {
      sources: { curve: SRC.curve.replace('w[:] = y\n', '').replace('    z[j] = dot(Q[:, j], w)\n    w -= z[j] * Q[:, j]\n', '    z[j] = dot(Q[:, j], y)\n') },
      expect: 'fail', failsOn: 'degree 7, 12 readings',
    },
    'normal equations at double length': {
      sources: { curve: `m, n = A.shape\nfor i in range(m):\n    A[i, 0] = 1\n    for j in range(1, n):\n        A[i, j] = A[i, j - 1] * t[i]\nfor j in range(n):\n    for k in range(n):\n        acc = dot(A[:, j], A[:, k])\n        G[j, k] = acc\n    acc = dot(A[:, j], y)\n    z[j] = acc\ngsolve(G, z, c)\n` },
      expect: 'fail', failsOn: 'degree 7, 12 readings',
    },
  },
};

// ----------------------------------------------------------------------------- 4.5 MIRROR

const MIRROR_TOL = 5e-5;

function mirrorCheck(test, mem, info) {
  const x = info.loaded.x, v = mem.v, { alpha, beta } = mem;
  if (alpha === undefined || beta === undefined) return { ok: false, message: 'mirror did not return alpha and beta: end it with return alpha, beta' };
  const vv = ref.dot(v, v);
  if (!(vv > 0)) return { ok: false, message: 'every entry of v is 0, so v does not describe a mirror' };
  if (!(Math.abs(v[0]) >= 1e-100 * ref.norm2(v))) return { ok: false, label: '|v[0]| / |v|', message: '|v[0]| is less than 10⁻¹⁰⁰·|v|: TRIANGLE BY MIRRORS divides by v[0], so this v cannot be used' };
  const nx = ref.norm2(x);
  const vx = ref.dot(v, x);
  const hx = x.map((xi, i) => xi - beta * v[i] * vx - (i === 0 ? alpha : 0));
  const eMirror = Math.abs(beta * vv / 2 - 1);
  const eMap = ref.norm2(hx) / nx;
  return verdict(Math.max(eMirror, eMap), MIRROR_TOL, 'the larger miss of beta·(v·v) from 2 and of H·x from (alpha, 0, …, 0), in %,', '', PCT);
}

export const mirror = {
  id: 'mirror', chapter: 4, order: 5, title: 'MIRROR',
  brief: card({
    ret: `Find <code>v</code>, <code>beta</code> and <code>alpha</code> such that the mirror
H&middot;y = y &minus; beta&middot;v&middot;(v&middot;y) sends x to (alpha, 0, &hellip;, 0), with
beta&middot;(v&middot;v) = 2 and |v[0]| &ge; 10<sup>&minus;100</sup>&middot;|v|. Store v in the
array <code>v</code> and return alpha and beta (end with <code>return alpha, beta</code>).`,
    given: `<code>x</code>, n numbers (2 &le; n &le; 10), not all zero, each zero or between
10<sup>&minus;30</sup> and 10<sup>30</sup> in size. <code>v</code> may hold old numbers when your routine starts: write every entry.`,
    accept: `|v[0]| &ge; 10<sup>&minus;100</sup>&middot;|v|; |beta&middot;(v&middot;v)/2 &minus; 1|
&le; ${MIRROR_TOL}; and |H&middot;x &minus; (alpha, 0, &hellip;, 0)| &le; ${MIRROR_TOL} &times; |x|,
computed from the x loaded and the v, alpha and beta returned, where ${LENGTH}.`,
    acceptPlain: `beta&middot;(v&middot;v) must be 2, and H must send x to (alpha, 0, &hellip;, 0),
each to within 0.005 %; v[0] must not be 0 or vanishingly small compared with the rest of v.`,
    note: `Once accepted, this routine is filed in the library as
<code>alpha, beta = mirror(x, v)</code>. TRIANGLE BY MIRRORS divides by v[0], which is why v[0]
must not be tiny.`,
    from: 'Royal Observatory, instrument workshop',
    body: `<p>We are setting heliostats. Each has a plane mirror that must turn the incoming ray,
direction x, so that it leaves along the first axis of the instrument, in either direction. A
mirror is described by a vector v at right angles to its face. Several rays this season arrive
almost along the axis already.</p>`,
  }),
  hints: [
    `<p>Work the deck <em>x = (3, 4)</em> in pencil first. A mirror keeps lengths and |x| = 5, so x
can only go to (5, 0) or (&minus;5, 0): alpha is 5 or &minus;5. H&middot;x is x minus a multiple of
v, so v must point along x &minus; (alpha, 0). For alpha = 5 that gives v = (&minus;2, 4); for
alpha = &minus;5, v = (8, 4). Then beta = 2/(v&middot;v). Both are correct mirrors for this
deck.</p>`,
    `<p>Now step through <em>near the axis, x[0] &gt; 0</em> (x = (2, 0.003, 0.004)) with DRIFT
on. If you always send x to (+|x|, 0, 0), then v[0] = x[0] &minus; |x| = 2 &minus; 2.00000625.
This subtracts two nearly equal numbers, as in SMALL DIFFERENCE: in 6 digits v[0] comes out as
&minus;0.00001 instead of &minus;0.00000625. Compare <em>near the axis, x[0] &lt; 0</em>
(x = (&minus;2, 0.003, 0.004)), where the same choice gives v[0] = &minus;2 &minus; 2.00000625,
two numbers of the same sign added, with no cancellation.</p>`,
    `<p>Choose the end of the axis away from x: alpha = &minus;sign(x[0])&middot;|x|. Then
v[0] = x[0] &minus; alpha adds two numbers of the same sign, so nothing cancels, even when x lies
exactly on the axis. The other entries of v are those of x, and beta = 2/(v&middot;v). This is
Householder's choice (1958).</p>`,
  ],
  notes: {
    tips: [
      { id: 'divide-by-zero', on: 'fault', kind: 'divide-by-zero',
        html: `Division by zero. Look at the divisor on the line where the machine stopped. If it is
v&middot;v, then every entry of v is 0: x lies on the first axis, and x[0] &minus; alpha cancelled
to 0. If it is x[0] or abs(x[0]), x[0] is 0 on this deck; <code>sign(x[0])</code> gives 1 when
x[0] is 0.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n'],
  routines: [{ name: 'mirror', params: [vector('x', 'in'), vector('v', 'out'), scalar('alpha', 'out'), scalar('beta', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'x = (3, 4)', dims: { n: 2 }, inputs: { x: [3, 4] } },
      { name: 'x = (-2, 1, 2)', dims: { n: 3 }, inputs: { x: [-2, 1, 2] } },
      { name: 'near the axis, x[0] > 0', dims: { n: 3 }, inputs: { x: [2, 0.003, 0.004] } },
      { name: 'near the axis, x[0] < 0', dims: { n: 3 }, inputs: { x: [-2, 0.003, 0.004] } },
      { name: 'on the axis', dims: { n: 4 }, inputs: { x: [5, 0, 0, 0], v: [0, 0.5, 0, 0] } },
      { name: 'x[0] = 0', dims: { n: 3 }, inputs: { x: [0, 3, 4] } },
      { name: 'entries near 10⁻²⁵', dims: { n: 3 }, inputs: { x: [3e-25, -1.2e-24, 4e-25] } },
      { name: 'entries near 10²⁷', dims: { n: 4 }, inputs: { x: [-2e27, 1e26, 0, 7.5e27] } },
      { name: 'x[0] = 0.0812, rest tiny', dims: { n: 10 }, inputs: { x: [0.0812, 3e-30, 0, -2.5e-29, 0, 0, 1e-30, 0, 0, 0] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(2, 6);
      decks.push({ name: randName(k, { n }), dims: { n }, inputs: { x: Array.from({ length: n }, () => r6(rng.uniform(-10, 10))) } });
    }
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(2, 6);
      const big = r6(rng.choice([-1, 1]) * rng.uniform(1, 10));
      const x = [big, ...Array.from({ length: n - 1 }, () => r6(big * rng.choice([-1, 1]) * rng.uniform(1e-3, 3e-3)))];
      decks.push({ name: `random ${k}, near axis`, dims: { n }, inputs: { x } });
    }
    return decks;
  },
  check: mirrorCheck,
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 452, size: 5, error: 0.402 },
  reference: {
    mirror: `# Bureau standard routine: divides every entry by the largest before taking the length
n = len(x)
g = abs(x[0])
for i in range(1, n):
    g = max(g, abs(x[i]))
for i in range(n):
    v[i] = x[i] / g
s = g * sqrt(dot(v, v))
alpha = -sign(x[0]) * s
v[:] = x
v[0] = x[0] - alpha
beta = 2 / dot(v, v)
return alpha, beta
`,
  },
  solutions: {
    intended: { sources: { mirror: SRC.mirror }, expect: 'pass' },
    naive: {
      sources: { mirror: `s = sqrt(dot(x, x))\nalpha = s\nv[:] = x\nv[0] = x[0] - s\nbeta = 2 / dot(v, v)\nreturn alpha, beta\n` },
      expect: 'fail', failsOn: 'near the axis, x[0] > 0',
    },
    'always the far end the other way': {
      sources: { mirror: `s = sqrt(dot(x, x))\nalpha = -s\nv[:] = x\nv[0] = x[0] + s\nbeta = 2 / dot(v, v)\nreturn alpha, beta\n` },
      expect: 'fail', failsOn: 'near the axis, x[0] < 0',
    },
    'short cut on the axis': {
      sources: { mirror: `t = dot(x[1:], x[1:])\nif t == 0:\n    v[0] = 2 * x[0]\n    alpha = -x[0]\n    beta = 2 / (v[0] * v[0])\n    return alpha, beta\n` + SRC.mirror },
      expect: 'fail', failsOn: 'on the axis',
    },
    'turned across the second axis': {
      // a true mirror, but v[0] = 0 on the axis: MIRRORS could not file it (a composition regression)
      sources: { mirror: `t = dot(x[1:], x[1:])\nif t == 0:\n    v[:] = 0\n    v[1] = 1\n    beta = 2\n    alpha = x[0]\n    return alpha, beta\n` + SRC.mirror },
      expect: 'fail', failsOn: 'on the axis',
    },
    'turned nearly across the second axis': {
      // v[0] not zero, but too small to file: β·v[0]² would vanish (a composition regression)
      sources: { mirror: `t = dot(x[1:], x[1:])\nif t == 0:\n    v[:] = 0\n    v[0] = 1e-200\n    v[1] = 1\n    beta = 2\n    alpha = x[0]\n    return alpha, beta\n` + SRC.mirror },
      expect: 'fail', failsOn: 'on the axis',
    },
    'sign by division': {
      sources: { mirror: SRC.mirror.replace('-sign(x[0]) * s', '-(x[0] / abs(x[0])) * s') },
      expect: 'fail', failsOn: 'x[0] = 0',
    },
    'naive at double length': {
      // the cancelling subtraction done in the 12-digit accumulator: sound, but still no mirror on the axis
      sources: { mirror: `acc = dot(x, x)\nacc = x[0] - sqrt(acc)\nv[:] = x\nv[0] = acc\nalpha = sqrt(dot(x, x))\nbeta = 2 / dot(v, v)\nreturn alpha, beta\n` },
      expect: 'fail', failsOn: 'on the axis',
    },
    'double length, axis handled': {
      // a sound alternative: the lost figures are recovered by the accumulator
      sources: { mirror: `acc = dot(x, x)\ns = acc\nacc = x[0] - sqrt(acc)\nv[:] = x\nv[0] = acc\nalpha = sqrt(s)\nif v[0] == 0:\n    v[0] = x[0] + alpha\n    alpha = -alpha\nbeta = 2 / dot(v, v)\nreturn alpha, beta\n` },
      expect: 'pass',
    },
    // Two mirrors that only just meet the card: every job that calls mirror must still pass with them
    // (the shared composition test pins each). They are why MIRROR's tolerance is 5e-5, not 1e-4.
    'beta a shade small': { sources: { mirror: SRC.mirror.replace('beta = 2 / dot(v, v)', 'beta = 1.99996 / dot(v, v)') }, expect: 'pass' },
    'length by halving': {
      sources: { mirror: SRC.mirror.replace('s = sqrt(dot(x, x))', `n = len(x)
g = dot(x, x)
l = abs(x[0])
for i in range(1, n):
    l = max(l, abs(x[i]))
h = l * n
while h - l > 0.00004 * l:
    z = (h + l) / 2
    if z * z > g:
        h = z
    else:
        l = z
s = h`) },
      expect: 'pass',
    },
    'near end without cancelling': {
      // v[0] = x[0] - |x| rewritten as -(x[1]^2 + ... + x[n-1]^2) / (x[0] + |x|) when x[0] > 0 (Parlett)
      sources: { mirror: `t = dot(x[1:], x[1:])
s = sqrt(x[0] * x[0] + t)
v[:] = x
if x[0] <= 0:
    alpha = s
    v[0] = x[0] - s
elif t == 0:
    alpha = -s
    v[0] = x[0] + s
else:
    alpha = s
    v[0] = -t / (x[0] + s)
beta = 2 / dot(v, v)
return alpha, beta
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
  const parts = [[orth, MIRRORS_TOL, 'how far the stored mirrors are from true mirrors, in %,', PCT], [fac, MIRRORS_TOL, 'the difference between Q·R and A, in % of |A|,', PCT]];
  if (nb === 0) { if (eb !== 0) return { ok: false, label: '|b − Qᵀb|', message: 'b is all zero, so the returned b must be all zero' }; } else parts.push([eb / nb, MIRRORS_TOL, 'the difference between the returned b and the loaded b sent through the mirrors, in % of |b|,', PCT]);
  return worstOf(parts);
}

SRC.mirrors = `n = A.shape[1]
for j in range(n):
    alpha, bj = mirror(A[j:, j], v[j:])
    for k in range(j + 1, n):
        d = bj * dot(v[j:], A[j:, k])
        A[j:, k] -= d * v[j:]
    d = bj * dot(v[j:], b[j:])
    b[j:] -= d * v[j:]
    A[j, j] = alpha
    A[j + 1:, j] = v[j + 1:] / v[j]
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
    ret: `Overwrite <code>A</code> with R = H<sub>n&minus;1</sub>&middot;&hellip;&middot;H<sub>1</sub>&middot;H<sub>0</sub>&middot;A
(upper triangular) on and above the diagonal and the mirrors H<sub>0</sub>, &hellip;, H<sub>n&minus;1</sub>
below it; put each mirror's &beta; in <code>beta</code>; overwrite <code>b</code> with
H<sub>n&minus;1</sub>&middot;&hellip;&middot;H<sub>0</sub>&middot;b. Mirror j is H<sub>j</sub>&middot;y =
y &minus; &beta;<sub>j</sub>&middot;u<sub>j</sub>&middot;(u<sub>j</sub>&middot;y), where
u<sub>j</sub> is 0 above row j and u<sub>j</sub>[j] = 1. Store u<sub>j</sub>[j + 1], &hellip;,
u<sub>j</sub>[m &minus; 1] in A[j + 1:, j] (the 1 is not stored) and &beta;<sub>j</sub> in beta[j]. A
column that needs no mirror may use &beta;<sub>j</sub> = 0.`,
    given: `<code>A</code>, m rows by n columns (n &lt; m &le; 10, n &le; 6). <code>b</code>, m
numbers. Every number is zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size. The
columns of A point in clearly different directions: if each column is scaled to length 1, giving
a matrix B, then |B&middot;y| &ge; |y| / ${MIRRORS_APART} for every vector y of n numbers
(${LENGTH}). <code>beta</code> and the scratch vector <code>v</code> (m numbers) may
hold old numbers when your routine starts.`,
    accept: `The Bureau rebuilds the mirrors from the A and beta that you return and forms
Q = H<sub>0</sub>&middot;H<sub>1</sub>&middot;&hellip;&middot;H<sub>n&minus;1</sub> (m by m). With R the
part of the returned A on and above the diagonal: |Q<sup>T</sup>Q &minus; I| &le; ${MIRRORS_TOL},
|A &minus; Q&middot;R| &le; ${MIRRORS_TOL} &times; |A| and |b returned &minus; Q<sup>T</sup>b|
&le; ${MIRRORS_TOL} &times; |b| (exactly 0 if b is all zero), for the A and b loaded.
Q<sup>T</sup>Q is the matrix of dot products Q[:,i]&middot;Q[:,j]; I is the identity matrix;
${FROB}.`,
    acceptPlain: `The stored mirrors must be true mirrors, Q&middot;R must rebuild A, and the returned
b must equal the loaded b sent through the same mirrors, each to within 0.04 %.`,
    note: `You may call <code>mirror</code> (MIRROR), as in <code>alpha, bj = mirror(A[j:, j], v[j:])</code>; its
results go into plain variables, since <code>beta</code> here is an array. Once accepted, this
routine is filed in the library as <code>mirrors(A, beta, b, v)</code>.`,
    from: 'Royal Observatory, computing room',
    body: `<p>Our reductions need matrices brought to upper triangular form by a sequence of plane
mirrors of the workshop's kind. There is no room for a second matrix, so everything comes back
in A's own storage.</p>`,
  }),
  hints: [
    `<p>Work the deck <em>by hand, two columns</em> in pencil. A has columns (3, 4, 0) and
(1, 2, 5), and b = (1, 1, 1). The first mirror, H<sub>0</sub>, must send A's first column to (alpha, 0, 0): that is the
MIRROR job, so <code>mirror</code> can make it. Then the second column, and b, must go through the same
mirror. What remains is the same problem on rows 1 and 2 of the second column, A[1:, 1]. If this
deck fails, check that the second column and b changed, and that the numbers stored below the
diagonal are scaled as the card says.</p>`,
    `<p>You never need the m by m matrix H. H&middot;y = y &minus; &beta;&middot;u&middot;(u&middot;y)
costs one dot product and one vector subtraction. Mirror j has u zero above row j, so it changes
only rows j to m &minus; 1 of each column. Pass rows j to m &minus; 1 of column j of A to
<code>mirror</code>, along with rows j to m &minus; 1 of the scratch vector v to hold the v it
writes.</p>`,
    `<p>A mirror depends only on the direction of its vector: if u is multiplied by a number
&lambda;, the same mirror needs &beta; divided by &lambda;<sup>2</sup>. So divide the v that
<code>mirror</code> writes by its first entry v[j] (MIRROR's card promises it is not tiny), and
multiply the beta it returns by v[j]<sup>2</sup>. For each column j: call <code>mirror</code>;
apply the mirror to columns j + 1 to n &minus; 1 of A and to b, using v and beta as they came
from <code>mirror</code>; then put alpha in A[j, j], v[j + 1:] / v[j] below it, and
beta&middot;v[j]<sup>2</sup> in beta[j]. This is the Householder QR factorisation.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'mirrors:part-of-array', manual: 'calls',
        html: `You can pass part of an array to a routine, such as <code>b[1:]</code> or
<code>A[j:, j]</code> (rows j to m &minus; 1 of column j). The routine works on those entries of
your array, so anything it writes there changes your array. A routine that returns results is
called on a line of its own, with one variable on the left for each result, in order:
<code>mirror</code> returns alpha and then beta, here kept in <code>alpha</code> and <code>bj</code>.`,
        code: `alpha, bj = mirror(b[1:], v[1:])    # uses b[1] to b[m - 1]; writes v[1:]` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['mirror'], dims: ['m', 'n'],
  routines: [{ name: 'mirrors', params: [matrix('A', 'inout', ['m', 'n']), vector('beta', 'out'), vector('b', 'inout', ['m']), vector('v', 'scratch', ['m'])], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'by hand, two columns', dims: { m: 3, n: 2 }, inputs: { A: [[3, 1], [4, 2], [0, 5]], b: [1, 1, 1] } },
      { name: 'already triangular', dims: { m: 4, n: 3 }, inputs: { A: [[2, 1, -1], [0, -3, 2], [0, 0, 4], [0, 0, 0]], b: [1, 2, 3, 4] } },
      { name: 'old numbers in beta, v', dims: { m: 4, n: 2 }, inputs: { A: [[1, 2], [1, 0], [1, 2], [1, 0]], b: [3, 1, 3, 1], beta: [9, 9], v: [9, 9, 9, 9] } },
      { name: 'b all zero', dims: { m: 4, n: 2 }, inputs: { A: [[2, -1], [1, 3], [-2, 1], [1, 1]], b: [0, 0, 0, 0] } },
      { name: 'entries 0, 1, -1, 2', dims: { m: 4, n: 3 }, inputs: { A: [[1, 1, 0], [1, 1, 2], [1, -1, 1], [1, -1, 0]], b: [2, 4, 1, -1] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(2, 6), m = rng.int(n + 1, 10);
      decks.push(mirrorsDeck(rng, randName(k, { m, n }), m, n));
    }
    return decks;
  },
  check: mirrorsCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 2624, size: 11, error: 0.131 },
  reference: {
    mirrors: `# Bureau standard routine: works out 2 / (v·v) afresh for every column it turns
m, n = A.shape
for j in range(n):
    alpha, bj = mirror(A[j:, j], v[j:])
    for k in range(j + 1, n):
        d = 2 * dot(v[j:], A[j:, k]) / dot(v[j:], v[j:])
        A[j:, k] -= d * v[j:]
    d = 2 * dot(v[j:], b[j:]) / dot(v[j:], v[j:])
    b[j:] -= d * v[j:]
    A[j, j] = alpha
    for i in range(j + 1, m):
        A[i, j] = v[i] / v[j]
    beta[j] = 2 * v[j] * v[j] / dot(v[j:], v[j:])
`,
  },
  solutions: {
    intended: { sources: { mirrors: SRC.mirrors }, expect: 'pass' },
    naive: {
      // mirror's v stored as it comes, without rescaling to a leading 1
      sources: { mirrors: SRC.mirrors.replace('    A[j + 1:, j] = v[j + 1:] / v[j]\n    beta[j] = bj * v[j] * v[j]\n', '    A[j + 1:, j] = v[j + 1:]\n    beta[j] = bj\n') },
      expect: 'fail', failsOn: 'by hand, two columns',
    },
    'first column only': {
      sources: { mirrors: SRC.mirrors.replace('    for k in range(j + 1, n):\n        d = bj * dot(v[j:], A[j:, k])\n        A[j:, k] -= d * v[j:]\n', '') },
      expect: 'fail', failsOn: 'by hand, two columns',
    },
    'b left alone': {
      sources: { mirrors: SRC.mirrors.replace('    d = bj * dot(v[j:], b[j:])\n    b[j:] -= d * v[j:]\n', '') },
      expect: 'fail', failsOn: 'by hand, two columns',
    },
    'b through the stored mirror, unscaled': {
      // a correct factorisation, but b sent through the rescaled vector with the unscaled beta
      sources: { mirrors: `n = A.shape[1]
for j in range(n):
    alpha, bj = mirror(A[j:, j], v[j:])
    for k in range(j + 1, n):
        d = bj * dot(v[j:], A[j:, k])
        A[j:, k] -= d * v[j:]
    A[j, j] = alpha
    A[j + 1:, j] = v[j + 1:] / v[j]
    beta[j] = bj * v[j] * v[j]
    d = bj * (b[j] + dot(A[j + 1:, j], b[j + 1:]))
    b[j] -= d
    b[j + 1:] -= d * A[j + 1:, j]
` },
      expect: 'fail', failsOn: 'by hand, two columns',
    },
    'b through the stored mirror': {
      sources: { mirrors: `n = A.shape[1]
for j in range(n):
    alpha, bj = mirror(A[j:, j], v[j:])
    for k in range(j + 1, n):
        d = bj * dot(v[j:], A[j:, k])
        A[j:, k] -= d * v[j:]
    A[j, j] = alpha
    A[j + 1:, j] = v[j + 1:] / v[j]
    beta[j] = bj * v[j] * v[j]
    d = beta[j] * (b[j] + dot(A[j + 1:, j], b[j + 1:]))
    b[j] -= d
    b[j + 1:] -= d * A[j + 1:, j]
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
  if (c === undefined || s === undefined) return { ok: false, message: 'turn did not return c and s: end it with return c, s' };
  const L = info.loaded, k = test.inputs.k;
  const a = L.x[k], b = L.y[k];
  const turned = (x, y) => [x.map((v, j) => c * v + s * y[j]), x.map((v, j) => -s * v + c * y[j])];
  const [x1, y1] = turned(L.x, L.y), [u1, w1] = turned(L.u, L.w);
  const h = Math.hypot(a, b);
  const zeroed = h === 0 ? 0 : Math.abs(-s * (a / h) + c * (b / h));
  return worstOf([
    [Math.abs(c * c + s * s - 1), TURN_TOL, 'the miss of c² + s² from 1, in %,', PCT],
    [zeroed, TURN_TOL, 'the new y[k], in % of the size of (x[k], y[k]),', PCT],
    [Math.max(rowsError(mem.x, x1, L.x, L.y), rowsError(mem.y, y1, L.x, L.y)), TURN_TOL, 'the worst turned entry of x or y, in % of the numbers involved,', PCT],
    [Math.max(rowsError(mem.u, u1, L.u, L.w), rowsError(mem.w, w1, L.u, L.w)), TURN_TOL, 'the worst turned entry of u or w (from rotate), in % of the numbers involved,', PCT],
  ]);
}

SRC.turn = `a = x[k]
b = y[k]
if b == 0:
    c = 1
    s = 0
elif abs(b) > abs(a):
    t = a / b
    s = 1 / sqrt(1 + t * t)
    c = t * s
else:
    t = b / a
    c = 1 / sqrt(1 + t * t)
    s = t * c
rotate(x, y, c, s)
return c, s
`;
SRC.rotate = `n = len(x)
for j in range(n):
    t = x[j]
    x[j] = c * t + s * y[j]
    y[j] = c * y[j] - s * t
`;

function turnDeck(name, x, y, k, u, w) { return { name, dims: { n: x.length }, inputs: { x, y, k, u, w } }; }

export const turn = {
  id: 'turn', chapter: 4, order: 7, title: 'TURN',
  brief: card({
    ret: `Write two routines: <code>turn(x, y, k)</code> chooses c and s with c<sup>2</sup> +
s<sup>2</sup> = 1 to make y[k] zero, applies that turn to x and y, and returns c and s (end it
with <code>return c, s</code>); <code>rotate(x, y, c, s)</code> applies a given turn to x and y. The turn replaces each pair (x[j], y[j]) by
(c&middot;x[j] + s&middot;y[j], &minus;s&middot;x[j] + c&middot;y[j]).`,
    given: `Four vectors <code>x</code>, <code>y</code>, <code>u</code>, <code>w</code> of n
numbers each (1 &le; n &le; 12), and an integer <code>k</code> (0 &le; k &le; n &minus; 1), the
index of the entry to make zero. Every number is zero or between 10<sup>&minus;200</sup> and
10<sup>200</sup> in size. The machine runs <code>c, s = turn(x, y, k)</code> first, then
<code>rotate(u, w, c, s)</code> with the c and s that turn returned.`,
    accept: `|c<sup>2</sup> + s<sup>2</sup> &minus; 1| &le; ${TURN_TOL};
|&minus;s&middot;x[k] + c&middot;y[k]| &le; ${TURN_TOL} &times; &radic;(x[k]<sup>2</sup> +
y[k]<sup>2</sup>); and every entry of the turned x and y within ${TURN_TOL} &times;
(|x[j]| + |y[j]|) of the value computed exactly from the c and s returned (likewise u and w),
all for the vectors loaded.`,
    acceptPlain: `c<sup>2</sup> + s<sup>2</sup> must be 1, the new y[k] must be 0, and every turned
entry must be right, each to within 0.01 % of the sizes of the numbers involved.`,
    note: `Once accepted, these routines are filed in the library as
<code>c, s = turn(x, y, k)</code> and <code>rotate(x, y, c, s)</code>. <code>turn</code> may call
<code>rotate</code>.`,
    from: 'Royal Observatory, computing room',
    body: `<p>Another way of making zeros, two rows at a time. Our numbers run from the very large
to the very small.</p>`,
  }),
  hints: [
    `<p>Draw (x[k], y[k]) as a point in the plane. The turn sends it to
(c&middot;x[k] + s&middot;y[k], &minus;s&middot;x[k] + c&middot;y[k]). The second number is 0 when
(c, s) points the same way as (x[k], y[k]): c = x[k]/r and s = y[k]/r, with
r = &radic;(x[k]<sup>2</sup> + y[k]<sup>2</sup>). On the deck <em>x[0] = 3, y[0] = 4</em> that
gives c = 0.6 and s = 0.8. In <code>rotate</code>, keep the old x[j] in a variable before you
overwrite it: the new y[j] needs the old x[j].</p>`,
    `<p>If the machine stops with <em>overflow</em> on <em>entries near 10¹⁹⁹</em>
(x[0] = 3&times;10<sup>199</sup>, y[0] = 4&times;10<sup>199</sup>), look at x[k]&middot;x[k]: it is
about 10<sup>399</sup>, and the Mark III cannot hold numbers much above 10<sup>300</sup>. On
<em>entries near 10⁻¹⁹⁹</em> the squares are below 10<sup>&minus;300</sup> and become 0, so r
comes out as 0: the division faults, or a test for r = 0 picks the wrong turn. In both decks r itself is an ordinary number
(5&times;10<sup>199</sup> and 10<sup>&minus;199</sup>). Compute r without squaring numbers that
large or that small.</p>`,
    `<p>Divide before you multiply. If |x[k]| &ge; |y[k]|: t = y[k]/x[k],
c = 1/&radic;(1 + t<sup>2</sup>), s = t&middot;c. Otherwise: t = x[k]/y[k],
s = 1/&radic;(1 + t<sup>2</sup>), c = t&middot;s. Since |t| &le; 1, t<sup>2</sup> cannot overflow;
if it is too small and becomes 0, the turn is just very close to one of the axes, which is
correct. If y[k] is already 0 (this includes x[k] = y[k] = 0), use c = 1, s = 0. These turns are
Givens rotations.</p>`,
  ],
  notes: {
    tips: [
      { id: 'overflow', on: 'fault', kind: 'overflow',
        html: `Overflow: a result went above about 10<sup>300</sup>, the largest size the Mark III can hold.
In this job that is usually x[k]&middot;x[k] or y[k]&middot;y[k] on a deck with very large
entries.` },
    ],
  },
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
      turnDeck('x[0] = 3, y[0] = 4', [3, 1, 2], [4, 2, -1], 0, [1, 0, 2], [0, 1, 2]),
      turnDeck('k = 1', [1, -5, 2, 0], [2, 12, 1, 3], 1, [1, 1, 1, 1], [2, -2, 2, -2]),
      turnDeck('y[k] is already 0', [2, 7], [5, 0], 1, [1, 2], [3, 4]),
      turnDeck('x[k] = y[k] = 0', [0, 4, 1], [0, 3, 2], 0, [1, 1, 0], [0, 1, 1]),
      turnDeck('x[k] = 0', [0, 1, 2], [-3, 4, 5], 0, [1, 2, 3], [4, 5, 6]),
      turnDeck('entries near 10¹⁹⁹', [3e199, 1e198, -2e199], [4e199, 5e197, 1e199], 0, [1e199, 2e199, 0], [-3e198, 0, 4e199]),
      turnDeck('entries near 10⁻¹⁹⁹', [6e-200, 2e-199, 0], [-8e-200, 1e-199, 5e-200], 0, [2e-199, 0, 1e-199], [1e-199, 3e-199, 0]),
      turnDeck('n = 1', [-7], [24], 0, [1], [2]),
      turnDeck('n = 12, k = 11', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1], 11, [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0], [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]),
      turnDeck('entries 10⁻¹⁵⁰ to 10¹⁵⁰', [1e150, 2, 3e-150], [-3e-150, 5, 7e150], 2, [1, 1e100, 1e-100], [2e-100, 3, 4e100]),
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(2, 8);
      const e = rng.int(-150, 150);
      const fig = () => r6(rng.uniform(-9.99, 9.99) * 10 ** (e + rng.int(-3, 3)));
      const row = () => Array.from({ length: n }, fig);
      decks.push(turnDeck(randName(k, { n }), row(), row(), rng.int(1, n) - 1, row(), row()));
    }
    return decks;
  },
  check: turnCheck,
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 902, size: 18, error: 0.125 },
  reference: {
    turn: `# Bureau standard routine: scales by the sum of the two sizes, then divides by the length
h = abs(x[k]) + abs(y[k])
if h == 0:
    c = 1
    s = 0
else:
    a = x[k] / h
    b = y[k] / h
    r = sqrt(a * a + b * b)
    c = a / r
    s = b / r
rotate(x, y, c, s)
return c, s
`,
    rotate: `# Bureau standard routine: brings c and s back to length 1 before every use
n = len(x)
r = sqrt(c * c + s * s)
cc = c / r
ss = s / r
for j in range(n):
    t = x[j]
    x[j] = cc * t + ss * y[j]
    y[j] = cc * y[j] - ss * t
`,
  },
  solutions: {
    intended: { sources: { turn: SRC.turn, rotate: SRC.rotate }, expect: 'pass' },
    naive: {
      sources: { turn: `r = sqrt(x[k] * x[k] + y[k] * y[k])\nc = x[k] / r\ns = y[k] / r\nrotate(x, y, c, s)\nreturn c, s\n`, rotate: SRC.rotate },
      expect: 'fail', failsOn: 'entries near 10¹⁹⁹',
    },
    'turned in place': {
      sources: { turn: SRC.turn, rotate: `x[:] = c * x + s * y\ny[:] = c * y - s * x\n` },
      expect: 'fail', failsOn: 'x[0] = 3, y[0] = 4',
    },
    'guarded for nothing to turn': {
      sources: { turn: `r = sqrt(x[k] * x[k] + y[k] * y[k])\nif r == 0:\n    c = 1\n    s = 0\nelse:\n    c = x[k] / r\n    s = y[k] / r\nrotate(x, y, c, s)\nreturn c, s\n`, rotate: SRC.rotate },
      expect: 'fail', failsOn: 'entries near 10⁻¹⁹⁹',
    },
    'divided by the larger, unguarded': {
      sources: { turn: SRC.turn.replace('if b == 0:\n    c = 1\n    s = 0\nelif abs(b) > abs(a):', 'if abs(b) > abs(a):'), rotate: SRC.rotate },
      expect: 'fail', failsOn: 'x[k] = y[k] = 0',
    },
    'scaled by the sum': {
      sources: { turn: `h = abs(x[k]) + abs(y[k])\nif h == 0:\n    c = 1\n    s = 0\nelse:\n    a = x[k] / h\n    b = y[k] / h\n    r = sqrt(a * a + b * b)\n    c = a / r\n    s = b / r\nrotate(x, y, c, s)\nreturn c, s\n`, rotate: SRC.rotate },
      expect: 'pass',
    },
    'vector unit with a spare figure each': {
      sources: { turn: SRC.turn, rotate: `n = len(x)\nfor j in range(n):\n    t = x[j]\n    x[j] = c * x[j] + s * y[j]\n    y[j] = c * y[j] - s * t\n` },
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
  if (nH === 0 && miss !== 0) return { ok: false, label: '|H − QR|', message: 'H is all zero, so Q·R must be all zero' };
  return worstOf([
    [ref.orthogonalityError(Q), STAIR_TOL, 'how far the columns of Q are from length 1 and right angles, in %,', PCT],
    [nH === 0 ? 0 : miss / nH, STAIR_TOL, 'the difference between Q·R and H, in % of |H|,', PCT],
  ]);
}

SRC.staircase = `n = len(H)
for i in range(n):
    Q[i, :] = 0
    Q[i, i] = 1
for k in range(n - 1):
    c, s = turn(H[k, k:], H[k + 1, k:], 0)
    rotate(Q[:k + 2, k], Q[:k + 2, k + 1], c, s)
`;

function stairDeck(rng, k, n) {
  const H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (j >= i - 1 ? r6(rng.uniform(-9.99, 9.99)) : 0)));
  return { name: randName(k, { n }), dims: { n }, inputs: { H }, cycleCap: stairCap(n) };
}

/** The control: a general triangularisation by turns, every entry below the diagonal, Q built as it goes. */
const ALL_BELOW = `n = len(H)
for i in range(n):
    Q[i, :] = 0
    Q[i, i] = 1
for k in range(n - 1):
    for i in range(k + 1, n):
        c, s = turn(H[k, k:], H[i, k:], 0)
        rotate(Q[:, k], Q[:, i], c, s)
`;

export const staircase = {
  id: 'staircase', chapter: 4, order: 8, title: 'STAIRCASE', optional: true,
  brief: card({
    ret: `Overwrite <code>H</code> with R on and above the diagonal, and fill <code>Q</code>, so that H = Q&middot;R for the H loaded, where the columns of Q have length 1 and are at right
angles to each other and R is upper triangular. Entries that you leave below the diagonal of H are ignored.`,
    budget: `At most 20n<sup>2</sup> + 60 cycles per deck (240 for n = 3, 2,940 for n = 12).`,
    given: `<code>H</code>, n by n (2 &le; n &le; 12), with zeros below the line just under the
diagonal: H[i,j] = 0 whenever i &gt; j + 1. Every number is zero or between
10<sup>&minus;3</sup> and 10<sup>3</sup> in size. <code>Q</code> (n by n) may hold old numbers when your routine starts: write every entry.`,
    accept: `|Q<sup>T</sup>Q &minus; I| &le; ${STAIR_TOL} and |H &minus; Q&middot;R| &le;
${STAIR_TOL} &times; |H| for the H loaded, where R is the part of the returned H on and above the
diagonal; and at most 20n<sup>2</sup> + 60 cycles. Q<sup>T</sup>Q is the matrix of dot products
Q[:,i]&middot;Q[:,j]; I is the identity matrix; ${FROB}.`,
    acceptPlain: `The columns of Q must have length 1 and be at right angles, and Q&middot;R must
rebuild H, each to within 0.01 %, inside the cycle limit.`,
    note: `You may call <code>c, s = turn(x, y, k)</code> and <code>rotate(x, y, c, s)</code>
(TURN). Once accepted, this routine is filed in the library as <code>staircase(H, Q)</code>.`,
    from: 'Royal Observatory, computing room',
    body: `<p>Matrices of a special shape: nothing below the diagonal except the line just under it, so the entries come down the left side like a staircase. They come in long runs, and we can
pay for only so much machine time per matrix.</p>`,
  }),
  hints: [
    `<p>On the deck <em>random 1, n = 12</em>, a routine that turns away every entry below the
diagonal one by one goes over the cycle limit of 2,940. Count the entries below the diagonal that
are not already 0: there are only n &minus; 1 of them, one per column, at H[k+1,k].</p>`,
    `<p>Call <code>turn</code> on rows k and k + 1 so that H[k+1,k] becomes 0. That clears column k
in one turn. The parts of those two rows to the left of column k are already 0 and stay 0, so
pass only H[k, k:] and H[k + 1, k:] to <code>turn</code>, with index 0 (the first entry of each of
those slices). Do this for k = 0 to n &minus; 2.</p>`,
    `<p>Write G<sub>k</sub> for turn k as an n by n matrix (it acts on rows k and k + 1). Then
G<sub>n&minus;2</sub>&middot;&hellip;&middot;G<sub>0</sub>&middot;H = R, and Q is the product of the
turns, transposed, in order: Q =
G<sub>0</sub><sup>T</sup>&middot;G<sub>1</sub><sup>T</sup>&middot;&hellip;&middot;G<sub>n&minus;2</sub><sup>T</sup>.
Start Q as the identity matrix (1 on the diagonal, 0 elsewhere). After turn k, call <code>rotate</code> on columns k and k + 1 of Q with the same c and s. Before turn k only rows 0 to k + 1 of
those two columns can be nonzero, so rotating Q[:k + 2, k] and Q[:k + 2, k + 1] is enough. These
turns are Givens rotations.</p>`,
  ],
  notes: {
    tips: [
      { id: 'cycle-cap', on: 'fault', kind: 'cycle-cap',
        html: `The deck stopped at its cycle limit of 20n<sup>2</sup> + 60. Only n &minus; 1 entries
below the diagonal are not already 0, so one turn per column is enough.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['turn', 'rotate'], dims: ['n'],
  routines: [{ name: 'staircase', params: [matrix('H', 'inout'), matrix('Q', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'three by three', dims: { n: 3 }, inputs: { H: [[3, 1, 2], [4, 2, -1], [0, 5, 1]] }, cycleCap: stairCap(3) },
      { name: 'already triangular', dims: { n: 3 }, inputs: { H: [[2, 1, 1], [0, 3, 1], [0, 0, 4]] }, cycleCap: stairCap(3) },
      { name: 'H[0, 0] = 0', dims: { n: 4 }, inputs: { H: [[0, 1, 2, 3], [2, 1, 0, 1], [0, 3, 0, 2], [0, 0, 1, 1]] }, cycleCap: stairCap(4) },
      { name: 'old numbers in Q', dims: { n: 3 }, inputs: { H: [[1, 2, 3], [1, 2, 3], [0, 1, 2]], Q: [[7, 7, 7], [7, 7, 7], [7, 7, 7]] }, cycleCap: stairCap(3) },
      { name: 'H all zero', dims: { n: 3 }, inputs: { H: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Q: [[7, 7, 7], [7, 7, 7], [7, 7, 7]] }, cycleCap: stairCap(3) },
    ];
    for (let k = 1; k <= 4; k++) decks.push(stairDeck(rng, k, k === 1 ? 12 : rng.int(5, 12)));
    return decks;
  },
  check: staircaseCheck,
  limits: { cyclesPerTest: stairCap(12) },
  par: { cycles: 3637, size: 7, error: 0.309 },
  reference: {
    staircase: `# Bureau standard routine: turns the whole of each column of Q, zeros and all
n = len(H)
for i in range(n):
    Q[i, :] = 0
    Q[i, i] = 1
for k in range(n - 1):
    c, s = turn(H[k, k:], H[k + 1, k:], 0)
    rotate(Q[:, k], Q[:, k + 1], c, s)
`,
  },
  solutions: {
    intended: { sources: { staircase: SRC.staircase }, expect: 'pass' },
    naive: { sources: { staircase: ALL_BELOW }, expect: 'fail', failsOn: 'random 1, n = 12' },
    'whole columns of Q': { sources: { staircase: SRC.staircase.replace('rotate(Q[:k + 2, k], Q[:k + 2, k + 1], c, s)', 'rotate(Q[:, k], Q[:, k + 1], c, s)') }, expect: 'pass' },
    'Q left as found': { sources: { staircase: SRC.staircase.replace('    Q[i, :] = 0\n', '') }, expect: 'fail', failsOn: 'old numbers in Q' },
    'Q turned the wrong way': {
      sources: { staircase: SRC.staircase.replace('rotate(Q[:k + 2, k], Q[:k + 2, k + 1], c, s)', 'rotate(Q[k, :], Q[k + 1, :], c, s)') },
      expect: 'fail', failsOn: 'three by three',
    },
  },
};

export const jobs = [survey, squareUp, nearlyParallel, curve, mirror, mirrors, turn, staircase];
