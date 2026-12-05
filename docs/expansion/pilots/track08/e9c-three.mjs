// E9c (revision): THREE VECTORS with the well-mixed operator and random scale, n = 150, k = 30.
// Printed program: three-term run (no normalisation after the last apply), then 400 power steps on
// the three-diagonal table from all-ones, 7 digits. Controls: power, best-in-plane, Chebyshev (21).
import * as L from './lib.mjs';
import { haarOperator, withOverlap, minRatio, wideLam } from './lib2.mjs';
import { power, plane } from './e3-three.mjs';
const { makeRng, fmt } = L;
export function printedThree(A, b, k) {
  const n = b.length; let u = L.zeros(n), v = L.vdiv(b, L.norm(b)), e = 0; const d = [], es = [];
  for (let j = 0; j < k; j++) { let w = A(v); w = L.axpyNeg(w, e, u); const a = L.dot(v, w); d.push(a); w = L.axpyNeg(w, a, v); if (j + 1 < k) { e = L.norm(w); es.push(e); u = v; v = L.vdiv(w, e); } }
  let x = new Array(k).fill(1), lam = 0;
  for (let it = 0; it < 400; it++) { const y = x.map((_, i) => { let s = L.mul(d[i], x[i]); if (i > 0) s = L.add(s, L.mul(es[i - 1], x[i - 1])); if (i < k - 1) s = L.add(s, L.mul(es[i], x[i + 1])); return s; }); lam = L.div(L.dot(x, y), L.dot(x, x)); const ny = L.norm(y); x = y.map((t) => L.div(t, ny)); }
  return lam;
}
function cheb(A, b, k, m0, g) { let v = L.vdiv(b, L.norm(b)), w, lt = 0, a = 0; for (; a < m0; a++) { w = A(v); lt = L.dot(v, w); v = L.vdiv(w, L.norm(w)); } const c = L.mul(0.5 * g, lt), h = c; let xm = null, x = v, rq = lt; while (a < k) { w = A(x); a++; rq = L.div(L.dot(x, w), L.dot(x, x)); if (a === k) break; let y = L.vdiv(L.axpyNeg(w, c, x), h); y = xm ? L.axpyNeg(L.scal(y, 2), 1, xm) : y; const s = L.norm(y); xm = L.vdiv(x, s); x = L.vdiv(y, s); } return rq; }
const SET = []; for (const m0 of [2, 3, 4, 5, 6, 8, 10]) for (const g of [0.9, 0.95, 1.0]) SET.push([m0, g]);
const n = 150, k = 30, which = process.argv[2];
function one(tag, l2, cLo, cHi, controls) {
  const rng = makeRng(tag), op = haarOperator(rng, wideLam(rng, n, [1, l2], l2 - 0.02)), A = L.machineApply(op), l1 = op.lam[n - 1];
  const cos1 = rng.uniform(cLo, cHi), b = withOverlap(rng, op, n - 1, cos1), rel = (x) => Math.abs(x - l1) / l1;
  const e = { cos1, printed: rel(printedThree(A, b, k)) };
  if (controls) { e.power = rel(power(A, b, k)); e.plane = rel(plane(A, b, k)); }
  if (controls === 'all') e.cheb = Math.min(...SET.map(([m0, g]) => rel(cheb(A, b, k, m0, g))));
  return e;
}
if (which === 'random') {
  const rows = []; for (let s = 1; s <= 100; s++) { const r = makeRng(`e9c n ${s}`); rows.push(one(`e9c ${s}`, r.uniform(0.85, 0.95), 0.05, 0.15, 'some')); }
  const q = (f) => { const s = rows.map(f).sort((a, b) => a - b); return `${fmt(s[0], 2)}/${fmt(s[50], 2)}/${fmt(s[99], 2)}`; };
  console.log(`100 decks (lam2 0.85-0.95) min/median/max: printed ${q((r) => r.printed)}  power ${q((r) => r.power)}  plane ${q((r) => r.plane)}`);
}
if (which === 'named') {
  let found = 0;
  for (let seed = 1; seed <= 1500 && found < 3; seed++) {
    const e = one(`e9c three ${seed}`, 0.95, 0.05, 0.07, 'some'); if (e.printed > 1e-6 || Math.min(e.power, e.plane) < 3e-5) continue;
    const f = one(`e9c three ${seed}`, 0.95, 0.05, 0.07, 'all'); if (f.cheb < 3e-5) continue;
    found++; console.log(`named "e9c three ${seed}": cos ${fmt(f.cos1, 2)} printed ${fmt(f.printed, 2)} power ${fmt(f.power, 2)} plane ${fmt(f.plane, 2)} chebyshev best of 21 ${fmt(f.cheb, 2)}`);
  }
}
