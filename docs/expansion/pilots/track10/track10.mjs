// Track 10 · The drum: the six jobs as the design specifies them (decks, checks, caps) and every
// program piloted against them (old 1-based order code, which the engine on master parses; the
// design shows the NumPy-style equivalents). Run with calibrate.mjs.
import { job, mat, vec } from './harness.mjs';
import { ref, fp } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';

// ---- 4-digit emulation with the engine's own arithmetic, for screening random decks (round 3)
const F = (x) => fp.fromValue(x, P), N_ = (x) => fp.toNumber(x);
const fadd = (a, b) => fp.add(a, b, P), fsub = (a, b) => fp.sub(a, b, P), fmul = (a, b) => fp.mul(a, b, P), fdiv = (a, b) => fp.div(a, b, P);
/** ERROR of the Bureau's reference elimination (right-looking, largest pivot, one step at a time) at 4 digits. */
export function luReferenceError(A0) {
  const n = A0.length, A = A0.map((r) => r.map(F)), p = [...Array(n).keys()];
  for (let k = 0; k < n - 1; k++) {
    let q = k; for (let i = k + 1; i < n; i++) if (Math.abs(N_(A[i][k])) > Math.abs(N_(A[q][k]))) q = i;
    [A[k], A[q]] = [A[q], A[k]]; [p[k], p[q]] = [p[q], p[k]];
    if (N_(A[k][k]) === 0) return Infinity;
    for (let i = k + 1; i < n; i++) { A[i][k] = fdiv(A[i][k], A[k][k]); for (let j = k + 1; j < n; j++) A[i][j] = fsub(A[i][j], fmul(A[i][k], A[k][j])); }
  }
  const L = A.map((r) => r.map(N_)); let worst = 0, an = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let s = 0; for (let t = 0; t <= Math.min(i, j); t++) s += (t === i ? 1 : L[i][t]) * L[t][j];
    worst = Math.max(worst, Math.abs(A0[p[i]][j] - s)); an = Math.max(an, Math.abs(A0[p[i]][j]));
  }
  return (an === 0 ? 0 : worst / an) / 0.02;
}
/** ERROR of the Bureau's reference (classical Gram-Schmidt twice, by rows, plain sum of squares) at 4 digits, worst over prefixes. */
export function sweepReferenceError(A) {
  const n = A.length, k = A[0].length, Q = Array.from({ length: n }, () => Array(k).fill(0)), R = Array.from({ length: k }, () => Array(k).fill(0));
  let worst = 0;
  for (let j = 0; j < k; j++) {
    const v = A.map((row) => F(row[j]));
    const rr = Array(j + 1).fill(null).map(() => F(0));
    for (let rep = 0; rep < 2 && j > 0; rep++) {
      const h = Array(j).fill(null).map(() => F(0));
      for (let r = 0; r < n; r++) for (let i = 0; i < j; i++) h[i] = fadd(h[i], fmul(v[r], F(Q[r][i])));
      for (let r = 0; r < n; r++) { let d = fmul(F(Q[r][0]), h[0]); for (let i = 1; i < j; i++) d = fadd(d, fmul(F(Q[r][i]), h[i])); v[r] = fsub(v[r], d); }
      for (let i = 0; i < j; i++) rr[i] = rep === 0 ? h[i] : fadd(rr[i], h[i]);
    }
    let ss = fmul(v[0], v[0]); for (let r = 1; r < n; r++) ss = fadd(ss, fmul(v[r], v[r]));
    if (N_(ss) === 0) return Infinity;
    const nrm = fp.sqrt(ss, P); rr[j] = nrm;
    for (let r = 0; r < n; r++) Q[r][j] = N_(fdiv(v[r], nrm));
    for (let i = 0; i <= j; i++) R[i][j] = N_(rr[i]);
    worst = Math.max(worst, prefixError({ dims: { n }, A }, Q, R, j + 1));
  }
  return worst / 0.01;
}
export const SCREEN = 0.5; // a random deck is kept only if the Bureau's reference has ERROR <= 0.5 on it
export const screenStats = { panels: { drawn: 0, kept: 0, failedScreen: 0 }, sweep: { drawn: 0, kept: 0, failedScreen: 0 } };

const P = 4;
const rp = (x) => Number(Number(x).toPrecision(P));
const W = 8;
export const linesOf = (rows, cols = 1) => rows * Math.ceil(cols / W); // a matrix: rows x lines per row; a vector: linesOf(1, n)
const randMat = (rng, m, n, lo, hi, dec = 2) => Array.from({ length: m }, () => Array.from({ length: n }, () => rp(Math.round(rng.uniform(lo, hi) * 10 ** dec) / 10 ** dec)));
const verdict = (q, tol, label) => ({ quantity: q, tolerance: tol, label });

