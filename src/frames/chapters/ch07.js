// Chapter 7: compression. The job format is described in ../kit.js.
import * as fp from '../../engine/fp.js';
import { rankOne, rankK } from '../../jobs/ch07-compression.js';
import { M, V, N, loop, once, repeat, fromGame } from '../kit.js';

// Stands in for chapter 5's tile (DOMINANT): the game's own program and stopping rule at the game's cost,
// except that it starts from what is in v. With the game's fixed start (1, 2, …, n) RANK ONE's test
// "exactly one layer" divides 0 by 0: that start is at right angles to the answer (2, 1, 0, −1).
const dominant = {
  params: [M('A'), V('v', 'inout'), N('lam', 'out')],
  does: 'Returns the dominant eigenvalue of a symmetric A and leaves its eigenvector, of length 1, in v. The search starts from v.',
  native({ arrays: { A, v }, scal }, { P }) {
    const n = A.r;
    let cost = 0;
    const op = (f, c = 1) => (a, b) => { cost += c; return f(a, b, P); };
    const add = op(fp.add), sub = op(fp.sub), mul = op(fp.mul), div = op(fp.div, 4);
    const root = (a) => { cost += 8; return fp.sqrt(a, P); };
    const dot = (a, b) => a.map((x, i) => mul(x, b[i])).reduce((s, t) => add(s, t));
    const unit = (a) => { const s = root(dot(a, a)); return a.map((x) => div(x, s)); };
    const size = A.d.map((row) => dot(row, row)).reduce((s, t) => add(s, t), fp.ZERO);
    const limit = mul(fp.fromString('1e-11', P), size);
    let x = unit(v.d.map((row) => row[0]));
    for (let it = 0; it < 400; it++) {
      const w = A.d.map((row) => dot(row, x));
      scal.lam = dot(x, w);
      const e = w.map((t, i) => sub(t, mul(scal.lam, x[i])));
      if (fp.cmp(dot(e, e), limit) <= 0) break;
      x = unit(w);
    }
    for (let i = 0; i < n; i++) v.d[i][0] = x[i];
    return cost;
  },
};

// ---------- RANK ONE's programs ----------
// The longest column of A, left in u by the loop that stops on it. One step with "at" (R3 in the report).
const LONGEST = [
  loop('A', 'cols', ["v.here = A.here' * A.here"]),
  once('big = max(v)'),
  loop('A', 'cols', ['u = A.here', 'stop if v.here = big']),
  once('u /= sqrt(big)', 'v = 0', 'sigma = 0'),
];
const ROUND = ["w = A' * u", 'd = w - sigma * v', "sigma = sqrt(w' * w)", 'v = w / sigma', 'u = A * v', "sigma = sqrt(u' * u)", 'u /= sigma'];
const PLAIN = ["v = A' * u", "v /= sqrt(v' * v)", 'u = A * v', "sigma = sqrt(u' * u)", 'u /= sigma'];
const STOP = "stop if d' * d <= 1e-10 * sigma * sigma";

// The same job with chapter 5's tile, which finds v from AᵀA.
const byTile = (...start) => [once("B = A' * A"), ...start, once('lam = dominant(B, v)', 'u = A * v', 'sigma = norm(u)', 'u /= sigma')];
const LONGEST_ROW = [
  loop('A', 'rows', ["u.here = A.here * A.here'"]), once('big = max(u)'),
  loop('A', 'rows', ["v = A.here'", 'stop if u.here = big']),
];

const SUBTRACT = "A -= S.here * U.here * V.here'";
const LAYER = 'S.here = rankOne(A, U.here, V.here, w, d, B)';
const PERPENDICULAR = ["U.here -= U.left * (U.left' * U.here)", "V.here -= V.left * (V.left' * V.here)"];

