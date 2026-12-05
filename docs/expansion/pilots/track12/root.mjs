import { machine, units, grid } from './m.mjs';
const M = machine(4);
const xs = grid(1, 100);
const lin = (a) => M.sub(0.5466, M.mul(0.04969, a));
const fac = (a, x) => M.mul(x, M.sub(2, M.mul(a, x)));
const recip = (a) => { let x = lin(a); for (let k = 0; k < 4; k++) x = fac(a, x); return x; };
const heronDiv = (a, x) => M.mul(0.5, M.add(x, M.div(a, x)));
const heronRec = (a, x) => M.mul(0.5, M.add(x, M.mul(a, recip(x))));
function guess(a) { M.cycles += 1; return M.lt(a, 10) ? M.add(1, M.mul(0.3, a)) : M.add(2.5, M.mul(0.075, a)); } // stays in [1,10)
for (const [nm, step] of [['exact division', heronDiv], ['own recip', heronRec]]) {
  let cyc2 = 0, longer = 0, never = 0, examples = [];
  let worstFixed = 0, worstStopNotSmaller = 0, aw = 0, maxSteps = 0, maxCyc = 0;
  for (const a of xs) {
    // naive: loop while x changes, cap 50
    let x = guess(a), seen = [M.n(x)], k = 0, stopped = false;
    for (k = 0; k < 50; k++) { const y = step(a, x); if (M.eq(y, x)) { stopped = true; break; } x = y; seen.push(M.n(x)); }
    if (!stopped) { never++; if (examples.length < 6) examples.push(a + ': ' + seen.slice(-4).join(' ')); }
    // stop when not smaller (after first step)
    M.cycles = 0;
    let z = step(a, guess(a)), s = 1;
    for (;;) { const y = step(a, z); s++; M.cycles += 1; if (!M.lt(y, z)) break; z = y; }
    maxSteps = Math.max(maxSteps, s); maxCyc = Math.max(maxCyc, M.cycles);
    const u = Math.abs(M.n(z) - Math.sqrt(a)) / Math.sqrt(a);
    if (u > worstStopNotSmaller) { worstStopNotSmaller = u; aw = a; }
  }
  console.log(nm, ': naive "until unchanged" never stops on', never, 'of', xs.length, 'inputs; e.g.', examples.join(' | '));
  console.log('   stop-when-not-smaller: worst rel err', worstStopNotSmaller.toExponential(2), 'at', aw, 'max Heron steps', maxSteps, 'max cycles', maxCyc);
}
