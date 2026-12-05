// E4f: COPIES, orthogonality of the stored table for each variant on the four named decks:
// plain three-term; full1 (three-term, then clean once against every stored column);
// full2 (clean twice). Max |q_i . q_j| over the 40 columns, and the top-4 error.
import * as L from './lib.mjs';
import { lanczos, topRitz } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;
function wideLam(rng, n, top, bulkHi) { const rest = n - top.length, lam = []; for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next()); return lam.concat(top.slice().reverse()); }
for (const seed of [14, 27, 30, 35]) {
  const rng = makeRng(`copies ${seed}`), n = 100, K = 40;
  const top = [1, rng.uniform(0.6, 0.7)]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.03, 0.05));
  const op = L.symOperator(rng, wideLam(rng, n, top, top[4] - 0.03)), A = L.machineApply(op);
  let b, cosMin; do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
  const out = [];
  for (const v of ['plain', 'full1', 'full2']) {
    const R = lanczos(A, b, K, v); let o = 0;
    for (let i = 0; i < K; i++) for (let j = 0; j < i; j++) o = Math.max(o, Math.abs(L.d64(R.Q[i], R.Q[j])));
    const th = topRitz(R.d, R.e, 4);
    out.push(`${v}: err ${fmt(Math.max(...th.map((t, i) => Math.abs(t - top[i]))), 2)} orth ${fmt(o, 2)}`);
  }
  console.log(`seed ${seed}  ` + out.join('   '));
}
