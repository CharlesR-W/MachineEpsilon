// E9c: PARTIAL FACTOR family with 1 % row dominance: leaking plates, nets, and a stress test of random M-matrices at the margin.
import * as L from './lib.mjs';
import * as H from './exp_helper.mjs';
import { PARTIAL, PARTIALJOB, patternError } from './exp_partial.mjs';
import { triNetEdges } from './exp_renumber.mjs';
const rng = L.makeRng('partial2');
const r6 = (x) => L.round(x, 6);
const lead = (A, f = 1.01) => A.map((r, i) => r.map((v, j) => (i === j ? r6(f * r.reduce((t, u, k) => (k === i ? t : t + Math.abs(u)), 0) * (1 + 1e-6)) : v)));
function mFromEdges(n, edges, wlo, whi) { const A = L.zeros(n); for (const [a, b] of edges) { const c = r6(10 ** rng.uniform(Math.log10(wlo), Math.log10(whi))); A[a][b] = A[b][a] = -c; } return lead(A); }
function nine(m) { const id = (i, j) => i * m + j, e = []; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) for (const [di, dj] of [[0, 1], [1, -1], [1, 0], [1, 1]]) { const a = i + di, b = j + dj; if (a < m && b >= 0 && b < m) e.push([id(i, j), id(a, b)]); } return e; }
const shipped = [
  ['three by three plate (leaking)', H.plateA(3, 3, () => 1)], ['three in a ring', [[4, -1, -1], [-1, 4, -1], [-1, -1, 4]]],
  ['copper inlay 16 x 16 (leaking)', H.plateA(16, 16, (i, j) => (i >= 5 && i < 11 && j >= 5 && j < 11 ? 100 : 1))],
  ['layers 20 x 20 (leaking)', H.plateA(20, 20, (i) => (i % 4 < 2 ? 1 : 30))], ['long strip 8 x 40 (leaking)', H.plateA(8, 40, () => 1)],
  ['survey net 12 x 12', mFromEdges(144, triNetEdges(rng, 12), 0.5, 3)],
].map(([name, A]) => [name, name.includes('leaking') ? A.map((r, i) => r.map((v, j) => (i === j ? r6(1.01 * v) : v))) : A]);
const stress = [];
for (let t = 0; t < 150; t++) { const kind = t % 3, m = rng.int(2, 18);
  const E = kind === 0 ? triNetEdges(rng, m) : kind === 1 ? nine(m) : (() => { const n = m * m, e = []; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const j = rng.int(0, n - 1); if (j !== i) e.push([i, j]); } return e; })();
  stress.push([`stress ${t}`, mFromEdges(m * m, E, 10 ** rng.uniform(-3, 0), 10 ** rng.uniform(0, 3))]); }
const mk = ([name, A]) => { const d = H.makeDeck(name, A, rng, { Lm: A }); delete d.inputs.b; delete d.inputs.lval; return d; };
for (const [label, set] of [['shipped decks', shipped], ['stress (150 random M-matrices at 1 % margin, triangles)', stress], ['review triangle (weakly dominant)', [['review', [[2.00001, -1, -1], [-1, 2, -1], [-1, -1, 2]]]]]]) {
  const decks = set.map(mk);
  const job = { ...PARTIALJOB, tests: () => decks, check: (test, mem, info) => ({ quantity: patternError(test.A, info.loaded.lstart, info.loaded.lcol, mem.lval), tolerance: 1e-4 }), limits: { stepsPerTest: 5e7 } };
  const r = L.runJob(job, { partial: PARTIAL(false) });
  const bad = r.decks.filter((d) => !d.ok);
  console.log(label + ':', 'decks', r.decks.length, 'failures', bad.length, 'worst ERROR', Math.max(...r.decks.filter((d) => d.ok).map((d) => d.error), 0).toExponential(2), bad.slice(0, 2).map((d) => d.name + ' ' + (d.fault?.message || d.error)).join(' | '));
  if (label === 'shipped decks') r.decks.forEach((d) => console.log('   ', d.name.padEnd(32), 'cycles', d.cycles, 'ERROR', d.error.toExponential(2)));
}
// controls on the shipped (1 %-dominant) decks
{
  const { SCALED_LOWER } = await import('./exp_partial.mjs');
  const DIAGONLY = PARTIAL(false).replace('    u = lstart[i]\n', '    u = lstart[i]\n    if j != i\n      u = t\n');
  const decks = shipped.map(mk);
  const job = { ...PARTIALJOB, tests: () => decks, check: (test, mem, info) => ({ quantity: patternError(test.A, info.loaded.lstart, info.loaded.lcol, mem.lval), tolerance: 1e-4 }), limits: { stepsPerTest: 5e7 } };
  for (const [name, src] of [['lower half scaled', SCALED_LOWER], ['updates only on the diagonal', DIAGONLY]]) {
    const r = L.runJob(job, { partial: src });
    console.log(`\ncontrol on shipped decks, ${name}:`);
    r.decks.forEach((d) => console.log('   ', d.name.padEnd(32), 'ok', d.ok, 'pattern error', (d.error * 1e-4).toExponential(2), d.fault ? d.fault.message : ''));
  }
}
// largest number of off-diagonal entries in any row, per set (the family bound is 8)
{ const mx = (A) => Math.max(...A.map((r, i) => r.filter((v, j) => v !== 0 && j !== i).length));
  console.log('\nmax off-diagonal entries per row: shipped', Math.max(...shipped.map(([, A]) => mx(A))), 'stress', Math.max(...stress.map(([, A]) => mx(A)))); }
