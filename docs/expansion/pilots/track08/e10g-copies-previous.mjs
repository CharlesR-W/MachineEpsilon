// E10g (round 3): COPIES against THREE VECTORS' printed program as the previous program (subtract s*u, then
// d = v.w, then subtract d*v), on the e9d named decks and 40 random members (same generator as e9d).
// Reports: error of the top four (relative to lam1), the chain's top five / lam1, oracle best stop.
import * as L from './lib.mjs';
import { haarOperator } from './lib2.mjs';
import { lanczos, topRitz } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;
function deck(tag) {
  const rng = makeRng(tag), n = 100;
  const top = [1, rng.uniform(0.6, 0.7)]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.03, 0.05));
  const rest = n - 5, lam = []; for (let i = 0; i < rest; i++) lam.push(i < 25 ? 0.25 * rng.next() : (top[4] - 0.03) * rng.next());
  const op = haarOperator(rng, lam.concat(top.slice().reverse())), A = L.machineApply(op);
  let b, cosMin; do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
  return { A, b, top: top.map((x) => x * op.scale), l1: op.scale };
}
const K = 40;
function ev(tag) {
  const { A, b, top, l1 } = deck(tag), R = lanczos(A, b, K, 'plain');
  const err = (k) => { const th = topRitz(R.d.slice(0, k), R.e.slice(0, k - 1), 4); return Math.max(...th.map((t, i) => Math.abs(t - top[i]))) / l1; };
  let early = Infinity; for (let k = 5; k <= K; k++) early = Math.min(early, err(k));
  return { err: err(K), top5: topRitz(R.d, R.e, 5).map((x) => x / l1), early };
}
for (const s of [1, 2, 3, 4]) { const e = ev(`e9d copies ${s}`); console.log(`copies ${s}: previous ${fmt(e.err, 2)}  chain top five / lam1 ${e.top5.map((x) => x.toFixed(7)).join(' ')}  best stop ${fmt(e.early, 2)}`); }
const rows = []; for (let s = 1; s <= 40; s++) rows.push(ev(`e9d r ${s}`));
const q = (f) => { const v = rows.map(f).sort((a, b) => a - b); return `${fmt(v[0], 2)}/${fmt(v[20], 2)}/${fmt(v.at(-1), 2)}`; };
console.log(`40 random min/median/max: previous ${q((r) => r.err)}  best stop ${q((r) => r.early)}; best stop within 1e-5 on ${rows.filter((r) => r.early <= 1e-5).length}`);
