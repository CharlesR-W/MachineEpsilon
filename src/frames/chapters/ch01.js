// Chapter 1: triangles and elimination. The job format is described in ../kit.js.
import * as ch1 from '../../jobs/ch01-triangles.js';
import { upperOf, unitLowerOf } from '../../jobs/util.js';
import { M, V, loop, once, gameTests, solveMeasure, fromGame } from '../kit.js';

/** A solution entry: the program and what it should do. */
const passes = (...sheet) => ({ sheet, expect: 'pass' });
const failsOn = (name, ...sheet) => ({ sheet, expect: 'fail', failsOn: name });

/**
 * SMALL PIVOT's tests: the game's, two of ZERO's (merged into this job), and one that needs abs. "tiny corner"
 * stays first: a zero there would stop the run with a division fault before a tiny pivot shows what it does.
 */
const smallPivotTests = () => {
  const [first, ...rest] = gameTests(ch1.smallPivot)();
  const zeros = gameTests(ch1.zero)().filter((t) => ['zero in the corner', 'zero appears later'].includes(t.name));
  const minus = { name: 'tiny corner above a minus', dims: { n: 2 }, inputs: { A: [[0.0001, 1], [-1, 1]], b: [1, 0] } };
  return [first, ...zeros, minus, ...rest];
};
/**
 * ELIMINATE's tests: the game's, with other numbers in the first. The game's own ([[2, 1], [1, 3]], [3, 4]) is so
 * forgiving that a program with no update of A.belowRight can pass it (off by 2.4%, where 3% is allowed).
 */
const eliminateTests = () => gameTests(ch1.eliminate)().map((t) => (t.name === 'two equations' ? { ...t, inputs: { A: [[4, 2], [2, 3]], b: [6, 5] } } : t));
/** STANDING ORDER's tests, with the one name that counts rows from 0 said as the screen counts them. */
const standingOrderTests = () => gameTests(ch1.standingOrder)().map((t) => (t.name === 'zero pivot at k = 1' ? { ...t, name: 'zero pivot in row 2' } : t));

const ACCEPT = 'on every test each equation is off by at most 3% of the sizes of its terms added up.';