// =================================================================== 10.1 ROWS OR COLUMNS
export const rowsOrColumns = {
  ...job({
    id: 'rows-or-columns', dims: ['m', 'n'],
    routines: [{ name: 'totals', params: [mat('A', 'in', ['m', 'n']), vec('c', 'out', ['n'])] }],
    tests(rng) {
      const d = (name, A, extra = {}) => ({ name, dims: { m: A.length, n: A[0].length }, inputs: { A, ...extra } });
      const decks = [
        d('three weeks', [[12.5, 3, 40, 7.25], [10, 3.5, 38, 7], [11.75, 2.5, 41.5, 6.5]]),
        d('one account', [[4], [7.5], [3], [9.25], [1], [6]]),
        d('old numbers in c', [[1, 2, 3], [4, 5, 6]], { c: [99, 99, 99] }),
        d('a closed account', [[3.5, 0, 2], [1.25, 0, 4], [6, 0, 0.5], [2, 0, 1]], { c: [99, 99, 99] }),
        d('short ledger', randMat(rng, 8, 24, -99.99, 99.99)),
        d('long ledger', randMat(rng, 64, 16, -99.99, 99.99)),
        d('long, odd width', randMat(rng, 61, 13, -99.99, 99.99)),
      ];
      for (let k = 0; k < 3; k++) { const m = rng.int(40, 64), n = rng.int(9, 24); decks.push(d(`random, ${m} by ${n}`, randMat(rng, m, n, -99.99, 99.99))); }
      return decks;
    },
    check(test, mem, info) {
      const A = info.loaded.A, m = A.length, n = A[0].length; let worst = 0, zeroBad = 0;
      for (let j = 0; j < n; j++) { let s = 0, a = 0; for (let i = 0; i < m; i++) { s += A[i][j]; a += Math.abs(A[i][j]); }
        if (a === 0) { if (mem.c[j] !== 0) zeroBad++; } else worst = Math.max(worst, Math.abs(mem.c[j] - s) / a); }
      if (zeroBad) return { ok: false, message: `${zeroBad} all-zero column(s) not totalled as 0` };
      return verdict(worst, 0.04, 'worst total, error in % of the sum of sizes');
    },
  }),
  // cap: m·n + 150 per line of A and c + 1,000 (each line may come from the drum 1.5 times)
  cap: (t) => { const { m, n } = t.dims; return m * n + 150 * (linesOf(m, n) + linesOf(1, n)) + 1000; },
};
const regBlock = (k) => {
  const names = Array.from({ length: k }, (_, t) => `s${t}`);
  return `j = 1
while j + ${k - 1} <= n
${names.map((s) => `  ${s} = 0`).join('\n')}
  for i = 1 to m
${names.map((s, t) => `    ${s} += A[i,j+${t}]`).join('\n')}
${names.map((s, t) => `  c[j+${t}] = ${s}`).join('\n')}
  j = j + ${k}
if j <= n
  c[j:n] = 0
  for i = 1 to m
    c[j:n] += A[i,j:n]
`;
};
const regBlockSnake = (k) => {
  const names = Array.from({ length: k }, (_, t) => `s${t}`);
  return `j = 1
g = 0
while j + ${k - 1} <= n
${names.map((s) => `  ${s} = 0`).join('\n')}
  for ii = 1 to m
    i = ii
    if mod(g, 2) == 1
      i = m + 1 - ii
${names.map((s, t) => `    ${s} += A[i,j+${t}]`).join('\n')}
${names.map((s, t) => `  c[j+${t}] = ${s}`).join('\n')}
  j = j + ${k}
  g = g + 1
if j <= n
  c[j:n] = 0
  for ii = 1 to m
    i = ii
    if mod(g, 2) == 1
      i = m + 1 - ii
    c[j:n] += A[i,j:n]
`;
};
rowsOrColumns.programs = {
  intended: { src: { totals: `c[1:n] = 0\nfor i = 1 to m\n  c[1:n] += A[i,1:n]\n` }, expect: 'pass' },
  'naive: down each column': { src: { totals: `for j = 1 to n\n  s = 0\n  for i = 1 to m\n    s += A[i,j]\n  c[j] = s\n` }, expect: 'fail', failsOn: 'long ledger' },
  'down each column with dot and a column of ones?': null,
  'snake: down, then up': { src: { totals: `for j = 1 to n\n  s = 0\n  if mod(j, 2) == 1\n    for i = 1 to m\n      s += A[i,j]\n  else\n    for i = m downto 1\n      s += A[i,j]\n  c[j] = s\n` }, expect: 'fail', failsOn: 'long ledger' },
  'along rows, scalar loop': { src: { totals: `for j = 1 to n\n  c[j] = 0\nfor i = 1 to m\n  for j = 1 to n\n    c[j] += A[i,j]\n` }, expect: 'pass' },
  'eight registers per group of columns': { src: { totals: regBlock(8) }, expect: 'pass' },
  'four registers per group of columns': { src: { totals: regBlock(4) }, expect: 'fail', failsOn: 'long ledger' },
  'two columns per walk': { src: { totals: regBlock(2) }, expect: 'fail', failsOn: 'long ledger' },
  'two columns per walk, snake': { src: { totals: regBlockSnake(2) }, expect: 'fail', failsOn: 'long ledger' },
  'four registers per group, snake (leftover too)': { src: { totals: regBlockSnake(4) }, expect: 'pass' },
};
delete rowsOrColumns.programs['down each column with dot and a column of ones?'];

// =================================================================== 10.2 TURN THE TABLE
export const turnTheTable = {
  ...job({
    id: 'turn-the-table', dims: ['m', 'n'],
    routines: [{ name: 'turn', params: [mat('A', 'in', ['m', 'n']), mat('B', 'out', ['n', 'm']), vec('w', 'scratch', ['m'])] }],
    tests(rng) {
      const d = (name, A, extra = {}) => ({ name, dims: { m: A.length, n: A[0].length }, inputs: { A, ...extra } });
      const decks = [
        d('two by three', [[1, 2, 3], [4, 5, 6]]),
        d('one row', [[3, 1, 4, 1, 5, 9, 2]]),
        d('one column', [[2], [7], [1], [8], [2], [8], [1], [8], [3]]),
        d('old numbers in B', [[1, 2], [3, 4], [5, 6]], { B: [[9, 9, 9], [9, 9, 9]] }),
        d('square, 64', randMat(rng, 64, 64, -99.99, 99.99)),
        d('wide, 56 by 64', randMat(rng, 56, 64, -99.99, 99.99)),
        d('tall, 64 by 56', randMat(rng, 64, 56, -99.99, 99.99)),
        d('odd sizes, 59 by 61', randMat(rng, 59, 61, -99.99, 99.99)),
      ];
      for (let k = 0; k < 2; k++) { const m = rng.int(50, 64), n = rng.int(50, 64); decks.push(d(`random, ${m} by ${n}`, randMat(rng, m, n, -99.99, 99.99))); }
      return decks;
    },
    check(test, mem, info) {
      const A = info.loaded.A, m = A.length, n = A[0].length; let bad = 0;
      for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) if (mem.B[j][i] !== A[i][j]) bad++;
      return bad ? { ok: false, message: `${bad} entries of B differ` } : verdict(0, 1, 'entries wrong');
    },
  }),
  // allowance: 160 per line of A and B + 1,000 (no arithmetic)
  cap: (t) => 160 * (linesOf(t.dims.m, t.dims.n) + linesOf(t.dims.n, t.dims.m)) + 1000,
};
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
const bands = (k) => `ii = 1
while ii <= m
  ie = min(ii + ${k - 1}, m)
  for j = 1 to n
    B[j,ii:ie] = A[ii:ie,j]
  ii = ii + ${k}
`;
turnTheTable.programs = {
  intended: { src: { turn: blocked(8, 8) }, expect: 'pass' },
  'naive: along the rows of A': { src: { turn: `for i = 1 to m\n  for j = 1 to n\n    B[j,i] = A[i,j]\n` }, expect: 'fail', failsOn: 'square, 64' },
  'along the rows of B': { src: { turn: `for j = 1 to n\n  for i = 1 to m\n    B[j,i] = A[i,j]\n` }, expect: 'fail', failsOn: 'square, 64' },
  'vector unit, row to column': { src: { turn: `for i = 1 to m\n  B[1:n,i] = A[i,1:n]\n` }, expect: 'fail', failsOn: 'square, 64' },
  'bands of 8 rows of A': { src: { turn: bands(8) }, expect: 'pass' },
  'bands of 16 rows of A': { src: { turn: bands(16) }, expect: 'pass' },
  'bands of 4 rows of A': { src: { turn: bands(4) }, expect: 'pass' },
  'squares of 4': { src: { turn: blocked(4, 4) }, expect: 'pass' },
  'squares of 16': { src: { turn: blocked(16, 16) }, expect: 'pass' },
  'squares of 32': { src: { turn: blocked(32, 32) }, expect: 'fail', failsOn: 'square, 64' },
  'snake: along the rows of A, alternate direction': { src: { turn: `for i = 1 to m\n  for jj = 1 to n\n    j = jj\n    if mod(i, 2) == 0\n      j = n+1-jj\n    B[j,i] = A[i,j]\n` }, expect: 'fail', failsOn: 'square, 64' },
  'copy a column of A into w, then a row of B': { src: { turn: `for j = 1 to n\n  w[1:m] = A[1:m,j]\n  B[j,1:m] = w[1:m]\n` }, expect: 'fail', failsOn: 'square, 64' },
  'eight registers down a column': { src: { turn: `ii = 1
while ii + 7 <= m
  for j = 1 to n
    s1 = A[ii,j]
    s2 = A[ii+1,j]
    s3 = A[ii+2,j]
    s4 = A[ii+3,j]
    s5 = A[ii+4,j]
    s6 = A[ii+5,j]
    s7 = A[ii+6,j]
    s8 = A[ii+7,j]
    B[j,ii] = s1
    B[j,ii+1] = s2
    B[j,ii+2] = s3
    B[j,ii+3] = s4
    B[j,ii+4] = s5
    B[j,ii+5] = s6
    B[j,ii+6] = s7
    B[j,ii+7] = s8
  ii = ii + 8
for i = ii to m
  for j = 1 to n
    B[j,i] = A[i,j]
` }, expect: 'pass' },
};

