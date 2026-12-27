// Chapter 4: right angles. The job format is described in ../kit.js.
import { squareUp, mirror, mirrors } from '../../jobs/ch04-right-angles.js';
import { M, V, N, loop, once, fromGame } from '../kit.js';

export const jobs = [
  {
    ...fromGame(squareUp, 1), routine: 'orthonormal',
    params: [M('A', 'in', ['m', 'n']), M('Q', 'out', ['m', 'n']), M('R', 'out', ['n', 'n'], 'upper')],
    task: 'Factor A as Q·R. Give Q mutually perpendicular columns of length one. Store R on and above its diagonal.',
    does: 'Factors A into Q, whose columns are perpendicular and of length one, and an upper triangular R.',
    fresh: 'As you visit the columns of A, Q.here is a whole column and R.here is a diagonal entry. The earlier columns of Q form Q.left.',
    accept: 'QᵀQ differs from the identity by at most 0.01, and Q·R from A by at most 0.01% of the size of A. Size here is the square root of the sum of the squared entries.',
    words: { off: 'the larger error uses', of: 'of its allowance' },
    loops: ['cols'], signs: ['-=', '/='], funcs: ['sqrt'], parts: [],
    reference: [loop('A', 'cols', [
      "R.above = Q.left' * A.here",
      'Q.here = A.here - Q.left * R.above',
      'R.here = norm(Q.here)',
      'Q.here /= R.here',
    ])],
  },
  {
    ...fromGame(mirror, 0.00005), routine: 'mirror',
    params: [V('x'), V('v', 'out'), N('alpha', 'out'), N('beta', 'out')],
    task: 'Reflect x onto the first axis. Find v, alpha and beta so H·y = y − beta·v·(vᵀy) sends x to (alpha, 0, …, 0) and beta·(vᵀv) = 2.',
    does: 'Writes a reflection vector into v and returns the first entry of the reflected x and the coefficient beta.',
    fresh: 'first(v) lets you read or change the first entry of v. sign gives −1 for a negative number and +1 otherwise, including at zero.',
    accept: 'beta·(vᵀv) is within 0.005% of 2 and H·x misses its target by at most 0.005% of the length of x. The magnitude of first(v) must be at least 10⁻¹⁰⁰ times the length of v.',
    words: { off: 'the larger relative error is', of: '' },
    loops: ['once'], signs: ['-='], funcs: ['first', 'sign', 'sqrt'], parts: [],
    reference: [once('alpha = -sign(first(x)) * norm(x)', 'v = x', 'first(v) -= alpha', "beta = 2 / (v' * v)")],
  },
  {
    ...fromGame(mirrors, 0.0004), routine: 'qr',
    params: [M('A', 'inout', ['m', 'n']), V('beta', 'out'), V('b', 'inout', ['m']), V('v', 'scratch', ['m'])],
    task: 'Use reflections to make A upper triangular and apply the same reflections to b. Store R on and above the diagonal of A. Scale each reflection vector to start with 1, store the rest below the diagonal and put the adjusted coefficient in beta.',
    does: 'Stores the QR factors in A and beta and replaces b with Qᵀb.',
    fresh: 'mirror writes into part of v and returns two numbers. A.rightDown includes the columns to the right from the current row down.',
    accept: 'With Q built from the stored reflections, QᵀQ differs from the identity by at most 0.0004 (square root of the sum of the squared entries of the difference). Q·R must match the original A, and the new b must match Qᵀb, to within 0.04%. A zero b must stay zero.',
    words: { off: 'the largest of the three errors is', of: '' },
    loops: ['diag'], signs: ['-='], funcs: [], parts: ['A.hereDown', 'A.rightDown', 'v.hereDown', 'b.hereDown'],
    reference: [loop('A', 'diag', [
      'alpha, t = mirror(A.hereDown, v.hereDown)',
      "A.rightDown -= t * v.hereDown * (v.hereDown' * A.rightDown)",
      "b.hereDown -= t * v.hereDown * (v.hereDown' * b.hereDown)",
      'A.here = alpha',
      'A.below = v.below / v.here',
      'beta.here = t * v.here * v.here',
    ])],
  },
];
