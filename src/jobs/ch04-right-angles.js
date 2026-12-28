// Chapter 4 · Least squares and QR (Mark III, 6 digits, vector unit and accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';

const P = 6;
const r6 = (x) => round(x, P);

export const chapter = {
  id: 'ch4', number: 4, title: 'Least squares and QR', machine: 'Mark III', precision: P,
  intro: `<p>Least squares (the x that makes b &minus; A&middot;x shortest when A has more rows than columns) and the QR factorization A = Q&middot;R, with R upper triangular and Q's columns orthonormal (each has length 1, and any two are orthogonal: their dot product is 0). The machine now keeps 6 significant digits, and <code>acc</code> 12.</p>`,
};

/** Random-deck names: the number of the deck and its size. */
const randName = (k, dims) => (dims.m !== undefined ? `random ${k}, ${dims.m} by ${dims.n}` : `random ${k}, n = ${dims.n}`);

/** Shared card wording: what ‖·‖ means in a detail line. */
const NORMS = `‖y‖ is the 2-norm (length) of a vector y and ‖M‖<sub>F</sub> the Frobenius norm of a matrix M, the square root of the sum of the squares of its entries`;

// ----------------------------------------------------------------------------- helpers

/** |M|: square root of the sum of the squares of all entries (overflow-safe). */
const fro = (M) => ref.normFro(M);
const colOf = (M, j) => M.map((row) => row[j]);

/**
 * A verdict from several measures, each with its own tolerance: reports the one nearest to
 * (or furthest over) its limit, so the scoreboard shows the measure that matters.
 */
// The answer also carries figures: [{ label, error }], every measure as a multiple of its own tolerance, in
// the order given (Infinity where it is not a finite number). The game ignores it; Frames names each one.
export function worstOf(parts, message = '') {
  const figures = parts.map(([q, tol, label]) => ({ label, error: q >= 0 && Number.isFinite(q) ? (tol > 0 ? q / tol : (q === 0 ? 0 : Infinity)) : Infinity }));
  let best = null;
  for (const [q, tol, label, opts] of parts) {
    if (!(q >= 0) || !Number.isFinite(q)) return { ...verdict(q, tol, label, message, opts), figures };
    if (!best || q / tol > best[0] / best[1]) best = [q, tol, label, opts];
  }
  return { ...verdict(best[0], best[1], best[2], message, best[3]), figures };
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
  return verdict(worst / scale, SURVEY_TOL, 'the largest |A[:, j]·(b − A·x)| ÷ (‖A‖_F·‖b‖)');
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
    summary: 'Least-squares solution of an overdetermined system',
    task: `Fill <code>x</code> with the least-squares solution of A&middot;x &asymp; b: the x that makes
the sum of the squares of the residual b &minus; A&middot;x as small as possible. A has more rows than
columns (the system is overdetermined).`,
    accept: `The residual b &minus; A&middot;x is orthogonal to every column of A (dot product 0), to
within 0.1% of ‖A‖<sub>F</sub>&middot;‖b‖.`,
    detail: `<p>For every column j: |A[:, j]&middot;(b &minus; A&middot;x)| &le; ${SURVEY_TOL} &times;
‖A‖<sub>F</sub> &times; ‖b‖, where ${NORMS}. At the least-squares solution these dot products are
exactly 0. No column of A is close to a linear combination of the others: ‖A&middot;y‖ &ge;
‖A‖<sub>F</sub>&middot;‖y‖ / ${SURVEY_APART} for every y.</p>`,
  }),
  intro: [
    { name: '6 significant digits',
      text: `Reals now keep 6 significant digits. A statement that assigns to <code>acc</code> works to 12.`,
      code: `t = 1 / 3      # 0.333333\nacc = 1 / 3    # 0.333333333333` },
  ],
  hints: [
    `<p>On <em>one length, 4 readings</em>, A is a column of four 1s and b = (10.24, 10.41, 10.33,
10.18). The least-squares x[0] is their average, 10.29, which makes the residuals add up to 0;
solving the first row alone gives 10.24.</p>`,
    `<p>Written out, A[:, j]&middot;(b &minus; A&middot;x) = 0 for j = 0, &hellip;, n &minus; 1 is n
linear equations in x: &Sigma;<sub>k</sub> (A[:, j]&middot;A[:, k])&middot;x[k] = A[:, j]&middot;b.</p>`,
    `<p>Set <code>G[j, k] = dot(A[:, j], A[:, k])</code> and <code>z[j] = dot(A[:, j], b)</code>, then
call <code>gsolve(G, z, x)</code>. These are the normal equations, A<sup>T</sup>A&middot;x =
A<sup>T</sup>b.</p>`,
  ],
  precision: P, features: ['acc'], library: ['gsolve'], dims: ['m', 'n'],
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
  return worstOf([[orth, ORTH_TOL, '‖QᵀQ − I‖_F'], [fac, FAC_TOL, '‖A − Q·R‖_F ÷ ‖A‖_F, in %,', PCT]]);
}

