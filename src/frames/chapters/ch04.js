// Chapter 4: right angles. The job format is described in ../kit.js.
import { ref } from '../../engine/index.js';
import { survey, squareUp, nearlyParallel, curve, mirror, mirrors, turn, staircase } from '../../jobs/ch04-right-angles.js';
import { colOf, M, V, N, loop, once, fromGame, gameTests, figureParts, orthoWhere } from '../kit.js';
import * as fp from '../../engine/fp.js';

// ---------- what the player could already have at each point (jobs of chapters 1, 3 and 12) ----------
const EARLIER = ['backsolve', 'lowersolve', 'eliminate', 'solve', 'refine', 'norm'];

// ---------- what each check names when a test fails (API.md §4 "Check": parts) ----------
/** The column j where A and Q·R differ most (by the length of A[:, j] − (Q·R)[:, j]). */
function factorWhere(mem, test, A = test.inputs.A) {
  const { Q, R } = mem;
  let worst = -1, at = 0;
  for (let j = 0; j < A[0].length; j++) {
    let ss = 0;
    for (let i = 0; i < A.length; i++) { const d = A[i][j] - Q[i].reduce((t, q, l) => t + q * R[l][j], 0); ss += d * d; }
    const e = Number.isNaN(ss) ? Infinity : ss;
    if (e > worst) { worst = e; at = j; }
  }
  return { columns: [at] };
}
const QR_PARTS = figureParts([
  { name: 'the columns of Q must be orthonormal', where: (mem) => orthoWhere(mem.Q) },
  { name: 'Q·R must equal A', where: factorWhere },
]);
const MIRRORS_PARTS = figureParts([
  'the reflections stored in A and beta must make an orthogonal Q',
  'Q·R must equal the A you were given, R being what is left on and above the diagonal of A',
  'b must end as Qᵀ·b, the same reflections applied to b',
]);
const TURN_PARTS = figureParts([
  'c² + s² must be 1',
  'the entry of y that b came from must become 0',
  'rotate(x, y, c, s) must make x into c·x + s·y and y into c·y − s·x',
  'rotate(u, w, c, s) must make u into c·u + s·w and w into c·w − s·u',
]);

/** The game's tests under the names Frames uses: its x[0] is first(x) here. names: { old: new } or a function. */
const renamed = (tests, names) => tests.map((t) => ({ ...t, name: typeof names === 'function' ? names(t.name) : names[t.name] ?? t.name }));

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

// ---------- MIRROR ----------
/**
 * The interface of mirror for a column of zeros (it may occur in TRIANGLE BY MIRRORS and TRIDIAGONAL):
 * alpha = 0, beta = 0, and first(v) not zero, since TRIANGLE BY MIRRORS divides by it. LAPACK does the
 * same (tau = 0, v = (1, 0, …)). It costs one comparison and saves the callers a guard they cannot write.
 */
const MIRROR_START = ['alpha = -sign(first(x)) * norm(x)', 'v = x', 'first(v) = 1', 'beta = 0', 'stop if alpha = 0'];
const MIRROR = [once(...MIRROR_START, 'first(v) = first(x) - alpha', "beta = 2 / (v' * v)")];
const gameMirror = fromGame(mirror, 0.00005);
const mirrorTests = () => [
  ...renamed(gameMirror.tests(), (name) => name.replace('x[0]', 'first(x)')),
  { name: 'x all zero', dims: { n: 3 }, inputs: { x: [0, 0, 0], v: [9, 9, 9] } },
  { name: 'zeros below first(x) < 0', dims: { n: 3 }, inputs: { x: [-7, 0, 0], v: [0, 0.5, 0] } },
];
/** The game's check, which divides by the length of x, and the rule above for x all zero. */
function mirrorMeasure(test, st) {
  if (test.inputs.x.some((v) => v !== 0)) return gameMirror.measure(test, st);
  const v = colOf(st, 'v'), zero = (name) => st.scal[name] !== undefined && fp.toNumber(st.scal[name]) === 0;
  return zero('alpha') && zero('beta') && v[0] !== 0 && Math.abs(v[0]) >= 1e-100 * Math.hypot(...v) ? 0 : Infinity;
}
/** TRIANGLE BY MIRRORS with columns that are zero from the diagonal down, or already zero below it. */
const mirrorsTests = () => [
  ...gameTests(mirrors)(),
  { name: 'column 2 all zero', dims: { m: 4, n: 3 }, inputs: { A: [[1, 0, 2], [2, 0, -1], [-2, 0, 3], [4, 0, 1]], b: [1, 2, -1, 3] } },
  { name: 'column 1 zero below its top entry', dims: { m: 4, n: 3 }, inputs: { A: [[5, 1, 2], [0, 3, -1], [0, 4, 2], [0, 0, 6]], b: [2, 1, -1, 4] } },
];

