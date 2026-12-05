// E4g: COPIES half-repair: three-term run, then clean once against only the last m stored columns
// (m = 2, 5, 10, 20), against full cleaning (all columns). Top-4 error of T at k = 40 on the named decks.
import * as L from './lib.mjs';
import { topRitz } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;
function wideLam(rng, n, top, bulkHi) { const rest = n - top.length, lam = []; for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next()); return lam.concat(top.slice().reverse()); }
function run(A, b, K, m) {
  const n = b.length, Q = [L.vdiv(b, L.norm(b))], d = [], e = []; let beta = 0;
  for (let j = 0; j < K; j++) {
    let w = A(Q[j]); const a = L.dot(Q[j], w); d.push(a);
    if (j > 0) w = L.axpyNeg(w, beta, Q[j - 1]);
    w = L.axpyNeg(w, a, Q[j]);
    for (let i = Math.max(0, j + 1 - m); i <= j; i++) { const c = L.dot(Q[i], w); w = L.axpyNeg(w, c, Q[i]); }
    if (j + 1 < K) { beta = L.norm(w); e.push(beta); Q.push(L.vdiv(w, beta)); }
  }
  return { d, e };
}
for (const seed of [14, 27, 30, 35]) {
  const rng = makeRng(`copies ${seed}`), n = 100, K = 40;
  const top = [1, rng.uniform(0.6, 0.7)]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.03, 0.05));
  const op = L.symOperator(rng, wideLam(rng, n, top, top[4] - 0.03)), A = L.machineApply(op);
  let b, cosMin; do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
  console.log(`seed ${seed}: ` + [2, 5, 10, 20, 40].map((m) => { const R = run(A, b, K, m); const th = topRitz(R.d, R.e, 4); return `last ${m}: ${fmt(Math.max(...th.map((t, i) => Math.abs(t - top[i]))), 2)}`; }).join('  '));
}
