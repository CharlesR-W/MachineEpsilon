// Chapter 4: right angles. The job format is described in ../kit.js.
import { ref } from '../../engine/index.js';
import { survey, squareUp, nearlyParallel, curve, mirror, mirrors, turn, staircase } from '../../jobs/ch04-right-angles.js';
import { colOf, M, V, N, loop, once, fromGame, gameTests } from '../kit.js';
import * as fp from '../../engine/fp.js';

// ---------- what the player could already have at each point (jobs of chapters 1, 3 and 12) ----------
const EARLIER = ['backsolve', 'lowersolve', 'eliminate', 'solve', 'refine', 'norm'];

// ---------- SURVEY and CURVE ----------
const NORMAL_EQUATIONS = [once("G = A' * A", "z = A' * b", 'solve(G, z, x)')];
/** The first n rows of a tall A, copied into G, and the first n entries of b, into z. */
const FIRST_ROWS = [loop('A', 'diag', ['G.left = A.left', 'G.here = A.here', 'G.right = A.right', 'z.here = b.here']), once('solve(G, z, x)')];

/** Fills column j of A with the powers t^j, each from the column before it. */
const powers = {
  params: [V('t', 'in', ['m']), M('A', 'out', ['m', 'n'])],
  does: 'Fills A with powers of t: its columns are 1, t, t², …',
  native({ arrays: { t, A } }, { P }) {
    for (let i = 0; i < A.r; i++) {
      A.d[i][0] = fp.fromInt(1, P);
      for (let j = 1; j < A.c; j++) A.d[i][j] = fp.mul(A.d[i][j - 1], t.d[i][0], P);
    }
    return A.r * (A.c - 1);
  },
};

// ---------- SQUARE UP and NEARLY PARALLEL ----------
const GRAM_SCHMIDT = [loop('A', 'cols', [
  "R.above = Q.left' * A.here",
  'Q.here = A.here - Q.left * R.above',
  'R.here = norm(Q.here)',
  'Q.here /= R.here',
])];
/** Modified Gram–Schmidt: each new column of Q is taken out of all the columns still to come at once. */
const MODIFIED_GRAM_SCHMIDT = [once('Q = A'), loop('Q', 'cols', [
  'R.here = norm(Q.here)',
  'Q.here /= R.here',
  "R.right = Q.here' * Q.right",
  'Q.right -= Q.here * R.right',
])];

// ---------- TURN ----------
/** The entries x[k], y[k] that TURN rotates. */
const turnTests = () => gameTests(turn)().map((t) => ({ ...t, inputs: { ...t.inputs, a: t.inputs.x[t.inputs.k], b: t.inputs.y[t.inputs.k] } }));
const rotated = (x, y, c, s) => [x.map((v, j) => c * v + s * y[j]), x.map((v, j) => c * y[j] - s * v)];
/**
 * givens(a, b): c = 1, s = 0 when b = 0 (the owner's rule), by ending the program early with stop if
 * (1 cycle); otherwise scaled by |a| + |b| before squaring, so that neither overflows nor underflows.
 */
const GIVENS = [once('c = 1', 's = 0', 'stop if b = 0', 'h = abs(a) + abs(b)', 'c = a / h', 's = b / h', 'r = sqrt(c * c + s * s)', 'c /= r', 's /= r')];
/**
 * The same rule with no stop: c = |a|/r and s = sign(a)·b/r, so c = 1 whenever b = 0; e is 1 when
 * a = b = 0 (sign(0) is +1) and 0 otherwise, and keeps that case from dividing by zero. 36 cycles to 29.
 */
const GIVENS_NO_STOP = [once('h = abs(a) + abs(b)', 'e = (1 + sign(0 - h)) * 0.5', 'h += e', 'c = abs(a) / h', 's = sign(a) * b / h', 'r = sqrt(c * c + s * s) + e', 'c = (c + e) / r', 's /= r')];
const ROTATE = [once('t = x', 'x = c * x + s * y', 'y = c * y - s * t')];
const ROTATE_ENTRIES = [loop('x', 'entries', ['p = x.here', 'x.here = c * p + s * y.here', 'y.here = c * y.here - s * p'])];
/** The other half of TURN: u and w of its tests, with the right c and s to six digits. */
const rotateTests = () => gameTests(turn)().map(({ name, dims, inputs: { x, y, k, u, w } }) => {
  const r = Math.hypot(x[k], y[k]), six = (v) => Number(v.toPrecision(6));
  return { name, dims, inputs: { x: u, y: w, c: r ? six(x[k] / r) : 1, s: r ? six(y[k] / r) : 0 } };
});
function rotateMeasure(test, st) {
  const { x, y, c, s } = test.inputs, want = rotated(x, y, c, s), got = [colOf(st, 'x'), colOf(st, 'y')];
  return Math.max(...want.flatMap((col, i) => col.map((v, j) => {
    const scale = Math.abs(x[j]) + Math.abs(y[j]), d = Math.abs(got[i][j] - v);
    return scale === 0 ? (d === 0 ? 0 : Infinity) : d / scale;
  })));
}

