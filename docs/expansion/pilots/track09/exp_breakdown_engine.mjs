// E8d: BREAKDOWN in the engine at 6 digits. Trusses with stiff braces; the player's own incomplete factor with a shift
// retry, then CG with that helper. Controls: CG, Jacobi, symmetric Gauss-Seidel helper, tiny pivot, original diagonal.
import * as L from './lib.mjs';
import * as H from './exp_helper.mjs';
import { truss } from './exp_breakdown.mjs';
import { ic0x, pcgIters, lltSolve } from './exp_breakdown4.mjs';

const r6 = (x) => L.round(x, 6);
// shiftfactor: incomplete factor of A + alpha*diag(A) on the lower pattern; ok = 0 at a nonpositive pivot.
// rule: 'fail' (stop, ok = 0), 'tiny' (pivot 1e-6 * a_ii), 'diag' (pivot a_ii)
const FACTOR = (rule) => `ok = 1
for i = 1 to n
  for t = lstart[i] to lstart[i+1] - 1
    j = lcol[t]
    s = 0.
    for k = rowstart[i] to rowstart[i+1] - 1
      if col[k] == j
        s = val[k]
    if j == i
      d = s
      s = s + alpha * s
    u = lstart[i]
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
      if s <= 0
${rule === 'fail' ? '        ok = 0\n        return' : rule === 'tiny' ? '        s = 0.000001 * d' : '        s = d'}
      lval[t] = sqrt(s)
    else
      lval[t] = s / lval[lstart[j+1] - 1]
`;
const SGSFACTOR = `ok = 1
for i = 1 to n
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
const PCGBODY = (tol, helper = 'helpz(lstart, lcol, lval, r, z)') => `x[:] = 0
r[:] = b
bb = dot(b, b)
${helper}
p[:] = z
rz = dot(r, z)
for it = 1 to 3000
  if dot(r, r) <= ${tol} * bb
    return
  listmul(rowstart, col, val, p, w)
  alpha = rz / dot(p, w)
  x[:] = x + alpha * p
  r[:] = r - alpha * w
  ${helper}
  rn = dot(r, z)
  p[:] = z + (rn / rz) * p
  rz = rn
`;
const TOL = Number(process.argv[2] || 1e-8);
import { rowScaledError } from '/home/crw/Programming/MachineEpsilon/src/jobs/ch02-structure.js';
const bal = {}, unit = {};
const INTENDED = `alpha = 0.
shiftfactor(rowstart, col, val, lstart, lcol, lval, alpha, ok)
while ok == 0
  if alpha == 0
    alpha = 0.001
  else
    alpha = 2 * alpha
  shiftfactor(rowstart, col, val, lstart, lcol, lval, alpha, ok)
