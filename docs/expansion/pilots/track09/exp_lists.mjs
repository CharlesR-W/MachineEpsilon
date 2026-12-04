// E1: LISTS and OTHER WAY in the engine (Mark III, 6 digits): cycles and steps.
import * as L from './lib.mjs';
import * as P from './progs.mjs';

const rng = L.makeRng('lists');
/** Unsymmetric sparse matrix: diagonal plus `per` random entries per row, plus a one-sided "upwind" coupling. */
function randSparse(n, per) {
  const A = L.zeros(n);
  for (let i = 0; i < n; i++) {
    A[i][i] = L.round(rng.uniform(1, 9), 6);
    if (i > 0) A[i][i - 1] = L.round(rng.uniform(-3, 3), 6);
    for (let t = 0; t < per; t++) { const j = rng.int(0, n - 1); A[i][j] = L.round(rng.uniform(-5, 5), 6); }
  }
  return A;
}
const dense = (rows) => rows;
function decks() {
  const out = [];
  for (const [name, A] of [['n = 3 by hand', [[2, 0, 1], [0, 0, 0], [4, 5, 0]]], ['random, n = 20', randSparse(20, 2)], ['random, n = 60', randSparse(60, 2)], ['random, n = 200', randSparse(200, 3)]]) {
    const c = L.toCSR1(A), n = A.length;
    out.push({ name, dims: { n, nz: Math.max(1, c.col.length) }, inputs: { rowstart: c.rowstart, col: c.col.length ? c.col : [1], val: c.val.length ? c.val : [0], x: Array.from({ length: n }, () => L.round(rng.uniform(-9, 9), 6)) }, A });
  }
  return out;
}
const D = decks();
for (const d of D) { const A = d.A; console.log(d.name, 'max per row', Math.max(...A.map((r) => r.filter((v) => v).length)), 'max per column', Math.max(...A.map((_, j) => A.filter((r) => r[j]).length))); }
const params = [L.decl('rowstart', 'vector', ['n+1'], 'in', 'int'), L.decl('col', 'vector', ['nz'], 'in', 'int'), L.decl('val', 'vector', ['nz'], 'in'), L.decl('x', 'vector', ['n'], 'in'), L.decl('y', 'vector', ['n'], 'out'),
  L.decl('ia', 'vector', ['n+1'], 'scratch', 'int'), L.decl('ja', 'vector', ['nz'], 'scratch', 'int'), L.decl('ka', 'vector', ['nz'], 'scratch', 'int')];
function check(transpose) {
  return (test, mem, info) => {
    const A = test.A, x = info.loaded.x, n = A.length;
    let worst = 0;
    for (let i = 0; i < n; i++) { let s = 0, sc = 0; for (let j = 0; j < n; j++) { const a = transpose ? A[j][i] : A[i][j]; s += a * x[j]; sc += Math.abs(a * x[j]); } const e = sc === 0 ? (mem.y[i] === 0 ? 0 : 1) : Math.abs(mem.y[i] - s) / sc; worst = Math.max(worst, e); }
    return { quantity: worst, tolerance: 1e-4 };
  };
}
for (const [name, src, tr] of [['listmul', P.LISTMUL, false], ['scatter', P.SCATTER, true], ['gather by search', P.GATHER_SEARCH, true], ['transpose build', P.TRANSPOSE_BUILD, true], ['listmul on A^T job', P.LISTMUL, true]]) {
  const r = L.run({ routines: [{ name: 'prod', params }], decks: D, check: check(tr), sources: { prod: src }, limits: { stepsPerTest: 1e8 } });
  console.log(`\n${name}: passed ${r.passed} ${r.errors.map((e) => e.message).join(';')}`);
  for (const d of r.decks) { const nnz = d.name === '' ? 0 : D[d.index].inputs.val.length, n = D[d.index].dims.n; console.log('  ', d.name.padEnd(18), 'ok', d.ok, 'cycles', d.cycles, 'steps', d.steps, 'steps/(n+nnz)', (d.steps / (n + nnz)).toFixed(1), 'err', d.error.toExponential(2), d.fault ? d.fault.message : ''); }
}
