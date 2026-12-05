// E5e: CLAIMED AND TRUE shipped decks: naive (trust r, stop at 0.4 tol), intended (check, restart),
// every-10 replacement keeping p, every-step recomputation, and naive aiming 100x lower (stop at 4e-8).
// tol 1e-5 on the true relative residual; applies capped at 2000.
import * as L from './lib.mjs';
import { plate, LOADS, randomLoad } from './plates.mjs';
import { cg } from './e5b-replace.mjs';
const { makeRng, fmt } = L;
const strips = (c) => ({ kappa: (i, j) => (j % 4 === 0 ? c : 1) });
const decks = [['plain plate, rivet', {}, LOADS.rivet()], ['strips 1/100, rivet', strips(100), LOADS.rivet()], ['strips 1/10000, rivet', strips(1e4), LOADS.rivet()], ['strips 1/10000, random', strips(1e4), randomLoad(makeRng('cl random'))], ['strips 1/10000, edge', strips(1e4), LOADS.edge()]];
for (const [name, spec, f] of decks) {
  const P = plate(spec), s = (r) => `${fmt(r.true / 1e-5, 2)} in ${r.applies}`;
  console.log(`${name.padEnd(24)} naive ${s(cg(P, f, 0.4e-5, 'plain'))} | intended ${s(cg(P, f, 0.4e-5, 'check'))} | every 10 ${s(cg(P, f, 0.4e-5, 'every', 2000, 10))} | every step ${s(cg(P, f, 0.4e-5, 'each'))} | naive at 4e-8 ${s(cg(P, f, 4e-8, 'plain'))}`);
}
