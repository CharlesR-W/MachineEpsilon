import { machine, units, grid } from './m.mjs';
const M = machine(4);
const xs = [...grid(0.9, 1), ...grid(1, 1.1), 1.1];
const methods = {
  'tangent 2 - a': (a) => M.sub(2, a),
  '1 + t + t^2 (Horner)': (a) => { const t = M.sub(1, a); return M.add(1, M.mul(t, M.add(1, t))); },
  '1 + t(1 + t(1 + t))': (a) => { const t = M.sub(1, a); return M.add(1, M.mul(t, M.add(1, M.mul(t, M.add(1, t))))); },
  '4 terms Horner': (a) => { const t = M.sub(1, a); return M.add(1, M.mul(t, M.add(1, M.mul(t, M.add(1, M.mul(t, M.add(1, t))))))); },
  '(1+t)(1+t^2)': (a) => { const t = M.sub(1, a); return M.mul(M.add(1, t), M.add(1, M.mul(t, t))); },
  'sum of powers loop, 4 terms': (a) => { const t = M.sub(1, a); let s = M.v(1), p = M.v(1); for (let k = 1; k <= 3; k++) { p = M.mul(p, t); s = M.add(s, p); } return s; },
  'sum of powers loop, 5 terms': (a) => { const t = M.sub(1, a); let s = M.v(1), p = M.v(1); for (let k = 1; k <= 4; k++) { p = M.mul(p, t); s = M.add(s, p); } return s; },
  'two Newton from x0 = 2-a': (a) => { let x = M.sub(2, a); x = M.mul(x, M.sub(2, M.mul(a, x))); return x; },
};
for (const [name, f] of Object.entries(methods)) {
  let worst = 0, wa = 0, cyc = 0;
  for (const a of xs) { M.cycles = 0; const x = M.n(f(a)); cyc = Math.max(cyc, M.cycles); const u = units(x, 1 / a); if (u > worst) { worst = u; wa = a; } }
  console.log(name.padEnd(30), 'worst', worst.toFixed(3), 'units at a =', wa, ' cycles', cyc);
}
