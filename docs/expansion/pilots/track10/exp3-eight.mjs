// Job 3 candidates: Y = A·X with X n-by-8 (eight right-hand sides as columns), all stored by rows.
import { pilot, show, job, mat, vec } from './harness.mjs';

const sizes = (process.argv[2] || '24,16').split(',').map(Number);
const cfgs = JSON.parse(process.argv[3] || '[{"W":8,"S":32,"M":40}]');
const K = Number(process.argv[4] || 8);

const r2 = (x) => Math.round(x * 100) / 100;
const J = job({
  id: 'eight', dims: ['n', 'k'],
  routines: [
    { name: 'eight', params: [mat('A', 'in', ['n', 'n']), mat('X', 'in', ['n', 'k']), mat('Y', 'out', ['n', 'k']), vec('w', 'scratch', ['n'])] },
    { name: 'mv', params: [mat('A', 'in', ['n', 'n']), vec('x', 'in', ['n']), vec('y', 'out', ['n'])] },
  ],
  tests(rng) {
    return sizes.map((n) => ({ name: `n=${n}`, dims: { n, k: K },
      inputs: { A: Array.from({ length: n }, () => Array.from({ length: n }, () => r2(rng.uniform(-9.99, 9.99)))),
        X: Array.from({ length: n }, () => Array.from({ length: K }, () => r2(rng.uniform(-9.99, 9.99)))) } }));
  },
});

const MV_ROWS = `for i = 1 to n\n  s = 0\n  for j = 1 to n\n    s = s + A[i,j] * x[j]\n  y[i] = s\n`;
const MV_COLS = `for i = 1 to n\n  y[i] = 0\nfor j = 1 to n\n  for i = 1 to n\n    y[i] += A[i,j] * x[j]\n`;

const P = {
  'naive: eight calls of a row matvec': [`for j = 1 to k\n  mv(A, X[1:n,j], Y[1:n,j])\n`, MV_ROWS],
  'eight calls, column matvec (Bureau)': [`for j = 1 to k\n  mv(A, X[1:n,j], Y[1:n,j])\n`, MV_COLS],
  'eight calls via a copy in w': [`for j = 1 to k\n  w[1:n] = X[1:n,j]\n  mv(A, w, Y[1:n,j])\n`, MV_ROWS],
  'intended: each row of A once': [`for i = 1 to n\n  Y[i,1:k] = 0\n  for j = 1 to n\n    Y[i,1:k] += A[i,j] * X[j,1:k]\n`, MV_ROWS],
  'row of A, eight dots': [`for i = 1 to n\n  for j = 1 to k\n    Y[i,j] = dot(A[i,1:n], X[1:n,j])\n`, MV_ROWS],
  'scalar loops i,j,t': [`for i = 1 to n\n  for t = 1 to k\n    Y[i,t] = 0\n  for j = 1 to n\n    a = A[i,j]\n    for t = 1 to k\n      Y[i,t] += a * X[j,t]\n`, MV_ROWS],
  'j outer (rank-one updates)': [`for i = 1 to n\n  Y[i,1:k] = 0\nfor j = 1 to n\n  for i = 1 to n\n    Y[i,1:k] += A[i,j] * X[j,1:k]\n`, MV_ROWS],
};

for (const cfg of cfgs) {
  console.log(`\n=== W=${cfg.W} S=${cfg.S} M=${cfg.M} k=${K}`);
  for (const [label, [src, mv]] of Object.entries(P)) show(label, pilot(J, { eight: src, mv }, cfg));
}
