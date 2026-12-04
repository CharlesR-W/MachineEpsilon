// Chapter 7 · Compression (Mark IV, 7 digits, vector unit and accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';
import { worstOf, randomOrthogonal, singularValues } from './ch04-right-angles.js';

const P = 7;
const r7 = (x) => round(x, P);

export const chapter = {
  id: 'ch7', number: 7, title: 'Compression', machine: 'Mark IV', precision: P,
  intro: `<p>The Mark IV: seven significant figures, the vector unit and the accumulator, and
the Bureau's whole library behind it.</p>
<p>The last clients of the year send pictures by wire, and pay by the figure. They would like to
send fewer figures without anyone noticing.</p>`,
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

// ----------------------------------------------------------------------------- sources

export const SRC = {
  rankone: `big = 0
q = 1
for j = 1 to n
  t = dot(A[:, j], A[:, j])
  if t > big
    big = t
    q = j
u = A[:, q] / sqrt(big)
sigma = 0
for round = 1 to 1000
  d = 0
  for j = 1 to n
    t = dot(A[:, j], u)
    d = d + (t - sigma * v[j]) * (t - sigma * v[j])
    v[j] = t
  sigma = sqrt(dot(v, v))
  v = v / sigma
  for i = 1 to m
    u[i] = dot(A[i, :], v)
  sigma = sqrt(dot(u, u))
  u = u / sigma
  if d <= 1e-10 * sigma * sigma
    return
`,
  rankk: `for j = 1 to k
  rankone(A, U[:, j], V[:, j], s)
  for i = 1 to j-1
    U[:, j] = U[:, j] - dot(U[:, i], U[:, j]) * U[:, i]
    V[:, j] = V[:, j] - dot(V[:, i], V[:, j]) * V[:, i]
  U[:, j] = U[:, j] / sqrt(dot(U[:, j], U[:, j]))
  V[:, j] = V[:, j] / sqrt(dot(V[:, j], V[:, j]))
  S[j] = s
  for i = 1 to m
    A[i, :] = A[i, :] - (s * U[i, j]) * V[:, j]
`,
};

// ----------------------------------------------------------------------------- 7.1 RANK ONE

const ONE_TOL = 1e-4;
const ONE_GAP = 0.95;

function rankOneCheck(test, mem, info) {
  const A = info.loaded.A, { u, v, sigma } = mem;
  if (sigma === undefined) return { ok: false, message: 'sigma must be given a value' };
  const [ex] = layerExcess(A, [{ s: sigma, u, v }]);
  return worstOf([
    [Math.abs(ref.norm2(u) - 1), ONE_TOL, '| |u| − 1 |'],
    [Math.abs(ref.norm2(v) - 1), ONE_TOL, '| |v| − 1 |'],
    [ex, ONE_TOL, 'excess over the best one-layer picture / |A|'],
  ]);
}

/** The control for a fixed number of rounds. */
const FIXED_ROUNDS = (n) => SRC.rankone.replace('for round = 1 to 1000', `for round = 1 to ${n}`).replace('  if d <= 1e-10 * sigma * sigma\n    return\n', '');

export const rankOne = {
  id: 'rank-one', chapter: 7, order: 1, title: 'RANK ONE',
  brief: card({
    from: 'Press Telegraph Company, wirephoto room',
    body: `<p>We send pictures by wire as tables of shades, one figure for each spot: a table
<code>A</code> of m rows and n columns costs m&middot;n figures of line time. A picture of the
special form</p>
<p class="formula">A[i,j] &asymp; &sigma;&middot;u[i]&middot;v[j]</p>
<p>costs only m + n + 1. For each plate we want the u, v and &sigma; that make this one-layer
picture as close to A as such a picture can be, measured by |A &minus; &sigma;uv<sup>T</sup>|, the
square root of the sum of the squares of the differences. u and v are to be of length 1, so that
&sigma; carries the strength.</p>`,
    given: `<code>A</code>, <code>m</code> by <code>n</code> (2 &le; m, n &le; 16), no shade larger
than 10<sup>5</sup> in size and the largest at least 10<sup>&minus;20</sup>. Each plate has a
leading pattern: the best one-layer picture whose u and v are at right angles to those of the best
has strength at most ${ONE_GAP} times the best one's. Our plates are photographs, and the leading
pattern runs through the whole of each: in every row and every column at least ${LONG} &times; |A|
long, the best one-layer picture's part is at least ${SHARE} times as long as that row or column.
<code>u</code> and <code>v</code> may hold old figures on arrival.`,
    ret: `<code>u</code> (m), <code>v</code> (n) and <code>sigma</code>.`,
    accept: `| |u| &minus; 1 | and | |v| &minus; 1 | at most ${ONE_TOL}, and the one-layer picture no
worse than the best possible by more than ${ONE_TOL} &times; |A| in the sense
&radic;(|A &minus; &sigma;uv<sup>T</sup>|<sup>2</sup> &minus; best<sup>2</sup>) &le; ${ONE_TOL}
&times; |A|, the best worked out by the Bureau to sixteen figures for the A loaded.`,
    note: `Filed in the library as <code>rankone(A, u, v, sigma)</code>.`,
  }),
  hints: [
    `<p>Suppose you already had a good v. Which u and &sigma; make &sigma;uv<sup>T</sup> closest to
A? Each row i of A is to be matched by &sigma;u[i] times v: the best multiple of v is
(A[i,:]&middot;v) v, so &sigma;u = A&middot;v. In the same way, given u, the best v is along
A<sup>T</sup>&middot;u.</p>`,
    `<p>So improve them in turn: v from u, u from v, and again, each time scaling to length 1 and
letting &sigma; take the length. Stop when doing it again would change nothing worth sending:
A<sup>T</sup>u comes back as &sigma; times the v you already have. Watch <em>two nearly equal
patterns</em>: &sigma; settles long before u and v do.</p>`,
    `<p>If <em>checkerboard</em> settled on the weaker pattern, look at where you started. Each
round strengthens the leading pattern only in proportion to how much of it is already there,
and a start with none of it never acquires any. A start taken from the plate itself, such as its
longest column for u, is sure to contain some: that is what the Company's promise that the
pattern runs through every long row and column buys you. (This is the power method, run on
A<sup>T</sup>A and AA<sup>T</sup> at once without forming either.)</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['m', 'n'],
  routines: [{ name: 'rankone', params: [matrix('A', 'in', ['m', 'n']), vector('u', 'out', ['m']), vector('v', 'out', ['n']), scalar('sigma', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'a single stripe', dims: { m: 3, n: 4 }, inputs: { A: [[2, 1, 0, -1], [4, 2, 0, -2], [6, 3, 0, -3]] } },
      { name: 'two patterns', dims: { m: 3, n: 3 }, inputs: { A: [[5, 1, 0], [1, 3, 1], [0, 1, 2]] } },
      { name: 'checkerboard', dims: { m: 4, n: 4 }, inputs: { A: [[3, -1, 3, -1], [3, -1, 3, -1], [-1, 3, -1, 3], [-1, 3, -1, 3]] } },
      { name: 'a pattern nearly hidden', dims: { m: 2, n: 3 }, inputs: { A: [[1, 1, 0.001], [0, 0, 1.3]] } },
      { name: 'figures left on the sheet', dims: { m: 3, n: 2 }, inputs: { A: [[1, 2], [3, 4], [5, 6]], u: [9, 9, 9], v: [9, 9] } },
      { name: 'two nearly equal patterns', dims: { m: 8, n: 8 }, inputs: { A: plate(rng, 8, 8, [600, 565, 40, 20, 10, 5, 2, 1]) } },
      { name: 'a faint plate', dims: { m: 5, n: 4 }, inputs: { A: [[3e-12, 1e-12, 0, 2e-20], [1e-12, 4e-12, 1e-12, 0], [0, 1e-12, 5e-12, 1e-12], [2e-13, 0, 1e-12, 6e-12], [1e-12, 1e-12, 1e-12, 1e-12]] } },
      { name: 'a bright plate', dims: { m: 16, n: 16 }, inputs: { A: plate(rng, 16, 16, [9000, 3000, 900, 300, 90, 30, 9, 3, 1, 1, 1, 1, 1, 1, 1, 1]) } },
    ];
    for (let k = 1; k <= 4; k++) {
      const m = rng.int(5, 16), n = rng.int(5, 16), r = Math.min(m, n);
      const sig = [rng.uniform(100, 3000)];
      for (let i = 1; i < r; i++) sig.push(sig[i - 1] * rng.uniform(i === 1 ? 0.5 : 0.2, i === 1 ? 0.9 : 0.8));
      decks.push({ name: `plate ${k}`, dims: { m, n }, inputs: { A: plate(rng, m, n, sig) } });
    }
    return decks;
  },
  check: rankOneCheck,
  limits: { cyclesPerTest: 3e5 },
  par: { cycles: 102453, size: 23, error: 0.18 },
  solutions: {
    intended: { sources: { rankone: SRC.rankone }, expect: 'pass' },
    naive: {
      // an even start: every v[j] the same
      sources: { rankone: SRC.rankone.replace(/^big = 0\nq = 1\nfor j = 1 to n\n  t = dot\(A\[:, j\], A\[:, j\]\)\n  if t > big\n    big = t\n    q = j\nu = A\[:, q\] \/ sqrt\(big\)\n/, 'u = 1\n') },
      expect: 'fail', failsOn: 'checkerboard',
    },
    'from the largest row': {
      sources: { rankone: `big = 0
q = 1
for i = 1 to m
  t = dot(A[i, :], A[i, :])
  if t > big
    big = t
    q = i
v = A[q, :] / sqrt(big)
for i = 1 to m
  u[i] = dot(A[i, :], v)
u = u / sqrt(dot(u, u))
` + SRC.rankone.slice(SRC.rankone.indexOf('sigma = 0')) },
      expect: 'pass',
    },
    'a looser stop': { sources: { rankone: SRC.rankone.replace('1e-10 * sigma', '1e-9 * sigma') }, expect: 'pass' },
    'twenty rounds': { sources: { rankone: FIXED_ROUNDS(20) }, expect: 'fail', failsOn: 'two nearly equal patterns' },
    'until sigma settles': {
      sources: { rankone: SRC.rankone.replace('sigma = 0\nfor round', 'sigma = 0\nlast = -1\nfor round')
        .replace('  if d <= 1e-10 * sigma * sigma\n    return\n', '  if sigma == last\n    return\n  last = sigma\n') },
      expect: 'fail', failsOn: 'two nearly equal patterns',
    },
    'never rescaled': {
      sources: { rankone: `u = A[:, 1]\nfor round = 1 to 60\n  for j = 1 to n\n    v[j] = dot(A[:, j], u)\n  for i = 1 to m\n    u[i] = dot(A[i, :], v)\nsigma = sqrt(dot(u, u)) / sqrt(dot(v, v))\nu = u / sqrt(dot(u, u))\nv = v / sqrt(dot(v, v))\n` },
      expect: 'fail', failsOn: 'a bright plate',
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
    [Math.max(...ex), K_TOL, 'worst excess of the first j layers over the best j-layer picture / |A|'],
  ]);
}

export const rankK = {
  id: 'rank-k', chapter: 7, order: 2, title: 'RANK K',
  brief: card({
    from: 'Press Telegraph Company, wirephoto room',
    body: `<p>One layer is too coarse for most plates. We now send a picture in <code>k</code>
layers,</p>
<p class="formula">A &asymp; S[1]&middot;U[:,1]V[:,1]<sup>T</sup> + &hellip; + S[k]&middot;U[:,k]V[:,k]<sup>T</sup>,</p>
<p>one after another down the line. The receiving office may stop the machine after any layer,
and must then hold the best picture that so many layers can make. The columns of U are each of
length 1 and at right angles to one another, and the same for V: the receiving office's
equipment depends on it.</p>
<p>You may write over <code>A</code>.</p>`,
    given: `<code>A</code>, <code>m</code> by <code>n</code> (2 &le; m, n &le; 16), shades zero or
between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size, not all zero; <code>k</code> &le; 5
layers, k &lt; m and k &lt; n. Layers well separated: for j &le; k, the best (j+1)-th layer is at
most ${K_GAP} times as strong as the j-th, and the k-th at least ${K_RANGE} times as strong as the
first. Each layer runs through the plate: for j &le; k, once the best j &minus; 1 layers are taken
away, in every row and column of what is left at least ${K_LONG} times as long as all that is left,
the best layer's part is at least ${K_SHARE} times as long as that row or column.
<code>U</code>, <code>S</code>, <code>V</code> may hold old figures on arrival.`,
    ret: `<code>U</code> (m by k), <code>S</code> (k), <code>V</code> (n by k).`,
    accept: `|U<sup>T</sup>U &minus; I| and |V<sup>T</sup>V &minus; I| at most ${K_ORTH}; and for
every j &le; k, the picture made of the first j layers no worse than the best possible j-layer
picture by more than ${K_TOL} &times; |A|, in the sense of RANK ONE, for the A loaded.`,
    note: `Library available: <code>rankone</code>. Filed as <code>rankk(A, U, S, V)</code>.`,
  }),
  hints: [
    `<p><code>rankone</code> finds the strongest layer. Once it is sent, what is left to send is
A minus that layer, and its strongest layer is the second-best for A. You may write over A.</p>`,
    `<p>If <em>bright and faint</em> was refused for right angles, compute
<code>dot(U[:,1], U[:,4])</code> on the immediate line. The first layer is some eighty times
as strong as the fourth. Subtracting it in seven figures leaves dust in every place of about
a ten-millionth of its strength, much of it along the layers already removed, and the faint
fourth layer picks that dust up.</p>`,
    `<p>Each new u and v should have no part along the earlier ones. Take those parts out, measured
on what is left as in NEARLY PARALLEL, and scale to length 1 again: the layer's strength is
hardly changed, and the right angles are restored to seven figures. (Removing layers one at a time
is called deflation.)</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['rankone'], dims: ['m', 'n', 'k'],
  routines: [{ name: 'rankk', params: [matrix('A', 'inout', ['m', 'n']), matrix('U', 'out', ['m', 'k']), vector('S', 'out', ['k']), matrix('V', 'out', ['n', 'k'])], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'two layers by hand', dims: { m: 3, n: 4, k: 2 }, inputs: { A: [[3, 1, 3, 1], [1, 3, 1, 3], [2, 2, 2, 2]] } },
      { name: 'checkerboard', dims: { m: 4, n: 4, k: 2 }, inputs: { A: [[3, -1, 3, -1], [3, -1, 3, -1], [-1, 3, -1, 3], [-1, 3, -1, 3]] } },
      { name: 'a layer nearly hidden', dims: { m: 3, n: 3, k: 2 }, inputs: { A: [[1, 1, 0.005], [0, 0, 1.2], [0, 0, 0]] } },
      { name: 'figures left on the sheet', dims: { m: 4, n: 3, k: 2 }, inputs: { A: [[5, 0, 1], [0, 1, 0], [1, 0, 3], [1, 1, 1]], U: [[9, 9], [9, 9], [9, 9], [9, 9]], S: [9, 9], V: [[9, 9], [9, 9], [9, 9]] } },
      { name: 'bright and faint', dims: { m: 12, n: 10, k: 4 }, inputs: { A: plate(rng, 12, 10, [1000, 300, 40, 12, 0.01, 0.005, 0.002, 0.001, 0.001, 0.001], 4) } },
    ];
    for (let t = 1; t <= 4; t++) {
      const m = rng.int(6, 16), n = rng.int(6, 16), k = rng.int(2, 5), r = Math.min(m, n);
      const sig = [rng.uniform(300, 3000)];
      for (let i = 1; i < r; i++) sig.push(sig[i - 1] * (i < k ? rng.uniform(0.35, 0.85) : rng.uniform(0.3, 0.9)));
      decks.push({ name: `plate ${t}`, dims: { m, n, k }, inputs: { A: plate(rng, m, n, sig, k) } });
    }
    return decks;
  },
  check: rankKCheck,
  limits: { cyclesPerTest: 1e6 },
  par: { cycles: 179409, size: 10, error: 0.252 },
  solutions: {
    intended: { sources: { rankk: SRC.rankk }, expect: 'pass' },
    naive: {
      // the strongest layer, k times over
      sources: { rankk: `for j = 1 to k\n  rankone(A, U[:, j], V[:, j], s)\n  S[j] = s\n` },
      expect: 'fail', failsOn: 'two layers by hand',
    },
    'subtract and repeat': {
      sources: { rankk: `for j = 1 to k\n  rankone(A, U[:, j], V[:, j], s)\n  S[j] = s\n  for i = 1 to m\n    A[i, :] = A[i, :] - (s * U[i, j]) * V[:, j]\n` },
      expect: 'fail', failsOn: 'bright and faint',
    },
  },
};

export const jobs = [rankOne, rankK];
