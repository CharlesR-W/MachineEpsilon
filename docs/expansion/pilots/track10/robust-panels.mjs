// PANELS: backward error over 200 screened random matrices (n 16-32), plus the screen on the review's matrix.
import { runJob, makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
import { panels, randGeneral, growth, luReferenceError, screenStats } from './track10.mjs';
const N = Number(process.argv[2] || 200);
const rng = makeRng('robust-panels');
const res = { intended: [], 'naive: 1.6 factor (right-looking)': [], 'panels of 8, product formed first': [] };
let gmax = 0;
screenStats.panels = { drawn: 0, kept: 0, failedScreen: 0 };
for (let s = 0; s < N; s++) {
  const n = rng.int(16, 32), A = randGeneral(rng.fork('m' + s), n);
  gmax = Math.max(gmax, growth(A));
  const job = { ...panels, tests: () => [{ name: 'r', dims: { n }, inputs: { A } }] };
  for (const p of Object.keys(res)) res[p].push(runJob(job, panels.programs[p].src, {}).decks[0].error);
}
console.log('screen:', JSON.stringify(screenStats.panels));
for (const [p, a] of Object.entries(res)) { a.sort((x, y) => x - y); console.log(p.padEnd(40), 'ERROR median', a[a.length >> 1].toFixed(3), 'max', a[a.length - 1].toFixed(3), '>0.5:', a.filter((x) => x > 0.5).length); }
console.log('largest growth among accepted draws', gmax.toFixed(2));
// review round 2, finding 3: 2I, last row left of the diagonal -1.98, last column five 2s then 26 x 0.005
const n = 32, M = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 2 : 0)));
for (let j = 0; j < n - 1; j++) M[n - 1][j] = -1.98;
for (let i = 0; i < n - 1; i++) M[i][n - 1] = i < 5 ? 2 : 0.005;
const e = luReferenceError(M);
const ej = runJob({ ...panels, tests: () => [{ name: 'cx', dims: { n }, inputs: { A: M } }] }, panels.programs.intended.src, {}).decks[0].error;
console.log(`review matrix: growth ${growth(M).toFixed(2)}, reference ERROR ${e.toFixed(2)} (screen ${e > 0.5 ? 'rejects' : 'keeps'}); intended ERROR ${ej.toFixed(2)}`);
