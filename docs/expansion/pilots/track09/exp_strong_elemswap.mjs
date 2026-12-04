// E6: the S job. Arrow numbered with the exchange last, no dominance; pivot rules against fill (engine, 6 digits).
import * as L from './lib.mjs';
import { rowError } from '/home/crw/Programming/MachineEpsilon/src/jobs/util.js';
import { rowScaledError } from '/home/crw/Programming/MachineEpsilon/src/jobs/ch02-structure.js';

const r6 = (x) => L.round(x, 6);
const rng = L.makeRng('strong');
// Arrow, exchange last: A[j][j] = d_j, A[j][n-1] = c_j (station row), A[n-1][j] = a_j (exchange row), A[n-1][n-1] = h.
function arrow(d, c, a, h) { const n = d.length + 1, A = L.zeros(n); d.forEach((v, j) => { A[j][j] = v; A[j][n - 1] = c[j]; A[n - 1][j] = a[j]; }); A[n - 1][n - 1] = h; return A; }
const sg = () => (rng.next() < 0.5 ? -1 : 1);
function randArrow(n, ratio, opts = {}) {      // ratio(j) gives |d_j| / |a_j|
  const m = n - 1, a = [], c = [], d = [];
  for (let j = 0; j < m; j++) { a.push(r6(sg() * rng.uniform(0.5, 5))); c.push(r6(sg() * rng.uniform(0.5, 5))); d.push(r6(sg() * Math.abs(a[j]) * ratio(j))); }
  // exchange diagonal: large enough that the matrix is well conditioned
  const h = r6(sg() * (a.reduce((s, v) => s + Math.abs(v), 0) * (opts.hub || 1.5)));
  const A = arrow(d, c, a, h);
  return A;
}
const scaleM = (A, s) => A.map((r) => r.map((v) => r6(v * s)));
const decks = [];
function deck(name, A, extra = {}) { const n = A.length; if (process.env.WEAKCOUNT) { let w = 0; for (let j = 0; j < n - 1; j++) if (Math.abs(A[j][j] / A[n - 1][j]) < 0.2) w++; console.log("weak stations", name, w); } decks.push({ name, dims: { n }, inputs: { A, b: Array.from({ length: n }, () => r6(rng.uniform(-9, 9))), ...extra }, cycleCap: 30 * n * Number(process.env.CAPX || 1) }); }
deck('dominant stations, n = 40', randArrow(40, () => rng.uniform(1.2, 3)));
deck('weak ties, n = 40', randArrow(40, () => rng.uniform(0.2, 0.9)));
deck('one cut off, n = 40', randArrow(40, (j) => (j === 17 ? 1e-6 : rng.uniform(1.2, 3))));
deck('three cut off, n = 40', randArrow(40, (j) => ([5, 20, 33].includes(j) ? 1e-5 * rng.uniform(1, 9) : rng.uniform(1.2, 3))));
deck('weaker down the line', randArrow(40, (j) => 0.9 * Math.pow(0.2 / 0.9, j / 38)));
for (let t = 1; t <= 3; t++) deck('random, n = ' + (20 + 10 * t), randArrow(20 + 10 * t, (j) => (rng.next() < 0.05 ? 1e-5 * rng.uniform(1, 9) : rng.uniform(0.2, 3))));
deck('two by two', [[0.000001, 2], [3, 1]]);
deck('tiny everywhere', scaleM(randArrow(40, () => rng.uniform(0.2, 0.9)), 1e-4));
deck('large everywhere', scaleM(randArrow(20, (j) => (j === 3 ? 1e-6 : rng.uniform(1.2, 3))), 1e5));
const rho = (A) => { const n = A.length; let s = A[n - 1][n - 1], t = Math.abs(s); for (let j = 0; j < n - 1; j++) { const q = A[j][n - 1] * A[n - 1][j] / A[j][j]; s -= q; t += Math.abs(q); } return Math.abs(s) / t; };
for (const d of decks) console.log(d.name.padEnd(26), 'cond1', L.ref.cond1(d.inputs.A).toExponential(2), 'rho', rho(d.inputs.A).toExponential(2));

