// Larger sizes for PANELS and ONE SWEEP, to weaken the snake controls (a snake saves at most 32 lines per pass).
import { pilot } from './harness.mjs';
import * as T from './track10.mjs';
import { makeRng, ref } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
const cfg = { W: 8, S: 32, M: 100 };
const which = process.argv[2];
const rp = (x) => Number(Number(x).toPrecision(4));
const randMat = (rng, m, n) => Array.from({ length: m }, () => Array.from({ length: n }, () => rp(Math.round(rng.uniform(-9.999, 9.999) * 1000) / 1000)));
function show(J, progs, capOf) {
  const dims = Object.fromEntries(J.tests().map((t) => [t.name, t]));
  for (const [label, src] of Object.entries(progs)) {
    const r = pilot(J, src, cfg);
    console.log(label.padEnd(52), r.decks.map((d) => `${d.name}:${(d.total / capOf(dims[d.name]) * 100).toFixed(0)}%${d.ok ? '' : '(wrong ' + (Number.isFinite(d.error) ? d.error.toFixed(1) : d.error) + ')'}[${d.misses}]`).join('  '));
  }
}
if (which === 'panels') {
  const N = (process.argv[3] || '48').split(',').map(Number);
  const rng = makeRng('p48');
  const DECKS = N.map((n) => { for (;;) { const A = randMat(rng, n, n); if (ref.cond1(A) < 1e4) return { name: 'n=' + n, dims: { n }, inputs: { A } }; } });
  const J = { ...T.panels, tests: () => DECKS };
  const lines = (n) => n * Math.ceil(n / 8) + Math.ceil(n / 8);
  const P = T.panels.programs;
  const tiled = (b, cw) => P.intended.src.drumfactor.replace(/kb \+ 7/g, `kb + ${b - 1}`).replace(/kb = kb \+ 8/, `kb = kb + ${b}`)
    .replace(`    for k = kb to ke
      for i = k+1 to ke
        A[i,ke+1:n] -= A[i,k] * A[k,ke+1:n]
    for i = ke+1 to n
      for k = kb to ke
        A[i,ke+1:n] -= A[i,k] * A[k,ke+1:n]`, `    for k = kb to ke
      for i = k+1 to ke
        A[i,ke+1:n] -= A[i,k] * A[k,ke+1:n]
    jb = ke+1
    while jb <= n
      je = min(jb + ${cw - 1}, n)
      for i = ke+1 to n
        for k = kb to ke
          A[i,jb:je] -= A[i,k] * A[k,jb:je]
      jb = jb + ${cw}`);
  const progs = {
    'intended (panels of 8)': P.intended.src,
    'panels of 4': P['panels of 4'].src,
    'panels of 8, update in strips of 16 columns': { drumfactor: tiled(8, 16) },
    'panels of 8, update in strips of 8 columns': { drumfactor: tiled(8, 8) },
    'panels of 4, update in strips of 16 columns': { drumfactor: tiled(4, 16) },
    'naive right-looking': P['naive: 1.6 factor (right-looking)'].src,
    'fused': P['right-looking, pivot search fused, reciprocal'].src,
    'fused snake': P['right-looking, fused, snake (row direction alternates by step)'].src,
    'panels of 2': P['panels of 2'].src,
  };
  for (const F of [6, 7, 8]) { console.log(`\n-- cap n^3 + ${F}00 per line + 1000`); show(J, progs, (d) => d.dims.n ** 3 + F * 100 * lines(d.dims.n) + 1000); }
}
if (which === 'sweep') {
  const [n, k] = (process.argv[3] || '128,16').split(',').map(Number);
  const DECKS = [3, 1000].map((kap) => ({ name: `${n}x${k} k${kap}`, dims: { n, k }, inputs: {}, A: T.conditioned(makeRng('s' + kap), n, k, kap) }));
  const J = { ...T.oneSweep, tests: () => DECKS };
  const P = T.oneSweep.programs;
  const pick = ['intended', 'naive: 4.3 by columns', 'modified twice, fused walks', 'modified twice, fused walks, snake', 'modified once, fused walks, snake', 'classical once, by rows', 'classical twice, fused sweeps'];
  const progs = Object.fromEntries(pick.map((p) => [p, P[p].src]));
  show(J, progs, (d) => T.oneSweep.cap(d));
}
