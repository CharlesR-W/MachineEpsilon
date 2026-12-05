// E4c: COPIES control "plain run, then drop repeated values": eigenvalues of the plain T at k = 40,
// values within thr·lam1 of a larger one dropped, top 4 distinct compared with A's top 4.
import * as L from './lib.mjs';
import { lanczos } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;
function deck(rng, n) {
  const top = [1, rng.uniform(0.6, 0.7)]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.03, 0.05));
  const bulkHi = top[4] - 0.03;
  const lam = Array.from({ length: n }, (_, i) => (i >= n - 5 ? top[n - 1 - i] : bulkHi * rng.next()));
  const op = L.symOperator(rng, lam);
  let b, cosMin;
  do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
  return { op, b, A: L.machineApply(op), top4: top.slice(0, 4) };
}
const K = 40, rows = [];
for (let seed = 1; seed <= 60; seed++) {
  const D = deck(makeRng(`e4b 0.03 ${seed}`), 100);
  const P = lanczos(D.A, D.b, K, 'plain');
  const ev = L.symEigValues(L.tri(P.d, P.e)).sort((a, b) => b - a);
  const res = {};
  for (const thr of [1e-6, 1e-5, 1e-4, 1e-3]) {
    const kept = []; for (const x of ev) if (!kept.some((y) => Math.abs(x - y) <= thr)) kept.push(x);
    res[thr] = Math.max(...kept.slice(0, 4).map((x, i) => Math.abs(x - D.top4[i])));
  }
  // how many copies of lam1 and lam2 within 1e-5
  res.copies1 = ev.filter((x) => Math.abs(x - D.top4[0]) < 1e-5).length; res.copies2 = ev.filter((x) => Math.abs(x - D.top4[1]) < 1e-5).length;
  rows.push(res);
  if (seed <= 3) console.log(`seed ${seed}: copies of lam1 ${res.copies1}, lam2 ${res.copies2}; dedupe err thr 1e-6 ${fmt(res[1e-6], 2)} 1e-5 ${fmt(res[1e-5], 2)} 1e-4 ${fmt(res[1e-4], 2)} 1e-3 ${fmt(res[1e-3], 2)}; top of T: ${ev.slice(0, 7).map((x) => fmt(x, 6)).join(' ')}`);
}
for (const thr of [1e-6, 1e-5, 1e-4, 1e-3]) { const s = rows.map((r) => r[thr]).sort((a, b) => a - b); console.log(`dedupe thr ${thr}: min/median/max ${fmt(s[0], 2)}/${fmt(s[30], 2)}/${fmt(s[59], 2)}; passes 1e-5 on ${s.filter((x) => x <= 1e-5).length}/60`); }
console.log('copies of lam1 (min/max):', Math.min(...rows.map((r) => r.copies1)), Math.max(...rows.map((r) => r.copies1)));
