import * as fp from '/home/crw/Programming/MachineEpsilon/src/engine/fp.js';
import { machine, units, grid } from './m.mjs';
const M = machine(4);
const xs = grid(1, 10);
// acc: e = 1 - a*x computed at 8 digits, then read rounded to 4
const accRes = (a, x) => { M.cycles += 2; const p = fp.mul(M.v(a), x, 8); const e8 = fp.sub(fp.fromString('1', 8), p, 8); return fp.round(e8, 4); };
const lin = (a) => M.sub(0.5466, M.mul(0.04969, a));
const fac = (a, x) => M.mul(x, M.sub(2, M.mul(a, x)));
const cor = (a, x) => M.add(x, M.mul(x, M.sub(1, M.mul(a, x))));
const corAcc = (a, x) => M.add(x, M.mul(x, accRes(a, x)));
const methods = {
  'linear, 3 factor + 1 acc-corr': (a) => { let x = lin(a); for (let k = 0; k < 3; k++) x = fac(a, x); return corAcc(a, x); },
  'linear, 3 factor + 2 acc-corr': (a) => { let x = lin(a); for (let k = 0; k < 3; k++) x = fac(a, x); x = corAcc(a, x); return corAcc(a, x); },
  'linear, 4 acc-corr': (a) => { let x = lin(a); for (let k = 0; k < 4; k++) x = corAcc(a, x); return x; },
};
for (const [name, f] of Object.entries(methods)) {
  let wu = 0, au = 0, cyc = 0, n1 = 0;
  for (const a of xs) { M.cycles = 0; const x = M.n(f(a)); cyc = Math.max(cyc, M.cycles); const u = units(x, 1 / a); if (u > 0.5) n1++; if (u > wu) { wu = u; au = a; } }
  console.log(name.padEnd(32), 'max units', wu.toFixed(3), 'at', au, 'not correctly rounded:', n1, 'cycles', cyc);
}
