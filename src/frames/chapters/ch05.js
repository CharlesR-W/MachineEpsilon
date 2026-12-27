// Chapter 5: eigenvalues. The job format is described in ../kit.js; the report is docs/frames/reports/ch05.md.
import * as fp from '../../engine/fp.js';
import { ref } from '../../engine/index.js';
import { dominant, quotient, nearest, fast, noShear, spectrum, threeDiagonals, fullSpectrum } from '../../jobs/ch05-resonance.js';
import { M, V, N, loop, once, repeat, fromGame, written, runWritten } from '../kit.js';

// ---------- supplied programs ----------
const num = (x, P) => fp.fromValue(x, P);

// A supplied program written in Frames itself (kit.js written) stands in for a job that is not made yet.

/** Stand-in for chapter 1's STANDING ORDER: P·A = L·U over A, p the row order. */
const factor = {
  params: [M('A', 'inout'), V('p', 'out')],
  does: 'Factors A in place, exchanging rows; p keeps the order of the rows.',
  native({ arrays: { A, p } }, { P }) {
    const n = A.r, d = A.d, order = Array.from({ length: n }, (_, i) => i);
    let cost = 0;
    for (let k = 0; k < n; k++) {
      let q = k;
      for (let i = k + 1; i < n; i++) if (fp.cmp(fp.abs(d[i][k]), fp.abs(d[q][k])) > 0) q = i;
      [d[k], d[q]] = [d[q], d[k]]; [order[k], order[q]] = [order[q], order[k]];
      for (let i = k + 1; i < n; i++) {
        d[i][k] = fp.div(d[i][k], d[k][k], P); cost += 4;
        for (let j = k + 1; j < n; j++) { d[i][j] = fp.sub(d[i][j], fp.mul(d[i][k], d[k][j], P), P); cost += 2; }
      }
    }
    order.forEach((o, i) => { p.d[i][0] = num(o, P); });
    return cost;
  },
};
/** Stand-in for the second half of STANDING ORDER: solves A·x = b from factor's result. */
const resolve = {
  params: [M('F'), V('p'), V('b'), V('x', 'out')],
  does: 'Solves A·x = b from what factor(A, p) left in F and p.',
  native({ arrays: { F, p, b, x } }, { P }) {
    const n = F.r, y = p.d.map(([o]) => b.d[fp.toNumber(o)][0]);
    let cost = 0;
    const take = (i, j) => { y[i] = fp.sub(y[i], fp.mul(F.d[i][j], y[j], P), P); cost += 2; };
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) take(i, j);
    for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) take(i, j); y[i] = fp.div(y[i], F.d[i][i], P); cost += 4; }
    y.forEach((v, i) => { x.d[i][0] = v; });
    return cost;
  },
};
/** The game's Analogue Desk: a shifted solve in float64 for a flat 300 cycles. It gets A as an argument. */
const shifted = {
  params: [M('A'), N('sigma'), V('b'), V('x', 'out')],
  does: 'Solves (A − sigma·I)·x = b in 300 cycles, whatever sigma is.',
  native({ arrays: { A, b, x }, scal: { sigma } }, { P }) {
    const a = A.d.map((row) => row.map(fp.toNumber)), rhs = b.d.map(([v]) => fp.toNumber(v)), sg = fp.toNumber(sigma);
    const solveWith = (s) => { try { return ref.solve(a.map((row, i) => row.map((v, j) => v - (i === j ? s : 0))), rhs); } catch { return null; } };
    const got = solveWith(sg) || solveWith(sg + 1e-7 * ref.normFro(a));
    if (!got) throw new Error('A − sigma·I cannot be solved');
    got.forEach((v, i) => { x.d[i][0] = num(v, P); });
    return 300;
  },
};
/** Stand-in for chapter 4's TURN. */
const givens = written([N('a'), N('b'), N('c', 'out'), N('s', 'out')],
  'The rotation c, s that turns (a, b) into (r, 0).',
  [once('c = 1', 's = 0', 'stop if b = 0', 'm = abs(a) + abs(b)', 'x = a / m', 'y = b / m', 'r = sqrt(x * x + y * y)', 'c = x / r', 's = y / r')]);

/**
 * One sweep of rotations over every pair p < q, as the game's program does it: stands in for
 * the loop over pairs that Frames lacks (request R1).
 */
