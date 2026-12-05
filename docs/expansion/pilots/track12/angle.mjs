import { machine, grid } from './m.mjs';
const M = machine(4);
const r4 = (x) => Number(x.toPrecision(4));
// all 4-digit x in (0, 100], plus a few negatives handled by symmetry
const xs = [...grid(0.001, 100), 100];
const kern = (r) => { // sin r, |r| <= 1.6, odd Taylor to r^11 by Horner in r^2
  const z = M.mul(r, r); let p = M.v(r4(-1 / 39916800));
  for (const c of [1 / 362880, -1 / 5040, 1 / 120, -1 / 6]) p = M.add(M.mul(p, z), r4(c));
  return M.add(r, M.mul(r, M.mul(z, p)));
};
function reduce(x, parts, mode) { // loop subtracting parts[0], count k; then subtract k*parts[i]
  let r = M.v(x), k = 0; const half = M.v(1.571);
  if (mode === 'loop') { while (M.lt(half, r)) { r = M.sub(r, parts[0]); k++; } }
  for (let i = 1; i < parts.length; i++) r = M.sub(r, M.mul(k, parts[i]));
  // r may slightly exceed pi/2 -- fine for the kernel
  return [r, k];
}
const variants = {
  'one part 3.142': [3.142],
  'two parts 3.1 + 0.04159': [3.1, 0.04159],
  'two parts 3.14 + 0.001593': [3.14, 0.001593],
  'three parts 3.1 + 0.04 + 0.001593': [3.1, 0.04, 0.001593],
  'four parts 3.1+0.04+0.0015+0.00009265': [3.1, 0.04, 0.0015, 0.00009265],
};
for (const floor of [0.01, 0.1]) {
  console.log('floor', floor);
  for (const [nm, parts] of Object.entries(variants)) {
    let worst = 0, at = 0, maxc = 0, wabs = 0;
    for (const x of xs) {
      M.cycles = 0;
      const [r, k] = reduce(x, parts, 'loop');
      let s = kern(r); if (k % 2) s = M.neg(s);
      maxc = Math.max(maxc, M.cycles);
      const t = Math.sin(x), e = Math.abs(M.n(s) - t) / Math.max(Math.abs(t), floor);
      if (e > worst) { worst = e; at = x; }
      wabs = Math.max(wabs, Math.abs(M.n(s) - t));
    }
    console.log('  ', nm.padEnd(40), 'worst mixed err', worst.toExponential(2), 'at x =', at, ' worst abs', wabs.toExponential(2), 'cycles', maxc);
  }
}
let mn = 1, amin = 0; for (const x of xs) { const s = Math.abs(Math.sin(x)); if (s < mn) { mn = s; amin = x; } } console.log('smallest |sin x| over 4-digit x in (0,100]:', mn, 'at', amin);
