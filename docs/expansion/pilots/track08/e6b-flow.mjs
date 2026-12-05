import * as L from './lib.mjs';
import { plate, LOADS, randomLoad } from './plates.mjs';
import { cgN, mr, orthomin, gmres } from './e6-flow.mjs';
const { makeRng, fmt } = L;
const max = 800;
const flows = {
  'stream 3': { vx: 3, vy: 1.5 },
  'stream 10': { vx: 10, vy: 5 },
  'eddy 2': { flow: (i, j) => [2 * (i - 5.5) / 5.5, -2 * (j - 5.5) / 5.5] },
  'eddy 6': { flow: (i, j) => [6 * (i - 5.5) / 5.5, -6 * (j - 5.5) / 5.5] },
  'eddy 20': { flow: (i, j) => [20 * (i - 5.5) / 5.5, -20 * (j - 5.5) / 5.5] },
};
for (const tol of [1e-4, 1e-6]) for (const [name, spec] of Object.entries(flows)) for (const [lname, f] of [['rivet', LOADS.rivet()], ['edge', LOADS.edge()], ['random', randomLoad(makeRng('flow' + name))]]) {
  const P = plate(spec);
  const res = { mr: mr(P, f, tol, max), om: orthomin(P, f, tol, max), gm: gmres(P, f, tol, max), g5: gmres(P, f, tol, max, 5) };
  console.log(`tol ${tol} ${name.padEnd(9)} ${lname.padEnd(6)} ` + Object.entries(res).map(([k, r]) => `${k} ${r.applies}${r.true > tol ? '(' + fmt(r.true, 1) + ')' : ''}`).join('  ') + `   om/gm ${(res.om.applies / res.gm.applies).toFixed(2)}`);
}
