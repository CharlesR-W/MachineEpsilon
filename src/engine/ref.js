// ref.js — seeded PRNG and small float64 linear-algebra helpers for job
// definitions (test generators and check functions). Plain JS numbers.
// Vectors are number[]; matrices are number[][] (array of rows); 0-based.

// ------------------------------------------------------------------ PRNG

function cyrb128(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0, k; i < str.length; i++) {
    k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}

/**
 * Deterministic PRNG (sfc32 seeded by a cyrb128 hash of String(seed)).
 * Same seed, same sequence, on every platform.
 */
export function makeRng(seed) {
  let [a, b, c, d] = cyrb128(String(seed));
  function u32() {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return t >>> 0;
  }
  for (let i = 0; i < 15; i++) u32();
  let spare = null;
  const rng = {
    /** uniform in [0, 1) with 53 random bits */
    next() { return (u32() * 2 ** 21 + (u32() >>> 11)) / 2 ** 53; },
    /** uniform real in [lo, hi) */
    uniform(lo = 0, hi = 1) { return lo + (hi - lo) * rng.next(); },
    /** uniform integer in [lo, hi] inclusive */
    int(lo, hi) { return lo + Math.floor(rng.next() * (hi - lo + 1)); },
    /** standard normal (Box–Muller) scaled to mean mu, deviation sigma */
    normal(mu = 0, sigma = 1) {
      if (spare !== null) { const z = spare; spare = null; return mu + sigma * z; }
      let u = 0; while (u === 0) u = rng.next();
      const v = rng.next(), r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * Math.PI * v);
      return mu + sigma * r * Math.cos(2 * Math.PI * v);
    },
    /** random element of an array */
    choice(arr) { return arr[Math.floor(rng.next() * arr.length)]; },
    /** in-place Fisher–Yates shuffle; returns arr */
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
      return arr;
    },
    /** vector of n uniform reals in [lo, hi) */
    vector(n, lo = -1, hi = 1) { return Array.from({ length: n }, () => rng.uniform(lo, hi)); },
    /** r×c matrix of uniform reals in [lo, hi) */
    matrix(r, c = r, lo = -1, hi = 1) { return Array.from({ length: r }, () => rng.vector(c, lo, hi)); },
    /** an independent generator derived from this one and a label */
    fork(label) { return makeRng(`${u32()}:${label}`); },
  };
  return rng;
}

// ------------------------------------------- serialisable generator (API.md §10.12)
// The same sfc32 stream as makeRng, with its state in plain data, so it can live in a deck run's
// state (io.state) and be copied with structuredClone.

/** A fresh generator state for seedText: { w: [a, b, c, d], spare: null }. */
export function rngState(seedText) {
  const st = { w: cyrb128(String(seedText)), spare: null };
  for (let i = 0; i < 15; i++) rngU32(st);
  return st;
}
/** The next 32-bit word of st (advances st.w). */
export function rngU32(st) {
  const w = st.w;
  let a = w[0] >>> 0, b = w[1] >>> 0, c = w[2] >>> 0, d = w[3] >>> 0;
  let t = (a + b) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  d = (d + 1) | 0;
  t = (t + d) | 0;
  c = (c + t) | 0;
  w[0] = a >>> 0; w[1] = b >>> 0; w[2] = c >>> 0; w[3] = d >>> 0;
  return t >>> 0;
}
/** A uniform double in [0, 1) from 53 random bits (two words), as makeRng(seed).next(). */
export function rngNext(st) { return (rngU32(st) * 2 ** 21 + (rngU32(st) >>> 11)) / 2 ** 53; }
/** A standard normal deviate (Box–Muller; the second deviate of each pair is kept in st.spare). */
export function rngNormal(st) {
  if (st.spare !== null && st.spare !== undefined) { const z = st.spare; st.spare = null; return z; }
  let u = 0; while (u === 0) u = rngNext(st);
  const v = rngNext(st), r = Math.sqrt(-2 * Math.log(u));
  st.spare = r * Math.sin(2 * Math.PI * v);
  return r * Math.cos(2 * Math.PI * v);
}

