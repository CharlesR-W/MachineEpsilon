// Revision helpers (after the first review): a well-mixed hidden operator. W is an explicit random
// orthogonal matrix (float64 Gram-Schmidt, twice, of a Gaussian matrix), so no coordinate is aligned
// with any eigenvector; eigenvalues are scaled by s = 10^U(-2, 2) so the answer is never a constant.
import * as L from './lib.mjs';
export function haarOperator(rng, lamUnit, scale = 10 ** rng.uniform(-2, 2)) {
  const n = lamUnit.length, lam = lamUnit.map((x) => x * scale);
  const G = Array.from({ length: n }, () => Array.from({ length: n }, () => rng.normal()));
  const W = L.orthCols(G);                       // W[k] = k-th column (unit eigenvector for lam[k])
  const apply64 = (x) => { const c = W.map((w) => L.d64(w, x) * 0); const y = new Array(n).fill(0); for (let k = 0; k < n; k++) { const t = L.d64(W[k], x) * lam[k]; if (t) for (let i = 0; i < n; i++) y[i] += t * W[k][i]; } return y; };
  const vec = (k) => W[k].slice();
  return { n, lam, scale, apply64, vec };
}
/** b with a given part along eigenvector u (cos1), the rest Gaussian, rounded to 3 figures. */
export function withOverlap(rng, op, k, cos1) {
  const n = op.n, u = op.vec(k);
  let g = Array.from({ length: n }, () => rng.normal()); const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g);
  return g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3)));
}
/** Smallest new-part ratio |w after removal| / |A q_j| over the first k steps (float64, two passes). */
export function minRatio(op, b, k) {
  const ref = L.arnoldi64(op.apply64, b, k);
  return Math.min(...ref.H.slice(1, k + 1).map((row, i) => row[i] / L.n64(op.apply64(ref.Q[i]))));
}
export function wideLam(rng, n, top, bulkHi) { const rest = n - top.length, lam = []; for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next()); return lam.concat(top.slice().reverse()); }
