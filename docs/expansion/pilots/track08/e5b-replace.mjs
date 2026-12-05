// E5b: does recomputing the residual let the true residual go lower? Variants, all stopping when the
// residual they trust is <= tol·|f| (or after maxApplies):
//  plain    : trust the updated r
//  check    : when updated r says done, compute f - A u (1 apply); if that is not done, restart from it
//             (r = f - A u, p = r) and carry on
//  every m  : replace r by f - A u every m steps (keep p), stop on the updated r
//  each     : r = f - A u every step (2 applies per step)
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
const { makeRng, fmt } = L;

export function cg(P, f, tol, variant, maxApplies = 2000, m = 10) {
  const n = f.length, nf2 = L.dot(f, f), lim = L.mul(L.mul(tol, tol), nf2);
  let u = L.zeros(n), r = f.slice(), p = r.slice(), rr = L.dot(r, r), applies = 0, it = 0;
  const trueR = () => { const Au = P.A(u); applies++; return L.vsub(f, Au); };
  while (applies < maxApplies) {
    if (rr <= lim) {
      if (variant !== 'check') break;
      const rt = trueR(); const rrt = L.dot(rt, rt);
      if (rrt <= lim) break;
      r = rt; p = r.slice(); rr = rrt;
      continue;
    }
    const w = P.A(p); applies++; it++;
    const alpha = L.div(rr, L.dot(p, w));
    u = L.axpy(u, alpha, p);
    if (variant === 'each' || (variant === 'every' && it % m === 0)) r = trueR(); else r = L.axpyNeg(r, alpha, w);
    const rn = L.dot(r, r); p = L.axpy(r, L.div(rn, rr), p); rr = rn;
  }
  return { applies, true: resid64(P, f, u), u };
}
export const KAPPA = {
  'uniform': null,
  'copper x4': (i, j) => (i >= 4 && i <= 7 && j >= 4 && j <= 7 ? 4 : 1),
  'copper x100': (i, j) => (i >= 4 && i <= 7 && j >= 4 && j <= 7 ? 100 : 1),
  'copper x10000': (i, j) => (i >= 4 && i <= 7 && j >= 4 && j <= 7 ? 1e4 : 1),
  'stripes 1/1000': (i, j) => (j % 4 === 0 ? 1000 : 1),
  'checker 1/100': (i, j) => ((Math.floor(i / 3) + Math.floor(j / 3)) % 2 ? 100 : 1),
};
if (import.meta.url === `file://${process.argv[1]}`) {
  const tol = Number(process.argv[2] || 1e-6);
  console.log(`tol = ${tol}: true residual reached / applies used`);
  for (const [name, kf] of Object.entries(KAPPA)) for (const [lname, f] of [['rivet', LOADS.rivet()], ['edge', LOADS.edge()], ['random', randomLoad(makeRng('l' + name))]]) {
    const P = plate({ kappa: kf });
    const out = ['plain', 'check', 'every', 'each'].map((v) => { const r = cg(P, f, tol, v, 1500); return `${v} ${fmt(r.true, 2)}/${r.applies}`; });
    console.log(`${name.padEnd(15)} ${lname.padEnd(6)} ${out.join('  ')}`);
  }
}
