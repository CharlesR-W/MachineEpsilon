// Chapter 0: DOT and TIMES, then the rounding jobs. The job format is described in ../kit.js.
import * as fp from '../../engine/fp.js';
import { rowError } from '../../jobs/util.js';
import { smallDifference, ledger } from '../../jobs/ch00-orientation.js';
import { M, V, N, loop, once, smallTests, vecOf, matOf, colOf, fromGame } from '../kit.js';

export const jobs = [
  {
    id: 'dot', chapter: 0, title: 'DOT', P: 3, routine: null, views: ['tape'],
    earns: 'From now on you can write a row × a column: in later jobs xᵀ × y gives this sum in one step.',
    params: [V('x'), V('y'), N('s', 'out')],
    task: 'Put into s the sum of the products x₁·y₁ + x₂·y₂ + … of two columns x and y of the same length. For x = (1, 2) and y = (3, 4), s is 1·3 + 2·4 = 11. At the start s holds no number: a step must give it one before another step can add to it.',
    does: 'The sum of the products of matching entries of two columns.',
    fresh: 'A program is a list of blocks, and a block holds steps. The step s = 5 stores 5 in s; the step s += 2 then adds 2 to it. The block "steps outside a loop" runs its steps once. The block "loop over the entries of x" runs its steps once for each entry of x, from top to bottom. At each entry, the loop cuts x and y into parts: x.here is the entry it has reached, and y.here is the entry of y in the same row. The machine rounds every result to 3 significant digits before using it again: 7.5 + 100 = 107.5 is stored as 108. The tape lists each operation with its exact and its stored result.',
    accept: 's is within 3% of the exact sum. The 3% is taken of the sum of the products without their signs.',
    par: { cycles: 44, size: 3, error: 0.175 },
    hints: [
      'On "two entries", a loop with only the step s = x.here × y.here ends with the last product in s, because every pass replaces s. Instead, s must keep the sum so far, and each pass must add to it.',
      'Use two blocks. The first is "steps outside a loop": it gives s its starting number. The second is "loop over the entries of x": it needs one step, which uses x.here and y.here.',
      'Start s at 0 in the first block. In the loop, use the sign +=, which adds its right side to what is on its left. Put s on the left, and the product of x.here and y.here on the right.',
    ],
    loops: ['once', 'entries'], signs: ['+='], funcs: [], parts: [], products: [],
    // The last test is ADD's, a job this one replaced: 1.25 + 2.5 + 3.75 + 100 = 107.5, which the machine gives as 108.
    tests: () => [...smallTests([['one entry', { n: 1 }], ['two entries', { n: 2 }], ['three entries', { n: 3 }], ['five entries', { n: 5 }], ['seven entries', { n: 7 }]],
      ({ n }, num) => ({ x: vecOf(n, num), y: vecOf(n, num) })),
    { name: 'small numbers, then 100', dims: { n: 4 }, inputs: { x: [1.25, 2.5, 3.75, 100], y: [1, 1, 1, 1] } }],
    measure(test, st) {
      const { x, y } = test.inputs;
      if (!('s' in st.scal)) return Infinity;
      const exact = x.reduce((a, v, i) => a + v * y[i], 0), scale = x.reduce((a, v, i) => a + Math.abs(v * y[i]), 0);
      return Math.abs(fp.toNumber(st.scal.s) - exact) / scale;
    },
    tol: 0.03, words: { off: 's is off by', of: 'of the sizes of the products' },
    reference: [once('s = 0'), loop('x', 'rows', ['s += x.here * y.here'])],
    solutions: {
      naive: { sheet: [loop('x', 'rows', ['s = x.here * y.here'])], expect: 'fail', failsOn: 'two entries' },
      'no starting value': { sheet: [loop('x', 'rows', ['s += x.here * y.here'])], expect: 'fail', failsOn: 'one entry' },
      'started inside the loop': { sheet: [loop('x', 'rows', ['s = 0', 's += x.here * y.here'])], expect: 'fail', failsOn: 'two entries' },
      'whole columns': { sheet: [once('s = 0'), loop('x', 'rows', ['s += x * y'])], expect: 'fail', failsOn: 'one entry' },
      'from the last entry': { sheet: [once('s = 0'), loop('x', 'rows', ['s += x.here * y.here'], 'back')], expect: 'pass' },
    },
  },
  {
    id: 'times', chapter: 0, title: 'TIMES', P: 3, routine: null, views: [],
    earns: 'From now on you can write a matrix × a column: in later jobs A × x gives this column in one step.',
    params: [M('A', 'in', ['m', 'n']), V('x'), V('y', 'out', ['m'])],
    task: 'Put into y the product A × x of a matrix and a column. Each entry of y is one row of A times x: the sum of the products of matching entries, as in DOT. For A with the rows (1, 2) and (3, 4), and x = (5, 6), y is (1·5 + 2·6, 3·5 + 4·6) = (17, 39).',
    does: 'The product of a matrix and a column.',
    fresh: 'A loop can also run over the rows of a matrix. The block "loop over the rows of A" runs its steps once for each row, from top to bottom. At each row, A.here is that whole row, and y.here is the entry of y in the same row. The loop does not cut x, because x has one entry for each column of A, not for each row: write x whole. The sign × now does the work of DOT: a row × a column is one number.',
    accept: 'each entry of y is within 3% of its exact value. The 3% is taken of the sum of its products without their signs.',
    par: { cycles: 73, size: 2, error: 0.068 },
    hints: [
      'On "2 × 3", a loop with the step y = A.here × x ends with the same number in both entries of y. Without a part, y means the whole column, so every pass fills all of it.',
      'Use one block, "loop over the rows of A", with one step. At each row the step should fill one entry of y, the one in the row the loop has reached.',
      'The left side of the step is y.here. The right side is the current row, A.here, times the whole column x. The loop does not cut x, so x.here would stop the program.',
    ],
    loops: ['rows'], signs: [], funcs: [], parts: [], products: ['row col'],
    tests: () => smallTests([['2 × 3', { m: 2, n: 3 }], ['3 × 2', { m: 3, n: 2 }], ['one row', { m: 1, n: 4 }], ['4 × 3', { m: 4, n: 3 }], ['3 × 5', { m: 3, n: 5 }]],
      ({ m, n }, num) => ({ A: matOf(m, n, num), x: vecOf(n, num) })),
    measure: (test, st) => rowError(test.inputs.A, test.inputs.x, colOf(st, 'y')),
    tol: 0.03, words: { off: 'the worst entry of y is off by', of: 'of the sizes of its terms' },
    reference: [loop('A', 'rows', ['y.here = A.here * x'])],
    solutions: {
      naive: { sheet: [loop('A', 'rows', ['y = A.here * x'])], expect: 'fail', failsOn: '2 × 3' },
      'x cut too': { sheet: [loop('A', 'rows', ['y.here = A.here * x.here'])], expect: 'fail', failsOn: '2 × 3' },
      // Not offered today (loops: ['rows']); the report argues for offering the loop over columns too.
      'by columns': { sheet: [once('y = 0'), loop('A', 'cols', ['y += A.here * x.here'])], expect: 'pass' },
    },
  },
  {
    ...fromGame(smallDifference, 0.03), routine: 'excess', tiles: [],
    params: [N('x'), N('e', 'out')],
    task: 'Put √(x² + 1) − x into e. x is one number from 0 to 5000. The answer must be right for large x too: for x = 40 it is 0.0125.',
    does: 'excess(x) gives √(x² + 1) − x, right to 3% for every x from 0 to 5000.',
    fresh: 'This job has no arrays: x and e are single numbers. sqrt(…) is the square root, and costs 8 cycles.',
    earns: 'The tile excess(x) gives √(x² + 1) − x without losing its digits when x is large.', views: ['tape', 'drift'],
    accept: 'e is within 3% of the exact value.', words: { off: 'e is off by', of: 'of the exact value' },
    par: { cycles: 165, size: 1, error: 0.101 },
    hints: [
      'On "x = 40" the tape shows 1600 + 1 = 1601 stored as 1600. Its square root is 40, and 40 − 40 = 0, but the exact e is 0.0125. The 1 is rounded away before the subtraction.',
      'Splitting the formula into more steps rounds in the same places. Subtracting two nearly equal numbers loses their leading digits (cancellation), so find a form of e without that subtraction. Try multiplying e by (√(x² + 1) + x) / (√(x² + 1) + x).',
      'This is rationalizing the numerator. (√(x² + 1) − x)·(√(x² + 1) + x) = (x² + 1) − x² = 1, so e is 1 divided by the sum √(x² + 1) + x. One step is enough.',
    ],
    // wide(…) is switched off: with it √(x² + 1) − x is right up to x of about 100, and 0.5 / x does the rest (wideThenHalf).
    disabled: ['wide'],
    loops: ['once'], signs: [], funcs: ['sqrt'], parts: [], products: [],
    reference: [once('e = 1 / (sqrt(x * x + 1) + x)')],
    solutions: {
      naive: { sheet: [once('e = sqrt(x * x + 1) - x')], expect: 'fail', failsOn: 'x = 40' },
      'naive, rearranged': { sheet: [once('r = sqrt(x * x + 1)', 'e = r - x')], expect: 'fail', failsOn: 'x = 40' },
      // passes with wide on; switched off, it faults on the first test
      wideThenHalf: { sheet: [once('e = wide(sqrt(x * x + 1) - x)', 'stop if x <= 10', 'e = 0.5 / x')], expect: 'fail', failsOn: 'x = 0.75' },
      'series only': { sheet: [once('e = 0.5 / x - 0.125 / (x * x * x)')], expect: 'fail', failsOn: 'x = 0.75' },
      // The old "series for large x" with its if, said with stop if.
      'series for large x': { sheet: [once('e = sqrt(x * x + 1) - x', 'stop if x <= 2', 'e = 0.5 / x - 0.125 / (x * x * x)')], expect: 'pass' },
    },
  },
  {
    // Judged as the game judges it: each test capped at 6 cycles per entry of v (its own cycleCap).
    ...fromGame(ledger, 2, { full: true }), routine: 'sum', tiles: [],
    params: [V('v'), N('s', 'out')],
    task: 'Put into s the sum of the entries of v, right to about 3 digits. v has up to 200 entries. Many are so small that adding one of them to a sum of 3 digits does not change the sum. The program may use at most 6 cycles for each entry of v.',
    does: 'sum(v) gives the sum of a column without losing its small entries.',
    fresh: 'A step can make a new number: t = s + v.here stores a number called t. It is still there at the next entry of the loop, so one pass can leave a number for the next.',
    earns: 'The tile sum(v) adds up a column without losing its small entries.', views: ['tape', 'drift'],
    accept: 's is within 2 units of the 3rd digit of the exact sum. For a sum of 1.48 that is 0.02.', words: { off: 's is off by', of: 'units of its 3rd digit' },
    par: { cycles: 4088, size: 7, error: 0.274 },
    hints: [
      'On "pence after pounds" v is 1, then 120 entries of 0.004, and the exact sum is 1.48. Each addition gives 1 + 0.004 = 1.004, stored as 1.00, so a plain loop ends at 1.00. A loop from the last entry up fails on "pence either side".',
      'The lost part can be worked out. After t = s + y, the formula (t − s) − y is the rounding error of that addition: here (1.00 − 1.00) − 0.004 = −0.004. Keep it in a number c, and correct the next entry with it.',
      'This is compensated (Kahan) summation. Start s and c at 0. In the loop, first take c off v.here to get y. Then make t and the new c as in hint 2, and only then replace s by t. That is 4 cycles for each entry.',
    ],
    disabled: ['wide'], // the job is about finding the lost digits without a wider sum
    loops: ['once', 'entries'], signs: ['+='], funcs: ['abs'], parts: [], products: [],
    reference: [once('s = 0', 'c = 0'), loop('v', 'rows', ['y = v.here - c', 't = s + y', 'c = (t - s) - y', 's = t'])],
    solutions: {
      naive: { sheet: [once('s = 0'), loop('v', 'rows', ['s += v.here'])], expect: 'fail', failsOn: 'pence after pounds' },
      backwards: { sheet: [once('s = 0'), loop('v', 'rows', ['s += v.here'], 'back')], expect: 'fail', failsOn: 'pence either side' },
      'reversed, with correction': { sheet: [once('s = 0', 'c = 0'), loop('v', 'rows', ['y = v.here - c', 't = s + y', 'c = (t - s) - y', 's = t'], 'back')], expect: 'pass' },
      'correction against the raw entry': { sheet: [once('s = 0', 'c = 0'), loop('v', 'rows', ['y = v.here - c', 't = s + y', 'c = (t - s) - v.here', 's = t'])], expect: 'fail', failsOn: 'pence after pounds' },
      // The lost parts in a total of their own, added at the end.
      'errors summed apart': { sheet: [once('s = 0', 'c = 0'), loop('v', 'rows', ['t = s + v.here', 'c += v.here - (t - s)', 's = t']), once('s += c')], expect: 'pass' },
    },
  },
];