const qrTask = `Fill <code>Q</code> (m by n) and <code>R</code> (n by n, upper triangular: stored only
on and above the diagonal) with the QR factorization of A: Q&middot;R = A and the columns of Q are
orthonormal (each has length 1 and is orthogonal to the others).`;
const qrAccept = `Q<sup>T</sup>Q is within ${ORTH_TOL} of the identity, and Q&middot;R within 0.01% of A,
in the Frobenius norm.`;
const qrDetail = `‖Q<sup>T</sup>Q &minus; I‖<sub>F</sub> &le; ${ORTH_TOL} and ‖A &minus;
Q&middot;R‖<sub>F</sub> &le; ${FAC_TOL} &times; ‖A‖<sub>F</sub>, where Q<sup>T</sup>Q holds the dot
products Q[:, i]&middot;Q[:, j], I is the identity and ‖M‖<sub>F</sub> is the Frobenius norm of M, the
square root of the sum of the squares of its entries.`;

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
    summary: "QR factorization: A = Q·R, Q's columns orthonormal",
    task: qrTask,
    accept: qrAccept,
    detail: `<p>${qrDetail} The columns of A point in clearly different directions: with each scaled
to length 1 (matrix B), ‖B&middot;y‖ &ge; ‖y‖ / ${SQUARE_APART} for every y.</p>`,
  }),
  hints: [
    `<p>On <em>two columns</em>, A's columns are (3, 4, 0) and (7, 1, 12). Their dot product is 25, so
scaling each to length 1 does not make them orthogonal: Q[:, 0] = (0.6, 0.8, 0) with R[0, 0] = 5,
but Q[:, 1] needs more work.</p>`,
    `<p>For a column a and a vector q of length 1, a &minus; (q&middot;a)&middot;q is orthogonal to q
(it is a minus its projection onto q). Here q&middot;a = 5 and a &minus; 5q = (4, &minus;3, 12), of length 13, so R[0, 1] = 5,
R[1, 1] = 13 and Q[:, 1] = (4, &minus;3, 12) / 13.</p>`,
    `<p>For each k, start from A[:, k]; for every i &lt; k set R[i, k] = Q[:, i]&middot;A[:, k] and
subtract R[i, k]&middot;Q[:, i]; then R[k, k] is the length of what is left and Q[:, k] is what is
left divided by R[k, k]. This is the Gram&ndash;Schmidt process.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['m', 'n'],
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
    summary: 'SQUARE UP again, with nearly parallel columns',
    task: qrTask,
    accept: qrAccept,
    detail: `<p>${qrDetail} Some columns of A are nearly parallel, but none is exactly a linear
combination of the others: with each scaled to length 1 (matrix B), ‖B&middot;y‖ &ge; ‖y‖ /
${PARALLEL_APART} for every y.</p>`,
  }),
  hints: [
    `<p>With Gram&ndash;Schmidt as in SQUARE UP (R[i, k] = Q[:, i]&middot;A[:, k]), <em>three nearly
parallel</em> (columns (1, e, 0, 0), (1, 0, e, 0) and (1, 0, 0, e), e = 0.0041) fails with
‖Q<sup>T</sup>Q &minus; I‖<sub>F</sub> = 0.15.
After the run, <code>dot(Q[:, 1], Q[:, 2])</code> in Try gives &minus;0.11, not 0.</p>`,
    `<p>Column 2 is almost all made of its parts along Q[:, 0] and Q[:, 1], so what is left is a small
difference of large numbers, and the subtraction cancels most of its digits. Each part is measured
on the original column as if Q[:, 0] and Q[:, 1] were exactly orthogonal, and in 6 digits they are
not.</p>`,
    `<p>Measure each part on what is left: start with Q[:, k] = A[:, k], and for i = 0, &hellip;,
k &minus; 1 set R[i, k] = Q[:, i]&middot;Q[:, k], then subtract R[i, k]&middot;Q[:, i] from Q[:, k].
This is modified Gram&ndash;Schmidt; doing the whole removal twice also works, at twice the cost.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['m', 'n'],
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
  return verdict(ref.norm2(ref.sub(mem.c, cs)) / ref.norm2(cs), CURVE_TOL, '‖c − best c‖ ÷ ‖best c‖, in %,', '', PCT);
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
    summary: 'Least-squares fit of a polynomial to readings',
    task: `Fill <code>c</code> with the coefficients of the least-squares polynomial p(t) = c[0] +
c[1]&middot;t + &hellip; + c[n&minus;1]&middot;t<sup>n&minus;1</sup>, n = len(c): the one that makes
&Sigma;<sub>i</sub> (y[i] &minus; p(t[i]))<sup>2</sup> as small as possible.`,
    accept: `‖c &minus; c&#770;‖ is at most 0.1% of ‖c&#770;‖, where c&#770; is the least-squares c.`,
    detail: `<p>c&#770; is computed in double precision, and ‖y‖ is the 2-norm (length) of a vector y.</p>`,
  }),
  intro: [
    { name: 'survey(A, b, x, G, z)',
      text: `From SURVEY: x is the least-squares solution of A&middot;x &asymp; b, by the normal equations. G (n by n) and z (n) are its scratch.`,
      code: `survey(A, y, c, G, z)` },
    { name: 'orthonorm(A, Q, R)',
      text: `From NEARLY PARALLEL: fills Q and R with the QR factorization of A by modified Gram&ndash;Schmidt.`,
      code: `orthonorm(A, Q, R)` },
  ],
  hints: [
    `<p>Filling A with A[i, j] = t[i]<sup>j</sup> and calling <code>survey</code> misses on <em>degree 7,
12 readings</em> (20&middot;e<sup>t</sup>, 8 coefficients) by 0.6% or more, against 0.1% allowed. The columns 1, t, &hellip;, t<sup>7</sup> are nearly parallel, like those of
<em>powers of t, 10 by 8</em> in NEARLY PARALLEL.</p>`,
    `<p>If A = Q&middot;R with Q's columns orthonormal, the least-squares c solves the upper
triangular system R&middot;c = z with z[j] = Q[:, j]&middot;y. This never forms the normal equations'
matrix G = A<sup>T</sup>A, whose condition number in the 2-norm is the square of A's.</p>`,
    `<p>Call <code>orthonorm(A, Q, R)</code>, copy y into w, and for each j set z[j] = Q[:, j]&middot;w
and subtract z[j]&middot;Q[:, j] from w, as modified Gram&ndash;Schmidt does (z[j] = Q[:, j]&middot;y
can fail, as in NEARLY PARALLEL). Then solve R&middot;c = z by back substitution, or with
<code>backsolve(R, z, c)</code>. This is least squares by QR factorization.</p>`,
  ],
  precision: P, features: ['acc'], library: ['survey', 'orthonorm', 'backsolve', 'gsolve'], dims: ['m', 'n'],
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
  if (alpha === undefined || beta === undefined) return { ok: false, message: 'mirror returned no alpha and beta: end it with return alpha, beta' };
  const vv = ref.dot(v, v);
  if (!(vv > 0)) return { ok: false, message: 'v is all zero, so it describes no reflection' };
  if (!(Math.abs(v[0]) >= 1e-100 * ref.norm2(v))) return { ok: false, label: '|v[0]| / ‖v‖', message: '|v[0]| is below 10⁻¹⁰⁰·‖v‖, and TRIANGLE BY MIRRORS divides by v[0]' };
  const nx = ref.norm2(x);
  const vx = ref.dot(v, x);
  const hx = x.map((xi, i) => xi - beta * v[i] * vx - (i === 0 ? alpha : 0));
  const eMirror = Math.abs(beta * vv / 2 - 1);
  const eMap = ref.norm2(hx) / nx;
  return verdict(Math.max(eMirror, eMap), MIRROR_TOL, 'the larger of |beta·(v·v)/2 − 1| and ‖H·x − (alpha, 0, …, 0)‖ ÷ ‖x‖, in %,', '', PCT);
}

