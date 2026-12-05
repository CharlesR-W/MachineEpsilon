// E6d: ONE-WAY FLOW / SHORT MEMORY calibration at tol 1e-4 (true), methods aiming at 0.4·tol.
// gcr(m): smallest residual over the last m directions kept with their A-images (2m+2 vectors).
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
import { cgN, mr, gmres } from './e6-flow.mjs';
const { makeRng, fmt } = L;
export function gcr(P, f, tol, max, m) {
  const n = f.length, lim = L.mul(L.mul(tol, tol), L.dot(f, f));
  let u = L.zeros(n), r = f.slice(), a = 0; const ps = [], qs = [];
  while (a < max && L.dot(r, r) > lim) {
    let p = r.slice(), q = P.A(p); a++;
    for (let i = 0; i < ps.length; i++) { const bt = L.div(L.dot(q, qs[i]), L.dot(qs[i], qs[i])); p = L.axpyNeg(p, bt, ps[i]); q = L.axpyNeg(q, bt, qs[i]); }
    const t = L.div(L.dot(r, q), L.dot(q, q)); u = L.axpy(u, t, p); r = L.axpyNeg(r, t, q);
    ps.push(p); qs.push(q); if (ps.length > m) { ps.shift(); qs.shift(); }
  }
  return { applies: a, true: resid64(P, f, u) };
}
const eddy = (c) => ({ flow: (i, j) => [c * (i - 5.5) / 5.5, -c * (j - 5.5) / 5.5] });
const flows = { 'stream 3': { vx: 3, vy: 1.5 }, 'eddy 2': eddy(2), 'eddy 3': eddy(3), 'eddy 4': eddy(4), 'eddy 6': eddy(6) };
const T = 0.4e-4, max = 400;
if (process.argv[1].endsWith('e6d-flow-cal.mjs'))
for (const [name, spec] of Object.entries(flows)) for (const [lname, f] of [['rivet', LOADS.rivet()], ['edge', LOADS.edge()], ['corners', LOADS.corners()], ['random', randomLoad(makeRng('fc' + name))]]) {
  const P = plate(spec);
  const res = { cg: cgN(P, f, T, max), mr: mr(P, f, T, max), gcr1: gcr(P, f, T, max, 1), gcr2: gcr(P, f, T, max, 2), gm: gmres(P, f, T, max), gm20: gmres(P, f, T, max, 20), gm5: gmres(P, f, T, max, 5) };
  console.log(`${name.padEnd(8)} ${lname.padEnd(7)} ` + Object.entries(res).map(([k, r]) => `${k} ${r.applies}${r.true > 1e-4 ? '(' + fmt(r.true / 1e-4, 1) + 'x)' : ''}`).join('  '));
}
