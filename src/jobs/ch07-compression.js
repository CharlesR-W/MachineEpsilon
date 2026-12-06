// Chapter 7 · Compression (Mark IV, 7 digits, vector unit and accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';
import { worstOf, randomOrthogonal, singularValues } from './ch04-right-angles.js';

const P = 7;
const r7 = (x) => round(x, P);

export const chapter = {
  id: 'ch7', number: 7, title: 'Compression', machine: 'Mark IV', precision: P,
  intro: `<p>A layer &sigma;&middot;u&middot;v&#7488; of an m &times; n matrix is described by m + n + 1 numbers instead of m&middot;n; this chapter finds the layers that come closest to a matrix. The machine is unchanged: 7 significant digits.</p>`,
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
    [Math.abs(ref.norm2(u) - 1), ONE_TOL, '||u| − 1|'],
    [Math.abs(ref.norm2(v) - 1), ONE_TOL, '||v| − 1|'],
    [ex, ONE_TOL, "the layer's distance from A beyond the best, as a fraction of |A|,"],
  ]);
}

/** The control for a fixed number of rounds. */
const FIXED_ROUNDS = (n) => SRC.rankone.replace('for it in range(1000):', `for it in range(${n}):`).replace('    if d <= 1e-10 * sigma * sigma:\n        return sigma\n', '');

export const rankOne = {
  id: 'rank-one', chapter: 7, order: 1, title: 'RANK ONE',
  brief: card({
    summary: 'Find the single layer σ·u·vᵀ closest to a matrix',
    task: `Set <code>u</code> and <code>v</code> to vectors of length 1 and return <code>sigma</code> so that the layer &sigma;&middot;u&middot;v&#7488; (entries &sigma;&middot;u[i]&middot;v[j]) is as close to A as any layer can be.`,
    accept: `|u| and |v| within ${ONE_TOL} of 1, and the layer within ${ONE_TOL} &times; |A| of the best, where |M| is &radic;(&Sigma; M[i, j]&sup2;).`,
    inputs: `A's strongest layer has a &sigma; at least 1/${ONE_GAP} times that of the next, and it has a part in every long row and column of A.`,
    detail: `<p>Layer test: &radic;(|A &minus; &sigma;&middot;u&middot;v&#7488;|&sup2; &minus; best&sup2;) &le; ${ONE_TOL} &times; |A|, where best is the distance from A to the closest layer, worked out in double precision.</p>
<p>Next layer: the closest layer whose u and v are at right angles to the strongest one's. Long: at least ${LONG} &times; |A|; in each such row or column, the strongest layer's part is at least ${SHARE} times its length.</p>`,
  }),
  hints: [
    `<p>On <em>exactly one layer</em> (rows 1, 2 and 3 times the row 2, 1, 0, &minus;1), v is that row scaled to length 1, u is (1, 2, 3) scaled to length 1, and &sigma; = |A|. In general, given v the best &sigma;&middot;u is A&middot;v, and given u the best &sigma;&middot;v is A&#7488;&middot;u.</p>`,
    `<p>So alternate: v from u, then u from v, each time taking &sigma; as the new vector's length and scaling it to 1. Stop when A&#7488;&middot;u comes back as &sigma; times the v you have; &sigma; alone settles too early (on <em>two nearly equal layers</em>, &sigma; = 600 and 565, it settles long before u and v).</p>`,
    `<p>A start with no part of the strongest layer never gains one: on <em>checkerboard</em>, a u with equal entries settles on the weaker layer. Start from the longest column of A scaled to length 1, which always has a part of it, and rescale every round (this is the power method on A&#7488;A and AA&#7488;).</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['m', 'n'],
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
    [ref.orthogonalityError(U), K_ORTH, '|UᵀU − I|'],
    [ref.orthogonalityError(V), K_ORTH, '|VᵀV − I|'],
    [Math.max(...ex), K_TOL, "the first j layers' worst distance from A beyond the best, as a fraction of |A|,"],
  ]);
}

export const rankK = {
  id: 'rank-k', chapter: 7, order: 2, title: 'RANK K',
  brief: card({
    summary: 'Find the k layers that together come closest to a matrix',
    task: `Set <code>U</code>, <code>S</code> and <code>V</code> so that, for every j &le; k = len(S), the first j layers S[0]&middot;U[:, 0]&middot;V[:, 0]&#7488; + &hellip; + S[j&minus;1]&middot;U[:, j&minus;1]&middot;V[:, j&minus;1]&#7488; are as close to A as any j layers can be. The columns of U must have length 1 and be at right angles, and so must those of V.`,
    accept: `|U&#7488;U &minus; I| and |V&#7488;V &minus; I| at most ${K_ORTH}, and after each layer j, within ${K_TOL} &times; |A| of the best j layers.`,
    detail: `<p>|M| is &radic;(&Sigma; M[i, j]&sup2;). Layer test, for every j &le; k: &radic;(|A &minus; first j layers|&sup2; &minus; best<sub>j</sub>&sup2;) &le; ${K_TOL} &times; |A|, where best<sub>j</sub> is the distance from A to the closest sum of j layers.</p>
<p>Each of the k strongest layers has a &sigma; at most ${K_GAP} times the one before, the k-th at least ${K_RANGE} times the first. Once the best j &minus; 1 layers are subtracted, layer j has a part at least ${K_SHARE} times as long as each row and column of the remainder that is at least ${K_LONG} times as long as the remainder.</p>`,
  }),
  intro: [
    { name: 'sigma = rankone(A, u, v)',
      text: `The RANK ONE routine: sets u and v to A's strongest layer and returns its &sigma;. Columns of U and V can be passed as u and v.`,
      code: `s = rankone(A, U[:, 0], V[:, 0])` },
  ],
  hints: [
    `<p>Calling <code>rankone</code> k times on the same A gives the strongest layer k times: on <em>exactly two layers</em> the columns of U come out equal, and |U&#7488;U &minus; I| is about 1.4. The best second layer is the strongest layer of A minus the first, and A may be overwritten.</p>`,
    `<p>Subtracting each layer and calling <code>rankone</code> again still fails on <em>strong and faint layers</em> (first layer about 80 times the fourth): <code>dot(U[:, 0], U[:, 3])</code> is about 10<sup>&minus;5</sup>, more than the ${K_ORTH} allowed for the whole of U. Subtracting a layer in 7 digits leaves errors of about 10<sup>&minus;7</sup> of its strength, and a faint later layer picks them up.</p>`,
    `<p>After <code>rankone</code> writes column j, for each i &lt; j in turn subtract dot(U[:, i], U[:, j])&middot;U[:, i] from U[:, j], as in NEARLY PARALLEL; do the same for V, and scale both to length 1. Then set S[j] and subtract S[j]&middot;U[:, j]&middot;V[:, j]&#7488; from A before the next layer.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['rankone'], dims: ['m', 'n', 'k'],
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
