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

/**
 * HALF and NO ROOTS call one routine once and a second one for each of three vectors b (their driver).
 * Until the judge can do that, the three vectors are the columns of B and one program finds X.
 */
function severalRhs(src, cap) {
  const job = capped(src, cap), gameTests = job.tests;
  return {
    ...job,
    tests: () => gameTests().map((t) => ({
      ...t, dims: { ...t.dims, k: t.rhs.length },
      inputs: { A: t.inputs.A, B: t.inputs.A.map((_, i) => t.rhs.map((b) => b[i])), ...(t.inputs.x ? { X: t.inputs.x.map((v) => t.rhs.map(() => v)) } : {}) },
    })),
    measure(test, st) {
      // The numbers of X, a column at a time: what the game's driver returns.
      const result = test.rhs.map((_, j) => st.arrays.X.d.map((row) => row[j].m * 10 ** row[j].e));
      const verdict = src.check(test, {}, { loaded: test.inputs, result });
      return verdict.error === undefined ? Infinity : verdict.error * TOL;
    },
  };
}
const symParams = (...more) => [M('A', 'inout', ['n', 'n'], 'lower'), M('B', 'in', ['n', 'k']), M('X', 'out', ['n', 'k']), ...more];

// Programs used more than once below.
const ELIMINATE = [loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here'])];
const BAND_DOWN = loop('A', 'diag', ['m = first(A.below) / A.here', 'first(A.belowRight) -= m * first(A.right)', 'first(b.below) -= m * b.here'], 'fwd', 'butLast');
const CHOLESKY = loop('A', 'diag', ["A.here = sqrt(A.here - A.left * A.left')", "A.below = (A.below - A.belowLeft * A.left') / A.here"]);
const CHOLESKY_SOLVE = [
  loop('A', 'diag', ['X.here = (B.here - A.left * X.above) / A.here']),
  loop('A', 'diag', ["X.here = (X.here - A.below' * X.below) / A.here"], 'back'),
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
    ...severalRhs(ch2.half, 4000), routine: null, // would earn cholesky(A) and choleskySolve(A, b, x): see the report
    params: symParams(),
    task: 'Solve A·X = B, a column of X for each column of B. A is symmetric and positive definite, and only its lower half is stored.',
    does: 'Solves A·X = B for a symmetric positive definite A stored as its lower half.',
    fresh: '', accept: 'after rescaling A to have ones on its diagonal, each equation is off by at most 2% of its size.', words: WORDS,
    loops: ['diag'], signs: ['-=', '/='], funcs: ['sqrt'], parts: [],
    reference: [CHOLESKY, ...CHOLESKY_SOLVE],
    solutions: {
      naive: {
        sheet: [loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'X.here = B.here - A.left * X.above'])],
        expect: 'fail', failsOn: 'two by two',
      },
      // Knows that A.right is the mirror of A.below, but works out the half that is not stored too.
      'both halves of the block': {
        sheet: [loop('A', 'diag', ['A.here = sqrt(A.here)', 'A.below /= A.here', "A.belowRight -= A.below * A.below'"]), ...CHOLESKY_SOLVE],
        expect: 'fail', failsOn: 'three by three',
      },
      'pivots left out': {
        sheet: [
          loop('A', 'diag', ["A.here -= A.left * A.left'", "A.below = (A.below - A.belowLeft * A.left') / A.here"]),
          loop('A', 'diag', ['X.here = B.here - A.left * X.above']),
          loop('A', 'diag', ["X.here = X.here / A.here - A.below' * X.below"], 'back'),
        ],
        expect: 'fail', failsOn: 'two by two',
      },
    },
    // Wished for (request R2, a step on a block of a half-stored array works out its stored half only):
    //   loop along the diagonal of A:   A.here = sqrt(A.here)
    //                                   A.below /= A.here
    //                                   A.belowRight -= A.below * A.below'
  },
  {
    ...severalRhs(ch2.noRoots, 4000), routine: null, // would earn ldl(A) and ldlSolve(A, b, x)
    params: symParams(M('W', 'scratch', ['n', 'n'], 'lower')),
    task: 'Solve A·X = B, a column of X for each column of B. A is symmetric, only its lower half is stored, and a diagonal entry may be negative.',
    does: 'Solves A·X = B for a symmetric A stored as its lower half, without square roots.',
    fresh: '', accept: ACCEPT, words: WORDS,
    loops: ['diag'], signs: ['-=', '/='], funcs: ['sqrt', 'abs'], parts: [],
    // W keeps each column before its division by the pivot.
    reference: [
      loop('A', 'diag', ["A.here -= W.left * A.left'", "W.below = A.below - W.belowLeft * A.left'", 'A.below = W.below / A.here']),
      loop('A', 'diag', ['X.here = B.here - A.left * X.above']),
      loop('A', 'diag', ["X.here = X.here / A.here - A.below' * X.below"], 'back'),
    ],
    solutions: {
      naive: { sheet: [CHOLESKY, ...CHOLESKY_SOLVE], expect: 'fail', failsOn: 'first diagonal negative' },
      'roots of the sizes': {
        sheet: [loop('A', 'diag', ["A.here = sqrt(abs(A.here - A.left * A.left'))", CHOLESKY.orders[1]]), ...CHOLESKY_SOLVE],
        expect: 'fail', failsOn: 'first diagonal negative',
      },
    },
    // Wished for (request R2), without W:
    //   loop along the diagonal of A:   A.belowRight -= A.below / A.here * A.below'
    //                                   A.below /= A.here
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
