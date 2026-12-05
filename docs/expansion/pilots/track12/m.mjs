// Helper: a p-digit decimal machine on top of the game's fp.js, with a cycle counter.
import * as fp from '/home/crw/Programming/MachineEpsilon/src/engine/fp.js';
export function machine(P = 4) {
  const M = { P, cycles: 0 };
  M.v = (x) => (x instanceof fp.Real ? x : fp.fromString(typeof x === 'string' ? x : String(x), P));
  M.n = (a) => fp.toNumber(a);
  M.add = (a, b) => { M.cycles += 1; return fp.add(M.v(a), M.v(b), P); };
  M.sub = (a, b) => { M.cycles += 1; return fp.sub(M.v(a), M.v(b), P); };
  M.mul = (a, b) => { M.cycles += 1; return fp.mul(M.v(a), M.v(b), P); };
  M.div = (a, b) => { M.cycles += 4; return fp.div(M.v(a), M.v(b), P); };
  M.sqrt = (a) => { M.cycles += 8; return fp.sqrt(M.v(a), P); };
  M.cmp = (a, b) => { M.cycles += 1; return fp.cmp(M.v(a), M.v(b)); };   // -1,0,1
  M.lt = (a, b) => M.cmp(a, b) < 0;
  M.le = (a, b) => M.cmp(a, b) <= 0;
  M.eq = (a, b) => fp.cmp(M.v(a), M.v(b)) === 0; // charged by caller if needed
  M.neg = (a) => fp.neg(M.v(a));
  M.abs = (a) => fp.abs(M.v(a));
  return M;
}
// units in the p-th significant digit of exact value t
export const unitP = (t, P = 4) => 10 ** (Math.floor(Math.log10(Math.abs(t))) - (P - 1));
export const units = (got, t, P = 4) => Math.abs(got - t) / unitP(t, P);
// all p-digit numbers in [lo, hi)
export function grid(lo, hi, P = 4) {
  const out = [];
  let e = Math.floor(Math.log10(lo));
  let m = Math.round(lo / 10 ** (e - P + 1));
  for (;;) {
    if (m >= 10 ** P) { m = 10 ** (P - 1); e++; }
    const x = Number(`${m}e${e - P + 1}`);
    if (x >= hi) break;
    out.push(x); m++;
  }
  return out;
}
