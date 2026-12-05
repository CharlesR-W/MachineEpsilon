// Shared helpers for the Track 8 experiments.
// Machine numbers are JS doubles that hold p-digit decimals; every operation is done exactly by
// the engine's fp module and rounded once (ties to even), like the Mark IV.
import { fp, ref, makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
export { ref, makeRng };

export let P = 7;
export const setP = (p) => { P = p; };
const R = (x) => fp.fromValue(x, P);
const N = (r) => fp.toNumber(r);
export const rnd = (x) => (x === 0 ? 0 : N(fp.fromValue(x, P)));
export const add = (a, b) => N(fp.add(R(a), R(b), P));
export const sub = (a, b) => N(fp.sub(R(a), R(b), P));
export const mul = (a, b) => N(fp.mul(R(a), R(b), P));
export const div = (a, b) => N(fp.div(R(a), R(b), P));
export const sqrt = (a) => N(fp.sqrt(R(a), P));

// engine dot: first product, then add each rounded product, left to right
export function dot(u, w) {
  let s = mul(u[0], w[0]);
  for (let k = 1; k < u.length; k++) s = add(s, mul(u[k], w[k]));
  return s;
}
// y - a*x elementwise (a*x rounded, then the difference rounded), as `y = y - a * x`
export const axpyNeg = (y, a, x) => y.map((yi, i) => sub(yi, mul(a, x[i])));
export const axpy = (y, a, x) => y.map((yi, i) => add(yi, mul(a, x[i])));
export const scal = (v, a) => v.map((x) => mul(a, x));
export const vdiv = (v, a) => v.map((x) => div(x, a));
export const vsub = (u, v) => u.map((x, i) => sub(x, v[i]));
export const vadd = (u, v) => u.map((x, i) => add(x, v[i]));
export const norm = (v) => sqrt(dot(v, v));

// ---------------------------------------------------------------- float64 helpers
export const d64 = (u, v) => u.reduce((s, x, i) => s + x * v[i], 0);
export const n64 = (v) => Math.sqrt(d64(v, v));
export const zeros = (n) => new Array(n).fill(0);

/** A hidden orthogonal map: product of r Householder reflections with dense random vectors. */
export function hiddenBasis(rng, n, r = 3) {
  const vs = [];
  for (let i = 0; i < r; i++) {
    const v = Array.from({ length: n }, () => rng.normal());
    const s = n64(v); vs.push(v.map((x) => x / s));
  }
  const W = (x) => { let y = x.slice(); for (const v of vs) { const d = 2 * d64(v, y); y = y.map((t, i) => t - d * v[i]); } return y; };
  const Wt = (x) => { let y = x.slice(); for (let k = vs.length - 1; k >= 0; k--) { const v = vs[k]; const d = 2 * d64(v, y); y = y.map((t, i) => t - d * v[i]); } return y; };
  return { W, Wt };
}

/** Symmetric operator A = W diag(lam) Wᵀ, applied in float64. Returns { apply64, lam, vec(k) }. */
export function symOperator(rng, lam, r = 3) {
  const n = lam.length, B = hiddenBasis(rng, n, r);
  const apply64 = (x) => { const y = B.Wt(x).map((t, i) => t * lam[i]); return B.W(y); };
  const vec = (k) => { const e = zeros(n); e[k] = 1; return B.W(e); };
  return { n, lam, apply64, vec };
}
/** The machine's apply: float64 product of the machine vector, rounded to P digits. */
export const machineApply = (op) => (x) => op.apply64(x).map(rnd);

// ---------------------------------------------------------------- dense float64 linear algebra
/** Orthonormal basis of the columns (float64, MGS twice). Columns as arrays. */
export function orthCols(cols) {
  const Q = [];
  for (const c of cols) {
    let v = c.slice();
    for (let pass = 0; pass < 2; pass++) for (const q of Q) { const d = d64(q, v); v = v.map((x, i) => x - d * q[i]); }
    const s = n64(v); Q.push(v.map((x) => x / s));
  }
  return Q;
}
/** Largest sine of the principal angles between span(Q) (orthonormalised) and span(U) (orthonormal), same dims. */
export function subspaceSin(Qcols, Ucols) {
  const Q = orthCols(Qcols);
  // ‖(I − QQᵀ)U‖₂ via the largest singular value of the residual block (power on small Gram)
  const Rs = Ucols.map((u) => { let v = u.slice(); for (const q of Q) { const d = d64(q, v); v = v.map((x, i) => x - d * q[i]); } return v; });
  const k = Rs.length, G = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => d64(Rs[i], Rs[j])));
  const ev = ref.symEig(G).values;
  return Math.sqrt(Math.max(0, ev[ev.length - 1]));
}
/** Columnwise version: for each j, sin of the angle between span(Q[:, :j+1]) and the true K_{j+1}. */
export function subspaceSinByCol(Qcols, Ucols) {
  return Qcols.map((_, j) => subspaceSin(Qcols.slice(0, j + 1), Ucols.slice(0, j + 1)));
}
/** Reference Krylov basis in float64: Arnoldi with two passes of MGS. Returns { Q, H } (H as (k+1)×k). */
export function arnoldi64(apply64, b, k) {
  const Q = [b.map((x) => x / n64(b))], H = Array.from({ length: k + 1 }, () => zeros(k));
  for (let j = 0; j < k; j++) {
    let w = apply64(Q[j]);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i <= j; i++) { const d = d64(Q[i], w); H[i][j] += d; w = w.map((x, t) => x - d * Q[i][t]); }
    H[j + 1][j] = n64(w);
    Q.push(w.map((x) => x / H[j + 1][j]));
  }
  return { Q, H };
}
export const symEigValues = (T) => ref.symEig(T).values;
/** Tridiagonal (d, e) to dense. */
export function tri(d, e) {
  const k = d.length, T = Array.from({ length: k }, () => zeros(k));
  for (let i = 0; i < k; i++) { T[i][i] = d[i]; if (i < k - 1) { T[i][i + 1] = e[i]; T[i + 1][i] = e[i]; } }
  return T;
}
export const fmt = (x, s = 3) => (x === 0 ? '0' : Math.abs(x) < 1e-3 || Math.abs(x) >= 1e5 ? x.toExponential(s - 1) : x.toPrecision(s));