const pairsweep = {
  params: [M('A', 'inout')],
  does: 'Rotates every pair of rows and columns once, clearing each off-diagonal entry in turn.',
  native({ arrays: { A } }, env) {
    const { P } = env, n = A.r, d = A.d, add = (a, b) => fp.add(a, b, P), sub = (a, b) => fp.sub(a, b, P), mul = (a, b) => fp.mul(a, b, P);
    let cost = 0;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      const st = { arrays: {}, scal: { a: d[p][p], b: d[p][q], d: d[q][q] }, marks: {} };
      cost += runWritten(JACOBI, st, env) + 12 * n; // the rotation's steps are charged as they run
      const { c, s } = st.scal;
      for (let k = 0; k < n; k++) { const x = d[k][p], y = d[k][q]; d[k][p] = add(mul(c, x), mul(s, y)); d[k][q] = sub(mul(c, y), mul(s, x)); }
      for (let k = 0; k < n; k++) { const x = d[p][k], y = d[q][k]; d[p][k] = add(mul(c, x), mul(s, y)); d[q][k] = sub(mul(c, y), mul(s, x)); }
    }
    return cost;
  },
};

// ---------- programs ----------
const RAMP = [once('t = 0'), loop('v', 'rows', ['t += 1', 'v.here = t'])];
const START = [...RAMP, once('v = v / norm(v)')];
const ramp = (n) => Array.from({ length: n }, (_, i) => i + 1); // the game's fixed start, 1, 2, …, n
const swap = (sheet, from, to) => sheet.map((b) => ({ ...b, orders: b.orders.flatMap((o) => (o === from ? to : [o])) }));

// The tile starts from the v it is given (the job's tests give the game's fixed start).
const DOMINANT = [once('v = v / norm(v)'), repeat(400, 'w = A * v', "lam = v' * w", 'r = w - lam * v', 'stop if norm(r) <= 0.000003 * abs(lam)', 'v = w / norm(w)')];
const fixedRounds = (times) => [...RAMP, repeat(times, 'v = A * v', 'v = v / norm(v)'), once('w = A * v', "lam = v' * w")];

const QUOTIENT = [...START, once('old = 0'), repeat(400, 'w = A * v', "lam = v' * w", 'v = w / norm(w)', 'stop if abs(lam - old) <= 0.0000001 * abs(lam)', 'old = lam')];

const NEAREST = [
  once('F = A', 'z = 0'), loop('F', 'diag', ['F.here -= mu']), once('factor(F, p)'),
  loop('A', 'rows', ["z += A.here * A.here'"]), ...START,
  repeat(100, 'resolve(F, p, v, w)', 'v = w / norm(w)', 'w = A * v', "lam = v' * w", 'r = w - lam * v', 'stop if norm(r) <= 0.000003 * sqrt(z)'),
];
const FAST = [
  once('z = 0'), loop('A', 'rows', ["z += A.here * A.here'"]), once('v = s / norm(s)'),
  repeat(20, 'w = A * v', "lam = v' * w", 'r = w - lam * v', 'stop if norm(r) <= 0.000003 * sqrt(z)', 'shifted(A, lam, v, w)', 'v = w / norm(w)'),
];
const fastRounds = (times) => [once('v = s / norm(s)'), repeat(times, 'w = A * v', "lam = v' * w", 'shifted(A, lam, v, w)', 'v = w / norm(w)'), once('w = A * v', "lam = v' * w")];

const T_SMALL = 't = sign(tau) / (abs(tau) + sqrt(tau * tau + 1))';
const JACOBI = [once('c = 1', 's = 0', 'stop if b = 0', 'tau = (a - d) / (2 * b)', T_SMALL, 'c = 1 / sqrt(t * t + 1)', 's = t * c')];