export const mirror = {
  id: 'mirror', chapter: 4, order: 5, title: 'MIRROR',
  brief: card({
    summary: 'Find a reflection that sends x onto the first axis',
    task: `Find alpha, beta and v so that the reflection H&middot;y = y &minus;
beta&middot;v&middot;(v&middot;y) sends x to (alpha, 0, &hellip;, 0), with beta&middot;(v&middot;v) = 2
(which makes H orthogonal: it mirrors y across the plane orthogonal to v). Write v into <code>v</code>
and <code>return alpha, beta</code>.`,
    accept: `beta&middot;(v&middot;v) and H&middot;x right to within 0.005%, and |v[0]| &ge;
10<sup>&minus;100</sup>&middot;‖v‖.`,
    detail: `<p>|beta&middot;(v&middot;v)/2 &minus; 1| &le; ${MIRROR_TOL} and ‖H&middot;x &minus; (alpha, 0,
&hellip;, 0)‖ &le; ${MIRROR_TOL} &times; ‖x‖, where ‖y‖ is the 2-norm (length) of a vector y.
TRIANGLE BY MIRRORS divides by v[0], hence the bound on it.</p>`,
  }),
  hints: [
    `<p>On <em>x = (3, 4)</em>: a reflection keeps lengths and ‖x‖ = 5, so alpha is 5 or &minus;5, and v
points along x &minus; (alpha, 0). alpha = 5 gives v = (&minus;2, 4), alpha = &minus;5 gives
v = (8, 4), and in both beta = 2/(v&middot;v).</p>`,
    `<p>On <em>near the axis, x[0] &gt; 0</em> (x = (2, 0.003, 0.004)), alpha = ‖x‖ makes
v[0] = 2 &minus; 2.00000625, which in 6 digits is 2 &minus; 2.00001 = &minus;0.00001, not
&minus;0.00000625: cancellation leaves no correct digit. On <em>near the axis, x[0] &lt; 0</em> the same choice adds two numbers of the
same sign and loses nothing.</p>`,
    `<p>Take alpha = &minus;sign(x[0])&middot;‖x‖ (sign(0) is 1), so that v[0] = x[0] &minus; alpha never
cancels, even with x on the axis; then v[1:] = x[1:] and beta = 2/(v&middot;v). This is the Householder
reflection, with the sign of alpha chosen to avoid cancellation.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['n'],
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
  const parts = [[orth, MIRRORS_TOL, '‖QᵀQ − I‖_F for the stored reflections, in %,', PCT], [fac, MIRRORS_TOL, '‖A − Q·R‖_F ÷ ‖A‖_F, in %,', PCT]];
  if (nb === 0) { if (eb !== 0) return { ok: false, label: '‖b − Qᵀb‖', message: 'b is all zero, so it must come back all zero' }; } else parts.push([eb / nb, MIRRORS_TOL, '‖b − Qᵀb‖ ÷ ‖b‖, in %,', PCT]);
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
    summary: 'Make A upper triangular with reflections, in place',
    task: `Bring A to upper triangular form R with reflections H<sub>0</sub>, &hellip;,
H<sub>n&minus;1</sub>, and apply the same reflections to b. Leave R on and above A's diagonal; below
it, column j holds reflection j's vector, scaled so that its entry j is 1 (not stored), with its beta
in <code>beta[j]</code>.`,
    accept: `The reflections read back from A and beta are orthogonal and take the original A to R and
the original b to the new b, each to within 0.04%.`,
    detail: `<p>Reflection j is H<sub>j</sub>&middot;y = y &minus; beta[j]&middot;u&middot;(u&middot;y) with
u = (0, &hellip;, 0, 1, A[j + 1, j], &hellip;, A[m &minus; 1, j]), the 1 in row j; beta[j] = 0 is
allowed for a column that needs no reflection. With Q = H<sub>0</sub>&middot;H<sub>1</sub>&middot;&hellip;&middot;H<sub>n&minus;1</sub>:
‖Q<sup>T</sup>Q &minus; I‖<sub>F</sub> &le; ${MIRRORS_TOL}, ‖A &minus; Q&middot;R‖<sub>F</sub> &le;
${MIRRORS_TOL} &times; ‖A‖<sub>F</sub> and ‖b &minus; Q<sup>T</sup>b<sub>loaded</sub>‖ &le;
${MIRRORS_TOL} &times; ‖b<sub>loaded</sub>‖, where ${NORMS}. If the original b is all zero, b must
come back all zero.</p>`,
  }),
  intro: [
    { name: 'alpha, bj = mirror(x, v)',
      text: `From MIRROR: the Householder reflection that sends x to (alpha, 0, &hellip;, 0). Pass it parts of arrays: it writes v into yours. Its results go into plain variables, not array entries.`,
      code: `alpha, bj = mirror(A[:, 0], v)    # writes all of v` },
  ],
  hints: [
    `<p>On <em>by hand, two columns</em> (columns (3, 4, 0) and (1, 2, 5), b = (1, 1, 1)),
<code>mirror(A[:, 0], v)</code> gives the reflection that sends column 0 to (alpha, 0, 0). Column 1
and b must be reflected too; then the same problem remains on rows 1 and 2 of column 1.</p>`,
    `<p>A reflection is applied as y &minus; beta&middot;v&middot;(v&middot;y), one dot product and one vector
update, on rows j and below only. The vector v / v[j] with beta&middot;v[j]<sup>2</sup> is the same
reflection as v with beta, and has 1 in row j.</p>`,
    `<p>For each j: <code>alpha, bj = mirror(A[j:, j], v[j:])</code>; for k &gt; j,
A[j:, k] -= bj&middot;(v[j:]&middot;A[j:, k])&middot;v[j:], and the same for b[j:]; then A[j, j] = alpha,
A[j + 1:, j] = v[j + 1:] / v[j] and beta[j] = bj&middot;v[j]<sup>2</sup>. This is Householder QR
factorization.</p>`,
  ],
  precision: P, features: ['acc'], library: ['mirror'], dims: ['m', 'n'],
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
  if (c === undefined || s === undefined) return { ok: false, message: 'turn returned no c and s: end it with return c, s' };
  const L = info.loaded, k = test.inputs.k;
  const a = L.x[k], b = L.y[k];
  const turned = (x, y) => [x.map((v, j) => c * v + s * y[j]), x.map((v, j) => -s * v + c * y[j])];
  const [x1, y1] = turned(L.x, L.y), [u1, w1] = turned(L.u, L.w);
  const h = Math.hypot(a, b);
  const zeroed = h === 0 ? 0 : Math.abs(-s * (a / h) + c * (b / h));
  return worstOf([
    [Math.abs(c * c + s * s - 1), TURN_TOL, '|c² + s² − 1|, in %,', PCT],
    [zeroed, TURN_TOL, '|new y[k]| ÷ √(x[k]² + y[k]²), in %,', PCT],
    [Math.max(rowsError(mem.x, x1, L.x, L.y), rowsError(mem.y, y1, L.x, L.y)), TURN_TOL, 'the worst rotated entry of x or y, in % of |x[j]| + |y[j]|,', PCT],
    [Math.max(rowsError(mem.u, u1, L.u, L.w), rowsError(mem.w, w1, L.u, L.w)), TURN_TOL, 'the worst rotated entry of u or w (rotate), in % of |u[j]| + |w[j]|,', PCT],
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
    summary: 'Rotate two rows so that one entry becomes zero',
    task: `Write <code>turn(x, y, k)</code>: choose c, s with c<sup>2</sup> + s<sup>2</sup> = 1 that make
y[k] zero, apply that rotation to x and y (it may call <code>rotate</code>), and <code>return c,
s</code>. Write <code>rotate(x, y, c, s)</code>, which applies the plane rotation [[c, s], [&minus;s,
c]] to x and y: each (x[j], y[j]) becomes (c&middot;x[j] + s&middot;y[j], &minus;s&middot;x[j] +
c&middot;y[j]).`,
    accept: `c<sup>2</sup> + s<sup>2</sup> = 1, the new y[k] = 0, and every rotated entry right, each to
within 0.01% of the numbers involved.`,
    inputs: `Entries are 0 or between 10<sup>&minus;200</sup> and 10<sup>200</sup> in size. Each test runs
<code>c, s = turn(x, y, k)</code>, then <code>rotate(u, w, c, s)</code>.`,
    detail: `<p>|c<sup>2</sup> + s<sup>2</sup> &minus; 1| &le; ${TURN_TOL}; |&minus;s&middot;x[k] +
c&middot;y[k]| &le; ${TURN_TOL} &times; &radic;(x[k]<sup>2</sup> + y[k]<sup>2</sup>); and each rotated
entry of x and y within ${TURN_TOL} &times; (|x[j]| + |y[j]|) of the exact rotation by the c and s
returned (exactly 0 where x[j] = y[j] = 0), and likewise for u and w.</p>`,
  }),
  intro: [
    { name: 'Number range',
      text: `Nonzero reals lie between 10<sup>&minus;300</sup> and about 10<sup>301</sup> in size. A larger result stops the machine with overflow; a smaller one underflows to 0.`,
      code: `a = 3e199 * 4e199      # overflow\nb = 3e-199 * 4e-199    # 0` },
  ],
  hints: [
    `<p>On <em>x[0] = 3, y[0] = 4</em>, c = 0.6 and s = 0.8 rotate x into (5, 2.2, 0.4) and y into
(0, 0.4, &minus;2.2). Writing <code>x[:] = c * x + s * y</code> before y uses the new x: keep each
old x[j] until y[j] is done.</p>`,
    `<p>With r = &radic;(x[k]<sup>2</sup> + y[k]<sup>2</sup>), x[k]&middot;x[k] overflows on <em>entries
near 10¹⁹⁹</em>, the squares underflow to 0 on <em>entries near 10⁻¹⁹⁹</em>, and <em>x[k] = y[k] = 0</em>
gives 0/0. In the first two, r itself (5&times;10<sup>199</sup> and 10<sup>&minus;199</sup>) is an
ordinary number.</p>`,
    `<p>If y[k] = 0, use c = 1, s = 0; otherwise, if |x[k]| &ge; |y[k]|, set t = y[k]/x[k],
c = 1/&radic;(1 + t&middot;t), s = t&middot;c, and if not, t = x[k]/y[k], s = 1/&radic;(1 + t&middot;t),
c = t&middot;s. These are Givens rotations, computed without squaring x[k] or y[k].</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['n'],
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
  if (nH === 0 && miss !== 0) return { ok: false, label: '‖H − Q·R‖_F', message: 'H is all zero, so Q·R must be all zero' };
  return worstOf([
    [ref.orthogonalityError(Q), STAIR_TOL, '‖QᵀQ − I‖_F, in %,', PCT],
    [nH === 0 ? 0 : miss / nH, STAIR_TOL, '‖H − Q·R‖_F ÷ ‖H‖_F, in %,', PCT],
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
    summary: 'QR factorization of an upper Hessenberg matrix',
    task: `Overwrite H with R (upper triangular) on and above its diagonal, and fill <code>Q</code> so
that Q&middot;R is the original H, with Q's columns orthonormal. What you leave below H's diagonal is
ignored.`,
    accept: `Q<sup>T</sup>Q and Q&middot;R right to within 0.01%.`,
    limit: `20n<sup>2</sup> + 60 cycles per test, n = len(H): 240 for n = 3, 2,940 for n = 12.`,
    inputs: `H is upper Hessenberg: H[i, j] = 0 whenever i &gt; j + 1, so only the diagonal just below
the main one can be nonzero below it. Q can start with old numbers in it.`,
    detail: `<p>‖Q<sup>T</sup>Q &minus; I‖<sub>F</sub> &le; ${STAIR_TOL} and ‖H &minus;
Q&middot;R‖<sub>F</sub> &le; ${STAIR_TOL} &times; ‖H‖<sub>F</sub>, with R the part of the returned H
on and above the diagonal and ‖M‖<sub>F</sub> the Frobenius norm, the square root of the sum of the
squares of M's entries. When H is all zero, Q&middot;R must be all zero.</p>`,
  }),
  intro: [
    { name: 'c, s = turn(x, y, k)',
      text: `From TURN: applies to x and y the Givens rotation that makes y[k] zero, and returns its c and s.`,
      code: `c, s = turn(H[0, :], H[1, :], 0)    # H[1, 0] becomes 0` },
    { name: 'rotate(x, y, c, s)',
      text: `From TURN: applies the rotation c, s to x and y.`,
      code: `c, s = turn(H[0, :], H[1, :], 0)\nrotate(Q[:, 0], Q[:, 1], c, s)    # the same turn` },
  ],
  hints: [
    `<p>Rotating away every entry below the diagonal, zeros included, goes over the limit on <em>random 1,
n = 12</em> (2,940 cycles). Only n &minus; 1 of those entries can be nonzero, one per column, at H[k + 1, k].</p>`,
    `<p>For k = 0, &hellip;, n &minus; 2, <code>turn(H[k, k:], H[k + 1, k:], 0)</code> clears
H[k + 1, k]; the entries left of column k in those two rows are already 0, up to rounding. Start Q as the identity
and apply the same rotation to its columns k and k + 1 with <code>rotate</code>.</p>`,
    `<p>Before turn k only rows 0 to k + 1 of those two columns of Q can be nonzero, so
<code>rotate(Q[:k + 2, k], Q[:k + 2, k + 1], c, s)</code> is enough and cheaper. This is QR
factorization of a Hessenberg matrix by n &minus; 1 Givens rotations.</p>`,
  ],
  precision: P, features: ['acc'], library: ['turn', 'rotate'], dims: ['n'],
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
