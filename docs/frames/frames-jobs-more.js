// Later jobs of the main line. See frames-jobs.js for the format.
import * as fp from '../../src/engine/fp.js';
import { makeRng } from '../../src/engine/ref.js';
import { refine } from '../../src/jobs/ch03-trust.js';
import { squareUp, mirror, mirrors } from '../../src/jobs/ch04-right-angles.js';
import { length } from '../../src/jobs/ch12-small-routines.js';

const M = (name, role = 'in', dims = ['n', 'n'], mask = null) => ({ name, kind: 'mat', role, dims, mask });
const V = (name, role = 'in', dims = ['n']) => ({ name, kind: 'vec', role, dims });
const N = (name, role = 'in') => ({ name, kind: 'num', role });
const loop = (of, how, orders, dir = 'fwd', range = 'all') => ({ kind: 'loop', of, how, dir, range, orders });
const once = (...orders) => ({ kind: 'once', orders });
const repeat = (times, ...orders) => ({ kind: 'repeat', times, orders });

// These decks already contain machine numbers. Give the game's checker the original
// inputs and a numeric copy of the final state, including any overwritten arguments.
function fromGame(src, tol) {
  return {
    id: src.id, no: `${src.chapter}.${src.order}`, title: src.title, P: src.precision,
    tests: () => src.tests(makeRng(src.seed ?? src.id)),
    maxCost: src.limits.cyclesPerTest, tol,
    measure(test, st) {
      const mem = {};
      for (const [name, a] of Object.entries(st.arrays)) {
        mem[name] = a.kind === 'vec' ? a.d.map(([v]) => fp.toNumber(v)) : a.d.map(row => row.map(fp.toNumber));
      }
      for (const [name, v] of Object.entries(st.scal)) mem[name] = fp.toNumber(v);
      const verdict = src.check(test, mem, { loaded: test.inputs });
      // The game reports error as a multiple of the permitted error, even when
      // several quantities with different tolerances compete for the worst one.
      return verdict.error === undefined ? Infinity : verdict.error * tol;
    },
  };
}

const residual = {
  params: [M('A', 'in', ['m', 'n']), V('x'), V('b', 'in', ['m']), V('r', 'out', ['m'])],
  does: 'Puts b − A·x in r. Each row is worked out with twice as many digits.',
  native({ arrays: { A, x, b, r } }, { P }) {
    // acc = b[i] - dot(A[i, :], x), then r[i] = acc. Round only the store to P.
    for (let i = 0; i < A.r; i++) {
      let dot = fp.ZERO;
      for (let j = 0; j < A.c; j++) dot = fp.add(dot, fp.mul(A.d[i][j], x.d[j][0], 2 * P), 2 * P);
      r.d[i][0] = fp.round(fp.sub(b.d[i][0], dot, 2 * P), P);
    }
    return A.r * (Math.max(0, 2 * A.c - 1) + 1);
  },
};

export const MORE_JOBS = [
  {
    ...fromGame(refine, 0.001), routine: 'refine',
    params: [M('A'), V('b'), V('x', 'out'), M('F', 'scratch'), V('r', 'scratch'), V('d', 'scratch')],
    task: 'Solve A·x = b. Even a small error in A·x can hide a large error in x. Keep A and b intact so you can check your answer.',
    does: 'Solves A·x = b and corrects x using the residual b − A·x.',
    fresh: 'Repeat runs the same steps several times. residual(A, x, b, r) puts b − A·x in r, worked out with twice as many digits. Each correction d solves A·d = r.',
    accept: 'Each entry of x is within 0.1% of the largest absolute entry of the exact solution. If b is zero, x must be zero.',
    words: { off: 'the worst entry of x is off by', of: 'of the largest absolute entry of the exact solution' },
    loops: ['once', 'repeat'], signs: ['+='], funcs: [], parts: [], natives: { residual },
    reference: [
      once('F = A', 'r = b', 'solve(F, r, x)'),
      repeat(2, 'residual(A, x, b, r)', 'F = A', 'solve(F, r, d)', 'x += d'),
    ],
  },
  {
    ...fromGame(length, 0.006), routine: 'norm', maxCost: 5000, // cycleCap on each LENGTH test
    params: [V('v'), N('s', 'out')],
    task: 'Put the length of v in s: the square root of the sum of the squares of its entries. Entries can be as large as 10²⁰⁰ or as small as 10⁻²⁰⁰ in magnitude. Squaring them directly can overflow or give zero.',
    does: 'Returns the length of a column: the square root of the sum of the squares of its entries.',
    fresh: 'max(abs(v)) gives the largest magnitude in v. In a Once block, stop if ends the program when the comparison holds.',
    accept: 's is within 0.6% of the exact length. The zero vector must give zero.',
    words: { off: 's is off by', of: 'of the exact length' },
    loops: ['once', 'entries'], signs: ['+=', 'stop if'], funcs: ['abs', 'max', 'sqrt'], parts: [],
    reference: [once('s = max(abs(v))', 'stop if s = 0', "s = s * sqrt((v / s)' * (v / s))")],
  },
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
