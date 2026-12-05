// ELIMINATE / PANELS candidates: in-place LU with partial pivoting (factor) of an n-by-n A, rows
// by rows; p holds the row order. Checked by backward error ||P A - L U|| / ||A|| (max norm).
import { pilot, job, mat, vec } from './harness.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const sizes = (args.n || '32').split(',').map(Number);
const cfgs = JSON.parse(args.cfg || '[{"W":8,"S":32,"M":40}]');
const only = args.only ? new RegExp(args.only) : null;
const dominant = args.dom === '1';

const r4 = (x) => Number(x.toPrecision(4));
function check(test, mem, info) {
  const A0 = info.loaded.A, F = mem.A, p = mem.p, n = A0.length;
  let worst = 0, an = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let s = 0;
    for (let t = 0; t <= Math.min(i, j); t++) s += (t === i ? 1 : F[i][t]) * F[t][j];
    const pi = p[i] - 1;
    if (!(pi >= 0 && pi < n)) return { ok: false, message: 'bad p' };
    worst = Math.max(worst, Math.abs(A0[pi][j] - s)); an = Math.max(an, Math.abs(A0[pi][j]));
  }
  return { quantity: worst / an, tolerance: 0.01, label: 'backward', message: `bwd=${(worst / an).toExponential(2)}` };
}

const J = job({
  id: 'lu', dims: ['n'],
  routines: [{ name: 'factor', params: [mat('A', 'inout'), vec('p', 'out', ['n'], 'int'), vec('w', 'scratch', ['n'])] }],
  tests(rng) {
    return sizes.map((n) => {
      const A = Array.from({ length: n }, () => Array.from({ length: n }, () => r4(rng.uniform(-9.999, 9.999))));
      if (dominant) for (let i = 0; i < n; i++) A[i][i] = r4((A[i].reduce((s, v) => s + Math.abs(v), 0) + 1) * (rng.next() < 0.5 ? -1 : 1));
      return { name: `n=${n}`, dims: { n }, inputs: { A } };
    });
  },
  check,
});

