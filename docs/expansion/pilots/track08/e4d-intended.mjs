// E4d: COPIES intended exactly as written in the design: d[j] = q_j·(A q_j) before any removal, then one
// MGS pass of A q_j against every stored q_0..q_j; e[j] = length of what is left. Named decks.
import * as L from './lib.mjs';
import { topRitz } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;
function wideLam(rng, n, top, bulkHi) { const rest = n - top.length, lam = []; for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next()); return lam.concat(top.slice().reverse()); }
for (const seed of [14, 27, 30, 35]) {
  const rng = makeRng(`copies ${seed}`), n = 100, K = 40;
  const top = [1, rng.uniform(0.6, 0.7)]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.03, 0.05));
  const op = L.symOperator(rng, wideLam(rng, n, top, top[4] - 0.03)), A = L.machineApply(op);
  let b, cosMin; do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
  const Q = [L.vdiv(b, L.norm(b))], d = [], e = [];
  for (let j = 0; j < K; j++) {
    let w = A(Q[j]); d.push(L.dot(Q[j], w));
    for (let i = 0; i <= j; i++) { const c = L.dot(Q[i], w); w = L.axpyNeg(w, c, Q[i]); }
    if (j + 1 < K) { const s = L.norm(w); e.push(s); Q.push(L.vdiv(w, s)); }
  }
  const th = topRitz(d, e, 4); let o = 0; for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) { const t = L.d64(Q[i], Q[j]) - (i === j ? 1 : 0); o = Math.max(o, Math.abs(t)); }
  console.log(`seed ${seed}: worst top-4 error ${fmt(Math.max(...th.map((t, i) => Math.abs(t - top[i]))), 2)}  max |QtQ - I| ${fmt(o, 2)}  cycles ~${Math.round((K * 900 + 4 * n * K * (K + 1) / 2 + 6 * n * K) / 1000)}k`);
}