// ---------- STAIRCASE ----------
/**
 * The game's n × n Hessenberg matrices, with the last column split off as g: H is then (k + 1) × k, as
 * Arnoldi leaves it, and g goes through the same rotations. The extra test is the g that GMRES has.
 * Each keeps the game's own cycle cap for its n = k + 1.
 */
function stairTests() {
  const split = (t) => ({
    ...t, // the game's cycle cap, 20n² + 60 for its n × n H
    name: t.name.replace(/n = (\d+)/, (_, n) => `${n} by ${n - 1}`).replace('in Q', 'in H'),
    dims: { k: t.dims.n - 1 },
    inputs: { H: t.inputs.H.map((row) => row.slice(0, -1)), g: t.inputs.H.map((row) => row.at(-1)) },
  });
  const decks = gameTests(staircase)().filter((t) => t.name !== 'old numbers in Q').map(split);
  const last = decks.at(-1);
  return [...decks, { ...last, name: 'g = (5, 0, …, 0)', inputs: { H: last.inputs.H, g: last.inputs.g.map((_, i) => (i ? 0 : 5)) } }];
}
/**
 * How far [H g] is from Q·[R g'] for the best orthogonal Q (the polar factor of [H g]·[R g']ᵀ), as a
 * fraction of [H g]. The player never forms Q, so the check finds it.
 */
function stairMeasure(test, st) {
  const { H, g } = test.inputs, m = g.length;
  const W = H.map((row, i) => [...row, g[i]]);
  const T = st.arrays.H.d.map((row, i) => [...row.map((v, j) => (j >= i ? fp.toNumber(v) : 0)), fp.toNumber(st.arrays.g.d[i][0])]);
  const size = ref.normFro(W);
  if (size === 0) return ref.normFro(T) === 0 ? 0 : Infinity;
  const { U, V: right } = ref.svd(ref.matmul(W, ref.transpose(T)));
  const Q = ref.matmul(U, ref.transpose(right));
  if (Q.length !== m || ref.orthogonalityError(Q) > 1e-9) return Infinity;
  return ref.normFro(ref.matsub(W, ref.matmul(Q, T))) / size;
}

const REFLECT = [
  'alpha, t = mirror(A.hereDown, v.hereDown)',
  "A.rightDown -= t * v.hereDown * (v.hereDown' * A.rightDown)",
  "b.hereDown -= t * v.hereDown * (v.hereDown' * b.hereDown)",
  'A.here = alpha',
];

const QR_ACCEPT = 'QᵀQ differs from the identity by at most 0.01, and Q·R from A by at most 0.01% of the size of A. Size here is the square root of the sum of the squared entries.';
const qrParams = () => [M('A', 'in', ['m', 'n']), M('Q', 'out', ['m', 'n']), M('R', 'out', ['n', 'n'], 'upper')];

