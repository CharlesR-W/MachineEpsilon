// Chapter 2: banded and symmetric systems. The job format is described in ../kit.js.
// Findings and measurements: docs/frames/reports/ch02.md. NO ROOTS was merged into HALF, whose tests
// include it; INVERSE is hidden (a near-duplicate of BAND).
import * as ch2 from '../../jobs/ch02-structure.js';
import { M, V, loop, once, fromGame, gameTests } from '../kit.js';

const TOL = 0.02;
const WORDS = { off: 'the worst equation is off by', of: 'of its size (the sizes of its coefficients added up, times the largest unknown, plus the size of b)' };
const OFF = 'each equation is off by at most 2% of its size';
const ACCEPT = `${OFF}.`;
const ACCEPT_25 = `${OFF}, and a test takes at most 25 cycles per unknown (1,000 for n = 40).`;

// BAND and ARROW have no job-wide limit, only a cycleCap on each test (25 cycles per unknown; 12 per
// entry of the inverse for INVERSE): judged as the game judges them.
const capped = (src) => fromGame(src, TOL, { full: true });
/** A game job's tests under plain names: { old: new }; a name not listed stays. */
const renamed = (src, names) => () => gameTests(src)().map((t) => ({ ...t, name: names[t.name] ?? t.name }));

// HALF: the game's driver calls symfactor once, then symsolve for each of three vectors b, with one limit
// for the four calls together: 3,000 cycles. The game's 4,000 let a program factor A again for every b
// (3,450 cycles for n = 12, against 1,778 for the reference and 2,570 for the slowest honest program). A is half-stored: symmetric, its lower half kept, so a step storing
// into A.belowRight works out (and pays for) the lower half alone.
// The tests are the game's HALF, then its NO ROOTS (negative diagonal entries, where square roots stop).
// All are judged by NO ROOTS' checker: HALF's own divides by the square root of each diagonal entry.
const HALF_SRC = { ...ch2.half, check: ch2.noRoots.check };
const mixedSigns = (name) => (name === 'old numbers in x' ? 'old numbers in x, second diagonal negative' : name.replace(/^random, /, 'random, mixed signs, '));
const HALF_CAP = 3000;
const halfTests = () => [
  ...renamed(ch2.half, { 'two by two': 'n = 2', 'three by three': 'n = 3', 'one by one': 'n = 1' })(),
  ...gameTests(ch2.noRoots)().map((t) => ({ ...t, name: mixedSigns(t.name) })),
].map((t) => ({ ...t, cycleCap: HALF_CAP }));
const HALF_A = (role) => M('A', role, ['n', 'n'], 'lower', { symmetric: true });

