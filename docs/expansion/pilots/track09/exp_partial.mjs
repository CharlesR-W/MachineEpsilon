// E9/E8d: PARTIAL FACTOR and BREAKDOWN in the engine (6 digits).
import * as L from './lib.mjs';
import * as P from './progs.mjs';
import * as H from './exp_helper.mjs';
import { truss } from './exp_breakdown.mjs';
import { ic0x } from './exp_breakdown4.mjs';
import { fromEdges, triNetEdges } from './exp_renumber.mjs';

const r6 = (x) => L.round(x, 6);
// L on the pattern of A's lower half: (L L^T)[i,j] = A[i,j] there. lstart/lcol given (diagonal last in each row).
export const PARTIAL = (shift) => `${shift ? 'ok = 1\n' : ''}for i = 1 to n
  for t = lstart[i] to lstart[i+1] - 1
    j = lcol[t]
    s = 0.
    for k = rowstart[i] to rowstart[i+1] - 1
      if col[k] == j
        s = val[k]
${shift ? '    if j == i\n      s = s + alpha * s\n' : ''}    u = lstart[i]
    v = lstart[j]
    while u < t and v < lstart[j+1] - 1
      if lcol[u] == lcol[v]
        s -= lval[u] * lval[v]
        u += 1
        v += 1
      else if lcol[u] < lcol[v]
        u += 1
      else
        v += 1
    if j == i
${shift ? '      if s <= 0\n        ok = 0\n        return\n' : ''}      lval[t] = sqrt(s)
    else
      lval[t] = s / lval[lstart[j+1] - 1]
`;
// half-repair: the lower half of A divided by the root of the column's diagonal (no updates)
export const SCALED_LOWER = `for i = 1 to n
  for t = lstart[i] to lstart[i+1] - 1
    j = lcol[t]
    for k = rowstart[i] to rowstart[i+1] - 1
      if col[k] == j
        s = val[k]
    for k = rowstart[j] to rowstart[j+1] - 1
      if col[k] == j
        d = val[k]
    lval[t] = s / sqrt(d)
`;
const listsP = H.listsP, lpat = [L.decl('lstart', 'vector', ['n+1'], 'in', 'int'), L.decl('lcol', 'vector', ['nl'], 'in', 'int')];
export const PARTIALJOB = { id: 'partial', precision: 6, features: ['vector'], library: [], dims: ['n', 'nz', 'nl'],
  routines: [{ name: 'partial', params: [...listsP, ...lpat, L.decl('lval', 'vector', ['nl'], 'out')] }], tests: () => [], check: () => true };
export const HELPERJOB = H.solveJob([]);
/** Max over the lower pattern of |(L L^T - A)[i,j]| / sqrt(A[i,i] A[j,j]). */
export function patternError(A, lstart, lcol, lval) {
  const n = A.length, Lm = L.zeros(n);
  for (let i = 0; i < n; i++) for (let t = lstart[i] - 1; t < lstart[i + 1] - 1; t++) Lm[i][lcol[t] - 1] = lval[t];
  let worst = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) if (A[i][j] !== 0 || i === j) {
    let s = 0; for (let k = 0; k <= j; k++) s += Lm[i][k] * Lm[j][k];
    worst = Math.max(worst, Math.abs(s - A[i][j]) / Math.sqrt(A[i][i] * A[j][j]));
  }
  return worst;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const rng = L.makeRng('helper');
  // ---------------- PARTIAL FACTOR on plates
  const plates = [
    ['three by three plate', H.plateA(3, 3, () => 1)],
    ['copper inlay 16 x 16', H.plateA(16, 16, (i, j) => (i >= 5 && i < 11 && j >= 5 && j < 11 ? 100 : 1))],
    ['layers 20 x 20', H.plateA(20, 20, (i) => (i % 4 < 2 ? 1 : 30))],
    ['long strip 8 x 40', H.plateA(8, 40, () => 1)],
    ['three in a ring', [[4, -1, -1], [-1, 4, -1], [-1, -1, 4]]],
    ['survey net 12 x 12', fromEdges(144, triNetEdges(rng, 12), rng)],
  ];
  const pdecks = plates.map(([name, A]) => { const d = H.makeDeck(name, A, rng); delete d.inputs.b; delete d.inputs.lval; return d; });
  const pjob = { ...PARTIALJOB, tests: () => pdecks, check: (test, mem, info) => ({ quantity: patternError(test.A, info.loaded.lstart, info.loaded.lcol, mem.lval), tolerance: 1e-4 }) };
  const DIAGONLY = PARTIAL(false).replace('    u = lstart[i]\n', '    u = lstart[i]\n    if j != i\n      u = t\n');
  for (const [name, src] of [['partial (intended)', PARTIAL(false)], ['lower half scaled', SCALED_LOWER], ['updates only on the diagonal', DIAGONLY]]) {
    const r = L.runJob(pjob, { partial: src });
    console.log(`\nPARTIAL FACTOR, ${name}: passed ${r.passed} ${r.errors.map((e) => e.message).join(';')}`);
    for (const d of r.decks) console.log('  ', d.name.padEnd(22), 'ok', String(d.ok).padEnd(5), 'cycles', String(d.cycles).padStart(7), 'steps', String(d.steps).padStart(8), 'pattern error', (d.quantity ?? NaN).toExponential(2), d.fault ? d.fault.message.slice(0, 50) : '');
  }
}
