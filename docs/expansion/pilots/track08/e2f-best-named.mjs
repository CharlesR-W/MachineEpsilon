// E2f (from e2e): named decks where every control, including every fixed Chebyshev setting, misses by >= 3e-5.
// E2e was: BEST IN SPAN named decks, family k = 10, lam2 = 0.8 lam1, part along the top direction in
// [0.12, 0.3] (Kaniel-Paige bound: (tan / T_9(1.5))^2 <= 8.1e-6 for any bulk in [0, 0.8]).
// Candidates: Ritz <= 1e-6 and power, Aitken, best-in-plane all >= 3e-5. Then a set of four is chosen
// so that each of 20 fixed Chebyshev settings (m0 power steps, interval [0, g*estimate]) misses by >= 3e-5
// on at least one deck. Also the 200-deck calibration of this family.
import * as L from './lib.mjs';
import { power, plane } from './e3-three.mjs';
const { makeRng, fmt } = L;
function wideLam(rng, n, top, bulkHi) { const rest = n - top.length, lam = []; for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next()); return lam.concat(top.slice().reverse()); }
function withOverlap(rng, op, n, cosLo, cosHi) { const u = op.vec(n - 1), cos1 = rng.uniform(cosLo, cosHi); let g = Array.from({ length: n }, () => rng.normal()); const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g); return { cos1, b: g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3))) }; }
function ritz(A, b, k) { const Q = [L.vdiv(b, L.norm(b))], H = Array.from({ length: k }, () => L.zeros(k)); for (let j = 0; j < k; j++) { let w = A(Q[j]); for (let i = 0; i <= j; i++) { const d = L.dot(Q[i], w); H[i][j] = d; w = L.axpyNeg(w, d, Q[i]); } if (j + 1 < k) { const s = L.norm(w); H[j + 1][j] = s; Q.push(L.vdiv(w, s)); } } const lo = H.map((r, i) => r.map((x, j) => (i >= j ? x : H[j][i]))); const e = L.symEigValues(lo); return e[e.length - 1]; }
function aitken(A, b, k) { let v = L.vdiv(b, L.norm(b)); const s = []; for (let j = 0; j < k; j++) { const w = A(v); s.push(L.dot(v, w)); v = L.vdiv(w, L.norm(w)); } const [a, bb, c] = s.slice(-3); const d = c - 2 * bb + a; return d === 0 ? c : c - (c - bb) ** 2 / d; }
function cheb(A, b, k, m0, g) { let v = L.vdiv(b, L.norm(b)), w, lt = 0, a = 0; for (; a < m0; a++) { w = A(v); lt = L.dot(v, w); v = L.vdiv(w, L.norm(w)); } const c = L.mul(0.5 * g, lt), h = c; let xm = null, x = v, rq = lt; while (a < k) { w = A(x); a++; rq = L.div(L.dot(x, w), L.dot(x, x)); if (a === k) break; let y = L.vdiv(L.axpyNeg(w, c, x), h); y = xm ? L.axpyNeg(L.scal(y, 2), 1, xm) : y; const s = L.norm(y); xm = L.vdiv(x, s); x = L.vdiv(y, s); } return rq; }
const k = 10, SET = []; for (const m0 of [1, 2, 3, 4, 5]) for (const g of [0.8, 0.9, 0.95, 1.0]) SET.push([m0, g]);
const one = (tag, n, l2) => { const rng = makeRng(tag); const op = L.symOperator(rng, wideLam(rng, n, [1, l2], l2)), A = L.machineApply(op), { b, cos1 } = withOverlap(rng, op, n, 0.12, 0.3); return { cos1, ritz: Math.abs(1 - ritz(A, b, k)), power: 1 - power(A, b, k), aitken: Math.abs(1 - aitken(A, b, k)), plane: Math.abs(1 - plane(A, b, k)), chs: SET.map(([m0, g]) => Math.abs(1 - cheb(A, b, k, m0, g))) }; };
let found = 0;
for (let seed = 1; seed <= 2000 && found < 5; seed++) { const c = one(`best10 ${seed}`, 60, 0.8); if (c.ritz <= 1e-6 && Math.min(c.power, c.aitken, c.plane, ...c.chs) >= 3e-5) { found++; console.log(`named best10 ${seed}: cos ${fmt(c.cos1, 2)} ritz ${fmt(c.ritz, 2)} power ${fmt(c.power, 2)} aitken ${fmt(c.aitken, 2)} plane ${fmt(c.plane, 2)} chebyshev best of 20 ${fmt(Math.min(...c.chs), 2)}`); } }
