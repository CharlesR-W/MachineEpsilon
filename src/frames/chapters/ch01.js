// Chapter 1: triangles and elimination. The job format is described in ../kit.js.
import * as ch1 from '../../jobs/ch01-triangles.js';
import { upperOf, unitLowerOf } from '../../jobs/util.js';
import { M, V, loop, once, gameTests, solveMeasure } from '../kit.js';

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
  },
];
