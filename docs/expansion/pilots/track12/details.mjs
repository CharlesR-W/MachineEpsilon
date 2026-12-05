import * as T from './track.mjs';
import * as P from './solutions.mjs';
import { machine, grid } from './m.mjs';
import { runJob } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
const lib = { near: { source: P.NEAR.intended, job: T.nearOne }, recip: { source: P.RECIP.intended, job: T.noDivider } };
const one = (job, rn, src, vals) => { const j = { ...job, tests() { return vals.map((v) => ({ name: 'v' + v, values: [[v]], inputs: job.tests()[0].inputs, cycleCap: 1e7 })); }, check(t, m, i) { return { error: 0, message: String(i.result[0].y) }; } };
  return runJob(j, { [rn]: src }, { library: lib }).decks.map((d) => `${d.name.slice(1)} -> ${d.fault ? d.fault.kind : d.message}`).join(', '); };
console.log('GROWTH naive:', one(T.growth, 'grow', P.GROWTH.naive, [-1, -2, -5, -10]));
console.log('TENK GROWTH-accepted:', one(T.tenK, 'expo', P.TENK.naive, [20, 30, 40, 60, 100, -100]), ' exact e^30', Math.exp(30).toPrecision(4), 'e^40', Math.exp(40).toPrecision(4), 'e^60', Math.exp(60).toPrecision(4));
console.log('TENK one constant:', one(T.tenK, 'expo', P.TENK['one constant, times k'], [100, -100, 50]), ' exact', Math.exp(100).toPrecision(4), Math.exp(-100).toPrecision(4), Math.exp(50).toPrecision(4));
console.log('ANGLE two-part:', one(T.angle, 'sine', P.ANGLE['two parts, as in TEN TO THE K'], [81.68, 78.54, 50]), ' exact', Math.sin(81.68).toPrecision(4), Math.sin(78.54).toPrecision(4));
console.log('ANGLE three-part:', one(T.angle, 'sine', P.ANGLE.intended, [81.68, 78.54]));
console.log('ANGLE one-part:', one(T.angle, 'sine', P.ANGLE['one constant 3.142'], [81.68, 97.39, 50]), ' exact sin 97.39', Math.sin(97.39).toPrecision(4), 'sin 50', Math.sin(50).toPrecision(4));
console.log('ANGLE naive:', one(T.angle, 'sine', P.ANGLE.naive, [3, 10, 50]), ' exact', Math.sin(3).toPrecision(4), Math.sin(10).toPrecision(4));
console.log('NO DIVIDER x0=1 until unchanged at a=3:', one(T.noDivider, 'recip', 'x = 1.0\nfor k = 1 to 6\n  x = x * (2.0 - a * x)\n', [3]));
// ROOT flicker count with the designed guess, Heron with own recip, "until unchanged"
const M = machine(4);
const lin = (a) => M.sub(0.5466, M.mul(0.04969, a)); const recip = (a) => { let x = lin(a); for (let k = 0; k < 4; k++) x = M.mul(x, M.sub(2, M.mul(a, x))); return x; };
let never = 0; const ex = [];
for (const b of grid(1, 100)) { let x = b < 10 ? M.add(1.5, M.mul(0.1667, b)) : M.add(5, M.mul(0.05, b)); const seen = new Set(); let stop = false;
  for (let k = 0; k < 60; k++) { const y = M.mul(0.5, M.add(x, M.mul(b, recip(x)))); if (M.eq(y, x)) { stop = true; break; } if (seen.has(M.n(y))) break; seen.add(M.n(y)); x = y; }
  if (!stop) { never++; if (ex.length < 3) ex.push(b); } }
console.log('ROOT Heron+recip until unchanged: never settles on', never, 'of 18000; e.g.', ex.join(', '));
// tape at the flicker example
{ const b = ex[0]; let x = b < 10 ? M.add(1.5, M.mul(0.1667, b)) : M.add(5, M.mul(0.05, b)); const tr = []; for (let k = 0; k < 7; k++) { x = M.mul(0.5, M.add(x, M.mul(b, recip(x)))); tr.push(M.n(x)); } console.log('  iterates for', b, ':', tr.join(' ')); }
// NO DIVIDER flicker at 2.167
{ const a = 2.167; let x = M.v(0.1); const tr = []; for (let k = 0; k < 10; k++) { x = M.mul(x, M.sub(2, M.mul(a, x))); tr.push(M.n(x)); } console.log('NO DIVIDER from 0.1 at a = 2.167:', tr.join(' '), 'exact', (1 / a).toPrecision(5)); }
// NEAR ONE naive at ends
console.log('NEAR ONE tangent: a=1.1 ->', (2 - 1.1).toFixed(4), 'exact', (1 / 1.1).toPrecision(5), '; a=0.9 ->', 1.1, 'exact', (1 / 0.9).toPrecision(5));
