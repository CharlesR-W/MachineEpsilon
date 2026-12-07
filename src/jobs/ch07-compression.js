// Chapter 7 · Low-rank approximation (Mark IV, 7 digits, vector unit and accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';
import { worstOf, randomOrthogonal, singularValues } from './ch04-right-angles.js';

const P = 7;
const r7 = (x) => round(x, P);

export const chapter = {
  id: 'ch7', number: 7, title: 'Low-rank approximation', machine: 'Mark IV', precision: P,
  intro: `<p>The best rank-k approximation to an m &times; n matrix A is the matrix of rank at most k closest to A in the Frobenius norm (the square root of the sum of the squares of the entries). A's singular value decomposition writes A as a sum of rank-one terms &sigma;&middot;u&middot;v&#7488;, with singular values &sigma;<sub>1</sub> &ge; &sigma;<sub>2</sub> &ge; &hellip; &ge; 0 and orthonormal u's and v's, and the best rank-k approximation is the sum of the first k. Each term takes m + n + 1 numbers instead of m&middot;n.</p>`,
};

// ----------------------------------------------------------------------------- helpers

const fro = (M) => ref.normFro(M);

/**
 * For each j ≤ k: how much worse the picture made of the first j layers is than the best picture
 * that any j layers could make, as sqrt(max(0, |A − layers|² − best²)) / |A|.
 * layers: [{ s, u, v }] in order. best² for j layers is the sum of the squares of A's singular
 * values after the j-th.
 */
export function layerExcess(A, layers) {
  const sv = singularValues(A);
  const nA = fro(A);
  // work on A / |A| so that nothing overflows and the comparison is scale-free
  const B = A.map((row) => row.map((x) => x / nA));
  const sv2 = sv.map((x) => (x / nA) ** 2);
  const worst = [];
  for (let j = 0; j < layers.length; j++) {
    const { s, u, v } = layers[j];
    for (let i = 0; i < B.length; i++) for (let c = 0; c < B[0].length; c++) B[i][c] -= (s / nA) * u[i] * v[c];
    const best2 = sv2.slice(j + 1).reduce((a, x) => a + x, 0);
    const e2 = fro(B) ** 2;
    worst.push(Math.sqrt(Math.max(0, e2 - best2)));
  }
  return worst;
}

/** The layers of A, strongest first: [{ s, u, v }] from the eigen-decomposition of AᵀA (float64). */
export function layersOf(A) {
  const n = A[0].length;
  const { values, vectors } = ref.symEig(ref.matmul(ref.transpose(A), A));
  const out = [];
  for (let k = n - 1; k >= 0; k--) {
    const s = Math.sqrt(Math.max(values[k], 0));
    if (!(s > 0)) break;
    const v = vectors.map((row) => row[k]);
    out.push({ s, u: ref.matvec(A, v).map((x) => x / s), v });
  }
  return out;
}

const SHARE = 1e-3;   // RANK ONE: the leading pattern's least share of a row or column that counts
const LONG = 0.2;     // RANK ONE: rows and columns shorter than this fraction of |A| do not count
                      // (the longest column and the longest row are at least |A|/4 long, so always count)
const K_SHARE = 1e-2; // RANK K, for each layer on the exact remainder: ten times RANK ONE's share, and
const K_LONG = 0.05;  // a quarter of its length cutoff. A margin, not a proof: with RANK K's layers within
                      // 10⁻² of the first, the computed remainders have differed from the exact ones by
                      // at most about 4·10⁻⁴ of their size in stress tests, and the shares rankone was
                      // handed never fell below 0.0100 (see test/curriculum-ch07.test.js)

/**
 * How thoroughly A's leading pattern runs through it, as the cards state it: over every row and
 * column at least LONG·|A| long, the least ratio of the best one-layer picture's part of that row or
 * column to the row's or column's own length.
 */