// =================================================================== 10.3 EIGHT AT ONCE
const matvecErr = (A, X, Y) => { // per entry |Y - AX| / sum |A_ij X_jt|; a zero-scale entry must be exactly 0
  let worst = 0, zeroBad = 0;
  for (let i = 0; i < A.length; i++) for (let t = 0; t < X[0].length; t++) {
    let s = 0, a = 0; for (let j = 0; j < X.length; j++) { s += A[i][j] * X[j][t]; a += Math.abs(A[i][j] * X[j][t]); }
    if (a === 0) { if (Y[i][t] !== 0) zeroBad++; } else worst = Math.max(worst, Math.abs(Y[i][t] - s) / a);
  }
  return { worst, zeroBad };
};
const matvecVerdict = (A, X, Y) => { const { worst, zeroBad } = matvecErr(A, X, Y);
  return zeroBad ? { ok: false, message: `${zeroBad} entries whose terms are all zero are not 0` } : verdict(worst, 0.02, 'worst entry'); };
export const eightAtOnce = {
  ...job({
    id: 'eight-at-once', dims: ['n', 'k'],
    routines: [{ name: 'eight', params: [mat('A', 'in', ['n', 'n']), mat('X', 'in', ['n', 'k']), mat('Y', 'out', ['n', 'k']), vec('w', 'scratch', ['n'])] }],
    tests(rng) {
      const d = (name, A, X, extra = {}) => ({ name, dims: { n: A.length, k: X[0].length }, inputs: { A, X, ...extra } });
      const decks = [
        d('two by two, two columns', [[2, 1], [1, 3]], [[1, 0], [0, 1]]),
        d('three by three, one column', [[1, 2, 3], [4, 5, 6], [7, 8, 10]], [[1], [1], [1]]),
        d('old numbers in Y', [[1, 2], [3, 4]], [[1, 2, 3], [4, 5, 6]], { Y: [[9, 9, 9], [9, 9, 9]] }),
        d('a zero row, a zero column', [[1, 2, 3], [0, 0, 0], [4, 0.5, 6]], [[1, 0, 2], [3, 0, 1], [0.5, 0, 2]], { Y: [[9, 9, 9], [9, 9, 9], [9, 9, 9]] }),
        d('full size, 24', randMat(rng, 24, 24, -9.99, 9.99), randMat(rng, 24, 8, -9.99, 9.99)),
        d('odd size, 21', randMat(rng, 21, 21, -9.99, 9.99), randMat(rng, 21, 8, -9.99, 9.99)),
        d('five columns, 24', randMat(rng, 24, 24, -9.99, 9.99), randMat(rng, 24, 5, -9.99, 9.99)),
        d('one column, 24', randMat(rng.fork('one'), 24, 24, -9.99, 9.99), randMat(rng.fork('one-x'), 24, 1, -9.99, 9.99)),
      ];
      for (let q = 0; q < 2; q++) { const n = rng.int(16, 24); decks.push(d(`random, n = ${n}`, randMat(rng, n, n, -9.99, 9.99), randMat(rng, n, 8, -9.99, 9.99))); }
      return decks;
    },
    check(test, mem, info) { return matvecVerdict(info.loaded.A, info.loaded.X, mem.Y); },
  }),
  // cap: 2·n²·k (the arithmetic) + 200 per line of A, X and Y + 1,000
  cap: (t) => { const { n, k } = t.dims; return 2 * n * n * k + 200 * (linesOf(n, n) + 2 * linesOf(n, k)) + 1000; },
};
eightAtOnce.programs = {
  intended: { src: { eight: `for i = 1 to n\n  Y[i,1:k] = 0\n  for j = 1 to n\n    Y[i,1:k] += A[i,j] * X[j,1:k]\n` }, expect: 'pass' },
  'naive: one column at a time': { src: { eight: `for t = 1 to k\n  for i = 1 to n\n    s = 0\n    for j = 1 to n\n      s = s + A[i,j] * X[j,t]\n    Y[i,t] = s\n` }, expect: 'fail', failsOn: 'full size, 24' },
  'one column at a time, dot': { src: { eight: `for t = 1 to k\n  for i = 1 to n\n    Y[i,t] = dot(A[i,1:n], X[1:n,t])\n` }, expect: 'fail', failsOn: 'full size, 24' },
  'one column at a time, by columns of A': { src: { eight: `for t = 1 to k\n  Y[1:n,t] = 0\n  for j = 1 to n\n    Y[1:n,t] += X[j,t] * A[1:n,j]\n` }, expect: 'fail', failsOn: 'full size, 24' },
  'row of A, eight dots': { src: { eight: `for i = 1 to n\n  for t = 1 to k\n    Y[i,t] = dot(A[i,1:n], X[1:n,t])\n` }, expect: 'pass' },
  'eight registers per row': { src: { eight: `for i = 1 to n
  for t = 1 to k
    Y[i,t] = 0
  for j = 1 to n
    a = A[i,j]
    for t = 1 to k
      Y[i,t] += a * X[j,t]
` }, expect: 'pass' },
  'rank-one updates (j outer)': { src: { eight: `for i = 1 to n\n  Y[i,1:k] = 0\nfor j = 1 to n\n  for i = 1 to n\n    Y[i,1:k] += A[i,j] * X[j,1:k]\n` }, expect: 'fail', failsOn: 'full size, 24' },
  'one column at a time, snake': { src: { eight: `for t = 1 to k\n  for ii = 1 to n\n    i = ii\n    if mod(t, 2) == 0\n      i = n+1-ii\n    Y[i,t] = dot(A[i,1:n], X[1:n,t])\n` }, expect: 'fail', failsOn: 'full size, 24' },
  'two columns at a time, snake': { src: { eight: `t = 1
g = 0
while t <= k
  te = min(t + 1, k)
  for ii = 1 to n
    i = ii
    if mod(g, 2) == 1
      i = n+1-ii
    Y[i,t:te] = 0
    for j = 1 to n
      Y[i,t:te] += A[i,j] * X[j,t:te]
  t = t + 2
  g = g + 1
` }, expect: 'fail', failsOn: 'full size, 24' },
  'copy a column of X into w, then dots': { src: { eight: `for t = 1 to k\n  w[1:n] = X[1:n,t]\n  for i = 1 to n\n    Y[i,t] = dot(A[i,1:n], w[1:n])\n` }, expect: 'fail', failsOn: 'full size, 24' },
  'two columns at a time': { src: { eight: `t = 1
while t <= k
  te = min(t + 1, k)
  for i = 1 to n
    Y[i,t:te] = 0
    for j = 1 to n
      Y[i,t:te] += A[i,j] * X[j,t:te]
  t = t + 2
` }, expect: 'fail', failsOn: 'full size, 24' },
  'Bureau stand-in: four columns at a time': { src: { eight: `t = 1
while t <= k
  te = min(t + 3, k)
  for i = 1 to n
    Y[i,t:te] = 0
    for j = 1 to n
      Y[i,t:te] += A[i,j] * X[j,t:te]
  t = t + 4
` }, expect: 'pass' },
};