// Programs used more than once below.
const ELIMINATE = [loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here'])];
const BAND_DOWN = loop('A', 'diag', ['m = first(A.below) / A.here', 'first(A.belowRight) -= m * first(A.right)', 'first(b.below) -= m * b.here'], 'fwd', 'butLast');
const BAND_FORWARD = loop('A', 'diag', ['first(x.below) = (first(b.below) - first(A.below) * x.here) / first(A.belowRight)'], 'fwd', 'butLast');
// Without square roots: the pivots on the diagonal, the multipliers below it; then down, then back up.
const SYMFACTOR = [loop('A', 'diag', ['m = A.below / A.here', "A.belowRight -= m * A.below'", 'A.below = m'])];
const SYMSOLVE = [
  loop('A', 'diag', ['x.here = b.here - A.left * x.above']),
  loop('A', 'diag', ["x.here = x.here / A.here - A.below' * x.below"], 'back'),
];
// With square roots (Cholesky): L·L' = A over the lower half of A; then L·y = b down and L'·x = y up.
const ROOTS_SOLVE = [
  loop('A', 'diag', ['x.here = (b.here - A.left * x.above) / A.here']),
  loop('A', 'diag', ["x.here = (x.here - A.below' * x.below) / A.here"], 'back'),
];

export const jobs = [
  {
    ...capped(ch2.band), routine: 'bandsolve',
    tests: renamed(ch2.band, { 'three supports': 'n = 3', 'four supports': 'n = 4', 'one support': 'n = 1' }),
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b, with at most 25 cycles per unknown. A is tridiagonal: every entry is zero except those on the diagonal and directly beside it. Each diagonal entry is larger than the rest of its row added up, so rows need no exchange. A and b may be overwritten. n is at most 40.',
    does: 'Solves A·x = b for a tridiagonal A. Overwrites A and b.',
    fresh: 'In this chapter the machine keeps 4 digits. first(…) also takes a part with rows and columns: first(A.belowRight) is its top-left entry, the next one on the diagonal. A loop may leave out its first or its last position.',
    earns: 'bandsolve is now a tile in later jobs. For n = 40 the solve tile takes 48,261 cycles.',
    accept: ACCEPT_25, words: WORDS, views: [],
    par: { cycles: 2526, size: 7, error: 0.013 },
    hints: [
      'On "random, n = 40" the solve tile goes over 1,000 cycles. Only 118 of the 1,600 entries of A are not zero, and arithmetic on a zero costs as much as on any other number. Beside each diagonal entry A.here, work only with its neighbours: first(A.right), first(A.below) and first(A.belowRight).',
      'Removing an unknown from a neighbouring equation changes two numbers: that row\'s diagonal entry and its entry of b. One loop along the diagonal does this. Leave out the last position, which has no neighbour below. A second loop, in the other direction, finds x one entry at a time.',
      'This is the Thomas algorithm. It is shortest from the last row up. Loop back, all but the last: m = first(A.right) / first(A.belowRight), then take m times the row below from A.here and from b.here. Now the first equation has one unknown, so one step outside a loop finds first(x). Loop forward, all but the last, to find first(x.below) from x.here.',
    ],
    loops: ['diag', 'once'], ranges: true, signs: ['-='], funcs: ['first'], parts: [], tiles: ['solve', 'backsolve'],
    // From the last row up, the unknown left alone is the first, which first(x) reaches outside a loop.
    reference: [
      loop('A', 'diag', ['m = first(A.right) / first(A.belowRight)', 'A.here -= m * first(A.below)', 'b.here -= m * first(b.below)'], 'back', 'butLast'),
      once('first(x) = first(b) / first(A)'),
      BAND_FORWARD,
    ],
    solutions: {
      // From the first row down: x = b / A is needed at the last position only; the last loop overwrites the others.
      'from the top down': { sheet: [BAND_DOWN, loop('A', 'diag', ['x.here = b.here / A.here']), loop('A', 'diag', ['x.here = (b.here - first(A.right) * first(x.below)) / A.here'], 'back', 'butLast')], expect: 'pass' },
      'divides afresh in every term': {
        sheet: [
          loop('A', 'diag', ['A.here -= first(A.right) / first(A.belowRight) * first(A.below)', 'b.here -= first(A.right) / first(A.belowRight) * first(b.below)'], 'back', 'butLast'),
          once('first(x) = first(b) / first(A)'),
          BAND_FORWARD,
        ],
        expect: 'pass',
      },
      naive: { sheet: [once('solve(A, b, x)')], expect: 'fail', failsOn: 'random, n = 40' },
      'whole blocks': { sheet: [...ELIMINATE, once('backsolve(A, b, x)')], expect: 'fail', failsOn: 'random, n = 40' },
      'narrow elimination, backsolve tile': { sheet: [BAND_DOWN, once('backsolve(A, b, x)')], expect: 'fail', failsOn: 'random, n = 40' },
      // the loop back up at every position: the last one has no neighbour below
      'forgets the last position': { sheet: [BAND_DOWN, loop('A', 'diag', ['x.here = (b.here - first(A.right) * first(x.below)) / A.here'], 'back')], expect: 'fail', failsOn: 'n = 3' },
    },
  },
  {
    ...capped(ch2.arrow), routine: 'arrowsolve',
    tests: renamed(ch2.arrow, { 'three lines': 'n = 3', 'four lines': 'n = 4', 'one line': 'n = 2', 'a station cut off': 'zeros in the first row and column', 'just the exchange': 'n = 1' }),
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b, with at most 25 cycles per unknown. A is an arrowhead matrix: every entry is zero except those in the first row, in the first column and on the diagonal. Each diagonal entry is larger than the rest of its row added up, so rows need no exchange. A and b may be overwritten. n is at most 40.',
    does: 'Solves A·x = b for an arrowhead A. Overwrites A and b.',
    fresh: '',
    earns: 'arrowsolve is now a tile in later jobs. For n = 40 the solve tile takes 48,261 cycles.',
    accept: ACCEPT_25, words: WORDS, views: [],
    par: { cycles: 1724, size: 7, error: 0.013 },
    hints: [
      'On n = 4, use the first row to remove the first unknown from the rows below. Their zeros turn into other numbers (this is called fill-in), and what is left is a full matrix that is slow to solve. You may remove the unknowns in any order.',
      'Every row but the first has at most two entries that are not zero: first(A.left) and A.here. Use such a row to remove its own unknown from the first row. That changes only first(A) and first(b). One loop along the diagonal, all but the first position, leaves the first equation with one unknown.',
      'In that loop m = first(A.above) / A.here. Take m times first(A.left) from first(A), and m times b.here from first(b). Then a step outside a loop finds first(x). A second loop, again all but the first position, finds each x.here from its own row, where first(x) is the only other unknown.',
    ],
    loops: ['diag', 'once'], ranges: true, signs: ['-='], funcs: ['first'], parts: [], tiles: ['solve', 'backsolve', 'bandsolve'],
    reference: [
      loop('A', 'diag', ['m = first(A.above) / A.here', 'first(A) -= m * first(A.left)', 'first(b) -= m * b.here'], 'fwd', 'butFirst'),
      once('first(x) = first(b) / first(A)'),
      loop('A', 'diag', ['x.here = (b.here - first(A.left) * first(x)) / A.here'], 'fwd', 'butFirst'),
    ],
    solutions: {
      'divides afresh in every term': {
        sheet: [
          loop('A', 'diag', ['first(A) -= first(A.above) / A.here * first(A.left)', 'first(b) -= first(A.above) / A.here * b.here'], 'fwd', 'butFirst'),
          once('first(x) = first(b) / first(A)'),
          loop('A', 'diag', ['x.here = b.here / A.here - first(A.left) / A.here * first(x)'], 'fwd', 'butFirst'),
        ],
        expect: 'pass',
      },
      naive: { sheet: [once('solve(A, b, x)')], expect: 'fail', failsOn: 'random, n = 40' },
      'from the top down, whole blocks': { sheet: [...ELIMINATE, once('backsolve(A, b, x)')], expect: 'fail', failsOn: 'random, n = 40' },
      'the band routine': { sheet: [once('bandsolve(A, b, x)')], expect: 'fail', failsOn: 'n = 3' },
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
    ...fromGame(HALF_SRC, TOL, { full: true }), tests: halfTests,
    routine: 'symfactor', earnsTiles: ['symfactor', 'symsolve'],
    earns: 'symfactor and symsolve are now tiles in later jobs.',
    params: [HALF_A('inout'), V('b'), V('x', 'out')],
    routines: [
      { name: 'symfactor', params: [HALF_A('inout')] },
      { name: 'symsolve', params: [HALF_A('in'), V('b'), V('x', 'out')] },
    ],
    task: 'Solve A·x = b for one A and three vectors b. symfactor(A) runs once and may leave anything in A. Then symsolve(A, b, x) runs for each b, with A as symfactor left it. A is symmetric and only its lower half is kept. Its diagonal entries may be negative. Elimination never meets a zero on the diagonal, so rows need no exchange. n is at most 12.',
    does: 'symfactor(A) prepares a symmetric A kept as its lower half; symsolve(A, b, x) then solves A·x = b for one b.',
    fresh: "A keeps only its lower half. A step that stores into A.belowRight works out only the lower half of that part, and costs only that. A.right and A.above are not kept: A.belowᵀ and A.leftᵀ hold the same numbers.",
    accept: `${OFF}, and a test takes at most 3,000 cycles for symfactor and the three runs of symsolve together.`, words: WORDS, views: [],
    par: { cycles: 7470, size: 8, error: 0.014 },
    hints: [
      "Take n = 3, where A = [[4, 2, 2], [2, 5, 3], [2, 3, 6]]. Removing the first unknown leaves [[4, 2], [2, 5]], which is symmetric again. This happens at every position, so the lower half is enough all the way. Where the program of ELIMINATE reads A.right, read A.belowᵀ.",
      "symfactor is one loop along the diagonal of A. At each position the multipliers are A.below / A.here. Subtract the multipliers times A.belowᵀ from A.belowRight, and leave the multipliers in A.below for symsolve. Leave A.here as it is: it can be negative, and then a square root stops the run.",
      "This is the LDLᵀ factorization. In symfactor, keep m = A.below / A.here and store it in A.below only after A.belowRight is done. symsolve has two loops. Forward, x.here is b.here less A.left × x.above. Back, x.here is divided by A.here, and then A.belowᵀ × x.below is taken from it.",
    ],
    loops: ['diag'], signs: ['-=', '/='], funcs: ['sqrt', 'abs'], parts: [], tiles: ['lowersolve', 'backsolve'],
    reference: { symfactor: SYMFACTOR, symsolve: SYMSOLVE },
    solutions: {
      naive: { expect: 'fail', failsOn: 'n = 2', sheet: {
        symfactor: [loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'])],
        symsolve: [once('lowersolve(A, b, x)')],
      } },
      'two steps, divides twice': { expect: 'pass', sheet: {
        symfactor: [loop('A', 'diag', ["A.belowRight -= A.below / A.here * A.below'", 'A.below /= A.here'])], symsolve: SYMSOLVE,
      } },
      'two steps, multiplies back': { expect: 'pass', sheet: {
        symfactor: [loop('A', 'diag', ['A.below /= A.here', "A.belowRight -= A.below * A.here * A.below'"])], symsolve: SYMSOLVE,
      } },
      'keeps no multipliers': { expect: 'pass', sheet: {
        symfactor: [loop('A', 'diag', ["A.belowRight -= A.below / A.here * A.below'"])],
        symsolve: [
          loop('A', 'diag', ['x.here = (b.here - A.left * x.above) / A.here']),
          loop('A', 'diag', ["x.here = x.here - A.below' / A.here * x.below"], 'back'),
        ],
      } },
      'multipliers too soon': { expect: 'fail', failsOn: 'n = 2', sheet: {
        symfactor: [loop('A', 'diag', ['A.below /= A.here', "A.belowRight -= A.below * A.below'"])], symsolve: SYMSOLVE,
      } },
      'square roots': { expect: 'fail', failsOn: 'first diagonal negative', sheet: {
        symfactor: [loop('A', 'diag', ['A.here = sqrt(A.here)', 'A.below /= A.here', "A.belowRight -= A.below * A.below'"])], symsolve: ROOTS_SOLVE,
      } },
      'roots of the sizes': { expect: 'fail', failsOn: 'first diagonal negative', sheet: {
        symfactor: [loop('A', 'diag', ['A.here = sqrt(abs(A.here))', 'A.below /= A.here', "A.belowRight -= A.below * A.below'"])], symsolve: ROOTS_SOLVE,
      } },
      // symsolve writes its own copy of A, so this is right, and too slow
      'factors again for every b': { expect: 'fail', failsOn: 'random, n = 12', sheet: { symfactor: [], symsolve: [...SYMFACTOR, ...SYMSOLVE] } },
    },
  },
  {
    ...capped(ch2.inverse), hidden: true, routine: null, // a tile (tridiagonalInverse) that no later job wants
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
