// E9d (revision): COPIES with the well-mixed operator and random scale. n = 100, k = 40. Printed
// program (three-term, then one cleaning pass against every stored column); plain; clean against the
// last 20; plain stopped at its best k (oracle). Errors: worst of the top four, relative to lam1.
import * as L from './lib.mjs';
import { haarOperator } from './lib2.mjs';
import { topRitz } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;
function run(A, b, K, m) {          // m = columns cleaned against (0 = plain, Infinity = all)
  const n = b.length, Q = [L.vdiv(b, L.norm(b))], d = [], e = [];
  for (let j = 0; j < K; j++) {
    let w = A(Q[j]); d.push(L.dot(Q[j], w)); w = L.axpyNeg(w, d[j], Q[j]); if (j > 0) w = L.axpyNeg(w, e[j - 1], Q[j - 1]);
    for (let i = Math.max(0, j + 1 - m); i <= j; i++) { const c = L.dot(Q[i], w); w = L.axpyNeg(w, c, Q[i]); }
    if (j + 1 < K) { e.push(L.norm(w)); Q.push(L.vdiv(w, e[j])); }
  }
  let o = 0; for (let i = 0; i < K; i++) for (let j = 0; j < i; j++) o = Math.max(o, Math.abs(L.d64(Q[i], Q[j])));
  return { d, e, orth: o };
}
function deck(tag) {
  const rng = makeRng(tag), n = 100;
  const top = [1, rng.uniform(0.6, 0.7)]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.03, 0.05));
  const rest = n - 5, lam = []; for (let i = 0; i < rest; i++) lam.push(i < 25 ? 0.25 * rng.next() : (top[4] - 0.03) * rng.next());
  const op = haarOperator(rng, lam.concat(top.slice().reverse())), A = L.machineApply(op);
  let b, cosMin; do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
  return { op, A, b, top: top.map((x) => x * op.scale), l1: op.scale };
}
const K = 40, which = process.argv[2];
function evalDeck(tag) {
  const { A, b, top, l1 } = deck(tag), err = (R, k) => { const th = topRitz(R.d.slice(0, k), R.e.slice(0, k - 1), 4); return Math.max(...th.map((t, i) => Math.abs(t - top[i]))) / l1; };
  const P = run(A, b, K, 0), F = run(A, b, K, Infinity), Lo = run(A, b, K, 20);
  let early = Infinity; for (let k = 5; k <= K; k++) early = Math.min(early, err(P, k));
  return { top, l1, plain: err(P, K), printed: err(F, K), last20: err(Lo, K), bestStop: early, orthPlain: P.orth, orthPrinted: F.orth };
}
if (which === 'random') {
  const rows = []; for (let s = 1; s <= 40; s++) rows.push(evalDeck(`e9d r ${s}`));
  const q = (f) => { const s = rows.map(f).sort((a, b) => a - b); return `${fmt(s[0], 2)}/${fmt(s[20], 2)}/${fmt(s.at(-1), 2)}`; };
  console.log(`40 decks min/median/max: printed ${q((r) => r.printed)}  plain ${q((r) => r.plain)}  last 20 ${q((r) => r.last20)}  best stop ${q((r) => r.bestStop)}  orth printed ${q((r) => r.orthPrinted)}`);
}
if (which === 'named') {
  let found = 0;
  for (let s = 1; s <= 200 && found < 4; s++) { const e = evalDeck(`e9d copies ${s}`); if (e.printed <= 1e-6 && Math.min(e.plain, e.last20, e.bestStop) >= 3e-5) { found++; console.log(`named "e9d copies ${s}": top5/l1 ${e.top.map((x) => fmt(x / e.l1, 4)).join(' ')}  printed ${fmt(e.printed, 2)} (orth ${fmt(e.orthPrinted, 2)})  plain ${fmt(e.plain, 2)} (orth ${fmt(e.orthPlain, 2)})  last 20 ${fmt(e.last20, 2)}  best stop ${fmt(e.bestStop, 2)}`); } }
}