// rule: keep row j as pivot if |A[j,j]| >= u * |A[n,j]|, else swap rows j and n. u = 0: never swap; u = 1: partial pivoting.
const ARROWSOLVE = (rule) => `for j = 1 to n-1
  k[j] = 0
for j = 1 to n-1
  if ${rule}
    for c = j to n
      swap A[j, c], A[n, c]
    swap b[j], b[n]
    k[j] = 1
  if A[n,j] != 0
    m = A[n,j] / A[j,j]
    if k[j] == 1
      A[n, j+1:n] = A[n, j+1:n] - m * A[j, j+1:n]
    else
      A[n,n] = A[n,n] - m * A[j,n]
    b[n] = b[n] - m * b[j]
x[n] = b[n] / A[n,n]
for j = n-1 downto 1
  if k[j] == 1
    x[j] = (b[j] - dot(A[j, j+1:n], x[j+1:n])) / A[j,j]
  else
    x[j] = (b[j] - A[j,n] * x[n]) / A[j,j]
`;
// note: after a swap the new row n is dense, so later eliminations must use the whole row: the dense flag must follow row n
const ARROWSOLVE2 = (rule) => `for j = 1 to n-1
  k[j] = 0
k[n] = 1
for j = 1 to n-1
  if ${rule}
    for c = j to n
      swap A[j, c], A[n, c]
    swap b[j], b[n]
    swap k[j], k[n]
  if A[n,j] != 0
    m = A[n,j] / A[j,j]
    if k[j] == 1
      A[n, j+1:n] = A[n, j+1:n] - m * A[j, j+1:n]
      k[n] = 1
    else
      A[n,n] = A[n,n] - m * A[j,n]
    b[n] = b[n] - m * b[j]
x[n] = b[n] / A[n,n]
for j = n-1 downto 1
  if k[j] == 1
    x[j] = (b[j] - dot(A[j, j+1:n], x[j+1:n])) / A[j,j]
  else
    x[j] = (b[j] - A[j,n] * x[n]) / A[j,j]
`;
// passing alternative from the review: weakest station first, then partial pivoting; x unpermuted at the end
const REORDER = (rule) => `q = 1
for j = 2 to n-1
  if abs(A[j,j]) * abs(A[n,q]) < abs(A[q,q]) * abs(A[n,j])
    q = j
swap A[q, :], A[1, :]
swap A[1:n, q], A[1:n, 1]
swap b[q], b[1]
` + ARROWSOLVE2(rule) + `swap x[q], x[1]
`;
const RULES = {
  'no exchanges': 'n < 0',
  'partial (largest)': 'abs(A[j,j]) < abs(A[n,j])',
  'threshold 0.1': 'abs(A[j,j]) < 0.1 * abs(A[n,j])',
  'threshold 0.01': 'abs(A[j,j]) < 0.01 * abs(A[n,j])',
  'fixed: below 0.001': 'abs(A[j,j]) < 0.001',
};
const MEASURE = process.argv[2] || 'terms';
const params = [L.decl('A', 'matrix', ['n', 'n'], 'inout'), L.decl('b', 'vector', ['n'], 'inout'), L.decl('x', 'vector', ['n'], 'out'), L.decl('k', 'vector', ['n'], 'scratch', 'int')];
function check(test, mem, info) {
  const A = info.loaded.A, b = info.loaded.b, x = mem.x;
  const xt = L.ref.solve(A, b);
  const q = MEASURE === 'balance' ? rowScaledError(A, x, b) : rowError(A, x, b);
  return { quantity: q, tolerance: 1e-4, message: 'fwd ' + L.ref.relError(x, xt).toExponential(1) };
}
for (const [name, rule] of Object.entries(RULES)) {
  const r = L.run({ dims: ['n'], routines: [{ name: 'arrowsolve', params }], decks, check, sources: { arrowsolve: (process.env.PROG === '1' ? ARROWSOLVE : process.env.PROG === '2' ? REORDER : ARROWSOLVE2)(rule) } });
  console.log(`\n${name}: passed ${r.passed} ${r.errors.map((e) => e.message).join(';')}`);
  for (const d of r.decks) console.log('  ', d.name.padEnd(26), 'ok', String(d.ok).padEnd(5), 'cycles', String(d.cycles).padStart(5), '/', decks[d.index].cycleCap, 'ERR', d.error.toExponential(2), d.fault ? d.fault.message.slice(0, 60) : d.message.slice(0, 20));
}
// forward error of the no-exchange run on the cut-off deck, for the design
import { runJob } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
