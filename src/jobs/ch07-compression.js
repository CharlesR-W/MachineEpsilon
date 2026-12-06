// Chapter 7 · Compression (Mark IV, 7 digits, vector unit and accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';
import { worstOf, randomOrthogonal, singularValues } from './ch04-right-angles.js';

const P = 7;
const r7 = (x) => round(x, P);

export const chapter = {
  id: 'ch7', number: 7, title: 'Compression', machine: 'Mark IV', precision: P,
  intro: `<p>This chapter's client sends photographs by wire as matrices of shades, one number
for each spot, and pays for every number sent. An m &times; n picture costs m&middot;n numbers.</p>
<p>A <b>layer</b> is a matrix of the form &sigma;&middot;u&middot;v<sup>T</sup>, whose entries are
A[i, j] = &sigma;&middot;u[i]&middot;v[j] for a number &sigma;, a vector u of m entries and a vector v
of n entries. It costs only m + n + 1 numbers to send. A nonzero matrix that is a single layer has
<b>rank</b> one; a sum of k layers has rank at most k. The jobs in this chapter find the layer
closest to a picture, and then the closest sum of k layers.</p>
<p>The machine is still the Mark IV: 7 significant digits, the vector unit and the accumulator.</p>`,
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
  if (sigma === undefined) return { ok: false, message: 'rankone did not return sigma: end it with return sigma' };
  const [ex] = layerExcess(A, [{ s: sigma, u, v }]);
  return worstOf([
    [Math.abs(ref.norm2(u) - 1), ONE_TOL, 'the miss of the length of u from 1'],
    [Math.abs(ref.norm2(v) - 1), ONE_TOL, 'the miss of the length of v from 1'],
    [ex, ONE_TOL, '√(your layer\'s squared distance from A − the best layer\'s), as a fraction of |A|,'],
  ]);
}

/** The control for a fixed number of rounds. */
const FIXED_ROUNDS = (n) => SRC.rankone.replace('for it in range(1000):', `for it in range(${n}):`).replace('    if d <= 1e-10 * sigma * sigma:\n        return sigma\n', '');

