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
    task: 'Put the residual b − A × x into r. The residual is what is left of each equation when x is put into it: it is zero where x solves the equation exactly. Each entry of r must be right to 0.2%, even where b and A × x nearly cancel. In this job the machine keeps 4 significant digits, not 3.',
    does: 'residual(A, x, b, r) puts b − A × x into r, with every entry right to 0.2%.',
    fresh: 'wide(…) works out the formula inside it with 8 digits and rounds the result to 4 at the end. It costs no more than the formula alone. No tile can be called inside it.',
    earns: 'The tile residual(A, x, b, r) puts b − A × x into r with digits you can trust.', views: ['tape', 'drift'],
    accept: 'each entry of r is within 0.2% of its exact value, with a very small allowance where that value is near zero.', words: { off: 'the worst entry of r uses', of: 'of its allowance' },
    par: { cycles: 424, size: 1, error: 0.139 },
    hints: [
      'On "nearly balanced" the first entry of r is exactly −0.000278, but b − A × x gives −0.004. The product 1.234 × (−5.493) = −6.778362 is stored as −6.778, and 2.345 × 5.312 = 12.45664 as 12.46. Those two roundings add up to 0.0037.',
      'The digits are lost when each product is rounded to 4 digits, so no order of the additions brings them back. The products, their sum and the subtraction from b must all be kept in 8 digits until r is stored.',
      'This is computing the residual in extended precision. One step outside a loop is enough. Put the whole formula inside wide(…), b included: with b outside, A × x is rounded to 4 digits before the subtraction.',
    ],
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
    task: 'Solve A × x = b, with every entry of x right to 0.1%. A solve in 4 digits can leave x wrong in its 2nd or 3rd digit on these matrices, so the first x needs correcting. F, p, r and d are working space: use them as you like. Each test may use at most 20,000 cycles.',
    does: 'refine(A, b, x) solves A × x = b, then corrects x from the residual b − A × x. A and b are kept.',
    fresh: 'The block "repeat" runs its steps a set number of times. The step "stop if a ≤ b" ends its block early, as soon as the comparison holds; < means strictly less. You can do this job without it. lufactor(F, p) replaces F by its LU factors and records the row exchanges in p. lusolve(F, p, b, x) then solves A × x = b from them, so one factorization serves many right sides. residual(A, x, b, r) puts b − A × x into r.',
    earns: 'The tile refine solves A × x = b and corrects x, so that rounding in the solve no longer decides the answer.', views: ['drift'],
    accept: 'each entry of x is within 0.1% of the largest entry of the exact solution, by size. If b is zero, x must be zero.',
    par: { cycles: 1974, size: 7, error: 0.336 },
    hints: [
      'On "sensitive, 2 by 2", lufactor and lusolve alone give an x that is wrong in its 2nd or 3rd digit. The residual of that x is small but not zero, and it says how to correct x.',
      'If the exact solution is x + d, then A × d = r, where r is the residual. The factors of A are already in F and p, so finding d costs one more lusolve. Adding d to x removes most of the error.',
      'This is iterative refinement. Outside a loop: copy A into F, factor F, and solve for x. Then repeat 2 times: residual to get r, lusolve with r on the right side to get d, and add d to x.',
    ],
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
    task: 'Estimate the condition number of A in the 1-norm, κ = ‖A‖ · ‖A⁻¹‖, and put it into kappa. The 1-norm ‖A‖ is the largest column sum of the sizes of the entries. You are given A and its LU factors, F and p, as lufactor leaves them: U on and above the diagonal of F, L below it (its diagonal of 1s is not stored), and the row exchanges in p. For an n × n matrix the limit is 30n² + 100 cycles. At n = 40 that is too few to solve for every column of A⁻¹. x, y, z, w and o are working space.',
    does: 'kappa = cond(A, F, p) estimates the condition number of A from its LU factors, to within a factor of 3.',
    fresh: 'lusolve(F, p, c, y) solves A × y = c from the factors. No tile solves Aᵀ × z = c: write that with loops along the diagonal of F. A loop can stand inside a repeat.',
    earns: 'The tile cond estimates how far an error in b can be magnified in the solution of A × x = b.', views: [],
    accept: 'kappa is between a third of the condition number and three times it.', words: { off: 'log₁₀(kappa / κ) is', of: '' },
    par: { cycles: 27968, size: 34, error: 0.102 },
    hints: [
      'Write ‖c‖ for the sum of the sizes of a column c. Solving A × y = c gives ‖y‖ / ‖c‖, which is never more than ‖A⁻¹‖. The choice of c matters: on "nearly equal rows", A = [[−0.99, 1], [−1, 1]], c = (1, 1) gives 0.5, while ‖A⁻¹‖ is 200.',
      'The best c is 1 in one entry and 0 elsewhere. Start with 1/n in every entry of c, solve A × y = c, then solve Aᵀ × z = sign(y). Put the 1 where z is largest by size, and go round again. Stop when no entry of z is larger than zᵀ × c, when ‖y‖ does not grow, or after 5 rounds.',
      'This is Hager\'s estimator. For Aᵀ: go down the diagonal of F using F.above, back up using F.below, then undo the exchanges in p, last first. "symmetric, 1 and 0.98" (κ = 99) stops the search at once, so end with one more solve, c = 1, −(1 + 1/(n − 1)), …, ±2, and keep 2‖y‖/(3n) if it is larger than your estimate.',
    ],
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
