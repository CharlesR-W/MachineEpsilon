// Track 8 · Subspaces (Mark IV, 7 digits). The design is docs/expansion/track-08.md.
//
// The operator is sealed: every job reaches it only through the native `apply(x, y)`, which writes
// y = A·x and costs 9 cycles per entry of x. Jobs 1–4 work on symmetric operators A = W·diag(λ)·Wᵀ
// with W an explicit random orthogonal matrix (float64 Gram–Schmidt, twice, of a Gaussian matrix);
// jobs 5–8 on Chapter 6's 12 × 12 plates, whose cells reach the player in a hidden order fixed per
// deck. Every operator is rebuilt from the deck's seed when needed and kept in a module cache keyed
// by that seed (a pure function of the deck's data), so decks stay small.
import { ref, makeRng } from '../engine/index.js';
import { card, verdict, vector, matrix, scalar, operatorNative, fmtMeasure } from './util.js';

const P = 7;
const PER_ENTRY = 9;                                   // apply: cycles per entry of x

export const chapter = {
  id: 'ch8', number: 8, title: 'Subspaces', machine: 'Mark IV', precision: P, track: 'subspaces', after: [4, 5],
  intro: `<p>Every job in this track works on a matrix A that you cannot read. The Bureau keeps it
sealed in a rig: <code>apply(x, y)</code> puts the vector x on the rig and writes the response
A&middot;x into y. Each call is one <b>test</b> of the rig and costs 9 cycles for each entry of x
(1,296 for a vector of 144 numbers). Some jobs also limit how many tests you may make, and some
limit how many vectors you may keep.</p>
<p>The machine is the Mark IV: 7 significant digits, the vector unit and the accumulator.
<code>apply</code> works out A&middot;x from the numbers in x to 16 digits or more and
rounds each entry of the response once to 7 digits.</p>`,
};

// ============================================================================= float64 helpers

const d64 = (u, v) => { let s = 0; for (let i = 0; i < u.length; i++) s += u[i] * v[i]; return s; };
const n64 = (v) => ref.norm2(v);
const zeros = (n) => new Array(n).fill(0);
const col = (M, j, m = M.length) => { const c = new Array(m); for (let i = 0; i < m; i++) c[i] = M[i][j]; return c; };
const matvec64 = (A, x) => A.map((row) => d64(row, x));
const r3 = (x) => (x === 0 ? 0 : Number(x.toPrecision(3)));

/** Remove from v its parts along the orthonormal vectors O (two passes, float64). */
function outside(v, O) {
  let r = v.slice();
  for (let pass = 0; pass < 2; pass++) for (const q of O) { const d = d64(q, r); for (let i = 0; i < r.length; i++) r[i] -= d * q[i]; }
  return r;
}
/** An orthonormal basis of the span of the given columns (float64, two passes); dependent columns are dropped. */
function basisOf(cols) {
  const O = [];
  for (const c of cols) {
    const s0 = n64(c);
    if (!(s0 > 0)) continue;
    const r = outside(c, O), s = n64(r);
    if (s > 1e-14 * s0) O.push(r.map((x) => x / s));
  }
  return O;
}
/** Columns of a float64 orthonormal matrix from a Gaussian one: MGS twice (the design's lib2 haarOperator). */
function orthCols(cols) {
  const Q = [];
  for (const c of cols) {
    let v = c.slice();
    for (let pass = 0; pass < 2; pass++) for (const q of Q) { const d = d64(q, v); v = v.map((x, i) => x - d * q[i]); }
    const s = Math.sqrt(d64(v, v));
    Q.push(v.map((x) => x / s));
  }
  return Q;
}
/** The chain (d, e) split where a spring is exactly 0: [first, last] index pairs. */
function chainBlocks(k, e) {
  const out = [];
  for (let a = 0; a < k;) { let b = a; while (b < k - 1 && e[b] !== 0) b++; out.push([a, b]); a = b + 1; }
  return out;
}

/**
 * Eigenvalues of the symmetric tridiagonal (d, e), ascending (float64), by bisection on Sturm
 * counts, block by block where a spring is 0. Each is found to about 10⁻¹⁵ of the size of its
 * block's entries. A chain with a number that is not finite has no notes (all NaN). The checks
 * certify these with exact counts (checkedNotes, chainVerdict).
 */
export function chainNotes(d, e) {
  const k = d.length;
  if (k === 0) return [];
  const ee = Array.from({ length: k - 1 }, (_, i) => e[i]);
  if (![...d, ...ee].every(Number.isFinite)) return new Array(k).fill(NaN);
  const out = [];
  for (const [a, b] of chainBlocks(k, ee)) {
    const m = b - a + 1, dd = d.slice(a, b + 1), e1 = ee.slice(a, b);
    const s = Math.max(...dd.map(Math.abs), ...e1.map(Math.abs));
    if (s === 0) { for (let i = 0; i < m; i++) out.push(0); continue; }
    const D = dd.map((x) => x / s), E2 = e1.map((x) => (x / s) * (x / s));
    const below = (x) => {                     // how many eigenvalues of the scaled block lie below x
      let c = 0, q = 1;
      for (let i = 0; i < m; i++) {
        q = D[i] - x - (i > 0 ? E2[i - 1] / q : 0);
        if (Math.abs(q) < 1e-300) q = -1e-300;
        if (q < 0) c++;
      }
      return c;
    };
    let glo = Infinity, ghi = -Infinity;
    for (let i = 0; i < m; i++) {
      const r = (i > 0 ? Math.sqrt(E2[i - 1]) : 0) + (i < m - 1 ? Math.sqrt(E2[i]) : 0);
      glo = Math.min(glo, D[i] - r); ghi = Math.max(ghi, D[i] + r);
    }
    for (let j = 0; j < m; j++) {              // the (j+1)-th smallest: below(lo) ≤ j < below(hi)
      let lo = glo - 1e-15, hi = ghi + 1e-15;
      for (let it = 0; it < 200 && hi - lo > 1e-16 * Math.max(Math.abs(lo), Math.abs(hi), 1e-15); it++) {
        const mid = lo + (hi - lo) / 2;
        if (below(mid) > j) hi = mid; else lo = mid;
      }
      out.push(((lo + hi) / 2) * s);
    }
  }
  return out.sort((x, y) => x - y);
}

const F64 = new Float64Array(1), U64 = new BigUint64Array(F64.buffer);
/** A finite double as [m, p2, 0] with x = m·2^p2 exactly (m a BigInt). */
function binParts(x) {
  if (x === 0) return [0n, 0, 0];
  F64[0] = x;
  const bits = U64[0], ex = Number((bits >> 52n) & 0x7ffn), fr = bits & 0xfffffffffffffn;
  const m = ex === 0 ? fr : fr | 0x10000000000000n;
  return [bits >> 63n ? -m : m, (ex === 0 ? 1 : ex) - 1075, 0];
}
/**
 * A number the machine wrote, as [m, 0, p10] with value m·10^p10: the shortest decimal that reads
 * back as the same double, which is the machine's own decimal (7 digits at most on the Mark IV).
 */
function decParts(x) {
  if (x === 0) return [0n, 0, 0];
  const t = String(x), [man, ex = '0'] = t.split('e'), [ip, fp = ''] = man.split('.');
  return [BigInt(ip + fp), 0, Number(ex) - fp.length];
}
/** Numbers given as [m, p2, p10], all multiplied by one common 2^a·10^b > 0 so that they are integers. */
function commonInts(parts) {
  const nz = parts.filter(([m]) => m !== 0n);
  const P = Math.min(0, ...nz.map((v) => v[1])), T = Math.min(0, ...nz.map((v) => v[2]));
  return { ints: parts.map(([m, p2, p10]) => (m === 0n ? 0n : (m << BigInt(p2 - P)) * 10n ** BigInt(p10 - T))), P, T };
}
/** BigInt v times 2^p2·10^p10, rounded to a double (to about 15 digits). */
function bigToDouble(v, p2, p10) {
  if (v === 0n) return 0;
  const bl = (v < 0n ? -v : v).toString(2).length;
  if (bl > 900) { const sh = bl - 64; v >>= BigInt(sh); p2 += sh; }
  let x = Number(v);
  for (const [base, e] of [[2, p2], [10, p10]]) { const h = Math.trunc(e / 2); x = x * base ** h * base ** (e - h); }
  return x;
}
/**
 * Exactly how many notes of the chain (d, e) lie below x (lt) and how many equal x (eq), for the
 * decimal numbers the machine wrote in d and e and the double x: Sturm sequences of each block's
 * leading minors in integer arithmetic (one common factor 2^a·10^b makes every entry an integer;
 * the signs are unchanged).
 */
export function exactCount(d, e, x) {
  const k = d.length;
  const { ints } = commonInts([...d.map(decParts), ...e.slice(0, k - 1).map(decParts), binParts(x)]);
  const Di = ints.slice(0, k), Ei = ints.slice(k, 2 * k - 1), Xi = ints[2 * k - 1];
  const sgn = (v) => (v > 0n ? 1 : v < 0n ? -1 : 0);
  let lt = 0, eq = 0;
  for (const [a, b] of chainBlocks(k, Ei.map((v) => (v === 0n ? 0 : 1)))) {
    let p2 = 1n, p1 = Di[a] - Xi, last = 1;
    const step = (p) => { const t = sgn(p); if (t !== 0) { if (t !== last) lt++; last = t; } };
    step(p1);
    for (let i = a + 1; i <= b; i++) { const p = (Di[i] - Xi) * p1 - Ei[i - 1] * Ei[i - 1] * p2; p2 = p1; p1 = p; step(p); }
    if (p1 === 0n) eq++;
  }
  return { lt, eq };
}

/** Doubles in order as BigInts (keyOf(x) < keyOf(y) when x < y), and back. */
function keyOf(x) {
  F64[0] = x;
  const b = U64[0];
  return b >> 63n ? -(b & 0x7fffffffffffffffn) : b;
}
function fromKey(k) {
  U64[0] = k < 0n ? -k | 0x8000000000000000n : k;
  return F64[0];
}
/**
 * The chain's notes, highest first, with the first `count` of them certified by exact counts to
 * within eta (a float64 note that the counts do not confirm is found again by bisection on exact
 * counts); the rest are float64 bisection values. A chain with a
 * number that is not finite has no notes (all NaN).
 */
export function checkedNotes(d, e, eta, count = d.length) {
  const k = d.length, ee = Array.from({ length: Math.max(0, k - 1) }, (_, i) => e[i]);
  const notes = chainNotes(d, ee).reverse();
  if (!notes.every(Number.isFinite)) return notes;
  const above = (x) => { const c = exactCount(d, ee, x); return k - c.lt - c.eq; };   // notes > x
  const atLeast = (x) => k - exactCount(d, ee, x).lt;                                // notes ≥ x
  // every note lies within max |d| + 2·max |e| (Gershgorin), here with room for rounding
  const bound = Math.min(Number.MAX_VALUE, (Math.max(...d.map(Math.abs)) + 2 * Math.max(0, ...ee.map(Math.abs))) * 1.001 + 1e-300);
  for (let i = 0; i < Math.min(count, k); i++) {
    const x = notes[i];
    if (atLeast(x - eta) >= i + 1 && above(x + eta) <= i) continue;
    // bisect on the order of doubles (at most 64 halvings from any bracket), inside a bound on every note
    let lo = -bound, hi = bound;
    for (let it = 0; it < 70 && hi - lo > eta; it++) {
      const mid = fromKey((keyOf(lo) + keyOf(hi)) / 2n);
      if (mid === lo || mid === hi) break;
      if (atLeast(mid) >= i + 1) lo = mid; else hi = mid;
    }
    notes[i] = lo + (hi - lo) / 2;
  }
  return notes;
}

/**
 * The chain checks: the largest |θ_i − t_i| / scale over the chain's highest notes θ_1 ≥ θ_2 ≥ …
 * (counted with repeats) against targets t (largest first), less 10⁻¹³ for the rounding in the
 * Bureau's float64 reference. Each note is certified by exact counts to 10⁻¹²·scale, and whether
 * each |θ_i − t_i| is within tol·scale is decided by exact counts, so no rounding in finding the
 * notes can change the verdict.
 */
function chainVerdict(d, e, targets, scale, tol) {
  const k = d.length, ee = Array.from({ length: k - 1 }, (_, i) => e[i]);
  if (![...d, ...ee].every(Number.isFinite)) return { worst: NaN, at: 0, notes: [] };
  const delta = (tol + 1e-13) * scale;
  const above = (x) => { const c = exactCount(d, ee, x); return k - c.lt - c.eq; };
  const atLeast = (x) => k - exactCount(d, ee, x).lt;
  const certified = targets.every((t, i) => above(t + delta) <= i && atLeast(t - delta) >= i + 1);
  const notes = checkedNotes(d, ee, 1e-12 * scale, targets.length);
  let worst = 0, at = 0;
  targets.forEach((t, i) => { const x = relGap(notes[i] ?? 0, t, scale); if (!(x <= worst)) { worst = x; at = i; } });
  if ((worst <= tol) !== certified) worst = certified ? tol : tol * (1 + 1e-9);
  return { worst, at, notes };
}

/** |x − target| as a fraction of `scale`, less 10⁻¹³ of it for the rounding in the Bureau's own float64 reference. */
const relGap = (x, target, scale) => Math.max(0, Math.abs(x - target) - 1e-13 * scale) / scale;

// ============================================================================= sealed symmetric operators (jobs 1–4)

/**
 * The design's generator (lib2.mjs haarOperator): eigenvalues lamUnit scaled by s = 10^U(−2, 2), and
 * W from the same stream. W[k] is the unit eigenvector for lam[k].
 */
function haar(rng, lamUnit, scale = 10 ** rng.uniform(-2, 2)) {
  const n = lamUnit.length, lam = lamUnit.map((x) => x * scale);
  const G = Array.from({ length: n }, () => Array.from({ length: n }, () => rng.normal()));
  const W = orthCols(G);
  return { n, lam, scale, W };
}
/** b with a part cos1 along eigenvector k, the rest Gaussian, rounded to 3 digits (lib2.mjs withOverlap). */
function withOverlap(rng, op, k, cos1) {
  const n = op.n, u = op.W[k];
  let g = Array.from({ length: n }, () => rng.normal());
  const d = d64(g, u);
  g = g.map((x, i) => x - d * u[i]);
  const s = Math.sqrt(d64(g, g));
  return g.map((x, i) => r3(Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]));
}
const denseOf = (op) => {
  const { n, lam, W } = op, A = Array.from({ length: n }, () => zeros(n));
  for (let k = 0; k < n; k++) {
    const w = W[k], l = lam[k];
    if (l === 0) continue;
    for (let i = 0; i < n; i++) { const t = l * w[i]; if (t === 0) continue; const row = A[i]; for (let j = 0; j < n; j++) row[j] += t * w[j]; }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const m = (A[i][j] + A[j][i]) / 2; A[i][j] = m; A[j][i] = m; }
  return A;
};

