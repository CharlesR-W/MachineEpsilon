// ONE SWEEP robustness over 200 screened random decks (round 3 contract), plus the screen's verdict
// on the review's normalisation counterexample.
import { runJob, makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
import { oneSweep, screenedConditioned, sweepReferenceError, screenStats } from './track10.mjs';
const N = Number(process.argv[2] || 200);
const rng = makeRng('robust-sweep');
const progs = oneSweep.programs;
const pick = ['intended', 'naive: 4.3 by columns', 'classical once, by rows', 'twice, by columns', 'classical twice, fused sweeps'];
const stats = Object.fromEntries(pick.map((p) => [p, []]));
screenStats.sweep = { drawn: 0, kept: 0, failedScreen: 0 };
for (let s = 0; s < N; s++) {
  const n = rng.int(96, 128), k = rng.int(8, 16), kappa = 10 ** rng.uniform(0, 3);
  const A = screenedConditioned(rng.fork('m' + s), n, k, kappa);
  const job = { ...oneSweep, tests: () => [{ name: 'r', dims: { n, k }, inputs: {}, A }] };
  for (const p of pick) stats[p].push({ kappa, err: runJob(job, progs[p].src, {}).decks[0].error });
}
console.log('screen:', JSON.stringify(screenStats.sweep));
for (const p of pick) {
  console.log(p);
  for (const [lo, hi] of [[1, 30], [30, 100], [100, 300], [300, 1001]]) {
    const b = stats[p].filter((x) => x.kappa >= lo && x.kappa < hi).map((x) => x.err).sort((x, y) => x - y);
    if (b.length) console.log(`  kappa ${lo}-${hi} count ${b.length} ERROR min ${b[0].toFixed(2)} median ${b[b.length >> 1].toFixed(2)} max ${b[b.length - 1].toFixed(2)} >1: ${b.filter((x) => x > 1).length} >=3: ${b.filter((x) => x >= 3).length}`);
  }
}
// review round 2, finding 2: x = (3.17, 0.069 x 127), y = 10 (e2 - e3)/sqrt 2, rounded to 4 digits
const rp = (x) => Number(x.toPrecision(4));
const cx = Array.from({ length: 128 }, (_, r) => [rp(r === 0 ? 3.17 : 0.069), rp(r === 1 ? 10 / Math.SQRT2 : r === 2 ? -10 / Math.SQRT2 : 0)]);
const e = sweepReferenceError(cx);
const ej = runJob({ ...oneSweep, tests: () => [{ name: 'cx', dims: { n: 128, k: 2 }, inputs: {}, A: cx }] }, progs.intended.src, {}).decks[0].error;
console.log(`review counterexample: reference ERROR ${e.toFixed(2)} (screen ${e > 0.5 ? 'rejects' : 'keeps'}); intended on the engine ERROR ${ej.toFixed(2)}`);