// ------------------------------------------------------------- vectors

export function zeros(r, c) {
  if (c === undefined) return new Array(r).fill(0);
  return Array.from({ length: r }, () => new Array(c).fill(0));
}
export function identity(n) { const I = zeros(n, n); for (let i = 0; i < n; i++) I[i][i] = 1; return I; }
export function copy(A) { return Array.isArray(A[0]) ? A.map((r) => r.slice()) : A.slice(); }
export function dot(x, y) { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * y[i]; return s; }
export function add(x, y) { return x.map((v, i) => v + y[i]); }
export function sub(x, y) { return x.map((v, i) => v - y[i]); }
export function scale(a, x) { return x.map((v) => a * v); }
export function norm1(x) { let s = 0; for (const v of x) s += Math.abs(v); return s; }
export function norm2(x) {
  let scl = 0, ssq = 1;
  for (const v of x) {
    if (v !== 0) {
      const a = Math.abs(v);
      if (scl < a) { ssq = 1 + ssq * (scl / a) ** 2; scl = a; } else ssq += (a / scl) ** 2;
    }
  }
  return scl * Math.sqrt(ssq);
}
export function normInf(x) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return m; }
/** max_i |x_i - y_i| / max_i |y_i| (absolute if y is zero) */
export function relError(x, y) { const d = normInf(sub(x, y)), n = normInf(y); return n === 0 ? d : d / n; }

// ------------------------------------------------------------ matrices

export function transpose(A) {
  const r = A.length, c = r ? A[0].length : 0;
  return Array.from({ length: c }, (_, j) => Array.from({ length: r }, (_, i) => A[i][j]));
}
export function matvec(A, x) { return A.map((row) => dot(row, x)); }
export function matmul(A, B) {
  const r = A.length, k = B.length, c = B[0].length;
  const C = zeros(r, c);
  for (let i = 0; i < r; i++) for (let p = 0; p < k; p++) { const a = A[i][p]; if (a !== 0) for (let j = 0; j < c; j++) C[i][j] += a * B[p][j]; }
  return C;
}
export function matsub(A, B) { return A.map((row, i) => row.map((v, j) => v - B[i][j])); }
/** max column sum */
export function matNorm1(A) { let m = 0; const c = A[0].length; for (let j = 0; j < c; j++) { let s = 0; for (const row of A) s += Math.abs(row[j]); m = Math.max(m, s); } return m; }
/** max row sum */
export function matNormInf(A) { let m = 0; for (const row of A) m = Math.max(m, norm1(row)); return m; }
export function normFro(A) { return norm2(A.flat()); }
/** max |a_ij| */
export function maxAbs(A) { return normInf(Array.isArray(A[0]) ? A.flat() : A); }

/** r = b - A x */
export function residual(A, x, b) { return b.map((bi, i) => bi - dot(A[i], x)); }
/** normwise backward error ‖b − Ax‖∞ / (‖A‖∞ ‖x‖∞ + ‖b‖∞) */
export function scaledResidual(A, x, b) {
  // Work with A/‖A‖max and x/‖x‖∞ so no product under- or overflows; the
  // ratio is unchanged by the scaling.
  const sA = maxAbs(A), sx = normInf(x), nb = normInf(b);
  if (sA === 0 || sx === 0) return nb === 0 ? 0 : 1;      // Ax = 0: ratio is ‖b‖/‖b‖
  const As = A.map((row) => row.map((v) => v / sA));
  const xs = x.map((v) => v / sx);
  const bs = b.map((v) => v / sA / sx);
  if (!bs.every(Number.isFinite)) return 1;                // ‖b‖ ≫ ‖A‖‖x‖: ratio → 1
  const den = matNormInf(As) * normInf(xs) + normInf(bs);  // ≥ 1
  return normInf(residual(As, xs, bs)) / den;
}
/** ‖QᵀQ − I‖_F */
export function orthogonalityError(Q) {
  const G = matmul(transpose(Q), Q);
  for (let i = 0; i < G.length; i++) G[i][i] -= 1;
  return normFro(G);
}