/**
 * Deck generators by kind. Each returns { A (dense float64), lam (all eigenvalues, ascending), b,
 * vec(k) }; the same spec always gives the same numbers, so decks carry only the spec.
 */
const GENERATORS = {
  /** an explicit small matrix and b */
  dense: ({ A, b }) => {
    const ev = ref.symEig(A);
    return { A, b, lam: ev.values.slice().sort((x, y) => x - y) };
  },
  /** the SPAN decks of e10b-span-named.mjs: haarDeck(seed, n, lamFn, bMode) */
  spanHaar: ({ seed, n, layout, bMode }) => {
    const rng = makeRng(seed);
    const lamFn = LAYOUTS[layout];
    const lamUnit = Array.from({ length: n }, (_, i) => lamFn(rng, i, n));
    const op = haar(rng, lamUnit);
    let b = Array.from({ length: n }, () => rng.normal());
    if (bMode === 'eig') {
      b = zeros(n);
      op.lam.forEach((l, i) => { const v = op.W[i], c = rng.normal(); for (let t = 0; t < n; t++) b[t] += c * v[t]; });
    }
    const big = Math.max(...b.map(Math.abs)), size = 10 ** rng.uniform(-2, 2);
    b = b.map((x) => r3(x * size / big));
    return { A: denseOf(op), b, lam: op.lam.slice().sort((x, y) => x - y), op };
  },
  /** "three notes": eigenvalues 0.2, 0.55, 1 (a third each), b uniform */
  threeNotes: ({ seed, n }) => {
    const rng = makeRng(seed);
    const op = haar(rng, Array.from({ length: n }, (_, i) => [0.2, 0.55, 1][i % 3]));
    const b = Array.from({ length: n }, () => r3(rng.uniform(-1, 1)));
    return { A: denseOf(op), b, lam: op.lam.slice().sort((x, y) => x - y), op };
  },
};
/** BEST IN SPAN decks (e10c-best.mjs): the named "best" decks, the clear leader, and the random layouts. */
GENERATORS.best = ({ seed, form, layout }) => {
  const rng = makeRng(seed);
  let op, b;
  if (form === 'named') {
    const n = 60, l2 = 0.8, lam = [];
    for (let i = 0; i < n - 2; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : l2 * rng.next());
    op = haar(rng, lam.concat([l2, 1]));
    b = withOverlap(rng, op, n - 1, rng.uniform(0.12, 0.2));
  } else if (form === 'leader') {
    const lam = Array.from({ length: 38 }, () => rng.uniform(0.12, 0.29)).concat([0.3, 1]);
    op = haar(rng, lam);
    b = withOverlap(rng, op, 39, 0.17);
  } else {
    const n = rng.int(40, 60), l2 = rng.uniform(0.1, 0.8);
    const lam = BEST_LAYOUTS[layout](rng, n, l2).concat([l2, 1]);
    op = haar(rng, lam);
    const raw = withOverlap(rng, op, n - 1, rng.uniform(0.13, 0.29));
    const big = Math.max(...raw.map(Math.abs)), s = 10 ** rng.uniform(-1.9, 1.9) / big;
    b = raw.map((x) => r3(x * s));
  }
  return { A: denseOf(op), b, lam: op.lam.slice().sort((x, y) => x - y), op };
};
const BEST_LAYOUTS = {
  wide: (rng, n, l2) => Array.from({ length: n - 2 }, (_, i) => (i < n / 4 ? 0.25 * l2 * rng.next() : l2 * rng.next())),
  high: (rng, n, l2) => Array.from({ length: n - 2 }, () => l2 * rng.uniform(0.4, 1)),
  low: (rng, n, l2) => Array.from({ length: n - 2 }, () => l2 * rng.uniform(0, 0.3)),
  gap: (rng, n, l2) => Array.from({ length: n - 2 }, () => 0.97 * l2 * rng.next()),
};

/** THREE VECTORS decks (e9c2-three.mjs `one`): n = 150, eigenvalues 1 and l2 over a bulk below l2 − 0.02. */
GENERATORS.three = ({ seed, l2, cLo, cHi }) => {
  const rng = makeRng(seed), n = 150, rest = n - 2, lamUnit = [];
  for (let i = 0; i < rest; i++) lamUnit.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : (l2 - 0.02) * rng.next());
  const op = haar(rng, lamUnit.concat([l2, 1]));
  const b = withOverlap(rng, op, n - 1, rng.uniform(cLo, cHi));
  return { A: denseOf(op), b, lam: op.lam.slice().sort((x, y) => x - y), op };
};
/** COPIES decks (e9d-copies.mjs `deck`): n = 100, top five spaced, b with at least 0.02 along each of the top four. */
GENERATORS.copies = ({ seed }) => {
  const rng = makeRng(seed), n = 100;
  const top = [1, rng.uniform(0.6, 0.7)];
  while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.03, 0.05));
  const lam = [];
  for (let i = 0; i < n - 5; i++) lam.push(i < 25 ? 0.25 * rng.next() : (top[4] - 0.03) * rng.next());
  const op = haar(rng, lam.concat(top.slice().reverse()));
  let b, cosMin;
  do {
    b = Array.from({ length: n }, () => r3(rng.uniform(-1, 1)));
    cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(d64(b, op.W[n - i])) / n64(b)));
  } while (cosMin < 0.02);
  return { A: denseOf(op), b, lam: op.lam.slice().sort((x, y) => x - y), op };
};

const LAYOUTS = {
  uniform: (rng) => rng.next(),
  lowbulk: (rng, i) => (i === 0 ? 1 : 0.13 + 0.36 * rng.next()),
};

const OPS = new Map();
/** The deck's operator (cached by its spec). */
export function operatorOf(test) {
  const key = JSON.stringify(test.spec);
  if (!OPS.has(key)) {
    const g = GENERATORS[test.spec.kind](test.spec);
    OPS.set(key, g);
    if (OPS.size > 64) OPS.delete(OPS.keys().next().value);
  }
  return OPS.get(key);
}

const applyCost = ({ cols }) => PER_ENTRY * cols;
const sealedApply = operatorNative({ matrix: (test) => operatorOf(test).A, cost: applyCost });
const APPLY_COST_TEXT = (n) => `${PER_ENTRY * n} cycles for n = ${n}`;

/** Float64 Arnoldi (two passes) on b: per step, the new part of A·q_j over |A·q_j|. */
function stepRatios(A, b, steps) {
  const Q = [b.map((x) => x / n64(b))], out = [];
  for (let j = 0; j < steps; j++) {
    const w = matvec64(A, Q[j]), a = n64(w), r = outside(w, Q), s = n64(r);
    out.push(a === 0 ? 0 : s / a);
    if (!(s > 1e-12 * a)) break;
    Q.push(r.map((x) => x / s));
  }
  return out;
}

// ============================================================================= 8.1 SPAN

const SPAN_ORTH = 1e-3, SPAN_START = 1e-5, SPAN_REC = 1e-4, SPAN_NEW = 1e-3;

/**
 * The Bureau's measures on the player's own columns (design §2.1). Q is n × k (rows), m the
 * returned count. Returns { problem } for a structural failure, else the three measures, the
 * per-column recurrence residuals and the stop verdict.
 */
/** A·q rounded to doubles from the exact products of A's doubles and q's machine decimals. */
function exactMatvec(A, q) {
  if (!q.every(Number.isFinite)) return matvec64(A, q);
  const Qc = commonInts(q.map(decParts));
  return A.map((row) => {
    const Ac = commonInts(row.map(binParts));
    let sum = 0n;
    for (let i = 0; i < q.length; i++) if (Ac.ints[i] !== 0n && Qc.ints[i] !== 0n) sum += Ac.ints[i] * Qc.ints[i];
    return bigToDouble(sum, Ac.P, Qc.T);
  });
}
export function spanMeasures(A, b, Q, m, k) {
  if (!Number.isInteger(m) || m < 1 || m > k) return { problem: `span returned m = ${m}; it must be a whole number from 1 to ${k}` };
  const cols = Array.from({ length: m }, (_, j) => col(Q, j));
  let orth = 0;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const t = d64(cols[i], cols[j]) - (i === j ? 1 : 0); orth += t * t; }
  orth = Math.sqrt(orth);
  const nq = n64(cols[0]), nb = n64(b);
  // the sine from the part of Q[:, 0] at right angles to b (no cancellation near 0)
  const start = nq > 0 && nb > 0 ? Math.min(1, n64(outside(cols[0], [b.map((x) => x / nb)])) / nq) : 1;
  const rec = [], fresh = [], normA = Math.max(...A.map((row) => row.reduce((t, x) => t + Math.abs(x), 0)));
  for (let j = 0; j < m; j++) {
    let Aq = matvec64(A, cols[j]), a = n64(Aq);
    // a small float64 response may be cancellation: work it out exactly from A and the machine's decimals
    if (!(a > 1e-8 * normA * n64(cols[j]))) { Aq = exactMatvec(A, cols[j]); a = n64(Aq); }
    // A·q = 0 (exactly) counts as nothing new, with no recurrence residual
    const zero = !(a > 0);
    fresh.push(zero ? 0 : n64(outside(Aq, basisOf(cols.slice(0, j + 1)))) / a);
    if (j <= m - 2) rec.push(zero ? 0 : n64(outside(Aq, basisOf(cols.slice(0, j + 2)))) / a);
  }
  let stop = null;
  for (let j = 0; j <= m - 2; j++) if (!(fresh[j] >= SPAN_NEW)) { stop = `column ${j + 1} carries nothing new from the rig: the part of A·Q[:, ${j}] outside columns 0 to ${j} is ${fmtMeasure(fresh[j])} of its length, under 10⁻³`; break; }
  if (!stop && m < k && fresh[m - 1] > SPAN_NEW) stop = `the rig still had something new after column ${m - 1}: the part of A·Q[:, ${m - 1}] outside columns 0 to ${m - 1} is ${fmtMeasure(fresh[m - 1])} of its length, over 10⁻³`;
  return { orth, start, rec, recMax: Math.max(0, ...rec), fresh, stop };
}

const SPAN_LABELS = {
  orth: 'the departure of your columns from length 1 and right angles, ‖QᵀQ − I‖,',
  start: 'the sine of the angle between Q[:, 0] and b',
  rec: 'the largest part of a response A·Q[:, j] outside columns 0 to j + 1, as a fraction of its length,',
};

function spanCheck(test, mem, info) {
  const { A } = operatorOf(test), k = test.dims.k;
  const r = spanMeasures(A, info.loaded.b, mem.Q, mem.m, k);
  if (r.problem) return { ok: false, label: 'the count m', message: r.problem };
  if (r.stop) return { ok: false, label: 'where your columns stop', message: r.stop };
  const parts = [['orth', r.orth, SPAN_ORTH], ['start', r.start, SPAN_START], ['rec', r.recMax, SPAN_REC]];
  let worst = parts[0];
  for (const p of parts) if (p[1] / p[2] > worst[1] / worst[2]) worst = p;
  let where = '';
  if (worst[0] === 'rec') { const j = r.rec.indexOf(r.recMax); where = `The worst is A·Q[:, ${j}]`; }
  return verdict(worst[1], worst[2], SPAN_LABELS[worst[0]], where);
}

const SPAN_SRC = {
  intended: `k = Q.shape[1]
Q[:, 0] = b / sqrt(dot(b, b))
for j in range(1, k):
    apply(Q[:, j - 1], w)
    a = sqrt(dot(w, w))
    for t in range(2):
        for i in range(j):
            d = dot(Q[:, i], w)
            w[:] = w - d * Q[:, i]
    s = sqrt(dot(w, w))
    if s <= 0.001 * a:
        return j
    Q[:, j] = w / s
return k
`,
  naive: `k = Q.shape[1]
Q[:, 0] = b / sqrt(dot(b, b))
for j in range(1, k):
    apply(Q[:, j - 1], w)
    Q[:, j] = w / sqrt(dot(w, w))
for j in range(1, k):
    for t in range(2):
        for i in range(j):
            d = dot(Q[:, i], Q[:, j])
            Q[:, j] = Q[:, j] - d * Q[:, i]
    Q[:, j] = Q[:, j] / sqrt(dot(Q[:, j], Q[:, j]))
return k
`,
};
SPAN_SRC.onePass = SPAN_SRC.intended.replace('for t in range(2):', 'for t in range(1):');
SPAN_SRC.noStop = SPAN_SRC.intended.replace('    if s <= 0.001 * a:\n        return j\n', '');
SPAN_SRC.exactZero = SPAN_SRC.intended.replace('if s <= 0.001 * a:', 'if s == 0:');
SPAN_SRC.classical = `k = Q.shape[1]
Q[:, 0] = b / sqrt(dot(b, b))
for j in range(1, k):
    apply(Q[:, j - 1], w)
    a = sqrt(dot(w, w))
    for t in range(2):
        for i in range(j):
            v[i] = dot(Q[:, i], w)
        for i in range(j):
            w[:] = w - v[i] * Q[:, i]
    s = sqrt(dot(w, w))
    if s <= 0.001 * a:
        return j
    Q[:, j] = w / s
return k
`;