// =================================================================== 10.4 PRODUCT OF TABLES
const EIGHT = eightAtOnce.programs.intended.src.eight;
export const productOfTables = {
  ...job({
    id: 'product-of-tables', dims: ['n'],
    memory: [mat('A', 'in'), mat('B', 'in'), mat('C', 'out'), vec('w', 'scratch', ['n'])],
    routines: [
      { name: 'product', params: [mat('A', 'in'), mat('B', 'in'), mat('C', 'out'), vec('w', 'scratch', ['n'])] },
      // stands for the library routine eight (job 10.3), callable on a strip of B and C
      { name: 'eight', params: [mat('A', 'in', ['n', 'n']), mat('X', 'in', ['n', 'k']), mat('Y', 'out', ['n', 'k']), vec('w', 'scratch', ['n'])] },
    ],
    tests(rng) {
      const d = (name, A, B, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, B, ...extra } });
      const decks = [
        d('two by two', [[1, 2], [3, 4]], [[5, 6], [7, 8]]),
        d('three by three', [[2, 0, 1], [1, 3, 0], [0, 1, 4]], [[1, 1, 0], [0, 2, 1], [3, 0, 1]]),
        d('old numbers in C', [[1, 0], [0, 1]], [[2, 3], [4, 5]], { C: [[9, 9], [9, 9]] }),
        d('zero rows and columns', [[1, 2, 3], [0, 0, 0], [4, 0.5, 6]], [[1, 0, 2], [3, 0, 1], [0.5, 0, 2]], { C: [[9, 9, 9], [9, 9, 9], [9, 9, 9]] }),
        d('full size, 24', randMat(rng, 24, 24, -9.99, 9.99), randMat(rng, 24, 24, -9.99, 9.99)),
        d('odd size, 21', randMat(rng, 21, 21, -9.99, 9.99), randMat(rng, 21, 21, -9.99, 9.99)),
        d('half size, 16', randMat(rng, 16, 16, -9.99, 9.99), randMat(rng, 16, 16, -9.99, 9.99)),
      ];
      for (let q = 0; q < 2; q++) { const n = rng.int(17, 24); decks.push(d(`random, n = ${n}`, randMat(rng, n, n, -9.99, 9.99), randMat(rng, n, n, -9.99, 9.99))); }
      return decks;
    },
    check(test, mem, info) { return matvecVerdict(info.loaded.A, info.loaded.B, mem.C); },
  }),
  // allowance: 2·n³ (the arithmetic) + 350 per line of A, B and C + 1,000
  cap: (t) => { const n = t.dims.n; return 2 * n ** 3 + 350 * 3 * linesOf(n, n) + 1000; },
};
const strips = (s) => `jj = 1
while jj <= n
  je = min(jj + ${s - 1}, n)
  for i = 1 to n
    C[i,jj:je] = 0
    for k = 1 to n
      C[i,jj:je] += A[i,k] * B[k,jj:je]
  jj = jj + ${s}
`;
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
          C[i,jj:min(jj + ${b - 1}, n)] += A[i,k] * B[k,jj:min(jj + ${b - 1}, n)]
      kk = kk + ${b}
    jj = jj + ${b}
  ii = ii + ${b}
`;
const regTile = (r) => { // r rows of C times 8 columns held in r*8 scalars
  const L = [];
  L.push('ii = 1', `while ii + ${r - 1} <= n`, '  jj = 1', '  while jj + 7 <= n');
  for (let a = 0; a < r; a++) for (let b = 0; b < 8; b++) L.push(`    c${a}${b} = 0`);
  L.push('    for k = 1 to n');
  for (let a = 0; a < r; a++) { L.push(`      a${a} = A[ii+${a},k]`); }
  for (let b = 0; b < 8; b++) { L.push(`      b${b} = B[k,jj+${b}]`); for (let a = 0; a < r; a++) L.push(`      c${a}${b} += a${a} * b${b}`); }
  for (let a = 0; a < r; a++) for (let b = 0; b < 8; b++) L.push(`    C[ii+${a},jj+${b}] = c${a}${b}`);
  L.push('    jj = jj + 8', '  ii = ii + ' + r);
  // leftovers: rows below the last full block (all columns), then the last columns of the blocked rows
  L.push('i0 = ii', 'j0 = n - mod(n, 8) + 1',
    'for i = i0 to n', '  C[i,1:n] = 0', '  for k = 1 to n', '    C[i,1:n] += A[i,k] * B[k,1:n]',
    'if j0 <= n', '  for i = 1 to i0-1', '    C[i,j0:n] = 0', '    for k = 1 to n', '      C[i,j0:n] += A[i,k] * B[k,j0:n]');
  return L.join('\n') + '\n';
};
productOfTables.programs = {
  intended: { src: { product: strips(8), eight: EIGHT }, expect: 'pass' },
  'naive: 10.3 eight on all of B (rows of B)': { src: { product: `for i = 1 to n\n  C[i,1:n] = 0\n  for k = 1 to n\n    C[i,1:n] += A[i,k] * B[k,1:n]\n`, eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'strips via eight()': { src: { product: `j = 1\nwhile j <= n\n  je = min(j + 7, n)\n  eight(A, B[1:n,j:je], C[1:n,j:je], w)\n  j = j + 8\n`, eight: EIGHT }, expect: 'pass' },
  'strips via the Bureau eight': { src: { product: `j = 1\nwhile j <= n\n  je = min(j + 7, n)\n  eight(A, B[1:n,j:je], C[1:n,j:je], w)\n  j = j + 8\n`, eight: `t = 1
