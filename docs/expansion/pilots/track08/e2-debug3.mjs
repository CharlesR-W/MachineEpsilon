import * as L from './lib.mjs';
const { makeRng, fmt } = L;
// top eigenvalue of a nonsymmetric matrix by many power steps in float64 (H has a real dominant eigenvalue here)
function topNonsym(H) { let v = H.map((_, i) => 1 + i * 0.01); let lam = 0; for (let it = 0; it < 20000; it++) { const w = H.map((r) => L.d64(r, v)); lam = L.d64(v, w) / L.d64(v, v); const s = L.n64(w); v = w.map((x) => x / s); } return lam; }
const n = 60, l2 = 0.9, cos1 = 0.1;
for (const seed of [1, 2, 3]) for (const k of [8, 10, 12]) {
  const rng = makeRng(`e2 ${l2} ${cos1} top-heavy ${seed}`);
  const lam = Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : l2 * (1 - 0.5 * (n - 2 - i) / (n - 2))));
  const op = L.symOperator(rng, lam);
  let g = Array.from({ length: n }, () => rng.normal()); const u = op.vec(n - 1);
  const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g);
  const b = g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3)));
  const A = L.machineApply(op);
  const Q = [L.vdiv(b, L.norm(b))], H = Array.from({ length: k }, () => L.zeros(k));
  for (let j = 0; j < k; j++) {
    let w = A(Q[j]);
    for (let i = 0; i <= j; i++) { const dd = L.dot(Q[i], w); H[i][j] = dd; w = L.axpyNeg(w, dd, Q[i]); }
    if (j + 1 < k) { const ss = L.norm(w); H[j + 1][j] = ss; Q.push(L.vdiv(w, ss)); }
  }
  const up = H.map((r, i) => r.map((x, j) => (i <= j ? x : H[j][i])));
  const lo = H.map((r, i) => r.map((x, j) => (i >= j ? x : H[j][i])));
  const tr = lo.map((r, i) => r.map((x, j) => (Math.abs(i - j) <= 1 ? x : 0)));
  const t = (M) => { const e = L.symEigValues(M); return fmt(Math.abs(1 - e[e.length - 1]), 2); };
  console.log(`seed ${seed} k=${k}: err of top eig: H as is ${fmt(Math.abs(1 - topNonsym(H)), 2)}, upper symmetrised ${t(up)}, lower symmetrised ${t(lo)}, three diagonals only ${t(tr)}`);
}
