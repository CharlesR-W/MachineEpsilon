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
const methods = {
  'chain12, g*near1(a*g)  [factor form]': (a) => { const g = guessChain(a); return M.mul(g, near1(M.mul(a, g))); },
  'chain12, g + g*t*(1+t+t^2) [corr. form]': (a) => { const g = guessChain(a); const t = M.sub(1, M.mul(a, g)); return M.add(g, M.mul(g, M.mul(t, M.add(1, M.mul(t, M.add(1, t)))))); },
  'linear, 3 factor + 1 corr': (a) => { let x = lin(a); for (let k = 0; k < 3; k++) x = fac(a, x); return cor(a, x); },
  'linear, 4 corr': (a) => { let x = lin(a); for (let k = 0; k < 4; k++) x = cor(a, x); return x; },
  'linear, 3 factor + 2 corr': (a) => { let x = lin(a); for (let k = 0; k < 3; k++) x = fac(a, x); x = cor(a, x); return cor(a, x); },
  'x0=0.1, 7 corr': (a) => { let x = M.v(0.1); for (let k = 0; k < 7; k++) x = cor(a, x); return x; },
  'x0=0.1, 6 factor + 1 corr': (a) => { let x = M.v(0.1); for (let k = 0; k < 6; k++) x = fac(a, x); return cor(a, x); },
};
for (const [name, f] of Object.entries(methods)) {
  let worst = 0, wa = 0, cyc = 0, hist = [0, 0, 0, 0];
  for (const a of xs) { M.cycles = 0; const x = M.n(f(a)); cyc = Math.max(cyc, M.cycles); const u = units(x, 1 / a); hist[Math.min(3, Math.floor(u * 2))]++; if (u > worst) { worst = u; wa = a; } }
  console.log(name.padEnd(42), 'worst', worst.toFixed(3), 'u at a =', String(wa).padEnd(6), 'cycles', cyc, ' <=.5,<=1,<=1.5,more:', hist.join(','));
}
// examine worst case of corr form
{ const a = 2.332; let x = lin(a); const tr=[]; for (let k = 0; k < 6; k++) { x = cor(a, x); tr.push(M.n(x)); } console.log('a=2.332 corr iterates', tr.join(' '), 'true', 1/a); }
{ const a = 1.08; let x = lin(a); const tr=[]; for (let k = 0; k < 6; k++) { x = fac(a, x); tr.push(M.n(x)); } console.log('a=1.08 factor iterates', tr.join(' '), 'true', 1/a); }
