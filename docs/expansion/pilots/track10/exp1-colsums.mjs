// Job 1 candidates: column sums of an m-by-n table stored by rows.
import { pilot, show, job, mat, vec } from './harness.mjs';
import { makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';

const sizes = (process.argv[2] || '64x16,48x24,40x12').split(',').map((s) => s.split('x').map(Number));
const cfgs = JSON.parse(process.argv[3] || '[{"W":8,"S":32,"M":40}]');

const J = job({
  id: 'colsums', dims: ['m', 'n'],
  routines: [{ name: 'colsums', params: [mat('A', 'in', ['m', 'n']), vec('c', 'out', ['n'])] }],
  tests(rng) {
    return sizes.map(([m, n]) => ({ name: `${m}x${n}`, dims: { m, n },
      inputs: { A: Array.from({ length: m }, () => Array.from({ length: n }, () => Math.round(rng.uniform(1, 99.99) * 100) / 100)) } }));
  },
});

const regBlock = (k) => {
  // k accumulators per group of k columns; leftover columns one at a time
  const names = Array.from({ length: k }, (_, t) => `s${t}`);
  return `j = 1
while j + ${k - 1} <= n
${names.map((s) => `  ${s} = 0`).join('\n')}
  for i = 1 to m
${names.map((s, t) => `    ${s} += A[i,j+${t}]`).join('\n')}
${names.map((s, t) => `  c[j+${t}] = ${s}`).join('\n')}
  j = j + ${k}
while j <= n
  s0 = 0
  for i = 1 to m
    s0 += A[i,j]
  c[j] = s0
  j = j + 1
`;
};

const P = {
  'naive: down each column': `for j = 1 to n
  s = 0
  for i = 1 to m
    s += A[i,j]
  c[j] = s
`,
  'snake: down, then up': `for j = 1 to n
  s = 0
  if mod(j, 2) == 1
    for i = 1 to m
      s += A[i,j]
  else
    for i = m downto 1
      s += A[i,j]
  c[j] = s
`,
  'intended: along the rows': `c[1:n] = 0
for i = 1 to m
  c[1:n] += A[i,1:n]
`,
  'rows, scalar loop': `for j = 1 to n
  c[j] = 0
for i = 1 to m
  for j = 1 to n
    c[j] += A[i,j]
`,
  'registers x4': regBlock(4),
  'registers x8': regBlock(8),
};

for (const cfg of cfgs) {
  console.log(`\n=== W=${cfg.W} S=${cfg.S} M=${cfg.M}`);
  for (const [label, src] of Object.entries(P)) show(label, pilot(J, { colsums: src }, cfg));
}