` + PCGBODY(TOL);
const ONCE = (a) => `shiftfactor(rowstart, col, val, lstart, lcol, lval, ${a}, ok)\n` + PCGBODY(TOL);
const JACOBI = `shiftfactor(rowstart, col, val, lstart, lcol, lval, 0., ok)\n` + PCGBODY(TOL, 'for i = 1 to n\n    z[i] = r[i] / (lval[lstart[i+1] - 1] * lval[lstart[i+1] - 1])').replace('\nfor i = 1 to n\n    z[i]', '\nfor i = 1 to n\n  z[i]');
const JAC1 = 'for i = 1 to n\n  for k = rowstart[i] to rowstart[i+1] - 1\n    if col[k] == i\n      z[i] = r[i] / val[k]';
const TRUEJACOBI = PCGBODY(TOL, 'HELPERLINE').replace('\nHELPERLINE\n', '\n' + JAC1 + '\n').replace('\n  HELPERLINE\n', '\n' + JAC1.split('\n').map((l) => '  ' + l).join('\n') + '\n');
const listsP = H.listsP, lpat = [L.decl('lstart', 'vector', ['n+1'], 'in', 'int'), L.decl('lcol', 'vector', ['nl'], 'in', 'int')];
const job = (decks) => ({
  id: 'breakdown', precision: 6, features: ['vector'], library: ['listmul'], dims: ['n', 'nz', 'nl'],
  routines: [
    { name: 'trusssolve', params: [...listsP, ...lpat, L.decl('b', 'vector', ['n'], 'in'), L.decl('x', 'vector', ['n'], 'out'), L.decl('lval', 'vector', ['nl'], 'scratch'), ...['r', 'p', 'w', 'z'].map((v) => L.decl(v, 'vector', ['n'], 'scratch'))] },
    { name: 'shiftfactor', params: [...listsP, ...lpat, L.decl('lval', 'vector', ['nl'], 'out'), L.decl('alpha', 'scalar', undefined, 'in'), L.decl('ok', 'scalar', undefined, 'out', 'int')] },
    { name: 'helpz', params: [L.decl('lstart', 'vector', ['n+1'], 'in', 'int'), L.decl('lcol', 'vector', ['nl'], 'in', 'int'), L.decl('lval', 'vector', ['nl'], 'in'), L.decl('r', 'vector', ['n'], 'in'), L.decl('z', 'vector', ['n'], 'out')] },
  ],
  tests: () => decks,
  check(test, mem, info) { bal[test.name] = rowScaledError(test.A, mem.x, info.loaded.b); { const A = test.A, b = info.loaded.b, r = L.ref.residual(A, mem.x, b); unit[test.name] = L.ref.norm2(r.map((v, k) => v / Math.sqrt(A[k][k]))) / L.ref.norm2(b.map((v, k) => v / Math.sqrt(A[k][k]))); } return { quantity: L.ref.norm2(L.ref.residual(test.A, mem.x, info.loaded.b)) / L.ref.norm2(info.loaded.b), tolerance: 1e-3 }; },
  limits: { stepsPerTest: 3e7, cyclesPerTest: 5e7 },
});
function deck(name, A, rng) {
  const n = A.length, c = L.toCSR1(A), lc = H.lowerCSR1(A);
  return { name, dims: { n, nz: c.col.length, nl: lc.lcol.length }, inputs: { rowstart: c.rowstart, col: c.col, val: c.val, lstart: lc.lstart, lcol: lc.lcol, b: Array.from({ length: n }, () => r6(rng.uniform(-1, 1))) }, A };
}
const rng = L.makeRng('b5');
const decks = [deck('four joints', [[4.7, 4, 1, -1], [4, 4.7, 0, -3], [1, 0, 4.7, 2], [-1, -3, 2, 4.7]], rng)];
const wantBreak = [true, true, true, false, true];
let tries = 0;
while (decks.length < 6 && tries < 200) {
  tries++;
  const A = truss(rng, 7, 9, { stiff: () => (rng.next() < 0.15 ? 30 : 1) });
  const br = !ic0x(A, 0, 'fail');
  if (br === wantBreak[decks.length - 1]) decks.push(deck(`truss ${decks.length}${br ? '' : ' (factor exists)'}`, A, rng));
}
decks.push(deck('wide truss 6 x 14', truss(rng, 6, 14, { stiff: () => 10 ** rng.uniform(-1.5, 1.5) }), rng));
for (const d of decks) {
  const e = L.ref.symEig(d.A).values;
  let a = 0; if (!ic0x(d.A, 0)) { a = 0.001; while (!ic0x(d.A, a)) a *= 2; }
  console.log(d.name.padEnd(24), 'n', String(d.dims.n).padStart(3), 'nz', d.dims.nz, 'kappa', (e[e.length - 1] / e[0]).toExponential(1), 'float64 shift', a,
    'f64 iters: cg', pcgIters(d.A, d.A.map(() => 1), (r) => r.slice()), 'shifted IC', pcgIters(d.A, d.A.map(() => 1), lltSolve(ic0x(d.A, a))));
}
for (const d of decks) { const x = L.ref.solve(d.A, d.inputs.b).map(r6); console.log('rounded exact solution', d.name.padEnd(24), 'true |r|/|b|', (L.ref.norm2(L.ref.residual(d.A, x, d.inputs.b)) / L.ref.norm2(d.inputs.b)).toExponential(2), 'balance', rowScaledError(d.A, x, d.inputs.b).toExponential(2)); }
const only = process.argv[3]; const progs0 = [
  ['own factor, shift on breakdown (intended)', INTENDED, FACTOR('fail')],
  ['factor once, no shift', ONCE('0.'), FACTOR('fail')],
  ['tiny pivot on breakdown', ONCE('0.'), FACTOR('tiny')],
  ['original diagonal on breakdown', ONCE('0.'), FACTOR('diag')],
  ['always shift 0.1', ONCE('0.1'), FACTOR('fail')], ['always shift 0.01', ONCE('0.01'), FACTOR('fail')], ['always shift 0.03', ONCE('0.03'), FACTOR('fail')],
  ['symmetric Gauss-Seidel helper', ONCE('0.'), SGSFACTOR],
  ['Jacobi (mislabelled: diagonal of a modified factor)', JACOBI, FACTOR('diag')],
  ['true Jacobi (divide by A[i,i])', TRUEJACOBI, FACTOR('fail')],
  ['plain CG', PCGBODY(TOL, 'z[:] = r'), FACTOR('fail')],
];
const progs = only ? progs0.filter((p) => only.split(',').some((o) => p[0].includes(o))) : progs0;
for (const [name, main, fac] of progs) {
  const r = L.runJob(job(decks), { trusssolve: main, shiftfactor: fac, helpz: H.HELPZ }, { library: H.listLib });
  console.log(`\n${name}: passed ${r.passed} ${r.errors.map((e) => e.message).join(';')}`);
  for (const d of r.decks) console.log('  ', d.name.padEnd(24), 'ok', String(d.ok).padEnd(5), 'cycles', String(d.cycles).padStart(9), 'steps', d.steps, 'per unknown', String(Math.round(d.cycles / decks.find((x) => x.name === d.name).dims.n)).padStart(6), 'true |r|/|b|', (d.quantity ?? NaN).toExponential(2), 'balance', (bal[d.name] ?? NaN).toExponential(2), 'unit', (unit[d.name] ?? NaN).toExponential(2), d.fault ? d.fault.message.slice(0, 40) : '');
}
