// E9h: THREE VECTORS random decks where the printed program misses: compare the 400-step power result
// with the exact (float64) top eigenvalue of the player's three-diagonal table, and with the two
// largest eigenvalues of that table (a slow power ratio shows up as theta2/theta1 near 1).
import * as L from './lib.mjs';
import { haarOperator, withOverlap, wideLam } from './lib2.mjs';
import { printedThree } from './e9c-three.mjs';
const { makeRng, fmt } = L;
const n = 150, k = 30;
for (let s = 1; s <= 100; s++) {
  const r = makeRng(`e9c n ${s}`), l2 = r.uniform(0.85, 0.95);
  const rng = makeRng(`e9c ${s}`), op = haarOperator(rng, wideLam(rng, n, [1, l2], l2 - 0.02)), A = L.machineApply(op), l1 = op.lam[n - 1];
  const cos1 = rng.uniform(0.05, 0.15), b = withOverlap(rng, op, n - 1, cos1), rel = (x) => (x - l1) / l1;
  const p = printedThree(A, b, k); if (Math.abs(rel(p)) <= 1e-5) continue;
  let u = L.zeros(n), v = L.vdiv(b, L.norm(b)), e = 0; const d = [], es = [];
  for (let j = 0; j < k; j++) { let w = A(v); w = L.axpyNeg(w, e, u); const a = L.dot(v, w); d.push(a); w = L.axpyNeg(w, a, v); if (j + 1 < k) { e = L.norm(w); es.push(e); u = v; v = L.vdiv(w, e); } }
  const ev = L.symEigValues(L.tri(d, es)).sort((x, y) => y - x);
  console.log(`deck ${s}: lam2 ${fmt(l2, 3)} cos ${fmt(cos1, 2)} printed ${fmt(rel(p), 2)}  exact top of T ${fmt(rel(ev[0]), 2)}  T's top three / l1 ${ev.slice(0, 3).map((x) => fmt(x / l1, 7)).join(' ')}`);
}