export function leadingShare(A, long = LONG) {
  const [top] = layersOf(A);
  if (!top) return 0;
  const nA = fro(A);
  let least = Infinity;
  for (let j = 0; j < A[0].length; j++) {
    const len = ref.norm2(A.map((row) => row[j]));
    if (len >= long * nA) least = Math.min(least, top.s * Math.abs(top.v[j]) / len);
  }
  for (let i = 0; i < A.length; i++) {
    const len = ref.norm2(A[i]);
    if (len >= long * nA) least = Math.min(least, top.s * Math.abs(top.u[i]) / len);
  }
  return least;
}

/** For j = 1…k, leadingShare of what is left of A once its best j − 1 layers are taken away. */
export function layerShares(A, k, long = K_LONG) {
  const layers = layersOf(A), out = [];
  const B = A.map((row) => row.slice());
  for (let j = 0; j < k; j++) {
    out.push(leadingShare(B, long));
    const { s, u, v } = layers[j];
    for (let i = 0; i < B.length; i++) for (let c = 0; c < B[0].length; c++) B[i][c] -= s * u[i] * v[c];
  }
  return out;
}

/**
 * A plate U·diag(sig)·Vᵀ with random U, V, scaled down if need be so that no shade exceeds 999,
 * rounded to 7 figures, shades below 10⁻³ set to zero; drawn again until its first k layers
 * each run through what is left of it as the cards promise.
 */
function plate(rng, m, n, sig, k = 1) {
  for (;;) {
    const U = randomOrthogonal(rng, m), W = randomOrthogonal(rng, n);
    const A = Array.from({ length: m }, (_, i) => Array.from({ length: n }, (_, j) => {
      let s = 0; for (let q = 0; q < sig.length; q++) s += U[i][q] * sig[q] * W[j][q];
      return s;
    }));
    const top = Math.max(...A.flat().map(Math.abs));
    const f = top > 999 ? 999 / top : 1;
    const P7 = A.map((row) => row.map((x) => { const v = round(x * f, P); return Math.abs(v) < 1e-3 ? 0 : v; }));
    if (Math.min(...layerShares(P7, k)) >= K_SHARE) return P7;
  }
}

/** A deck name not yet used in decks: the name itself, or the name with (2), (3), … appended. */
function uniqueName(decks, name) {
  let out = name;
  for (let c = 2; decks.some((d) => d.name === out); c++) out = `${name} (${c})`;
  return out;
}

// ----------------------------------------------------------------------------- sources

export const SRC = {
  rankone: `m, n = A.shape
big = 0
q = 0
for j in range(n):
    t = dot(A[:, j], A[:, j])
    if t > big:
        big = t
        q = j
u[:] = A[:, q] / sqrt(big)
sigma = 0
for it in range(1000):
    d = 0
    for j in range(n):
        t = dot(A[:, j], u)
        d += (t - sigma * v[j]) * (t - sigma * v[j])
        v[j] = t
    sigma = sqrt(dot(v, v))
    v /= sigma
    for i in range(m):
        u[i] = dot(A[i, :], v)
    sigma = sqrt(dot(u, u))
    u /= sigma
    if d <= 1e-10 * sigma * sigma:
        return sigma
return sigma
`,
  rankk: `m, k = U.shape
for j in range(k):
    s = rankone(A, U[:, j], V[:, j])
    for i in range(j):
        U[:, j] -= dot(U[:, i], U[:, j]) * U[:, i]
        V[:, j] -= dot(V[:, i], V[:, j]) * V[:, i]
    U[:, j] /= sqrt(dot(U[:, j], U[:, j]))
    V[:, j] /= sqrt(dot(V[:, j], V[:, j]))
    S[j] = s
    for i in range(m):
        A[i, :] -= (s * U[i, j]) * V[:, j]
`,
};

// ----------------------------------------------------------------------------- 7.1 RANK ONE

const ONE_TOL = 1e-4;
const ONE_GAP = 0.95;

