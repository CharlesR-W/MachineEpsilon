// E2b: could a sweep method (Gauss-Seidel on the stored envelope of A) replace the factor in ENVELOPE? float64 sweep counts
import * as L from './lib.mjs';
const rng = L.makeRng('envelope');
const r6 = (x) => L.round(x, 6);
function ragged(n, maxReach, zeroInside = 0.3) {
  const A = L.zeros(n);
  for (let i = 1; i < n; i++) { const f = Math.max(0, i - rng.int(0, maxReach));
    for (let j = f; j < i; j++) if (j === f || rng.next() > zeroInside) { const v = r6(rng.uniform(-2, 2)); A[i][j] = A[j][i] = v; } }
  for (let i = 0; i < n; i++) A[i][i] = r6(A[i].reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0) * rng.uniform(1.05, 1.5) + 0.1);
  return A;
}
function plate(m, w) { return L.gridLaplacian(m, (i, j, a, b) => r6(1 + 3 * ((i + j + a + b) % 3 === 0)), w).map((r) => r.map(r6)); }
for (const [name, A] of [['plate 10 x 12', plate(10, 12)], ['ragged 150', ragged(150, 25)], ['ragged 60', ragged(60, 12)]]) {
  const n = A.length, b = A.map(() => rng.uniform(-9, 9)), x = new Array(n).fill(0), prof = L.profile(A);
  let sweeps = 0;
  for (; sweeps < 5000; sweeps++) {
    const r = L.ref.residual(A, x, b);
    if (L.ref.scaledResidual(A, x, b) <= 1e-5) break;
    for (let i = 0; i < n; i++) { let s = b[i]; for (let j = 0; j < n; j++) if (j !== i) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  }
  const nnz = A.flat().filter((v) => v !== 0).length;
  console.log(name, 'n', n, 'profile', prof, 'nnz', nnz, 'GS sweeps to scaled residual 1e-5:', sweeps, 'cycles at >= 2 per stored entry per sweep:', sweeps * 2 * nnz);
}