// ---------- TURN ----------
const TURN_NAMES = {
  'x[0] = 3, y[0] = 4': 'a = 3, b = 4', 'k = 1': 'a and b from row 2', 'y[k] is already 0': 'b is already 0', 'x[k] = y[k] = 0': 'a = b = 0',
  'x[k] = 0': 'a = 0', 'n = 1': 'one row', 'n = 12, k = 11': '12 rows, a and b from the last',
};
/** a and b are the entries x[k], y[k] that TURN rotates. */
const turnTests = () => renamed(gameTests(turn)(), TURN_NAMES).map((t) => ({ ...t, inputs: { ...t.inputs, a: t.inputs.x[t.inputs.k], b: t.inputs.y[t.inputs.k] } }));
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
// ---------- STAIRCASE ----------
/**
 * The game's n × n Hessenberg matrices, with the last column split off as g: H is then (k + 1) × k, as
 * Arnoldi leaves it, and g goes through the same rotations. The extra test is the g that GMRES has.
 * Each keeps the game's own cycle cap for its n = k + 1.
 */
function stairTests() {
  const split = (t) => ({
    ...t, // the game's cycle cap, 20n² + 60 for its n × n H
    name: ({ 'three by three': 'three by two', 'H[0, 0] = 0': 'top left entry 0' })[t.name] ?? t.name.replace(/n = (\d+)/, (_, n) => `${n} by ${n - 1}`),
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
    task: 'A has more rows than columns, so in general no x makes A·x equal to b. Put in x the least squares solution: the x that makes the residual b − A·x as short as possible. G (n by n) and z (n entries) are working space.',
    does: 'Finds the x that makes the residual b − A·x shortest (least squares). A has more rows than columns.',
    fresh: "Aᵀ is A with rows and columns exchanged. It has a row for each column of A.",
    accept: 'the residual b − A·x has dot product 0 with every column of A, to within 0.1% of the size of A times the length of b. The size of A is the square root of the sum of its squared entries.',
    earns: 'leastSquares is now a tile in later jobs.',
    par: { cycles: 1691, size: 3, error: 0.275 }, views: [],
    hints: [
      'Step through "one length, 4 readings". A is a column of four 1s and b holds four readings of one length, from 10.18 to 10.41. The best x is their average, 10.29. The first row alone gives 10.24. The program must use every row of A.',
      'At the best x the residual b − A·x has dot product 0 with every column of A. If it did not, changing x a little would make the residual shorter. Each column gives one equation, so there are n equations for the n unknowns in x.',
      "Written together, the n equations are Aᵀ·(b − A·x) = 0, or (Aᵀ·A)·x = Aᵀ·b. They are called the normal equations. Steps outside a loop are enough: put the matrix in G, put the right-hand side in z, and let solve find x.",
    ],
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
    ...fromGame(squareUp, 1, { parts: QR_PARTS }), routine: 'gramSchmidt',
    params: qrParams(),
    task: 'Find the QR factorization of A: A = Q·R. The columns of Q must be orthonormal, which means that each has length 1 and any two have dot product 0. R is upper triangular: write its diagonal and the entries above it. Q and R may hold old numbers at the start.',
    does: 'Factors A = Q·R: Q has orthonormal columns (length 1, any two with dot product 0) and R is upper triangular.',
    fresh: 'In this chapter the machine keeps 6 digits. In a loop over the columns of A, Q.here is a whole column and Q.left is all the columns before it. R.here is a diagonal entry and R.above is the entries above it. The sign /= divides what is on its left by the number on its right.',
    accept: QR_ACCEPT,
    earns: 'gramSchmidt is now a tile in later jobs.',
    par: { cycles: 3440, size: 5, error: 0.028 }, views: [],
    hints: [
      'Step through "two columns": A has the columns (3, 4, 0) and (7, 1, 12). The first has length 5, so column 1 of Q is (0.6, 0.8, 0). Column 2 of A has dot product 5 with it. Subtract 5 times (0.6, 0.8, 0) and (4, −3, 12) is left. That has dot product 0 with column 1 of Q, and length 13.',
      'Use one loop over the columns of A, first to last. For each column, find its dot product with every column in Q.left. Subtract from A.here that many times each of those columns. Divide what is left by its length to get Q.here. The dot products and the length are the entries of R.',
      "This is the Gram–Schmidt method. Q.leftᵀ × A.here gives all the dot products at once, as a column; keep it in R.above. Q.left × R.above is then the part to subtract. Get R.here from norm after the subtraction, and divide Q.here by it last.",
    ],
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
    ...fromGame(nearlyParallel, 1, { parts: QR_PARTS }), routine: 'orthonormalize', tiles: ['norm', 'gramSchmidt'],
    params: qrParams(),
    task: 'Find the QR factorization A = Q·R, as in SQUARE UP: Q has orthonormal columns (length 1, any two with dot product 0) and R is upper triangular. Here the columns of A are nearly parallel, and the tile gramSchmidt is not accurate enough. Q and R may hold old numbers at the start.',
    does: 'Factors A = Q·R like gramSchmidt, and is more accurate when the columns of A are nearly parallel.',
    accept: QR_ACCEPT,
    earns: 'orthonormalize is now a tile in later jobs.',
    par: { cycles: 9823, size: 6, error: 0.148 }, views: ['tape', 'drift'],
    hints: [
      'Run gramSchmidt(A, Q, R) on "three nearly parallel". The columns of A are (1, e, 0, 0), (1, 0, e, 0) and (1, 0, 0, e) with e = 0.0041. Columns 2 and 3 of Q should have dot product 0 and have about −0.1. Very little of a column is left after the subtractions, so rounding errors are a large part of it.',
      'gramSchmidt takes every dot product from the original column. Take each one from what is left after the earlier subtractions, so that it also removes their rounding errors. To do that, change the order: as soon as a column of Q is finished, subtract its part from all the later columns.',
      "This is modified Gram–Schmidt. Copy A to Q in a step outside a loop, then loop over the columns of Q. First get R.here and Q.here from the length of Q.here. Then Q.hereᵀ × Q.right gives the dot products with all the later columns, a row to keep in R.right. Last, subtract Q.here × R.right from Q.right.",
    ],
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
    // 0.007% (the game had 0.005%): the reference is then at 0.45 of what is allowed, not 0.64. A mirror
    // that only just passes still serves TRIANGLE BY MIRRORS and TRIDIAGONAL (test/frames-text-ch04.test.js).
    ...gameMirror, tol: 0.00007, tests: mirrorTests, measure: mirrorMeasure, routine: 'mirror',
    params: [V('x'), V('v', 'out'), N('alpha', 'out'), N('beta', 'out')],
    task: 'Find the reflection that sends the column x to (alpha, 0, …, 0). TRIANGLE BY MIRRORS uses it to make a column of a matrix zero below the diagonal. A reflection keeps every length, so it does not magnify rounding errors. It is given by a column v and a number beta = 2 / (vᵀv), and it turns any column y into y − beta·v·(vᵀy). Write v, alpha and beta. first(v) must never be 0. When every entry of x is 0, alpha and beta must be 0 instead.',
    does: 'Writes v and returns alpha and beta: y − beta·v·(vᵀy) sends x to (alpha, 0, …, 0). For x all zero, alpha = beta = 0. first(v) is never 0.',
    fresh: 'first(v) is the first entry of v, to read or to change. sign gives −1 for a negative number and +1 otherwise, also for zero.',
    accept: 'beta·(vᵀv) is within 0.007% of 2, and x is sent to within 0.007% of its length from (alpha, 0, …, 0). first(v) is at least 10⁻¹⁰⁰ times the length of v. For x all zero, alpha and beta are exactly 0.',
    earns: 'mirror is now a tile in later jobs.',
    par: { cycles: 1127, size: 7, error: 0.455 }, views: ['tape', 'drift'],
    hints: [
      'A reflection keeps lengths, so alpha is norm(x) or −norm(x). For x = (3, 4) that is 5 or −5. The reflection vector v is x − (alpha, 0, …, 0), here (−2, 4) or (8, 4). Then beta is 2 divided by the dot product of v with itself.',
      'Step through "near the axis, first(x) > 0", where x is (2, 0.003, 0.004). With alpha = norm(x) the first entry of v is 2 − 2.00001. That subtraction leaves no correct digit. With the other alpha the two numbers have the same sign and add up. The function sign can choose alpha for you.',
      'This is the Householder reflection, with alpha = −sign(first(x)) × norm(x). All the steps go outside a loop. A column of zeros would divide by zero, so first give first(v) and beta the values it needs (1 and 0), then write stop if alpha = 0. The steps after that find first(v) and beta for every other column.',
    ],
    words: { off: 'the larger relative error is', of: '' },
    loops: ['once'], signs: ['-='], funcs: ['first', 'sign', 'sqrt'], parts: [],
    reference: MIRROR,
    solutions: {
      naive: { sheet: [once('alpha = norm(x)', 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")], expect: 'fail', failsOn: 'near the axis, first(x) > 0' },
      'always the far end the other way': { sheet: [once('alpha = -norm(x)', 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")], expect: 'fail', failsOn: 'near the axis, first(x) < 0' },
      'sign by division': { sheet: [once('alpha = -first(x) / abs(first(x)) * norm(x)', 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")], expect: 'fail', failsOn: 'first(x) = 0' },
      'no guard for a zero column': { sheet: [once('alpha = -sign(first(x)) * norm(x)', 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")], expect: 'fail', failsOn: 'x all zero' },
      // beta = 0 and no fault here, but v is left all zero and TRIANGLE BY MIRRORS would divide by its first entry
      'zero column, v left at zero': { sheet: [once('alpha = -sign(first(x)) * norm(x)', 'v = x', 'first(v) -= alpha', 'beta = 0', 'stop if alpha = 0', "beta = 2 / (v' * v)")], expect: 'fail', failsOn: 'x all zero' },
      'length by hand': { sheet: [once("alpha = -sign(first(x)) * sqrt(x' * x)", ...MIRROR_START.slice(1), 'first(v) = first(x) - alpha', "beta = 2 / (v' * v)")], expect: 'pass' },
    },
  },
  {
    ...fromGame(mirrors, 0.0004, { parts: MIRRORS_PARTS }), tests: mirrorsTests, routine: 'householderQR',
    params: [M('A', 'inout', ['m', 'n']), V('beta', 'out'), V('b', 'inout', ['m']), V('v', 'scratch', ['m'])],
    task: 'Make A (m rows, n columns, m ≥ n) upper triangular with one reflection per column, and apply the same reflections to b. At the end A holds R on and above its diagonal. Below the diagonal, each column holds its reflection vector v divided by the first entry of v; that first entry is then 1 and is not stored. beta holds, for each column, the number beta that goes with the divided vector. v is working space.',
    does: 'Factors A = Q·R by reflections. R is on and above the diagonal of A, the reflections are below it and in beta, and b becomes Qᵀb.',
    fresh: 'A tile can work on part of an array: A.hereDown is the current column from the diagonal down. A.rightDown is all the later columns, from the current row down. A call of mirror starts with two names, as in alpha, t = mirror(…), because it returns two numbers.',
    accept: 'with Q the product of the stored reflections, QᵀQ differs from the identity by at most 0.0004 (the square root of the sum of the squared differences). Q·R matches the original A, and the new b matches Qᵀb, to within 0.04%. A zero b must stay zero.',
    earns: 'householderQR is now a tile in later jobs.',
    par: { cycles: 4529, size: 7, error: 0.085 }, views: [],
    hints: [
      'Step through "by hand, two columns": A has the columns (3, 4, 0) and (1, 2, 5). The first reflection sends column 1 to (−5, 0, 0), and column 2 and b go through it too. The second reflection works on rows 2 and 3 only, so the zeros in column 1 stay.',
      'Use one loop along the diagonal of A. mirror takes A.hereDown, writes v.hereDown and returns alpha and a coefficient t. Apply y − t·v·(vᵀy) to A.rightDown and to b.hereDown, then put alpha in A.here. The formula works on all the later columns at once.',
      "This is Householder QR. The first update subtracts t × v.hereDown × (v.hereDownᵀ × A.rightDown) from A.rightDown; b.hereDown gets the same. For storing, dividing v by v.here and multiplying t by v.here twice gives the same reflection. The divided vector goes in A.below and the new t in beta.here.",
    ],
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
    task: 'The readings y were taken at the times t. Find the n coefficients c of the polynomial c₁ + c₂·t + c₃·t² + … that fits them best: the sum of the squared differences from y is as small as possible. A, Q, R, w and z are working space.',
    does: 'Finds the n coefficients c of the polynomial that best fits the readings y at the times t (least squares).',
    fresh: 'powers(t, A) fills the columns of A with 1, t, t², … so that A·c is the polynomial at every time.',
    accept: 'the difference between c and the best coefficients is at most 0.1% of the length of the best c.',
    earns: 'polyfit is now a tile in later jobs.',
    par: { cycles: 22536, size: 5, error: 0.364 }, views: ['drift'],
    hints: [
      'After powers(t, A), the best c is the least squares solution of A·c = y. The tile leastSquares finds it well enough on the short tests. On "degree 7, 12 readings" (8 coefficients) its c is off by more than 0.1%.',
      'With many powers of t the columns of A are nearly parallel. leastSquares solves with AᵀA, which magnifies rounding errors by the square of what A does. Work with a QR factorization of A instead. When A = Q·R, the best c solves R·c = the first n entries of Qᵀy.',
      'householderQR(A, z, w), with w a copy of y, leaves R on and above the diagonal of A and Qᵀy in w. What remains is a triangular system. Solve it as in TRIANGLE: loop along the diagonal of A, last to first, and find c.here from w.here, A.right, c.below and A.here.',
    ],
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
    // It also stands for the former job ROTATE, whose program and tests were the second half of this one.
    ...fromGame(turn, 0.0001, { full: true, parts: TURN_PARTS }), routine: 'givens', tiles: EARLIER, tests: turnTests,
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
    task: 'Write two programs. givens(a, b) returns c and s with c² + s² = 1 and c·b − s·a = 0; when b = 0 it returns c = 1 and s = 0. rotate(x, y, c, s) replaces x by c·x + s·y and y by c·y − s·x, both worked out from the old x and y. Each test takes a and b from one row of x and y, runs givens, and rotates x, y and then u, w with that c and s.',
    does: 'Returns the c and s of the rotation that turns (a, b) into (r, 0), where r is the length of (a, b). When b = 0, c = 1 and s = 0.',
    fresh: 'This job has two programs, each with its own blocks. Numbers beyond 10³⁰⁰ stop the machine, and numbers below 10⁻³⁰⁰ become zero.',
    accept: 'c² + s² is within 0.01% of 1. The entry of y that b came from becomes 0, to within 0.01% of the length of (a, b). Every rotated entry is within 0.01% of the sizes of the two entries it is made from.',
    earns: 'givens is now a tile in later jobs. The functions rotaterows and rotatecols do what rotate does, to two rows or two columns of a matrix.',
    par: { cycles: 998, size: 12, error: 0.073 }, views: ['tape'],
    hints: [
      'For a = 3 and b = 4 the length of (a, b) is 5, so c = 0.6 and s = 0.8: a and b, each divided by the length. In rotate, the new y needs the old x. Copy x to another name before you change it.',
      'Step through "entries near 10¹⁹⁹": a × a is too large for the machine. On "entries near 10⁻¹⁹⁹" the squares become 0, and so does the length. Dividing a and b by the same positive number does not change c and s. Divide by a number of about their own size before squaring.',
      'This is a Givens rotation. givens needs only steps outside a loop: set c = 1 and s = 0, then stop if b = 0. After that, divide a and b by abs(a) + abs(b), call the results c and s, and divide both by the length of (c, s), found with sqrt. rotate needs three steps outside a loop, the first a copy of x.',
    ],
    words: { off: 'the larger relative error is', of: '' },
    loops: ['once', 'entries'], signs: ['/=', 'stop if'], funcs: ['abs', 'sqrt'], parts: [],
    reference: { givens: GIVENS, rotate: ROTATE },
    solutions: {
      intended: { sheet: { givens: GIVENS, rotate: ROTATE }, expect: 'pass' },
      naive: { sheet: { givens: [once('r = sqrt(a * a + b * b)', 'c = a / r', 's = b / r')], rotate: ROTATE }, expect: 'fail', failsOn: 'entries near 10¹⁹⁹' },
      'turned in place': { sheet: { givens: GIVENS, rotate: [once('x = c * x + s * y', 'y = c * y - s * x')] }, expect: 'fail', failsOn: 'a = 3, b = 4' },
      'guarded for nothing to turn': { sheet: { givens: [once('c = 1', 's = 0', 'r = sqrt(a * a + b * b)', 'stop if r = 0', 'c = a / r', 's = b / r')], rotate: ROTATE }, expect: 'fail', failsOn: 'entries near 10⁻¹⁹⁹' },
      'scaled, unguarded': { sheet: { givens: [once(...GIVENS[0].orders.slice(3))], rotate: ROTATE }, expect: 'fail', failsOn: 'a = b = 0' },
      'no stop: c = |a|/r': { sheet: { givens: GIVENS_NO_STOP, rotate: ROTATE }, expect: 'pass' },
      'one pair at a time': { sheet: { givens: GIVENS, rotate: ROTATE_ENTRIES }, expect: 'pass' },
    },
  },
  {
    // The game's per-test cap, 20n² + 60 for an n × n H (here n = k + 1), and its tests; the check is
    // this job's own, since the player returns no Q (stairMeasure).
    ...fromGame(staircase, 0.0001, { full: true }), check: undefined, routine: 'hessenbergQR', tiles: [...EARLIER, 'gramSchmidt', 'mirror', 'householderQR', 'givens'],
    tests: stairTests, measure: stairMeasure,
    params: [M('H', 'inout', ['k+1', 'k']), V('g', 'inout', ['k+1'])],
    task: 'H has k + 1 rows and k columns. Below its diagonal, only the entry directly under each diagonal entry can be nonzero (such a matrix is called Hessenberg). Make H upper triangular by rotating pairs of rows, and apply the same rotations to g.',
    does: 'Makes H upper triangular by rotations and applies them to g. H has one row more than columns and is zero below the entries directly under its diagonal.',
    fresh: 'rotaterows(H, g, here, next, c, s) does to two rows of H and of g what rotate did to x and y in TURN. here is the current row and next is the row after it. first(H.below) is the entry just under the diagonal. A loop can now leave out its first or its last position: choose this at the top of the loop.',
    accept: 'some matrix Q with orthonormal columns takes the new H and g back to the old ones, to within 0.01% of their size. Entries below the diagonal of the new H are not read. A test allows 20·(k + 1)² + 60 cycles.',
    earns: 'hessenbergQR is now a tile in later jobs.',
    par: { cycles: 3995, size: 3, error: 0.021 }, views: [],
    hints: [
      'Each column of H has one entry to remove, the one just under the diagonal. One rotation of the current row and the next row does it. householderQR works on whole columns instead, and on "random 1, 12 by 11" it goes over the cycle limit.',
      'Use one loop along the diagonal of H, first to last. The tile givens finds the c and s that turn a pair (a, b) into (r, 0). In each column that pair is H.here and first(H.below). Then rotate the two rows, in H and in g.',
      'These are Givens rotations on a Hessenberg matrix. The loop needs two steps. The first is a call of givens that starts with c, s = and takes the two entries. The second is rotaterows on the rows here and next with that c and s. Name both H and g in it.',
    ],
    words: { off: 'the new H and g are off by', of: 'of the size of the old ones' },
    loops: ['once', 'diag', 'rows', 'cols'], ranges: true, signs: [], funcs: ['first', 'rotaterows'], parts: ['H.hereDown'],
    reference: [loop('H', 'diag', ['c, s = givens(H.here, first(H.below))', 'rotaterows(H, g, here, next, c, s)'])],
    solutions: {
      // beta, householderQR's column of coefficients, made as a temporary of k entries
      naive: { sheet: [once("beta = H' * g", 'householderQR(H, beta, g)')], expect: 'fail', failsOn: 'random 1, 12 by 11' },
      'g left alone': { sheet: [loop('H', 'diag', ['c, s = givens(H.here, first(H.below))', 'rotaterows(H, here, next, c, s)'])], expect: 'fail', failsOn: 'three by two' },
    },
  },
];