function rankOneCheck(test, mem, info) {
  const A = info.loaded.A, { u, v, sigma } = mem;
  if (sigma === undefined) return { ok: false, message: 'sigma was not returned: end with return sigma' };
  const [ex] = layerExcess(A, [{ s: sigma, u, v }]);
  return worstOf([
    [Math.abs(ref.norm2(u) - 1), ONE_TOL, '|‖u‖ − 1|'],
    [Math.abs(ref.norm2(v) - 1), ONE_TOL, '|‖v‖ − 1|'],
    [ex, ONE_TOL, '√(‖A − σ·u·vᵀ‖_F² − best²) ÷ ‖A‖_F'],
  ]);
}

/** The control for a fixed number of rounds. */
const FIXED_ROUNDS = (n) => SRC.rankone.replace('for it in range(1000):', `for it in range(${n}):`).replace('    if d <= 1e-10 * sigma * sigma:\n        return sigma\n', '');

export const rankOne = {
  id: 'rank-one', chapter: 7, order: 1, title: 'RANK ONE',
  brief: card({
    summary: 'Best rank-one approximation σ·u·vᵀ to a matrix',
    task: `Set <code>u</code> and <code>v</code> to unit vectors and return <code>sigma</code> so that the rank-one matrix &sigma;&middot;u&middot;v&#7488; (entries &sigma;&middot;u[i]&middot;v[j]) is the best rank-one approximation to A: as close to A in the Frobenius norm as any rank-one matrix. That matrix is &sigma;<sub>1</sub>&middot;u<sub>1</sub>&middot;v<sub>1</sub>&#7488;, the leading term of A's singular value decomposition: &sigma;<sub>1</sub> is the largest singular value, and u<sub>1</sub> and v<sub>1</sub> its left and right singular vectors.`,
    accept: `‖u‖ and ‖v‖ within ${ONE_TOL} of 1, and ‖A &minus; &sigma;&middot;u&middot;v&#7488;‖<sub>F</sub>&sup2; at most best&sup2; + (${ONE_TOL} &times; ‖A‖<sub>F</sub>)&sup2;, where best is the least distance from A to a rank-one matrix.`,
    inputs: `&sigma;<sub>2</sub> &le; ${ONE_GAP}&middot;&sigma;<sub>1</sub>, and the term &sigma;<sub>1</sub>&middot;u<sub>1</sub>&middot;v<sub>1</sub>&#7488; has a part in every long row and column of A.`,
    detail: `<p>‖M‖<sub>F</sub> is the Frobenius norm &radic;(&Sigma; M[i, j]&sup2;), and ‖y‖ the 2-norm (length) of a vector y. A's singular value decomposition writes A = &sigma;<sub>1</sub>&middot;u<sub>1</sub>&middot;v<sub>1</sub>&#7488; + &sigma;<sub>2</sub>&middot;u<sub>2</sub>&middot;v<sub>2</sub>&#7488; + &hellip; with singular values &sigma;<sub>1</sub> &ge; &sigma;<sub>2</sub> &ge; &hellip; &ge; 0 and orthonormal u<sub>i</sub> and v<sub>i</sub>. best = &radic;(&sigma;<sub>2</sub>&sup2; + &sigma;<sub>3</sub>&sup2; + &hellip;), worked out in double precision for A as sent.</p>
<p>Long: at least ${LONG} &times; ‖A‖<sub>F</sub>. In each long column j, &sigma;<sub>1</sub>&middot;|v<sub>1</sub>[j]| is at least ${SHARE} times the column's length, and in each long row i, &sigma;<sub>1</sub>&middot;|u<sub>1</sub>[i]| is at least ${SHARE} times the row's length.</p>`,
  }),
  hints: [
    `<p>On <em>exactly one layer</em> (rows 1, 2 and 3 times the row 2, 1, 0, &minus;1), A has rank one: v is that row scaled to length 1, u is (1, 2, 3) scaled to length 1, and &sigma; = ‖A‖<sub>F</sub>. In general, given v the best &sigma;&middot;u is A&middot;v, and given u the best &sigma;&middot;v is A&#7488;&middot;u.</p>`,
    `<p>So alternate: v from u, then u from v, each time taking &sigma; as the new vector's length and scaling it to 1. Stop when ‖A&#7488;&middot;u &minus; &sigma;&middot;v‖ &le; 10<sup>&minus;5</sup>&middot;&sigma; for the v you have; &sigma; alone settles too early (on <em>two nearly equal layers</em>, &sigma;<sub>1</sub> = 600 and &sigma;<sub>2</sub> = 565, it settles long before u and v).</p>`,
    `<p>A start orthogonal to u<sub>1</sub> never gains a part of it: on <em>checkerboard</em>, a u with equal entries settles on &sigma;<sub>2</sub> and its singular vectors. Start from the longest column of A scaled to length 1, which always has a part along u<sub>1</sub>, and rescale every round. This is power iteration on A&#7488;A and AA&#7488;, which converges to the leading singular vectors.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['m', 'n'],
  routines: [{ name: 'rankone', params: [matrix('A', 'in', ['m', 'n']), vector('u', 'out', ['m']), vector('v', 'out', ['n']), scalar('sigma', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'exactly one layer', dims: { m: 3, n: 4 }, inputs: { A: [[2, 1, 0, -1], [4, 2, 0, -2], [6, 3, 0, -3]] } },
      { name: 'symmetric 3 × 3', dims: { m: 3, n: 3 }, inputs: { A: [[5, 1, 0], [1, 3, 1], [0, 1, 2]] } },
      { name: 'checkerboard', dims: { m: 4, n: 4 }, inputs: { A: [[3, -1, 3, -1], [3, -1, 3, -1], [-1, 3, -1, 3], [-1, 3, -1, 3]] } },
      { name: 'a layer nearly hidden', dims: { m: 2, n: 3 }, inputs: { A: [[1, 1, 0.001], [0, 0, 1.3]] } },
      { name: 'old numbers in u and v', dims: { m: 3, n: 2 }, inputs: { A: [[1, 2], [3, 4], [5, 6]], u: [9, 9, 9], v: [9, 9] } },
      { name: 'two nearly equal layers', dims: { m: 8, n: 8 }, inputs: { A: plate(rng, 8, 8, [600, 565, 40, 20, 10, 5, 2, 1]) } },
      { name: 'entries about 10⁻¹²', dims: { m: 5, n: 4 }, inputs: { A: [[3e-12, 1e-12, 0, 2e-20], [1e-12, 4e-12, 1e-12, 0], [0, 1e-12, 5e-12, 1e-12], [2e-13, 0, 1e-12, 6e-12], [1e-12, 1e-12, 1e-12, 1e-12]] } },
      { name: 'large entries, 16 × 16', dims: { m: 16, n: 16 }, inputs: { A: plate(rng, 16, 16, [9000, 3000, 900, 300, 90, 30, 9, 3, 1, 1, 1, 1, 1, 1, 1, 1]) } },
    ];
    for (let k = 1; k <= 4; k++) {
      const m = rng.int(5, 16), n = rng.int(5, 16), r = Math.min(m, n);
      const sig = [rng.uniform(100, 3000)];
      for (let i = 1; i < r; i++) sig.push(sig[i - 1] * rng.uniform(i === 1 ? 0.5 : 0.2, i === 1 ? 0.9 : 0.8));
      decks.push({ name: uniqueName(decks, `random, ${m} × ${n}`), dims: { m, n }, inputs: { A: plate(rng, m, n, sig) } });
    }
    return decks;
  },
  check: rankOneCheck,
  limits: { cyclesPerTest: 3e5 },
  par: { cycles: 102453, size: 24, error: 0.18 },
  reference: {
    rankone: `# Bureau standard routine: never trusts the stop before round 25, and checks |u| every round
m, n = A.shape
big = 0
q = 0
for j in range(n):
    t = dot(A[:, j], A[:, j])
    if t > big:
        big = t
        q = j
u[:] = A[:, q] / sqrt(big)
sigma = 0
for it in range(1, 1001):
    d = 0
    for j in range(n):
        t = dot(A[:, j], u)
        d += (t - sigma * v[j]) * (t - sigma * v[j])
        v[j] = t
    sigma = sqrt(dot(v, v))
    v /= sigma
    for i in range(m):
        u[i] = dot(A[i, :], v)
    sigma = sqrt(dot(u, u))
    u /= sigma
    t = sqrt(dot(u, u))
    if abs(t - 1) > 0.0000005:
        u /= t
    if it >= 25 and d <= 1e-10 * sigma * sigma:
        return sigma
return sigma
`,
  },
  solutions: {
    intended: { sources: { rankone: SRC.rankone }, expect: 'pass' },
    naive: {
      // an even start: every u[i] the same
      sources: { rankone: SRC.rankone.replace(/big = 0\nq = 0\nfor j in range\(n\):\n {4}t = dot\(A\[:, j\], A\[:, j\]\)\n {4}if t > big:\n {8}big = t\n {8}q = j\nu\[:\] = A\[:, q\] \/ sqrt\(big\)\n/, 'u[:] = 1\n') },
      expect: 'fail', failsOn: 'checkerboard',
    },
    'from the largest row': {
      sources: { rankone: `m, n = A.shape
big = 0
q = 0
for i in range(m):
    t = dot(A[i, :], A[i, :])
    if t > big:
        big = t
        q = i
v[:] = A[q, :] / sqrt(big)
for i in range(m):
    u[i] = dot(A[i, :], v)
u /= sqrt(dot(u, u))
` + SRC.rankone.slice(SRC.rankone.indexOf('sigma = 0')) },
      expect: 'pass',
    },
    'a looser stop': { sources: { rankone: SRC.rankone.replace('1e-10 * sigma', '1e-9 * sigma') }, expect: 'pass' },
    'twenty rounds': { sources: { rankone: FIXED_ROUNDS(20) }, expect: 'fail', failsOn: 'two nearly equal layers' },
    'until sigma settles': {
      sources: { rankone: SRC.rankone.replace('sigma = 0\nfor it', 'sigma = 0\nlast = -1\nfor it')
        .replace('    if d <= 1e-10 * sigma * sigma:\n        return sigma\n', '    if sigma == last:\n        return sigma\n    last = sigma\n') },
      expect: 'fail', failsOn: 'two nearly equal layers',
    },
    'never rescaled': {
      sources: { rankone: `m, n = A.shape\nu[:] = A[:, 0]\nfor it in range(60):\n    for j in range(n):\n        v[j] = dot(A[:, j], u)\n    for i in range(m):\n        u[i] = dot(A[i, :], v)\nsigma = sqrt(dot(u, u)) / sqrt(dot(v, v))\nu /= sqrt(dot(u, u))\nv /= sqrt(dot(v, v))\nreturn sigma\n` },
      expect: 'fail', failsOn: 'large entries, 16 × 16',
    },
  },
};

// ----------------------------------------------------------------------------- 7.2 RANK K

const K_TOL = 1e-4;
const K_GAP = 0.9;
const K_RANGE = 1e-2;
const K_ORTH = 5e-6;

function rankKCheck(test, mem, info) {
  const A = info.loaded.A, { U, S, V } = mem, k = test.dims.k;
  const layers = Array.from({ length: k }, (_, j) => ({ s: S[j], u: U.map((r) => r[j]), v: V.map((r) => r[j]) }));
  const ex = layerExcess(A, layers);
  return worstOf([
    [ref.orthogonalityError(U), K_ORTH, '‖UᵀU − I‖_F'],
    [ref.orthogonalityError(V), K_ORTH, '‖VᵀV − I‖_F'],
    [Math.max(...ex), K_TOL, 'the largest √(‖A − first j terms‖_F² − best_j²) ÷ ‖A‖_F over j'],
  ]);
}

export const rankK = {
  id: 'rank-k', chapter: 7, order: 2, title: 'RANK K',
  brief: card({
    summary: 'Best rank-k approximation from the k largest terms',
    task: `Fill S, U and V with the k = len(S) leading terms of A's singular value decomposition, largest first: S[j]&middot;U[:, j]&middot;V[:, j]&#7488; = &sigma;<sub>j+1</sub>&middot;u<sub>j+1</sub>&middot;v<sub>j+1</sub>&#7488;, so that for every j &le; k the first j terms add up to a best rank-j approximation to A. U and V must each have orthonormal columns.`,
    accept: `‖U&#7488;U &minus; I‖<sub>F</sub> and ‖V&#7488;V &minus; I‖<sub>F</sub> at most ${K_ORTH}, and for every j, ‖A &minus; first j terms‖<sub>F</sub>&sup2; at most best<sub>j</sub>&sup2; + (${K_TOL} &times; ‖A‖<sub>F</sub>)&sup2;, where best<sub>j</sub> is the least distance from A to a matrix of rank j.`,
    detail: `<p>‖M‖<sub>F</sub> is the Frobenius norm &radic;(&Sigma; M[i, j]&sup2;). best<sub>j</sub> = &radic;(&sigma;<sub>j+1</sub>&sup2; + &sigma;<sub>j+2</sub>&sup2; + &hellip;).</p>
<p>&sigma;<sub>j+1</sub> &le; ${K_GAP}&middot;&sigma;<sub>j</sub> for every j &le; k, and &sigma;<sub>k</sub> &ge; ${K_RANGE}&middot;&sigma;<sub>1</sub>. Once the best rank-(j &minus; 1) approximation is subtracted, the term &sigma;<sub>j</sub>&middot;u<sub>j</sub>&middot;v<sub>j</sub>&#7488; has a part at least ${K_SHARE} times as long as each row and column of the remainder that is at least ${K_LONG} times as long as the remainder (in the Frobenius norm).</p>`,
  }),
  intro: [
    { name: 'sigma = rankone(A, u, v)',
      text: `The RANK ONE routine: sets u and v to A's leading left and right singular vectors and returns the largest singular value &sigma;<sub>1</sub>. Columns of U and V can be passed as u and v.`,
      code: `s = rankone(A, U[:, 0], V[:, 0])` },
  ],
  hints: [
    `<p>Calling <code>rankone</code> k times on the same A gives &sigma;<sub>1</sub> and its singular vectors k times: on <em>exactly two layers</em> the columns of U come out equal, and ‖U&#7488;U &minus; I‖<sub>F</sub> is about 1.4. The second rank-one term of A is the leading one of A &minus; &sigma;<sub>1</sub>&middot;u<sub>1</sub>&middot;v<sub>1</sub>&#7488;, and A may be overwritten.</p>`,
    `<p>Subtracting each term and calling <code>rankone</code> again still fails on <em>strong and faint layers</em> (&sigma;<sub>1</sub> about 80 times &sigma;<sub>4</sub>): <code>dot(U[:, 0], U[:, 3])</code> is about 10<sup>&minus;5</sup>, more than the ${K_ORTH} allowed for the whole of U. Subtracting a term in 7 digits leaves errors of about 10<sup>&minus;7</sup> of its &sigma;, and a later term with a much smaller &sigma; picks them up.</p>`,
    `<p>After <code>rankone</code> writes column j, for each i &lt; j in turn subtract dot(U[:, i], U[:, j])&middot;U[:, i] from U[:, j], by modified Gram&ndash;Schmidt as in NEARLY PARALLEL; do the same for V, and scale both to length 1. Then set S[j] and subtract S[j]&middot;U[:, j]&middot;V[:, j]&#7488; from A before the next term. This is deflation.</p>`,
  ],
  precision: P, features: ['acc'], library: ['rankone'], dims: ['m', 'n', 'k'],
  routines: [{ name: 'rankk', params: [matrix('A', 'inout', ['m', 'n']), matrix('U', 'out', ['m', 'k']), vector('S', 'out', ['k']), matrix('V', 'out', ['n', 'k'])], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'exactly two layers', dims: { m: 3, n: 4, k: 2 }, inputs: { A: [[3, 1, 3, 1], [1, 3, 1, 3], [2, 2, 2, 2]] } },
      { name: 'checkerboard', dims: { m: 4, n: 4, k: 2 }, inputs: { A: [[3, -1, 3, -1], [3, -1, 3, -1], [-1, 3, -1, 3], [-1, 3, -1, 3]] } },
      { name: 'a layer nearly hidden', dims: { m: 3, n: 3, k: 2 }, inputs: { A: [[1, 1, 0.005], [0, 0, 1.2], [0, 0, 0]] } },
      { name: 'old numbers in U, S, V', dims: { m: 4, n: 3, k: 2 }, inputs: { A: [[5, 0, 1], [0, 1, 0], [1, 0, 3], [1, 1, 1]], U: [[9, 9], [9, 9], [9, 9], [9, 9]], S: [9, 9], V: [[9, 9], [9, 9], [9, 9]] } },
      { name: 'strong and faint layers', dims: { m: 12, n: 10, k: 4 }, inputs: { A: plate(rng, 12, 10, [1000, 300, 40, 12, 0.01, 0.005, 0.002, 0.001, 0.001, 0.001], 4) } },
    ];
    for (let t = 1; t <= 4; t++) {
      const m = rng.int(6, 16), n = rng.int(6, 16), k = rng.int(2, 5), r = Math.min(m, n);
      const sig = [rng.uniform(300, 3000)];
      for (let i = 1; i < r; i++) sig.push(sig[i - 1] * (i < k ? rng.uniform(0.35, 0.85) : rng.uniform(0.3, 0.9)));
      decks.push({ name: uniqueName(decks, `random, ${m} × ${n}, k = ${k}`), dims: { m, n, k }, inputs: { A: plate(rng, m, n, sig, k) } });
    }
    return decks;
  },
  check: rankKCheck,
  limits: { cyclesPerTest: 1e6 },
  par: { cycles: 179409, size: 11, error: 0.252 },
  reference: {
    rankk: `# Bureau standard routine: sets each new layer at right angles to the earlier ones twice over
m, k = U.shape
for j in range(k):
    s = rankone(A, U[:, j], V[:, j])
    for rep in range(2):
        for i in range(j):
            U[:, j] -= dot(U[:, i], U[:, j]) * U[:, i]
            V[:, j] -= dot(V[:, i], V[:, j]) * V[:, i]
        U[:, j] /= sqrt(dot(U[:, j], U[:, j]))
        V[:, j] /= sqrt(dot(V[:, j], V[:, j]))
    S[j] = s
    for i in range(m):
        A[i, :] -= (s * U[i, j]) * V[:, j]
`,
  },
  solutions: {
    intended: { sources: { rankk: SRC.rankk }, expect: 'pass' },
    naive: {
      // the strongest layer, k times over
      sources: { rankk: `k = len(S)\nfor j in range(k):\n    s = rankone(A, U[:, j], V[:, j])\n    S[j] = s\n` },
      expect: 'fail', failsOn: 'exactly two layers',
    },
    'subtract and repeat': {
      sources: { rankk: `m, k = U.shape\nfor j in range(k):\n    s = rankone(A, U[:, j], V[:, j])\n    S[j] = s\n    for i in range(m):\n        A[i, :] -= (s * U[i, j]) * V[:, j]\n` },
      expect: 'fail', failsOn: 'strong and faint layers',
    },
  },
};

export const jobs = [rankOne, rankK];
