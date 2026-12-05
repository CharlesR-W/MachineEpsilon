// E4b: COPIES family with a fast outlier: lam1 = 1, lam2 in [0.6, 0.7], lam2..lam5 gaps g in [gl, gh],
// bulk uniform below lam5 - 0.03. Plain best stop k' <= K against full1 at K.
import * as L from './lib.mjs';
import { lanczos, topRitz } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;
const [K, N, gl, gh, l2lo, l2hi] = process.argv.slice(2).map(Number);
function deck(rng, n) {
  const top = [1, rng.uniform(l2lo, l2hi)]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(gl, gh));
  const bulkHi = top[4] - 0.03;
  const lam = Array.from({ length: n }, (_, i) => (i >= n - 5 ? top[n - 1 - i] : bulkHi * rng.next()));
  const op = L.symOperator(rng, lam);
  let b, cosMin;
  do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
  return { op, b, A: L.machineApply(op), top4: top.slice(0, 4) };
}
const rows = [];
for (let seed = 1; seed <= N; seed++) {
  const D = deck(makeRng(`e4b ${gl} ${seed}`), 100);
  const err = (R, k) => { const th = topRitz(R.d.slice(0, k), R.e.slice(0, k - 1), 4); return Math.max(...th.map((t, i) => Math.abs(t - D.top4[i]))); };
  const P = lanczos(D.A, D.b, K, 'plain'), F1 = lanczos(D.A, D.b, K, 'full1');
  let best = Infinity, bestK = 0; for (let k = 5; k <= K; k++) { const e = err(P, k); if (e < best) { best = e; bestK = k; } }
  let f1k = 0; for (let k = 5; k <= K; k++) if (err(F1, k) <= 2e-6) { f1k = k; break; }
  rows.push({ plain: err(P, K), early: best, bestK, f1: err(F1, K), f1k });
  if (seed <= 3) console.log(`seed ${seed}: top4 ${D.top4.map((x) => fmt(x, 3)).join(' ')}  plain@K ${fmt(rows.at(-1).plain, 2)}  plain best ${fmt(best, 2)} @${bestK}  full1@K ${fmt(rows.at(-1).f1, 2)} (<=2e-6 from k=${f1k})`);
}
const q = (key) => { const s = rows.map((r) => r[key]).sort((a, b) => a - b); return `${fmt(s[0], 2)}/${fmt(s[Math.floor(s.length / 2)], 2)}/${fmt(s.at(-1), 2)}`; };
console.log(`K=${K} gaps ${gl}-${gh} lam2 ${l2lo}-${l2hi}, ${N} decks min/median/max: plain@K ${q('plain')}  plain at best k' ${q('early')}  full1@K ${q('f1')}  full1 first k with <=2e-6 ${q('f1k')}`);
console.log(`  plain best k' passes 1e-5 on ${rows.filter((r) => r.early <= 1e-5).length} decks; full1 > 2e-6 at K on ${rows.filter((r) => r.f1 > 2e-6).length}`);