/** LU with partial pivoting: returns { LU, perm, sign }; throws if exactly singular. */
export function lu(A) {
  const n = A.length, LU = copy(A), perm = [...Array(n).keys()];
  let sign = 1;
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(LU[i][k]) > Math.abs(LU[p][k])) p = i;
    if (LU[p][k] === 0) throw new Error('ref.lu: matrix is singular');
    if (p !== k) { [LU[p], LU[k]] = [LU[k], LU[p]]; [perm[p], perm[k]] = [perm[k], perm[p]]; sign = -sign; }
    for (let i = k + 1; i < n; i++) {
      const m = (LU[i][k] /= LU[k][k]);
      if (m !== 0) for (let j = k + 1; j < n; j++) LU[i][j] -= m * LU[k][j];
    }
  }
  return { LU, perm, sign };
}
function luSolve({ LU, perm }, b) {
  const n = LU.length, x = perm.map((p) => b[p]);
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) x[i] -= LU[i][j] * x[j];
  for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) x[i] -= LU[i][j] * x[j]; x[i] /= LU[i][i]; }
  return x;
}
/** Dense solve Ax = b by Gaussian elimination with partial pivoting (float64). */
export function solve(A, b) { return luSolve(lu(A), b); }
export function inverse(A) {
  const f = lu(A), n = A.length;
  const cols = identity(n).map((e) => luSolve(f, e));
  return transpose(cols);
}
export function det(A) { try { const { LU, sign } = lu(A); return LU.reduce((p, r, i) => p * r[i], sign); } catch { return 0; } }
/** κ₁(A) = ‖A‖₁ ‖A⁻¹‖₁ (Infinity if singular) */
export function cond1(A) { try { return matNorm1(A) * matNorm1(inverse(A)); } catch { return Infinity; } }
/** Solve Ux = b, U upper triangular. */
export function solveUpper(U, b) {
  const n = b.length, x = b.slice();
  for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) x[i] -= U[i][j] * x[j]; x[i] /= U[i][i]; }
  return x;
}
/** Solve Lx = b, L lower triangular (unit = true: diagonal taken as 1). */
export function solveLower(L, b, unit = false) {
  const n = b.length, x = b.slice();
  for (let i = 0; i < n; i++) { for (let j = 0; j < i; j++) x[i] -= L[i][j] * x[j]; if (!unit) x[i] /= L[i][i]; }
  return x;
}

/**
 * Symmetric eigen-decomposition by cyclic Jacobi rotations (float64).
 * Returns { values (ascending), vectors } where vectors[:, k] (column k) is the
 * unit eigenvector for values[k]. Only the symmetric part of A is used.
 */
export function symEig(A, { tol = 1e-15, maxSweeps = 100 } = {}) {
  const n = A.length;
  // scale to max |a_ij| = 1 so squares neither underflow nor overflow; rescale the values at the end
  let scl = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) scl = Math.max(scl, Math.abs(A[i][j]));
  if (scl === 0 || !Number.isFinite(scl)) scl = 1;
  const a = A.map((row, i) => row.map((v, j) => 0.5 * (v / scl) + 0.5 * (A[j][i] / scl)));
  const V = identity(n);
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let off = 0, tot = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const s = a[i][j] * a[i][j]; tot += s; if (i !== j) off += s; }
    if (off <= tol * tol * tot || off === 0) break;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      const apq = a[p][q];
      if (apq === 0) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) {
        const akp = a[k][p], akq = a[k][q];
        a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < n; k++) {
        const apk = a[p][k], aqk = a[q][k];
        a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < n; k++) {
        const vkp = V[k][p], vkq = V[k][q];
        V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
      }
    }
  }
  const order = [...Array(n).keys()].sort((i, j) => a[i][i] - a[j][j]);
  return {
    values: order.map((i) => a[i][i] * scl),
    vectors: V.map((row) => order.map((i) => row[i])),
  };
}
/** column j of a matrix */
export function column(A, j) { return A.map((row) => row[j]); }