export const span = {
  id: 'span', chapter: 8, order: 1, title: 'SPAN',
  brief: card({
    budget: `At most 70,000 cycles on each deck.`,
    ret: `Write into the first m columns of <code>Q</code> vectors of length 1 at right angles to
one another: Q[:, 0] must point along b, and for each j &lt; m &minus; 1 the response
A&middot;Q[:, j] must be a combination of columns 0 to j + 1. Return <code>m</code>, the number of columns you wrote (k, or fewer if the rig has
nothing new to give).`,
    given: `A, n by n, which you cannot read: <code>apply(x, y)</code> sets y to A&middot;x
(${PER_ENTRY} cycles for each entry of x). A is symmetric. Its eigenvalues lie between 0 and
&lambda;<sub>max</sub>, where &lambda;<sub>max</sub> is between 10<sup>&minus;2</sup> and
10<sup>2</sup>, and every eigenvalue that is not zero is at least 10<sup>&minus;6</sup>&middot;&lambda;<sub>max</sub>.
<code>b</code>, a vector of n numbers (3 &le; n &le; 60), not all zero, each with 3 significant
digits; the largest |b[i]| is between 10<sup>&minus;2</sup> and 10<sup>2</sup>. <code>Q</code> is
n by k, where k (2 &le; k &le; 10, k &le; n) is the number of columns of Q. <code>w</code> and
<code>v</code> are spare vectors of n numbers. Q, v and w may hold old numbers when your routine
starts. The response A&middot;b has length at least 10<sup>&minus;6</sup>&middot;&lambda;<sub>max</sub>&middot;|b|.
The rig's step promise (in exact arithmetic): suppose you build columns of length 1 at right angles
one at a time, starting from b/|b|. Take the response to the previous column, and make each new column
from the part that is not a combination of the columns so far. At each of the first k &minus; 1 steps,
that part is either at least 5 % of the response's length or less than 10<sup>&minus;9</sup> of it.`,
    accept: `With Q<sub>m</sub> = columns 0 to m &minus; 1 of Q, all in float64: 1 &le; m &le; k;
&Vert;Q<sub>m</sub><sup>T</sup>Q<sub>m</sub> &minus; I&Vert; &le; 10<sup>&minus;3</sup> (the square
root of the sum of the squares of the entries); the sine of the angle between Q[:, 0] and b is at most
10<sup>&minus;5</sup>; for j = 0 to m &minus; 2 the part of A&middot;Q[:, j] outside the span of
columns 0 to j + 1 (what is left after removing its best combination of them) is at most
10<sup>&minus;4</sup>&middot;|A&middot;Q[:, j]|; for j = 0 to m &minus; 2 the part of
A&middot;Q[:, j] outside the span of columns 0 to j is at least 10<sup>&minus;3</sup>&middot;|A&middot;Q[:, j]|;
and if m &lt; k, the part of A&middot;Q[:, m &minus; 1] outside the span of columns 0 to m &minus; 1
is at most 10<sup>&minus;3</sup>&middot;|A&middot;Q[:, m &minus; 1]|. A response of length 0 counts
as having nothing new.`,
    acceptPlain: `Your columns must have length 1 and be at right angles (to 10<sup>&minus;3</sup>),
the first must point along b (to 10<sup>&minus;5</sup>), and the rig's response to each column but the
last must be made of the columns up to the next one (to 10<sup>&minus;4</sup> of its length). Return
m = k unless you stop early. You may stop early, at m &lt; k, only when the response to column
m &minus; 1 has at most 10<sup>&minus;3</sup> of its length outside columns 0 to m &minus; 1; before
that, the response to each column j must have at least 10<sup>&minus;3</sup> of its length outside
columns 0 to j.`,
    from: 'Bridge Office, sealed test rig',
    body: `<p>The rig is sealed. Put a load x on it and it reports the deflections y = A&middot;x. We
want a set of loads, each of unit size and at right angles to the others, the first along b, such
that the rig's response to each load but the last is made of that load, the ones before it and the
next one.</p>
<p>Stop when the rig has nothing new to give, and tell us how many loads you have.</p>`,
  }),
  hints: [
    `<p>The check stops first on <em>bridge, k = 8</em>. Select <em>bridge, k = 10 (40)</em>
(n = 40, k = 10), where it is clearer, and run it. The picture <i>Part outside the next column</i>
climbs from about 10<sup>&minus;7</sup> at column 0 to 0.15 at column 8. Now
take your ninth power (the vector you got by applying the rig eight times to b, before cleaning)
and remove its parts along the eight powers before it. Compare the length of what is left with the
length of the power.</p>`,
    `<p>What is left is about 4&middot;10<sup>&minus;5</sup> of the power's length at column 8 and
10<sup>&minus;5</sup> at column 9. Rounding in the powers and in the cleaning has already moved
what is left by about 6 % of its length at column 8 and 40 % at column 9. Each
application of the rig pulls the vector toward A's direction with the largest eigenvalue, so by the
ninth power almost all of it lies along the earlier powers. Cleaning afterwards cannot bring back
digits that rounding has already removed.</p>`,
    `<p>Clean each new vector against the columns you have <i>before</i> you put it back into the
rig: apply the rig to the newest clean column, remove from the response its parts along every
column so far (the dot product with each column, times that column), normalise what is left, and
store it as the next column. The rig then only ever sees vectors at right angles to the earlier
ones. Remove the parts twice, as your first program did: one pass leaves a trace of the earlier
columns once the rig has settled on its top direction. When what is left is tiny compared with the
rig's response (under 10<sup>&minus;3</sup> of its length, say), the rig has nothing new to give:
stop and return how many columns you have. This is the Arnoldi process (1951).</p>`,
  ],
  notes: {
    syntax: [
      { id: 'span:apply', manual: 'calls',
        html: `<code>apply(x, y)</code> is a Bureau routine that you cannot read: it sets the vector y
to A&middot;x and costs ${PER_ENTRY} cycles for each entry of x. x and y may be rows or columns of a
matrix, but they must not share any entry.`,
        code: `apply(Q[:, 0], w)       # w = A times column 0 of Q\nd = dot(Q[:, 0], w)\nreturn 1` },
    ],
    tips: [
      { id: 'divide', on: 'fault', kind: 'divide-by-zero',
        html: `On <em>no new direction</em> (A = 2I, b = e<sub>0</sub>) the rig's response to b is 2b, so
nothing is left once its part along b is removed.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], exports: [], dims: ['n', 'k'],
  routines: [{ name: 'span', params: [vector('b', 'in'), matrix('Q', 'out', ['n', 'k']), vector('v', 'scratch'), vector('w', 'scratch'), scalar('m', 'out', 'int')], starter: '' }],
  natives: { apply: sealedApply },
  tests() {
    const deck = (name, spec, k, extra = {}) => {
      const g = operatorOf({ spec }), n = g.b.length;
      return { name, dims: { n, k }, spec, inputs: { b: g.b, ...(extra.inputs || {}) }, ...extra.fields };
    };
    const decks = [
      deck('three stations', { kind: 'dense', A: [[2, 1, 0], [1, 2, 1], [0, 1, 2]], b: [1, 0, 0] }, 3),
      deck('small', { kind: 'spanHaar', seed: 'e10b small 1', n: 20, layout: 'uniform', bMode: 'dense' }, 4),
      deck('bridge, k = 8', { kind: 'spanHaar', seed: 'e10b bridge8 1', n: 40, layout: 'uniform', bMode: 'dense' }, 8),
      deck('bridge, k = 10 (40)', { kind: 'spanHaar', seed: 'e10b bridge10 1', n: 40, layout: 'uniform', bMode: 'dense' }, 10),
      deck('bridge, k = 10 (60)', { kind: 'spanHaar', seed: 'e10b bridge10 2', n: 60, layout: 'uniform', bMode: 'dense' }, 10),
      deck('low bulk', { kind: 'spanHaar', seed: 'e10b lowbulk 4', n: 40, layout: 'lowbulk', bMode: 'eig' }, 10),
      deck('no new direction', { kind: 'dense', A: Array.from({ length: 20 }, (_, i) => Array.from({ length: 20 }, (__, j) => (i === j ? 2 : 0))), b: [1, ...zeros(19)] }, 5),
      deck('three notes', { kind: 'threeNotes', seed: 'e10b three notes 1', n: 40 }, 6),
      deck('old numbers in Q', { kind: 'spanHaar', seed: 'span old numbers', n: 12, layout: 'uniform', bMode: 'dense' }, 5,
        { inputs: { Q: Array.from({ length: 12 }, () => new Array(5).fill(9)), v: new Array(12).fill(9), w: new Array(12).fill(9) } }),
    ];
    for (const [i, [n, k]] of [[30, 7], [50, 9], [60, 10]].entries()) {
      for (let t = 0; ; t++) {
        const spec = { kind: 'spanHaar', seed: `span random ${i + 1} ${t}`, n, layout: 'uniform', bMode: 'dense' };
        const g = operatorOf({ spec });
        if (Math.min(...stepRatios(g.A, g.b, k - 1)) < 0.06) continue;
        decks.push(deck(`random, n = ${n}`, spec, k));
        break;
      }
    }
    return decks;
  },
  check: spanCheck,
  views: [
    { kind: 'plot', title: 'Part outside the next column',
      about: 'For each column j from 0 to m − 2: the part of the rig’s response A·Q[:, j] that is not a combination of columns 0 to j + 1, as a fraction of its length. The dashed line is the 10⁻⁴ allowed.',
      data(test, mem) {
        const { A } = operatorOf(test), k = test.dims.k, m = Number.isInteger(mem.m) ? Math.max(1, Math.min(k, mem.m)) : k;
        const cols = Array.from({ length: m }, (_, j) => col(mem.Q, j));
        const x = [], y = [];
        for (let j = 0; j + 1 < m; j++) {
          const Aq = matvec64(A, cols[j]), a = n64(Aq);
          x.push(j); y.push(a === 0 ? 0 : n64(outside(Aq, basisOf(cols.slice(0, j + 2)))) / a);
        }
        return { x, series: [{ label: 'part outside', y }], logy: true, floor: 1e-10, points: true, lines: [{ y: SPAN_REC, label: 'allowed' }], xlabel: 'column j' };
      } },
    { kind: 'heat', title: 'Right angles, QᵀQ − I',
      about: 'Off the diagonal, entry (i, j) is the size of the dot product of columns i and j of Q: zero means at right angles. On the diagonal it is the difference between the squared length of the column and 1.',
      data(test, mem) {
        const k = test.dims.k, m = Number.isInteger(mem.m) ? Math.max(1, Math.min(k, mem.m)) : k;
        const cols = Array.from({ length: m }, (_, j) => col(mem.Q, j));
        return { cells: cols.map((a, i) => cols.map((c, j) => Math.abs(d64(a, c) - (i === j ? 1 : 0)))), log: true, floor: 1e-9 };
      } },
  ],
  limits: { cyclesPerTest: 70000 },
  par: { cycles: 156882, size: 13, error: 0.0172 },
  solutions: {
    intended: { sources: { span: SPAN_SRC.intended }, expect: 'pass' },
    naive: { sources: { span: SPAN_SRC.naive }, expect: 'fail', failsOn: 'bridge, k = 10 (40)' },
    'one cleaning pass': { sources: { span: SPAN_SRC.onePass }, expect: 'fail', failsOn: 'low bulk' },
    'no stop rule': { sources: { span: SPAN_SRC.noStop }, expect: 'fail', failsOn: 'no new direction' },
    'stops only at exactly zero': { sources: { span: SPAN_SRC.exactZero }, expect: 'fail', failsOn: 'three notes' },
    'classical cleaning, twice': { sources: { span: SPAN_SRC.classical }, expect: 'pass' },
  },
};

// ============================================================================= 8.2 BEST IN SPAN

const BEST_TOL = 1e-5;

/** Eigenvalues of the deck's A, largest first. */
const topOf = (test, count) => operatorOf(test).lam.slice(-count).reverse();

/** The family BEST IN SPAN's large decks state, checked on the loaded b (also used by the tests). */
export function bestFamily(test) {
  const g = operatorOf(test), n = g.b.length, lam = g.lam, l1 = lam[n - 1], l2 = lam[n - 2];
  const u = g.op ? g.op.W[g.op.lam.indexOf(l1)] : null;
  const cos = u ? Math.abs(d64(g.b, u)) / n64(g.b) : null;
  const big = Math.max(...g.b.map(Math.abs));
  return { n, l1, ratio: l2 / l1, cos, big, minStep: Math.min(...stepRatios(g.A, g.b, test.dims.k - 1)), low: lam[0] };
}

const BEST_SRC = {
  intended: `k = Q.shape[1]
for i in range(k):
    S[i, :] = 0
Q[:, 0] = b / sqrt(dot(b, b))
for j in range(k):
    apply(Q[:, j], w)
    for t in range(2):
        for i in range(j + 1):
            c = dot(Q[:, i], w)
            S[i, j] = S[i, j] + c
            w[:] = w - c * Q[:, i]
    if j + 1 < k:
        Q[:, j + 1] = w / sqrt(dot(w, w))
for i in range(k):
    for j in range(i):
        S[i, j] = S[j, i]
v[:] = 0
v[0] = 1
for step in range(100):
    for i in range(k):
        w[i] = dot(S[i, :], v[0:k])
    lam = dot(v[0:k], w[0:k]) / dot(v[0:k], v[0:k])
    v[0:k] = w[0:k] / sqrt(dot(w[0:k], w[0:k]))
return lam
`,
  power: `k = Q.shape[1]
v[:] = b / sqrt(dot(b, b))
for j in range(k):
    apply(v, w)
    lam = dot(v, w)
    v[:] = w / sqrt(dot(w, w))
return lam
`,
  aitken: `k = Q.shape[1]
v[:] = b / sqrt(dot(b, b))
l0 = 0
l1 = 0
l2 = 0
for j in range(k):
    apply(v, w)
    l0 = l1
    l1 = l2
    l2 = dot(v, w)
    v[:] = w / sqrt(dot(w, w))
d = l2 - 2 * l1 + l0
if d == 0:
    return l2
lam = l2 - (l2 - l1) * (l2 - l1) / d
return lam
`,
  plane: `k = Q.shape[1]
v[:] = b / sqrt(dot(b, b))
apply(v, w)
th = dot(v, w)
for j in range(1, k):
    apply(w, Q[:, 0])
    g11 = dot(v, v)
    g12 = dot(v, w)
    g22 = dot(w, w)
    h22 = dot(w, Q[:, 0])
    a = g11 * g22 - g12 * g12
    bb = 2 * g22 * g12 - g12 * g22 - h22 * g11
    c = g12 * h22 - g22 * g22
    disc = bb * bb - 4 * a * c
    if disc < 0:
        disc = 0
    th = (sqrt(disc) - bb) / (2 * a)
    y1 = g22 - th * g12
    y2 = th * g11 - g12
    v[:] = y1 * v + y2 * w
    w[:] = y1 * w + y2 * Q[:, 0]
    s = sqrt(dot(v, v))
    v[:] = v / s
    w[:] = w / s
return th
`,
  reapply: `k = Q.shape[1]
for i in range(k):
    S[i, :] = 0
Q[:, 0] = b / sqrt(dot(b, b))
for j in range(k):
    apply(Q[:, j], w)
    for t in range(2):
        for i in range(j + 1):
            c = dot(Q[:, i], w)
            w[:] = w - c * Q[:, i]
    if j + 1 < k:
        Q[:, j + 1] = w / sqrt(dot(w, w))
for j in range(k):
    apply(Q[:, j], w)
    for i in range(k):
        S[i, j] = dot(Q[:, i], w)
v[:] = 0
v[0] = 1
for step in range(100):
    for i in range(k):
        w[i] = dot(S[i, :], v[0:k])
    lam = dot(v[0:k], w[0:k]) / dot(v[0:k], v[0:k])
    v[0:k] = w[0:k] / sqrt(dot(w[0:k], w[0:k]))
return lam
`,
};
BEST_SRC.onePass = BEST_SRC.intended.replace('for t in range(2):', 'for t in range(1):');
BEST_SRC.noClear = BEST_SRC.intended.replace('for i in range(k):\n    S[i, :] = 0\n', '');

const BEST_LABEL = 'the difference between lam and the largest eigenvalue, as a fraction of that eigenvalue,';

export const bestInSpan = {
  id: 'best-in-span', chapter: 8, order: 2, title: 'BEST IN SPAN',
  brief: card({
    ret: `Return <code>lam</code>, the largest eigenvalue of A, using at most k tests of the rig.`,
    budget: `At most k calls of <code>apply</code> on each deck: 2 on <em>in the plane</em>, 10 on every
other deck. At most 140,000 cycles on each deck.`,
    given: `A, n by n, which you cannot read: <code>apply(x, y)</code> sets y to A&middot;x
(${PER_ENTRY} cycles for each entry of x). A is symmetric and its eigenvalues lie between 0 and
&lambda;<sub>1</sub>, the largest. k is the number of columns of <code>Q</code>. The deck <em>in the
plane</em> is n = 3, k = 2, A = [[2, 1, 0], [1, 2, 0], [0, 0, 0.5]], b = (1, 0, 0). Every other deck
has k = 10 and 40 &le; n &le; 60; &lambda;<sub>1</sub> is between 10<sup>&minus;2</sup> and
10<sup>2</sup>; the next eigenvalue is at most 0.8&middot;&lambda;<sub>1</sub>; and the part of
<code>b</code> along the eigenvector of &lambda;<sub>1</sub> is between 0.12 and 0.3 of b's length. On those decks, suppose you build vectors
of length 1 at right angles one at a time, starting from b/|b|: take the rig's response to the
previous vector, and make each new vector from the part that is not a combination of the vectors so
far. In exact arithmetic, at each of the first k &minus; 1 steps that part is at least 5 % of the
response's length. b has n numbers
with 3 significant digits, the largest between 10<sup>&minus;2</sup> and 10<sup>2</sup> in size.
<code>Q</code> (n by k), <code>S</code> (k by k), <code>v</code> and <code>w</code> (n numbers each)
are yours to use, and may hold old numbers when your routine starts.`,
    accept: `|lam &minus; &lambda;<sub>1</sub>| &le; 10<sup>&minus;5</sup>&middot;&lambda;<sub>1</sub>, computed by
the Bureau in float64, which allows 10<sup>&minus;13</sup>&middot;&lambda;<sub>1</sub> more for its own
rounding`,
    acceptPlain: `lam must agree with the largest eigenvalue of A to within 10<sup>&minus;5</sup> of
its size.`,
    from: 'Admiralty, hull trials',
    body: `<p>We want the hull's strongest mode: the largest eigenvalue of its stiffness. The
stiffness is sealed in the rig. Each test on the rig costs a day, and we can spare k of them.</p>`,
  }),
  hints: [
    `<p>On <em>in the plane</em> you can see the answer by hand. b = (1, 0, 0) and
A&middot;b = (2, 1, 0) span the plane of the first two axes, and A's strongest mode, (1, 1, 0), lies
in that plane, with eigenvalue 3. Power steps give the quotients 2 and 2.8: after two tests they
are still 0.2 short.</p>`,
    `<p>The last vector is only one point of the plane. Every vector in the plane is a
combination of b and A&middot;b, and the rig's response to any such combination is the same
combination of A&middot;b and A&middot;A&middot;b, which you have already measured. So you can
compute the quotient x&middot;A&middot;x / x&middot;x for every nonzero x in the plane without
another test. Which x makes it largest?</p>`,
    `<p>Write the operator's action on the plane as a 2 by 2 matrix: with orthonormal q<sub>0</sub>,
q<sub>1</sub> spanning the plane, entry (i, j) is q<sub>i</sub>&middot;A&middot;q<sub>j</sub>. Its
larger eigenvalue (by NO SHEAR's turn, or by power steps on this small matrix) is the largest
quotient over the plane. With k tests the same matrix is k by k, on the k orthonormal vectors that
SPAN builds, and you computed its entries while cleaning in SPAN. For i &le; j, entry (i, j) is the sum
of the two coefficients of column i removed from A&middot;q<sub>j</sub>, and the matrix is symmetric,
so entry (j, i) is the same. Its largest eigenvalue is the largest quotient over the span that the k tests
built, and power steps on the small matrix cost no tests. This is the
Rayleigh&ndash;Ritz method.</p>`,
  ],
  notes: {
    tips: [
      { id: 'quota', on: 'fault', kind: 'call-quota',
        html: `Each deck allows k tests. A test you make once can be used many times: keep the
responses you need.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], exports: [], dims: ['n', 'k'],
  routines: [{ name: 'best', params: [vector('b', 'in'), matrix('Q', 'scratch', ['n', 'k']), matrix('S', 'scratch', ['k', 'k']), vector('v', 'scratch'), vector('w', 'scratch'), scalar('lam', 'out')], starter: '' }],
  natives: { apply: sealedApply },
  tests() {
    const deck = (name, spec, k, inputs = {}) => {
      const g = operatorOf({ spec }), n = g.b.length;
      return { name, dims: { n, k }, spec, calls: { apply: k }, inputs: { b: g.b, ...inputs } };
    };
    const decks = [
      deck('in the plane', { kind: 'dense', A: [[2, 1, 0], [1, 2, 0], [0, 0, 0.5]], b: [1, 0, 0] }, 2, { v: [0, -1, -1], w: [9, 9, 9] }),
      deck('clear leader', { kind: 'best', seed: 'clear leader 1', form: 'leader' }, 10),
      ...[3, 4, 11, 14].map((s) => deck(`best ${s}`, { kind: 'best', seed: `e9b best10 ${s}`, form: 'named' }, 10)),
      deck('old numbers in S', { kind: 'best', seed: 'e9b best10 3', form: 'named' }, 10,
        { S: Array.from({ length: 10 }, () => new Array(10).fill(9.99)), Q: Array.from({ length: 60 }, () => new Array(10).fill(9.99)), v: new Array(60).fill(9.99), w: new Array(60).fill(9.99) }),
    ];
    for (const [i, layout] of ['wide', 'gap', 'high'].entries()) {
      for (let t = 1; ; t++) {
        const spec = { kind: 'best', seed: `e10c ${layout} ${t}`, form: 'random', layout };
        const f = bestFamily({ spec, dims: { k: 10 } });
        if (f.cos < 0.12 || f.cos > 0.3 || f.big < 0.01 || f.big > 100 || f.minStep < 0.06 || f.ratio > 0.8) continue;
        decks.push(deck(`random, n = ${f.n}`, spec, 10));
        break;
      }
    }
    return decks;
  },
  check(test, mem) {
    const l1 = topOf(test, 1)[0];
    return verdict(relGap(mem.lam, l1, l1), BEST_TOL, BEST_LABEL);
  },
  views: [
    { kind: 'heat', title: 'QᵀAQ on your columns',
      about: 'Entry (i, j) is Q[:, i]·A·Q[:, j], computed by the Bureau from the columns of Q as they are now (sizes on a log scale).',
      data(test, mem) {
        const { A } = operatorOf(test), k = test.dims.k;
        const cols = Array.from({ length: k }, (_, j) => col(mem.Q, j));
        const AQ = cols.map((c) => matvec64(A, c));
        return { cells: cols.map((a) => AQ.map((y) => Math.abs(d64(a, y)))), log: true };
      } },
    { kind: 'ticks', title: 'Eigenvalues and lam',
      about: 'Ticks: the largest eigenvalues of A (up to five), divided by the largest. Dot: your lam on the same scale, once returned.',
      data(test, mem) {
        const top = topOf(test, 5), l1 = top[0];
        return { truth: top.map((x) => x / l1), marks: Number.isFinite(mem.lam) ? [mem.lam / l1] : [], window: [0, 1.1] };
      } },
  ],
  limits: { cyclesPerTest: 140000, calls: { apply: 10 } },
  par: { cycles: 568996, size: 23, error: 0.0868 },
  solutions: {
    intended: { sources: { best: BEST_SRC.intended }, expect: 'pass' },
    naive: { sources: { best: BEST_SRC.power }, expect: 'fail', failsOn: 'in the plane' },
    'power steps, large decks': { sources: { best: BEST_SRC.power }, expect: 'fail', failsOn: 'best 14' },
    'extrapolated quotients': { sources: { best: BEST_SRC.aitken }, expect: 'fail', failsOn: 'best 11' },
    'best in the plane at each step': { sources: { best: BEST_SRC.plane }, expect: 'fail', failsOn: 'best 3' },
    'one cleaning pass': { sources: { best: BEST_SRC.onePass }, expect: 'fail', failsOn: 'clear leader' },
    'S not cleared': { sources: { best: BEST_SRC.noClear }, expect: 'fail', failsOn: 'old numbers in S' },
    'applies the rig again to fill S': { sources: { best: BEST_SRC.reapply }, expect: 'fail', failsOn: 'in the plane' },
  },
};

// ============================================================================= 8.3 THREE VECTORS

const CHAIN_TOL = 1e-5;
const CHAIN_DEF = `A <b>chain</b> (d, e) of k weights on springs is the k by k symmetric matrix with
d[0], &hellip;, d[k &minus; 1] on its diagonal and e[0], &hellip;, e[k &minus; 2] just above and just
below it (e[i] at (i, i + 1) and (i + 1, i)); its <b>notes</b> are that matrix's eigenvalues.`;

/** Family figures for the chain jobs, on the loaded b (also used by the tests). */
export function chainFamily(test) {
  const g = operatorOf(test), n = g.b.length, lam = g.lam, l1 = lam[n - 1];
  const W = g.op.W, idx = (l) => g.op.lam.indexOf(l);
  const cos = (i) => Math.abs(d64(g.b, W[idx(lam[n - 1 - i])])) / n64(g.b);
  return { n, l1, lam, cos, big: Math.max(...g.b.map(Math.abs)), minStep: Math.min(...stepRatios(g.A, g.b, test.dims.k - 1)) };
}

const THREE_SRC = {
  intended: `k = len(d)
u[:] = 0
v[:] = b / sqrt(dot(b, b))
s = 0
for j in range(k):
    apply(v, w)
    w[:] = w - s * u
    d[j] = dot(v, w)
    w[:] = w - d[j] * v
    if j + 1 < k:
        s = sqrt(dot(w, w))
        e[j] = s
        u[:] = v
        v[:] = w / s
`,
  power: `k = len(d)
v[:] = b / sqrt(dot(b, b))
for j in range(k):
    apply(v, w)
    lam = dot(v, w)
    v[:] = w / sqrt(dot(w, w))
d[:] = 0
e[:] = 0
d[0] = lam
`,
  plane: `k = len(d)
v[:] = b / sqrt(dot(b, b))
apply(v, w)
th = dot(v, w)
for j in range(1, k):
    apply(w, u)
    g11 = dot(v, v)
    g12 = dot(v, w)
    g22 = dot(w, w)
    h22 = dot(w, u)
    a = g11 * g22 - g12 * g12
    bb = 2 * g22 * g12 - g12 * g22 - h22 * g11
    c = g12 * h22 - g22 * g22
    disc = bb * bb - 4 * a * c
    if disc < 0:
        disc = 0
    th = (sqrt(disc) - bb) / (2 * a)
    y1 = g22 - th * g12
    y2 = th * g11 - g12
    v[:] = y1 * v + y2 * w
    w[:] = y1 * w + y2 * u
    s = sqrt(dot(v, v))
    v[:] = v / s
    w[:] = w / s
d[:] = 0
e[:] = 0
d[0] = th
`,
};
THREE_SRC.alphaFirst = `k = len(d)
u[:] = 0
v[:] = b / sqrt(dot(b, b))
s = 0
for j in range(k):
    apply(v, w)
    d[j] = dot(v, w)
    w[:] = w - d[j] * v - s * u
    if j + 1 < k:
        s = sqrt(dot(w, w))
        e[j] = s
        u[:] = v
        v[:] = w / s
`;

const chainLabel = (what) => `the largest difference between ${what} and the eigenvalues of A, as a fraction of the largest eigenvalue,`;

export const threeVectors = {
  id: 'three-vectors', chapter: 8, order: 3, title: 'THREE VECTORS',
  brief: card({
    ret: `Write into <code>d</code> and <code>e</code> a chain of k weights whose highest note is
the largest eigenvalue of A, using at most k tests of the rig and no vectors but u, v and w.`,
    budget: `At most k = 30 calls of <code>apply</code> on each deck, and at most 200,000 cycles. Room for
three vectors of n numbers, <code>u</code>, <code>v</code> and <code>w</code>, and at most 16 names for single numbers (every scalar and loop counter you assign, and the dimensions, count).
<code>b</code> may be read, not written.`,
    given: `${CHAIN_DEF} A, n by n with n = 150, which you cannot read: <code>apply(x, y)</code> sets
y to A&middot;x (${PER_ENTRY * 150} cycles). A is symmetric with eigenvalues between 0 and
&lambda;<sub>1</sub>, the largest, which is between 10<sup>&minus;2</sup> and 10<sup>2</sup>; the next
eigenvalue is at most 0.95&middot;&lambda;<sub>1</sub>. <code>b</code> has n numbers with 3
significant digits, the largest between 10<sup>&minus;2</sup> and 10<sup>2</sup> in size, and its part
along the eigenvector of &lambda;<sub>1</sub> is at least 0.05 of its length. Suppose you build vectors of length 1 at right angles one at a time, starting from b/|b|: take the
rig's response to the previous vector, and make each new vector from the part that is not a
combination of the vectors so far. In exact arithmetic, at each of the first k &minus; 1 steps that
part is at least 5 % of the response's length. k = 30 is the length of <code>d</code>;
<code>e</code> has k &minus; 1 numbers. d, e, u, v and w may hold old numbers when your routine
starts.`,
    accept: `With &theta;<sub>1</sub> the largest note of the chain (d, e), computed by the Bureau in
float64 (with 10<sup>&minus;13</sup>&middot;&lambda;<sub>1</sub> more allowed for its own rounding):
|&theta;<sub>1</sub> &minus; &lambda;<sub>1</sub>| &le; 10<sup>&minus;5</sup>&middot;&lambda;<sub>1</sub>`,
    acceptPlain: `The Bureau sounds your chain: its highest note must agree with the largest
eigenvalue of A to within 10<sup>&minus;5</sup> of its size.`,
    from: 'Admiralty, larger hulls',
    body: `<p>The larger hulls have 150 stations. The rig's tape has room for three readings of 150
numbers and nothing else, and we can spare 30 tests. Give us a chain of 30 weights on springs that
rings at the hull's strongest note, and the Bureau will sound it.</p>`,
  }),
  hints: [
    `<p>On <em>three 47</em>, power steps end about 1 % below the largest eigenvalue after 30 tests.
A program like BEST IN SPAN's, which keeps every clean vector, would need a table of 150 by 30
numbers here, but there is room for only three vectors. Run your accepted BEST IN SPAN program again and look at its picture
<i>QᵀAQ on your columns</i> on <em>random, n = 60</em>, or any deck with k = 10: which entries of the small matrix are not tiny?</p>`,
    `<p>Everything more than one place from the diagonal was rounding, 10<sup>&minus;5</sup> or
less of the entries beside it. For a symmetric A, the response to column j has no part along columns 0 to
j &minus; 2 (in exact arithmetic): when you cleaned A&middot;q<sub>j</sub>, only q<sub>j</sub> and
q<sub>j&minus;1</sub> had anything to remove. So the small matrix is a chain, and you need only the
last two clean vectors to make the next.</p>`,
    `<p>Keep the last two clean vectors. Apply the rig to the newest, remove from the response its
parts along those two, and normalise what is left: that is the next clean vector. The part you
removed along the newest is d[j]; the length of what was left before normalising is e[j], and it is also the part you will remove along that same newest vector at the next step. In exact arithmetic the chain is the
operator's matrix on the clean vectors. This is the Lanczos process (1950).</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], exports: [], dims: ['n', 'k'],
  routines: [{ name: 'chain3', params: [vector('b', 'in'), vector('d', 'out', ['k']), vector('e', 'out', ['k-1']), vector('u', 'scratch'), vector('v', 'scratch'), vector('w', 'scratch')], starter: '' }],
  natives: { apply: sealedApply },
  tests() {
    const deck = (name, spec, inputs = {}) => ({ name, dims: { n: 150, k: 30 }, spec, inputs: { b: operatorOf({ spec }).b, ...inputs } });
    const decks = [
      deck('clear leader', { kind: 'three', seed: 'three clear leader 1', l2: 0.5, cLo: 0.1, cHi: 0.2 }),
      ...[47, 96, 105].map((s) => deck(`three ${s}`, { kind: 'three', seed: `e9c three ${s}`, l2: 0.95, cLo: 0.05, cHi: 0.07 })),
      deck('old numbers in d, e', { kind: 'three', seed: 'e9c 7', l2: 0.9, cLo: 0.05, cHi: 0.15 }, { d: new Array(30).fill(9), e: new Array(29).fill(9), u: new Array(150).fill(9), v: new Array(150).fill(9), w: new Array(150).fill(9) }),
    ];
    for (const s of [1, 2]) {
      const l2 = makeRng(`e9c n ${s}`).uniform(0.85, 0.95);
      decks.push(deck(`random ${s}, n = 150`, { kind: 'three', seed: `e9c ${s}`, l2, cLo: 0.05, cHi: 0.15 }));
    }
    return decks;
  },
  check(test, mem) {
    const l1 = topOf(test, 1)[0], v = chainVerdict(mem.d, mem.e, [l1], l1, CHAIN_TOL);
    return verdict(v.worst, CHAIN_TOL, 'the difference between the chain\'s highest note and the largest eigenvalue of A, as a fraction of that eigenvalue,');
  },
  views: [
    { kind: 'ticks', title: 'Notes of your chain',
      about: 'Ticks: the five largest eigenvalues of A, divided by the largest. Dots: the notes of your chain on the same scale.',
      data(test, mem) {
        const top = topOf(test, 5);
        return { truth: top.map((x) => x / top[0]), marks: checkedNotes(mem.d, mem.e, 1e-7 * top[0]).map((x) => x / top[0]), window: [0.8, 1.02], stack: true };
      } },
  ],
  rejects: [{ label: 'BEST IN SPAN\'s program', sources: { chain3: BEST_SRC.intended }, error: "unknown array 'Q'" }],
  limits: { cyclesPerTest: 200000, calls: { apply: 30 }, registers: 16 },
  par: { cycles: 662760, size: 14, error: 0.0271 },
  solutions: {
    intended: { sources: { chain3: THREE_SRC.intended }, expect: 'pass' },
    naive: { sources: { chain3: THREE_SRC.power }, expect: 'fail', failsOn: 'three 47' },
    'best in the plane at each step': { sources: { chain3: THREE_SRC.plane }, expect: 'fail', failsOn: 'three 96' },
    'd before the step back is removed': { sources: { chain3: THREE_SRC.alphaFirst }, expect: 'pass' },
  },
};

// ============================================================================= 8.4 COPIES

const COPIES_SRC = {
  intended: `k = len(d)
Q[:, 0] = b / sqrt(dot(b, b))
for j in range(k):
    apply(Q[:, j], w)
    d[j] = dot(Q[:, j], w)
    w[:] = w - d[j] * Q[:, j]
    if j > 0:
        w[:] = w - e[j - 1] * Q[:, j - 1]
    for i in range(j + 1):
        c = dot(Q[:, i], w)
        w[:] = w - c * Q[:, i]
    if j + 1 < k:
        e[j] = sqrt(dot(w, w))
        Q[:, j + 1] = w / e[j]
`,
  previous: `k = len(d)
w[:] = 0
Q[:, 0] = b / sqrt(dot(b, b))
s = 0
for j in range(k):
    apply(Q[:, j], w)
    if j > 0:
        w[:] = w - s * Q[:, j - 1]
    d[j] = dot(Q[:, j], w)
    w[:] = w - d[j] * Q[:, j]
    if j + 1 < k:
        s = sqrt(dot(w, w))
        e[j] = s
        Q[:, j + 1] = w / s
`,
};
COPIES_SRC.lastTwenty = COPIES_SRC.intended.replace('for i in range(j + 1):', 'for i in range(max(0, j - 19), j + 1):');
COPIES_SRC.twice = COPIES_SRC.intended.replace('    for i in range(j + 1):\n        c = dot(Q[:, i], w)\n        w[:] = w - c * Q[:, i]\n',
  '    for t in range(2):\n        for i in range(j + 1):\n            c = dot(Q[:, i], w)\n            w[:] = w - c * Q[:, i]\n');
COPIES_SRC.stopAt = (m) => COPIES_SRC.previous.replace('k = len(d)\n', '').replace('for j in range(k):', `d[:] = 0\ne[:] = 0\nfor j in range(${m}):`).replace('if j + 1 < k:', `if j + 1 < ${m}:`);

export const copies = {
  id: 'copies', chapter: 8, order: 4, title: 'COPIES',
  brief: card({
    ret: `Write into <code>d</code> and <code>e</code> a chain of k weights whose four highest
notes are the four largest eigenvalues of A, using at most k tests of the rig.`,
    budget: `At most k = 40 calls of <code>apply</code> on each deck, and at most 900,000 cycles.`,
    given: `${CHAIN_DEF} A, n by n with n = 100, which you cannot read: <code>apply(x, y)</code> sets
y to A&middot;x (${PER_ENTRY * 100} cycles). A is symmetric with eigenvalues between 0 and
&lambda;<sub>1</sub>, the largest, which is between 10<sup>&minus;2</sup> and 10<sup>2</sup>. No two
eigenvalues are equal. &lambda;<sub>2</sub> is between 0.6 and 0.7 of &lambda;<sub>1</sub>; each of
&lambda;<sub>1</sub>, &hellip;, &lambda;<sub>5</sub> (largest first) is at least
0.03&middot;&lambda;<sub>1</sub> above the next; every other eigenvalue is below
&lambda;<sub>5</sub> &minus; 0.03&middot;&lambda;<sub>1</sub>, and at least 25 of the 100 are below
&lambda;<sub>1</sub>/4. <code>b</code> has n numbers with 3 significant digits, the largest between
10<sup>&minus;2</sup> and 10<sup>2</sup> in size, and at least 0.02 of its length along each of the
eigenvectors of &lambda;<sub>1</sub> to &lambda;<sub>4</sub>. Suppose you build vectors of length 1 at right angles one at a time, starting from b/|b|: take the
rig's response to the previous vector, and make each new vector from the part that is not a
combination of the vectors so far. In exact arithmetic, at each of the first k &minus; 1 steps that
part is at least 5 % of the response's length. k = 40 is the length of <code>d</code>; <code>e</code> has
k &minus; 1 numbers. <code>Q</code> (n by k) and <code>w</code> (n numbers) are yours to use. d, e, Q
and w may hold old numbers when your routine starts.`,
    accept: `With &theta;<sub>1</sub> &ge; &theta;<sub>2</sub> &ge; &theta;<sub>3</sub> &ge; &theta;<sub>4</sub>
the four highest notes of the chain (d, e), counted with repeats, computed by the Bureau in float64 (with 10<sup>&minus;13</sup>&middot;&lambda;<sub>1</sub> more allowed
for its own rounding): |&theta;<sub>i</sub> &minus; &lambda;<sub>i</sub>| &le;
10<sup>&minus;5</sup>&middot;&lambda;<sub>1</sub> for i = 1 to 4`,
    acceptPlain: `The Bureau sounds your chain: its four highest notes, a repeated note counted
each time it sounds, must agree with A's four largest eigenvalues to within
10<sup>&minus;5</sup> of the largest.`,
    from: 'Admiralty, hull trials (four modes)',
    body: `<p>Now we want the hull's four strongest modes, from a chain of 40 weights and 40 tests.
For this job the Bureau grants a table of 40 readings.</p>`,
  }),
  hints: [
    `<p>Run THREE VECTORS' program here on <em>copies 1</em>, keeping its vectors as columns of Q. The
picture <i>Notes of your chain</i> shows a stack of four dots at 1: the chain's four highest notes are
all A's highest, to five digits, while A's next eigenvalue is 0.66 of the largest. Then look at the picture
<i>Right angles of the tests</i>.</p>`,
    `<p><i>Right angles of the tests</i> shows the dot products of the vectors you sent to the rig.
The early ones are at right angles; the late ones are not at right angles to the early ones. The loss comes as the top note converges: once the top direction has been found, rounding
puts a little of it back into each new vector, the rig magnifies it, and the run finds the same note
again. The picture <i>Part along the top direction</i> shows the part of each sent vector along A's
top eigenvector falling to about 10<sup>&minus;3</sup> and growing back to about 0.7, three
times.</p>`,
    `<p>The table is granted for this. Keep every clean vector. After the three-term step of THREE
VECTORS, clean the new vector once more against every vector you have stored (remove its part
along each), then normalise. The chain is then the operator's matrix on vectors that stay at right
angles, and each note appears once. This is the Lanczos process with full reorthogonalisation; Paige
(1971) showed that the loss of right angles comes with convergence.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], exports: [], dims: ['n', 'k'],
  routines: [{ name: 'chain4', params: [vector('b', 'in'), vector('d', 'out', ['k']), vector('e', 'out', ['k-1']), matrix('Q', 'scratch', ['n', 'k']), vector('w', 'scratch')], starter: '' }],
  natives: { apply: sealedApply },
  tests() {
    const deck = (name, seed, inputs = {}) => {
      const spec = { kind: 'copies', seed };
      return { name, dims: { n: 100, k: 40 }, spec, inputs: { b: operatorOf({ spec }).b, ...inputs } };
    };
    return [
      ...[1, 2, 3, 4].map((s) => deck(`copies ${s}`, `e9d copies ${s}`)),
      deck('old numbers', 'e9d r 5', { d: new Array(40).fill(9), e: new Array(39).fill(9), Q: Array.from({ length: 100 }, () => new Array(40).fill(9)), w: new Array(100).fill(9) }),
      deck('random, n = 100', 'e9d r 11'),
    ];
  },
  check(test, mem) {
    const top = topOf(test, 4), { worst, at, notes: th } = chainVerdict(mem.d, mem.e, top, top[0], CHAIN_TOL);
    return verdict(worst, CHAIN_TOL, chainLabel('the chain\'s four highest notes'), th.length ? `The worst is note ${at + 1} (largest first): ${fmtMeasure(th[at] / top[0], 7)} of the largest eigenvalue, where A has ${fmtMeasure(top[at] / top[0], 7)}` : '');
  },
  samples: {
    before: ['apply'], args: ['x'], channels: ['top'],
    measure(test, mem, info, e) {
      if (e.kind !== 'before') return null;
      const g = operatorOf(test), u = g.op.W[g.op.lam.indexOf(g.lam[g.lam.length - 1])], x = e.args.x;
      (info.diag.X ||= []).push(x);
      const nx = n64(x);
      return nx > 0 ? Math.abs(d64(x, u)) / nx : null;
    },
  },
  views: [
    { kind: 'ticks', title: 'Notes of your chain',
      about: 'Ticks: the six largest eigenvalues of A, divided by the largest. Dots: the notes of your chain on the same scale; notes at the same place are stacked.',
      data(test, mem) {
        const top = topOf(test, 6);
        return { truth: top.map((x) => x / top[0]), marks: checkedNotes(mem.d, mem.e, 1e-7 * top[0]).map((x) => x / top[0]), window: [0.4, 1.05], stack: true };
      } },
    { kind: 'heat', title: 'Right angles of the tests',
      about: 'Entry (i, j): the size of the dot product of the vectors you sent to the rig in tests i and j, each scaled to length 1. Zero means at right angles. The diagonal is 0, except for a test of a vector of zeros, which shows 1.',
      data(test, mem, info) {
        const X = (info.diag && info.diag.X) || [];
        const U = X.map((x) => { const s = n64(x); return s > 0 ? x.map((t) => t / s) : x; });
        return { cells: U.map((a, i) => U.map((c, j) => Math.abs(d64(a, c) - (i === j ? 1 : 0)))), log: true, floor: 1e-8 };
      } },
    { kind: 'plot', title: 'Part along the top direction',
      about: 'For each test: the part of the vector you sent along the eigenvector of A’s largest eigenvalue, as a fraction of its length.',
      data(test, mem, info) {
        const pts = ((info.samples && info.samples.points) || []).filter((p) => p.kind === 'before' && p.y[0] !== null);
        return { x: pts.map((p) => p.calls.apply), series: [{ label: 'part along the top', y: pts.map((p) => p.y[0]) }], logy: true, floor: 1e-9, xlabel: 'tests made before this one' };
      } },
  ],
  limits: { cyclesPerTest: 900000, calls: { apply: 40 } },
  par: { cycles: 2467320, size: 14, error: 0.049 },
  solutions: {
    intended: { sources: { chain4: COPIES_SRC.intended }, expect: 'pass' },
    naive: { sources: { chain4: COPIES_SRC.previous }, expect: 'fail', failsOn: 'copies 1' },
    'clean against the last twenty': { sources: { chain4: COPIES_SRC.lastTwenty }, expect: 'fail', failsOn: 'copies 2' },
    'stop after 30 tests': { sources: { chain4: COPIES_SRC.stopAt(30) }, expect: 'fail', failsOn: 'copies 3' },
    'clean twice': { sources: { chain4: COPIES_SRC.twice }, expect: 'pass' },
  },
};

// ============================================================================= plates (jobs 5–8)

const SIDE = 12, CELLS = SIDE * SIDE, PLATE_COST = PER_ENTRY * CELLS;

/** Conductance and flow of each plate kind (design §2.5–2.8; pilots plates.mjs, 0-based i, j). */
const PLATE_KINDS = {
  plain: () => ({}),
  strips: ({ c }) => ({ kappa: (i, j) => (j % 4 === 0 ? c : 1) }),
  stream: ({ vx, vy }) => ({ flow: () => [vx, vy] }),
  eddy: ({ c }) => ({ flow: (i, j) => [c * (i - 5.5) / 5.5, -c * (j - 5.5) / 5.5] }),
  copper4: () => ({ kappa: (i, j) => (i >= 4 && i <= 7 && j >= 4 && j <= 7 ? 4 : 1) }),
  halves13: () => ({ kappa: (i, j) => (j <= 5 ? 1 : 3) }),
};
const LOADS = {
  rivet: () => Array.from({ length: CELLS }, (_, k) => (k === 5 * 12 + 5 ? 1 : 0)),
  edge: () => Array.from({ length: CELLS }, (_, k) => (k < 12 ? 1 : 0)),
  corners: () => Array.from({ length: CELLS }, (_, k) => { const i = Math.floor(k / 12) + 1, j = (k % 12) + 1; return i === 2 && j === 2 ? 3 : i === 11 && j === 11 ? -3 : i === 2 && j === 11 ? 1.5 : 0; }),
  random: (seed) => {
    const rng = makeRng(seed), f = zeros(CELLS), s = rng.int(2, 5);
    for (let t = 0; t < s; t++) f[rng.int(0, CELLS - 1)] = Number((rng.choice([-1, 1]) * rng.uniform(0.5, 5)).toPrecision(2));
    if (f.every((x) => x === 0)) f[0] = 1;
    return f;
  },
};
/** The Office's numbering of a deck: Fisher–Yates from the seed 'perm ' + name (e10d-plates-perm.mjs permFor). */
function permFor(name) {
  const rng = makeRng('perm ' + name), p = Array.from({ length: CELLS }, (_, i) => i);
  for (let i = CELLS - 1; i > 0; i--) { const j = rng.int(0, i); [p[i], p[j]] = [p[j], p[i]]; }
  return p;
}

/**
 * The plate operator in the hidden numbering: row i of the player's A is row p[i] of the natural
 * plate, with columns renumbered. Returns { diag, nb, col } (neighbour columns in the player's
 * numbering) and the loaded f.
 */
function buildPlate({ plate, load, perm }) {
  const { kappa, flow } = PLATE_KINDS[plate.kind](plate);
  const K = (i, j) => (kappa ? kappa(i, j) : 1);
  const diag0 = new Float64Array(CELLS), nb0 = [], col0 = [];
  const steps = [[-1, 0], [1, 0], [0, -1], [0, 1]];   // N S W E
  for (let i = 0; i < SIDE; i++) for (let j = 0; j < SIDE; j++) {
    const k = i * SIDE + j; let d = 0; const a = [0, 0, 0, 0], c = [k, k, k, k];
    const [fx, fy] = flow ? flow(i, j) : [0, 0];
    steps.forEach(([di, dj], m) => {
      const ii = i + di, jj = j + dj, out = ii < 0 || jj < 0 || ii >= SIDE || jj >= SIDE;
      const cond = out ? K(i, j) : (K(i, j) + K(ii, jj)) / 2;
      let conv = 0;                                  // upwind: heat arrives from the upstream neighbour
      if (m === 2 && fx > 0) conv = fx; if (m === 3 && fx < 0) conv = -fx;
      if (m === 0 && fy > 0) conv = fy; if (m === 1 && fy < 0) conv = -fy;
      d += cond + conv;
      if (!out) { a[m] = Number((-(cond + conv)).toPrecision(7)); c[m] = ii * SIDE + jj; }
    });
    diag0[k] = Number(d.toPrecision(7));
    nb0.push(a); col0.push(c);
  }
  const p = permFor(perm), inv = new Array(CELLS);
  p.forEach((k, i) => { inv[k] = i; });
  const diag = new Float64Array(CELLS), nb = [], cols = [];
  for (let i = 0; i < CELLS; i++) { const k = p[i]; diag[i] = diag0[k]; nb.push(nb0[k]); cols.push(col0[k].map((c) => inv[c])); }
  const f0 = typeof load === 'string' ? LOADS[load]() : LOADS.random(load.seed);
  const f = p.map((k) => f0[k]);
  const apply = (x) => { const y = new Float64Array(CELLS); for (let i = 0; i < CELLS; i++) { let s = diag[i] * x[i]; const a = nb[i], c = cols[i]; for (let m = 0; m < 4; m++) s += a[m] * x[c[m]]; y[i] = s; } return y; };
  return { diag, nb, cols, f, apply, p };
}
const PLATES = new Map();
export function plateOf(test) {
  const key = JSON.stringify(test.spec);
  if (!PLATES.has(key)) { PLATES.set(key, buildPlate(test.spec)); if (PLATES.size > 64) PLATES.delete(PLATES.keys().next().value); }
  return PLATES.get(key);
}
const plateApply = operatorNative({ apply: (test, x) => plateOf(test).apply(x), cost: PLATE_COST });

/** |f − (A + s·I)·u| / |f| in float64. */
function plateResidual(test, f, u, s = 0) {
  const Au = plateOf(test).apply(u), r = f.map((x, i) => x - Au[i] - s * u[i]), nf = n64(f);
  return nf === 0 ? Infinity : n64(r) / nf;
}
const RESIDUAL_LABEL = 'the length of the residual f − A·u, as a fraction of the length of f,';
const plateDeck = (name, plate, load, perm = name, extra = {}) => {
  const spec = { plate, load, perm };
  return { name, dims: { n: CELLS }, spec, inputs: { f: plateOf({ spec }).f, ...(extra.inputs || {}) }, ...(extra.fields || {}) };
};
const PLATE_GIVEN = (what) => `A plate of 12 by 12 cells; A is n by n with n = 144, one row for each
cell's equation (at most 5 numbers that are not zero in each row), and you cannot read A:
<code>apply(x, y)</code> sets y to A&middot;x (${PLATE_COST.toLocaleString('en-GB')} cycles). ${what}
The Office's clerk numbers the cells in his own order, fixed for each deck, so neighbouring cells
need not have neighbouring numbers. <code>f</code> has n numbers, each zero or between 0.5 and 5 in
size, not all zero.`;

/** Float64 two-pass Arnoldi with turns: the smallest |f − A·x|/|f| over x in span{f, …, A^(j−1)f}, j = 0 … max. */
function krylovMinimum(test, f, max) {
  const { apply } = plateOf(test), beta = n64(f), out = [1];
  const Q = [Array.from(f, (x) => x / beta)], H = [], cs = [], sn = [];
  let g = beta;
  for (let j = 0; j < max; j++) {
    let w = Array.from(apply(Q[j]));
    const a = n64(w), h = zeros(j + 2);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i <= j; i++) { const d = d64(Q[i], w); h[i] += d; for (let t = 0; t < CELLS; t++) w[t] -= d * Q[i][t]; }
    h[j + 1] = n64(w);
    for (let i = 0; i < j; i++) { const t = cs[i] * h[i] + sn[i] * h[i + 1]; h[i + 1] = cs[i] * h[i + 1] - sn[i] * h[i]; h[i] = t; }
    const rho = Math.hypot(h[j], h[j + 1]);
    cs.push(h[j] / rho); sn.push(h[j + 1] / rho);
    g = -sn[j] * g;
    out.push(Math.abs(g) / beta);
    if (Math.abs(g) / beta < 1e-12 || h[j + 1] < 1e-12 * a) break;
    Q.push(w.map((x) => x / h[j + 1]));
    H.push(h);
  }
  return out;
}
const KRYLOV = new Map();
const krylovOf = (test, f, max) => { const key = JSON.stringify([test.spec, Array.from(f), max]); if (!KRYLOV.has(key)) { KRYLOV.set(key, krylovMinimum(test, f, max)); if (KRYLOV.size > 32) KRYLOV.delete(KRYLOV.keys().next().value); } return KRYLOV.get(key); };

/** Samples of the true residual of u before each test and at the end (jobs 5–7). */
const residualSamples = (channels, measure) => ({ before: ['apply'], channels, measure });

// ============================================================================= 8.5 CLAIMED AND TRUE

const SETTLE_TOL = 1e-5;
const SETTLE_SRC = {
  intended: `goal = 1.6e-11 * dot(f, f)
u[:] = 0
r[:] = f
rr = dot(r, r)
done = 2.25e-11 * dot(f, f)
tries = 0
while rr > goal:
    p[:] = r
    while rr > goal:
        apply(p, w)
        a = rr / dot(p, w)
        u[:] = u + a * p
        r[:] = r - a * w
        rn = dot(r, r)
        p[:] = r + (rn / rr) * p
        rr = rn
    apply(u, w)
    r[:] = f - w
    rr = dot(r, r)
    tries += 1
    if tries == 5:
        done = 8.1e-11 * dot(f, f)
    if rr <= done:
        return
`,
  naive: `goal = 1.6e-11 * dot(f, f)
u[:] = 0
r[:] = f
p[:] = r
rr = dot(r, r)
while rr > goal:
    apply(p, w)
    a = rr / dot(p, w)
    u[:] = u + a * p
    r[:] = r - a * w
    rn = dot(r, r)
    p[:] = r + (rn / rr) * p
    rr = rn
`,
  everyStep: `goal = 1.6e-11 * dot(f, f)
u[:] = 0
r[:] = f
p[:] = r
rr = dot(r, r)
while rr > goal:
    apply(p, w)
    a = rr / dot(p, w)
    u[:] = u + a * p
    apply(u, w)
    r[:] = f - w
    rn = dot(r, r)
    p[:] = r + (rn / rr) * p
    rr = rn
`,
  everyTen: `goal = 1.6e-11 * dot(f, f)
u[:] = 0
r[:] = f
p[:] = r
rr = dot(r, r)
it = 0
while rr > goal:
    apply(p, w)
    a = rr / dot(p, w)
    u[:] = u + a * p
    r[:] = r - a * w
    it += 1
    if it % 10 == 0:
        apply(u, w)
        r[:] = f - w
    rn = dot(r, r)
    p[:] = r + (rn / rr) * p
    rr = rn
`,
};
SETTLE_SRC.aimLower = SETTLE_SRC.naive.replace('1.6e-11', '1.6e-15');

export const claimedAndTrue = {
  id: 'claimed-and-true', chapter: 8, order: 5, title: 'CLAIMED AND TRUE', after: [6],
  brief: card({
    ret: `Solve A&middot;u = f for <code>u</code>, the temperature of every cell, so that
|f &minus; A&middot;u| is at most 10<sup>&minus;5</sup>&middot;|f|.`,
    budget: `Each deck has its own cycle limit, shown on its line (from 190,000 to 1,500,000).`,
    given: PLATE_GIVEN(`The edge of the plate is held at zero. Every cell conducts heat with
conductance 1, except the cells of every fourth column of the Office's drawing (columns 0, 4 and 8),
which are copper strips of conductance c, between 1 and 10<sup>4</sup>; between two cells the
conductance is the mean of theirs. So A is symmetric and positive definite.`) + ` The exact u,
rounded to 7 digits, leaves a residual of at most 3&middot;10<sup>&minus;6</sup>&middot;|f|.
<code>r</code>, <code>p</code> and <code>w</code> are spare vectors of n numbers. u, r, p and w may
hold old numbers when your routine starts.`,
    accept: `|f &minus; A&middot;u| / |f| &le; 10<sup>&minus;5</sup>, computed by the Bureau in float64
from your u (|x| is the square root of x&middot;x)`,
    acceptPlain: `The Office multiplies your u by A itself: the residual f &minus; A&middot;u must
be at most 10<sup>&minus;5</sup> of f in length.`,
    from: 'Heat Office, plates with copper strips',
    body: `<p>The Office's plates now carry copper strips, up to ten thousand times better
conductors than the rest. We will measure the residual f &minus; A&middot;u ourselves.</p>`,
  }),
  hints: [
    `<p>The check stops first on <em>strips 1/100, rivet</em>. Select <em>strips 1/10000,
rivet</em> (strips 10<sup>4</sup> times better conductors, heat put into one cell), where the gap is
larger, and run it: your r ends at 2.9&middot;10<sup>&minus;6</sup> of f, but the Office measures
3.9&middot;10<sup>&minus;5</sup>. The picture <i>Your r and the true residual</i> shows where the two
lines part, near test 77.</p>`,
    `<p>Your r is never measured. Each step adds a&middot;p to u and subtracts a&middot;w from r, and
the machine rounds the two updates separately, so nothing keeps r equal to f &minus; A&middot;u: the
rounding errors made in u are never passed on to r. On the strips the conductance is 10<sup>4</sup>
times larger in places, so A turns a small rounding error in u into a much larger error in f &minus; A&middot;u, and r
shows none of it.</p>`,
    `<p>When r says done, measure f &minus; A&middot;u with one more test. If that is within the
Office's 10<sup>&minus;5</sup>, stop. If not, start the directions again from what you measured: put
the measured residual in r, set p = r, and carry on until r says done again. The measured residual
cannot fall far below a floor set by rounding, so set your target for r a little below 10<sup>&minus;5</sup>, not
far below it. This is residual replacement (van der Vorst and Ye, 2000); the gap
between the updated and the true residual was studied by Greenbaum (1997).</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], exports: [], dims: ['n'],
  routines: [{ name: 'settle', params: [vector('f', 'in'), vector('u', 'out'), vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch')], starter: '' }],
  natives: { apply: plateApply },
  tests() {
    const strips = (c) => ({ kind: 'strips', c });
    return [
      plateDeck('plain plate, rivet', { kind: 'plain' }, 'rivet', undefined, { fields: { cycleCap: 190000 } }),
      plateDeck('strips 1/100, rivet', strips(100), 'rivet', undefined, { fields: { cycleCap: 520000 } }),
      plateDeck('strips 1/10000, rivet', strips(1e4), 'rivet', undefined, { fields: { cycleCap: 690000 } }),
      plateDeck('strips 1/10000, random', strips(1e4), { seed: 'cl random' }, undefined, { fields: { cycleCap: 1500000 } }),
      plateDeck('old numbers in u', strips(1000), 'edge', undefined, { inputs: { u: new Array(CELLS).fill(9), r: new Array(CELLS).fill(9), p: new Array(CELLS).fill(9), w: new Array(CELLS).fill(9) }, fields: { cycleCap: 1180000 } }),
    ];
  },
  check(test, mem, info) {
    return verdict(plateResidual(test, info.loaded.f, mem.u), SETTLE_TOL, RESIDUAL_LABEL);
  },
  samples: residualSamples(['your r', 'true'], (test, mem, info) => {
    const f = info.loaded.f, nf = n64(f);
    return { 'your r': n64(mem.r) / nf, true: plateResidual(test, f, mem.u) };
  }),
  views: [
    { kind: 'plot', title: 'Your r and the true residual',
      about: 'Before each test and at the end: the length of your vector r, and of the true residual f − A·u from your u, each as a fraction of the length of f. The dashed line is the 10⁻⁵ allowed.',
      data(test, mem, info) {
        const pts = (info.samples && info.samples.points) || [];
        return { x: pts.map((p) => p.calls.apply), series: [{ label: 'your r', y: pts.map((p) => p.y[0]) }, { label: 'true f − A·u', y: pts.map((p) => p.y[1]) }], logy: true, floor: 1e-9, lines: [{ y: SETTLE_TOL, label: 'allowed' }], xlabel: 'tests made' };
      } },
  ],
  limits: { cyclesStated: true },
  par: { cycles: 2006238, size: 24, error: 0.4513 },
  solutions: {
    intended: { sources: { settle: SETTLE_SRC.intended }, expect: 'pass' },
    naive: { sources: { settle: SETTLE_SRC.naive }, expect: 'fail', failsOn: 'strips 1/10000, rivet' },
    'aims 10000 times lower': { sources: { settle: SETTLE_SRC.aimLower }, expect: 'fail', failsOn: 'strips 1/10000, rivet' },
    'measures r at every step': { sources: { settle: SETTLE_SRC.everyStep }, expect: 'fail', failsOn: 'strips 1/10000, rivet' },
    'measures r every ten steps': { sources: { settle: SETTLE_SRC.everyTen }, expect: 'fail' },
  },
};

// ============================================================================= 8.6 ONE-WAY FLOW

const FLOW_TOL = 1e-4;
const FLOW_SRC = {
  intended: `u[:] = 0
beta = sqrt(dot(f, f))
Q[:, 0] = f / beta
y[:] = 0
y[0] = beta
j = 0
while j < 100 and abs(y[j]) > 0.4e-4 * beta:
    apply(Q[:, j], Q[:, j + 1])
    for i in range(j + 1):
        H[i, j] = dot(Q[:, i], Q[:, j + 1])
        Q[:, j + 1] = Q[:, j + 1] - H[i, j] * Q[:, i]
    h = sqrt(dot(Q[:, j + 1], Q[:, j + 1]))
    if h > 0:
        Q[:, j + 1] = Q[:, j + 1] / h
    for i in range(j):
        a = z[i] * H[i, j] + t[i] * H[i + 1, j]
        H[i + 1, j] = z[i] * H[i + 1, j] - t[i] * H[i, j]
        H[i, j] = a
    rho = sqrt(H[j, j] * H[j, j] + h * h)
    z[j] = H[j, j] / rho
    t[j] = h / rho
    H[j, j] = rho
    y[j + 1] = -t[j] * y[j]
    y[j] = z[j] * y[j]
    j += 1
for i in range(j - 1, -1, -1):
    a = y[i]
    for l in range(i + 1, j):
        a -= H[i, l] * y[l]
    y[i] = a / H[i, i]
for i in range(j):
    u[:] = u + y[i] * Q[:, i]
`,
  // CLAIMED AND TRUE's accepted program, with r, p, w kept in columns 0, 1, 2 of Q
  previous: `goal = 1.6e-9 * dot(f, f)
u[:] = 0
Q[:, 0] = f
rr = dot(Q[:, 0], Q[:, 0])
while rr > goal:
    Q[:, 1] = Q[:, 0]
    while rr > goal:
        apply(Q[:, 1], Q[:, 2])
        a = rr / dot(Q[:, 1], Q[:, 2])
        u[:] = u + a * Q[:, 1]
        Q[:, 0] = Q[:, 0] - a * Q[:, 2]
        rn = dot(Q[:, 0], Q[:, 0])
        Q[:, 1] = Q[:, 0] + (rn / rr) * Q[:, 1]
        rr = rn
    apply(u, Q[:, 2])
    Q[:, 0] = f - Q[:, 2]
    rr = dot(Q[:, 0], Q[:, 0])
`,
  alongR: `goal = 1.6e-9 * dot(f, f)
u[:] = 0
Q[:, 0] = f
rr = dot(f, f)
while rr > goal:
    apply(Q[:, 0], Q[:, 1])
    a = dot(Q[:, 0], Q[:, 1]) / dot(Q[:, 1], Q[:, 1])
    u[:] = u + a * Q[:, 0]
    Q[:, 0] = Q[:, 0] - a * Q[:, 1]
    rr = dot(Q[:, 0], Q[:, 0])
`,
  // keep the last M - 1 directions p (column c) with their images A·p (column c + 1) at right angles
  gcr: (M) => `goal = 1.6e-9 * dot(f, f)
u[:] = 0
Q[:, 0] = f
rr = dot(f, f)
it = 0
while rr > goal:
    s = it % ${M}
    c = 1 + 2 * s
    Q[:, c] = Q[:, 0]
    apply(Q[:, c], Q[:, c + 1])
    for i in range(min(it, ${M})):
        if i != s:
            g = 1 + 2 * i
            h = dot(Q[:, c + 1], Q[:, g + 1])
            Q[:, c + 1] = Q[:, c + 1] - h * Q[:, g + 1]
            Q[:, c] = Q[:, c] - h * Q[:, g]
    nn = sqrt(dot(Q[:, c + 1], Q[:, c + 1]))
    Q[:, c + 1] = Q[:, c + 1] / nn
    Q[:, c] = Q[:, c] / nn
    a = dot(Q[:, 0], Q[:, c + 1])
    u[:] = u + a * Q[:, c]
    Q[:, 0] = Q[:, 0] - a * Q[:, c + 1]
    rr = dot(Q[:, 0], Q[:, 0])
    it += 1
`,
  // columns: 0 r, 1 r-hat, 2 p, 3 v, 4 s, 5 t
  bicgstab: `goal = 1.6e-9 * dot(f, f)
u[:] = 0
Q[:, 0] = f
Q[:, 1] = f
Q[:, 2] = 0
Q[:, 3] = 0
rho = 1
al = 1
om = 1
rr = dot(f, f)
while rr > goal:
    rho1 = dot(Q[:, 1], Q[:, 0])
    be = (rho1 / rho) * (al / om)
    Q[:, 2] = Q[:, 0] + be * (Q[:, 2] - om * Q[:, 3])
    apply(Q[:, 2], Q[:, 3])
    al = rho1 / dot(Q[:, 1], Q[:, 3])
    Q[:, 4] = Q[:, 0] - al * Q[:, 3]
    if dot(Q[:, 4], Q[:, 4]) <= goal:
        u[:] = u + al * Q[:, 2]
        return
    apply(Q[:, 4], Q[:, 5])
    om = dot(Q[:, 5], Q[:, 4]) / dot(Q[:, 5], Q[:, 5])
    u[:] = u + al * Q[:, 2] + om * Q[:, 4]
    Q[:, 0] = Q[:, 4] - om * Q[:, 5]
    rr = dot(Q[:, 0], Q[:, 0])
    rho = rho1
`,
};

const flowGiven = (extra) => PLATE_GIVEN(`The edge of the plate is held at zero and every cell
conducts heat with conductance 1. The plate sits in a stream that carries heat downstream: each cell
also receives heat from its upstream neighbours, across and down the drawing, at the stream's speed in
each of those two directions (each at most 4 in a steady stream, at most ${extra.eddy} at the rim of an
eddy). So A is not symmetric. The plate still
loses heat at its edge in every pattern: x&middot;A&middot;x &gt; 0 for every x that is not zero.`);

const flowPlot = (max, label) => ({
  kind: 'plot', title: 'True residual by tests',
  about: `Before each test and at the end: the length of f − A·u for u as it stands in memory, as a fraction of the length of f (a program that writes u only at the end has a flat line until then). The faint line is ${label}: the smallest residual of any u made from f, A·f, …, A^(j−1)·f with j tests, without rounding (cut off where it falls below 10⁻¹²).`,
  data(test, mem, info) {
    const ref0 = krylovOf(test, info.loaded.f, max);
    const pts = ((info.samples && info.samples.points) || []).filter((p) => p.y[0] !== null);
    const last = Math.max(ref0.length - 1, ...pts.map((p) => p.calls.apply));
    const x = Array.from({ length: last + 1 }, (_, j) => j);
    const yours = x.map(() => null);
    for (const p of pts) yours[p.calls.apply] = p.y[0];
    return { x, series: [{ label: 'your u', y: yours }, { label, y: x.map((j) => (j < ref0.length && ref0[j] >= 1e-12 ? ref0[j] : null)), faint: true }],
      logy: true, floor: 1e-12, lines: [{ y: FLOW_TOL, label: 'allowed' }], xlabel: 'tests made' };
  },
});
const trueResidualSamples = residualSamples(['true'], (test, mem, info) => plateResidual(test, info.loaded.f, mem.u));

export const oneWayFlow = {
  id: 'one-way-flow', chapter: 8, order: 6, title: 'ONE-WAY FLOW', after: [6],
  brief: card({
    ret: `Solve A&middot;u = f for <code>u</code> so that |f &minus; A&middot;u| is at most
10<sup>&minus;4</sup>&middot;|f|, using at most 100 tests of the rig.`,
    budget: `At most 100 calls of <code>apply</code> on each deck, and at most 3,000,000 cycles.`,
    given: flowGiven({ eddy: 6 }) + ` <code>Q</code> (n by 101), <code>H</code> (101 by 100),
<code>y</code>, <code>z</code> and <code>t</code> (101 numbers each) are yours to use. u, Q, H, y, z
and t may hold old numbers when your routine starts.`,
    accept: `|f &minus; A&middot;u| / |f| &le; 10<sup>&minus;4</sup>, computed by the Bureau in float64
from your u`,
    acceptPlain: `The Board multiplies your u by A itself: the residual f &minus; A&middot;u must be
at most 10<sup>&minus;4</sup> of f in length.`,
    from: 'Water Board, plates in a stream',
    body: `<p>The plates now sit in a stream that carries heat downstream. We can spare 100 tests on
each plate. For this job the Board grants a table of 101 readings.</p>`,
  }),
  hints: [
    `<p>On <em>stream 3, edge</em> (a steady stream, heat put into the top row of the drawing) the
picture's faint line shows what 26 tests could give without rounding, from f and its first 25
products: 3&middot;10<sup>&minus;5</sup> of f. Your program's line climbs instead: after 25 tests
the residual of your u is 6 times the length of f (the residual of u = 0 is f itself), and the run
uses up its 100 tests.</p>`,
    `<p>CLAIMED AND TRUE's program chooses each step's weight as if A were symmetric. In a
stream, A pushes heat one way, so those weights no longer bring u closer. Two things go wrong at
once: the directions you test drift away from a clean basis of the vectors f, A&middot;f,
A&middot;A&middot;f, &hellip; (the best u you could make from your own tested vectors is still 0.12
of f after 26 tests), and the weights follow the wrong rule.</p>`,
    `<p>Keep a clean basis of f, A&middot;f, &hellip;, as in SPAN: q<sub>0</sub> = f/|f|, and each new q comes from the response to the last, cleaned against all the earlier ones. The numbers you remove
give A&middot;Q<sub>j</sub> = Q<sub>j+1</sub>&middot;H, with H a matrix one row taller than it is wide
(a staircase). For u = Q<sub>j</sub>&middot;y the residual is |f|&middot;e<sub>0</sub> &minus; H&middot;y
in the basis, so choose y to make that smallest. Turn the staircase into a triangle one column at a
time with 2 by 2 rotations, as in STAIRCASE, and apply each rotation to the right-hand side too. In exact arithmetic, the size of
the last entry of the turned right-hand side is the residual length of the best u, so you know when to stop before you form u. Then solve the triangle and add up u = &Sigma; y<sub>i</sub>&middot;q<sub>i</sub>. (Or keep
each A&middot;p at right angles to the earlier ones, so that each step's best weight does not depend
on the others.) This is GMRES (Saad and Schultz, 1986); the other is GCR.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], exports: [], dims: ['n'],
  routines: [{ name: 'flow', params: [vector('f', 'in'), vector('u', 'out'), matrix('Q', 'scratch', ['n', 101]), matrix('H', 'scratch', [101, 100]), vector('y', 'scratch', [101]), vector('z', 'scratch', [101]), vector('t', 'scratch', [101])], starter: '' }],
  natives: { apply: plateApply },
  tests() {
    const eddy = (c) => ({ kind: 'eddy', c });
    return [
      plateDeck('stream 3, edge', { kind: 'stream', vx: 3, vy: 1.5 }, 'edge'),
      plateDeck('eddy 4, rivet', eddy(4), 'rivet'),
      plateDeck('eddy 6, corners', eddy(6), 'corners', undefined, { inputs: { u: new Array(CELLS).fill(9), Q: Array.from({ length: CELLS }, () => new Array(101).fill(9)), H: Array.from({ length: 101 }, () => new Array(100).fill(9)), y: new Array(101).fill(9), z: new Array(101).fill(9), t: new Array(101).fill(9) } }),
    ];
  },
  check(test, mem, info) {
    return verdict(plateResidual(test, info.loaded.f, mem.u), FLOW_TOL, RESIDUAL_LABEL);
  },
  samples: trueResidualSamples,
  views: [flowPlot(100, 'smallest possible')],
  limits: { cyclesPerTest: 3000000, calls: { apply: 100 } },
  par: { cycles: 2787786, size: 32, error: 0.3579 },
  solutions: {
    intended: { sources: { flow: FLOW_SRC.intended }, expect: 'pass' },
    naive: { sources: { flow: FLOW_SRC.previous }, expect: 'fail', failsOn: 'stream 3, edge' },
    'smallest residual along r': { sources: { flow: FLOW_SRC.alongR }, expect: 'fail', failsOn: 'eddy 4, rivet' },
    'keeps one earlier direction': { sources: { flow: FLOW_SRC.gcr(2) }, expect: 'fail', failsOn: 'eddy 4, rivet' },
    'keeps two earlier directions': { sources: { flow: FLOW_SRC.gcr(3) }, expect: 'fail', failsOn: 'eddy 6, corners' },
    'keeps 49 earlier directions': { sources: { flow: FLOW_SRC.gcr(50) }, expect: 'pass' },
    'two-sided directions': { sources: { flow: FLOW_SRC.bicgstab }, expect: 'pass' },
  },
};

// ============================================================================= 8.7 ★ SHORT MEMORY

const SHORT_SRC = {
  intended: `u[:] = 0
nf = sqrt(dot(f, f))
F[:, 0] = f
beta = nf
while beta > 0.4e-4 * nf:
    F[:, 0] = F[:, 0] / beta
    H[0, 5] = beta
    j = 0
    while j < 5 and abs(H[j, 5]) > 0.4e-4 * nf:
        apply(F[:, j], F[:, j + 1])
        for i in range(j + 1):
            H[i, j] = dot(F[:, i], F[:, j + 1])
            F[:, j + 1] = F[:, j + 1] - H[i, j] * F[:, i]
        h = sqrt(dot(F[:, j + 1], F[:, j + 1]))
        if h > 0:
            F[:, j + 1] = F[:, j + 1] / h
        for i in range(j):
            a = H[6, i] * H[i, j] + H[7, i] * H[i + 1, j]
            H[i + 1, j] = H[6, i] * H[i + 1, j] - H[7, i] * H[i, j]
            H[i, j] = a
        rho = sqrt(H[j, j] * H[j, j] + h * h)
        H[6, j] = H[j, j] / rho
        H[7, j] = h / rho
        H[j, j] = rho
        H[j + 1, 5] = -H[7, j] * H[j, 5]
        H[j, 5] = H[6, j] * H[j, 5]
        j += 1
    for i in range(j - 1, -1, -1):
        a = H[i, 5]
        for l in range(i + 1, j):
            a -= H[i, l] * H[l, 6]
        H[i, 6] = a / H[i, i]
    for i in range(j):
        u[:] = u + H[i, 6] * F[:, i]
    apply(u, F[:, 0])
    F[:, 0] = f - F[:, 0]
    beta = sqrt(dot(F[:, 0], F[:, 0]))
`,
};
SHORT_SRC.alongR = FLOW_SRC.alongR.replaceAll('Q[', 'F[');
SHORT_SRC.gcr1 = FLOW_SRC.gcr(2).replaceAll('Q[', 'F[');
SHORT_SRC.bicgstab = FLOW_SRC.bicgstab.replaceAll('Q[', 'F[');

export const shortMemory = {
  id: 'short-memory', chapter: 8, order: 7, title: 'SHORT MEMORY', optional: true, after: [6],
  brief: card({
    ret: `Solve A&middot;u = f for <code>u</code> so that |f &minus; A&middot;u| is at most
10<sup>&minus;4</sup>&middot;|f|, using at most 200 tests of the rig and no vectors of n numbers but
u and the six columns of F.`,
    budget: `At most 200 calls of <code>apply</code> on each deck, and at most 1,200,000 cycles. Room for
u and the six columns of F, and at most 16 names for single numbers (every scalar and loop counter you assign, and the dimensions, count).`,
    given: flowGiven({ eddy: 2 }) + ` <code>F</code> (n by 6) and <code>H</code> (8 by 8) are yours to
use. u, F and H may hold old numbers when your routine starts.`,
    accept: `|f &minus; A&middot;u| / |f| &le; 10<sup>&minus;4</sup>, computed by the Bureau in float64
from your u`,
    acceptPlain: `The Board multiplies your u by A itself: the residual f &minus; A&middot;u must be
at most 10<sup>&minus;4</sup> of f in length.`,
    from: 'Water Board, the small machine',
    body: `<p>The same plates in a stream, on the Board's own small machine: it has room for six
readings and a small table of 8 by 8 numbers. It may make up to 200 tests on each plate.</p>`,
  }),
  hints: [
    `<p>ONE-WAY FLOW's program keeps 101 readings, but here there is room for only six. On
<em>eddy 2, rivet</em> (a slow eddy, heat put into one cell), minimising the residual along r alone
uses up all 200 tests with its line still near 10<sup>&minus;3</sup> of f (it would need about 300),
while the faint line is below 10<sup>&minus;4</sup> after 44.</p>`,
    `<p>Five clean readings and their small staircase give the best u over a five-dimensional span.
That u is at least as good as a step along the starting residual alone, and once you have it you no longer need
the readings: the residual f &minus; A&middot;u says everything about what is left to do.</p>`,
    `<p>Keep five. Build the clean basis from r = f &minus; A&middot;u, take the best correction in its span as
in ONE-WAY FLOW, add it to u, measure the new r = f &minus; A&middot;u with one test, and start again
from there. On these plates (x&middot;A&middot;x &gt; 0 for every x) each restart reduces the
residual (Elman, 1982). This is restarted GMRES; keeping only the last direction or two of GCR also
works.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], exports: [], dims: ['n'],
  routines: [{ name: 'short', params: [vector('f', 'in'), vector('u', 'out'), matrix('F', 'scratch', ['n', 6]), matrix('H', 'scratch', [8, 8])], starter: '' }],
  natives: { apply: plateApply },
  tests() {
    const eddy = { kind: 'eddy', c: 2 };
    const d = (name, plate, load, extra) => plateDeck(name, plate, load, 'short ' + name, extra);
    return [
      d('stream 3, edge', { kind: 'stream', vx: 3, vy: 1.5 }, 'edge'),
      d('eddy 2, rivet', eddy, 'rivet'),
      d('eddy 2, edge', eddy, 'edge'),
      d('eddy 2, random', eddy, { seed: 'fceddy 2' }, { inputs: { u: new Array(CELLS).fill(9), F: plateOf({ spec: { plate: eddy, load: { seed: 'fceddy 2' }, perm: 'short eddy 2, random' } }).f.map((x) => [-x, 9, 9, 9, 9, 9]), H: Array.from({ length: 8 }, () => new Array(8).fill(9)) } }),
    ];
  },
  check(test, mem, info) {
    return verdict(plateResidual(test, info.loaded.f, mem.u), FLOW_TOL, RESIDUAL_LABEL);
  },
  samples: trueResidualSamples,
  views: [flowPlot(200, 'smallest possible without restarting')],
  rejects: [{ label: 'ONE-WAY FLOW\'s program', sources: { short: FLOW_SRC.intended }, error: "unknown array 'Q'" }],
  limits: { cyclesPerTest: 1200000, calls: { apply: 200 }, registers: 16 },
  par: { cycles: 1752660, size: 37, error: 0.399 },
  solutions: {
    intended: { sources: { short: SHORT_SRC.intended }, expect: 'pass' },
    naive: { sources: { short: SHORT_SRC.alongR }, expect: 'fail', failsOn: 'eddy 2, rivet' },
    'keeps one earlier direction': { sources: { short: SHORT_SRC.gcr1 }, expect: 'pass' },
    'two-sided directions': { sources: { short: SHORT_SRC.bicgstab }, expect: 'pass' },
  },
};

// ============================================================================= 8.8 ★ MANY SHIFTS

const SHIFTS = [0, 0.02, 0.1, 0.5, 2, 8];
const solveTri = (sh, rhs) => `    m = j + 1
    T[0, 2] = T[0, 0] + ${sh}
    T[0, 3] = ${rhs}
    for i in range(1, m):
        l = T[i - 1, 1] / T[i - 1, 2]
        T[i, 2] = T[i, 0] + ${sh} - l * T[i - 1, 1]
        T[i, 3] = -l * T[i - 1, 3]
    T[m - 1, 3] = T[m - 1, 3] / T[m - 1, 2]
    for i in range(m - 2, -1, -1):
        T[i, 3] = (T[i, 3] - T[i, 1] * T[i + 1, 3]) / T[i, 2]
`;
const SHIFT_SRC = {
  intended: `beta = sqrt(dot(f, f))
Q[:, 0] = f / beta
j = 0
est = beta
while est > 0.4e-4 * beta and j < 65:
    apply(Q[:, j], Q[:, j + 1])
    if j > 0:
        Q[:, j + 1] = Q[:, j + 1] - T[j - 1, 1] * Q[:, j - 1]
    T[j, 0] = dot(Q[:, j], Q[:, j + 1])
    Q[:, j + 1] = Q[:, j + 1] - T[j, 0] * Q[:, j]
    T[j, 1] = sqrt(dot(Q[:, j + 1], Q[:, j + 1]))
    if T[j, 1] > 0:
        Q[:, j + 1] = Q[:, j + 1] / T[j, 1]
${solveTri('s[0]', 'beta')}    est = T[j, 1] * abs(T[j, 3])
    j += 1
j -= 1
for k in range(6):
${solveTri('s[k]', 'beta').replace(/^ {4}/gm, '    ')}    U[:, k] = 0
    for i in range(m):
        U[:, k] = U[:, k] + T[i, 3] * Q[:, i]
`,
  separate: `goal = 1.6e-9 * dot(f, f)
for k in range(6):
    U[:, k] = 0
    Q[:, 0] = f
    Q[:, 1] = f
    rr = dot(f, f)
    while rr > goal:
        apply(Q[:, 1], Q[:, 2])
        Q[:, 2] = Q[:, 2] + s[k] * Q[:, 1]
        a = rr / dot(Q[:, 1], Q[:, 2])
        U[:, k] = U[:, k] + a * Q[:, 1]
        Q[:, 0] = Q[:, 0] - a * Q[:, 2]
        rn = dot(Q[:, 0], Q[:, 0])
        Q[:, 1] = Q[:, 0] + (rn / rr) * Q[:, 1]
        rr = rn
`,
  warm: `goal = 1.6e-9 * dot(f, f)
U[:, 5] = 0
for kk in range(6):
    k = 5 - kk
    if k < 5:
        U[:, k] = U[:, k + 1]
    apply(U[:, k], Q[:, 2])
    Q[:, 0] = f - Q[:, 2] - s[k] * U[:, k]
    Q[:, 1] = Q[:, 0]
    rr = dot(Q[:, 0], Q[:, 0])
    while rr > goal:
        apply(Q[:, 1], Q[:, 2])
        Q[:, 2] = Q[:, 2] + s[k] * Q[:, 1]
        a = rr / dot(Q[:, 1], Q[:, 2])
        U[:, k] = U[:, k] + a * Q[:, 1]
        Q[:, 0] = Q[:, 0] - a * Q[:, 2]
        rn = dot(Q[:, 0], Q[:, 0])
        Q[:, 1] = Q[:, 0] + (rn / rr) * Q[:, 1]
        rr = rn
`,
};

export const manyShifts = {
  id: 'many-shifts', chapter: 8, order: 8, title: 'MANY SHIFTS', optional: true, after: [6],
  brief: card({
    ret: `Solve (A + s[k]&middot;I)&middot;u = f for each of the six numbers s[k], writing each u
into the column U[:, k], so that |f &minus; (A + s[k]&middot;I)&middot;U[:, k]| is at most
10<sup>&minus;4</sup>&middot;|f| for every k, using at most 65 tests of the rig in all.`,
    budget: `At most 65 calls of <code>apply</code> on each deck, and at most 2,000,000 cycles.`,
    given: PLATE_GIVEN(`The edge of the plate is held at zero; every cell has a conductance between
1 and 4, and between two cells the conductance is the mean of theirs. A is symmetric and positive
definite. The rig applies A alone: the cooling term s[k]&middot;u is yours to add.`) + ` <code>s</code>
holds the six cooling rates 0, 0.02, 0.1, 0.5, 2 and 8, in that order. <code>U</code> (n by 6) is the
answer. <code>Q</code> (n by 66) and <code>T</code> (66 by 4) are yours to use. U, Q and T may hold
old numbers when your routine starts.`,
    accept: `|f &minus; (A + s[k]&middot;I)&middot;U[:, k]| / |f| &le; 10<sup>&minus;4</sup> for k = 0 to
5, computed by the Bureau in float64 from your U`,
    acceptPlain: `The Office multiplies each column of U by A + s[k]&middot;I itself: each residual
must be at most 10<sup>&minus;4</sup> of f in length.`,
    from: 'Heat Office, cooling rates',
    body: `<p>One plate, one load, and six cooling rates: the plate also loses heat s&middot;u from
every cell. We want the temperatures at each rate, and the rig is booked for 65 tests in all. For
this job the Office grants a table of 66 readings.</p>`,
  }),
  hints: [
    `<p>Six separate runs of CLAIMED AND TRUE's steps, one for each rate, use up the 65 tests on
<em>uniform, rivet</em>, where the check stops first, with columns of U still unfinished. On
<em>halves 1/3, rivet</em> (two halves of conductance 1 and 3, heat put into one cell), runs that stop
when their own r says done would need about 175 tests, and starting each from the answer for the rate
before it saves only about 30.</p>`,
    `<p>The vectors f, (A + s&middot;I)&middot;f, (A + s&middot;I)<sup>2</sup>&middot;f, &hellip; span
the same space for every s, because each is a combination of f, A&middot;f, A&middot;A&middot;f,
&hellip;. So one set of clean vectors serves all six rates. On those vectors A + s&middot;I has the
same small matrix as A, with s added to its diagonal.</p>`,
    `<p>Run THREE VECTORS' process once, keeping every clean vector in Q and the chain (d, e) in T.
For each rate solve the small system (chain + s&middot;I)&middot;y = |f|&middot;e<sub>0</sub> by
BAND's elimination, and form U[:, k] = &Sigma; y<sub>i</sub>&middot;q<sub>i</sub>. In exact arithmetic the residual of that u has length e[j]&middot;|y[j]| (the last spring times the
last entry of y), so you can stop as soon as it is
small for the hardest rate, s = 0. This is the Lanczos method for shifted systems.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], exports: [], dims: ['n'],
  routines: [{ name: 'shifts', params: [vector('f', 'in'), vector('s', 'in', [6]), matrix('U', 'out', ['n', 6]), matrix('Q', 'scratch', ['n', 66]), matrix('T', 'scratch', [66, 4])], starter: '' }],
  natives: { apply: plateApply },
  tests() {
    const d = (name, plate, load, extra = {}) => {
      const dk = plateDeck(name, plate, load, 'shifts ' + name, extra);
      dk.inputs.s = SHIFTS.slice();
      return dk;
    };
    return [
      d('uniform, rivet', { kind: 'plain' }, 'rivet'),
      d('copper x4, random', { kind: 'copper4' }, { seed: 'shcopper x4' }),
      d('halves 1/3, rivet', { kind: 'halves13' }, 'rivet', { inputs: { U: Array.from({ length: CELLS }, () => new Array(6).fill(9)), Q: Array.from({ length: CELLS }, () => new Array(66).fill(9)), T: Array.from({ length: 66 }, () => new Array(4).fill(9)) } }),
    ];
  },
  check(test, mem, info) {
    const f = info.loaded.f;
    let worst = 0, at = 0;
    SHIFTS.forEach((sh, k) => { const r = plateResidual(test, f, col(mem.U, k), info.loaded.s[k]); if (!(r <= worst)) { worst = r; at = k; } });
    return verdict(worst, FLOW_TOL, 'the largest residual |f − (A + s[k]·I)·U[:, k]|, as a fraction of the length of f,', `The worst is U[:, ${at}], for s = ${SHIFTS[at]}`);
  },
  views: [
    { kind: 'plot', title: 'Residual for each rate',
      about: 'For each cooling rate s[k]: the length of f − (A + s[k]·I)·U[:, k] for your column U[:, k], as a fraction of the length of f. The dashed line is the 10⁻⁴ allowed.',
      data(test, mem, info) {
        const f = info.loaded.f;
        return { x: SHIFTS.map((_, k) => k), xlabels: SHIFTS.map(String), series: [{ label: 'residual', y: SHIFTS.map((_, k) => plateResidual(test, f, col(mem.U, k), info.loaded.s[k])) }],
          logy: true, floor: 1e-9, points: true, lines: [{ y: FLOW_TOL, label: 'allowed' }], xlabel: 'cooling rate s' };
      } },
  ],
  limits: { cyclesPerTest: 2000000, calls: { apply: 65 } },
  par: { cycles: 558282, size: 40, error: 0.3193 },
  solutions: {
    intended: { sources: { shifts: SHIFT_SRC.intended }, expect: 'pass' },
    naive: { sources: { shifts: SHIFT_SRC.separate }, expect: 'fail', failsOn: 'halves 1/3, rivet' },
    'warm start from the last rate': { sources: { shifts: SHIFT_SRC.warm }, expect: 'fail', failsOn: 'halves 1/3, rivet' },
  },
};

export const jobs = [span, bestInSpan, threeVectors, copies, claimedAndTrue, oneWayFlow, shortMemory, manyShifts];

export const family = {
  span: [60, 1e-12, 100], 'best-in-span': [60, 1e-12, 100], 'three-vectors': [150, 1e-12, 100], copies: [100, 1e-12, 100],
  'claimed-and-true': [144, 1e-3, 100], 'one-way-flow': [144, 1e-3, 100], 'short-memory': [144, 1e-3, 100], 'many-shifts': [144, 1e-3, 100],
};
