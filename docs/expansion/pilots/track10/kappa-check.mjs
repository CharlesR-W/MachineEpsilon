// Singular values of the rounded ONE SWEEP decks (float64 Jacobi on A^T A, fine for kappa <= 1e4).
import { makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
import { oneSweep, conditioned } from './track10.mjs';
function sv(A) {
  const n = A.length, k = A[0].length;
  const G = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => A.reduce((s, r) => s + r[a] * r[b], 0)));
  for (let sweep = 0; sweep < 60; sweep++) for (let p = 0; p < k; p++) for (let q = p + 1; q < k; q++) {
    if (Math.abs(G[p][q]) < 1e-300) continue;
    const th = (G[q][q] - G[p][p]) / (2 * G[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(1 + t * t), s = t * c;
    for (let r = 0; r < k; r++) { const x = G[r][p], y = G[r][q]; G[r][p] = c * x - s * y; G[r][q] = s * x + c * y; }
    for (let r = 0; r < k; r++) { const x = G[p][r], y = G[q][r]; G[p][r] = c * x - s * y; G[q][r] = s * x + c * y; }
  }
  return G.map((r, i) => Math.sqrt(Math.max(r[i], 0))).sort((a, b) => b - a);
}
const decks = oneSweep.tests(makeRng(oneSweep.id));
for (const d of decks) { const s = sv(d.A); console.log(d.name.padEnd(24), 'smax', s[0].toFixed(3), 'smin', s[s.length - 1].toExponential(3), 'kappa', (s[0] / s[s.length - 1]).toFixed(0)); }
const rng = makeRng('kcheck'); let worst = Infinity, wk = 0;
for (let i = 0; i < 200; i++) { const n = rng.int(48, 64), k = rng.int(8, 16), kap = 10 ** rng.uniform(0, 3); const s = sv(conditioned(rng.fork('m' + i), n, k, kap)); worst = Math.min(worst, s[s.length - 1]); wk = Math.max(wk, s[0] / s[s.length - 1]); }
console.log('200 random: smallest smin', worst.toExponential(3), 'largest kappa', wk.toFixed(0));
