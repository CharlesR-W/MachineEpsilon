// Chapter 0: DOT and TIMES, then the rounding jobs. The job format is described in ../kit.js.
import * as fp from '../../engine/fp.js';
import { rowError } from '../../jobs/util.js';
import { add, smallDifference, ledger } from '../../jobs/ch00-orientation.js';
import { M, V, N, loop, once, smallTests, vecOf, matOf, colOf, fromGame } from '../kit.js';

export const jobs = [
  {
    id: 'dot', chapter: 0, title: 'DOT', P: 3, routine: null, earns: 'The sign row × column is now yours: in later jobs, a row × a column gives this number in one step.',
    params: [V('x'), V('y'), N('s', 'out')],
    task: 'Put into s the sum of the products x₁·y₁ + x₂·y₂ + … of two columns of the same length.',
    does: 'The sum of the products of matching entries.',
    fresh: 'A loop visits the entries of a column one after another. At each one the columns are cut into three parts: above, here, below. A step says what something becomes, and runs at every position.',
    accept: 's is within 3% of the sum of the sizes of the products.',
    loops: ['once', 'entries'], signs: ['+='], funcs: [], parts: [], products: [],
    tests: () => smallTests([['one entry', { n: 1 }], ['two entries', { n: 2 }], ['three entries', { n: 3 }], ['five entries', { n: 5 }], ['seven entries', { n: 7 }]],
      ({ n }, num) => ({ x: vecOf(n, num), y: vecOf(n, num) })),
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
      'from the last entry': { sheet: [once('s = 0'), loop('x', 'rows', ['s += x.here * y.here'], 'back')], expect: 'pass' },
    },
  },
  {
    id: 'times', chapter: 0, title: 'TIMES', P: 3, routine: null, earns: 'The sign matrix × column is now yours: in later jobs, A × x gives this column in one step.',
    params: [M('A', 'in', ['m', 'n']), V('x'), V('y', 'out', ['m'])],
    task: 'Put into y the product A·x: entry i of y is row i of A times x.',
    does: 'The product of a matrix and a column.',
    fresh: 'A loop over the rows of a matrix: at each position A.here is one whole row. The sign you earned in DOT, a row × a column, is one number. Arrays the loop does not cut (here x) are used whole.',
    accept: 'each entry of y is within 3% of the sizes of its terms.',
    loops: ['rows'], signs: [], funcs: [], parts: [], products: ['row col'],
    tests: () => smallTests([['2 × 3', { m: 2, n: 3 }], ['3 × 2', { m: 3, n: 2 }], ['one row', { m: 1, n: 4 }], ['4 × 3', { m: 4, n: 3 }], ['3 × 5', { m: 3, n: 5 }]],
      ({ m, n }, num) => ({ A: matOf(m, n, num), x: vecOf(n, num) })),
    measure: (test, st) => rowError(test.inputs.A, test.inputs.x, colOf(st, 'y')),
    tol: 0.03, words: { off: 'the worst entry of y is off by', of: 'of the sizes of its terms' },
    reference: [loop('A', 'rows', ['y.here = A.here * x'])],
    solutions: {
      naive: { sheet: [loop('A', 'rows', ['y = A.here * x'])], expect: 'fail', failsOn: '2 × 3' },
      // Not offered today (loops: ['rows']); the report argues for offering the loop over columns too.
      'by columns': { sheet: [once('y = 0'), loop('A', 'cols', ['y += A.here * x.here'])], expect: 'pass' },
    },
  },
  {
    // Fits, but it is DOT without the product: the report recommends merging it into DOT.
    ...fromGame(add, 0.02), routine: null, tiles: [],
    params: [V('v'), N('s', 'out')],
    task: 'Put the sum of the entries of v in s.', does: '', fresh: 'Every result is rounded to 3 digits.',
    accept: 's is within 2% of the exact sum.', words: { off: 's is off by', of: 'of the exact sum' },
    loops: ['once', 'entries'], signs: ['+='], funcs: [], parts: [], products: [],
    reference: [once('s = 0'), loop('v', 'rows', ['s += v.here'])],
    solutions: {
      naive: { sheet: [loop('v', 'rows', ['s = v.here'])], expect: 'fail', failsOn: 'four numbers' },
      'other order': { sheet: [once('s = 0'), loop('v', 'rows', ['s += v.here'], 'back')], expect: 'pass' },
    },
  },
  {
    ...fromGame(smallDifference, 0.03), routine: 'excess', tiles: [],
    params: [N('x'), N('e', 'out')],
    task: 'Put √(x² + 1) − x in e, for x from 0 to 5000.',
    does: 'Returns √(x² + 1) − x, accurate also when x is large.',
    fresh: 'No arrays: one formula on numbers.',
    accept: 'e is within 3% of the exact value.', words: { off: 'e is off by', of: 'of the exact value' },
    loops: ['once'], signs: [], funcs: ['sqrt'], parts: [], products: [],
    reference: [once('e = 1 / (sqrt(x * x + 1) + x)')],
    solutions: {
      naive: { sheet: [once('e = sqrt(x * x + 1) - x')], expect: 'fail', failsOn: 'x = 40' },
      'naive, rearranged': { sheet: [once('r = sqrt(x * x + 1)', 'e = r - x')], expect: 'fail', failsOn: 'x = 40' },
      'series only': { sheet: [once('e = 0.5 / x - 0.125 / (x * x * x)')], expect: 'fail', failsOn: 'x = 0.75' },
      // The old "series for large x" with its if, said with stop if.
      'series for large x': { sheet: [once('e = sqrt(x * x + 1) - x', 'stop if x <= 2', 'e = 0.5 / x - 0.125 / (x * x * x)')], expect: 'pass' },
    },
  },
  {
    // The game caps each test at 6 cycles per entry of v; maxCost is that cap for the longest v (200).
    ...fromGame(ledger, 2), routine: 'sum', tiles: [], maxCost: 1200,
    params: [V('v'), N('s', 'out')],
    task: 'Put the sum of the entries of v in s. v is long.',
    does: 'Returns the sum of a column without losing its small entries.',
    fresh: 'Variables carry numbers from one position to the next.',
    accept: 's is within 2 units of the 3rd digit of the exact sum.', words: { off: 's is off by', of: 'units of its 3rd digit' },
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
