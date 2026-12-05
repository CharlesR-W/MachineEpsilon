// E5d: CLAIMED AND TRUE deck calibration at tol = 1e-5 (true relative residual).
// naive: Chapter 6 conjugate directions stopping on the updated r at 0.4·tol;
// intended: same, but when r says done, compute f - A u; if that is not within 0.4·tol, restart from it.
// each: r = f - A u every step. Reports true residual and applies.
import * as L from './lib.mjs';
import { plate, LOADS, randomLoad } from './plates.mjs';
import { cg } from './e5b-replace.mjs';
const { makeRng, fmt } = L;
const T = 0.4e-5;
const plates = {
  'plain': null,
  'strips 1/100': (i, j) => (j % 4 === 0 ? 100 : 1),
  'strips 1/10000': (i, j) => (j % 4 === 0 ? 1e4 : 1),
  'strips 1/3000 rows': (i, j) => (i % 4 === 2 ? 3000 : 1),
  'checker 1/1000': (i, j) => ((Math.floor(i / 3) + Math.floor(j / 3)) % 2 ? 1000 : 1),
};
for (const [pn, kf] of Object.entries(plates)) for (const [ln, f] of [['rivet', LOADS.rivet()], ['edge', LOADS.edge()], ['plates', LOADS.plates()], ['corners', LOADS.corners()], ['random', randomLoad(makeRng('cl' + pn))]]) {
  const P = plate({ kappa: kf });
  const nv = cg(P, f, T, 'plain', 3000), it = cg(P, f, T, 'check', 3000), ea = cg(P, f, T, 'each', 3000);
  console.log(`${pn.padEnd(19)} ${ln.padEnd(7)} naive ${fmt(nv.true / 1e-5, 2)}x tol in ${nv.applies}   intended ${fmt(it.true / 1e-5, 2)}x in ${it.applies}   every-step ${fmt(ea.true / 1e-5, 2)}x in ${ea.applies}`);
}
