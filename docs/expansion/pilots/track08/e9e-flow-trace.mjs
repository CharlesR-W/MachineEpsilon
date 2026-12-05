// E9e (revision): ONE-WAY FLOW trace content. "Best possible with j tests": the smallest relative
// residual over u in span{f, Af, ..., A^(j-1) f}, float64 (two-pass Arnoldi, least squares by
// normal equations on the small (j+1) x j staircase in float64 via QR). And CG's (job 5's program)
// true relative residual after j applies, 7 digits.
import * as L from './lib.mjs';
import { plate, resid64, LOADS } from './plates.mjs';
const { fmt } = L;
const eddy = (c) => ({ flow: (i, j) => [c * (i - 5.5) / 5.5, -c * (j - 5.5) / 5.5] });
function bestCurve(P, f, J) {         // returns best residual / |f| for j = 1..J
  const nf = L.n64(f), Q = [f.map((x) => x / nf)], H = []; const out = [];
  for (let j = 0; j < J; j++) {
    let w = P.apply64(Q[j]); const h = new Array(j + 2).fill(0);
    for (let p = 0; p < 2; p++) for (let i = 0; i <= j; i++) { const d = L.d64(Q[i], w); h[i] += d; w = w.map((x, t) => x - d * Q[i][t]); }
    h[j + 1] = L.n64(w); Q.push(w.map((x) => x / h[j + 1])); H.push(h);
    // least squares min | nf e0 - Hbar y | by Givens on a copy
    const m = j + 1, R = Array.from({ length: m + 1 }, (_, r) => Array.from({ length: m }, (_, c) => (r < H[c].length ? H[c][r] : 0))), g = new Array(m + 1).fill(0); g[0] = nf;
    for (let c = 0; c < m; c++) { const a = R[c][c], bq = R[c + 1][c], rr = Math.hypot(a, bq), cs = a / rr, sn = bq / rr; for (let cc = c; cc < m; cc++) { const t1 = R[c][cc], t2 = R[c + 1][cc]; R[c][cc] = cs * t1 + sn * t2; R[c + 1][cc] = -sn * t1 + cs * t2; } const g1 = g[c], g2 = g[c + 1]; g[c] = cs * g1 + sn * g2; g[c + 1] = -sn * g1 + cs * g2; }
    out.push(Math.abs(g[m]) / nf);
  }
  return out;
}
function cgTrue(P, f, marks) {
  const n = f.length; let u = L.zeros(n), r = f.slice(), p = r.slice(), rr = L.dot(r, r), a = 0; const out = {};
  while (a < Math.max(...marks)) { const w = P.A(p); a++; const al = L.div(rr, L.dot(p, w)); u = L.axpy(u, al, p); r = L.axpyNeg(r, al, w); const rn = L.dot(r, r); p = L.axpy(r, L.div(rn, rr), p); rr = rn; if (marks.includes(a)) out[a] = resid64(P, f, u); }
  return out;
}
for (const [name, spec, f] of [['stream 3, edge', { vx: 3, vy: 1.5 }, LOADS.edge()], ['eddy 4, rivet', eddy(4), LOADS.rivet()], ['eddy 6, corners', eddy(6), LOADS.corners()]]) {
  const P = plate(spec), B = bestCurve(P, f, 70), C = cgTrue(P, f, [10, 26, 50, 100]);
  const first = B.findIndex((x) => x <= 1e-4) + 1;
  console.log(`${name.padEnd(16)} best possible: j=10 ${fmt(B[9], 2)}  j=26 ${fmt(B[25], 2)}  j=50 ${fmt(B[49], 2)}  below 1e-4 from j=${first}  |  CG true: ` + Object.entries(C).map(([j, x]) => `j=${j} ${fmt(x, 2)}`).join('  '));
}
