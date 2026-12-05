// E5c: plain floor (true residual when the updated one first says 1e-9) against the floor of
// check-and-restart (min true residual over 1200 applies with tol 1e-9) on candidate plates.
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
import { cg } from './e5b-replace.mjs';
const { makeRng, fmt } = L;
const plates = {
  'stripes 1/100': (i, j) => (j % 4 === 0 ? 100 : 1),
  'stripes 1/1000': (i, j) => (j % 4 === 0 ? 1000 : 1),
  'stripes 1/10000': (i, j) => (j % 4 === 0 ? 1e4 : 1),
  'bars 1/1000': (i, j) => (i % 3 === 1 ? 1000 : 1),
  'checker 1/1000': (i, j) => ((Math.floor(i / 3) + Math.floor(j / 3)) % 2 ? 1000 : 1),
  'ring 1/1000': (i, j) => { const r = Math.hypot(i - 5.5, j - 5.5); return r > 3 && r < 4.6 ? 1000 : 1; },
};
for (const [name, kf] of Object.entries(plates)) for (const [lname, f] of [['rivet', LOADS.rivet()], ['edge', LOADS.edge()], ['plates', LOADS.plates()], ['random', randomLoad(makeRng('f' + name))]]) {
  const P = plate({ kappa: kf });
  const pl = cg(P, f, 1e-9, 'plain', 1200);
  // check-and-restart floor: run with small tol and record min true residual along restarts
  let best = Infinity; for (const t of [1e-6, 5e-7, 2e-7, 1e-7]) { const r = cg(P, f, t, 'check', 1200); best = Math.min(best, r.true); }
  const c3 = cg(P, f, 2e-6, 'check', 1200);
  console.log(`${name.padEnd(16)} ${lname.padEnd(6)} plain floor ${fmt(pl.true, 2)} (${pl.applies} applies)  check floor ${fmt(best, 2)}  check to 2e-6: ${fmt(c3.true, 2)} in ${c3.applies}`);
}
