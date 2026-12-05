// E3d: THREE VECTORS named decks (n = 100, k = 30, lam2 = 0.95 lam1, bulk a quarter in [0, 0.25] and the
// rest in [0, 0.93], part along the top direction in [0.05, 0.15]): three-term run <= 1e-6 and every
// control (power, best-in-plane, 21 fixed Chebyshev settings) misses by >= 3e-5. Kaniel-Paige bound for
// the family: (tan / T_29(1.105))^2 <= (20 / 2.8e5)^2 = 5e-9.
import * as L from './lib.mjs';
import { lanczos, topRitz } from './e34-lanczos.mjs';
import { power, plane } from './e3-three.mjs';
const { makeRng, fmt } = L;
function wideLam(rng, n, top, bulkHi) { const rest = n - top.length, lam = []; for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next()); return lam.concat(top.slice().reverse()); }
function withOverlap(rng, op, n, cosLo, cosHi) { const u = op.vec(n - 1), cos1 = rng.uniform(cosLo, cosHi); let g = Array.from({ length: n }, () => rng.normal()); const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g); return { cos1, b: g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3))) }; }
function cheb(A, b, k, m0, g) { let v = L.vdiv(b, L.norm(b)), w, lt = 0, a = 0; for (; a < m0; a++) { w = A(v); lt = L.dot(v, w); v = L.vdiv(w, L.norm(w)); } const c = L.mul(0.5 * g, lt), h = c; let xm = null, x = v, rq = lt; while (a < k) { w = A(x); a++; rq = L.div(L.dot(x, w), L.dot(x, x)); if (a === k) break; let y = L.vdiv(L.axpyNeg(w, c, x), h); y = xm ? L.axpyNeg(L.scal(y, 2), 1, xm) : y; const s = L.norm(y); xm = L.vdiv(x, s); x = L.vdiv(y, s); } return rq; }
const SET = []; for (const m0 of [2, 3, 4, 5, 6, 8, 10]) for (const g of [0.9, 0.95, 1.0]) SET.push([m0, g]);
let found = 0;
for (let seed = 1; seed <= 400 && found < 4; seed++) {
  const rng = makeRng(`three2 ${seed}`), n = 100, k = 30;
  const op = L.symOperator(rng, wideLam(rng, n, [1, 0.95], 0.93)), A = L.machineApply(op), { b, cos1 } = withOverlap(rng, op, n, 0.05, 0.15);
  const R = lanczos(A, b, k, 'plain'), lz = Math.abs(1 - topRitz(R.d, R.e, 1)[0]);
  if (lz > 1e-6) continue;
  const pw = 1 - power(A, b, k), pl = Math.abs(1 - plane(A, b, k)); if (Math.min(pw, pl) < 3e-5) continue;
  const ch = Math.min(...SET.map(([m0, g]) => Math.abs(1 - cheb(A, b, k, m0, g)))); if (ch < 3e-5) continue;
  found++; console.log(`named three2 ${seed}: cos ${fmt(cos1, 2)} three-term ${fmt(lz, 2)} power ${fmt(pw, 2)} plane ${fmt(pl, 2)} chebyshev best of 21 ${fmt(ch, 2)}`);
}
