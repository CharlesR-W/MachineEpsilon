// E5 CLAIMED AND TRUE: 7-digit conjugate directions (Chapter 6's method) on plates; the updated
// residual |r| against the true |f - A u|, per apply.
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
const { makeRng, fmt } = L;

/** Plain CG; returns arrays of updated and true relative residuals after each step. */
export function cgTrace(P, f, steps) {
  const n = f.length, ff = L.dot(f, f), nf = L.n64(f);
  let u = L.zeros(n), r = f.slice(), p = r.slice(), rr = L.dot(r, r);
  const upd = [], tru = [];
  for (let it = 0; it < steps; it++) {
    const w = P.A(p); const alpha = L.div(rr, L.dot(p, w));
    u = L.axpy(u, alpha, p); r = L.axpyNeg(r, alpha, w);
    const rn = L.dot(r, r); p = L.axpy(r, L.div(rn, rr), p); rr = rn;
    upd.push(L.n64(r) / nf); tru.push(resid64(P, f, u));
    if (rr === 0) break;
  }
  return { upd, tru };
}
const kap = {
  'uniform': null,
  'copper x4 (ch6)': (i, j) => (i >= 4 && i <= 7 && j >= 4 && j <= 7 ? 4 : 1),
  'copper x100': (i, j) => (i >= 4 && i <= 7 && j >= 4 && j <= 7 ? 100 : 1),
  'copper x10000': (i, j) => (i >= 4 && i <= 7 && j >= 4 && j <= 7 ? 1e4 : 1),
  'stripes 1/1000': (i, j) => (j % 4 === 0 ? 1000 : 1),
  'checker 1/100': (i, j) => ((Math.floor(i / 3) + Math.floor(j / 3)) % 2 ? 100 : 1),
};
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [name, kf] of Object.entries(kap)) for (const [lname, f] of [['rivet', LOADS.rivet()], ['edge', LOADS.edge()], ['random', randomLoad(makeRng('l' + name))]]) {
    const P = plate({ kappa: kf });
    const t = cgTrace(P, f, 400);
    const minU = Math.min(...t.upd), last = t.tru.slice(-50), floor = Math.min(...t.tru), plateau = Math.min(...last);
    // first step where updated <= 1e-6
    const s6 = t.upd.findIndex((x) => x <= 1e-6), s7 = t.upd.findIndex((x) => x <= 1e-7);
    const maxU = Math.max(...t.upd);
    console.log(`${name.padEnd(16)} ${lname.padEnd(6)} max|r| ${fmt(maxU, 2)}  min updated ${fmt(minU, 2)}  min true ${fmt(floor, 2)}  true over last 50 ${fmt(plateau, 2)}  updated<=1e-6 at ${s6} (true there ${s6 >= 0 ? fmt(t.tru[s6], 2) : '-'}), <=1e-7 at ${s7} (true ${s7 >= 0 ? fmt(t.tru[s7], 2) : '-'})`);
  }
}
