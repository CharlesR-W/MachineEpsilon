// Job 4 candidates: C = A·B, all n-by-n, stored by rows; w and W2 are spare scratch.
import { pilot, show, job, mat, vec } from './harness.mjs';

const sizes = (process.argv[2] || '24').split(',').map(Number);
const cfgs = JSON.parse(process.argv[3] || '[{"W":8,"S":32,"M":40}]');
const only = process.argv[4] ? new RegExp(process.argv[4]) : null;

const r2 = (x) => Math.round(x * 100) / 100;
const J = job({
  id: 'product', dims: ['n'],
  memory: [mat('A', 'in'), mat('B', 'in'), mat('C', 'out'), vec('w', 'scratch', ['n'])],
  routines: [
    { name: 'product', params: [mat('A', 'in'), mat('B', 'in'), mat('C', 'out'), vec('w', 'scratch', ['n'])] },
    { name: 'eight', params: [mat('A', 'in', ['n', 'n']), mat('X', 'in', ['n', 'k']), mat('Y', 'out', ['n', 'k'])] },
  ],
  tests(rng) {
    return sizes.map((n) => ({ name: `n=${n}`, dims: { n },
      inputs: { A: Array.from({ length: n }, () => Array.from({ length: n }, () => r2(rng.uniform(-9.99, 9.99)))),
        B: Array.from({ length: n }, () => Array.from({ length: n }, () => r2(rng.uniform(-9.99, 9.99)))) } }));
  },
});

const EIGHT = `for i = 1 to n\n  Y[i,1:k] = 0\n  for j = 1 to n\n    Y[i,1:k] += A[i,j] * X[j,1:k]\n`;

const tiles = (b) => `for i = 1 to n
  C[i,1:n] = 0
ii = 1
while ii <= n
  jj = 1
  while jj <= n
    kk = 1
    while kk <= n
      for i = ii to min(ii + ${b - 1}, n)
        for k = kk to min(kk + ${b - 1}, n)
          a = A[i,k]
          C[i,jj:min(jj + ${b - 1}, n)] += a * B[k,jj:min(jj + ${b - 1}, n)]
      kk = kk + ${b}
    jj = jj + ${b}
  ii = ii + ${b}
`;
// strips of columns of B and C (width s): for each strip, row-wise product
const strips = (s) => `jj = 1
while jj <= n
  je = min(jj + ${s - 1}, n)
  for i = 1 to n
    C[i,jj:je] = 0
    for k = 1 to n
      C[i,jj:je] += A[i,k] * B[k,jj:je]
  jj = jj + ${s}
`;
// strips of columns of B (width s) and of k (height h): C strip updated piece by piece
const stripsK = (s, h) => `for i = 1 to n
  C[i,1:n] = 0
jj = 1
while jj <= n
  je = min(jj + ${s - 1}, n)
  kk = 1
  while kk <= n
    ke = min(kk + ${h - 1}, n)
    for i = 1 to n
      for k = kk to ke
        C[i,jj:je] += A[i,k] * B[k,jj:je]
    kk = kk + ${h}
  jj = jj + ${s}
`;
// several rows of C at a time (row panel of r rows), ikj inside
const rowPanel = (r) => `ii = 1
while ii <= n
  ie = min(ii + ${r - 1}, n)
  for i = ii to ie
    C[i,1:n] = 0
  for k = 1 to n
    for i = ii to ie
      C[i,1:n] += A[i,k] * B[k,1:n]
  ii = ii + ${r}
`;
// register blocking: 2x2 block of C in scalars over k (dot-product form)
const P = {
  'ijk: dot with a column of B': `for i = 1 to n\n  for j = 1 to n\n    C[i,j] = dot(A[i,1:n], B[1:n,j])\n`,
  'ijk scalar loop': `for i = 1 to n\n  for j = 1 to n\n    s = 0\n    for k = 1 to n\n      s = s + A[i,k] * B[k,j]\n    C[i,j] = s\n`,
  'jik: column of B copied to w': `for j = 1 to n\n  w[1:n] = B[1:n,j]\n  for i = 1 to n\n    C[i,j] = dot(A[i,1:n], w)\n`,
  'ikj: rows of B': `for i = 1 to n\n  C[i,1:n] = 0\n  for k = 1 to n\n    C[i,1:n] += A[i,k] * B[k,1:n]\n`,
  'kij: rank-one updates': `for i = 1 to n\n  C[i,1:n] = 0\nfor k = 1 to n\n  for i = 1 to n\n    C[i,1:n] += A[i,k] * B[k,1:n]\n`,
  'jki: columns': `for i = 1 to n\n  C[i,1:n] = 0\nfor j = 1 to n\n  for k = 1 to n\n    C[1:n,j] += B[k,j] * A[1:n,k]\n`,
  'row panel 2': rowPanel(2),
  'row panel 3': rowPanel(3),
  'row panel 4': rowPanel(4),
  'row panel 6': rowPanel(6),
  'strips of 8 (own loops)': strips(8),
  'strips of 4': strips(4),
  'strips of 16': strips(16),
  'strips via eight()': `j = 1\nwhile j + 7 <= n\n  eight(A, B[1:n,j:j+7], C[1:n,j:j+7])\n  j = j + 8\n`,
  'tiles 4': tiles(4),
  'tiles 8': tiles(8),
  'tiles 12': tiles(12),
  'strips 8, k in 8s': stripsK(8, 8),
  'strips 8, k in 16s': stripsK(8, 16),
  'strips 16, k in 8s': stripsK(16, 8),
};

for (const cfg of cfgs) {
  console.log(`\n=== W=${cfg.W} S=${cfg.S} M=${cfg.M}`);
  for (const [label, src] of Object.entries(P)) {
    if (only && !only.test(label)) continue;
    try { show(label, pilot(J, { product: src, eight: EIGHT }, cfg)); } catch (e) { console.log(label, 'ERROR', e.message); }
  }
}
