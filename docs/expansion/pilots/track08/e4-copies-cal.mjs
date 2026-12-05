// E4 COPIES calibration: return T (d, e) of order k from k applies; check its 4 largest eigenvalues
// against A's. Family: SPD, top five separated by >= 5 % of lam1, bulk below 0.6, b random (cos >= 0.02
// with each of the top 4). Variants: plain, plain stopped at its best k' <= k, full1, full2.
import * as L from './lib.mjs';
import { lanczos, topRitz } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;
function deck(rng, n) {
  const top = [1]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.05, 0.12));
  const bulkHi = Math.min(0.6, top[4] - 0.05);
  const lam = Array.from({ length: n }, (_, i) => (i >= n - 4 ? top[n - 1 - i] : i === n - 5 ? top[4] : bulkHi * rng.next()));
  const op = L.symOperator(rng, lam);
  let b, cosMin;
  do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
  return { op, b, A: L.machineApply(op), top4: top.slice(0, 4) };
}
const n = 100, K = Number(process.argv[2] || 30), N = Number(process.argv[3] || 200);
const rows = [];
for (let seed = 1; seed <= N; seed++) {
  const D = deck(makeRng(`e4 ${seed}`), n);
  const err = (R, k) => { const th = topRitz(R.d.slice(0, k), R.e.slice(0, k - 1), 4); return Math.max(...th.map((t, i) => Math.abs(t - D.top4[i]))); };
  const P = lanczos(D.A, D.b, K, 'plain'), F1 = lanczos(D.A, D.b, K, 'full1'), F2 = lanczos(D.A, D.b, K, 'full2');
  let best = Infinity, bestK = 0; for (let k = 5; k <= K; k++) { const e = err(P, k); if (e < best) { best = e; bestK = k; } }
  rows.push({ plain: err(P, K), early: best, bestK, f1: err(F1, K), f2: err(F2, K) });
  if (seed <= 4) console.log(`seed ${seed}: top4 ${D.top4.map((x) => fmt(x, 3)).join(' ')}  plain@${K} ${fmt(rows.at(-1).plain, 2)}  plain best ${fmt(best, 2)} @k=${bestK}  full1 ${fmt(rows.at(-1).f1, 2)}  full2 ${fmt(rows.at(-1).f2, 2)}`);
}
const q = (key) => { const s = rows.map((r) => r[key]).sort((a, b) => a - b); return `${fmt(s[0], 2)}/${fmt(s[Math.floor(s.length / 2)], 2)}/${fmt(s.at(-1), 2)}`; };
console.log(`k = ${K}, ${N} decks, min/median/max of the worst top-4 error (relative to lam1):`);
console.log(`  plain ${q('plain')}  plain stopped at its best k' ${q('early')}  full1 ${q('f1')}  full2 ${q('f2')}`);
console.log(`  decks where plain at k passes 1e-5: ${rows.filter((r) => r.plain <= 1e-5).length}; plain at best k' passes 1e-5: ${rows.filter((r) => r.early <= 1e-5).length}; full1 > 5e-6: ${rows.filter((r) => r.f1 > 5e-6).length}`);
