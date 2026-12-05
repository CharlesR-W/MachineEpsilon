import * as L from './lib.mjs';
const { makeRng, fmt } = L;
const n = 60, l2 = 0.9, cos1 = 0.1;
for (const P of [7, 10, 14]) for (const passes of [1, 2]) {
  L.setP(P);
  const rng = makeRng(`e2 ${l2} ${cos1} top-heavy 1`);
  const lam = Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : l2 * (1 - 0.5 * (n - 2 - i) / (n - 2))));
  const op = L.symOperator(rng, lam);
  let g = Array.from({ length: n }, () => rng.normal()); const u = op.vec(n - 1);
  const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g);
  const b = g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3)));
  const A = L.machineApply(op), k = 12;
  const Q = [L.vdiv(b, L.norm(b))];
  const loss = [];
  for (let j = 0; j < k - 1; j++) {
    let w = A(Q[j]);
    for (let p = 0; p < passes; p++) for (let i = 0; i <= j; i++) { const dd = L.dot(Q[i], w); w = L.axpyNeg(w, dd, Q[i]); }
    const ss = L.norm(w); Q.push(L.vdiv(w, ss));
    loss.push(Math.max(...Q.slice(0, -1).map((q) => Math.abs(L.d64(q, Q[Q.length - 1])))));
  }
  console.log(`P=${P} passes=${passes}: max |q_i . q_new| per step:`, loss.map((x) => fmt(x, 1)).join(' '));
}