while t <= k
  te = min(t + 3, k)
  for i = 1 to n
    Y[i,t:te] = 0
    for j = 1 to n
      Y[i,t:te] += A[i,j] * X[j,t:te]
  t = t + 4
` }, expect: 'pass' },
  'copy a column of B into w, then dots': { src: { product: `for j = 1 to n\n  w[1:n] = B[1:n,j]\n  for i = 1 to n\n    C[i,j] = dot(A[i,1:n], w[1:n])\n`, eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'copy a row of A into w, then rank-one rows (ikj)': { src: { product: `for i = 1 to n\n  w[1:n] = A[i,1:n]\n  C[i,1:n] = 0\n  for k = 1 to n\n    C[i,1:n] += w[k] * B[k,1:n]\n`, eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'ikj, snake (k direction alternates by row)': { src: { product: `for i = 1 to n\n  C[i,1:n] = 0\n  for kk = 1 to n\n    k = kk\n    if mod(i, 2) == 0\n      k = n+1-kk\n    C[i,1:n] += A[i,k] * B[k,1:n]\n`, eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'dot with a column of B, snake': { src: { product: `for i = 1 to n\n  for jj = 1 to n\n    j = jj\n    if mod(i, 2) == 0\n      j = n+1-jj\n    C[i,j] = dot(A[i,1:n], B[1:n,j])\n`, eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'kij, snake (i direction alternates by k)': { src: { product: `for i = 1 to n\n  C[i,1:n] = 0\nfor k = 1 to n\n  for ii = 1 to n\n    i = ii\n    if mod(k, 2) == 0\n      i = n+1-ii\n    C[i,1:n] += A[i,k] * B[k,1:n]\n`, eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'bands of 2 rows of C, snake': { failsOn: 'full size, 24', src: { product: `ii = 1
while ii <= n
  ie = min(ii + 1, n)
  for i = ii to ie
    C[i,1:n] = 0
  for kk = 1 to n
    k = kk
    if mod(ii, 4) == 3
      k = n+1-kk
    for i = ii to ie
      C[i,1:n] += A[i,k] * B[k,1:n]
  ii = ii + 2
`, eight: EIGHT }, expect: 'fail' },
  'dot with a column of B': { src: { product: `for i = 1 to n\n  for j = 1 to n\n    C[i,j] = dot(A[i,1:n], B[1:n,j])\n`, eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'rank-one updates (kij)': { src: { product: `for i = 1 to n\n  C[i,1:n] = 0\nfor k = 1 to n\n  for i = 1 to n\n    C[i,1:n] += A[i,k] * B[k,1:n]\n`, eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'by columns (jki)': { src: { product: `for i = 1 to n\n  C[i,1:n] = 0\nfor j = 1 to n\n  for k = 1 to n\n    C[1:n,j] += B[k,j] * A[1:n,k]\n`, eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'strips of 4': { src: { product: strips(4), eight: EIGHT }, expect: 'pass' },
  'strips of 2 (fits, too little work per fetch)': { src: { product: strips(2), eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'strips of 16': { src: { product: strips(16), eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'bands of 2 rows of C': { src: { product: rowPanel(2), eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'bands of 3 rows of C': { src: { product: rowPanel(3), eight: EIGHT }, expect: 'pass' },
  'bands of 4 rows of C': { src: { product: rowPanel(4), eight: EIGHT }, expect: 'pass' },
  'bands of 6 rows of C': { src: { product: rowPanel(6), eight: EIGHT }, expect: 'pass' },
  'squares of 8': { src: { product: tiles(8), eight: EIGHT }, expect: 'pass' },
  'squares of 12': { src: { product: tiles(12), eight: EIGHT }, expect: 'pass' },
  'registers: 1 by 8 block of C': { src: { product: regTile(1), eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'registers: 2 by 8 block of C': { src: { product: regTile(2), eight: EIGHT }, expect: 'fail', failsOn: 'full size, 24' },
  'registers: 4 by 8 block of C': { src: { product: regTile(4), eight: EIGHT }, expect: 'fail' },
  'registers: 8 by 8 block of C': { src: { product: regTile(8), eight: EIGHT }, expect: 'fail' },
};

// =================================================================== 10.5 ★ PANELS
const r4 = (x) => rp(x);
function luCheck(test, mem, info) {
  const A0 = info.loaded.A, F = mem.A, p = mem.p, n = A0.length;
  const seen = new Set(p);
  if (seen.size !== n || p.some((v) => !(v >= 1 && v <= n))) return { ok: false, message: 'p is not a row order' };
  if (F.some((r) => r.some((x) => !Number.isFinite(x)))) return { ok: false, message: 'A holds a number that is not finite' };
  let worst = 0, an = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let s = 0;
    for (let t = 0; t <= Math.min(i, j); t++) s += (t === i ? 1 : F[i][t]) * F[t][j];
    worst = Math.max(worst, Math.abs(A0[p[i] - 1][j] - s)); an = Math.max(an, Math.abs(A0[p[i] - 1][j]));
  }
  return verdict(an === 0 ? 0 : worst / an, 0.02, 'backward error');
}
/** growth factor of elimination with partial pivoting (float64): largest entry met / largest entry of A */
export function growth(A0) {
  const A = A0.map((r) => r.slice()), n = A.length; let big0 = 0, big = 0;
  for (const r of A) for (const x of r) big0 = Math.max(big0, Math.abs(x));
  for (let k = 0; k < n - 1; k++) {
    let q = k; for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[q][k])) q = i;
    [A[k], A[q]] = [A[q], A[k]];
    for (let i = k + 1; i < n; i++) { const l = A[i][k] / A[k][k]; for (let j = k; j < n; j++) { A[i][j] -= l * A[k][j]; big = Math.max(big, Math.abs(A[i][j])); } }
  }
  return big0 === 0 ? 1 : Math.max(1, big / big0);
}
export const randGeneral = (rng, n) => { for (;;) {
  const A = randMat(rng, n, n, -9.999, 9.999, 3); screenStats.panels.drawn++;
  if (!(ref.cond1(A) < 1e4 && growth(A) <= 8)) continue;
  if (luReferenceError(A) > SCREEN) { screenStats.panels.failedScreen++; continue; }
  screenStats.panels.kept++; return A; } };
/** n-by-n, diagonal 5-9.999, off-diagonal entries below 0.01, rows in reverse order: every large pivot is far below. */
export const pivotFarBelow = (rng, n) => {
  const D = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i === j ? rp(Math.round(rng.uniform(5, 9.999) * 1000) / 1000) : rp(Math.round(rng.uniform(-0.009, 0.009) * 1000) / 1000)));
  return D.reverse();
};
export const panels = {
  ...job({
    id: 'panels', dims: ['n'],
    routines: [{ name: 'drumfactor', params: [mat('A', 'inout'), vec('p', 'out', ['n'], 'int'), vec('w', 'scratch', ['n'])] }],
    tests(rng) {
      const d = (name, A, extra = {}) => ({ name, dims: { n: A.length }, inputs: { A, ...extra } });
      const decks = [
        d('tiny corner', [[0.0001, 1], [1, 1.234]]),
        d('zero pivot in the second step', [[4, 2, 3], [2, 1, 1], [1, 3, 4]]),
        d('one entry', [[3]]),
        d('old numbers in p', [[2, 1], [4, 3]], { p: [7, 7] }),
        d('full size, 32', randGeneral(rng, 32)),
        d('odd size, 29', randGeneral(rng, 29)),
        d('half size, 16', randGeneral(rng, 16)),
      ];
      for (let q = 0; q < 2; q++) { const n = rng.int(20, 32); decks.push(d(`random, n = ${n}`, randGeneral(rng, n))); }
      decks.push(d('pivot far below', pivotFarBelow(rng.fork('far'), 12)));
      return decks;
    },
    check: luCheck,
  }),
  // allowance: n³ + 700 per line of A and p + 1,000
  cap: (t) => { const n = t.dims.n; return n ** 3 + 700 * (linesOf(n, n) + linesOf(1, n)) + 1000; },
};
const INIT = `for k = 1 to n\n  p[k] = k\n`;
const PIVOT = (ind, col) => `${ind}q = ${col}
${ind}for i = ${col}+1 to n
${ind}  if abs(A[i,${col}]) > abs(A[q,${col}])
${ind}    q = i
${ind}if q != ${col}
${ind}  swap A[${col},1:n], A[q,1:n]
${ind}  swap p[${col}], p[q]
`;
const luBlocked = (b) => INIT + `kb = 1
while kb <= n
  ke = min(kb + ${b - 1}, n)
  for k = kb to ke
