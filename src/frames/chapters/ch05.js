// Chapter 5: eigenvalues. The job format is described in ../kit.js; the report is docs/frames/reports/ch05.md.
import * as fp from '../../engine/fp.js';
import { ref } from '../../engine/index.js';
import { dominant, quotient, nearest, fast, noShear, spectrum, threeDiagonals, fullSpectrum } from '../../jobs/ch05-resonance.js';
import { M, V, N, loop, once, repeat, pairs, fromGame, written, figureParts } from '../kit.js';
import { makeRng } from '../../engine/ref.js';

// ---------- what each check names when a test fails (API.md §4 "Check": parts) ----------
// The game's eigen checks measure | |v| − 1 |, |A·v − lam·v| / ‖A‖ and |lam − λ| / ‖A‖, each against its limit.
const eigenParts = (which) => figureParts(['v must have length 1', 'A·v must equal lam·v', `lam must be ${which}`]);
const AXES_PARTS = figureParts(['c² + s² must be 1', 'the rotation must make the entry off the diagonal 0', '|s| must be at most c']);

// ---------- supplied programs ----------
const num = (x, P) => fp.fromValue(x, P);

// A supplied program written in Frames itself (kit.js written) stands in for a job that is not made yet.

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
  once('F = A - mu * identity', 'z = 0', 'lufactor(F, p)'),
  loop('A', 'rows', ["z += A.here * A.here'"]), ...START,
  repeat(100, 'lusolve(F, p, v, w)', 'v = w / norm(w)', 'w = A * v', "lam = v' * w", 'r = w - lam * v', 'stop if norm(r) <= 0.000003 * sqrt(z)'),
];
/** NEAREST with a new elimination every round, for a fixed number of rounds. */
const eliminating = (times) => [once('G = A - mu * identity'), ...START, repeat(times, 'F = G', 'solve(F, v, w)', 'v = w / norm(w)'), once('w = A * v', "lam = v' * w")];
const FAST = [
  once('z = 0'), loop('A', 'rows', ["z += A.here * A.here'"]), once('v = s / norm(s)'),
  repeat(20, 'w = A * v', "lam = v' * w", 'r = w - lam * v', 'stop if norm(r) <= 0.000003 * sqrt(z)', 'shifted(A, lam, v, w)', 'v = w / norm(w)'),
];
const fastRounds = (times) => [once('v = s / norm(s)'), repeat(times, 'w = A * v', "lam = v' * w", 'shifted(A, lam, v, w)', 'v = w / norm(w)'), once('w = A * v', "lam = v' * w")];

const T_SMALL = 't = sign(tau) / (abs(tau) + sqrt(tau * tau + 1))';
const JACOBI = [once('c = 1', 's = 0', 'stop if b = 0', 'tau = (a - d) / (2 * b)', T_SMALL, 'c = 1 / sqrt(t * t + 1)', 's = t * c')];

// The game's program (requests R1 and R2, now in Frames): 5 sweeps of a loop over the pairs of rows of A,
// each rotation clearing A.cross. SWEEPS(k) is that, k sweeps, then the diagonal read out (READ_DIAGONAL).
const SWEEP = pairs('A', ['c, s = jacobiRotation(A.here, A.cross, A.there)', 'rotaterows(A, here, there, c, s)', 'rotatecols(A, here, there, c, s)']);
//
// Before nesting and pairs: clears the entry beside the diagonal with the other rotation, the one of more
// than 45°, which also exchanges the two rows and columns: row 1 travels down and meets every other row.
const PASS_DOWN = loop('A', 'diag', ['c, s = jacobiRotation(A.here, first(A.below), first(A.belowRight))', 'rotaterows(A, here, next, s, -c)', 'rotatecols(A, here, next, s, -c)'], 'fwd', 'butLast');
const READ_DIAGONAL = loop('A', 'diag', ['lam.here = A.here']);
const passes = (k) => [...Array.from({ length: k }, () => PASS_DOWN), READ_DIAGONAL];
const SWEEPS = (k) => [repeat(k, SWEEP), READ_DIAGONAL];

// mirror returns beta = 0 for a column of zeros (the owner's interface), so a cleared column needs no guard.
// Before that, the step 'first(A.below) += 1e-30' came first (NUDGED); request R6 wished for a skip step.
const TRIDIAGONAL = [loop('A', 'diag', [
  'alpha, beta = mirror(A.below, v.below)',
  "A.belowRight -= beta * v.below * (v.below' * A.belowRight)",
  "A.belowRight -= beta * (A.belowRight * v.below) * v.below'",
  'A.below = 0', 'first(A.below) = alpha', "A.right = A.below'",
], 'fwd', 'butLast')];
const NUDGED = [{ ...TRIDIAGONAL[0], orders: ['first(A.below) += 1e-30', ...TRIDIAGONAL[0].orders] }];

// ---------- LAST ROW and SPECTRUM, LARGER ----------
// Two programs supplied to LAST ROW. SPECTRUM, LARGER is supplied nothing: it uses LAST ROW's tile, settle.
const corner = written([M('T'), N('a', 'out'), N('b', 'out'), N('d', 'out')],
  'Copies out the last two diagonal entries, a and d, and the entry b beside them.',
  [once('a = 0', 'b = 0', 'd = 1'), loop('T', 'diag', ['a = T.here', 'b = first(T.below)', 'd = first(T.belowRight)'], 'fwd', 'butLast')]);
