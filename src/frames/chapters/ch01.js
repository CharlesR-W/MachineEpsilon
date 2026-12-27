// Chapter 1: triangles and elimination. The job format is described in ../kit.js.
import * as ch1 from '../../jobs/ch01-triangles.js';
import { upperOf, unitLowerOf } from '../../jobs/util.js';
import { M, V, loop, once, gameTests, solveMeasure, fromGame } from '../kit.js';

/** A solution entry: the program and what it should do. */
const passes = (...sheet) => ({ sheet, expect: 'pass' });
const failsOn = (name, ...sheet) => ({ sheet, expect: 'fail', failsOn: name });

export const jobs = [
  {
    id: 'triangle', chapter: 1, title: 'TRIANGLE', P: 3, routine: 'backsolve',
    // tall: U may have more rows than columns and b more entries (least squares, GMRES); backsolve uses
    // the top square of U and the first n entries of b.
    params: [M('U', 'in', ['n', 'n'], 'upper', { tall: true }), V('b', 'in', ['n'], { tall: true }), V('x', 'out')],
    task: 'Solve U·x = b for x. U is upper triangular: it stores nothing below its diagonal.',
    does: 'Solves U·x = b, reading only the upper triangle of U.',
    fresh: 'A loop along the diagonal of a matrix. At each diagonal entry the matrix is cut both ways, into here, left, right, above, below and four corner blocks; the columns are cut at the same row.',
    loops: ['diag', 'once'], signs: [], funcs: [], parts: [],
    tests: gameTests(ch1.triangle), measure: solveMeasure((inp) => upperOf(inp.U)), maxCost: ch1.triangle.limits.cyclesPerTest,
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
    loops: ['diag', 'once'], signs: [], funcs: [], parts: [],
    tests: gameTests(ch1.lower), measure: solveMeasure((inp) => unitLowerOf(inp.L)), maxCost: ch1.lower.limits.cyclesPerTest,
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
    tests: gameTests(ch1.eliminate), measure: solveMeasure((inp) => inp.A), maxCost: ch1.eliminate.limits.cyclesPerTest,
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
    tests: gameTests(ch1.smallPivot), measure: solveMeasure((inp) => inp.A), maxCost: ch1.smallPivot.limits.cyclesPerTest,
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
    // The game's driver loads A, calls factor once, then for each of 8 columns b loads b and calls solve,
    // 1,800 cycles per test; here those two are lufactor and lusolve (solve is SMALL PIVOT's tile).
    // p is a column of row markers: lufactor keeps in p.here the row it exchanged with row k, and
    // lusolve makes the same exchanges on its copy of b. w is a temporary of lusolve.
    ...fromGame(ch1.standingOrder, 0.03, { full: true, calls: { factor: 'lufactor', solve: 'lusolve' } }),
    routine: 'lufactor', earnsTiles: ['lufactor', 'lusolve'],
    earns: 'lufactor and lusolve are now tiles in later jobs.',
    params: [M('A', 'inout'), V('p', 'out', ['n'], { marks: true }), V('b'), V('x', 'out')],
    routines: [
      { name: 'lufactor', params: [M('A', 'inout'), V('p', 'out', ['n'], { marks: true })] },
      { name: 'lusolve', params: [M('A'), V('p', 'in', ['n'], { marks: true }), V('b'), V('x', 'out')] },
    ],
    task: 'Solve A·x = b for one A and 8 columns b that arrive one at a time: lufactor(A, p) runs once, then lusolve(A, p, b, x) runs for each b, with A and p as lufactor left them.',
    does: 'lufactor(A, p) factors A once, keeping its row exchanges in p; lusolve(A, p, b, x) then solves A·x = b for one b.',
    fresh: 'Two programs, and a limit on the cycles of both together. A column of row markers: p.here = argmax(…) keeps a row in p, and swaprows(x, here, p.here) makes the same exchange again later.',
    loops: ['diag', 'entries', 'once'], signs: ['-='], funcs: ['abs', 'argmax', 'swaprows'], parts: ['A.hereDown'],
    tiles: ['backsolve', 'lowersolve', 'solve'],
    reference: {
      lufactor: [loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))', 'swaprows(A, here, p.here)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'])],
      lusolve: [once('x = b'), loop('p', 'entries', ['swaprows(x, here, p.here)']), once('w = x', 'lowersolve(A, x, w)', 'backsolve(A, w, x)')],
    },
    solutions: {
      // as SMALL PIVOT for every b: elimination is the same work each time
      naive: { expect: 'fail', failsOn: 'random, n = 7', sheet: { lufactor: [], lusolve: [once('w = b', 'solve(A, w, x)')] } },
      'keeps only the triangle': { expect: 'fail', failsOn: 'zero pivot at k = 1', sheet: {
        lufactor: [loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))', 'swaprows(A, here, p.here)', 'A.belowRight -= A.below / A.here * A.right'])],
        lusolve: [once('w = b'), loop('p', 'entries', ['swaprows(w, here, p.here)']), once('backsolve(A, w, x)')],
      } },
      'forgets the exchanges': { expect: 'fail', failsOn: 'zero pivot at k = 1', sheet: {
        lufactor: [loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))', 'swaprows(A, here, p.here)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'])],
        lusolve: [once('w = b', 'lowersolve(A, b, w)', 'backsolve(A, w, x)')],
      } },
      'exchanges in the wrong order': { expect: 'fail', failsOn: 'random, n = 7', sheet: {
        lufactor: [loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))', 'swaprows(A, here, p.here)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'])],
        lusolve: [once('x = b'), loop('p', 'entries', ['swaprows(x, here, p.here)'], 'back'), once('w = x', 'lowersolve(A, x, w)', 'backsolve(A, w, x)')],
      } },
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
