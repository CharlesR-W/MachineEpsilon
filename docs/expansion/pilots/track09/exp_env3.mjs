// E2c: ENVELOPE with three right-hand sides per deck (one factor, three solves) and a sweep-method control.
import * as L from './lib.mjs';
import * as P from './progs.mjs';
const rng = L.makeRng('envelope');
const r6 = (x) => L.round(x, 6);
function ragged(n, maxReach, zeroInside = 0.3) {
  const A = L.zeros(n);
  for (let i = 1; i < n; i++) { const f = Math.max(0, i - rng.int(0, maxReach));
    for (let j = f; j < i; j++) if (j === f || rng.next() > zeroInside) { const v = r6(rng.uniform(-2, 2)); A[i][j] = A[j][i] = v; } }
  for (let i = 0; i < n; i++) A[i][i] = r6(A[i].reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0) * rng.uniform(1.05, 1.5) + 0.1);
  return A;
}
function plate(m, w) { return L.gridLaplacian(m, (i, j, a, b) => r6(1 + 3 * ((i + j + a + b) % 3 === 0)), w).map((r, i) => r.map((v, j) => r6(i === j ? 1.01 * v : v))); }
function deck(name, A, s) {
  const n = A.length, c = L.toCSR1(A), prof = L.profile(A);
  const B = [0, 1, 2].map(() => Array.from({ length: n }, () => r6(rng.uniform(-9, 9))));
  return { name, dims: { n, nz: c.col.length, ns: s ?? prof }, inputs: { rowstart: c.rowstart, col: c.col, val: c.val }, A, B, prof };
}
const D = [deck('three by three', [[4, 2, 0], [2, 5, 1], [0, 1, 3]], 6), deck('a long reach', [[4, 0, 0, 1], [0, 4, 0, 0], [0, 0, 4, 1], [1, 0, 1, 4]], 10),
  deck('plate 10 x 12', plate(10, 12)), deck('ragged, n = 150', ragged(150, 25)), deck('ragged, n = 60', ragged(60, 12))];
const params = [L.decl('rowstart', 'vector', ['n+1'], 'in', 'int'), L.decl('col', 'vector', ['nz'], 'in', 'int'), L.decl('val', 'vector', ['nz'], 'in'),
  L.decl('w', 'vector', ['ns'], 'scratch'), L.decl('fr', 'vector', ['n+1'], 'scratch', 'int'), L.decl('st', 'vector', ['n+1'], 'scratch', 'int')];
const sparams = [L.decl('w', 'vector', ['ns'], 'in'), L.decl('fr', 'vector', ['n+1'], 'in', 'int'), L.decl('st', 'vector', ['n+1'], 'in', 'int'), L.decl('b', 'vector', ['n'], 'in'), L.decl('x', 'vector', ['n'], 'out')];
const memory = [...params, L.decl('b', 'vector', ['n'], 'inout'), L.decl('x', 'vector', ['n'], 'inout'), L.decl('xs', 'matrix', [3, 'n'], 'inout')];
function* driver(ctx) {
  yield* ctx.call('envfactor');
  const t0 = ctx.cycles;
  for (let k = 0; k < 3; k++) { ctx.load('b', ctx.test.B[k]); yield* ctx.call('envsolve'); ctx.load('xs', [...ctx.read('xs').slice(0, k), ctx.read('x'), ...ctx.read('xs').slice(k + 1)]); }
  return { solveCycles: ctx.cycles - t0 };
}
const solveC = {}, facErr = {};
function check(test, mem, info) {
  solveC[test.name] = info.driverResult?.solveCycles;
  if (process.env.FACCHECK) { // the card's layout: row i of L in w[st[i] ..], first column fr[i]; check max |(L L^T - A)_ij| / sqrt(a_ii a_jj) over the envelope
    const A = test.A, n = A.length, w = mem.w, fr = mem.fr, st = mem.st, Lr = (i, j) => (j < fr[i] - 1 || j > i ? 0 : w[st[i] - 1 + j - (fr[i] - 1)]);
    let e = 0; for (let i = 0; i < n; i++) for (let j = fr[i] - 1; j <= i; j++) { let t = 0; for (let k = 0; k <= j; k++) t += Lr(i, k) * Lr(j, k); e = Math.max(e, Math.abs(t - A[i][j]) / Math.sqrt(A[i][i] * A[j][j])); }
    facErr[test.name] = e; if (!(e <= 1e-2)) return { ok: false, message: `w does not hold the factor: (L·Lt − A) reaches ${e.toPrecision(3)} of the diagonal` };
  }
  return { quantity: Math.max(...test.B.map((b, k) => L.ref.scaledResidual(test.A, mem.xs[k], b))), tolerance: Number(process.env.TOLE || 1e-4) };
}
const COPY = P.ENVFACTOR.split('for i = 1 to n\n  fi = fr[i]')[0];
const GS = `x[:] = 0
for sweep = 1 to 500
  e = 0.
  big = 0.
  for i = 1 to n
    fi = fr[i]
    s = b[i]
    if fi <= i-1
      s = s - dot(w[st[i] : st[i]+i-1-fi], x[fi : i-1])
    for k = i+1 to n
      if fr[k] <= i
        s = s - w[st[k] + i - fr[k]] * x[k]
    t = s / w[st[i] + i - fi]
    e = max(e, abs(t - x[i]))
    big = max(big, abs(t))
    x[i] = t
  if e <= ${process.env.GSSTOP || '0.000001'} * big
    return
`;
for (const d of D) console.log(d.name.padEnd(18), 'n', d.A.length, 'nnz', d.dims.nz, 'profile', d.prof, 'ns', d.dims.ns);
for (const [name, f, s] of [['envelope (intended)', P.ENVFACTOR, P.ENVSOLVE], ['copy A, Gauss-Seidel sweeps in the solve', COPY, GS]]) {
  const r = L.run({ dims: ['n', 'nz', 'ns'], routines: [{ name: 'envfactor', params }, { name: 'envsolve', params: sparams }], memory, decks: D, check, driver, sources: { envfactor: f, envsolve: s } });
  console.log(`\n${name}: passed ${r.passed} ${r.errors.map((e) => e.message).join(';')}`);
  for (const d of r.decks) console.log('  ', d.name.padEnd(18), 'ok', String(d.ok).padEnd(5), 'cycles', String(d.cycles).padStart(7), 'of which 3 solves', String(solveC[d.name]).padStart(7), 'steps', String(d.steps).padStart(7), 'ERR', d.error?.toExponential(2), d.fault ? d.fault.message : (d.message || ''), 'factor err', facErr[d.name]?.toExponential(2));
}
