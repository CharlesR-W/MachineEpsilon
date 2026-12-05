// E10d (round 2): every plate figure rerun on the frozen shipping numbering. Each deck's cells are put in a
// hidden order by a Fisher-Yates permutation drawn from makeRng('perm ' + deck name) (the shipped seed);
// A -> P A P^T and f -> P f. The float64 product is the same up to summation order; the 7-digit methods now
// add their dot products in the hidden order. Also runs the unpermuted deck for comparison where useful.
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
import { cg } from './e5b-replace.mjs';
import { cgN, mr, gmres, gmresCycle } from './e6-flow.mjs';
import { gcr } from './e6d-flow-cal.mjs';
const { makeRng, fmt } = L;
export function permFor(name, n = 144) { const rng = makeRng('perm ' + name), p = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = rng.int(0, i); [p[i], p[j]] = [p[j], p[i]]; } return p; }
export function permuted(P, f, p) {
  const n = f.length, back = (x) => { const o = new Array(n); for (let i = 0; i < n; i++) o[p[i]] = x[i]; return o; }, fwd = (y) => p.map((k) => y[k]);
  const apply64 = (x) => fwd(P.apply64(back(x)));
  return { P: { n, apply64, A: (x) => apply64(x).map(L.rnd) }, f: fwd(f) };
}
function bicgstab(P, f, tol, max) {
  const n = f.length, lim = L.mul(L.mul(tol, tol), L.dot(f, f));
  let u = L.zeros(n), r = f.slice(), rh = r.slice(), rho = 1, al = 1, om = 1, v = L.zeros(n), p = L.zeros(n), a = 0;
  while (a < max && L.dot(r, r) > lim) {
    const rho1 = L.dot(rh, r), be = L.mul(L.div(rho1, rho), L.div(al, om));
    p = L.axpy(r, be, L.axpyNeg(p, om, v)); v = P.A(p); a++;
    al = L.div(rho1, L.dot(rh, v)); const s = L.axpyNeg(r, al, v);
    if (L.dot(s, s) <= lim) { u = L.axpy(u, al, p); r = s; break; }
    if (a >= max) { u = L.axpy(u, al, p); break; }
    const t = P.A(s); a++; om = L.div(L.dot(t, s), L.dot(t, t));
    u = L.axpy(L.axpy(u, al, p), om, s); r = L.axpyNeg(s, om, t); rho = rho1;
  }
  return { applies: a, true: resid64(P, f, u) };
}
function cgAt(P, f, marks) {   // CG true residual of u after j tests (j in marks)
  const n = f.length; let u = L.zeros(n), r = f.slice(), p = r.slice(), rr = L.dot(r, r), a = 0; const out = {};
  while (a < Math.max(...marks)) { const w = P.A(p); a++; const al = L.div(rr, L.dot(p, w)); u = L.axpy(u, al, p); r = L.axpyNeg(r, al, w); const rn = L.dot(r, r); p = L.axpy(r, L.div(rn, rr), p); rr = rn; if (marks.includes(a)) out[a] = resid64(P, f, u); }
  return out;
}
const which = process.argv[1].endsWith('e10d-plates-perm.mjs') ? process.argv[2] || 'all' : 'none';
const strips = (c) => ({ kappa: (i, j) => (j % 4 === 0 ? c : 1) });
const eddy = (c) => ({ flow: (i, j) => [c * (i - 5.5) / 5.5, -c * (j - 5.5) / 5.5] });
const s = (r, tol) => `${fmt(r.true / tol, 2)} in ${r.applies}`;
if (which === 'all' || which === 'claimed') {
  console.log('CLAIMED AND TRUE (true residual / 1e-5, tests; methods aim at 0.4 tol; 2000-test cap)');
  for (const [name, spec, f0] of [['plain plate, rivet', {}, LOADS.rivet()], ['strips 1/100, rivet', strips(100), LOADS.rivet()], ['strips 1/10000, rivet', strips(1e4), LOADS.rivet()], ['strips 1/10000, random', strips(1e4), randomLoad(makeRng('cl random'))]]) {
    const { P, f } = permuted(plate(spec), f0, permFor(name)), T = 0.4e-5;
    const nv = cg(P, f, T, 'plain');
    console.log(`  ${name.padEnd(24)} naive ${s(nv, 1e-5)} | intended ${s(cg(P, f, T, 'check'), 1e-5)} | aim 100x lower ${s(cg(P, f, 4e-8, 'plain'), 1e-5)} | every step ${s(cg(P, f, T, 'each'), 1e-5)} | replace every 10 ${s(cg(P, f, T, 'every', 2000, 10), 1e-5)}`);
  }
}
if (which === 'all' || which === 'flow') {
  console.log('ONE-WAY FLOW (tests to 0.4 tol, quota 100; true/1e-4 if above tol)');
  const t = (r) => `${r.applies}${r.true > 1e-4 ? ` (${fmt(r.true / 1e-4, 3)}x)` : ''}`;
  for (const [name, spec, f0] of [['stream 3, edge', { vx: 3, vy: 1.5 }, LOADS.edge()], ['eddy 4, rivet', eddy(4), LOADS.rivet()], ['eddy 6, corners', eddy(6), LOADS.corners()]]) {
    const { P, f } = permuted(plate(spec), f0, permFor(name)), T = 0.4e-4, nf = L.norm(f);
    const g = gmresCycle(P, f, null, 100, T, nf), C = cgAt(P, f, [25, 26, 100]);
    console.log(`  ${name.padEnd(16)} GMRES ${g.applies}, ERROR ${fmt(resid64(P, f, g.u) / 1e-4, 2)} | CG true after 25/26/100: ${fmt(C[25], 2)}/${fmt(C[26], 2)}/${fmt(C[100], 2)} | along r ${t(mr(P, f, T, 400))} | GCR1 ${t(gcr(P, f, T, 400, 1))} | GCR2 ${t(gcr(P, f, T, 400, 2))} | GCR(49) ${t(gcr(P, f, T, 100, 49))} | BiCGSTAB ${t(bicgstab(P, f, T, 400))}`);
  }
}
if (which === 'all' || which === 'short') {
  console.log('SHORT MEMORY (tests to 0.4 tol, quota 200)');
  const t = (r) => `${r.applies}${r.true > 1e-4 ? ` (${fmt(r.true / 1e-4, 3)}x)` : ''}`;
  for (const [name, spec, f0] of [['stream 3, edge', { vx: 3, vy: 1.5 }, LOADS.edge()], ['eddy 2, rivet', eddy(2), LOADS.rivet()], ['eddy 2, edge', eddy(2), LOADS.edge()], ['eddy 2, random', eddy(2), randomLoad(makeRng('fceddy 2'))]]) {
    const { P, f } = permuted(plate(spec), f0, permFor('short ' + name)), T = 0.4e-4;
    console.log(`  ${name.padEnd(16)} GMRES(5) ${t(gmres(P, f, T, 400, 5))} | GCR1 ${t(gcr(P, f, T, 400, 1))} | GCR2 ${t(gcr(P, f, T, 400, 2))} | along r ${t(mr(P, f, T, 400))} | along r to the public tol ${t(mr(P, f, 1e-4, 400))} | BiCGSTAB ${t(bicgstab(P, f, T, 400))}`);
  }
}
