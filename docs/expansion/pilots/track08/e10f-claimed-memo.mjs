// E10f (round 2): CLAIMED AND TRUE memo figures on the shipped numbering of "strips 1/10000, rivet":
// the naive's own |r|/|f| when it stops, and the true residual; first test where they differ by 2x.
import * as L from './lib.mjs';
import { plate, resid64, LOADS } from './plates.mjs';
import { permFor, permuted } from './e10d-plates-perm.mjs';
const { fmt } = L;
const name = 'strips 1/10000, rivet', { P, f } = permuted(plate({ kappa: (i, j) => (j % 4 === 0 ? 1e4 : 1) }), LOADS.rivet(), permFor(name));
const n = f.length, nf = L.n64(f), lim = L.mul(L.mul(0.4e-5, 0.4e-5), L.dot(f, f));
let u = L.zeros(n), r = f.slice(), p = r.slice(), rr = L.dot(r, r), a = 0, split = 0;
while (rr > lim) { const w = P.A(p); a++; const al = L.div(rr, L.dot(p, w)); u = L.axpy(u, al, p); r = L.axpyNeg(r, al, w); const rn = L.dot(r, r); p = L.axpy(r, L.div(rn, rr), p); rr = rn; const tr = resid64(P, f, u), cl = L.n64(r) / nf; if (!split && (tr > 2 * cl || cl > 2 * tr)) split = [a, cl, tr]; }
console.log(`naive stops after ${a} tests: own r ${fmt(L.n64(r) / nf, 2)} of |f|, true ${fmt(resid64(P, f, u), 2)}; lines first differ 2x at test ${split[0]} (own ${fmt(split[1], 2)}, true ${fmt(split[2], 2)})`);
