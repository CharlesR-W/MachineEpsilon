// E10e (round 2): e8 rerun on the frozen shipping numbering (perm 'shifts ' + deck name), named decks only.
// E8 MANY SHIFTS: (A + s I) u = f for six cooling rates s on Chapter 6 plates.
// (a) six separate CG runs; (b) CG warm-started from the previous rate's answer (rates in decreasing
// order); (c) one three-term run with the vectors stored, then for each s solve (T + s I) y = beta e1
// (tridiagonal, 7-digit elimination) and u = Q y. Plain and fully re-orthogonalised.
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
import { permFor, permuted } from './e10d-plates-perm.mjs';
const { makeRng, fmt } = L;
// round 3: the player's own product, apply rounded to 7 digits and then s*x added at 7 digits
const shiftOp = (P, s) => ({ A: (x) => L.axpy(P.A(x), s, x), apply64: (x) => P.apply64(x).map((y, i) => y + s * x[i]) });
function cg(Pop, f, tol, u0 = null, max = 2000) {
  const n = f.length, lim = L.mul(L.mul(tol, tol), L.dot(f, f)); let u = u0 ? u0.slice() : L.zeros(n), a = 0;
  let r = u0 ? (a++, L.vsub(f, Pop.A(u))) : f.slice(); let p = r.slice(), rr = L.dot(r, r);
  while (rr > lim && a < max) { const w = Pop.A(p); a++; const al = L.div(rr, L.dot(p, w)); u = L.axpy(u, al, p); r = L.axpyNeg(r, al, w); const rn = L.dot(r, r); p = L.axpy(r, L.div(rn, rr), p); rr = rn; }
  return { u, applies: a };
}
function shifted(P, f, shifts, tol, variant, max = 400) {
  const n = f.length, beta = L.norm(f), Q = [L.vdiv(f, beta)], d = [], e = [];
  let qprev = L.zeros(n), b = 0, k = 0, ys = null;
  const solveTri = (s, m) => {   // (T + sI) y = beta e1 by elimination at 7 digits, no pivoting (SPD)
    const dd = d.slice(0, m).map((x) => L.add(x, s)), rhs = new Array(m).fill(0); rhs[0] = beta;
    for (let i = 1; i < m; i++) { const l = L.div(e[i - 1], dd[i - 1]); dd[i] = L.sub(dd[i], L.mul(l, e[i - 1])); rhs[i] = L.sub(rhs[i], L.mul(l, rhs[i - 1])); }
    const y = new Array(m); y[m - 1] = L.div(rhs[m - 1], dd[m - 1]);
    for (let i = m - 2; i >= 0; i--) y[i] = L.div(L.sub(rhs[i], L.mul(e[i], y[i + 1])), dd[i]);
    return y;
  };
  for (; k < max; k++) {
    let w = P.A(Q[k]);
    if (k > 0) w = L.axpyNeg(w, b, qprev);
    const a = L.dot(Q[k], w); d.push(a); w = L.axpyNeg(w, a, Q[k]);
    if (variant === 'full') for (let i = 0; i <= k; i++) { const c = L.dot(Q[i], w); w = L.axpyNeg(w, c, Q[i]); }
    b = L.norm(w); e.push(b); qprev = Q[k]; Q.push(L.vdiv(w, b));
    ys = shifts.map((s) => solveTri(s, k + 1));
    // residual estimate for each shift: |b · y_last|
    if (ys.every((y) => Math.abs(b * y[k]) <= tol * beta)) { k++; break; }
  }
  const trues = shifts.map((s, t) => { let u = L.zeros(n); ys[t].forEach((yj, j) => { u = L.axpy(u, yj, Q[j]); }); return resid64(shiftOp(P, s), f, u); });
  return { applies: k, worst: Math.max(...trues) };
}
const shifts = [0, 0.02, 0.1, 0.5, 2, 8];
const tol = 1e-4;
for (const [name, kf, f0] of [['uniform, rivet', null, LOADS.rivet()], ['copper x4, random', (i, j) => (i >= 4 && i <= 7 && j >= 4 && j <= 7 ? 4 : 1), randomLoad(makeRng('shcopper x4'))], ['halves 1/3, rivet', (i, j) => (j <= 5 ? 1 : 3), LOADS.rivet()]]) {
  const { P, f } = permuted(plate({ kappa: kf }), f0, permFor('shifts ' + name));
  const sep = shifts.map((s) => cg(shiftOp(P, s), f, 0.4 * tol).applies);
  let warm = 0, u = null; for (const s of shifts.slice().reverse()) { const r = cg(shiftOp(P, s), f, 0.4 * tol, u); warm += r.applies; u = r.u; }
  const pl = shifted(P, f, shifts, 0.4 * tol, 'plain'), fu = shifted(P, f, shifts, 0.4 * tol, 'full');
  console.log(`${name.padEnd(18)} separate ${sep.reduce((a, b) => a + b)} (${sep.join(',')})  warm, largest first ${warm}  one run plain ${pl.applies} (worst true ${fmt(pl.worst, 2)})  one run full ${fu.applies} (worst ${fmt(fu.worst, 2)})`);
}