// x·2^k exactly (unless the result itself over- or underflows), for any k with |k| ≤ 2100
function mul2(x, k) { const h = Math.trunc(k / 2); return x * 2 ** h * 2 ** (k - h); }
// Dekker's split and Knuth's TwoSum: the compensated dot product (Ogita, Rump and Oishi's Dot2),
// accurate to about ε·|x·y| + n²ε²·Σ|xᵢyᵢ|. Inputs here are at most about 1 in size.
const SPLIT = 134217729; // 2^27 + 1
function dot2(x, y) {
  let s = 0, c = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i], b = y[i], p = a * b;
    const ta = SPLIT * a, ah = ta - (ta - a), al = a - ah;
    const tb = SPLIT * b, bh = tb - (tb - b), bl = b - bh;
    const pe = ((ah * bh - p) + ah * bl + al * bh) + al * bl;
    const t = s + p, z = t - s, se = (s - (t - z)) + (p - z);
    s = t; c += pe + se;
  }
  return s + c;
}

/**
 * Singular value decomposition of any real m × n matrix (API.md §10.12), without forming AᵀA:
 * one-sided Jacobi (Hestenes) rotations on the columns of A (of Aᵀ when m < n), on a copy scaled by
 * a power of two near its largest |entry| when that is far from 1. Returns { U (m × k), s (k,
 * descending, ≥ 0), V (n × k) }, k = min(m, n), with A ≈ U·diag(s)·Vᵀ and orthonormal columns in
 * U and V.
 */
