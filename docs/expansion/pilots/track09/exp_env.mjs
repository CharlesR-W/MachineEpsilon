// E2: ENVELOPE in the engine (Mark III, 6 digits): storage, cycles, accuracy, controls.
import * as L from './lib.mjs';
import * as P from './progs.mjs';

const rng = L.makeRng('envelope');
const r6 = (x) => L.round(x, 6);
/** SPD with a ragged profile: row i reaches back to a random first column, entries random, diagonally dominant. */
function ragged(n, maxReach, zeroInside = 0.3) {
  const A = L.zeros(n);
  for (let i = 1; i < n; i++) {
    const f = Math.max(0, i - rng.int(0, maxReach));
    for (let j = f; j < i; j++) if (j === f || rng.next() > zeroInside) { const v = r6(rng.uniform(-2, 2)); A[i][j] = A[j][i] = v; }
  }
  for (let i = 0; i < n; i++) A[i][i] = r6(A[i].reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0) * rng.uniform(1.05, 1.5) + 0.1);
  return A;
}
function plate(m, w) { return L.gridLaplacian(m, (i, j, a, b) => r6(1 + 3 * ((i + j + a + b) % 3 === 0)), w).map((r) => r.map(r6)); }

function deck(name, A, s) {
  const n = A.length, c = L.toCSR1(A), prof = L.profile(A);
  if (s === undefined) s = prof;
  return { name, dims: { n, nz: c.col.length, ns: s }, inputs: { rowstart: c.rowstart, col: c.col, val: c.val, b: Array.from({ length: n }, () => r6(rng.uniform(-9, 9))) }, A, prof };
}
const D = [
  deck('three by three', [[4, 2, 0], [2, 5, 1], [0, 1, 3]], 6),
  deck('a long reach', [[4, 0, 0, 1], [0, 4, 0, 0], [0, 0, 4, 1], [1, 0, 1, 4]], 10),
  deck('ragged, n = 10', ragged(10, 6), 55),
  deck('one unknown', [[2.5]], 1),
  deck('plate 10 x 12', plate(10, 12)),
  deck('ragged, n = 150', ragged(150, 25)),
  deck('ragged, n = 60', ragged(60, 12)),
];
for (const d of D) console.log(d.name, 'n', d.dims.n, 'nnz', d.dims.nz, 'profile', d.prof, 'packed', d.dims.n * (d.dims.n + 1) / 2, 's', d.dims.ns, 'dense HALF cost ~', Math.round(d.dims.n ** 3 / 3));

const params = [L.decl('rowstart', 'vector', ['n+1'], 'in', 'int'), L.decl('col', 'vector', ['nz'], 'in', 'int'), L.decl('val', 'vector', ['nz'], 'in'),
  L.decl('w', 'vector', ['ns'], 'scratch'), L.decl('fr', 'vector', ['n+1'], 'scratch', 'int'), L.decl('st', 'vector', ['n+1'], 'scratch', 'int')];
const sparams = [L.decl('w', 'vector', ['ns'], 'in'), L.decl('fr', 'vector', ['n+1'], 'in', 'int'), L.decl('st', 'vector', ['n+1'], 'in', 'int'), L.decl('b', 'vector', ['n'], 'in'), L.decl('x', 'vector', ['n'], 'out')];
function check(test, mem, info) {
  const A = test.A, x = mem.x, b = info.loaded.b;
  return { quantity: L.ref.scaledResidual(A, x, b), tolerance: 1e-4 };
}
function* driver(ctx) { yield* ctx.call('envfactor'); yield* ctx.call('envsolve'); }
for (const [name, f, s] of [['envelope', P.ENVFACTOR, P.ENVSOLVE], ['bad start of dot', P.ENVFACTOR_BADSTART, P.ENVSOLVE], ['packed triangle', P.PACKFACTOR, P.PACKSOLVE]]) {
  const r = L.run({ dims: ['n', 'nz', 'ns'], routines: [{ name: 'envfactor', params }, { name: 'envsolve', params: sparams }], decks: D, check, driver, sources: { envfactor: f, envsolve: s } });
  console.log(`\n${name}: passed ${r.passed} time ${r.time} ${r.errors.map((e) => e.message).join(';')}`);
  for (const d of r.decks) console.log('  ', d.name.padEnd(18), 'ok', d.ok, 'cycles', String(d.cycles).padStart(7), 'steps', String(d.steps).padStart(7), 'ERR', d.error.toExponential(2), d.fault ? d.fault.message : '');
}