// Wished for (requests R1 and R2), in place of the many passes below:
//   repeat 5 times
//     for each pair of positions of A, here before there
//       c, s = jacobiRotation(A.here, A.cross, A.there)
//       rotaterows(A, here, there, c, s)
//       rotatecols(A, here, there, c, s)
//   for each diagonal entry of A
//     lam.here = A.here
//
// Today: clears the entry beside the diagonal with the other rotation, the one of more than 45°, which also
// exchanges the two rows and columns: row 1 travels down and meets every other row.
const PASS_DOWN = loop('A', 'diag', ['c, s = jacobiRotation(A.here, first(A.below), first(A.belowRight))', 'rotaterows(A, here, next, s, -c)', 'rotatecols(A, here, next, s, -c)'], 'fwd', 'butLast');
const READ_DIAGONAL = loop('A', 'diag', ['lam.here = A.here']);
const passes = (k) => [...Array.from({ length: k }, () => PASS_DOWN), READ_DIAGONAL];

// Wished for (request R6): 'skip if v.below' * v.below = 0' in place of the 1e-30 step.
const TRIDIAGONAL = [loop('A', 'diag', [
  'first(A.below) += 1e-30', // no change unless the entry is 0: mirror cannot take a column of zeros
  'alpha, beta = mirror(A.below, v.below)',
  "A.belowRight -= beta * v.below * (v.below' * A.belowRight)",
  "A.belowRight -= beta * (A.belowRight * v.below) * v.below'",
  'A.below = 0', 'first(A.below) = alpha', "A.right = A.below'",
], 'fwd', 'butLast')];


// ---------- SPECTRUM, LARGER: supplied programs ----------
// Wished for (requests R2 and R7), with nothing supplied but qrstep:
//   once: tridiagonalize(A, v)
//   for each diagonal entry of A, last to first, not the first
//     repeat 30 times                                      (T = A.upToHere: rows and columns up to here)
//       stop if abs(last(A.left)) <= 1e-6 * (abs(A.here) + abs(last(A.aboveLeft)))
//       c, s = jacobiRotation(last(A.aboveLeft), last(A.left), A.here)
//       mu = A.here - last(A.left) * s / c
//       qrstep(A.upToHere, mu, c.upToHere, s.upToHere)
//   for each diagonal entry of A
//     lam.here = A.here
const corner = written([M('T'), N('a', 'out'), N('b', 'out'), N('d', 'out')],
  'Copies out the last two diagonal entries, a and d, and the entry b beside them.',
  [once('a = 0', 'b = 0', 'd = 1'), loop('T', 'diag', ['a = T.here', 'b = first(T.below)', 'd = first(T.belowRight)'], 'fwd', 'butLast')]);
const qrstep = written([M('T', 'inout'), N('mu'), V('c', 'scratch'), V('s', 'scratch')],
  'One QR step with shift mu on a tridiagonal T: factors T − mu·I as Q·R and leaves R·Q + mu·I.',
  [
    loop('T', 'diag', ['T.here -= mu']),
    loop('T', 'diag', ['c.here, s.here = givens(T.here, first(T.below))', 'rotaterows(T, here, next, c.here, s.here)'], 'fwd', 'butLast'),
    loop('T', 'diag', ['rotatecols(T, here, next, c.here, s.here)'], 'fwd', 'butLast'),
    loop('T', 'diag', ['T.here += mu']),
  ]);
/** The part of the job that should become a job of its own: QR steps until T's last row is clear. */
const settleWith = (...shift) => written([M('T', 'inout'), V('c', 'scratch'), V('s', 'scratch')],
  'QR steps on a tridiagonal T until the last entry beside the diagonal is negligible.',
  [repeat(40, 'a, b, d = corner(T)', 'stop if abs(b) <= 0.000001 * (abs(a) + abs(d))', ...shift, 'qrstep(T, mu, c, s)')]);
const settle = settleWith('f, g = jacobiRotation(a, b, d)', 'mu = d - b * g / f'); // mu: the eigenvalue of the last 2×2 nearer d
const settleByCorner = settleWith('mu = d');
const settleUnshifted = settleWith('mu = 0');
const LARGER = [
  once('tridiagonalize(A, v, w, r, lam)', 'settle(A, c, s)'),
  loop('A', 'diag', ['settle(A.aboveLeft, c.above, s.above)'], 'back', 'butFirst'),
  READ_DIAGONAL,
];
const withSettle = (name) => LARGER.map((b) => ({ ...b, orders: b.orders.map((o) => o.replace('settle(', `${name}(`)) }));

// ---------- tests and measures ----------
/** QUOTIENT's extra test: one large eigenvalue, 56, the rest at most 1. Any fixed number of rounds that
 *  is enough for "close second, n = 8" goes over the cycle limit here. */
