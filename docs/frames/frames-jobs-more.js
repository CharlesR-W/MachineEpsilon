// Later jobs of the main line. See frames-jobs.js for the format.
import * as fp from '../../src/engine/fp.js';
import { makeRng } from '../../src/engine/ref.js';
import { refine } from '../../src/jobs/ch03-trust.js';
import { squareUp } from '../../src/jobs/ch04-right-angles.js';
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
    fresh: 'Repeat runs the same steps several times. For each correction d, solve A·d = b − A·x using the eight-digit residual.',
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
    task: 'Put the Euclidean length of v in s. Entries can be as large as 10²⁰⁰ or as small as 10⁻²⁰⁰ in magnitude. Squaring them directly can overflow or give zero.',
    does: 'Returns the Euclidean length of a column.',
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
    does: 'Factors A into a matrix Q with orthonormal columns and an upper triangular matrix R.',
    fresh: 'As you visit the columns of A, Q.here is a whole column and R.here is a diagonal entry. The earlier columns of Q form Q.left.',
    accept: 'In Frobenius norm, QᵀQ is within 0.01 of the identity and Q·R is within 0.01% of A.',
    words: { off: 'the larger error uses', of: 'of its allowance' },
    loops: ['cols'], signs: ['-=', '/='], funcs: ['sqrt'], parts: [],
    reference: [loop('A', 'cols', [
      "R.above = Q.left' * A.here",
      'Q.here = A.here - Q.left * R.above',
      'R.here = norm(Q.here)',
      'Q.here /= R.here',
    ])],
  },
];
