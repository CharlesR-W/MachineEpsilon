// ONE SWEEP candidates: columns arrive one at a time (driver loads v), each is orthonormalised
// against the columns already in Q (n-by-k, stored by rows) and written into Q[:, j]; R gets column j.
import { pilot, show, job, mat, vec } from './harness.mjs';
import { ref, makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const N = Number(args.n || 64), K = Number(args.k || 8), P = Number(args.p || 4);
const cfgs = JSON.parse(args.cfg || '[{"W":8,"S":32,"M":40}]');
const kappas = (args.kappa || '10,100,300').split(',').map(Number);
const only = args.only ? new RegExp(args.only) : null;

const roundP = (x) => Number(x.toPrecision(P));
/** n-by-k matrix with singular values from 1 down to 1/kappa (geometric), random orientation. */
function conditioned(rng, n, k, kappa) {
  const orth = (m, c) => { // Gram-Schmidt twice in float64
    const M = Array.from({ length: m }, () => Array.from({ length: c }, () => rng.normal()));
    for (let j = 0; j < c; j++) for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < j; i++) { let d = 0; for (let r = 0; r < m; r++) d += M[r][i] * M[r][j]; for (let r = 0; r < m; r++) M[r][j] -= d * M[r][i]; }
      let s = 0; for (let r = 0; r < m; r++) s += M[r][j] ** 2; s = Math.sqrt(s); for (let r = 0; r < m; r++) M[r][j] /= s;
    }
    return M;
  };
  const U = orth(n, k), V = orth(k, k);
  const sig = Array.from({ length: k }, (_, t) => kappa ** (-t / (k - 1)));
  return Array.from({ length: n }, (_, r) => Array.from({ length: k }, (_, c) => roundP(10 * U[r].reduce((s, u, t) => s + u * sig[t] * V[c][t], 0))));
}

function check(test, mem, info) {
  const Q = mem.Q, R = mem.R, A = test.A.map((row) => row.map(roundP));
  let orth = 0;
  for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) {
    let d = 0; for (let r = 0; r < N; r++) d += Q[r][a] * Q[r][b];
    orth = Math.max(orth, Math.abs(d - (a === b ? 1 : 0)));
  }
  let res = 0, an = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < K; c++) {
    let s = 0; for (let t = 0; t <= c; t++) s += Q[r][t] * R[t][c];
    res = Math.max(res, Math.abs(A[r][c] - s)); an = Math.max(an, Math.abs(A[r][c]));
  }
  return { quantity: orth, tolerance: Number(args.tol || 0.01), label: 'orth', message: `orth=${orth.toExponential(2)} recon=${(res / an).toExponential(2)}` };
}

const J = job({
  id: 'sweep', precision: P, dims: ['n', 'k'],
  memory: [mat('Q', 'inout', ['n', 'k']), mat('R', 'inout', ['k', 'k']), vec('v', 'inout', ['n']), vec('h', 'scratch', ['k']), vec('g', 'scratch', ['k'])],
  routines: [{ name: 'addcol', params: [mat('Q', 'inout', ['n', 'k']), mat('R', 'inout', ['k', 'k']), vec('v', 'inout', ['n']), vec('h', 'scratch', ['k']), vec('g', 'scratch', ['k'])] }],
  tests(rng) {
    return kappas.map((kappa) => ({ name: `kappa=${kappa}`, dims: { n: N, k: K }, inputs: {}, A: conditioned(rng.fork('k' + kappa), N, K, kappa) }));
  },
  *driver(ctx, test) {
    for (let j = 1; j <= K; j++) {
      ctx.load('v', test.A.map((row) => row[j - 1]));
      yield* ctx.call('addcol', { j: j });
    }
  },
  check,
});
// the routine gets j as an in scalar
J.routines[0].params.push({ name: 'j', kind: 'scalar', type: 'int', mode: 'in' });