const EASY = 'easy, n = 14';
const easy14 = () => {
  const u = [1, 3, -1, 2, 2, -2, 3, 1, 2, -1, 3, 2, 1, 2];
  return { name: EASY, dims: { n: 14 }, inputs: { A: u.map((a, i) => u.map((b, j) => a * b + (i === j ? (i % 3) - 1 : 0))) } };
};
/** TRIDIAGONAL's measure: T is left in A, zeros included, with the eigenvalues of the A given. */
function tridiagonalError(test, st) {
  const A = test.inputs.A, T = st.arrays.A.d.map((row) => row.map(fp.toNumber));
  const B = T.map((row, i) => row.map((x, j) => (i === j ? x : Math.abs(i - j) === 1 ? T[Math.max(i, j)][Math.min(i, j)] : 0)));
  const sorted = (m) => ref.symEig(m).values.slice().sort((a, b) => a - b);
  const want = sorted(A), got = sorted(B);
  let worst = 0;
  T.forEach((row, i) => {
    worst = Math.max(worst, Math.abs(want[i] - got[i]));
    row.forEach((x, j) => { worst = Math.max(worst, Math.abs(x - B[i][j])); });
  });
  return worst / ref.normFro(A);
}
const scratch = (...names) => names.map((name) => V(name, 'scratch'));
const guarded = (...orders) => [once('c = 1', 's = 0', 'stop if b = 0', ...orders)];

