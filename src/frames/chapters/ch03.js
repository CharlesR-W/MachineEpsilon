// Chapter 3: trust. The job format is described in ../kit.js.
import * as fp from '../../engine/fp.js';
import { refine } from '../../jobs/ch03-trust.js';
import { M, V, once, repeat, fromGame } from '../kit.js';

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

export const jobs = [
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
];
