// E6e: ONE-WAY FLOW named decks: full GMRES aiming at 0.4·tol: applies, true/tol (ERROR), its own
// residual estimate at the end, and an estimate of the cycles (applies 9 per cell; vector work).
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
import { gmresCycle } from './e6-flow.mjs';
const { makeRng, fmt } = L;
const eddy = (c) => ({ flow: (i, j) => [c * (i - 5.5) / 5.5, -c * (j - 5.5) / 5.5] });
const decks = [['stream 3, edge', { vx: 3, vy: 1.5 }, LOADS.edge()], ['eddy 2, random', eddy(2), randomLoad(makeRng('fc eddy 2'))], ['eddy 4, rivet', eddy(4), LOADS.rivet()], ['eddy 4, edge', eddy(4), LOADS.edge()], ['eddy 6, rivet', eddy(6), LOADS.rivet()], ['eddy 6, corners', eddy(6), LOADS.corners()]];
let total = 0;
for (const [name, spec, f] of decks) {
  const P = plate(spec), n = 144, nf = L.norm(f);
  const c = gmresCycle(P, f, null, 100, 0.4e-4, nf);
  const k = c.steps, cyc = k * 1296 + 2 * n * k * (k + 1) + 12 * n * k + 2 * n * k;   // applies + MGS + norms/divisions + update
  total += cyc;
  console.log(`${name.padEnd(16)} applies ${c.applies}  true/tol ${fmt(resid64(P, f, c.u) / 1e-4, 2)}  own estimate/|f| ${fmt(c.est / nf, 2)}  ~cycles ${Math.round(cyc / 1000)}k`);
}
console.log('total ~cycles', Math.round(total / 1000) + 'k');
