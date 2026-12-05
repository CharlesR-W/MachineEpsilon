// Exhaustive sweeps of the intended programs over every 4-digit input in each family.
import * as T from './track.mjs';
import * as P from './solutions.mjs';
import { grid } from './m.mjs';
const lib = { near: { source: P.NEAR.intended, job: T.nearOne }, recip: { source: P.RECIP.intended, job: T.noDivider }, root: { source: P.ROOT.intended, job: T.root } };
const withDeck = (job, name, values) => ({ ...job, id: job.id + '-dense', tests() { return [{ name, values, inputs: job.tests()[0].inputs, cycleCap: 1e10 }]; }, limits: { stepsPerTest: 1e9 } });
const both = (lo, hi) => { const g = [...grid(lo, hi), hi]; return [...g.map((x) => [x]), ...g.map((x) => [-x]), [0]]; };
const cases = [
  ['ROOT, every 4-digit a in [1,100)', T.root, 'root', P.ROOT, grid(1, 100).map((a) => [a])],
  ['ROOT, every mantissa at 1e250 and 1e-250 (step 0.01)', T.root, 'root', P.ROOT, [...grid(1, 100).filter((_, i) => i % 10 === 0).map((m) => [m * 1e250]), ...grid(1, 100).filter((_, i) => i % 10 === 0).map((m) => [m * 1e-250])]],
  ['GROWTH, every 4-digit x in [-10,10]', T.growth, 'grow', P.GROWTH, both(0.001, 10)],
  ['TEN TO THE K, every 4-digit x in [-100,100]', T.tenK, 'expo', P.TENK, both(0.001, 100)],
  ['ANGLE, every 4-digit x in [-100,100]', T.angle, 'sine', P.ANGLE, both(0.001, 100)],
];
const only = process.argv[2];
for (const [title, job, rn, sols, values] of cases) {
  if (only && !title.includes(only)) continue;
  for (const nm of (process.argv[3] ? process.argv[3].split(',') : ['intended'])) {
    const t0 = Date.now();
    const r = T.runIt(withDeck(job, title, values), { [rn]: sols[nm] }, lib);
    const d = r.decks[0];
    console.log(`${title} (${values.length} values) — ${nm}: ${d.ok ? 'pass' : 'FAIL'} ERROR ${d.error.toFixed(3)}; ${d.message || d.fault?.message} [${((Date.now() - t0) / 1000).toFixed(1)} s]`);
  }
}
