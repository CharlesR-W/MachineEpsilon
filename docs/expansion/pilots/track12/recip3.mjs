import { machine, units, grid } from './m.mjs';
const M = machine(4);
const xs = grid(1, 10);
const near1 = (b) => { const t = M.sub(1, b); return M.add(1, M.mul(t, M.add(1, M.mul(t, M.add(1, M.mul(t, M.add(1, t))))))); };
function pieces(r) { const out = []; let lo = 1; while (lo < 9.999) { const hi = Math.min(10, lo * r); const g = Number((2 / (lo + hi)).toPrecision(4)); out.push([Number(hi.toPrecision(4)), g]); lo = hi; } return out; }
const P12 = pieces(1.2222);
const guessChain = (a) => { for (let i = 0; i < P12.length; i++) { const [hi, g] = P12[i]; if (i === P12.length - 1) return M.v(g); M.cycles += 1; if (a < hi) return M.v(g); } };
const lin = (a) => M.sub(0.5466, M.mul(0.04969, a));
const fac = (a, x) => M.mul(x, M.sub(2, M.mul(a, x)));
const cor = (a, x) => M.add(x, M.mul(x, M.sub(1, M.mul(a, x))));
export const methods = {
  'chain12, g*near1(a*g)': (a) => { const g = guessChain(a); return M.mul(g, near1(M.mul(a, g))); },
  'linear, 4 factor': (a) => { let x = lin(a); for (let k = 0; k < 4; k++) x = fac(a, x); return x; },
  'linear, 5 factor': (a) => { let x = lin(a); for (let k = 0; k < 5; k++) x = fac(a, x); return x; },
  'linear, 4 corr': (a) => { let x = lin(a); for (let k = 0; k < 4; k++) x = cor(a, x); return x; },
  'x0=0.1, 7 factor': (a) => { let x = M.v(0.1); for (let k = 0; k < 7; k++) x = fac(a, x); return x; },
  'x0=0.1, 7 corr': (a) => { let x = M.v(0.1); for (let k = 0; k < 7; k++) x = cor(a, x); return x; },
  'bisection 14': (a) => { let lo = M.v(0.1), hi = M.v(1); for (let k = 0; k < 14; k++) { const m = M.mul(M.add(lo, hi), 0.5); if (M.lt(M.mul(a, m), 1)) lo = m; else hi = m; } return M.mul(M.add(lo, hi), 0.5); },
  'correctly rounded': (a) => M.v(Number((1 / a).toPrecision(4))),
};
for (const [name, f] of Object.entries(methods)) {
  let wr = 0, wu = 0, ar = 0, au = 0, cyc = 0;
  for (const a of xs) { M.cycles = 0; const x = M.n(f(a)); cyc = Math.max(cyc, M.cycles); const r = Math.abs(x * a - 1); const u = units(x, 1 / a); if (r > wr) { wr = r; ar = a; } if (u > wu) { wu = u; au = a; } }
  console.log(name.padEnd(26), 'max rel', wr.toExponential(2), 'at', String(ar).padEnd(6), ' max units', wu.toFixed(2), 'at', String(au).padEnd(6), 'cycles', cyc);
}
