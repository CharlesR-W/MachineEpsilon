// E2d: BEST IN SPAN with a revised family (k = 10, lam2 <= L2 lam1, part along the top direction
// >= COS of |b|; bulk: a quarter in [0, 0.25], rest in [0, lam2]); L2, COS from argv. (a) 200 random decks: Ritz (from the
// player's coefficients, lower part) against controls. (b) named decks: the first four seeds where Ritz
// <= 1e-6 and every control (power, Aitken on the last three quotients, best-in-plane, Chebyshev best of
// 12 settings) misses by >= 3e-5.
import * as L from './lib.mjs';
import { power, plane } from './e3-three.mjs';
const { makeRng, fmt } = L;
function wideLam(rng, n, top, bulkHi) { const rest = n - top.length, lam = []; for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next()); return lam.concat(top.slice().reverse()); }
function withOverlap(rng, op, n, cosLo, cosHi) { const u = op.vec(n - 1), cos1 = rng.uniform(cosLo, cosHi); let g = Array.from({ length: n }, () => rng.normal()); const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g); return g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3))); }
function ritz(A, b, k) { const Q = [L.vdiv(b, L.norm(b))], H = Array.from({ length: k }, () => L.zeros(k)); for (let j = 0; j < k; j++) { let w = A(Q[j]); for (let i = 0; i <= j; i++) { const d = L.dot(Q[i], w); H[i][j] = d; w = L.axpyNeg(w, d, Q[i]); } if (j + 1 < k) { const s = L.norm(w); H[j + 1][j] = s; Q.push(L.vdiv(w, s)); } } const lo = H.map((r, i) => r.map((x, j) => (i >= j ? x : H[j][i]))); const e = L.symEigValues(lo); return e[e.length - 1]; }
function aitken(A, b, k) { let v = L.vdiv(b, L.norm(b)); const s = []; for (let j = 0; j < k; j++) { const w = A(v); s.push(L.dot(v, w)); v = L.vdiv(w, L.norm(w)); } const [a, bb, c] = s.slice(-3); const d = c - 2 * bb + a; return d === 0 ? c : c - (c - bb) ** 2 / d; }
function cheb(A, b, k, m0, g) { let v = L.vdiv(b, L.norm(b)), w, lt = 0, a = 0; for (; a < m0; a++) { w = A(v); lt = L.dot(v, w); v = L.vdiv(w, L.norm(w)); } const c = L.mul(0.5 * g, lt), h = c; let xm = null, x = v, rq = lt; while (a < k) { w = A(x); a++; rq = L.div(L.dot(x, w), L.dot(x, x)); if (a === k) break; let y = L.vdiv(L.axpyNeg(w, c, x), h); y = xm ? L.axpyNeg(L.scal(y, 2), 1, xm) : y; const s = L.norm(y); xm = L.vdiv(x, s); x = L.vdiv(y, s); } return rq; }
const k = 10, L2 = Number(process.argv[2] || 0.75), CLO = Number(process.argv[3] || 0.1), CHI = Number(process.argv[4] || 0.3);
const SET = []; for (const m0 of [1, 2, 3, 4]) for (const g of [0.8, 0.9, 1.0]) SET.push([m0, g]);
const one = (tag, n, l2) => { const rng = makeRng(tag); const op = L.symOperator(rng, wideLam(rng, n, [1, l2], l2)), A = L.machineApply(op), b = withOverlap(rng, op, n, CLO, CHI); const chs = SET.map(([m0, g]) => Math.abs(1 - cheb(A, b, k, m0, g))); const ch = Math.min(...chs); return { ritz: Math.abs(1 - ritz(A, b, k)), power: 1 - power(A, b, k), aitken: Math.abs(1 - aitken(A, b, k)), plane: Math.abs(1 - plane(A, b, k)), cheb: ch, chs }; };
const rows = []; for (let s = 1; s <= 200; s++) { const rng = makeRng(`e2d n ${s}`); rows.push(one(`e2d ${s}`, rng.int(20, 60), rng.uniform(0.6, L2))); }
const q = (key) => { const s = rows.map((r) => r[key]).sort((a, b) => a - b); return `${fmt(s[0], 2)}/${fmt(s[100], 2)}/${fmt(s[199], 2)}`; };
console.log(`200 decks min/median/max: ritz ${q('ritz')}  power ${q('power')}  aitken ${q('aitken')}  plane ${q('plane')}  chebyshev(best of 12) ${q('cheb')}`);
console.log('ritz passing (<=1e-5): ' + rows.filter((r) => r.ritz <= 1e-5).length + '/200; Chebyshev single settings passing: ' + SET.map(([m0, g], i) => `${m0},${g}: ${rows.filter((r) => r.chs[i] <= 1e-5).length}`).join('  '));
let found = 0;
for (let seed = 1; seed <= 400 && found < 4; seed++) { const e = one(`best10 ${seed}`, 60, L2); if (e.ritz <= 1e-6 && Math.min(e.power, e.aitken, e.plane, e.cheb) >= 3e-5) { found++; console.log(`named: best10 ${seed}  ` + Object.entries(e).filter(([a]) => a !== 'chs').map(([a, x]) => `${a} ${fmt(x, 2)}`).join('  ')); } }