// qrstep calls TURN's givens, the tile (the player's own program in the game, the reference in frames-check).
const qrstep = written([M('T', 'inout'), N('mu'), V('c', 'scratch'), V('s', 'scratch')],
  'One QR step with shift mu on a tridiagonal T: factors T − mu·I as Q·R and leaves R·Q + mu·I.',
  [
    loop('T', 'diag', ['T.here -= mu']),
    loop('T', 'diag', ['c.here, s.here = givens(T.here, first(T.below))', 'rotaterows(T, here, next, c.here, s.here)'], 'fwd', 'butLast'),
    loop('T', 'diag', ['rotatecols(T, here, next, c.here, s.here)'], 'fwd', 'butLast'),
    loop('T', 'diag', ['T.here += mu']),
  ]);
/** LAST ROW: QR steps until T's last row is clear. shift: the steps that set mu from a, b and d. */
const STOP_SMALL = 'stop if abs(b) <= 0.000001 * (abs(a) + abs(d))';
const settleWith = (stop, ...shift) => [repeat(40, 'a, b, d = corner(T)', ...stop, ...shift, 'qrstep(T, mu)')];
const BOTTOM_EIGENVALUE = ['c, s = jacobiRotation(a, b, d)', 'mu = d - b * s / c']; // the eigenvalue of the last 2×2 nearer d
const SETTLE = settleWith([STOP_SMALL], ...BOTTOM_EIGENVALUE);
const LARGER = [
  once('tridiagonalize(A)', 'settle(A)'),
  loop('A', 'diag', ['settle(A.aboveLeft)'], 'back', 'butFirst'),
  READ_DIAGONAL,
];

// ---------- tests and measures ----------
/** QUOTIENT's extra test: one large eigenvalue, 56, the rest at most 1. Any fixed number of rounds that
 *  is enough for "close second, n = 8" goes over the cycle limit here. */
const EASY = 'easy, n = 14';
const easy14 = () => {
  const u = [1, 3, -1, 2, 2, -2, 3, 1, 2, -1, 3, 2, 1, 2];
  return { name: EASY, dims: { n: 14 }, inputs: { A: u.map((a, i) => u.map((b, j) => a * b + (i === j ? (i % 3) - 1 : 0))) } };
};
/** NEAREST's extra test, 10 by 10: eliminating again every round goes over the limit here, factoring once does
 *  not. A = Q·diag(values)·Qᵀ to three decimals, Q a product of two reflections; mu is 0.38 times as far
 *  from the eigenvalue wanted, 1, as from the next. */
const TEN = 'eigenvalue near 1, n = 10';
const ten = () => {
  const u = [-2, 3, 0, 3, 2, -2, 0, -3, -2, 3], w = [-3, -2, 3, 0, -3, -2, -3, -3, 0, 1], values = [1, 3, -5, -6, -4, 6, 7, 9, -7, -6];
  const reflect = (x) => { const xx = x.reduce((t, a) => t + a * a, 0); return x.map((a, i) => x.map((b, j) => (i === j ? 1 : 0) - 2 * a * b / xx)); };
  const H = reflect(u), K = reflect(w), Q = H.map((row) => K[0].map((_, j) => row.reduce((t, a, k) => t + a * K[k][j], 0)));
  const entry = (i, j) => Number(values.reduce((t, v, k) => t + v * Q[i][k] * Q[j][k], 0).toFixed(3));
  return { name: TEN, dims: { n: 10 }, inputs: { A: u.map((_, i) => u.map((__, j) => entry(Math.min(i, j), Math.max(i, j)))), mu: 1.551 } };
};
/** LAST ROW's tests: symmetric tridiagonal matrices, given by their diagonal and the entries beside it. */
function lastRowTests() {
  const rng = makeRng('settle');
  const tri = (d, e) => d.map((x, i) => d.map((_, j) => (i === j ? x : Math.abs(i - j) === 1 ? e[Math.min(i, j)] : 0)));
  const random = (n) => tri(Array.from({ length: n }, () => rng.int(-9, 9)), Array.from({ length: n - 1 }, () => rng.choice([-1, 1]) * rng.int(1, 9)));
  return [
    ['two by two', tri([3, 1], [1])], ['5 and 5 on the diagonal, 2 beside', tri([5, 5], [2])], ['eigenvalues 1 and -1', tri([0, 0], [1])],
    ['0 beside the last entry', tri([2, 3, 4], [1, 0])], ['three by three', tri([2, 2, 2], [-1, -1])], ['four by four', tri([-7, -3, -8, -2], [1, -4, 3])],
    ['entries in thousands', tri([4000, 1000, -3000, 2000], [1000, 2000, -3000])], ['zeros on the diagonal', tri([0, 0, 0, 0, 0], [1, 2, 3, 4])],
    ...[6, 8, 11, 11, 11].map((n, k) => [`random ${k + 1}, n = ${n}`, random(n)]),
  ].map(([name, T]) => ({ name, dims: { n: T.length }, inputs: { T } }));
}
/** LAST ROW's measure: eigenvalues and shape as in TRIDIAGONAL, and the entry beside the last diagonal entry. */
function lastRowError(test, st) {
  const T = st.arrays.T.d.map((row) => row.map(fp.toNumber)), n = T.length;
  const beside = Math.max(Math.abs(T[n - 1][n - 2]), Math.abs(T[n - 2][n - 1])) / ref.normFro(test.inputs.T);
  return Math.max(beside, tridiagonalError({ inputs: { A: test.inputs.T } }, { arrays: { A: st.arrays.T } }));
}
/** The tests of a game job, some renamed: a name that counts rows from 0 or names an array Frames has not. */
const renamed = (src, names) => fromGame(src, 1).tests().map((t) => ({ ...t, name: names[t.name] ?? t.name }));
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
const NORM_A = '‖A‖, the Frobenius norm of A (the square root of the sum of its squared entries)';
const eigenAccept = (tol) => `the length of v is within ${tol} of 1. The length of A·v − lam·v and the error of lam are each at most ${tol} times ${NORM_A}.`;
const ALLOWANCE = { off: 'the largest of the three errors uses', of: 'of its allowance' };
const eigenvaluesWords = { off: 'the worst eigenvalue is off by', of: 'of ‖A‖' };

