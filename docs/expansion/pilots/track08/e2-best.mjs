// E2 BEST IN SPAN: with k applies, power-method Rayleigh quotient (and Aitken extrapolation of it)
// against the largest eigenvalue of the k×k matrix of A on the span (built from the coefficients).
import * as L from './lib.mjs';
const { makeRng, fmt } = L;

function power(A, b, k) {          // k applies; returns the Rayleigh quotients after each apply
  let v = L.vdiv(b, L.norm(b)); const rq = [];
  for (let j = 0; j < k; j++) { const w = A(v); rq.push(L.dot(v, w)); v = L.vdiv(w, L.norm(w)); }
  return rq;
}
function aitken(s) { const n = s.length; if (n < 3) return s[n - 1]; const [a, b, c] = s.slice(-3); const d = c - 2 * b + a; return d === 0 ? c : c - (c - b) ** 2 / d; }
function ritz(A, b, k) {           // k applies: MGS Arnoldi, H (k×k) from the coefficients; top eigenvalue in float64
  const Q = [L.vdiv(b, L.norm(b))], H = Array.from({ length: k }, () => L.zeros(k));
  for (let j = 0; j < k; j++) {
    let w = A(Q[j]);
    for (let i = 0; i <= j; i++) { const d = L.dot(Q[i], w); H[i][j] = d; w = L.axpyNeg(w, d, Q[i]); }
    if (j + 1 < k) { const s = L.norm(w); H[j + 1][j] = s; Q.push(L.vdiv(w, s)); }
  }
  const S = H.map((r, i) => r.map((x, j) => (i <= j ? x : H[j][i])));   // symmetric from the upper part
  const ev = L.symEigValues(S); return ev[ev.length - 1];
}
function deck(rng, n, l2, cos1, spread = 'uniform') {
  const lam = Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : spread === 'uniform' ? l2 * (i + 1) / (n - 1) : l2 * (1 - 0.5 * (n - 2 - i) / (n - 2))));
  const op = L.symOperator(rng, lam);
  // b: component cos1 along the top eigenvector, the rest random
  let g = Array.from({ length: n }, () => rng.normal()); const u = op.vec(n - 1);
  const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g);
  const b = g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3)));
  return { op, b, A: L.machineApply(op) };
}
const n = 60;
for (const [l2, cos1, spread] of [[0.8, 0.1, 'uniform'], [0.9, 0.1, 'uniform'], [0.9, 0.05, 'uniform'], [0.95, 0.1, 'uniform'], [0.9, 0.1, 'top-heavy']]) {
  console.log(`\nlam2 = ${l2}, cos(b, u1) = ${cos1}, rest ${spread}: relative error |est - lam1| / lam1`);
  for (const k of [4, 6, 8, 10]) {
    const row = [];
    for (const seed of [1, 2, 3]) {
      const D = deck(makeRng(`e2 ${l2} ${cos1} ${spread} ${seed}`), n, l2, cos1, spread);
      const rq = power(D.A, D.b, k);
      row.push(`pow ${fmt(1 - rq[k - 1], 2)} ait ${fmt(Math.abs(1 - aitken(rq)), 2)} ritz ${fmt(Math.abs(1 - ritz(D.A, D.b, k)), 2)}`);
    }
    console.log(` k=${String(k).padEnd(2)} ` + row.join(' | '));
  }
}
// the opening rung: n = 3, k = 2
{
  const A = (x) => [L.add(L.mul(2, x[0]), x[1]), L.add(x[0], L.mul(2, x[1])), x[2]];
  const b = [1, 0, 0];
  const rq = power(A, b, 2);
  console.log('\nn = 3, k = 2 (A = [[2,1,0],[1,2,0],[0,0,1]], b = e1): power RQs', rq.join(', '), ' ritz', ritz(A, b, 2));
}
