// Chapter 3: trust. The job format is described in ../kit.js.
import * as fp from '../../engine/fp.js';
import { residue, refine, suspect } from '../../jobs/ch03-trust.js';
import { M, V, N, loop, once, repeat, fromGame } from '../kit.js';

// Stands in for the notation asked for in docs/frames/reports/ch03.md (R1): a formula worked out with
// twice as many digits and rounded once, r = wide(b − A·x).
const longdot = {
  params: [N('s'), V('a'), V('x'), N('t', 'out')],
  does: 'Returns s − a·x, worked out with twice as many digits and rounded once at the end.',
  native({ arrays: { a, x }, scal }, { P }) {
    let dot = fp.ZERO;
    for (let j = 0; j < a.r; j++) dot = fp.add(dot, fp.mul(a.d[j][0], x.d[j][0], 2 * P), 2 * P);
    scal.t = fp.round(fp.sub(scal.s, dot, 2 * P), P);
    return Math.max(0, 2 * a.r - 1) + 1;
  },
};

// SUSPECT is handed the LU factors of A with a list p of row numbers, and Frames has no row numbers.
// Both solves cost what the game's own loops cost: 2n² + 2n cycles.
const at = (p, i) => fp.toNumber(p.d[i][0]);
const FACTORS = [M('F'), V('p'), V('c'), V('y', 'out')];
const lusolve = {
  params: FACTORS, does: 'Solves A·y = c with the factors of A in F and p.',
  native({ arrays: { F: { d: F }, p, c, y } }, { P }) {
    const n = p.r, w = [];
    let cost = 0;
    const less = (v, f, x) => { cost += 2; return fp.sub(v, fp.mul(f, x, P), P); };
    for (let i = 0; i < n; i++) { w[i] = c.d[at(p, i)][0]; for (let j = 0; j < i; j++) w[i] = less(w[i], F[i][j], w[j]); }
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j < n; j++) w[i] = less(w[i], F[i][j], w[j]);
      w[i] = fp.div(w[i], F[i][i], P); cost += 4;
    }
    w.forEach((v, i) => { y.d[i][0] = v; });
    return cost;
  },
};
const lusolvet = {
  params: FACTORS, does: 'Solves Aᵀ·y = c with the factors of A in F and p.',
  native({ arrays: { F: { d: F }, p, c, y } }, { P }) {
    const n = p.r, w = [];
    let cost = 0;
    const less = (v, f, x) => { cost += 2; return fp.sub(v, fp.mul(f, x, P), P); };
    for (let i = 0; i < n; i++) {
      w[i] = c.d[i][0];
      for (let j = 0; j < i; j++) w[i] = less(w[i], F[j][i], w[j]);
      w[i] = fp.div(w[i], F[i][i], P); cost += 4;
    }
    for (let i = n - 1; i >= 0; i--) for (let j = i + 1; j < n; j++) w[i] = less(w[i], F[j][i], w[j]);
    w.forEach((v, i) => { y.d[at(p, i)][0] = v; });
    return cost;
  },
};

// ---------- SUSPECT's programs ----------
const START = once("o = 1", "n = o' * o", "anorm = max(abs(A)' * o)");
const SEARCH = [
  once('x = 1 / n', 'est = 0'),
  repeat(5,
    'lusolve(F, p, x, y)', 'w = sign(y)', "t = w' * y", 'stop if t <= est', 'est = t',
    'lusolvet(F, p, w, z)', "stop if max(abs(z)) <= z' * x",
    // x becomes 1 at the largest entry of z and 0 elsewhere. One step with "at" (R3 in the report).
    'j = argmax(abs(z))', 'x = 0', 'first(x) = 1', 'i = argmax(x)', 'swaprows(x, i, j)'),
];
const LAST_CHECK = [
  once('s = 1', 'g = 1 / (n - 1)'), loop('x', 'rows', ['x.here = s', 's = -(s + sign(s) * g)']),
  once('kappa = anorm * est', 'lusolve(F, p, x, y)', "t = 2 * (sign(y)' * y) / (3 * n)", 'stop if t <= est', 'kappa = anorm * t'),
];
const oneSolve = (...orders) => [START, once(...orders)];