export const jobs = [
  {
    id: 'triangle', chapter: 1, title: 'TRIANGLE', P: 3, routine: 'backsolve',
    // tall: U may have more rows than columns and b more entries (least squares, GMRES); backsolve uses
    // the top square of U and the first n entries of b.
    params: [M('U', 'in', ['n', 'n'], 'upper', { tall: true }), V('b', 'in', ['n'], { tall: true }), V('x', 'out')],
    task: 'Solve U·x = b for the column x. U is a square matrix and b is a column; both are given. U is upper triangular: every entry below its diagonal is 0 and is not stored. No diagonal entry is 0. x may hold old numbers when the program starts.',
    does: 'Solves U·x = b, reading only the upper triangle of U.',
    fresh: 'A loop over the diagonal of U visits its diagonal entries one after another. U.here is the diagonal entry itself, one number. U.right is the rest of its row, to the right of it, and U.above is the rest of its column, above it. b and x are cut at the same row: x.here is one number, and x.below is the part of x under it. The button with ⇄ on the loop reverses its direction.',
    accept: ACCEPT,
    earns: 'backsolve(U, b, x) is now a tile in later jobs.',
    views: [], par: { cycles: 281, size: 2, error: 0.0821 },
    hints: [
      'On the test "two rows", the equations are 2·x₁ + 3·x₂ = 8 and 4·x₂ = 8. The first has two unknowns, the second only one. A step can use an entry of x only when an earlier pass of the loop has found it; until then x holds old numbers. So the order of the rows matters. Check which order your loop takes them in.',
      'Use one loop over the diagonal of U, from the bottom-right corner up, with one step that sets x.here. When the loop reaches a row, x.below already holds the numbers found so far. The equation of that row is U.here·x.here + U.right·x.below = b.here.',
      'This is back substitution. A row × a column is one number, so U.right × x.below is the known part of the equation. Subtract it from b.here, then divide the result by U.here. In the last row U.right is empty and the product is 0, so that row needs no step of its own.',
    ],
    loops: ['diag', 'once'], signs: [], funcs: [], parts: [],
    tests: gameTests(ch1.triangle), measure: solveMeasure((inp) => upperOf(inp.U)), maxCost: ch1.triangle.limits.cyclesPerTest,
    reference: [loop('U', 'diag', ['x.here = (b.here - U.right * x.below) / U.here'], 'back')],
    solutions: {
      'top down': failsOn('two rows', loop('U', 'diag', ['x.here = (b.here - U.right * x.below) / U.here'])),
      'ignores the numbers found': failsOn('two rows', loop('U', 'diag', ['x.here = b.here / U.here'], 'back')),
      'by columns': passes(once('x = b'), loop('U', 'diag', ['x.here = x.here / U.here', 'x.above -= U.above * x.here'], 'back')),
      'by columns, trusting a blank sheet': failsOn('old numbers in x', loop('U', 'diag', ['x.here = (b.here - x.here) / U.here', 'x.above += U.above * x.here'], 'back')),
      bureau: passes(loop('U', 'diag', ['x.here = b.here / U.here - U.right * x.below / U.here'], 'back')),
    },
  },
  {
    id: 'lower', chapter: 1, title: 'LOWER', P: 3, routine: 'lowersolve',
    params: [M('L', 'in', ['n', 'n'], 'lower'), V('b'), V('x', 'out')],
    task: 'Solve L·x = b for the column x. L is a square matrix and b is a column; both are given. L is unit lower triangular: every entry above its diagonal is 0 and is not stored, and every diagonal entry is 1. Ignore the numbers that L stores on its diagonal: treat them all as 1. x may hold old numbers when the program starts.',
    does: 'Solves L·x = b, reading only below the diagonal of L and taking the diagonal as 1.',
    accept: ACCEPT,
    earns: 'lowersolve(L, b, x) is now a tile in later jobs.',
    views: [], par: { cycles: 119, size: 2, error: 0.0991 },
    hints: [
      'On the test "two rows", L = [[0, 0], [3, 0]] and b = [2, 7]. Each diagonal entry counts as 1, so the equations are x₁ = 2 and 3·x₁ + x₂ = 7. That gives x₂ = 7 − 3·2 = 1.',
      'Use one loop over the diagonal of L, from the top-left corner down, with one step that sets x.here. When the loop reaches a row, x.above already holds the numbers found so far. The equation of that row is L.left·x.above + x.here = b.here.',
      'This is forward substitution. L.left × x.above is the part of the equation you already know, so subtract it from b.here. There is no division, because the diagonal entry counts as 1.',
    ],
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
    task: 'Solve A·x = b for the column x. A is a square matrix and b is a column; both are given, and you may overwrite them. A has numbers below its diagonal as well as above it. In each row the diagonal entry is larger in size than all the other entries of the row added together, so it is safe to divide by.',
    does: 'Solves A·x = b by elimination without exchanging rows. Overwrites A and b.',
    fresh: 'backsolve(A, b, x) is now a tile. It reads only the diagonal of A and the entries above it. The tile runs your program from TRIANGLE. Until that is accepted, it runs the Bureau\'s stand-in, a program lent to you. A column × a row is a new product, a whole matrix: A.below × A.right has one row for each entry of A.below and one column for each entry of A.right. The sign −= subtracts its right side from what is on its left.',
    accept: ACCEPT,
    earns: 'eliminate(A, b, x) is now a tile in later jobs.',
    views: [], par: { cycles: 574, size: 5, error: 0.0987 },
    hints: [
      'On the test "two equations", 4·x₁ + 2·x₂ = 6 and 2·x₁ + 3·x₂ = 5. Subtract ½ × the first equation from the second. That leaves 2·x₂ = 2, which has one unknown. Subtracting a multiple of one equation from another does not change x.',
      'Use one loop over the diagonal of A, from the top-left corner down. Each row below has its own multiplier: its entry of A.below divided by A.here. Subtract that multiple of the current row from A.belowRight, and the same multiple of b.here from b.below. After the loop, backsolve(A, b, x) can finish.',
      'This is Gaussian elimination. The loop has three steps. The first divides A.below by A.here, so that A.below holds the multipliers. The second subtracts the matrix A.below × A.right from A.belowRight. The third subtracts A.below × b.here from b.below. Then call backsolve(A, b, x) outside the loop.',
    ],
    loops: ['diag', 'once'], signs: ['-='], funcs: [], parts: [],
    tests: eliminateTests, measure: solveMeasure((inp) => inp.A), maxCost: ch1.eliminate.limits.cyclesPerTest,
    reference: [loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')],
    solutions: {
      naive: failsOn('two equations', once('backsolve(A, b, x)')),
      'forgets b': failsOn('two equations', loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right']), once('backsolve(A, b, x)')),
      'forgets belowRight': failsOn('two equations', loop('A', 'diag', ['A.below = A.below / A.here', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')),
      'forgets belowRight, divides twice': failsOn('two equations', loop('A', 'diag', ['A.below = A.below / A.here', 'b.below -= A.below / A.here * b.here']), once('backsolve(A, b, x)')),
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
    task: 'Solve A·x = b for the column x. A is a square matrix and b is a column; both are given, and you may overwrite them. The pivot is the diagonal entry that a step of ELIMINATE divides by. Here a pivot can be 0 or tiny, in the first step or a later one. With only 3 digits kept, a tiny pivot makes multipliers so large that the other numbers are rounded away.',
    does: 'Solves A·x = b by elimination, exchanging rows so that it never divides by a tiny number. Overwrites A and b.',
    fresh: 'argmax(…) finds the largest entry of a column and gives the number of its row, counted from the top of A even when the column is only a part of A. abs(…) drops the signs. A name can keep the row number for later steps: p = argmax(…). swaprows(A, b, here, p) exchanges the current row and row p, in A and in b, and costs no cycles. A.hereDown is a joined part: A.here and A.below together, as one column. Drag across both on the arrays to pick it.',
    accept: ACCEPT,
    earns: 'solve(A, b, x) is now a tile in later jobs.',
    views: ['tape', 'drift'], par: { cycles: 1510, size: 7, error: 0.143 },
    hints: [
      'On the test "tiny corner", A = [[0.0001, 1], [1, 1]] and b = [1, 2]. The multiplier is 1 / 0.0001 = 10,000. Then 1 − 10,000 and 2 − 10,000 both round to −10,000, so the second equation is lost and x comes out as [0, 1]. The answer is close to [1, 1].',
      'The order of the equations does not change x. Before each division, bring up the row whose entry in the current column is the largest in size, from the current row down. Compare sizes without signs: −1 is a better pivot than 0.0001. A row of A and its entry of b must move together.',
      'This is partial pivoting. Take the loop of your ELIMINATE program and put two steps before the division. The first sets p with argmax, from the sizes of the entries in A.hereDown. The second exchanges rows here and p in A and b. No multiplier is then larger than 1 in size, and backsolve(A, b, x) finishes as before.',
    ],
    loops: ['diag', 'once'], signs: ['-='], funcs: ['abs', 'argmax', 'swaprows'], parts: ['A.hereDown'],
    tests: smallPivotTests, measure: solveMeasure((inp) => inp.A), maxCost: ch1.smallPivot.limits.cyclesPerTest,
    reference: [
      loop('A', 'diag', ['p = argmax(abs(A.hereDown))', 'swaprows(A, b, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']),
      once('backsolve(A, b, x)'),
    ],
    solutions: {
      naive: failsOn('tiny corner', once('eliminate(A, b, x)')),
      'without abs': failsOn('tiny corner above a minus', loop('A', 'diag', ['p = argmax(A.hereDown)', 'swaprows(A, b, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')),
      'exchanges after subtracting': failsOn('tiny corner', loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here', 'p = argmax(abs(A.hereDown))', 'swaprows(A, b, here, p)']), once('backsolve(A, b, x)')),
      'looks only below the pivot': failsOn('tiny corner', loop('A', 'diag', ['p = argmax(abs(A.below))', 'swaprows(A, b, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')),
      'leaves b where it was': failsOn('tiny corner', loop('A', 'diag', ['p = argmax(abs(A.hereDown))', 'swaprows(A, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')),
      bureau: passes(loop('A', 'diag', ['p = argmax(abs(A.hereDown))', 'swaprows(A, b, here, p)', 'A.belowRight -= A.below / A.here * A.right', 'b.below -= A.below / A.here * b.here']), once('backsolve(A, b, x)')),
    },
  },
  {
    // The game's driver loads A, calls factor once, then for each of 8 columns b loads b and calls solve,
    // 1,800 cycles per test; here those two are lufactor and lusolve (solve is SMALL PIVOT's tile).
    // p is a column of row markers: lufactor keeps in p.here the row it exchanged with row k, and
    // lusolve makes the same exchanges on its copy of b. w is a temporary of lusolve.
    ...fromGame(ch1.standingOrder, 0.03, { full: true, calls: { factor: 'lufactor', solve: 'lusolve' } }),
    routine: 'lufactor', earnsTiles: ['lufactor', 'lusolve'],
    earns: 'lufactor(A, p) and lusolve(A, p, b, x) are now tiles in later jobs.',
    accept: 'on every test each equation is off by at most 3% of the sizes of its terms added up, for all 8 columns b, and lufactor and the 8 runs of lusolve take at most 1,800 cycles together.',
    tests: standingOrderTests,
    params: [M('A', 'inout'), V('p', 'out', ['n'], { marks: true }), V('b'), V('x', 'out')],
    routines: [
      { name: 'lufactor', params: [M('A', 'inout'), V('p', 'out', ['n'], { marks: true })] },
      { name: 'lusolve', params: [M('A'), V('p', 'in', ['n'], { marks: true }), V('b'), V('x', 'out')] },
    ],
    task: 'Solve A·x = b for one matrix A and 8 columns b that arrive one at a time. Write two programs. lufactor(A, p) runs once. It is given A, and must leave in A and p whatever lusolve will need. lusolve(A, p, b, x) then runs once for each b. It is given A and p as lufactor left them and one b, and must leave the solution in x. A pivot can be 0 or tiny, as in SMALL PIVOT.',
    does: 'lufactor(A, p) factors A once, keeping its row exchanges in p; lusolve(A, p, b, x) then solves A·x = b for one b.',
    fresh: 'This job has two programs. p is a column of row markers: each entry of p names a row. p.here = argmax(…) keeps a row number in p, and swaprows(x, here, p.here) uses it later to exchange two entries of x. A loop can run over the entries of p. In lusolve, w = x makes a working column w, which is dropped when lusolve ends.',
    views: [], par: { cycles: 3212, size: 11, error: 0.234 },
    hints: [
      'Calling solve for each b repeats the same work on A 8 times. On the test "random, n = 7" that takes 3,200 cycles, and the limit is 1,800. The multipliers and the row exchanges depend only on A, so they can be found once and kept.',
      'lufactor is the loop of SMALL PIVOT without its steps on b. Each multiplier can stay in A.below, in the place of the entry it clears, and p.here can keep the row exchanged. swaprows(A, here, p.here) moves whole rows, with the multipliers already in them. lusolve then does to a copy of b what SMALL PIVOT did to b.',
      'This is LU factorization. After lufactor, A holds a unit lower triangular L below its diagonal and an upper triangular U on and above it. In lusolve, start with x = b. A loop over the entries of p then repeats the exchanges on x, from the top down. After w = x, call lowersolve(A, x, w) and then backsolve(A, w, x).',
    ],
    loops: ['diag', 'entries', 'once'], signs: ['-='], funcs: ['abs', 'argmax', 'swaprows'], parts: ['A.hereDown'],
    tiles: ['backsolve', 'lowersolve', 'solve'],
    reference: {
      lufactor: [loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))', 'swaprows(A, here, p.here)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'])],
      lusolve: [once('x = b'), loop('p', 'entries', ['swaprows(x, here, p.here)']), once('w = x', 'lowersolve(A, x, w)', 'backsolve(A, w, x)')],
    },
    solutions: {
      // as SMALL PIVOT for every b: elimination is the same work each time
      naive: { expect: 'fail', failsOn: 'random, n = 7', sheet: { lufactor: [], lusolve: [once('w = b', 'solve(A, w, x)')] } },
      'without a working column': { expect: 'pass', sheet: {
        lufactor: [loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))', 'swaprows(A, here, p.here)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'])],
        lusolve: [once('x = b'), loop('p', 'entries', ['swaprows(x, here, p.here)']), once('lowersolve(A, x, x)', 'backsolve(A, x, x)')],
      } },
      'keeps only the triangle': { expect: 'fail', failsOn: 'zero pivot in row 2', sheet: {
        lufactor: [loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))', 'swaprows(A, here, p.here)', 'A.belowRight -= A.below / A.here * A.right'])],
        lusolve: [once('w = b'), loop('p', 'entries', ['swaprows(w, here, p.here)']), once('backsolve(A, w, x)')],
      } },
      'forgets the exchanges': { expect: 'fail', failsOn: 'zero pivot in row 2', sheet: {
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
    task: 'Solve A·x = b for the column x. A is a square matrix and b is a column; both are given, and you may overwrite them. The equations can be written in different units, so one row of A may hold numbers 10,000 times those of another, or more. On the test "different units", the first row of A holds 2 and 20,000, and the second holds 1 and 1.',
    does: 'Solves A·x = b after dividing each row by its largest entry. Overwrites A and b.',
    fresh: 'max(…) gives the largest entry of a row or a column. In a loop over the rows of A, A.here is one whole row and b.here is the entry of b beside it. A name keeps a number for later steps: s = max(…).',
    accept: ACCEPT,
    earns: 'scaledsolve(A, b, x) is now a tile in later jobs.',
    views: ['tape', 'drift'], par: { cycles: 1251, size: 5, error: 0.199 },
    hints: [
      'On the test "different units", the equations are 2·x₁ + 20,000·x₂ = 20,000 and x₁ + x₂ = 2. solve picks the 2 as pivot, because 2 is larger than 1, and x comes out as [0, 1]. The answer is close to [1, 1]. Beside the 20,000 in its own row, that 2 is tiny.',
      'Dividing both sides of an equation by the same number does not change x. Use that to bring every row of A to a similar size before any pivot is chosen: a loop over the rows of A, then solve(A, b, x).',
      'This is row scaling. In the loop, set s to the largest size in the row, from A.here without its signs. Divide A.here by s and b.here by the same s. Take s from A and not from b, because an entry of b can be 0. After the loop, solve(A, b, x) finishes.',
    ],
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
