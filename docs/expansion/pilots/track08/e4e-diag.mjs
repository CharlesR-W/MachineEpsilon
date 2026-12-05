// E4e: why does seed 30's intended run lose orthogonality? Per step: |w after| / |A q_j| and the worst
// |q_i . q_j| against earlier columns; one pass against two passes.
import * as L from './lib.mjs';
import { topRitz } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;
function wideLam(rng, n, top, bulkHi) { const rest = n - top.length, lam = []; for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next()); return lam.concat(top.slice().reverse()); }
for (const seed of [30, 35]) for (const passes of [1, 2]) {
  const rng = makeRng(`copies ${seed}`), n = 100, K = 40;
  const top = [1, rng.uniform(0.6, 0.7)]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.03, 0.05));
  const op = L.symOperator(rng, wideLam(rng, n, top, top[4] - 0.03)), A = L.machineApply(op);
  let b, cosMin; do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
  const Q = [L.vdiv(b, L.norm(b))], d = [], e = [], ratio = [], worst = [];
  for (let j = 0; j < K; j++) {
    let w = A(Q[j]); const nw = L.n64(w); d.push(L.dot(Q[j], w));
    for (let p = 0; p < passes; p++) for (let i = 0; i <= j; i++) { const c = L.dot(Q[i], w); w = L.axpyNeg(w, c, Q[i]); }
    if (j + 1 < K) { const s = L.norm(w); e.push(s); ratio.push(s / nw); const q = L.vdiv(w, s); worst.push(Math.max(...Q.map((x) => Math.abs(L.d64(x, q))))); Q.push(q); }
  }
  const th = topRitz(d, e, 4);
  const bad = worst.findIndex((x) => x > 1e-3);
  console.log(`seed ${seed} passes ${passes}: top-4 err ${fmt(Math.max(...th.map((t, i) => Math.abs(t - top[i]))), 2)}  min ratio ${fmt(Math.min(...ratio), 2)} at step ${ratio.indexOf(Math.min(...ratio)) + 1}  worst |qi.qj| ${fmt(Math.max(...worst), 2)}  first > 1e-3 at column ${bad < 0 ? '-' : bad + 1}`);
  if (seed === 30 && passes === 1) console.log('  worst by column: ' + worst.map((x) => fmt(x, 1)).join(' '));
}
