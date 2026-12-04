// E2d: ENVELOPE family stress test. Family: symmetric; every row a_ii >= 1.01 * sum_j |a_ij|; row span i - f_i <= 100; n <= 400.
// Random members at the minimum margin, wide magnitudes, both signs; plus Codex's 2x2 (outside the family) as a reference.
import * as L from './lib.mjs';
import * as P from './progs.mjs';
const rng = L.makeRng('env-stress');
const r6 = (x) => L.round(x, 6);
function member(n, maxSpan, magSpread, density, margin = 1.01) {
  const A = L.zeros(n);
  for (let i = 1; i < n; i++) { const f = Math.max(0, i - rng.int(0, maxSpan));
    for (let j = f; j < i; j++) if (j === f || rng.next() < density) { const v = r6((rng.next() < 0.5 ? -1 : 1) * 10 ** rng.uniform(-magSpread, magSpread)); A[i][j] = A[j][i] = v; } }
  for (let i = 0; i < n; i++) { const s = A[i].reduce((t, v, j) => (j === i ? t : t + Math.abs(v)), 0); A[i][i] = s === 0 ? 1 : Number((s * margin).toPrecision(6)) ; if (A[i][i] < s * margin) A[i][i] = Number((A[i][i] * (1 + 1e-5)).toPrecision(6)); }
  return A;
}
const params = [L.decl('rowstart', 'vector', ['n+1'], 'in', 'int'), L.decl('col', 'vector', ['nz'], 'in', 'int'), L.decl('val', 'vector', ['nz'], 'in'),
  L.decl('w', 'vector', ['ns'], 'scratch'), L.decl('fr', 'vector', ['n+1'], 'scratch', 'int'), L.decl('st', 'vector', ['n+1'], 'scratch', 'int')];
const sparams = [L.decl('w', 'vector', ['ns'], 'in'), L.decl('fr', 'vector', ['n+1'], 'in', 'int'), L.decl('st', 'vector', ['n+1'], 'in', 'int'), L.decl('b', 'vector', ['n'], 'in'), L.decl('x', 'vector', ['n'], 'out')];
const TOLE = Number(process.env.TOLE || 1e-4);
const check = (test, mem, info) => ({ quantity: L.ref.scaledResidual(test.A, mem.x, info.loaded.b), tolerance: TOLE });
function* driver(ctx) { yield* ctx.call('envfactor'); yield* ctx.call('envsolve'); }
const deck = (name, A) => { const c = L.toCSR1(A), n = A.length; return { name, dims: { n, nz: c.col.length, ns: L.profile(A) }, inputs: { rowstart: c.rowstart, col: c.col, val: c.val, b: Array.from({ length: n }, () => r6(rng.uniform(-9, 9))) }, A }; };
const decks = [];
for (let t = 0; t < 300; t++) {
  const n = t < 100 ? rng.int(2, 12) : t < 250 ? rng.int(13, 150) : rng.int(151, 400);
  decks.push(deck(`m${t} n=${n}`, member(n, rng.int(1, n), rng.uniform(0, 3), rng.uniform(0.05, 1))));
}
// stars (hub first and hub last) at the minimum margin
for (const n of [40, 200, 400]) { const A = L.zeros(n); for (let j = 1; j < n; j++) { const v = r6(-rng.uniform(0.5, 3)); A[0][j] = A[j][0] = v; }
  for (let i = 0; i < n; i++) A[i][i] = Number((A[i].reduce((t, v, j) => (j === i ? t : t + Math.abs(v)), 0) * 1.01 * (1 + 1e-5)).toPrecision(6));
  decks.push(deck(`star hub first n=${n}`, A)); const p = L.identity(n).reverse(); decks.push(deck(`star hub last n=${n}`, L.permute(A, p))); }
// review round 2: 400-star, hub last, one strong edge and 398 tiny ones (structured loss in a long dot product)
{ const n = 400, A = L.zeros(n); for (let j = 0; j < n - 1; j++) { const v = j === 0 ? 1 : 0.0000049; A[j][n - 1] = A[n - 1][j] = v; } for (let i = 0; i < n; i++) A[i][i] = 2;
  const d = deck('long tiny star (review)', A); d.inputs.b = A.map((_, i) => (i === n - 1 ? 1.00195 : 2)); decks.push(d); }
let worst = 0, fails = [];
const r = L.run({ dims: ['n', 'nz', 'ns'], routines: [{ name: 'envfactor', params }, { name: 'envsolve', params: sparams }], decks: decks.filter((d) => d.dims.ns <= 90000), check, driver, sources: { envfactor: P.ENVFACTOR, envsolve: P.ENVSOLVE }, limits: { stepsPerTest: 1e8 } });
for (const d of r.decks) { if (!d.ok) fails.push(`${d.name}: ${d.fault ? d.fault.message : d.error}`); else worst = Math.max(worst, d.error); }
for (const d of r.decks) if (d.name.startsWith('long tiny')) console.log('long tiny star: ok', d.ok, 'ERROR', d.error);
console.log('members run', r.decks.length, 'failures', fails.length, 'worst ERROR', worst.toExponential(2));
fails.slice(0, 10).forEach((f) => console.log('  ', f));
// the review's 2x2, outside the family
const r2 = L.run({ dims: ['n', 'nz', 'ns'], routines: [{ name: 'envfactor', params }, { name: 'envsolve', params: sparams }], decks: [deck('codex 2x2', [[9, 5], [5, 2.77778]])], check, driver, sources: { envfactor: P.ENVFACTOR, envsolve: P.ENVSOLVE } });
console.log('codex 2x2 (dominance ratio', (2.77778 / 5).toFixed(3), '):', r2.decks[0].fault?.message);
