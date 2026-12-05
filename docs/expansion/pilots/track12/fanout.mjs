// B-ary trees (sequential sums within each node, levels until one value) against the binary-counter intended,
// on adversarial vectors of codex's construction for several B. ERROR at tolerance 0.6 %.
import { machine } from './m.mjs';
const M = machine(4);
const rec = (xs) => xs.slice(1).reduce((s, x) => M.add(s, x), xs[0]);
const tree = (xs, B) => { let w = xs.map((x) => M.v(x)); while (w.length > 1) { const u = []; for (let i = 0; i < w.length; i += B) u.push(rec(w.slice(i, i + B))); w = u; } return w[0]; };
const stack = (xs) => { const w = []; xs.forEach((x, i) => { let t = M.v(x), c = i + 1; while (c % 2 === 0) { t = M.add(w.pop(), t); c /= 2; } w.push(t); }); let s = w.pop(); while (w.length) s = M.add(w.pop(), s); return s; };
const adv = (B, n = 1024, big = 1000, small = 0.499, dust = 1e-10) => Array.from({ length: n }, (_, i) => {
  if (i === 0) return big; let p = 1; while (p * B <= n) { if (i % p === 0 && Math.floor(i / p) % B !== 0 && Math.floor(i / (p * B)) === 0) return small; p *= B; } return dust; });
const E = (xs, r) => { const t = xs.reduce((a, b) => a + b, 0); return Math.abs(M.n(r) - t) / t / 0.006; };
const Bs = [2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32];
console.log('deck built for B'.padEnd(18), 'stack', ...Bs.map((b) => ('B=' + b).padStart(6)));
for (const Bd of [3, 4, 5, 6, 8, 10, 12, 16, 32]) {
  const xs = adv(Bd);
  console.log(String(Bd).padEnd(18), E(xs, stack(xs)).toFixed(2).padStart(5), ...Bs.map((b) => E(xs, tree(xs, b)).toFixed(2).padStart(6)));
}