export const rankOne = {
  id: 'rank-one', chapter: 7, order: 1, title: 'RANK ONE',
  brief: card({
    ret: `Find <code>u</code> (m entries) and <code>v</code> (n entries), and return <code>sigma</code>,
such that the layer &sigma;&middot;u&middot;v<sup>T</sup> is as close to A as any layer can be, with u
and v of length 1.`,
    given: `<code>A</code>, an m &times; n matrix (m rows, n columns, 2 &le; m, n &le; 16), with no entry larger than
10<sup>5</sup> in size, and the largest at least 10<sup>&minus;20</sup>. A has one clearly
strongest layer: the best layer whose u and v are at right angles to those of the strongest layer has a
&sigma; at most ${ONE_GAP} times as large. The strongest layer runs through the whole matrix: in
every row and every column that is at least ${LONG} &times; |A| long, the strongest layer's part is at least
${SHARE} times as long as that row or column. <code>u</code> and <code>v</code> may hold old numbers
when your routine starts.`,
    accept: `| |u| &minus; 1 | &le; ${ONE_TOL} and | |v| &minus; 1 | &le; ${ONE_TOL}, and
&radic;(|A &minus; &sigma;&middot;u&middot;v<sup>T</sup>|<sup>2</sup> &minus; best<sup>2</sup>) &le;
${ONE_TOL} &times; |A|, where best is the smallest |A &minus; layer| over all layers, worked out by
the Bureau to 16 digits for the A loaded, and |M| is the square root of the sum of the squares of the entries of M.`,
    acceptPlain: `<code>u</code> and <code>v</code> must have length 1 to within ${ONE_TOL}, and the square of your layer's
distance from A, |A &minus; &sigma;&middot;u&middot;v<sup>T</sup>|<sup>2</sup>, may exceed the square of
the best layer's distance by at most (${ONE_TOL} &times; |A|)<sup>2</sup>.`,
    note: `Filed in the library as <code>rankone(A, u, v)</code>, called as <code>sigma = rankone(A, u, v)</code>.`,
    from: 'Press Telegraph Company, wirephoto room',
    body: `<p>We send pictures by wire as matrices of shades. An m &times; n picture costs m&middot;n
numbers of line time, but a picture of the special form</p>
<p class="formula">A[i, j] &asymp; &sigma;&middot;u[i]&middot;v[j]</p>
<p>costs only m + n + 1. For each picture we want the layer that comes closest to it. u and v have
length 1, so that &sigma; carries the strength.</p>`,
  }),
  hints: [
    `<p>On the deck <em>exactly one layer</em> (a 3 &times; 4 matrix whose rows are 1, 2 and 3 times
the row 2, 1, 0, &minus;1) you can read the answer off: v is that row scaled to length 1, u is (1, 2,
3) scaled to length 1, and &sigma; = |A|. For a general A, suppose you already had a good v. Each row
i of A is to be matched by &sigma;&middot;u[i] times v, and the best multiple of v is (A[i, :]&middot;v)
times v. So &sigma;&middot;u = A&middot;v. In the same way, given u, the best v points along
A<sup>T</sup>&middot;u.</p>`,
    `<p>So improve them in turn: v from u, then u from v, and again, each time setting &sigma; to the new
vector's length before scaling it to length 1. Stop when another round would change nothing
worth sending: A<sup>T</sup>&middot;u comes back as &sigma; times the v you already have. Do not stop
when &sigma; stops changing. On <em>two nearly equal layers</em> (an 8 &times; 8 matrix whose two
strongest layers have &sigma; = 600 and 565) &sigma; settles long before u and v do.</p>`,
    `<p>Each round multiplies the strongest layer's share of u and v by a larger factor than any other layer's,
but a start with none of it never gains any. On <em>checkerboard</em> an even start (every entry of
u equal) contains none of the strongest layer, and the rounds settle on the weaker one. Start instead with u set to the longest column of A, scaled to length 1. The card
guarantees that the strongest
layer runs through every long row and column, so that column always contains some of it. Each
round: v &larr; A<sup>T</sup>&middot;u scaled to length 1; then u &larr; A&middot;v, &sigma; = |u|,
and u scaled to length 1. (This is the power method, run on A<sup>T</sup>A and AA<sup>T</sup>
together without forming either.)</p>`,
  ],
  notes: {
    tips: [
      { id: 'rescale', on: 'fault', kind: 'overflow',
        html: `A number grew larger than the machine can hold. Each multiplication by A or
A<sup>T</sup> makes u and v about &sigma; times longer, so scale them back to length 1 every
round.` },
    ],
  },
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
    [ref.orthogonalityError(U), K_ORTH, 'the combined error of the columns of U (from length 1 and right angles)'],
    [ref.orthogonalityError(V), K_ORTH, 'the combined error of the columns of V (from length 1 and right angles)'],
    [Math.max(...ex), K_TOL, 'the largest √(squared distance of the first j layers from A − the best j layers\'), as a fraction of |A|,'],
  ]);
}

