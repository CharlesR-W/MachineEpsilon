import { machine, units, grid } from './m.mjs';
const M = machine(4);
const xs = grid(1, 100);
const lin = (a) => M.sub(0.5466, M.mul(0.04969, a));
const fac = (a, x) => M.mul(x, M.sub(2, M.mul(a, x)));
const cor = (a, x) => M.add(x, M.mul(x, M.sub(1, M.mul(a, x))));
const recipF = (a) => { let x = lin(a); for (let k = 0; k < 4; k++) x = fac(a, x); return x; };
const recipC = (a) => { let x = lin(a); for (let k = 0; k < 4; k++) x = cor(a, x); return x; };
function guess(a) { M.cycles += 1; return M.lt(a, 10) ? M.add(1, M.mul(0.3, a)) : M.add(2.5, M.mul(0.075, a)); }
const variants = {
  'heron factor, recipF, stop not smaller': [recipF, (a, x, r) => M.mul(0.5, M.add(x, M.mul(a, r(x))))],
  'heron factor, recipC, stop not smaller': [recipC, (a, x, r) => M.mul(0.5, M.add(x, M.mul(a, r(x))))],
  'heron corr x+0.5(a r - x), recipF': [recipF, (a, x, r) => M.add(x, M.mul(0.5, M.sub(M.mul(a, r(x)), x)))],
  'heron corr x+0.5(a r - x), recipC': [recipC, (a, x, r) => M.add(x, M.mul(0.5, M.sub(M.mul(a, r(x)), x)))],
  'heron factor, exact /': [null, (a, x) => M.mul(0.5, M.add(x, M.div(a, x)))],
};
for (const [nm, [r, step]] of Object.entries(variants)) {
  for (const mode of ['notsmaller', 'fixed6']) {
    let worst = 0, aw = 0, wu = 0, maxCyc = 0;
    for (const a of xs) {
      M.cycles = 0;
      let z = step(a, guess(a), r);
      if (mode === 'notsmaller') { for (let s = 0; s < 30; s++) { const y = step(a, z, r); M.cycles += 1; if (!M.lt(y, z)) break; z = y; } }
      else { for (let s = 0; s < 5; s++) z = step(a, z, r); }
      maxCyc = Math.max(maxCyc, M.cycles);
      const t = Math.sqrt(a), e = Math.abs(M.n(z) - t) / t, u = units(M.n(z), t);
      if (e > worst) { worst = e; aw = a; } wu = Math.max(wu, u);
    }
    console.log(nm.padEnd(40), mode.padEnd(10), 'worst rel', worst.toExponential(2), 'at', String(aw).padEnd(6), 'units', wu.toFixed(2), 'cycles', maxCyc);
  }
}