` + PIVOT('    ', 'k') + `    for i = k+1 to n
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
const luBlockedSnake = (b) => luBlocked(b).replace(`    for i = k+1 to n
      A[i,k] = A[i,k] / A[k,k]
      A[i,k+1:ke] -= A[i,k] * A[k,k+1:ke]`, `    for ii = k+1 to n
      i = ii
      if mod(k, 2) == 0
        i = n+k+1-ii
      A[i,k] = A[i,k] / A[k,k]
      A[i,k+1:ke] -= A[i,k] * A[k,k+1:ke]`);
panels.programs = {
  intended: { src: { drumfactor: luBlocked(8) }, expect: 'pass' },
  'naive: 1.6 factor (right-looking)': { src: { drumfactor: INIT + `for k = 1 to n-1
` + PIVOT('  ', 'k') + `  for i = k+1 to n
    A[i,k] = A[i,k] / A[k,k]
    for j = k+1 to n
      A[i,j] = A[i,j] - A[i,k] * A[k,j]
` }, expect: 'fail', failsOn: 'full size, 32' },
  'right-looking, pivot search fused, reciprocal': { src: { drumfactor: INIT + `q = 1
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
` }, expect: 'fail', failsOn: 'full size, 32' },
  'right-looking, fused, snake (row direction alternates by step)': { src: { drumfactor: INIT + `q = 1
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
  for ii = k+1 to n
    i = ii
    if mod(k, 2) == 0
      i = n+k+1-ii
    A[i,k] = A[i,k] * r
    A[i,k+1:n] -= A[i,k] * A[k,k+1:n]
    if abs(A[i,k+1]) > big
      big = abs(A[i,k+1])
      q = i
` }, expect: 'fail', failsOn: 'full size, 32' },
  'row by row (up-looking), no exchanges': { src: { drumfactor: INIT + `for i = 2 to n
  for k = 1 to i-1
    A[i,k] = A[i,k] / A[k,k]
    A[i,k+1:n] -= A[i,k] * A[k,k+1:n]
` }, expect: 'fail', failsOn: 'tiny corner' },
  'left-looking by columns (Crout), with exchanges': { src: { drumfactor: INIT + `for j = 1 to n
  for k = 1 to j-1
    A[k+1:n,j] -= A[k,j] * A[k+1:n,k]
  q = j
  for i = j+1 to n
    if abs(A[i,j]) > abs(A[q,j])
      q = i
  if q != j
    swap A[j,1:n], A[q,1:n]
    swap p[j], p[q]
  if j < n
    A[j+1:n,j] = A[j+1:n,j] / A[j,j]
` }, expect: 'fail', failsOn: 'full size, 32' },
  'panels of 2': { src: { drumfactor: luBlocked(2) }, expect: 'fail', failsOn: 'full size, 32' },
  'panels of 4': { src: { drumfactor: luBlocked(4) }, expect: 'pass' },
  'panels of 8, snake inside the panel': { src: { drumfactor: luBlockedSnake(8) }, expect: 'pass' },
  'panels of 4, snake inside the panel': { src: { drumfactor: luBlockedSnake(4) }, expect: 'pass' },
  'panels of 2, snake inside the panel': { src: { drumfactor: luBlockedSnake(2) }, expect: 'fail', failsOn: 'full size, 32' },
  'panels of 16': { src: { drumfactor: luBlocked(16) }, expect: 'fail', failsOn: 'full size, 32' },
  'panels of 8, product formed first': { src: { drumfactor: luBlocked(8).replace(`    for i = ke+1 to n
      for k = kb to ke
        A[i,ke+1:n] -= A[i,k] * A[k,ke+1:n]`, `    for i = ke+1 to n
      w[ke+1:n] = 0
      for k = kb to ke
        w[ke+1:n] += A[i,k] * A[k,ke+1:n]
      A[i,ke+1:n] -= w[ke+1:n]`) }, expect: 'pass' },
};

