import { machine, grid } from './m.mjs';
const M = machine(4);
const r4 = (x) => Number(x.toPrecision(4));
export const kern = (r) => { const z = M.mul(r, r); let p = M.v(r4(-1 / 39916800));
  for (const c of [1 / 362880, -1 / 5040, 1 / 120, -1 / 6]) p = M.add(M.mul(p, z), r4(c));
  return M.add(r, M.mul(r, M.mul(z, p))); };
function sinX(x, parts) {
  // k: count subtractions of 3.142 until t <= 1.571 (t is only a counter's guide)
  let t = M.v(x), k = 0; while (M.lt(1.571, t)) { t = M.sub(t, 3.142); k++; }
  let r = M.v(x);
  if (parts.length === 1) r = t; // single constant: use the loop's own remainder
  else for (const p of parts) r = M.sub(r, M.mul(k, p));
  let s = kern(r); if (k % 2) s = M.neg(s); return s;
}
const variants = {
  'one part 3.142 (loop remainder)': [3.142],
  'k*3.142': [3.142, 0],
  'two: 3.14 + 0.001593': [3.14, 0.001593],
  'two: 3.1 + 0.04159': [3.1, 0.04159],
  'three: 3.1 + 0.04 + 0.001593': [3.1, 0.04, 0.001593],
  'three: 3.14 + 0.0015 + 0.00009265': [3.14, 0.0015, 0.00009265],
  'four: 3.1+0.04+0.0015+0.00009265': [3.1, 0.04, 0.0015, 0.00009265],
};
for (const [lo, hi] of [[0.001, 100], [100, 1000]]) {
  const xs = grid(lo, hi);
  console.log(`x in [${lo}, ${hi})  (${xs.length} values)`);
  for (const [nm, parts] of Object.entries(variants)) {
    let w1 = 0, a1 = 0, w2 = 0, maxc = 0;
    for (const x of xs) { M.cycles = 0; const s = M.n(sinX(x, parts)); maxc = Math.max(maxc, M.cycles); const t = Math.sin(x);
      const e1 = Math.abs(s - t) / Math.max(Math.abs(t), 0.01); if (e1 > w1) { w1 = e1; a1 = x; } w2 = Math.max(w2, Math.abs(s - t) / Math.max(Math.abs(t), 0.1)); }
    console.log('  ', nm.padEnd(36), 'floor .01:', w1.toExponential(2), 'at', String(a1).padEnd(7), ' floor .1:', w2.toExponential(2), ' cycles', maxc);
  }
}
