// Chapter 1: triangles and elimination. The job format is described in ../kit.js.
import * as ch1 from '../../jobs/ch01-triangles.js';
import { upperOf, unitLowerOf } from '../../jobs/util.js';
import * as fp from '../../engine/fp.js';
import { runSheet } from '../lang.js';
import { M, V, loop, once, gameTests, solveMeasure, fromGame } from '../kit.js';

/** A solution entry: the program and what it should do. */
const passes = (...sheet) => ({ sheet, expect: 'pass' });
const failsOn = (name, ...sheet) => ({ sheet, expect: 'fail', failsOn: name });

// ---------- STANDING ORDER: two player programs and a driver ----------
// Today's judge runs one program, so the job's "program" here is the old job's driver (factor once, then
// solve for each b, a column of B), and the player's two programs are job-local natives that run a sheet.
const LUFACTOR = [M('A', 'inout'), V('p', 'inout')];
const LUSOLVE = [M('A'), V('p'), V('b'), V('x', 'out'), V('w', 'scratch')];
const asNative = (params, sheet) => ({
  params, does: 'A program of this job.',
  native(sub, env) {
    const run = runSheet(sheet, sub, env, { trace: false });
    if (run.error) throw run.error;
    return run.cost;
  },
});
const PIVOT_STEPS = ['q = argmax(abs(A.hereDown))', 'swaprows(A, p, here, q)'];
/** The pairs of programs that are judged: { suffix: [lufactor, lusolve] }. */
export const STANDING_ORDER_PAIRS = {
  '': [
    [loop('A', 'diag', [...PIVOT_STEPS, 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'])],
    [once('reorder(b, p, x)', 'lowersolve(A, x, w)', 'backsolve(A, w, x)')],
  ],
  _afresh: [[], [once('w = b', 'solve(A, w, x)')]],
  _triangle: [
    [loop('A', 'diag', [...PIVOT_STEPS, 'A.belowRight -= A.below / A.here * A.right'])],
    [once('reorder(b, p, w)', 'backsolve(A, w, x)')],
  ],
  _norecord: [
    [loop('A', 'diag', ['q = argmax(abs(A.hereDown))', 'swaprows(A, here, q)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'])],
    [once('lowersolve(A, b, w)', 'backsolve(A, w, x)')],
  ],
};
const drive = (suffix = '') => [once(`lufactor${suffix}(A, p)`), loop('B', 'cols', [`lusolve${suffix}(A, p, B.here, X.here, w)`])];
/** x = b with its entries in the order p lists them (p holds row numbers from 1). Moves are free, as on the game's machine. */
const reorder = {
  params: [V('b'), V('p'), V('x', 'out')],
  does: 'Puts the entries of b into x in the order p lists them.',
  native({ arrays: { b, p, x } }) {
    for (let i = 0; i < x.r; i++) x.d[i][0] = b.d[fp.toNumber(p.d[i][0]) - 1][0];
    return 0;
  },
};

export const jobs = [
  {
    id: 'triangle', chapter: 1, title: 'TRIANGLE', P: 3, routine: 'backsolve',
    params: [M('U', 'in', ['n', 'n'], 'upper'), V('b'), V('x', 'out')],
    task: 'Solve U·x = b for x. U is upper triangular: it stores nothing below its diagonal.',
    does: 'Solves U·x = b, reading only the upper triangle of U.',
    fresh: 'A loop along the diagonal of a matrix. At each diagonal entry the matrix is cut both ways, into here, left, right, above, below and four corner blocks; the columns are cut at the same row.',
    loops: ['diag'], signs: [], funcs: [], parts: [],
    tests: gameTests(ch1.triangle), measure: solveMeasure((inp) => upperOf(inp.U)),
    reference: [loop('U', 'diag', ['x.here = (b.here - U.right * x.below) / U.here'], 'back')],
    solutions: {
      'top down': failsOn('two rows', loop('U', 'diag', ['x.here = (b.here - U.right * x.below) / U.here'])),
      'by columns': passes(once('x = b'), loop('U', 'diag', ['x.here = x.here / U.here', 'x.above -= U.above * x.here'], 'back')),
      'by columns, trusting a blank sheet': failsOn('old numbers in x', loop('U', 'diag', ['x.here = (b.here - x.here) / U.here', 'x.above += U.above * x.here'], 'back')),
      bureau: passes(loop('U', 'diag', ['x.here = b.here / U.here - U.right * x.below / U.here'], 'back')),
    },
  },
  {
    id: 'lower', chapter: 1, title: 'LOWER', P: 3, routine: 'lowersolve',
    params: [M('L', 'in', ['n', 'n'], 'lower'), V('b'), V('x', 'out')],
    task: 'Solve L·x = b for x. L is unit lower triangular: nothing above its diagonal, and every diagonal entry counts as 1 whatever number is stored there.',
    does: 'Solves L·x = b, reading only below the diagonal of L and taking the diagonal as 1.',
    fresh: 'The same kind of loop, in the other direction.',
    loops: ['diag'], signs: [], funcs: [], parts: [],
    tests: gameTests(ch1.lower), measure: solveMeasure((inp) => unitLowerOf(inp.L)),
    reference: [loop('L', 'diag', ['x.here = b.here - L.left * x.above'])],
    solutions: {
      'divides by the diagonal': failsOn('two rows', loop('L', 'diag', ['x.here = (b.here - L.left * x.above) / L.here'])),
      'bottom up': failsOn('two rows', loop('L', 'diag', ['x.here = b.here - L.left * x.above'], 'back')),
      'by columns': passes(once('x = b'), loop('L', 'diag', ['x.below -= L.below * x.here'])),
      'by columns, trusting a blank sheet': failsOn('old numbers in x', loop('L', 'diag', ['x.here = b.here - x.here', 'x.below += L.below * x.here'])),
    },
  },
  {
    id: 'eliminate', chapter: 1, title: 'ELIMINATE', P: 3, routine: 'eliminate',
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b for x. A is full, and each diagonal entry is larger than the rest of its row together.',
    does: 'Solves A·x = b by elimination without exchanging rows. Overwrites A and b.',
    fresh: 'Blocks: a column × a row is a block. And a program you have finished is a tile: backsolve(A, b, x) reads only the upper triangle of A.',
    loops: ['diag', 'once'], signs: ['-='], funcs: [], parts: [],
    tests: gameTests(ch1.eliminate), measure: solveMeasure((inp) => inp.A),
    reference: [loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')],
    solutions: {
      naive: failsOn('two equations', once('backsolve(A, b, x)')),
      'forgets b': failsOn('two equations', loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right']), once('backsolve(A, b, x)')),
      'forgets to divide': failsOn('two equations', loop('A', 'diag', ['A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')),
      'clears above as well': passes(
        loop('A', 'diag', ['A.below = A.below / A.here', 'A.above = A.above / A.here', 'A.belowRight -= A.below * A.right', 'A.aboveRight -= A.above * A.right', 'b.below -= A.below * b.here', 'b.above -= A.above * b.here']),
        loop('A', 'diag', ['x.here = b.here / A.here'])),
      bureau: passes(loop('A', 'diag', ['A.belowRight -= A.below / A.here * A.right', 'b.below -= A.below / A.here * b.here']), once('backsolve(A, b, x)')),
    },
  },
  {
    id: 'small-pivot', chapter: 1, title: 'SMALL PIVOT', P: 3, routine: 'solve',
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b for x. The diagonal entry you divide by (the pivot) may now be tiny, and dividing by a tiny number ruins the three digits the machine keeps.',
    does: 'Solves A·x = b by elimination, exchanging rows so that it never divides by a tiny number. Overwrites A and b.',
    fresh: 'argmax tells which row holds the largest entry of a column; a variable can remember that row; swaprows exchanges two rows. A joined part: A.hereDown is here and below together (drag across both on the arrays).',
    loops: ['diag', 'once'], signs: ['-='], funcs: ['abs', 'argmax', 'swaprows'], parts: ['A.hereDown'],
    tests: gameTests(ch1.smallPivot), measure: solveMeasure((inp) => inp.A),
    reference: [
      loop('A', 'diag', ['p = argmax(abs(A.hereDown))', 'swaprows(A, b, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']),
      once('backsolve(A, b, x)'),
    ],
    solutions: {
      naive: failsOn('tiny corner', once('eliminate(A, b, x)')),
      'without abs': failsOn('random, n = 6 (2)', loop('A', 'diag', ['p = argmax(A.hereDown)', 'swaprows(A, b, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')),
      'leaves b where it was': failsOn('tiny corner', loop('A', 'diag', ['p = argmax(abs(A.hereDown))', 'swaprows(A, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')),
      bureau: passes(loop('A', 'diag', ['p = argmax(abs(A.hereDown))', 'swaprows(A, b, here, p)', 'A.belowRight -= A.below / A.here * A.right', 'b.below -= A.below / A.here * b.here']), once('backsolve(A, b, x)')),
    },
  },
  {
    // Verdict: merge into SMALL PIVOT (see the report). The program that passes is SMALL PIVOT's.
    // "Take the first row whose entry is not zero", this job's own answer, cannot be said: it would need
    //   p = firstnonzero(A.hereDown)
    ...fromGame(ch1.zero, 0.03), routine: null,
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b for x. The pivot can be 0, at the start or after some steps.',
    does: 'Solves A·x = b, exchanging rows when a pivot is 0.',
    fresh: 'argmax, swaprows.',
    loops: ['diag', 'once'], signs: ['-='], funcs: ['abs', 'argmax', 'swaprows'], parts: ['A.hereDown'],
    tiles: ['backsolve', 'eliminate'],
    reference: [
      loop('A', 'diag', ['p = argmax(abs(A.hereDown))', 'swaprows(A, b, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']),
      once('backsolve(A, b, x)'),
    ],
    solutions: {
      naive: failsOn('zero in the corner', once('eliminate(A, b, x)')),
      'without abs': failsOn('zero appears later', loop('A', 'diag', ['p = argmax(A.hereDown)', 'swaprows(A, b, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')),
    },
  },
  {
    // Needs the judge to run two programs under a driver, and wants a column of row markers (R1 in the report):
    //   lufactor(A, p)                              lusolve(A, p, b, x, w)
    //   loop A diagonal:                            once:  x = b
    //     p.here = argmax(abs(A.hereDown))          loop p:  swaprows(x, here, p.here)
    //     swaprows(A, here, p.here)                 once:  lowersolve(A, x, w)
    //     A.below = A.below / A.here                       backsolve(A, w, x)
    //     A.belowRight -= A.below * A.right
    // Until then p arrives holding 1, 2, …, n, and reorder is supplied.
    ...fromGame(ch1.standingOrder, 0.03), routine: null,
    params: [M('A', 'inout'), V('p', 'inout'), M('B', 'in', ['n', 'r']), M('X', 'out', ['n', 'r']), V('w', 'scratch')],
    task: 'Solve A·x = b for one A and 8 columns b that arrive one at a time.',
    does: 'lufactor(A, p) prepares A once; lusolve(A, p, b, x, w) solves for one b.',
    fresh: 'Two programs. A limit on the cycles.',
    loops: ['diag', 'once'], signs: ['-='], funcs: ['abs', 'argmax', 'swaprows'], parts: ['A.hereDown'],
    tiles: ['backsolve', 'lowersolve', 'solve'],
    natives: {
      reorder,
      ...Object.fromEntries(Object.entries(STANDING_ORDER_PAIRS).flatMap(([s, [f, g]]) => [[`lufactor${s}`, asNative(LUFACTOR, f)], [`lusolve${s}`, asNative(LUSOLVE, g)]])),
    },
    tests: () => gameTests(ch1.standingOrder)().map((t) => {
      const n = t.dims.n;
      return { ...t, dims: { n, r: t.rhs.length }, inputs: { A: t.inputs.A, p: Array.from({ length: n }, (_, i) => i + 1), B: Array.from({ length: n }, (_, i) => t.rhs.map((b) => b[i])) } };
    }),
    measure(test, st) {
      const X = st.arrays.X.d.map((row) => row.map(fp.toNumber));
      const v = ch1.standingOrder.check(test, {}, { loaded: test.inputs, result: test.rhs.map((_, j) => X.map((row) => row[j])) });
      return v.error === undefined ? Infinity : v.error * 0.03;
    },
    reference: drive(),
    solutions: {
      naive: failsOn('random, n = 7', ...drive('_afresh')),
      'keeps only the triangle': failsOn('zero pivot at k = 1', ...drive('_triangle')),
      'forgets the exchanges': failsOn('zero pivot at k = 1', ...drive('_norecord')),
    },
  },
  {
    ...fromGame(ch1.scale, 0.03), routine: 'scaledsolve',
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b for x. One row may hold numbers 10,000 times those of another.',
    does: 'Solves A·x = b after dividing each row by its largest entry. Overwrites A and b.',
    fresh: 'A loop over the rows of A; max.',
    loops: ['rows', 'diag', 'once'], signs: ['-='], funcs: ['abs', 'max', 'argmax', 'swaprows'], parts: ['A.hereDown'],
    tiles: ['backsolve', 'solve'],
    reference: [loop('A', 'rows', ['s = max(abs(A.here))', 'A.here = A.here / s', 'b.here = b.here / s']), once('solve(A, b, x)')],
    solutions: {
      naive: failsOn('different units', once('solve(A, b, x)')),
      'forgets b': failsOn('different units', loop('A', 'rows', ['A.here = A.here / max(abs(A.here))']), once('solve(A, b, x)')),
      'multiplies by one over the largest': passes(loop('A', 'rows', ['s = 1 / max(abs(A.here))', 'A.here = s * A.here', 'b.here = s * b.here']), once('solve(A, b, x)')),
      'scales by the right-hand side': failsOn('a zero in b', loop('A', 'rows', ['s = abs(b.here)', 'A.here = A.here / s', 'b.here = b.here / s']), once('solve(A, b, x)')),
      'scales by the first entry': failsOn('different units', loop('A', 'rows', ['s = first(A.here)', 'A.here = A.here / s', 'b.here = b.here / s']), once('solve(A, b, x)')),
      'scales the columns': failsOn('different units', loop('A', 'cols', ['A.here = A.here / max(abs(A.here))']), once('solve(A, b, x)')),
    },
  },
];
