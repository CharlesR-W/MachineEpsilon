import { machine, units, grid } from './m.mjs';
const M = machine(4);
const xs = grid(1, 10);
const near1 = (b) => { const t = M.sub(1, b); return M.add(1, M.mul(t, M.add(1, M.mul(t, M.add(1, M.mul(t, M.add(1, t))))))); };
const near1_3 = (b) => { const t = M.sub(1, b); return M.add(1, M.mul(t, M.add(1, M.mul(t, M.add(1, t))))); };
// piecewise constant guesses g with |1 - a g| <= 0.1 : boundaries geometric ratio 1.2222
function pieces(r) { const out = []; let lo = 1; while (lo < 10) { const hi = Math.min(10, lo * r); const g = Number((2 / (lo + hi)).toPrecision(4)); out.push([hi, g]); lo = hi; } return out; }
const P12 = pieces(1.2222);
const guessChain = (a) => { for (const [hi, g] of P12) { M.cycles += 1; if (M.n(a) < hi || hi >= 9.99) return M.v(g); } };
const methods = {
  'newton x(2-ax), linear guess, 4 steps': (a) => { let x = M.sub(0.5466, M.mul(0.04969, a)); for (let k = 0; k < 4; k++) x = M.mul(x, M.sub(2, M.mul(a, x))); return x; },
  'newton x(2-ax), linear guess, 5 steps': (a) => { let x = M.sub(0.5466, M.mul(0.04969, a)); for (let k = 0; k < 5; k++) x = M.mul(x, M.sub(2, M.mul(a, x))); return x; },
  'newton x+x(1-ax), linear guess, 4 steps': (a) => { let x = M.sub(0.5466, M.mul(0.04969, a)); for (let k = 0; k < 4; k++) x = M.add(x, M.mul(x, M.sub(1, M.mul(a, x)))); return x; },
  'newton x+x(1-ax), linear guess, 5 steps': (a) => { let x = M.sub(0.5466, M.mul(0.04969, a)); for (let k = 0; k < 5; k++) x = M.add(x, M.mul(x, M.sub(1, M.mul(a, x)))); return x; },
  '12-piece chain, then g*near1(a*g)': (a) => { const g = guessChain(a); return M.mul(g, near1(M.mul(a, g))); },
  '12-piece chain, then g*near1_3(a*g)': (a) => { const g = guessChain(a); return M.mul(g, near1_3(M.mul(a, g))); },
  'guess 0.1, newton until stop (12 steps)': (a) => { let x = M.v(0.1); for (let k = 0; k < 12; k++) x = M.mul(x, M.sub(2, M.mul(a, x))); return x; },
  'bisection 14 steps on [0.1,1]': (a) => { let lo = M.v(0.1), hi = M.v(1); for (let k = 0; k < 14; k++) { const m = M.mul(M.add(lo, hi), 0.5); if (M.lt(M.mul(a, m), 1)) lo = m; else hi = m; } return M.mul(M.add(lo, hi), 0.5); },
};
for (const [name, f] of Object.entries(methods)) {
  let worst = 0, wa = 0, cyc = 0, hist = [0, 0, 0, 0];
  for (const a of xs) { M.cycles = 0; const x = M.n(f(a)); cyc = Math.max(cyc, M.cycles); const u = units(x, 1 / a); hist[Math.min(3, Math.floor(u * 2))]++; if (u > worst) { worst = u; wa = a; } }
  console.log(name.padEnd(42), 'worst', worst.toFixed(3), 'u at a =', String(wa).padEnd(6), 'cycles', cyc, ' <=.5,<=1,<=1.5,more:', hist.join(','));
}
console.log('pieces', P12.length, P12.map(p=>p.join(':')).join(' '));