// =================================================================== 10.6 ONE SWEEP (S)
/** n-by-k matrix with singular values from 10 down to 10/kappa (geometric), random orientation, 4 digits. */
export function conditioned(rng, n, k, kappa) {
  const orth = (m, c) => {
    const M = Array.from({ length: m }, () => Array.from({ length: c }, () => rng.normal()));
    for (let j = 0; j < c; j++) for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < j; i++) { let d = 0; for (let r = 0; r < m; r++) d += M[r][i] * M[r][j]; for (let r = 0; r < m; r++) M[r][j] -= d * M[r][i]; }
      let s = 0; for (let r = 0; r < m; r++) s += M[r][j] ** 2; s = Math.sqrt(s); for (let r = 0; r < m; r++) M[r][j] /= s;
    }
    return M;
  };
  const U = orth(n, k), V = orth(k, k);
  const sig = Array.from({ length: k }, (_, t) => (k === 1 ? 1 : kappa ** (-t / (k - 1))));
  return Array.from({ length: n }, (_, r) => Array.from({ length: k }, (_, c) => rp(10 * U[r].reduce((s, u, t) => s + u * sig[t] * V[c][t], 0))));
}
/** A conditioned deck kept only if the Bureau's reference meets the screen; redraws with a fresh fork. */
export function screenedConditioned(rng, n, k, kappa) {
  for (let t = 0; ; t++) {
    const A = conditioned(t ? rng.fork('again' + t) : rng, n, k, kappa); screenStats.sweep.drawn++;
    if (sweepReferenceError(A) > SCREEN) { screenStats.sweep.failedScreen++; continue; }
    screenStats.sweep.kept++; return A;
  }
}
/** max(|Q'Q - I|, |A - QR| / max|A|) over the first `c` columns (float64, free). */
function prefixError(test, Q, R, c) {
  const n = test.dims.n, A = test.A;
  let orth = 0, res = 0, an = 0;
  for (let a = 0; a < c; a++) for (let b = 0; b < c; b++) {
    let d = 0; for (let r = 0; r < n; r++) d += Q[r][a] * Q[r][b];
    orth = Math.max(orth, Math.abs(d - (a === b ? 1 : 0)));
  }
  for (let r = 0; r < n; r++) for (let cc = 0; cc < c; cc++) {
    let s = 0; for (let t = 0; t <= cc; t++) s += Q[r][t] * R[t][cc];
    res = Math.max(res, Math.abs(A[r][cc] - s)); an = Math.max(an, Math.abs(A[r][cc]));
  }
  return Math.max(orth, an === 0 ? 0 : res / an);
}
function sweepCheck(test, mem, info) {
  const res = info && info.result;
  if (!res) return { ok: false, message: 'the driver did not finish' };
  if (res.bad) return { ok: false, message: `after call ${res.bad.call} the columns so far ${res.bad.why}` };
  return { quantity: res.worst, tolerance: 0.01, label: 'worst over the calls of max(|QᵀQ − I|, |A − QR| / max|A|)', message: `worst after call ${res.worstCall}` };
}
// round 3 contract: the earlier basis is read-only; the new column comes back in v, R's column in r
const sweepParams = () => [mat('Q', 'in', ['n', 'k']), vec('v', 'inout', ['n']), vec('c', 'out', ['k']), vec('h', 'scratch', ['k']), vec('w', 'scratch', ['n']), { name: 'j', kind: 'scalar', type: 'int', mode: 'in' }];
export const oneSweep = {
  ...job({
    id: 'one-sweep', dims: ['n', 'k'],
    memory: sweepParams().slice(0, 5),
    routines: [{ name: 'extend', params: sweepParams() }],
    tests(rng) {
      const d = (name, A, extra = {}) => ({ name, dims: { n: A.length, k: A[0].length }, inputs: { ...extra }, A });
      const decks = [
        d('two columns', [[1, 1], [1, 0], [0, 1]]),
        d('one column', [[3], [4]]),
        d('old numbers in c', [[2, 1], [0, 1], [1, 3]], { c: [9, 9] }),
        d('well apart', screenedConditioned(rng.fork('a'), 128, 16, 3)),
        d('somewhat parallel', screenedConditioned(rng.fork('b'), 128, 16, 30)),
        d('nearly parallel', screenedConditioned(rng.fork('c'), 128, 16, 1000)),
        d('eight columns', screenedConditioned(rng.fork('d'), 120, 8, 300)),
      ];
      for (let q = 0; q < 2; q++) { const n = rng.int(96, 128), k = rng.int(10, 16), kap = Math.round(10 ** rng.uniform(1, 3)); decks.push(d(`random, ${n} by ${k}`, screenedConditioned(rng.fork('r' + q), n, k, kap))); }
      return decks;
    },
    *driver(ctx, test) {
      const { n, k } = test.dims;
      const Qd = Array.from({ length: n }, () => Array(k).fill(0)), Rd = Array.from({ length: k }, () => Array(k).fill(0));
      let worst = 0, worstCall = 0, bad = null;
      for (let j = 1; j <= k; j++) {
        ctx.load('Q', Qd.map((row) => row.slice()));
        ctx.load('v', test.A.map((row) => row[j - 1]));
        yield* ctx.call('extend', { j });
        const v = ctx.read('v'), r = ctx.read('c');
        for (let i = 0; i < n; i++) Qd[i][j - 1] = v[i];
        for (let i = 0; i < j; i++) Rd[i][j - 1] = r[i];
        const e = prefixError(test, Qd, Rd, j);
        if (!Number.isFinite(e)) { bad = { call: j - 1, why: 'hold a number that is not finite' }; return { worst, worstCall, bad }; }
        if (e > worst) { worst = e; worstCall = j - 1; }
      }
      return { worst, worstCall, bad };
    },
    check: sweepCheck,
  }),
  // allowance (round 3): 4·n·k² + 100·n·k·(k/2 + 3) + 1,000
  cap: (t) => { const { n, k } = t.dims; return 4 * n * k * k + 100 * n * k * (k / 2 + 3) + 1000; },
};
const FIN = `nrm = sqrt(dot(v, v))
c[j] = nrm
v[1:n] = v / nrm
`;
const CGS_PASS = (op) => `  h[1:j-1] = 0
  for r = 1 to n
    h[1:j-1] += v[r] * Q[r,1:j-1]
  for r = 1 to n
    v[r] -= dot(Q[r,1:j-1], h[1:j-1])
  c[1:j-1] ${op} h[1:j-1]
`;
const MGS_COLS = (op) => `  for i = 1 to j-1
    t = dot(Q[1:n,i], v)
    c[i] ${op} t
    v -= t * Q[1:n,i]
`;
oneSweep.programs = {
  intended: { src: { extend: `if j > 1\n` + CGS_PASS('=') + CGS_PASS('+=') + FIN }, expect: 'pass' },
  'naive: 4.3 by columns': { src: { extend: `if j > 1\n` + MGS_COLS('=') + FIN }, expect: 'fail', failsOn: 'nearly parallel' },
  'twice, by columns': { src: { extend: `if j > 1\n` + MGS_COLS('=') + MGS_COLS('+=') + FIN }, expect: 'fail', failsOn: 'nearly parallel' },
  'classical once, by rows': { src: { extend: `if j > 1\n` + CGS_PASS('=') + FIN }, expect: 'fail', failsOn: 'nearly parallel' },
  'modified, fused walks': { src: { extend: `if j > 1
  t = dot(Q[1:n,1], v)
  for i = 1 to j-1
    c[i] = t
    t2 = 0
    for r = 1 to n
      v[r] -= t * Q[r,i]
      if i < j-1
        t2 += Q[r,i+1] * v[r]
    t = t2
` + FIN }, expect: 'fail', failsOn: 'nearly parallel' },
  'modified twice, fused walks': { src: { extend: `for pass = 1 to 2
  if j > 1
    t = dot(Q[1:n,1], v)
    for i = 1 to j-1
      if pass == 1
        c[i] = t
      else
        c[i] += t
      t2 = 0
      for r = 1 to n
        v[r] -= t * Q[r,i]
        if i < j-1
          t2 += Q[r,i+1] * v[r]
      t = t2
` + FIN }, expect: 'fail', failsOn: 'nearly parallel' },
  'modified twice, fused walks, snake': { src: { extend: `for pass = 1 to 2
  if j > 1
    t = dot(Q[1:n,1], v)
    for i = 1 to j-1
      if pass == 1
        c[i] = t
      else
        c[i] += t
      t2 = 0
      for rr = 1 to n
        r = rr
        if mod(i, 2) == 1
          r = n+1-rr
        v[r] -= t * Q[r,i]
        if i < j-1
          t2 += Q[r,i+1] * v[r]
      t = t2
` + FIN }, expect: 'fail', failsOn: 'well apart' },
  'modified once, fused walks, snake': { src: { extend: `if j > 1
  t = dot(Q[1:n,1], v)
  for i = 1 to j-1
    c[i] = t
    t2 = 0
    for rr = 1 to n
      r = rr
      if mod(i, 2) == 1
        r = n+1-rr
      v[r] -= t * Q[r,i]
      if i < j-1
        t2 += Q[r,i+1] * v[r]
    t = t2
` + FIN }, expect: 'fail', failsOn: 'nearly parallel' },
  'classical twice, fused sweeps': { src: { extend: `if j > 1
  h[1:j-1] = 0
  for r = 1 to n
    h[1:j-1] += v[r] * Q[r,1:j-1]
  c[1:j-1] = h[1:j-1]
  w[1:j-1] = 0
  for r = 1 to n
    v[r] -= dot(Q[r,1:j-1], h[1:j-1])
    w[1:j-1] += v[r] * Q[r,1:j-1]
  for r = 1 to n
    v[r] -= dot(Q[r,1:j-1], w[1:j-1])
  c[1:j-1] += w[1:j-1]
` + FIN }, expect: 'pass' },
  'classical, again only if the length fell': { src: { extend: `if j > 1
  before = sqrt(dot(v, v))
` + CGS_PASS('=') + `  if sqrt(dot(v, v)) < 0.7 * before
` + CGS_PASS('+=').split('\n').map((l) => (l ? '  ' + l : l)).join('\n') + FIN }, expect: 'pass' },
};

