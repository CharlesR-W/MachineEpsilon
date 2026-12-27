// Chapter 2: banded and symmetric systems. The job format is described in ../kit.js.
// Findings, language requests and verdicts: docs/frames/reports/ch02.md.
import * as ch2 from '../../jobs/ch02-structure.js';
import { M, V, loop, once, fromGame } from '../kit.js';

const TOL = 0.02;
const WORDS = { off: 'the worst equation is off by', of: 'of its size (the sizes of its coefficients times the largest unknown, plus b)' };
const ACCEPT = 'each equation is off by at most 2% of its size.';

// The game's chapter 2 jobs have no job-wide limit, only a cycleCap on each test, which today's judge
// ignores. cap is the largest of them (the one for n = 40), so it catches the same slow programs.
const capped = (src, cap) => ({ ...fromGame(src, TOL), maxCost: cap });

// HALF and NO ROOTS: the game's driver calls a factor routine once, then a solve routine for each of
// three vectors b (cycleCap 4000 per test, from the game's tests). A is half-stored: symmetric, its lower
// half kept, so a step storing into A.belowRight works out (and pays for) the lower half alone. The
// routines have no scratch arrays: a temporary is the routine's own and goes when it ends.
const halfParams = () => [M('A', 'inout', ['n', 'n'], 'lower', { symmetric: true }), V('b'), V('x', 'out')];
const halfRoutines = (factor, solve) => [
  { name: factor, params: [M('A', 'inout', ['n', 'n'], 'lower', { symmetric: true })] },
  { name: solve, params: [M('A', 'in', ['n', 'n'], 'lower', { symmetric: true }), V('b'), V('x', 'out')] },
];
// Programs used more than once below.
const ELIMINATE = [loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here'])];
const BAND_DOWN = loop('A', 'diag', ['m = first(A.below) / A.here', 'first(A.belowRight) -= m * first(A.right)', 'first(b.below) -= m * b.here'], 'fwd', 'butLast');
// Cholesky: L·L' = A over the lower half of A; then L·y = b down and L'·x = y up (y kept in x).
const CHOLESKY = [loop('A', 'diag', ['A.here = sqrt(A.here)', 'A.below /= A.here', "A.belowRight -= A.below * A.below'"])];
const CHOLESKY_SOLVE = [
  loop('A', 'diag', ['x.here = (b.here - A.left * x.above) / A.here']),
  loop('A', 'diag', ["x.here = (x.here - A.below' * x.below) / A.here"], 'back'),
];
// LDL': the pivots D on the diagonal, the multipliers L below it; then L·y = b down, D·L'·x = y up.
const LDL = [loop('A', 'diag', ["A.belowRight -= A.below / A.here * A.below'", 'A.below /= A.here'])];
const LDL_SOLVE = [
  loop('A', 'diag', ['x.here = b.here - A.left * x.above']),
  loop('A', 'diag', ["x.here = x.here / A.here - A.below' * x.below"], 'back'),
];

export const jobs = [
  {
    ...capped(ch2.band, 1000), routine: 'bandsolve',
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b. A is tridiagonal: zero except on the diagonal and next to it.',
    does: 'Solves A·x = b for a tridiagonal A. Overwrites A and b.',
    fresh: 'first(A.belowRight) is the next diagonal entry. A loop may leave out its first or last position.',
    accept: ACCEPT, words: WORDS,
    loops: ['diag', 'once'], ranges: true, signs: ['-='], funcs: ['first'], parts: [],
    // The stand-in: divides by the pivot afresh in every term.
    reference: [
      loop('A', 'diag', ['first(A.belowRight) -= first(A.below) / A.here * first(A.right)', 'first(b.below) -= first(A.below) / A.here * b.here'], 'fwd', 'butLast'),
      loop('A', 'diag', ['x.here = b.here / A.here']),
      loop('A', 'diag', ['x.here -= first(A.right) * first(x.below) / A.here'], 'back', 'butLast'),
    ],
    solutions: {
      // x = b / A is needed at the last position only; the last loop overwrites the others.
      intended: { sheet: [BAND_DOWN, loop('A', 'diag', ['x.here = b.here / A.here']), loop('A', 'diag', ['x.here = (b.here - first(A.right) * first(x.below)) / A.here'], 'back', 'butLast')], expect: 'pass' },
      naive: { sheet: [once('solve(A, b, x)')], expect: 'fail', failsOn: 'random, n = 40' },
      'whole blocks': { sheet: [...ELIMINATE, once('backsolve(A, b, x)')], expect: 'fail', failsOn: 'random, n = 40' },
      'narrow elimination, backsolve tile': { sheet: [BAND_DOWN, once('backsolve(A, b, x)')], expect: 'fail', failsOn: 'random, n = 40' },
    },
    // Wished for (request R1, reach): the program of ELIMINATE, looking one place past the diagonal.
    //   loop along the diagonal of A, reach 1:         A.below /= A.here
    //                                                  A.belowRight -= A.below * A.right
    //                                                  b.below -= A.below * b.here
    //   loop back along the diagonal of A, reach 1:    x.here = (b.here - A.right * x.below) / A.here
  },
  {
    ...capped(ch2.arrow, 1000), routine: 'arrowsolve',
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b. A is an arrowhead matrix: zero except in its first row, its first column and on its diagonal.',
    does: 'Solves A·x = b for an arrowhead A. Overwrites A and b.',
    fresh: '', accept: ACCEPT, words: WORDS,
    loops: ['diag', 'once'], ranges: true, signs: ['-='], funcs: ['first'], parts: [],
    reference: [
      loop('A', 'diag', ['first(A) -= first(A.above) / A.here * first(A.left)', 'first(b) -= first(A.above) / A.here * b.here'], 'fwd', 'butFirst'),
      once('first(x) = first(b) / first(A)'),
      loop('A', 'diag', ['x.here = b.here / A.here - first(A.left) / A.here * first(x)'], 'fwd', 'butFirst'),
    ],
    solutions: {
      intended: {
        sheet: [
          loop('A', 'diag', ['m = first(A.above) / A.here', 'first(A) -= m * first(A.left)', 'first(b) -= m * b.here'], 'fwd', 'butFirst'),
          once('first(x) = first(b) / first(A)'),
          loop('A', 'diag', ['x.here = (b.here - first(A.left) * first(x)) / A.here'], 'fwd', 'butFirst'),
        ],
        expect: 'pass',
      },
      naive: { sheet: [once('solve(A, b, x)')], expect: 'fail', failsOn: 'random, n = 40' },
      'the band routine': { sheet: [once('bandsolve(A, b, x)')], expect: 'fail', failsOn: 'three lines' },
      // The idea is there (last unknown first, so nothing fills in) but whole blocks of zeros are worked out.
      'right order, whole blocks': {
        sheet: [
          loop('A', 'diag', ['A.above = A.above / A.here', 'A.aboveLeft -= A.above * A.left', 'b.above -= A.above * b.here'], 'back'),
          loop('A', 'diag', ['x.here = (b.here - A.left * x.above) / A.here']),
        ],
        expect: 'fail', failsOn: 'random, n = 40',
      },
    },
  },
  {
    ...fromGame(ch2.half, TOL, { full: true }), routine: null, // would earn symfactor and symsolve: see the report
    params: halfParams(), routines: halfRoutines('symfactor', 'symsolve'),
    task: 'Solve A·x = b for one A and three vectors b: symfactor(A) runs once, then symsolve(A, b, x) runs for each b, with A as symfactor left it. A is symmetric and positive definite, and only its lower half is kept.',
    does: 'symfactor(A) factors a symmetric positive definite A kept as its lower half; symsolve(A, b, x) then solves A·x = b for one b.',
    fresh: "A half-stored array: A keeps only its lower half. A step that stores into A.belowRight works out its lower half alone, and pays for that half only, as in A.belowRight -= A.below * A.below'.",
    accept: 'after rescaling A to have ones on its diagonal, each equation is off by at most 2% of its size.', words: WORDS,
    loops: ['diag'], signs: ['-=', '/='], funcs: ['sqrt'], parts: [],
    reference: { symfactor: CHOLESKY, symsolve: CHOLESKY_SOLVE },
    solutions: {
      naive: { expect: 'fail', failsOn: 'two by two', sheet: {
        symfactor: [loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'])],
        symsolve: [once('lowersolve(A, b, x)')],
      } },
      // a column at a time, reading the finished columns on the left (left-looking): no block across the diagonal
      'from the left': { expect: 'pass', sheet: {
        symfactor: [loop('A', 'diag', ["A.here = sqrt(A.here - A.left * A.left')", "A.below = (A.below - A.belowLeft * A.left') / A.here"])],
        symsolve: CHOLESKY_SOLVE,
      } },
      'pivots kept apart': { expect: 'pass', sheet: { symfactor: LDL, symsolve: LDL_SOLVE } },
      'pivots left out': { expect: 'fail', failsOn: 'two by two', sheet: {
        symfactor: [loop('A', 'diag', ["A.here -= A.left * A.left'", "A.below = (A.below - A.belowLeft * A.left') / A.here"])],
        symsolve: LDL_SOLVE,
      } },
      'multipliers too soon': { expect: 'fail', failsOn: 'two by two', sheet: {
        symfactor: [loop('A', 'diag', ['A.below /= A.here', "A.belowRight -= A.below * A.below'"])],
        symsolve: LDL_SOLVE,
      } },
    },
  },
  {
    ...fromGame(ch2.noRoots, TOL, { full: true }), routine: null, // would earn signfactor and signsolve
    params: halfParams(), routines: halfRoutines('signfactor', 'signsolve'),
    task: 'Solve A·x = b for one A and three vectors b: signfactor(A) runs once, then signsolve(A, b, x) runs for each b. A is symmetric, only its lower half is kept, and a diagonal entry may be negative.',
    does: 'signfactor(A) factors a symmetric A kept as its lower half, without square roots; signsolve(A, b, x) then solves A·x = b for one b.',
    fresh: '', accept: ACCEPT, words: WORDS,
    loops: ['diag'], signs: ['-=', '/='], funcs: ['sqrt', 'abs'], parts: [],
    reference: { signfactor: LDL, signsolve: LDL_SOLVE },
    solutions: {
      naive: { expect: 'fail', failsOn: 'first diagonal negative', sheet: { signfactor: CHOLESKY, signsolve: CHOLESKY_SOLVE } },
      'roots of the sizes': { expect: 'fail', failsOn: 'first diagonal negative', sheet: {
        signfactor: [loop('A', 'diag', ['A.here = sqrt(abs(A.here))', 'A.below /= A.here', "A.belowRight -= A.below * A.below'"])],
        signsolve: CHOLESKY_SOLVE,
      } },
    },
  },
  {
    ...capped(ch2.inverse, 19200), routine: null, // a tile (tridiagonalInverse) that no later job wants
    // X's columns have a dimension of their own, so that a loop along the diagonal of A cuts X by rows.
    tests: () => fromGame(ch2.inverse, TOL).tests().map((t) => ({ ...t, dims: { ...t.dims, k: t.dims.n } })),
    params: [M('A', 'inout'), M('X', 'out', ['n', 'k']), V('l', 'scratch'), V('u', 'scratch'), V('r', 'scratch', ['k']), V('e', 'scratch', ['k']), M('F', 'scratch')],
    task: 'Put the inverse of A in X. A is tridiagonal.',
    does: 'Puts the inverse of a tridiagonal A in X.',
    fresh: '', accept: 'for each column of X, each equation is off by at most 2% of its size.', words: WORDS,
    loops: ['diag', 'cols', 'once'], ranges: true, signs: ['-='], funcs: ['first', 'identity'], parts: [],
    // l and u hold the entries beside the diagonal; r remembers the row of X found just before.
    reference: [
      once('X = identity', 'l = 0', 'u = 0', 'r = 0'), // l, u and r: the first and last entries are read as 0 before anything else is stored
      loop('A', 'diag', ['first(l.below) = first(A.below) / A.here', 'u.here = first(A.right)', 'first(A.belowRight) -= first(l.below) * u.here'], 'fwd', 'butLast'),
      loop('A', 'diag', ["X.here -= l.here * r'", "r = X.here'"]),
      loop('A', 'diag', ["X.here = (X.here - u.here * r') / A.here", "r = X.here'"], 'back'),
    ],
    solutions: {
      naive: { sheet: [loop('X', 'cols', ['e = 0', 'e.here = 1', 'bandsolve(A, e, X.here)'])], expect: 'fail', failsOn: 'two supports' },
      'a fresh copy for each column': { sheet: [loop('X', 'cols', ['e = 0', 'e.here = 1', 'F = A', 'bandsolve(F, e, X.here)'])], expect: 'fail', failsOn: 'random, n = 40' },
      'every column at once, whole blocks': {
        sheet: [
          once('X = identity'),
          loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'X.below -= A.below * X.here']),
          loop('A', 'diag', ['X.here = (X.here - A.right * X.below) / A.here'], 'back'),
        ],
        expect: 'fail', failsOn: 'random, n = 40',
      },
    },
    // Wished for (request R1, reach): BAND with the columns of the identity in place of b.
    //   once:                                          X = identity
    //   loop along the diagonal of A, reach 1:         A.below /= A.here
    //                                                  A.belowRight -= A.below * A.right
    //                                                  X.below -= A.below * X.here
    //   loop back along the diagonal of A, reach 1:    X.here = (X.here - A.right * X.below) / A.here
  },
];