// ---------- jobs ----------
export const jobs = [
  {
    ...fromGame(dominant, 0.00002), routine: 'dominant',
    tests: () => fromGame(dominant, 0.00002).tests().map((t) => ({ ...t, inputs: { ...t.inputs, v: ramp(t.dims.n) } })),
    params: [M('A'), V('v', 'inout'), N('lam', 'out'), ...scratch('w', 'r')],
    task: 'Find the eigenvalue of largest size of the symmetric A, and its eigenvector v, starting from the v given.',
    does: 'Returns the eigenvalue of largest size of a symmetric A and leaves its eigenvector, of length 1, in v. The search starts from v.',
    fresh: 'repeat runs its steps a fixed number of times, or until a stop step.',
    loops: ['rows', 'entries', 'repeat', 'once'], signs: ['+=', '-=', '/='], funcs: ['abs', 'sqrt', 'first'], parts: [],
    reference: DOMINANT,
    solutions: {
      intended: { sheet: DOMINANT, expect: 'pass' },
      naive: { sheet: [once('v = 1'), repeat(100, 'v = A * v', 'v = v / norm(v)'), once('w = A * v', "lam = v' * w")], expect: 'fail', failsOn: 'eigenvector (1, 0, -1)' },
      'length as the eigenvalue': { sheet: [...RAMP, repeat(100, 'v = A * v', 'lam = norm(v)', 'v = v / lam')], expect: 'fail', failsOn: 'largest one negative' },
      '30 rounds': { sheet: fixedRounds(30), expect: 'fail', failsOn: 'close second eigenvalue' },
      'stop when lam settles': { sheet: swap(DOMINANT, 'r = w - lam * v', []).map((b) => (b.kind === 'repeat' ? { ...b, orders: ['w = A * v', 'old = lam', "lam = v' * w", 'stop if abs(lam - old) <= 0.00001 * abs(lam)', 'v = w / norm(w)'] } : b)).toSpliced(1, 0, once('lam = 0')), expect: 'fail', failsOn: 'close second eigenvalue' },
      'fixed threshold': { sheet: swap(DOMINANT, 'stop if norm(r) <= 0.000003 * abs(lam)', ['stop if norm(r) <= 0.00001']), expect: 'fail', failsOn: 'random ×0.001, n = 5' },
      '60 rounds, no stop': { sheet: fixedRounds(60), expect: 'pass' },
    },
  },
  {
    ...fromGame(quotient, 0.00001), routine: 'quotient',
    tests: () => [...fromGame(quotient, 1).tests(), easy14()],
    params: [M('A'), V('v', 'scratch'), N('lam', 'out'), ...scratch('w', 'r')],
    task: 'Find only the eigenvalue of largest size, in fewer cycles.',
    does: 'Puts the eigenvalue of largest size of a symmetric A in lam. v, w and r are working space.',
    fresh: 'Only lam is judged.',
    loops: ['rows', 'entries', 'repeat', 'once'], signs: ['+=', '-=', '/='], funcs: ['abs', 'sqrt', 'first'], parts: [],
    reference: QUOTIENT,
    solutions: {
      intended: { sheet: QUOTIENT, expect: 'pass' },
      naive: { sheet: [...RAMP, once('lam = dominant(A, v, w, r)')], expect: 'fail', failsOn: 'close second, n = 8' }, // RAMP: dominant starts from v
      '55 rounds': { sheet: fixedRounds(55), expect: 'fail', failsOn: 'close second, n = 8' },
      '80 rounds': { sheet: fixedRounds(80), expect: 'fail', failsOn: EASY },
      'loose threshold': { sheet: swap(QUOTIENT, 'stop if abs(lam - old) <= 0.0000001 * abs(lam)', ['stop if abs(lam - old) <= 0.00003 * abs(lam)']), expect: 'fail', failsOn: 'close second, n = 8' },
    },
  },
  {
    ...fromGame(nearest, 0.00002), routine: 'nearest',
    params: [M('A'), N('mu'), V('v', 'out'), N('lam', 'out'), M('F', 'scratch'), M('G', 'scratch'), ...scratch('p', 'w', 'r')],
    natives: { factor, resolve },
    task: 'Find the eigenvalue of A nearest mu, and its eigenvector.',
    does: 'Puts the eigenvalue of a symmetric A nearest mu in lam and its eigenvector in v. F, G, p, w and r are working space.',
    fresh: 'factor keeps an elimination, and resolve solves with it again and again.',
    loops: ['diag', 'rows', 'entries', 'repeat', 'once'], signs: ['+=', '-=', '/='], funcs: ['abs', 'sqrt'], parts: [],
    // Wished for (request R3): 'factor(A - mu * identity, F, p)' in place of the copy and the loop.
    reference: NEAREST,
    solutions: {
      intended: { sheet: NEAREST, expect: 'pass' },
      naive: { sheet: [...RAMP, once('lam = dominant(A, v, w, r)')], expect: 'fail', failsOn: 'mu = 5.5, nearest is 6' }, // RAMP: dominant starts from v
      'shifted, not inverted': { sheet: [once('F = A'), loop('F', 'diag', ['F.here -= mu']), ...RAMP, once('lam = dominant(F, v, w, r)', 'lam += mu')], expect: 'fail', failsOn: 'mu = 5.5, nearest is 6' },
      'eliminating every round': { sheet: [once('G = A'), loop('G', 'diag', ['G.here -= mu']), ...START, repeat(15, 'F = G', 'solve(F, v, w)', 'v = w / norm(w)'), once('w = A * v', "lam = v' * w")], expect: 'fail', failsOn: 'near the limits, n = 7' },
      'residual against lam': { sheet: swap(NEAREST, 'stop if norm(r) <= 0.000003 * sqrt(z)', ['stop if norm(r) <= 0.000003 * abs(lam)']), expect: 'fail', failsOn: 'eigenvalue 0.00005' },
      '15 rounds, no stop': { sheet: [once('F = A'), loop('F', 'diag', ['F.here -= mu']), once('factor(F, p)'), ...START, repeat(15, 'resolve(F, p, v, w)', 'v = w / norm(w)'), once('w = A * v', "lam = v' * w")], expect: 'pass' },
    },
  },
  {
    ...fromGame(fast, 0.00002), routine: 'polish',
    params: [M('A'), V('s'), V('v', 'out'), N('lam', 'out'), ...scratch('w', 'r')],
    natives: { shifted },
    task: 'Sharpen the sketch s into an eigenvector v of A with its eigenvalue lam.',
    does: 'Sharpens a rough eigenvector s of a symmetric A into v, with its eigenvalue lam. w and r are working space.',
    fresh: 'shifted solves with A − sigma·I for a flat 300 cycles.',
    loops: ['rows', 'repeat', 'once'], signs: ['+=', '-=', '/='], funcs: ['abs', 'sqrt'], parts: [],
    reference: FAST,
    solutions: {
      intended: { sheet: FAST, expect: 'pass' },
      naive: { sheet: [once('v = s / norm(s)', 'w = A * v', "mu = v' * w"), repeat(20, 'shifted(A, mu, v, w)', 'v = w / norm(w)', 'w = A * v', "lam = v' * w", 'r = w - lam * v', 'stop if norm(r) <= 0.000003 * abs(lam)')], expect: 'fail', failsOn: 'sketch 22° off, n = 4' },
      '2 rounds': { sheet: fastRounds(2), expect: 'fail' },
      '3 rounds, no stop': { sheet: fastRounds(3), expect: 'pass' },
    },
  },
  {
    ...fromGame(noShear, 0.000001), routine: 'jacobiRotation',
    params: [N('a'), N('b'), N('d'), N('c', 'out'), N('s', 'out')],
    task: 'Find the rotation c, s of at most 45° that makes the symmetric matrix [a b; b d] diagonal.',
    does: 'The rotation c, s, of at most 45°, that makes [a b; b d] diagonal.',
    fresh: 'A stop step in a once block ends the program.',
    loops: ['once'], signs: ['+=', '-=', '/='], funcs: ['abs', 'sign', 'sqrt'], parts: [],
    reference: JACOBI,
    solutions: {
      intended: { sheet: JACOBI, expect: 'pass' },
      naive: { sheet: guarded('tau = (d - a) / (2 * b)', 't = tau - sign(tau) * sqrt(tau * tau + 1)', 'c = 1 / sqrt(t * t + 1)', 's = t * c'), expect: 'fail', failsOn: 'a = 3, b = 0.0003, d = 1' },
      'no sign': { sheet: swap(JACOBI, T_SMALL, ['t = 1 / (tau + sqrt(tau * tau + 1))']), expect: 'fail', failsOn: 'a = 1, b = 0.0003, d = 3' },
      'no guard': { sheet: [once(...JACOBI[0].orders.slice(3))], expect: 'fail', failsOn: 'b = 0' },
      'larger root': { sheet: swap(JACOBI, T_SMALL, ['t = -sign(tau) * (abs(tau) + sqrt(tau * tau + 1))']), expect: 'fail', failsOn: 'a = 3, b = 2, d = 0' },
      'double angle': { sheet: guarded('r = sqrt((a - d) * (a - d) + 4 * b * b)', 'k = (a - d) / r', 'c = sqrt((1 + k) / 2)', 's = sign(b) * sqrt((1 - k) / 2)'), expect: 'fail', failsOn: 'a = 3, b = 0.0003, d = 1' },
      'double angle, sine from b': { sheet: guarded('r = sqrt((a - d) * (a - d) + 4 * b * b)', 'k = abs(a - d) / r', 'c = sqrt((1 + k) / 2)', 's = sign(a - d) * b / (r * c)'), expect: 'pass' },
    },
  },
  {
    ...fromGame(spectrum, 0.0001), routine: 'spectrum',
    params: [M('A', 'inout'), V('lam', 'out'), ...scratch('v', 'w', 'r')],
    natives: { pairsweep }, // only for the solution that stands for the wished program; remove with R1
    task: 'Find every eigenvalue of the symmetric A.',
    does: 'Puts every eigenvalue of a symmetric A in lam, overwriting A. v, w and r are working space.',
    fresh: 'rotaterows and rotatecols combine two rows or two columns with c and s.',
    loops: ['diag', 'rows', 'repeat', 'once'], ranges: true, signs: ['+=', '-=', '/='], funcs: ['abs', 'first', 'rotaterows', 'rotatecols'], parts: ['A.below', 'A.belowRight'],
    reference: passes(12),
    solutions: {
      'intended, as today allows': { sheet: passes(12), expect: 'pass' },
      'intended, with a pairs loop': { sheet: [repeat(5, 'pairsweep(A)'), READ_DIAGONAL], expect: 'pass' },
      naive: { sheet: [...RAMP, loop('lam', 'rows', ['lam.here = dominant(A, v, w, r)', "A -= lam.here * v * v'"])], expect: 'fail', failsOn: 'eigenvalues 5, -5 and 0' }, // RAMP: dominant starts from v (then from the last eigenvector)
      'two sweeps': { sheet: [repeat(2, 'pairsweep(A)'), READ_DIAGONAL], expect: 'fail' },
      'neighbours only': { sheet: [...Array(15).fill(swap([PASS_DOWN], 'rotaterows(A, here, next, s, -c)', ['rotaterows(A, here, next, c, s)'])).map(([b]) => swap([b], 'rotatecols(A, here, next, s, -c)', ['rotatecols(A, here, next, c, s)'])[0]), READ_DIAGONAL], expect: 'fail' },
    },
  },
  {
    ...fromGame(threeDiagonals, 0.0001), routine: 'tridiagonalize', measure: tridiagonalError,
    params: [M('A', 'inout'), ...scratch('v', 'w', 'r'), V('lam', 'scratch')],
    task: 'Make A tridiagonal without changing its eigenvalues.',
    does: 'Makes a symmetric A tridiagonal with the same eigenvalues. v, w, r and lam are working space.',
    fresh: 'Nothing new: mirror again.',
    loops: ['diag', 'once'], ranges: true, signs: ['+=', '-=', '/='], funcs: ['first'], parts: ['A.below', 'A.right', 'A.belowRight', 'v.below'],
    reference: TRIDIAGONAL,
    solutions: {
      intended: { sheet: TRIDIAGONAL, expect: 'pass' },
      naive: { sheet: swap(TRIDIAGONAL, "A.belowRight -= beta * (A.belowRight * v.below) * v.below'", []), expect: 'fail', failsOn: 'three by hand' },
      'no guard for a cleared column': { sheet: swap(TRIDIAGONAL, 'first(A.below) += 1e-30', []), expect: 'fail', failsOn: 'two columns already done' },
      'turn to diagonal': { sheet: [once('spectrum(A, lam, v, w, r)')], expect: 'fail', failsOn: 'random 1, n = 11' },
      'both sides at once': { sheet: swap(swap(TRIDIAGONAL, "A.belowRight -= beta * v.below * (v.below' * A.belowRight)", ['w.below = beta * (A.belowRight * v.below)', "g = beta * (w.below' * v.below) / 2", 'w.below -= g * v.below', "A.belowRight = A.belowRight - v.below * w.below' - w.below * v.below'"]), "A.belowRight -= beta * (A.belowRight * v.below) * v.below'", []), expect: 'pass' },
    },
  },
  {
    ...fromGame(fullSpectrum, 0.0001), routine: null, earns: '',
    maxCost: 30000, // 40000 in the game: there SPECTRUM's method with 4 sweeps would pass here
    params: [M('A', 'inout'), V('lam', 'out'), ...scratch('v', 'w', 'r', 'c', 's')],
    natives: { givens, corner, qrstep, settle, settleByCorner, settleUnshifted, pairsweep }, // the last three only for solutions
    task: 'Find every eigenvalue of a larger symmetric A.',
    does: 'Puts every eigenvalue of a larger symmetric A in lam.',
    fresh: 'settle makes the last entry beside the diagonal negligible.',
    loops: ['diag', 'repeat', 'once'], ranges: true, signs: ['+=', '-=', '/='], funcs: ['abs'], parts: ['A.aboveLeft', 'c.above', 's.above'],
    reference: LARGER,
    solutions: {
      intended: { sheet: LARGER, expect: 'pass' },
      naive: { sheet: [once('spectrum(A, lam, v, w, r)')], expect: 'fail', failsOn: 'random 1, n = 11' },
      'SPECTRUM with 3 sweeps': { sheet: [repeat(3, 'pairsweep(A)'), READ_DIAGONAL], expect: 'fail', failsOn: 'random 1, n = 11' },
      'SPECTRUM with 4 sweeps': { sheet: [repeat(4, 'pairsweep(A)'), READ_DIAGONAL], expect: 'fail', failsOn: 'random 1, n = 11' },
      'without making it tridiagonal': { sheet: swap(LARGER, 'tridiagonalize(A, v, w, r, lam)', []), expect: 'fail', failsOn: 'random 1, n = 11' },
      'settled once': { sheet: [once('tridiagonalize(A, v, w, r, lam)', 'settle(A, c, s)'), READ_DIAGONAL], expect: 'fail', failsOn: 'random 1, n = 11' },
      'shift by the last entry': { sheet: withSettle('settleByCorner'), expect: 'fail', failsOn: 'two by two' },
      'no shift': { sheet: withSettle('settleUnshifted'), expect: 'fail', failsOn: 'random 1, n = 11' },
    },
  },
];