// ---- round 2 controls from the review (Codex), reproduced
const eightU = Array.from({ length: 8 }, (_, i) => i);
const preU = `      if k < n-8\n        A[i,k+1:n-8] -= A[i,k] * A[k,k+1:n-8]\n`;
const tailU = eightU.map((t) => `      if k < n-${t}\n        A[i,n-${t}] -= A[i,k]*u${t}\n`).join('');
const visitU = (rev) => `    for i = ${rev ? 'n downto k+1' : 'k+1 to n'}\n      A[i,k] = A[i,k] * r\n` + (rev ? preU + tailU : tailU + preU) + `      if i < k+4 and abs(A[i,k+1]) > big\n        big = abs(A[i,k+1])\n        q = i\n`;
const localPivot = `lo = 0\nhi = 0\nq = 1\nfor i = 2 to min(n,3)\n  if abs(A[i,1]) > abs(A[q,1])\n    q = i\nbig = abs(A[q,1])\nfor k = 1 to n-1\n  i = 0\n  if q != k and abs(A[k,k]) < 0.25 * big\n    swap A[k,1:n], A[q,1:n]\n    i = q-k\n  if k <= 16\n    lo = 3*lo+i\n  else\n    hi = 3*hi+i\n  q = k+1\n  big = 0\n  r = 1/A[k,k]\n` + eightU.map((t) => `  if k < n-${t}\n    u${t} = A[k,n-${t}]\n`).join('') + `  if mod(k,2)==1\n` + visitU(true) + `  else\n` + visitU(false) + `for k = 1 to n\n  p[k] = k\nfor k = 1 to n-1\n  q = 1\n  if k <= 16\n    for i = k+1 to min(n-1,16)\n      q = q*3\n    i = k+div(lo,q)\n    lo = mod(lo,q)\n  else\n    for i = k+1 to n-1\n      q = q*3\n    i = k+div(hi,q)\n    hi = mod(hi,q)\n  swap p[k],p[i]\n`;
panels.programs['review: immediate updates, pivot search over 3 rows, 8 pivot-row entries held'] = { src: { drumfactor: localPivot }, expect: 'fail', failsOn: 'pivot far below' };
oneSweep.programs['writes the earlier basis (tile transposition needs this)'] = { src: { extend: `Q[1,1] = Q[1,1]\n` + FIN }, expect: 'compile-error' };
oneSweep.programs['returns a column too large to check once, then behaves'] = { src: { extend: oneSweep.programs.intended.src.extend + `if j == 1\n  v[1] = 1e200\n` }, expect: 'fail', failsOn: 'well apart' };
const visitF = (rev) => `    for i = ${rev ? 'n downto k+1' : 'k+1 to n'}\n      A[i,k] = A[i,k] * r\n` + (rev ? preU + tailU : tailU + preU) + `      if abs(A[i,k+1]) > big\n        big = abs(A[i,k+1])\n        q = i\n`;
const fullPivotHeld = `for k = 1 to n\n  p[k] = k\nq = 1\nfor i = 2 to n\n  if abs(A[i,1]) > abs(A[q,1])\n    q = i\nfor k = 1 to n-1\n  if q != k\n    swap A[k,1:n], A[q,1:n]\n    swap p[k], p[q]\n  q = k+1\n  big = 0\n  r = 1/A[k,k]\n` + eightU.map((t) => `  if k < n-${t}\n    u${t} = A[k,n-${t}]\n`).join('') + `  if mod(k,2)==1\n` + visitF(true) + `  else\n` + visitF(false);
panels.programs['the same with a full pivot search'] = { src: { drumfactor: fullPivotHeld }, expect: 'fail', failsOn: 'full size, 32' };
