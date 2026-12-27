// Chapter 3: trust. The job format is described in ../kit.js.
import { residue, refine, suspect } from '../../jobs/ch03-trust.js';
import { M, V, N, loop, once, repeat, fromGame } from '../kit.js';

// SUSPECT: the game hands over A's LU factors with p, a list of row numbers (row i of L·U is row p[i] of
// A). Here p is in the form lufactor leaves it, a column of row markers: at step k, row k was exchanged
// with row p.here. swapsOf turns the game's list into that form (the same factors, the same order).
function swapsOf(perm) {
  const rows = perm.map((_, i) => i), s = [];
  for (let k = 0; k < perm.length; k++) {
    const j = rows.indexOf(perm[k], k);
    [rows[k], rows[j]] = [rows[j], rows[k]];
    s.push(j);
  }
  return s;
}
const suspectTests = () => fromGame(suspect, Math.log10(3)).tests().map((t) => ({ ...t, inputs: { ...t.inputs, p: swapsOf(t.inputs.p) } }));

// ---------- SUSPECT's programs ----------
const START = once("o = 1", "n = o' * o", "anorm = max(abs(A)' * o)");
const SEARCH = [
  once('x = 1 / n', 'est = 0'),
  repeat(5,
    'lusolve(F, p, x, y)', 'w = sign(y)', "t = w' * y", 'stop if t <= est', 'est = t',
    // Aᵀ·z = w with the factors: Uᵀ from the top down, Lᵀ from the bottom up, then p's exchanges undone
    'z = w', loop('F', 'diag', ["z.here = (z.here - F.above' * z.above) / F.here"]),
    loop('F', 'diag', ["z.here -= F.below' * z.below"], 'back'), loop('p', 'entries', ['swaprows(z, here, p.here)'], 'back'),
    "stop if max(abs(z)) <= z' * x",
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
    fresh: 'wide(…) works out the formula inside with twice as many digits, and rounds each entry once at the end.',
    accept: 'each entry of r is within 0.2% of its exact value.', words: { off: 'the worst entry of r uses', of: 'of its allowance' },
    // R1 in the report: wide(…) replaces the supplied longdot(s, a, x) (cost 2n per row, the same as here).
    loops: ['once', 'rows'], signs: ['-='], funcs: ['wide'], parts: [],
    reference: [once('r = wide(b - A * x)')],
    solutions: {
      naive: { sheet: [once('r = b - A * x')], expect: 'fail', failsOn: 'nearly balanced' },
      'b taken off too late': { sheet: [once('r = b - wide(A * x)')], expect: 'fail', failsOn: 'nearly balanced' },
      'row by row': { sheet: [loop('A', 'rows', ['r.here = wide(b.here - A.here * x)'])], expect: 'pass' },
      'one column at a time': { sheet: [once('r = b'), loop('A', 'cols', ['r -= A.here * x.here'])], expect: 'fail', failsOn: 'nearly balanced' },
    },
  },
  {
    // As the game's intended program: factor once (lufactor), then every solve and correction from the
    // factors (lusolve). Solving afresh each time (solve) still passes, at about 18% over the game's par.
    ...fromGame(refine, 0.001, { full: true }), routine: 'refine', tiles: ['solve', 'lufactor', 'lusolve', 'residual'],
    params: [M('A'), V('b'), V('x', 'out'), M('F', 'scratch'), V('p', 'scratch', ['n'], { marks: true }), V('r', 'scratch'), V('d', 'scratch')],
    task: 'Solve A·x = b. Even a small error in A·x can hide a large error in x. Keep A and b intact so you can check your answer.',
    does: 'Solves A·x = b and corrects x using the residual b − A·x.',
    fresh: 'Repeat runs the same steps several times. residual(A, x, b, r) puts b − A·x in r, worked out with twice as many digits. Each correction d solves A·d = r, and the factors of A serve for every solve.',
    accept: 'Each entry of x is within 0.1% of the largest absolute entry of the exact solution. If b is zero, x must be zero.',
    words: { off: 'the worst entry of x is off by', of: 'of the largest absolute entry of the exact solution' },
    loops: ['once', 'repeat'], signs: ['+='], funcs: [], parts: [],
    reference: [
      once('F = A', 'lufactor(F, p)', 'lusolve(F, p, b, x)'),
      repeat(2, 'residual(A, x, b, r)', 'lusolve(F, p, r, d)', 'x += d'),
    ],
    solutions: {
      naive: { sheet: [once('F = A', 'r = b', 'solve(F, r, x)')], expect: 'fail', failsOn: 'sensitive, 2 by 2' },
      'four-figure residual': {
        sheet: [once('F = A', 'lufactor(F, p)', 'lusolve(F, p, b, x)'), repeat(2, 'r = b - A * x', 'lusolve(F, p, r, d)', 'x += d')],
        expect: 'fail', failsOn: 'sensitive, 2 by 2',
      },
      'one correction': { sheet: [once('F = A', 'lufactor(F, p)', 'lusolve(F, p, b, x)', 'residual(A, x, b, r)', 'lusolve(F, p, r, d)', 'x += d')], expect: 'pass' },
      'started from zero': { sheet: [once('x = 0', 'F = A', 'lufactor(F, p)'), repeat(3, 'residual(A, x, b, r)', 'lusolve(F, p, r, d)', 'x += d')], expect: 'pass' },
      // the old way: a fresh elimination for every solve
      'factoring afresh each time': {
        sheet: [once('F = A', 'r = b', 'solve(F, r, x)'), repeat(2, 'residual(A, x, b, r)', 'F = A', 'solve(F, r, d)', 'x += d')],
        expect: 'pass',
      },
    },
  },
  {
    // Judged as the game judges it: each test capped at 30n² + 100 cycles (its own cycleCap).
    ...fromGame(suspect, Math.log10(3), { full: true }), routine: 'cond', tiles: ['lusolve'], tests: suspectTests,
    params: [M('A'), M('F'), V('p', 'in', ['n'], { marks: true }), N('kappa', 'out'), V('x', 'scratch'), V('y', 'scratch'), V('z', 'scratch'), V('w', 'scratch'), V('o', 'scratch')],
    task: 'Estimate the condition number of A in the 1-norm. F and p hold the LU factors of A, as lufactor leaves them.',
    does: 'Estimates the condition number of A from its LU factors.',
    fresh: 'lusolve(F, p, c, y) solves A·y = c from the factors. For Aᵀ·z = c, run the same steps backwards on the transposed factors.',
    accept: 'kappa is between a third of the condition number and three times it.', words: { off: 'log₁₀(kappa / κ) is', of: '' },
    loops: ['once', 'repeat', 'entries', 'cols', 'diag'], nesting: true, signs: ['stop if', '-='], funcs: ['abs', 'sign', 'max', 'argmax', 'first', 'swaprows'], parts: [],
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