export const jobs = [
  {
    ...fromGame(residue, 1), routine: 'residual', tiles: [],
    params: [M('A', 'in', ['m', 'n']), V('x'), V('b', 'in', ['m']), V('r', 'out', ['m'])],
    task: 'Put b − A·x in r, each entry right to 0.2%.',
    does: 'Puts b − A·x in r. Each row is worked out with twice as many digits.',
    fresh: 'longdot(s, a, x) gives s − a·x, worked out with twice as many digits and rounded once.',
    accept: 'each entry of r is within 0.2% of its exact value.', words: { off: 'the worst entry of r uses', of: 'of its allowance' },
    loops: ['once', 'rows'], signs: ['-='], funcs: [], parts: [], natives: { longdot },
    // Wished for (R1 in the report): r = wide(b - A * x)
    reference: [loop('A', 'rows', ['r.here = longdot(b.here, A.here, x)'])],
    solutions: {
      naive: { sheet: [once('r = b - A * x')], expect: 'fail', failsOn: 'nearly balanced' },
      'b taken off too late': { sheet: [loop('A', 'rows', ['r.here = b.here + longdot(0, A.here, x)'])], expect: 'fail', failsOn: 'nearly balanced' },
      'one column at a time': { sheet: [once('r = b'), loop('A', 'cols', ['r -= A.here * x.here'])], expect: 'fail', failsOn: 'nearly balanced' },
    },
  },
  {
    ...fromGame(refine, 0.001), routine: 'refine', tiles: ['solve', 'residual'],
    params: [M('A'), V('b'), V('x', 'out'), M('F', 'scratch'), V('r', 'scratch'), V('d', 'scratch')],
    task: 'Solve A·x = b. Even a small error in A·x can hide a large error in x. Keep A and b intact so you can check your answer.',
    does: 'Solves A·x = b and corrects x using the residual b − A·x.',
    fresh: 'Repeat runs the same steps several times. residual(A, x, b, r) puts b − A·x in r, worked out with twice as many digits. Each correction d solves A·d = r.',
    accept: 'Each entry of x is within 0.1% of the largest absolute entry of the exact solution. If b is zero, x must be zero.',
    words: { off: 'the worst entry of x is off by', of: 'of the largest absolute entry of the exact solution' },
    loops: ['once', 'repeat'], signs: ['+='], funcs: [], parts: [],
    reference: [
      once('F = A', 'r = b', 'solve(F, r, x)'),
      repeat(2, 'residual(A, x, b, r)', 'F = A', 'solve(F, r, d)', 'x += d'),
    ],
    solutions: {
      naive: { sheet: [once('F = A', 'r = b', 'solve(F, r, x)')], expect: 'fail', failsOn: 'sensitive, 2 by 2' },
      'four-figure residual': {
        sheet: [once('F = A', 'r = b', 'solve(F, r, x)'), repeat(2, 'r = b - A * x', 'F = A', 'solve(F, r, d)', 'x += d')],
        expect: 'fail', failsOn: 'sensitive, 2 by 2',
      },
      'one correction': { sheet: [once('F = A', 'r = b', 'solve(F, r, x)', 'residual(A, x, b, r)', 'F = A', 'solve(F, r, d)', 'x += d')], expect: 'pass' },
      'started from zero': { sheet: [once('x = 0'), repeat(3, 'residual(A, x, b, r)', 'F = A', 'solve(F, r, d)', 'x += d')], expect: 'pass' },
    },
  },
  {
    // The game caps each test at 30n² + 100 cycles; maxCost is that cap at n = 40, the one test it is for.
    ...fromGame({ ...suspect, limits: {} }, Math.log10(3)), routine: 'cond', tiles: [], maxCost: 48100,
    params: [M('A'), M('F'), V('p'), N('kappa', 'out'), V('x', 'scratch'), V('y', 'scratch'), V('z', 'scratch'), V('w', 'scratch'), V('o', 'scratch')],
    task: 'Estimate the condition number of A in the 1-norm. F and p hold the LU factors of A.',
    does: 'Estimates the condition number of A from its LU factors.',
    fresh: 'lusolve solves A·y = c and lusolvet Aᵀ·y = c from the factors.',
    accept: 'kappa is between a third of the condition number and three times it.', words: { off: 'log₁₀(kappa / κ) is', of: '' },
    loops: ['once', 'repeat', 'entries', 'cols'], signs: ['stop if'], funcs: ['abs', 'sign', 'max', 'argmax', 'first', 'swaprows'], parts: [],
    natives: { lusolve, lusolvet },
    reference: [START, ...SEARCH, ...LAST_CHECK],
    solutions: {
      naive: { // the definition: every column of the inverse
        sheet: [START, loop('A', 'cols', ['x = 0', 'x.here = 1', 'lusolve(F, p, x, y)', "z.here = sign(y)' * y"]), once('kappa = anorm * max(z)')],
        expect: 'fail', failsOn: 'random, n = 40',
      },
      'all ones': { sheet: oneSolve('x = 1 / n', 'lusolve(F, p, x, y)', "kappa = anorm * (sign(y)' * y)"), expect: 'fail', failsOn: 'nearly equal rows' },
      'smallest pivot': { sheet: [START, loop('F', 'diag', ['w.here = -abs(F.here)']), once('kappa = -anorm / max(w)')], expect: 'fail', failsOn: 'every pivot 1, n = 8' },
      'search without the final check': { sheet: [START, ...SEARCH, once('kappa = anorm * est')], expect: 'fail', failsOn: 'symmetric, 1 and 0.98' },
    },
  },
];