export function svd(A, { maxSweeps = 60 } = {}) {
  const m = A.length, n = m ? A[0].length : 0;
  if (m === 0 || n === 0) return { U: Array.from({ length: m }, () => []), s: [], V: Array.from({ length: n }, () => []) };
  if (m < n) { const r = svd(transpose(A), { maxSweeps }); return { U: r.V, s: r.s, V: r.U }; }
  let big = 0;
  for (const row of A) for (const v of row) {
    if (!Number.isFinite(v)) throw new Error(`svd: the matrix has a non-finite entry (${v})`);
    big = Math.max(big, Math.abs(v));
  }
  const unit = (j, len) => { const e = new Array(len).fill(0); if (j < len) e[j] = 1; return e; };
  if (big === 0) return { U: Array.from({ length: m }, (_, i) => unit(i, n)), s: new Array(n).fill(0), V: Array.from({ length: n }, (_, i) => unit(i, n)) };
  // A matrix with entries near the overflow threshold, or all of them tiny (subnormal entries lose
  // digits in every rotation), is scaled by an exact power of two; others are used as they are.
  // No square of an entry is formed: column norms are computed scaled, and the rotation from the
  // cosine between the normalised columns.
  const e = big >= 2 ** 500 || big < 2 ** -500 ? Math.floor(Math.log2(big)) : 0;
  // columns of the (scaled) copy, and of V, as Float64Arrays
  const W = Array.from({ length: n }, (_, j) => Float64Array.from(A, (row) => mul2(row[j], -e)));
  const Vc = Array.from({ length: n }, (_, j) => { const v = new Float64Array(n); v[j] = 1; return v; });
  // ‖x‖, scaled by its largest entry and summed with compensation (as the cosines are)
  const sc = new Float64Array(m);
  const norm = (x) => {
    let mx = 0; for (let i = 0; i < x.length; i++) mx = Math.max(mx, Math.abs(x[i]));
    if (mx === 0) return 0;
    const r = x.length === m ? sc : new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) r[i] = x[i] / mx;
    return mx * Math.sqrt(dot2(r, r));
  };
  const rot = (x, y, c, s) => { for (let i = 0; i < x.length; i++) { const a = x[i], b = y[i]; x[i] = c * a - s * b; y[i] = s * a + c * b; } };
  // Two columns count as orthogonal when the cosine between them is at most 4ε. The cosine is the
  // compensated dot product of the normalised columns, whose error is at most about 2ε whatever
  // m is (the normalisation's rounding), so the angular test does not depend on the matrix's size.
  const angTol = 4 * Number.EPSILON;
  // A column at or below the noise level m·ε·‖A‖_F (what is left of a column after cancellation in a
  // rank-deficient matrix) may never settle at right angles to the others: pairs with such a column
  // are still rotated, but do not hold up convergence for more than three extra sweeps.
  const fro = W.reduce((h, w) => Math.hypot(h, norm(w)), 0);
  const noise = Number.EPSILON * m * fro;
  const up = new Float64Array(m), uq = new Float64Array(m);
  let converged = false, quietSweeps = 0;
  for (let sweep = 0; sweep < maxSweeps && !converged; sweep++) {
    let significant = false, any = false;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      const wp = W[p], wq = W[q];
      const np = norm(wp), nq = norm(wq);
      if (np === 0 || nq === 0) continue;
      for (let i = 0; i < m; i++) { up[i] = wp[i] / np; uq[i] = wq[i] / nq; }
      const cos = dot2(up, uq);
      if (Math.abs(cos) <= angTol) continue;
      any = true;
      if (Math.min(np, nq) > noise) significant = true;
      // zeta = (‖wq‖² − ‖wp‖²) / (2 wp·wq), from ratios only
      const zeta = (nq / np - np / nq) / (2 * cos);
      const t = (zeta >= 0 ? 1 : -1) / (Math.abs(zeta) + Math.hypot(1, zeta));
      const c = 1 / Math.hypot(1, t), s = c * t;
      rot(wp, wq, c, s);
      rot(Vc[p], Vc[q], c, s);
    }
    if (!any) converged = true;
    else if (!significant && ++quietSweeps > 3) converged = true;
  }
  if (!converged) throw new Error(`svd: no convergence in ${maxSweeps} sweeps`);
  const norms = W.map(norm);
  const order = [...Array(n).keys()].sort((i, j) => norms[j] - norms[i] || i - j);
  const s = order.map((j) => mul2(norms[j], e));
  // U: normalised columns; a column at or below the noise level (≤ m·ε·‖A‖_F, rank deficiency) is
  // replaced by a unit vector orthogonal to the others. The same level as convergence uses, so
  // every column kept was held to the angular test.
  const negligible = noise;
  const Ucols = [];
  for (const j of order) Ucols.push(norms[j] > negligible ? W[j].map((v) => v / norms[j]) : null);
  const kept = Ucols.filter(Boolean);
  // squared row norms of the kept columns: coordinate i is farthest from their span where this is
  // least (its residual norm is then at least √((m − r)/m) for r columns)
  const rowSq = new Float64Array(m);
  for (const w of kept) for (let i = 0; i < m; i++) rowSq[i] += w[i] * w[i];
  const orthogonalise = (u) => {
    for (let pass = 0; pass < 2; pass++) for (const w of kept) { let d = 0; for (let i = 0; i < m; i++) d += w[i] * u[i]; for (let i = 0; i < m; i++) u[i] -= d * w[i]; }
    return norm(u);
  };
  for (let k = 0; k < n; k++) {
    if (Ucols[k]) continue;
    // the column's own direction, if it is still mostly outside the span so far (so a small but
    // genuine singular vector keeps its sign and A is still reconstructed); else a coordinate vector
    let u = null, nu = 0;
    const nj = norms[order[k]];
    if (nj > 0) {
      u = W[order[k]].map((v) => v / nj);
      nu = orthogonalise(u);
      if (!(nu >= 0.5)) u = null;
    }
    if (u === null) {
      let ei = 0;
      for (let i = 1; i < m; i++) if (rowSq[i] < rowSq[ei]) ei = i;
      u = new Float64Array(m); u[ei] = 1;
      nu = orthogonalise(u);
    }
    for (let i = 0; i < m; i++) u[i] /= nu;
    Ucols[k] = u; kept.push(u);
    for (let i = 0; i < m; i++) rowSq[i] += u[i] * u[i];
  }
  return {
    U: Array.from({ length: m }, (_, i) => Ucols.map((u) => u[i])),
    s,
    V: Array.from({ length: n }, (_, i) => order.map((j) => Vc[j][i])),
  };
}
/** The singular values of A, descending: svd(A).s. */
export function singularValues(A) { return svd(A).s; }