export const jobs = [
  {
    ...fromGame(survey, 0.001), routine: 'leastSquares', tiles: EARLIER,
    params: [M('A', 'in', ['m', 'n']), V('b', 'in', ['m']), V('x', 'out'), M('G', 'scratch'), V('z', 'scratch')],
    task: 'A has more rows than columns. Find the x that makes the length of b − A·x as small as possible.',
    does: 'Finds the x that makes b − A·x shortest.',
    fresh: "A' is A with rows and columns exchanged.",
    accept: 'b − A·x is perpendicular to every column of A, to within 0.1% of the size of A times the length of b.',
    words: { off: 'the worst column misses by', of: 'of the size of A times the length of b' },
    loops: ['once', 'diag', 'rows', 'cols'], signs: ['-='], funcs: [], parts: [],
    reference: NORMAL_EQUATIONS,
    solutions: {
      intended: { sheet: NORMAL_EQUATIONS, expect: 'pass' },
      naive: { sheet: FIRST_ROWS, expect: 'fail', failsOn: 'one length, 4 readings' },
      // stops on the sizes of A and b: the first thing to try, and its message is the job's question
      'solve on A itself': { sheet: [once('G = A', 'z = b', 'solve(G, z, x)')], expect: 'fail', failsOn: 'one length, 4 readings' },
      'G a column at a time': { sheet: [loop('G', 'cols', ["G.here = A' * A.here", "z.here = A.here' * b"]), once('solve(G, z, x)')], expect: 'pass' },
      'without exchanging rows': { sheet: [once("G = A' * A", "z = A' * b", 'eliminate(G, z, x)')], expect: 'pass' },
    },
  },
  {
    ...fromGame(squareUp, 1), routine: 'gramSchmidt',
    params: qrParams(),
    task: 'Factor A as Q·R. Give Q mutually perpendicular columns of length one. Store R on and above its diagonal.',
    does: 'Factors A into Q, whose columns are perpendicular and of length one, and an upper triangular R.',
    fresh: 'As you visit the columns of A, Q.here is a whole column and R.here is a diagonal entry. The earlier columns of Q form Q.left.',
    accept: QR_ACCEPT,
    words: { off: 'the larger error uses', of: 'of its allowance' },
    loops: ['once', 'cols'], signs: ['-=', '/='], funcs: ['sqrt'], parts: [],
    reference: GRAM_SCHMIDT,
    solutions: {
      intended: { sheet: GRAM_SCHMIDT, expect: 'pass' },
      naive: { sheet: [loop('A', 'cols', ['R.above = 0', 'R.here = norm(A.here)', 'Q.here = A.here / R.here'])], expect: 'fail', failsOn: 'two columns' },
      'measures against the old columns': {
        sheet: [loop('A', 'cols', ["R.above = A.left' * A.here", 'Q.here = A.here - A.left * R.above', 'R.here = norm(Q.here)', 'Q.here /= R.here'])],
        expect: 'fail', failsOn: 'two columns',
      },
      'R left uncleared': {
        sheet: [loop('A', 'cols', ["R.above += Q.left' * A.here", ...GRAM_SCHMIDT[0].orders.slice(1)])],
        expect: 'fail', failsOn: 'old numbers in Q and R',
      },
      'clears the columns to come': { sheet: MODIFIED_GRAM_SCHMIDT, expect: 'pass' },
    },
  },
  {
    // earns orthonormalize, the better program; SQUARE UP's gramSchmidt stays offered as it was (tile names are unique)
    ...fromGame(nearlyParallel, 1), routine: 'orthonormalize', tiles: ['norm', 'gramSchmidt'],
    params: qrParams(),
    task: 'As SQUARE UP, but the columns of A are nearly parallel.',
    does: 'Factors A into Q, whose columns are perpendicular and of length one, and an upper triangular R, also when the columns of A are nearly parallel.',
    fresh: 'Nothing new.',
    accept: QR_ACCEPT,
    words: { off: 'the larger error uses', of: 'of its allowance' },
    loops: ['once', 'cols'], signs: ['+=', '-=', '/='], funcs: ['sqrt'], parts: [],
    reference: MODIFIED_GRAM_SCHMIDT,
    solutions: {
      intended: { sheet: MODIFIED_GRAM_SCHMIDT, expect: 'pass' },
      naive: { sheet: GRAM_SCHMIDT, expect: 'fail', failsOn: 'three nearly parallel' },
      'the old tile': { sheet: [once('gramSchmidt(A, Q, R)')], expect: 'fail', failsOn: 'three nearly parallel' },
      // Also sound: all of it twice. It needs a column to work in (s, as long as R.above), so it waits for
      // temporary columns. With s added as a scratch parameter it passed: time 13199, size 8, error 0.028.
      //   R.above = Q.left' * A.here          Q.here -= Q.left * s
      //   Q.here = A.here - Q.left * R.above  R.above += s
      //   s = Q.left' * Q.here                R.here = norm(Q.here), Q.here /= R.here
    },
  },
  {
    ...fromGame(mirror, 0.00005), routine: 'mirror',
    params: [V('x'), V('v', 'out'), N('alpha', 'out'), N('beta', 'out')],
    task: 'Reflect x onto the first axis. Find v, alpha and beta so H·y = y − beta·v·(vᵀy) sends x to (alpha, 0, …, 0) and beta·(vᵀv) = 2.',
    does: 'Writes a reflection vector into v and returns the first entry of the reflected x and the coefficient beta.',
    fresh: 'first(v) lets you read or change the first entry of v. sign gives −1 for a negative number and +1 otherwise, including at zero.',
    accept: 'beta·(vᵀv) is within 0.005% of 2 and H·x misses its target by at most 0.005% of the length of x. The magnitude of first(v) must be at least 10⁻¹⁰⁰ times the length of v.',
    words: { off: 'the larger relative error is', of: '' },
    loops: ['once'], signs: ['-='], funcs: ['first', 'sign', 'sqrt'], parts: [],
    // beta = 0 for a zero column (the owner's interface): one comparison, and no 0/0
    reference: [once('alpha = -sign(first(x)) * norm(x)', 'v = x', 'first(v) -= alpha', 'beta = 0', 'stop if alpha = 0', "beta = 2 / (v' * v)")],
    solutions: {
      naive: { sheet: [once('alpha = norm(x)', 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")], expect: 'fail', failsOn: 'near the axis, x[0] > 0' },
      'always the far end the other way': { sheet: [once('alpha = -norm(x)', 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")], expect: 'fail', failsOn: 'near the axis, x[0] < 0' },
      'sign by division': { sheet: [once('alpha = -first(x) / abs(first(x)) * norm(x)', 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")], expect: 'fail', failsOn: 'x[0] = 0' },
      'no guard for a zero column': { sheet: [once('alpha = -sign(first(x)) * norm(x)', 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")], expect: 'pass' },
      'length by hand': { sheet: [once("alpha = -sign(first(x)) * sqrt(x' * x)", 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")], expect: 'pass' },
    },
  },
  {
    ...fromGame(mirrors, 0.0004), routine: 'householderQR',
    params: [M('A', 'inout', ['m', 'n']), V('beta', 'out'), V('b', 'inout', ['m']), V('v', 'scratch', ['m'])],
    task: 'Use reflections to make A upper triangular and apply the same reflections to b. Store R on and above the diagonal of A. Scale each reflection vector to start with 1, store the rest below the diagonal and put the adjusted coefficient in beta.',
    does: 'Stores the QR factors in A and beta and replaces b with Qᵀb.',
    fresh: 'mirror writes into part of v and returns two numbers. A.rightDown includes the columns to the right from the current row down.',
    accept: 'With Q built from the stored reflections, QᵀQ differs from the identity by at most 0.0004 (square root of the sum of the squared entries of the difference). Q·R must match the original A, and the new b must match Qᵀb, to within 0.04%. A zero b must stay zero.',
    words: { off: 'the largest of the three errors is', of: '' },
    loops: ['diag'], signs: ['-='], funcs: [], parts: ['A.hereDown', 'A.rightDown', 'v.hereDown', 'b.hereDown'],
    reference: [loop('A', 'diag', [...REFLECT, 'A.below = v.below / v.here', 'beta.here = t * v.here * v.here'])],
    solutions: {
      naive: { sheet: [loop('A', 'diag', [...REFLECT, 'A.below = v.below', 'beta.here = t'])], expect: 'fail', failsOn: 'by hand, two columns' },
      'first column only': {
        sheet: [loop('A', 'diag', [REFLECT[0], ...REFLECT.slice(2), 'A.below = v.below / v.here', 'beta.here = t * v.here * v.here'])],
        expect: 'fail', failsOn: 'by hand, two columns',
      },
      'b left alone': {
        sheet: [loop('A', 'diag', [...REFLECT.slice(0, 2), REFLECT[3], 'A.below = v.below / v.here', 'beta.here = t * v.here * v.here'])],
        expect: 'fail', failsOn: 'by hand, two columns',
      },
      'rescaled first': {
        sheet: [loop('A', 'diag', [
          'alpha, t = mirror(A.hereDown, v.hereDown)', 't = t * v.here * v.here', 'v.hereDown = v.hereDown / v.here',
          ...REFLECT.slice(1), 'A.below = v.below', 'beta.here = t',
        ])], expect: 'pass',
      },
    },
  },
  {
    // The old order has CURVE fourth. Here it follows TRIANGLE BY MIRRORS, whose tile it can use.
    ...fromGame(curve, 0.001), routine: 'polyfit', tiles: [...EARLIER, 'leastSquares', 'gramSchmidt', 'orthonormalize', 'mirror', 'householderQR'],
    params: [V('t', 'in', ['m']), V('y', 'in', ['m']), V('c', 'out'), M('A', 'scratch', ['m', 'n']), M('Q', 'scratch', ['m', 'n']),
      M('R', 'scratch', ['n', 'n'], 'upper'), V('w', 'scratch', ['m']), V('z', 'scratch')],
    natives: { powers },
    task: 'Find the coefficients c of the polynomial c₁ + c₂·t + c₃·t² + … that passes closest to the readings y at the times t.',
    does: 'Fits a polynomial to readings by least squares.',
    fresh: 'powers(t, A) fills A with the columns 1, t, t², …',
    accept: 'c is within 0.1% of the best coefficients.',
    words: { off: 'c is off by', of: 'of the length of the best c' },
    loops: ['once', 'diag', 'rows', 'cols'], signs: ['-='], funcs: [], parts: [],
    reference: [
      once('powers(t, A)', 'w = y', 'householderQR(A, z, w)'),
      loop('A', 'diag', ['c.here = (w.here - A.right * c.below) / A.here'], 'back'),
    ],
    solutions: {
      naive: { sheet: [once('powers(t, A)', 'leastSquares(A, y, c)')], expect: 'fail', failsOn: 'degree 7, 12 readings' },
      'R copied out, then backsolve': {
        sheet: [once('powers(t, A)', 'w = y', 'householderQR(A, z, w)'), loop('A', 'diag', ['R.here = A.here', 'R.right = A.right', 'z.here = w.here']), once('backsolve(R, z, c)')],
        expect: 'pass',
      },
      'Gram–Schmidt, y cleared as it goes': {
        sheet: [once('powers(t, A)', 'gramSchmidt(A, Q, R)', 'w = y'), loop('Q', 'cols', ["z.here = Q.here' * w", 'w -= z.here * Q.here']), once('backsolve(R, z, c)')],
        expect: 'pass',
      },
      'Gram–Schmidt, all parts at once': {
        sheet: [once('powers(t, A)', 'gramSchmidt(A, Q, R)', "z = Q' * y", 'backsolve(R, z, c)')],
        expect: 'fail', failsOn: 'degree 7, 12 readings',
      },
    },
  },
  {
    // The game's job, judged its way: its tests, checker and limit, and its driver with the call of turn
    // split in the two halves the notation can say. The driver runs c, s = givens(x[k], y[k]) (the test
    // loads a = x[k] and b = y[k]), then rotate(x, y, c, s) and rotate(u, w, c, s), all on one memory.
    ...fromGame(turn, 0.0001, { full: true }), routine: 'givens', tiles: EARLIER, tests: turnTests,
    *driver(ctx) {
      yield* ctx.call('givens');
      yield* ctx.call('rotate');
      yield* ctx.call('rotate', { x: 'u', y: 'w' });
    },
    params: [V('x', 'inout'), V('y', 'inout'), V('u', 'inout'), V('w', 'inout'), N('a'), N('b'), N('c', 'out'), N('s', 'out')],
    routines: [
      { name: 'givens', params: [N('a'), N('b'), N('c', 'out'), N('s', 'out')], returns: ['c', 's'] },
      { name: 'rotate', params: [V('x', 'inout'), V('y', 'inout'), N('c'), N('s')] },
    ],
    task: 'Write givens(a, b): find c and s with c² + s² = 1 and c·b − s·a = 0, and c = 1, s = 0 when b = 0. Write rotate(x, y, c, s): replace x by c·x + s·y and y by c·y − s·x, both worked out from the old x and y. Each test runs c, s = givens(x[k], y[k]), then rotate(x, y, c, s) and rotate(u, w, c, s).',
    does: 'Returns the c and s of the rotation that turns (a, b) into (r, 0); c = 1, s = 0 when b = 0.',
    fresh: 'Two programs. Numbers beyond 10³⁰⁰ stop the machine, and numbers below 10⁻³⁰⁰ become zero.',
    accept: 'c² + s² is within 0.01% of 1, the new y[k] within 0.01% of the length of (x[k], y[k]), and every rotated entry within 0.01% of the sizes of the two entries it is made from.',
    words: { off: 'the larger relative error is', of: '' },
    loops: ['once', 'entries'], signs: ['/=', 'stop if'], funcs: ['abs', 'sqrt'], parts: [],
    reference: { givens: GIVENS, rotate: ROTATE },
    solutions: {
      intended: { sheet: { givens: GIVENS, rotate: ROTATE }, expect: 'pass' },
      naive: { sheet: { givens: [once('r = sqrt(a * a + b * b)', 'c = a / r', 's = b / r')], rotate: ROTATE }, expect: 'fail', failsOn: 'entries near 10¹⁹⁹' },
      'turned in place': { sheet: { givens: GIVENS, rotate: [once('x = c * x + s * y', 'y = c * y - s * x')] }, expect: 'fail', failsOn: 'x[0] = 3, y[0] = 4' },
      'guarded for nothing to turn': { sheet: { givens: [once('c = 1', 's = 0', 'r = sqrt(a * a + b * b)', 'stop if r = 0', 'c = a / r', 's = b / r')], rotate: ROTATE }, expect: 'fail', failsOn: 'entries near 10⁻¹⁹⁹' },
      'scaled, unguarded': { sheet: { givens: [once(...GIVENS[0].orders.slice(3))], rotate: ROTATE }, expect: 'fail', failsOn: 'x[k] = y[k] = 0' },
      'no stop: c = |a|/r': { sheet: { givens: GIVENS_NO_STOP, rotate: ROTATE }, expect: 'pass' },
      'one pair at a time': { sheet: { givens: GIVENS, rotate: ROTATE_ENTRIES }, expect: 'pass' },
    },
  },
  {
    // The other half of TURN. No game job has this id. It earns the signs rotaterows and rotatecols.
    id: 'rotate', chapter: 4, title: 'ROTATE', P: turn.precision, routine: null, tiles: [], tests: rotateTests, measure: rotateMeasure, tol: 0.0001,
    earns: 'The signs rotaterows and rotatecols are now yours: they do this to two rows or two columns of a matrix.',
    params: [V('x', 'inout'), V('y', 'inout'), N('c'), N('s'), V('w', 'scratch')],
    task: 'Replace x by c·x + s·y and y by c·y − s·x, both worked out from the old x and y.',
    does: 'Rotates two columns.',
    fresh: 'Nothing new.',
    accept: 'each entry is within 0.01% of the sizes of the two entries it is made from.',
    words: { off: 'the worst entry is off by', of: 'of the sizes of the two entries it is made from' },
    loops: ['once', 'entries'], signs: [], funcs: [], parts: [],
    reference: [once('w = x', 'x = c * x + s * y', 'y = c * y - s * w')],
    solutions: {
      naive: { sheet: [once('x = c * x + s * y', 'y = c * y - s * x')], expect: 'fail', failsOn: 'x[0] = 3, y[0] = 4' },
      'one pair at a time': { sheet: [loop('x', 'rows', ['p = x.here', 'x.here = c * p + s * y.here', 'y.here = c * y.here - s * p'])], expect: 'pass' },
    },
  },
  {
    // The game's per-test cap, 20n² + 60 for an n × n H (here n = k + 1), and its tests; the check is
    // this job's own, since the player returns no Q (stairMeasure).
    ...fromGame(staircase, 0.0001, { full: true }), check: undefined, routine: 'hessenbergQR', tiles: [...EARLIER, 'gramSchmidt', 'mirror', 'householderQR', 'givens'],
    tests: stairTests, measure: stairMeasure,
    params: [M('H', 'inout', ['k+1', 'k']), V('g', 'inout', ['k+1'])],
    task: 'H has one row more than columns, and nothing below the entry under its diagonal. Make it upper triangular by rotations and apply the same rotations to g.',
    does: 'Makes H upper triangular by rotations and applies them to g. H has one row more than columns and zeros below the entry under its diagonal.',
    fresh: 'next is the row after the current one. first(H.below) is the entry just under the diagonal.',
    accept: 'some orthogonal Q takes the new H and g back to the old ones, to within 0.01% of their size.',
    words: { off: 'the new H and g are off by', of: 'of the size of the old ones' },
    loops: ['once', 'diag', 'rows', 'cols'], ranges: true, signs: [], funcs: ['first', 'rotaterows'], parts: ['H.hereDown'],
    reference: [loop('H', 'diag', ['c, s = givens(H.here, first(H.below))', 'rotaterows(H, g, here, next, c, s)'])],
    solutions: {
      // beta, householderQR's column of coefficients, made as a temporary of k entries
      naive: { sheet: [once("beta = H' * g", 'householderQR(H, beta, g)')], expect: 'fail', failsOn: 'random 1, 12 by 11' },
      'g left alone': { sheet: [loop('H', 'diag', ['c, s = givens(H.here, first(H.below))', 'rotaterows(H, here, next, c, s)'])], expect: 'fail', failsOn: 'three by three' },
    },
  },
];