export const jobs = [
  {
    ...fromGame(rankOne, 1e-4), routine: 'rankOne', tiles: ['norm'],
    params: [M('A', 'in', ['m', 'n']), V('u', 'out', ['m']), V('v', 'out', ['n']), N('sigma', 'out'), V('w', 'scratch', ['n']), V('d', 'scratch', ['n']), M('B', 'scratch', ['n', 'n'])],
    task: 'Find unit columns u and v and a number sigma so that sigma·u·vᵀ is as close to A as any such matrix can be.',
    does: 'Puts the leading singular vectors of A in u and v and returns the largest singular value.',
    fresh: 'lam = dominant(B, v) searches from what is in v and leaves the eigenvector there.', accept: 'sigma·u·vᵀ is as close to A as the best one, to 0.01% of the size of A.',
    words: { off: 'the largest error is', of: '' },
    loops: ['once', 'cols', 'rows', 'repeat'], signs: ['+=', '/=', 'stop if'], funcs: ['sqrt', 'max', 'abs'], parts: [], natives: { dominant },
    reference: [...LONGEST, repeat(1000, ...ROUND, STOP)],
    solutions: {
      naive: { sheet: [once('u = 1'), repeat(100, ...PLAIN)], expect: 'fail', failsOn: 'checkerboard' },
      'a hundred rounds': { sheet: [...LONGEST, repeat(100, ...PLAIN)], expect: 'pass' },
      'twenty rounds': { sheet: [...LONGEST, repeat(20, ...PLAIN)], expect: 'fail', failsOn: 'two nearly equal layers' },
      'until sigma settles': { sheet: [...LONGEST, once('last = -1'), repeat(1000, ...PLAIN, 'stop if sigma = last', 'last = sigma')], expect: 'fail', failsOn: 'two nearly equal layers' },
      'never rescaled': {
        sheet: [...LONGEST, repeat(60, "v = A' * u", 'u = A * v'), once("sigma = sqrt(u' * u) / sqrt(v' * v)", "u /= sqrt(u' * u)", "v /= sqrt(v' * v)")],
        expect: 'fail', failsOn: 'large entries, 16 × 16',
      },
      "with chapter 5's tile": { sheet: byTile(...LONGEST_ROW), expect: 'pass' },
      "with chapter 5's tile, from ones": { sheet: byTile(once('v = 1')), expect: 'fail', failsOn: 'checkerboard' },
    },
  },
  {
    ...fromGame(rankK, 1e-4), routine: 'svd', tiles: ['rankOne', 'norm'],
    params: [M('A', 'inout', ['m', 'n']), M('U', 'out', ['m', 'k']), V('S', 'out', ['k']), M('V', 'out', ['n', 'k']), V('w', 'scratch', ['n']), V('d', 'scratch', ['n']), M('B', 'scratch', ['n', 'n'])],
    task: 'Fill U, S and V with the k leading terms of A, largest first, so that the first j terms are the best rank-j approximation for every j.',
    does: 'Puts the k largest singular values of A in S and their vectors in the columns of U and V. Overwrites A.',
    fresh: '', accept: 'U and V have perpendicular columns of length one, and every partial sum is as good as the best one to 0.01%.',
    words: { off: 'the largest error uses', of: 'of its allowance' },
    loops: ['cols'], signs: ['-=', '/='], funcs: ['sqrt'], parts: [],
    reference: [loop('U', 'cols', [LAYER, ...PERPENDICULAR, SUBTRACT])],
    solutions: {
      naive: { sheet: [loop('U', 'cols', [LAYER])], expect: 'fail', failsOn: 'exactly two layers' },
      'subtract and repeat': { sheet: [loop('U', 'cols', [LAYER, SUBTRACT])], expect: 'fail', failsOn: 'strong and faint layers' },
      'scaled to length one again': { sheet: [loop('U', 'cols', [LAYER, ...PERPENDICULAR, 'U.here /= norm(U.here)', 'V.here /= norm(V.here)', SUBTRACT])], expect: 'pass' },
    },
  },
];
