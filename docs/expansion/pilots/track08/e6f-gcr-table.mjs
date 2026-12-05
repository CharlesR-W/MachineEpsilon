// E6f: ONE-WAY FLOW, does a minimal-residual method without the staircase fit the granted table?
// GCR keeping the last m (direction, A-image) pairs: m = 50 fills the 101-field table (2 fields a step).
// Applies to reach 0.4 tol (true residual reported), quota 100, on the six named decks.
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
import { gcr } from './e6d-flow-cal.mjs';
const { makeRng, fmt } = L;
const eddy = (c) => ({ flow: (i, j) => [c * (i - 5.5) / 5.5, -c * (j - 5.5) / 5.5] });
const decks = [['stream 3, edge', { vx: 3, vy: 1.5 }, LOADS.edge()], ['eddy 2, random', eddy(2), randomLoad(makeRng('fc eddy 2'))], ['eddy 4, rivet', eddy(4), LOADS.rivet()], ['eddy 4, edge', eddy(4), LOADS.edge()], ['eddy 6, rivet', eddy(6), LOADS.rivet()], ['eddy 6, corners', eddy(6), LOADS.corners()]];
for (const [name, spec, f] of decks) {
  const P = plate(spec);
  console.log(`${name.padEnd(16)} ` + [25, 50].map((m) => { const r = gcr(P, f, 0.4e-4, 100, m); return `gcr(${m}) ${r.applies} applies, true/tol ${fmt(r.true / 1e-4, 2)}`; }).join('   '));
}
