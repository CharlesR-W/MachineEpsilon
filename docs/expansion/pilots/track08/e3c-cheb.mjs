// E3c: THREE VECTORS control that fits in three vectors and uses the card's stated gap instead of the
// small matrix: m0 power steps to estimate lam1 (Rayleigh quotient lt), then Chebyshev steps that damp
// [0, g*lt] (g = 0.95 from the card's family), x_{j+1} = 2 t(A) x_j - x_{j-1}, t(A) = (A - c I)/h,
// both vectors rescaled each step. Estimate: Rayleigh quotient of the last x (its A x is the last apply).
// Run on the THREE VECTORS named decks and over 200 random decks of the family.
import * as L from './lib.mjs';
import { lanczos, topRitz } from './e34-lanczos.mjs';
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
  const c = L.mul(0.5 * g, lt), h = c;        // interval [0, g lt]: centre c, half-width h
  let xm = null, x = v, rq = lt;
  while (a < k) {
    w = A(x); a++; rq = L.div(L.dot(x, w), L.dot(x, x));
    if (a === k) break;
    let y = L.vdiv(L.axpyNeg(w, c, x), h);        // t(A) x
    y = xm ? L.axpyNeg(L.scal(y, 2), 1, xm) : y;  // 2 t x - x_prev (first step: t x)
    const s = L.norm(y); xm = L.vdiv(x, s); x = L.vdiv(y, s);
  }
  return rq;
}
const named = [];
for (const seed of [1, 2, 3, 4]) named.push(seed);
for (const seed of named) {
  const rng = makeRng(`three ${seed}`), n = 100, k = 30;
  const op = L.symOperator(rng, wideLam(rng, n, [1, 0.95], 0.93)), A = L.machineApply(op), b = withOverlap(rng, op, n, 0.05, 0.15);
  const R = lanczos(A, b, k, 'plain');
  const out = [`three-term ${fmt(Math.abs(1 - topRitz(R.d, R.e, 1)[0]), 2)}`];
  for (const m0 of [3, 6]) for (const g of [0.95, 1.0]) out.push(`cheb m0=${m0} g=${g} ${fmt(Math.abs(1 - cheb(A, b, k, m0, g)), 2)}`);
  console.log(`THREE seed ${seed}: ` + out.join('  '));
}
const rows = [];
for (let seed = 1; seed <= 200; seed++) {
  const rng = makeRng(`e3c ${seed}`), n = 100, k = 30, l2 = rng.uniform(0.85, 0.95);
  const op = L.symOperator(rng, wideLam(rng, n, [1, l2], l2 - 0.02)), A = L.machineApply(op), b = withOverlap(rng, op, n, 0.05, 0.15);
  const R = lanczos(A, b, k, 'plain');
  rows.push({ lz: Math.abs(1 - topRitz(R.d, R.e, 1)[0]), ch: Math.min(...[3, 6].flatMap((m0) => [0.95, 1.0].map((g) => Math.abs(1 - cheb(A, b, k, m0, g))))) });
}
const q = (key) => { const s = rows.map((r) => r[key]).sort((a, b) => a - b); return `${fmt(s[0], 2)}/${fmt(s[100], 2)}/${fmt(s[199], 2)}`; };
console.log(`200 decks (lam2 in [0.85, 0.95]) min/median/max: three-term ${q('lz')}  best Chebyshev of four settings ${q('ch')}  Chebyshev within 1e-5: ${rows.filter((r) => r.ch <= 1e-5).length}`);
