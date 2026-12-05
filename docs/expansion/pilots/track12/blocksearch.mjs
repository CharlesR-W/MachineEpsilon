import { machine, grid } from './m.mjs';
const M = machine(4);
const rec = (xs) => xs.reduce((s, x) => M.add(s, x), M.v(0));
const blocks = (xs, B) => { const out = []; for (let i = 0; i < xs.length; i += B) out.push(rec(xs.slice(i, i + B))); return out; };
const two = (xs, B) => rec(blocks(xs, B));
const three = (xs, B) => rec(blocks(blocks(xs, B), B));
const pair = (xs) => { let w = xs; while (w.length > 1) { const u = []; for (let i = 0; i + 1 < w.length; i += 2) u.push(M.add(w[i], w[i + 1])); if (w.length % 2) u.push(w.at(-1)); w = u; } return w[0]; };
const n = 1024; let best = [];
for (const v of grid(0.1, 1).filter((_, i) => i % 3 === 0)) {
  const xs = Array(n).fill(M.v(v)); const ex = v * n;
  const e = (r) => Math.abs(M.n(r) - ex) / ex;
  best.push({ v, two32: e(two(xs, 32)), two16: e(two(xs, 16)), three8: e(three(xs, 8)), three10: e(three(xs, 10)), pair: e(pair(xs)), naive: e(rec(xs)) });
}
best.sort((a, b) => b.two32 - a.two32);
for (const b of best.slice(0, 6)) console.log(JSON.stringify(Object.fromEntries(Object.entries(b).map(([k, x]) => [k, k === 'v' ? x : (x / 0.006).toFixed(2)]))));
best.sort((a, b) => b.three8 - a.three8); console.log('worst for three8:', JSON.stringify(Object.fromEntries(Object.entries(best[0]).map(([k, x]) => [k, k === 'v' ? x : (x / 0.006).toFixed(2)]))));
best.sort((a, b) => b.pair - a.pair); console.log('worst for pair:', JSON.stringify(Object.fromEntries(Object.entries(best[0]).map(([k, x]) => [k, k === 'v' ? x : (x / 0.006).toFixed(2)]))));