export const rankK = {
  id: 'rank-k', chapter: 7, order: 2, title: 'RANK K',
  brief: card({
    ret: `Find <code>U</code> (m &times; k), <code>S</code> (k entries) and <code>V</code> (n &times; k)
such that, for every j &le; k, the first j layers S[0]&middot;U[:, 0]&middot;V[:, 0]<sup>T</sup> +
&hellip; + S[j &minus; 1]&middot;U[:, j &minus; 1]&middot;V[:, j &minus; 1]<sup>T</sup> are as close to
A as any j layers can be.`,
    given: `<code>A</code>, an m &times; n matrix (m rows, n columns, 2 &le; m, n &le; 16), with entries
zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size, not all zero; you may overwrite it.
<code>k</code> is the number of layers wanted: k &le; 5, k &lt; m and k &lt; n. The layers are well separated: for j &le; k, the best (j + 1)-th
layer has a &sigma; at most ${K_GAP} times that of the j-th, and the k-th has a &sigma; at least
${K_RANGE} times that of the first. Each layer runs through what is left of the matrix: for j &le; k, once the best j &minus; 1
layers are subtracted, in every row and column of the remainder that is at least ${K_LONG} times as long
as the whole remainder, the j-th layer's part is at least ${K_SHARE} times as long as that row or
column. <code>U</code>, <code>S</code> and <code>V</code> may hold old numbers when your routine
starts.`,
    accept: `|U<sup>T</sup>U &minus; I| &le; ${K_ORTH} and |V<sup>T</sup>V &minus; I| &le; ${K_ORTH};
and for every j &le; k, &radic;(|A &minus; first j layers|<sup>2</sup> &minus;
best<sub>j</sub><sup>2</sup>) &le; ${K_TOL} &times; |A|, where best<sub>j</sub> is the smallest
|A &minus; L| over all sums L of j layers, for the A loaded, and |M| is the square root of the sum of the squares of the entries of M.`,
    acceptPlain: `The columns of U must have length 1 and be at right angles to each other.
This is measured as one combined error: take every squared column length minus 1 and every dot
product of two different columns, and the square root of the sum of their squares must be at most
${K_ORTH}. The same holds for V. After every layer j, the square of the distance from A to the first
j layers may exceed the square of the best j-layer distance by at most (${K_TOL} &times;
|A|)<sup>2</sup>.`,
    note: `Library: <code>rankone</code>, called as <code>sigma = rankone(A, u, v)</code>. Filed as <code>rankk(A, U, S, V)</code>.`,
    from: 'Press Telegraph Company, wirephoto room',
    body: `<p>One layer is too coarse for most pictures. We now send a picture as k layers, one after
another down the line:</p>
<p class="formula">A &asymp; S[0]&middot;U[:, 0]V[:, 0]<sup>T</sup> + &hellip; + S[k &minus; 1]&middot;U[:, k &minus; 1]V[:, k &minus; 1]<sup>T</sup>.</p>
<p>The receiving office may stop the machine after any layer, and must then hold the best picture
possible with that many layers. Its equipment needs the columns of U to have length 1 and be at right
angles to one another, and the same for V.</p>`,
  }),
  hints: [
    `<p>Calling <code>rankone</code> k times on the same A gives the strongest layer k times. On
<em>exactly two layers</em> (a 3 &times; 4 matrix with rows 3, 1, 3, 1 and 1, 3, 1, 3 and 2, 2, 2, 2)
the two columns of U come out equal, and |U<sup>T</sup>U &minus; I| is about 1.4. Once the strongest
layer is sent, what is left to send is A minus that layer, and the strongest layer of the remainder
is the second-best layer of A. You may overwrite A.</p>`,
    `<p>If you subtract each layer and call <code>rankone</code> again, the right-angle test still
fails on several decks, most clearly on <em>strong and faint layers</em> (a 12 &times; 10 matrix
whose first layer is about 80 times stronger than its fourth). Type <code>dot(U[:, 0], U[:, 3])</code>
on the immediate line. With a routine like this its size is near 0.00001 (the exact value
depends on your routine), several times larger than for any other pair, and above the card's limit
of ${K_ORTH} for the whole of |U<sup>T</sup>U &minus; I|. Subtracting a layer in 7 digits leaves
rounding errors of up to about a ten-millionth of that layer's strength, and some of them lie along
the layers already removed. A faint later layer picks these errors up in its u and v, so they are no longer at right angles
to the earlier ones.</p>`,
    `<p>After <code>rankone</code> has written a new u and v (column j of U and V), remove from each
its part along every earlier column, one at a time: U[:, j] &larr; U[:, j] &minus;
(U[:, i]&middot;U[:, j])&middot;U[:, i] for i = 0 to j &minus; 1, each dot product taken with the
column as already corrected, as in NEARLY PARALLEL. Do the same for V[:, j], then scale both to length
1 again. The layer's strength hardly changes, and the right angles hold to 7 digits. Then subtract
S[j]&middot;U[:, j]&middot;V[:, j]<sup>T</sup> from A before finding the next layer. (Removing layers
one at a time like this is called deflation.)</p>`,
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
