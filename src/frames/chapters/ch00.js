// Chapter 0: DOT and TIMES. The job format is described in ../kit.js.
import * as fp from '../../engine/fp.js';
import { rowError } from '../../jobs/util.js';
import { M, V, N, loop, once, smallTests, vecOf, matOf, colOf } from '../kit.js';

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
  },
];