const fin = `nrm = sqrt(dot(v, v))
R[j,j] = nrm
Q[1:n,j] = v / nrm
`;
const P_ = {
  'MGS by columns (4.3)': `for i = 1 to j-1
  t = dot(Q[1:n,i], v)
  R[i,j] = t
  v -= t * Q[1:n,i]
` + fin,
  'MGS fused, scalar loop': `if j > 1
  t = dot(Q[1:n,1], v)
  for i = 1 to j-1
    R[i,j] = t
    t2 = 0
    for r = 1 to n
      v[r] -= t * Q[r,i]
      if i < j-1
        t2 += Q[r,i+1] * v[r]
    t = t2
` + fin,
  'MGS twice by columns': `for i = 1 to j-1
  t = dot(Q[1:n,i], v)
  R[i,j] = t
  v -= t * Q[1:n,i]
for i = 1 to j-1
  t = dot(Q[1:n,i], v)
  R[i,j] += t
  v -= t * Q[1:n,i]
` + fin,
  'CGS once, by rows': `if j > 1
  h[1:j-1] = 0
  for r = 1 to n
    h[1:j-1] += v[r] * Q[r,1:j-1]
  for r = 1 to n
    v[r] -= dot(Q[r,1:j-1], h[1:j-1])
  for i = 1 to j-1
    R[i,j] = h[i]
` + fin,
  'CGS twice, by rows': `if j > 1
  h[1:j-1] = 0
  for r = 1 to n
    h[1:j-1] += v[r] * Q[r,1:j-1]
  for r = 1 to n
    v[r] -= dot(Q[r,1:j-1], h[1:j-1])
  g[1:j-1] = 0
  for r = 1 to n
    g[1:j-1] += v[r] * Q[r,1:j-1]
  for r = 1 to n
    v[r] -= dot(Q[r,1:j-1], g[1:j-1])
  for i = 1 to j-1
    R[i,j] = h[i] + g[i]
` + fin,
  'CGS twice, fused sweeps': `if j > 1
  h[1:j-1] = 0
  for r = 1 to n
    h[1:j-1] += v[r] * Q[r,1:j-1]
  g[1:j-1] = 0
  for r = 1 to n
    v[r] -= dot(Q[r,1:j-1], h[1:j-1])
    g[1:j-1] += v[r] * Q[r,1:j-1]
  for r = 1 to n
    v[r] -= dot(Q[r,1:j-1], g[1:j-1])
  for i = 1 to j-1
    R[i,j] = h[i] + g[i]
` + fin,
  'MGS twice fused': `for pass = 1 to 2
  if j > 1
    t = dot(Q[1:n,1], v)
    for i = 1 to j-1
      if pass == 1
        R[i,j] = t
      else
        R[i,j] += t
      t2 = 0
      for r = 1 to n
        v[r] -= t * Q[r,i]
        if i < j-1
          t2 += Q[r,i+1] * v[r]
      t = t2
` + fin,
  'CGS once by columns (dots)': `for i = 1 to j-1
  h[i] = dot(Q[1:n,i], v)
for i = 1 to j-1
  v -= h[i] * Q[1:n,i]
  R[i,j] = h[i]
` + fin,
};

for (const cfg of cfgs) {
  console.log(`\n=== n=${N} k=${K} p=${P} W=${cfg.W} S=${cfg.S} M=${cfg.M}`);
  for (const [label, src] of Object.entries(P_)) {
    if (only && !only.test(label)) continue;
    try {
      const res = pilot(J, { addcol: src }, cfg);
      for (const d of res.decks) console.log(`${label.padEnd(30)} ${d.name.padEnd(12)} err=${Number.isFinite(d.error) ? d.error.toFixed(2) : d.error} ${d.message} arith=${d.cycles} misses=${d.misses} [${Object.entries(d.byArray).map(([a, b]) => a + ':' + b).join(' ')}] total=${d.total}${d.fault ? ' FAULT ' + d.fault : ''}`);
    } catch (e) { console.log(label, 'ERROR', e.message); }
  }
}
