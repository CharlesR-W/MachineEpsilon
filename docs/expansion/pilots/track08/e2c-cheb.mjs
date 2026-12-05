// E2c: BEST IN SPAN, the Chebyshev control of e3c (m0 power steps, then Chebyshev on [0, g*lt]) on the
// named decks (k = 8: seeds 228, 391; k = 10: seeds 1-4), with the card's stated gap g = 0.8 and g = 1.
import * as L from './lib.mjs';
const { makeRng, fmt } = L;
function wideLam(rng, n, top, bulkHi) { const rest = n - top.length, lam = []; for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next()); return lam.concat(top.slice().reverse()); }
function withOverlap(rng, op, n, cosLo, cosHi) {
  const u = op.vec(n - 1), cos1 = rng.uniform(cosLo, cosHi);
  let g = Array.from({ length: n }, () => rng.normal()); const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g);
  return g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3)));
}
function cheb(A, b, k, m0, g) {
  let v = L.vdiv(b, L.norm(b)), w, lt = 0, a = 0;
  for (; a < m0; a++) { w = A(v); lt = L.dot(v, w); v = L.vdiv(w, L.norm(w)); }
  const c = L.mul(0.5 * g, lt), h = c; let xm = null, x = v, rq = lt;
  while (a < k) { w = A(x); a++; rq = L.div(L.dot(x, w), L.dot(x, x)); if (a === k) break; let y = L.vdiv(L.axpyNeg(w, c, x), h); y = xm ? L.axpyNeg(L.scal(y, 2), 1, xm) : y; const s = L.norm(y); xm = L.vdiv(x, s); x = L.vdiv(y, s); }
  return rq;
}
for (const [k, seeds] of [[8, [228, 391]], [10, [1, 2, 3, 4]]]) for (const seed of seeds) {
  const rng = makeRng(`best ${k} ${seed}`), n = 60;
  const op = L.symOperator(rng, wideLam(rng, n, [1, 0.8], 0.8)), A = L.machineApply(op), b = withOverlap(rng, op, n, 0.1, 0.3);
  let best = Infinity; for (const m0 of [1, 2, 3, 4]) for (const g of [0.8, 0.9, 1.0]) best = Math.min(best, Math.abs(1 - cheb(A, b, k, m0, g)));
  console.log(`BEST k=${k} seed ${seed}: best Chebyshev over m0 1-4, g 0.8/0.9/1.0: ${fmt(best, 2)}`);
}
