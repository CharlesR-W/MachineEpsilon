import { machine, grid } from './m.mjs';
const M = machine(4);
const xs = grid(1, 10);
const fac = (a, x) => M.mul(x, M.sub(2, M.mul(a, x)));
const cor = (a, x) => M.add(x, M.mul(x, M.sub(1, M.mul(a, x))));
for (const [nm, st, x0f] of [['factor, x0=0.1', fac, () => M.v(0.1)], ['factor, linear', fac, (a) => M.sub(0.5466, M.mul(0.04969, a))], ['corr, x0=0.1', cor, () => M.v(0.1)], ['corr, linear', cor, (a) => M.sub(0.5466, M.mul(0.04969, a))]]) {
  let never = 0, cyc = {}, ex = [];
  for (const a of xs) {
    let x = x0f(a); const seen = new Map(); let k = 0;
    while (k < 100) { const key = M.n(x); if (seen.has(key)) break; seen.set(key, k); const y = st(a, x); if (M.eq(y, x)) { k = -1; break; } x = y; k++; }
    if (k !== -1) { never++; const L = seen.size - seen.get(M.n(x)); cyc[L] = (cyc[L] || 0) + 1; if (ex.length < 4) ex.push(a); }
  }
  console.log(nm.padEnd(16), 'never settles on', never, 'of', xs.length, 'cycle lengths', JSON.stringify(cyc), 'e.g.', ex.join(', '));
}
