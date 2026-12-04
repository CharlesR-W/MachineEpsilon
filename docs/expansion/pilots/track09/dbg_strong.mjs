import * as L from './lib.mjs';
const rng = L.makeRng('x'); const r6 = (x) => L.round(x, 6);
const n = 40, m = n - 1;
const a = [], c = [], d = [];
for (let j = 0; j < m; j++) { a.push(r6(rng.uniform(0.5, 5))); c.push(r6(rng.uniform(0.5, 5))); d.push(r6(a[j] * 0.9 * Math.pow(0.2 / 0.9, j / 38))); }
const A = L.zeros(n); d.forEach((v, j) => { A[j][j] = v; A[j][n - 1] = c[j]; A[n - 1][j] = a[j]; }); A[n - 1][n - 1] = r6(a.reduce((s, v) => s + v, 0) * 1.5);
// float64 simulation of partial pivoting on the arrow; count swaps
const B = A.map((r) => r.slice()); let swaps = 0;
for (let j = 0; j < n - 1; j++) {
  if (Math.abs(B[j][j]) < Math.abs(B[n - 1][j])) { [B[j], B[n - 1]] = [B[n - 1], B[j]]; swaps++; }
  const mm = B[n - 1][j] / B[j][j]; for (let k = j; k < n; k++) B[n - 1][k] -= mm * B[j][k];
}
console.log('swaps', swaps);
