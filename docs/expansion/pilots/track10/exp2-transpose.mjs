// Job 2 candidates: B = transpose of A, out of place (A m-by-n, B n-by-m), both stored by rows.
import { pilot, show, job, mat } from './harness.mjs';

const sizes = (process.argv[2] || '32x32,40x24').split(',').map((s) => s.split('x').map(Number));
const cfgs = JSON.parse(process.argv[3] || '[{"W":8,"S":32,"M":40}]');

const J = job({
  id: 'turn', dims: ['m', 'n'],
  routines: [{ name: 'turn', params: [mat('A', 'in', ['m', 'n']), mat('B', 'out', ['n', 'm'])] }],
  tests(rng) {
    return sizes.map(([m, n]) => ({ name: `${m}x${n}`, dims: { m, n },
      inputs: { A: Array.from({ length: m }, () => Array.from({ length: n }, () => Math.round(rng.uniform(1, 99.99) * 100) / 100)) } }));
  },
});

const blocked = (bi, bj) => `ii = 1
while ii <= m
  jj = 1
  while jj <= n
    for i = ii to min(ii + ${bi - 1}, m)
      for j = jj to min(jj + ${bj - 1}, n)
        B[j,i] = A[i,j]
    jj = jj + ${bj}
  ii = ii + ${bi}
`;
// rows of A in strips of k: for each column j, write B[j, ii:ii+k] from k rows
const strips = (k) => `ii = 1
while ii <= m
  for j = 1 to n
    for i = ii to min(ii + ${k - 1}, m)
      B[j,i] = A[i,j]
  ii = ii + ${k}
`;

const P = {
  'naive: read rows': `for i = 1 to m\n  for j = 1 to n\n    B[j,i] = A[i,j]\n`,
  'naive: write rows': `for j = 1 to n\n  for i = 1 to m\n    B[j,i] = A[i,j]\n`,
  'vector: row to column': `for i = 1 to m\n  B[1:n,i] = A[i,1:n]\n`,
  'vector: column to row': `for j = 1 to n\n  B[j,1:m] = A[1:m,j]\n`,
  'blocks 4x4': blocked(4, 4),
  'blocks 8x8': blocked(8, 8),
  'blocks 16x16': blocked(16, 16),
  'blocks 8x16': blocked(8, 16),
  'strips of 8 rows': strips(8),
  'strips of 4 rows': strips(4),
  'strips of 16 rows': strips(16),
};

for (const cfg of cfgs) {
  console.log(`\n=== W=${cfg.W} S=${cfg.S} M=${cfg.M}`);
  for (const [label, src] of Object.entries(P)) show(label, pilot(J, { turn: src }, cfg));
}