const INIT = `for k = 1 to n\n  p[k] = k\n`;
const PIVOT = (indent, col, rows) => `${indent}q = ${col}
${indent}for i = ${col}+1 to ${rows}
${indent}  if abs(A[i,${col}]) > abs(A[q,${col}])
${indent}    q = i
${indent}if q != ${col}
${indent}  swap A[${col},1:n], A[q,1:n]
${indent}  swap p[${col}], p[q]
`;
const P = {
  'right-looking (1.6 factor)': INIT + `for k = 1 to n-1
` + PIVOT('  ', 'k', 'n') + `  for i = k+1 to n
    A[i,k] = A[i,k] / A[k,k]
    for j = k+1 to n
      A[i,j] = A[i,j] - A[i,k] * A[k,j]
`,
  'right-looking, vector rows': INIT + `for k = 1 to n-1
` + PIVOT('  ', 'k', 'n') + `  for i = k+1 to n
    A[i,k] = A[i,k] / A[k,k]
    A[i,k+1:n] -= A[i,k] * A[k,k+1:n]
`,
  'right-looking, reciprocal': INIT + `for k = 1 to n-1
` + PIVOT('  ', 'k', 'n') + `  r = 1 / A[k,k]
  for i = k+1 to n
    A[i,k] = A[i,k] * r
    A[i,k+1:n] -= A[i,k] * A[k,k+1:n]
`,
  'right-looking, pivot search fused': INIT + `q = 1
for i = 2 to n
  if abs(A[i,1]) > abs(A[q,1])
    q = i
for k = 1 to n-1
  if q != k
    swap A[k,1:n], A[q,1:n]
    swap p[k], p[q]
  q = k+1
  big = 0
  for i = k+1 to n
    A[i,k] = A[i,k] / A[k,k]
    A[i,k+1:n] -= A[i,k] * A[k,k+1:n]
    if abs(A[i,k+1]) > big
      big = abs(A[i,k+1])
      q = i
`,
  'no pivoting, right-looking': INIT + `for k = 1 to n-1
  for i = k+1 to n
    A[i,k] = A[i,k] / A[k,k]
    A[i,k+1:n] -= A[i,k] * A[k,k+1:n]
`,
  'no pivoting, row by row (up-looking)': INIT + `for i = 2 to n
  for k = 1 to i-1
    A[i,k] = A[i,k] / A[k,k]
    A[i,k+1:n] -= A[i,k] * A[k,k+1:n]
`,
};
const blocked = (b) => INIT + `kb = 1
while kb <= n
  ke = min(kb + ${b - 1}, n)
  for k = kb to ke
` + PIVOT('    ', 'k', 'n') + `    for i = k+1 to n
      A[i,k] = A[i,k] / A[k,k]
      A[i,k+1:ke] -= A[i,k] * A[k,k+1:ke]
  if ke < n
    for k = kb to ke
      for i = k+1 to ke
        A[i,ke+1:n] -= A[i,k] * A[k,ke+1:n]
    for i = ke+1 to n
      for k = kb to ke
        A[i,ke+1:n] -= A[i,k] * A[k,ke+1:n]
  kb = kb + ${b}
`;
for (const b of [2, 4, 8, 16]) P[`panels of ${b}`] = blocked(b);
P['panels of 8, product formed first'] = INIT + `kb = 1
while kb <= n
  ke = min(kb + 7, n)
  for k = kb to ke
` + PIVOT('    ', 'k', 'n') + `    for i = k+1 to n
      A[i,k] = A[i,k] / A[k,k]
      A[i,k+1:ke] -= A[i,k] * A[k,k+1:ke]
  if ke < n
    for k = kb to ke
      for i = k+1 to ke
        A[i,ke+1:n] -= A[i,k] * A[k,ke+1:n]
    for i = ke+1 to n
      w[ke+1:n] = 0
      for k = kb to ke
        w[ke+1:n] += A[i,k] * A[k,ke+1:n]
      A[i,ke+1:n] -= w[ke+1:n]
  kb = kb + 8
`;
P['fused pivot search + reciprocal'] = INIT + `q = 1
for i = 2 to n
  if abs(A[i,1]) > abs(A[q,1])
    q = i
for k = 1 to n-1
  if q != k
    swap A[k,1:n], A[q,1:n]
    swap p[k], p[q]
  q = k+1
  big = 0
  r = 1 / A[k,k]
  for i = k+1 to n
    A[i,k] = A[i,k] * r
    A[i,k+1:n] -= A[i,k] * A[k,k+1:n]
    if abs(A[i,k+1]) > big
      big = abs(A[i,k+1])
      q = i
`;
P['two pivots per sweep (no pivoting)'] = INIT + `k = 1
while k <= n-1
  for i = k+1 to n
    A[i,k] = A[i,k] / A[k,k]
  if k+1 <= n-1
    A[k+1,k+1:n] -= A[k+1,k] * A[k,k+1:n]
    for i = k+2 to n
      A[i,k+1] -= A[i,k] * A[k,k+1]
      A[i,k+1] = A[i,k+1] / A[k+1,k+1]
      A[i,k+2:n] -= A[i,k] * A[k,k+2:n] + A[i,k+1] * A[k+1,k+2:n]
  k = k + 2
`;

for (const cfg of cfgs) {
  console.log(`\n=== W=${cfg.W} S=${cfg.S} M=${cfg.M} dominant=${dominant}`);
  for (const [label, src] of Object.entries(P)) {
    if (only && !only.test(label)) continue;
    try {
      const res = pilot(J, { factor: src }, cfg);
      for (const d of res.decks) console.log(`${label.padEnd(36)} ${d.name.padEnd(6)} err=${Number.isFinite(d.error) ? d.error.toFixed(3) : d.error} ${d.message} arith=${d.cycles} misses=${d.misses} [${Object.entries(d.byArray).map(([a, b]) => a + ':' + b).join(' ')}] total=${d.total}${d.fault ? ' FAULT ' + d.fault : ''}`);
    } catch (e) { console.log(label, 'ERROR', e.message); }
  }
}
