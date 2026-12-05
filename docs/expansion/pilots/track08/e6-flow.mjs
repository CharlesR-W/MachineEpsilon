// E6 ONE-WAY FLOW: nonsymmetric plates (heat carried by a stream). Applies needed to reach a relative
// true residual <= tol, at 7 digits, for:
//  cg      : Chapter 6's conjugate directions as is (no symmetry)
//  mr      : smallest residual along r each step  (u += t r, t = (r·Ar)/(Ar·Ar)); 1 apply per step
//  orthomin: smallest residual on the plane of r and the last step p (A p carried); 1 apply per step
//  gmres   : smallest residual over the whole span (MGS Arnoldi + rotations), k applies; no restart
//  gmres(m): restarted every m steps
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
const { makeRng, fmt } = L;

export function cgN(P, f, tol, max) {
  const n = f.length, lim = L.mul(L.mul(tol, tol), L.dot(f, f));
  let u = L.zeros(n), r = f.slice(), p = r.slice(), rr = L.dot(r, r), a = 0;
  while (a < max && rr > lim) {
    const w = P.A(p); a++; const pw = L.dot(p, w); if (pw === 0) break; const al = L.div(rr, pw);
    u = L.axpy(u, al, p); r = L.axpyNeg(r, al, w); const rn = L.dot(r, r); p = L.axpy(r, L.div(rn, rr), p); rr = rn;
    if (!Number.isFinite(rr) || rr > 1e100) break;
  }
  return { applies: a, true: resid64(P, f, u) };
}
export function mr(P, f, tol, max) {
  const n = f.length, lim = L.mul(L.mul(tol, tol), L.dot(f, f));
  let u = L.zeros(n), r = f.slice(), a = 0;
  while (a < max && L.dot(r, r) > lim) { const w = P.A(r); a++; const t = L.div(L.dot(r, w), L.dot(w, w)); u = L.axpy(u, t, r); r = L.axpyNeg(r, t, w); }
  return { applies: a, true: resid64(P, f, u) };
}
export function orthomin(P, f, tol, max) {        // GCR(1): p_new = r + beta p with A p_new ⟂ A p
  const n = f.length, lim = L.mul(L.mul(tol, tol), L.dot(f, f));
  let u = L.zeros(n), r = f.slice(), p = r.slice(), q = P.A(p), a = 1;
  while (a < max && L.dot(r, r) > lim) {
    const t = L.div(L.dot(r, q), L.dot(q, q)); u = L.axpy(u, t, p); r = L.axpyNeg(r, t, q);
    const w = P.A(r); a++; const beta = L.div(L.dot(w, q), L.dot(q, q));
    p = L.axpyNeg(r, beta, p); q = L.axpyNeg(w, beta, q);
  }
  return { applies: a, true: resid64(P, f, u) };
}
/** GMRES from u0 (or 0) with at most m steps; MGS Arnoldi, rotations computed at 7 digits. */
export function gmresCycle(P, f, u0, m, tol, nf) {
  const n = f.length; let u = u0 ? u0.slice() : L.zeros(n), a = 0;
  let r = f.slice(); if (u0) { r = L.vsub(f, P.A(u)); a++; }
  const beta = L.norm(r); if (beta <= tol * nf) return { u, applies: a, est: beta };
  const Q = [L.vdiv(r, beta)], H = [], cs = [], sn = [], g = [beta];
  let k = 0, est = beta;
  for (; k < m; k++) {
    let w = P.A(Q[k]); a++;
    const h = [];
    for (let i = 0; i <= k; i++) { h.push(L.dot(Q[i], w)); w = L.axpyNeg(w, h[i], Q[i]); }
    const hn = L.norm(w); h.push(hn);
    for (let i = 0; i < k; i++) { const t = L.add(L.mul(cs[i], h[i]), L.mul(sn[i], h[i + 1])); h[i + 1] = L.sub(L.mul(cs[i], h[i + 1]), L.mul(sn[i], h[i])); h[i] = t; }
    const rho = L.sqrt(L.add(L.mul(h[k], h[k]), L.mul(h[k + 1], h[k + 1])));
    cs.push(L.div(h[k], rho)); sn.push(L.div(h[k + 1], rho)); h[k] = rho; h[k + 1] = 0;
    g.push(L.mul(-sn[k], g[k])); g[k] = L.mul(cs[k], g[k]);
    H.push(h); est = Math.abs(g[k + 1]);
    if (hn !== 0) Q.push(L.vdiv(w, hn));
    if (est <= tol * nf || hn === 0) { k++; break; }
  }
  // back substitution  R y = g
  const y = new Array(k).fill(0);
  for (let i = k - 1; i >= 0; i--) { let s = g[i]; for (let j = i + 1; j < k; j++) s = L.sub(s, L.mul(H[j][i], y[j])); y[i] = L.div(s, H[i][i]); }
  for (let j = 0; j < k; j++) u = L.axpy(u, y[j], Q[j]);
  return { u, applies: a, est, steps: k };
}
export function gmres(P, f, tol, max, m = Infinity) {
  const nf = L.norm(f); let u = null, a = 0, cycles = 0;
  while (a < max) {
    const c = gmresCycle(P, f, u, Math.min(m, max - a), tol, nf); u = c.u; a += c.applies; cycles++;
    if (resid64(P, f, u) <= tol) break;
    if (m === Infinity) break;
  }
  return { applies: a, true: resid64(P, f, u), cycles };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const tol = 1e-4, max = 600;
  for (const v of [1, 3, 10]) for (const [lname, f] of [['rivet', LOADS.rivet()], ['edge', LOADS.edge()], ['random', randomLoad(makeRng('flow' + v))]]) {
    const P = plate({ vx: v, vy: v / 2 });
    const res = { cg: cgN(P, f, tol, max), mr: mr(P, f, tol, max), om: orthomin(P, f, tol, max), gm: gmres(P, f, tol, max), g5: gmres(P, f, tol, max, 5), g10: gmres(P, f, tol, max, 10) };
    console.log(`flow ${String(v).padEnd(2)} ${lname.padEnd(6)} ` + Object.entries(res).map(([k, r]) => `${k} ${r.applies}${r.true > tol ? '(' + fmt(r.true, 1) + ')' : ''}`).join('  '));
  }
}