export const jobs = [
  {
    ...fromGame(dominant, 0.00002, { parts: eigenParts('the eigenvalue of A largest in absolute value') }), routine: 'dominant',
    tests: () => renamed(dominant, { 'row 0 is (1, 0, 0)': 'first row is (1, 0, 0)', 'old numbers in v': 'eigenvalues 3, 6 and 9' }).map((t) => ({ ...t, inputs: { ...t.inputs, v: ramp(t.dims.n) } })),
    params: [M('A'), V('v', 'inout'), N('lam', 'out'), ...scratch('w', 'r')],
    task: 'Find lam, the eigenvalue of A that is largest in absolute value, and leave its eigenvector, of length 1, in v. An eigenvector is a column that A only rescales: A·v = lam·v, and the number lam is its eigenvalue. A is symmetric. The eigenvalue wanted may be negative, and it is at least 1.25 times every other in absolute value. v arrives holding 1, 2, …, n, which is within 80° of the eigenvector. w and r are working space.',
    does: 'Returns the eigenvalue of a symmetric A that is largest in absolute value and leaves its eigenvector, of length 1, in v. The search starts from the v given.',
    fresh: 'In this chapter the machine keeps 7 digits.',
    accept: eigenAccept('0.00002'), words: ALLOWANCE, views: [],
    earns: 'dominant is now a tile in later jobs. It starts from whatever v holds.',
    par: { cycles: 47996, size: 7, error: 0.13 },
    hints: [
      'On "two by two", A is [3 1; 1 1] and v arrives as (1, 2). Multiply v by A and rescale it to length 1, again and again. v settles where A·v = 3.41421·v.',
      'Put the multiplying and rescaling in a repeat. Once v has length 1, lam = vᵀ × (A × v). The length of A·v has no sign, and on "largest one negative" the eigenvalue is −4.16228.',
      'This is power iteration. Scale v to length 1 first. Each pass: w = A × v, lam from v and w, and r = w − lam × v. Stop if norm(r) is at most about 0.000003 × abs(lam); otherwise v is w over its length. Waiting for lam to settle stops too early on "close second eigenvalue". A fixed threshold fails on "random ×0.001, n = 5", where all entries are small.',
    ],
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
    ...fromGame(quotient, 0.00001, { parts: eigenParts('the eigenvalue of A largest in absolute value') }), routine: 'quotient',
    tests: () => [...renamed(quotient, { 'old numbers in v': 'eigenvalues 3, 6 and 9' }), easy14()],
    params: [M('A'), V('v', 'scratch'), N('lam', 'out'), V('w', 'scratch')],
    task: 'Find lam, the eigenvalue of A that is largest in absolute value, in at most 23,000 cycles on each test. v must end as a rough eigenvector for it, of length 1: A·v and lam·v may differ by 1% of ‖A‖, a thousand times what lam is allowed. A is symmetric, and the eigenvalue wanted is at least 1.1 times every other in absolute value. Its eigenvector is within 80° of the column 1, 2, …, n. v and w are working space, and v starts unset.',
    does: 'Returns the eigenvalue of a symmetric A that is largest in absolute value, without its eigenvector.',
    accept: `on every test lam is within 0.00001 × ‖A‖ of the right eigenvalue, the length of v is within 0.00001 of 1, and A·v − lam·v is at most 0.01 × ‖A‖ long. ‖A‖ is ${NORM_A}.`,
    words: { off: 'lam is off by', of: 'of ‖A‖' }, views: [],
    par: { cycles: 52286, size: 12, error: 0.42 },
    hints: [
      'On "close second, n = 8" the second eigenvalue is about 0.9 times the first, and dominant(A, v) goes over 23,000 cycles. Watch lam there: its digits settle about twice as fast as those of v.',
      "If v has length 1 and is off by a small amount e, then vᵀ × (A × v) is off by about e² times the size of A. When v has 3 digits right, lam has 6. So lam is finished while v is still rough, and there is no need to work out A·v − lam·v.",
      'Fill v with 1, 2, …, n in a loop over v, using a counter, and scale it to length 1. In a repeat: w = A × v, lam = vᵀ × w, then v is w over its length. Keep the lam of the pass before in old. Stop if lam has changed by at most about 0.0000001 × abs(lam). A threshold of 0.00003 × abs(lam) stops too early on "close second, n = 8".',
    ],
    loops: ['rows', 'entries', 'repeat', 'once'], signs: ['+=', '-=', '/='], funcs: ['abs', 'sqrt', 'first'], parts: [],
    reference: QUOTIENT,
    solutions: {
      intended: { sheet: QUOTIENT, expect: 'pass' },
      naive: { sheet: [...RAMP, once('lam = dominant(A, v)')], expect: 'fail', failsOn: 'close second, n = 8' }, // RAMP: dominant starts from v
      '55 rounds': { sheet: fixedRounds(55), expect: 'fail', failsOn: 'close second, n = 8' },
      '80 rounds': { sheet: fixedRounds(80), expect: 'fail', failsOn: EASY },
      'loose threshold': { sheet: swap(QUOTIENT, 'stop if abs(lam - old) <= 0.0000001 * abs(lam)', ['stop if abs(lam - old) <= 0.00003 * abs(lam)']), expect: 'fail', failsOn: 'close second, n = 8' },
    },
  },
  {
    ...fromGame(nearest, 0.00002, { parts: eigenParts('the eigenvalue of A nearest mu') }), routine: 'nearest',
    maxCost: 10700, // 6900 in the game, where 12 rounds of eliminating again pass. With TEN they do not, and the reference has 13% room.
    tests: () => [...renamed(nearest, { 'old numbers in v and F': 'old numbers in v' }), ten()],
    params: [M('A'), N('mu'), V('v', 'out'), N('lam', 'out'), M('F', 'scratch'), M('G', 'scratch'), V('p', 'scratch', ['n'], { marks: true }), ...scratch('w', 'r')],
    task: 'Find lam, the eigenvalue of A nearest to the number mu, and leave its eigenvector, of length 1, in v. A is symmetric. mu is at most 0.4 times as far from the eigenvalue wanted as from any other, and it is never exactly an eigenvalue. The eigenvector is within 80° of the column 1, 2, …, n. v may hold old numbers. F, G, w and r are working space, and p is working space for row numbers. The limit is 10,700 cycles on each test.',
    does: 'Returns the eigenvalue of a symmetric A nearest to mu and puts its eigenvector, of length 1, in v.',
    fresh: 'identity is the matrix with ones on the diagonal and zeros elsewhere. A − mu × identity takes mu off every diagonal entry of A.',
    accept: eigenAccept('0.00002'), words: ALLOWANCE, views: [],
    par: { cycles: 32012, size: 17, error: 0.12 },
    hints: [
      'On "mu = 5.5, nearest is 6" the eigenvalues are 3, 6 and 9, and dominant(A, v) finds 9. A − mu × identity has the same eigenvectors, with eigenvalues −2.5, 0.5 and 3.5. The one you want is now the smallest in absolute value.',
      'The inverse of A − mu·I has eigenvalues −0.4, 2 and 0.286 there, so the one you want is the largest. Multiplying v by that inverse means solving (A − mu·I)·w = v. The matrix is the same every round: call lufactor(F, p) once, before the repeat, and lusolve(F, p, v, w) inside it.',
      'This is inverse iteration. Factor F = A − mu × identity and start v as 1, 2, …, n over its length. Each pass: solve for w, set v to w over its length, and take lam = vᵀ × (A × v). Stop when A·v − lam·v is no longer than about 0.000003 times ‖A‖. Do not compare with abs(lam), which is tiny on "eigenvalue 0.00005". v may change sign every pass, so do not wait for it to settle.',
    ],
    loops: ['diag', 'rows', 'entries', 'repeat', 'once'], signs: ['+=', '-=', '/='], funcs: ['abs', 'sqrt', 'identity'], parts: [],
    // Request R3: the shifted matrix is written F = A - mu * identity, in place of a copy and a loop down the diagonal.
    reference: NEAREST,
    solutions: {
      intended: { sheet: NEAREST, expect: 'pass' },
      naive: { sheet: [...RAMP, once('lam = dominant(A, v)')], expect: 'fail', failsOn: 'mu = 5.5, nearest is 6' }, // RAMP: dominant starts from v
      'shifted, not inverted': { sheet: [once('F = A - mu * identity'), ...RAMP, once('lam = dominant(F, v)', 'lam += mu')], expect: 'fail', failsOn: 'mu = 5.5, nearest is 6' },
      'eliminating every round': { sheet: eliminating(15), expect: 'fail', failsOn: TEN },
      'eliminating for 9 rounds': { sheet: eliminating(9), expect: 'fail', failsOn: TEN },
      'eliminating for 8 rounds': { sheet: eliminating(8), expect: 'fail', failsOn: 'near the limits, n = 7' },
      'residual against lam': { sheet: swap(NEAREST, 'stop if norm(r) <= 0.000003 * sqrt(z)', ['stop if norm(r) <= 0.000003 * abs(lam)']), expect: 'fail', failsOn: 'eigenvalue 0.00005' },
      'waiting for v to settle': { sheet: [once('F = A - mu * identity', 'lufactor(F, p)'), ...START, repeat(100, 'r = v', 'lusolve(F, p, v, w)', 'v = w / norm(w)', 'r -= v', 'stop if norm(r) <= 0.000003'), once('w = A * v', "lam = v' * w")], expect: 'fail', failsOn: 'mu = 6.8, nearest is 6' },
      '15 rounds, no stop': { sheet: [once('F = A - mu * identity', 'lufactor(F, p)'), ...START, repeat(15, 'lusolve(F, p, v, w)', 'v = w / norm(w)'), once('w = A * v', "lam = v' * w")], expect: 'pass' },
    },
  },
  {
    ...fromGame(fast, 0.00002, { parts: eigenParts('the eigenvalue of A whose eigenvector is nearest the direction of s') }), routine: 'polish',
    params: [M('A'), V('s'), V('v', 'out'), N('lam', 'out'), ...scratch('w', 'r')],
    natives: { shifted },
    task: 'Sharpen s, a rough eigenvector of A, into an eigenvector v of length 1, and find its eigenvalue lam. A is symmetric, and s is within 25° of the eigenvector wanted. The program shifted(A, sigma, b, x) is supplied: it solves (A − sigma·I)·x = b for x and always costs 300 cycles. sigma may be as close to an eigenvalue as you like. The limit is 2,900 cycles on each test. w and r are working space.',
    does: 'Sharpens a rough eigenvector s of a symmetric A into an eigenvector v of length 1, and returns its eigenvalue.',
    fresh: 'shifted(A, sigma, b, x) is supplied for this job only. sigma can be a different number at every call.',
    accept: eigenAccept('0.00002'), words: ALLOWANCE, views: [],
    par: { cycles: 14060, size: 11, error: 0.025 },
    hints: [
      'sᵀ × (A × s) / (sᵀ × s) is a first estimate of the eigenvalue. Using it as sigma in every round, as mu was used in NEAREST, goes over 2,900 cycles on "sketch 22° off, n = 4": each round shrinks the error of v only by a factor of about 0.8.',
      "After one round v is better than s, so vᵀ × (A × v) is a better estimate than the first one. Its error is about the square of the error of v. Work it out again in every round and use the newest one as sigma. The number of correct digits then about triples each round.",
      "This is Rayleigh quotient iteration. Start from v = s / norm(s). In a repeat: w = A × v, lam = vᵀ × w and r = w − lam × v. Stop if norm(r) is at most about 0.000003 times ‖A‖. Otherwise call shifted(A, lam, v, w) and set v to w over its length. Testing r before the call saves the last 300 cycles.",
    ],
    loops: ['rows', 'repeat', 'once'], signs: ['+=', '-=', '/='], funcs: ['abs', 'sqrt'], parts: [],
    reference: FAST,
    solutions: {
      intended: { sheet: FAST, expect: 'pass' },
      naive: { sheet: [once('v = s / norm(s)', 'w = A * v', "mu = v' * w"), repeat(20, 'shifted(A, mu, v, w)', 'v = w / norm(w)', 'w = A * v', "lam = v' * w", 'r = w - lam * v', 'stop if norm(r) <= 0.000003 * abs(lam)')], expect: 'fail', failsOn: 'sketch 22° off, n = 4' },
      'nearest, from the first estimate': { sheet: [once('v = s / norm(s)', 'w = A * v', "mu = v' * w", 'lam = nearest(A, mu, v)')], expect: 'fail', failsOn: 'sketch 22° off, n = 4' },
      '2 rounds': { sheet: fastRounds(2), expect: 'fail', failsOn: 'sketch 22° off, n = 4' },
      '3 rounds, no stop': { sheet: fastRounds(3), expect: 'pass' },
    },
  },
  {
    ...fromGame(noShear, 0.000001, { parts: AXES_PARTS }), routine: 'jacobiRotation',
    params: [N('a'), N('b'), N('d'), N('c', 'out'), N('s', 'out')],
    task: 'Find the rotation c, s that makes the symmetric matrix [a b; b d] diagonal. c and s are the cosine and sine of an angle of at most 45°, so c² + s² = 1 and |s| is at most c. After the rotation the entry off the diagonal is (c² − s²)·b + c·s·(d − a), and it must be 0. b is 0, or between 10⁻³⁰ and 10³⁰ in size. a and d are at most 10³⁰ in size.',
    does: 'Returns the c and s of the rotation, of at most 45°, that makes [a b; b d] diagonal.',
    accept: 'c² + s² is within 0.000003 of 1, |s| is at most c + 0.000001, and the entry off the diagonal is at most 0.000001 times √(a² + 2b² + d²).',
    words: ALLOWANCE, views: ['tape', 'drift'],
    par: { cycles: 593, size: 7, error: 0.33 },
    hints: [
      'On a = 3, b = 2, d = 0 the answer is c = 0.894427, s = 0.447214. Put t = s/c and tau = (a − d)/(2·b). The entry off the diagonal is 0 when t² + 2·tau·t − 1 = 0. Here tau is 0.75 and t is 0.5. From t, c = 1/√(1 + t²) and s = t·c.',
      'On a = 3, b = 0.0003, d = 1, tau is 3333.33, and the small root √(tau² + 1) − tau cancels to 0 in 7 digits. s is then 0 and b stays where it was. On b = 0, working out tau divides by 0. There c = 1, s = 0 is the answer, and a stop if step can end the program.',
      'This is the Jacobi rotation. The two roots multiply to −1. The large one adds two numbers of the same sign, abs(tau) and sqrt(tau × tau + 1), so nothing cancels. The small one is 1 over that sum, with the sign of tau: it is never more than 1 in size. sign(0) is 1, so a = d gives t = 1, as it should.',
    ],
    loops: ['once'], signs: ['+=', '-=', '/='], funcs: ['abs', 'sign', 'sqrt'], parts: [],
    reference: JACOBI,
    solutions: {
      intended: { sheet: JACOBI, expect: 'pass' },
      naive: { sheet: guarded('tau = (d - a) / (2 * b)', 't = tau - sign(tau) * sqrt(tau * tau + 1)', 'c = 1 / sqrt(t * t + 1)', 's = t * c'), expect: 'fail', failsOn: 'a = 3, b = 0.0003, d = 1' },
      'givens in its place': { sheet: [once('c, s = givens(a, b)')], expect: 'fail', failsOn: 'a = 3, b = 2, d = 0' },
      'no sign': { sheet: swap(JACOBI, T_SMALL, ['t = 1 / (tau + sqrt(tau * tau + 1))']), expect: 'fail', failsOn: 'a = 1, b = 0.0003, d = 3' },
      'no guard': { sheet: [once(...JACOBI[0].orders.slice(3))], expect: 'fail', failsOn: 'b = 0' },
      'larger root': { sheet: swap(JACOBI, T_SMALL, ['t = -sign(tau) * (abs(tau) + sqrt(tau * tau + 1))']), expect: 'fail', failsOn: 'a = 3, b = 2, d = 0' },
      'double angle': { sheet: guarded('r = sqrt((a - d) * (a - d) + 4 * b * b)', 'k = (a - d) / r', 'c = sqrt((1 + k) / 2)', 's = sign(b) * sqrt((1 - k) / 2)'), expect: 'fail', failsOn: 'a = 3, b = 0.0003, d = 1' },
      'double angle, sine from b': { sheet: guarded('r = sqrt((a - d) * (a - d) + 4 * b * b)', 'k = abs(a - d) / r', 'c = sqrt((1 + k) / 2)', 's = sign(a - d) * b / (r * c)'), expect: 'pass' },
    },
  },
  {
    ...fromGame(spectrum, 0.0001), routine: 'spectrum',
    params: [M('A', 'inout'), V('lam', 'out'), V('v', 'scratch')],
    task: 'Put every eigenvalue of A in lam, in any order. A is symmetric, up to 6 by 6, and may be overwritten. An eigenvalue that occurs twice goes in twice, and two eigenvalues may differ only in sign. lam may hold old numbers. v is working space.',
    does: 'Puts every eigenvalue of a symmetric A in lam. A is overwritten.',
    fresh: 'A loop over the pairs of rows of A takes rows 1 and 2, then 1 and 3, and so on, each pair once. here and there are the two rows. A.here and A.there are their diagonal entries, and A.cross is the entry in row here and column there. rotaterows(A, here, there, c, s) turns the two rows, and rotatecols(A, here, there, c, s) turns the two columns.',
    accept: `with both lists sorted, each entry of lam is within 0.0001 times ${NORM_A} of its eigenvalue.`,
    words: eigenvaluesWords, views: [],
    par: { cycles: 30856, size: 7, error: 0.028 },
    hints: [
      'On "two by two", A is [3 2; 2 0]. Take c and s from jacobiRotation(3, 2, 0), turn the two rows with them, then the two columns. That leaves [4 0; 0 −1], with the eigenvalues on the diagonal. Turning rows and columns with the same c and s keeps the eigenvalues of a matrix of any size.',
      'In a loop over the pairs of rows of A, use A.here, A.cross and A.there to choose c and s, then turn the two rows and the two columns. A.cross becomes 0. A later pair puts a number back there, as on "three by hand", but every rotation lowers the sum of the squares of all the entries off the diagonal.',
      'This is the Jacobi eigenvalue method. Put the loop over pairs inside a repeat: its steps are jacobiRotation, rotaterows and rotatecols. Two sweeps over the pairs are too few on "random 1, n = 6", and five are enough. Ten can overflow inside jacobiRotation, when A.cross is almost 0. Last, a loop along the diagonal of A copies A.here into lam.here.',
    ],
    loops: ['diag', 'rows', 'pairs', 'repeat', 'once'], nesting: true, ranges: true, signs: ['+=', '-=', '/='], funcs: ['abs', 'first', 'rotaterows', 'rotatecols'], parts: ['A.below', 'A.belowRight'],
    reference: SWEEPS(5),
    solutions: {
      'intended, with a pairs loop': { sheet: SWEEPS(5), expect: 'pass' },
      'without pairs, passes down': { sheet: passes(12), expect: 'pass' },
      naive: { sheet: [...RAMP, loop('lam', 'rows', ['lam.here = dominant(A, v)', "A -= lam.here * v * v'"])], expect: 'fail', failsOn: 'eigenvalues 5, -5 and 0' }, // RAMP: dominant starts from v (then from the last eigenvector)
      'rows only': { sheet: [repeat(5, { ...SWEEP, orders: SWEEP.orders.slice(0, 2) }), READ_DIAGONAL], expect: 'fail', failsOn: 'two by two' },
      'one sweep': { sheet: [SWEEP, READ_DIAGONAL], expect: 'fail', failsOn: 'three by hand' },
      'two sweeps': { sheet: SWEEPS(2), expect: 'fail', failsOn: 'random 1, n = 6' },
      'ten sweeps': { sheet: SWEEPS(10), expect: 'fail', failsOn: 'old numbers in lam' }, // jacobiRotation overflows: tau is too large when A.cross is almost 0
      'neighbours only': { sheet: [...Array(15).fill(swap([PASS_DOWN], 'rotaterows(A, here, next, s, -c)', ['rotaterows(A, here, next, c, s)'])).map(([b]) => swap([b], 'rotatecols(A, here, next, s, -c)', ['rotatecols(A, here, next, c, s)'])[0]), READ_DIAGONAL], expect: 'fail', failsOn: 'three by hand' },
    },
  },
  {
    ...fromGame(threeDiagonals, 0.0001), routine: 'tridiagonalize', measure: tridiagonalError,
    tests: () => renamed(threeDiagonals, { 'old numbers in d and e': '2 on the diagonal, 1 elsewhere' }),
    params: [M('A', 'inout'), ...scratch('v', 'w', 'lam')],
    task: 'Make A tridiagonal without changing its eigenvalues. A matrix is tridiagonal when it is 0 everywhere except on the diagonal and right beside it. A is symmetric, up to 11 by 11. Leave the result in A: it must be symmetric, with the zeros written in. The limit is 9,000 cycles on each test. v, w and lam are working space.',
    does: 'Makes a symmetric A tridiagonal and symmetric, with the same eigenvalues.',
    accept: `every eigenvalue is within 0.0001 times ${NORM_A} of the right one. The new A is symmetric and tridiagonal to the same accuracy.`,
    words: { off: 'the worst eigenvalue or entry is off by', of: 'of ‖A‖' }, views: [],
    par: { cycles: 12699, size: 7, error: 0.0046 },
    hints: [
      'On "three by hand", a reflection applied to the rows only, as in TRIANGLE BY MIRRORS, changes the eigenvalues. Applying the same reflection to the rows and then to the columns keeps them.',
      'Use a loop along the diagonal of A that skips the last position. The reflection made from A.below turns that column into one number, alpha, with zeros under it. It acts on A.belowRight, on its rows and on its columns, so the zeros made earlier are not touched.',
      "This is Householder tridiagonalization. Each pass starts with alpha, beta = mirror(A.below, v.below). Reflect the rows: A.belowRight −= beta × v.below × (v.belowᵀ × A.belowRight). Reflect the columns in the same way, with A.belowRight × v.below. Then write 0 in A.below, alpha in its first entry, and the same numbers in A.right.",
    ],
    loops: ['diag', 'once'], ranges: true, signs: ['+=', '-=', '/='], funcs: ['first'], parts: ['A.below', 'A.right', 'A.belowRight', 'v.below'],
    reference: TRIDIAGONAL,
    solutions: {
      intended: { sheet: TRIDIAGONAL, expect: 'pass' },
      naive: { sheet: swap(TRIDIAGONAL, "A.belowRight -= beta * (A.belowRight * v.below) * v.below'", []), expect: 'fail', failsOn: 'three by hand' },
      'row not written': { sheet: swap(TRIDIAGONAL, "A.right = A.below'", []), expect: 'fail', failsOn: 'three by hand' },
      // passed before mirror returned beta = 0 for a column of zeros; 'no guard' (now the reference) failed on 'two columns already done'
      'nudged for a cleared column': { sheet: NUDGED, expect: 'pass' },
      'turn to diagonal': { sheet: [once('spectrum(A, lam)')], expect: 'fail', failsOn: 'random 1, n = 11' },
      'both sides at once': { sheet: swap(swap(TRIDIAGONAL, "A.belowRight -= beta * v.below * (v.below' * A.belowRight)", ['w.below = beta * (A.belowRight * v.below)', "g = beta * (w.below' * v.below) / 2", 'w.below -= g * v.below', "A.belowRight = A.belowRight - v.below * w.below' - w.below * v.below'"]), "A.belowRight -= beta * (A.belowRight * v.below) * v.below'", []), expect: 'pass' },
    },
  },
  {
    // The first half of the game's SPECTRUM, LARGER, split off because the player otherwise never writes the
    // shift. No game job has this id. The limit: the reference 6715 on its dearest test, no shift 34338.
    id: 'last-row', chapter: 5, title: 'LAST ROW', P: fullSpectrum.precision, routine: 'settle',
    tests: lastRowTests, measure: lastRowError, tol: 0.00001, maxCost: 9000,
    params: [M('T', 'inout')],
    natives: { corner, qrstep },
    task: 'Bring the entry beside the last diagonal entry of T down to almost 0, without changing the eigenvalues of T. The last diagonal entry is then an eigenvalue. T is symmetric and tridiagonal, up to 11 by 11, and must stay so. Two programs are supplied. a, b, d = corner(T) reads the last two diagonal entries, a and d, and the entry b beside them. qrstep(T, mu) replaces T by another symmetric tridiagonal matrix with the same eigenvalues, in which b is usually smaller. How much smaller depends on the number mu, which you choose at each call. The limit is 9,000 cycles on each test.',
    does: 'Brings the entry beside the last diagonal entry of a symmetric tridiagonal T down to almost 0. The eigenvalues stay the same.',
    fresh: 'corner and qrstep are supplied for this job only.',
    accept: 'the entry beside the last diagonal entry, and the error of every eigenvalue, are at most 0.00001 times ‖T‖, the Frobenius norm of T (the square root of the sum of its squared entries). T is still symmetric and tridiagonal, to the same accuracy.',
    words: { off: 'the worst eigenvalue or entry is off by', of: 'of ‖T‖' }, views: [],
    earns: 'settle is now a tile in later jobs. It also works on a square part of a matrix.',
    par: { cycles: 22639, size: 6, error: 0.071 },
    hints: [
      'With mu = 0 every call, b shrinks slowly: "random 4, n = 11" goes over 9,000 cycles. The closer mu is to an eigenvalue of T, the faster b shrinks. The entries a, b and d give an estimate of one.',
      'mu = d never gets anywhere on "5 and 5 on the diagonal, 2 beside": qrstep returns the same T. An estimate that also uses b is the eigenvalue of [a b; b d] nearer to d. jacobiRotation(a, b, d) gives the c and s that make this matrix diagonal, and the eigenvalue follows from them.',
      "This is the shifted QR algorithm with Wilkinson's shift. In a repeat, up to 40 times: a, b, d = corner(T), then stop if abs(b) is at most about 0.000001 × (abs(a) + abs(d)). Otherwise take c, s = jacobiRotation(a, b, d), set mu = d − b × s / c, and call qrstep(T, mu).",
    ],
    loops: ['repeat', 'once'], signs: ['+=', '-=', '/='], funcs: ['abs'], parts: [],
    reference: SETTLE,
    solutions: {
      intended: { sheet: SETTLE, expect: 'pass' },
      naive: { sheet: settleWith([STOP_SMALL], 'mu = d'), expect: 'fail', failsOn: '5 and 5 on the diagonal, 2 beside' },
      'no shift': { sheet: settleWith([STOP_SMALL], 'mu = 0'), expect: 'fail', failsOn: 'random 4, n = 11' },
      'the other eigenvalue': { sheet: settleWith([STOP_SMALL], 'c, s = jacobiRotation(a, b, d)', 'mu = a + b * s / c'), expect: 'fail', failsOn: 'three by three' },
      'stop only at 0': { sheet: settleWith(['stop if b = 0'], ...BOTTOM_EIGENVALUE), expect: 'fail', failsOn: 'random 3, n = 11' },
      '3 rounds': { sheet: [repeat(3, 'a, b, d = corner(T)', ...BOTTOM_EIGENVALUE, 'qrstep(T, mu)')], expect: 'fail', failsOn: 'random 4, n = 11' },
      '5 rounds, no stop': { sheet: [repeat(5, 'a, b, d = corner(T)', ...BOTTOM_EIGENVALUE, 'qrstep(T, mu)')], expect: 'pass' },
    },
  },
  {
    ...fromGame(fullSpectrum, 0.0001), routine: null, earns: 'This job earns no tile.',
    maxCost: 30000, // 40000 in the game: there SPECTRUM's method with 4 sweeps would pass here
    params: [M('A', 'inout'), V('lam', 'out')],
    task: 'Put every eigenvalue of A in lam, in any order. A is symmetric, up to 11 by 11, and may be overwritten. lam may hold old numbers. The limit is 30,000 cycles on each test.',
    does: 'Puts every eigenvalue of a symmetric A, up to 11 by 11, in lam.',
    fresh: 'In a loop along the diagonal, A.aboveLeft is the square part of A above and to the left of the current diagonal entry. A tile can work on it as on a whole matrix.',
    accept: `with both lists sorted, each entry of lam is within 0.0001 times ${NORM_A} of its eigenvalue.`,
    words: eigenvaluesWords, views: [],
    par: { cycles: 82000, size: 6, error: 0.0075 },
    hints: [
      'spectrum(A, lam) goes over 30,000 cycles on "random 1, n = 11", because each rotation puts numbers back where earlier ones made zeros. Call tridiagonalize(A) first: the matrix it leaves has the same eigenvalues and is mostly zeros.',
      'settle(A) then makes the last diagonal entry an eigenvalue. The rest of its row and column is almost 0, so the other eigenvalues are those of the matrix without its last row and column. Call settle on that smaller matrix next.',
      'First tridiagonalize(A) and settle(A). Then use a loop along the diagonal of A, from last to first, that skips the first position. Its one step is settle(A.aboveLeft), on a matrix one row smaller each time. Last, a second loop along the diagonal copies A.here into lam.here.',
    ],
    loops: ['diag', 'pairs', 'repeat', 'once'], nesting: true, ranges: true, signs: ['+=', '-=', '/='], funcs: ['abs'], parts: ['A.aboveLeft'],
    reference: LARGER,
    solutions: {
      intended: { sheet: LARGER, expect: 'pass' },
      naive: { sheet: [once('spectrum(A, lam)')], expect: 'fail', failsOn: 'random 1, n = 11' },
      'SPECTRUM with 3 sweeps': { sheet: SWEEPS(3), expect: 'fail', failsOn: 'random 1, n = 11' },
      'SPECTRUM with 4 sweeps': { sheet: SWEEPS(4), expect: 'fail', failsOn: 'random 1, n = 11' },
      'without making it tridiagonal': { sheet: swap(LARGER, 'tridiagonalize(A)', []), expect: 'fail', failsOn: 'random 1, n = 11' },
      'settled once': { sheet: [once('tridiagonalize(A)', 'settle(A)'), READ_DIAGONAL], expect: 'fail', failsOn: 'random 1, n = 11' },
    },
  },
];
