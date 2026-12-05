import { machine, units, grid } from './m.mjs';
const M = machine(4);
// series with term recurrence t = t*x/k (exact rounded division), stop when t < 1e-4 * s (relative)
function seriesDiv(x) { let s = M.v(1), t = M.v(1); for (let k = 1; k < 200; k++) { t = M.div(M.mul(t, x), k); const s2 = M.add(s, t); if (M.eq(s2, s) && k > Math.abs(M.n(x))) break; s = s2; } return s; }
// series with literal reciprocals 1/k rounded to 4 digits
function seriesLit(x) { let s = M.v(1), t = M.v(1); for (let k = 1; k < 200; k++) { t = M.mul(M.mul(t, x), Number((1 / k).toPrecision(4))); const s2 = M.add(s, t); if (M.eq(s2, s) && k > Math.abs(M.n(x))) break; s = s2; } return s; }
const xs = []; for (let x = -10; x <= 10.0001; x += 0.01) xs.push(Number(x.toPrecision(4)));
for (const [nm, f] of [['series t*x/k', seriesDiv], ['series t*x*lit(1/k)', seriesLit]]) {
  let wpos = 0, apos = 0, wneg = 0, aneg = 0, maxc = 0;
  const neg = [];
  for (const x of xs) { M.cycles = 0; const y = M.n(f(M.v(x))); maxc = Math.max(maxc, M.cycles); const e = Math.abs(y - Math.exp(x)) / Math.exp(x);
    if (x >= 0 && e > wpos) { wpos = e; apos = x; } if (x < 0 && e > wneg) { wneg = e; aneg = x; }
    if ([-1, -2, -3, -4, -5, -6, -8, -10].includes(x)) neg.push(`${x}:${y.toPrecision(4)} (true ${Math.exp(x).toPrecision(4)})`); }
  console.log(nm, 'x>=0 worst rel', wpos.toExponential(2), 'at', apos, '; x<0 worst rel', wneg.toExponential(2), 'at', aneg, 'max cycles', maxc);
  console.log('   ', neg.join('  '));
  // where does the negative side first exceed 0.5% ?
  let first = null; for (const x of xs.filter(x=>x<0).reverse()) { M.cycles=0; const e = Math.abs(M.n(f(M.v(x))) - Math.exp(x)) / Math.exp(x); if (e > 5e-3) { first = x; break; } }
  console.log('    first x<0 (from 0 downward) with error > 0.5%:', first);
}
