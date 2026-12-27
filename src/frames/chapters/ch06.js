// Chapter 6: iterative methods on a 12 × 12 plate (n = 144 unknowns). The job format is described in ../kit.js.
//
// A is a real 144 × 144 array here, with at most 5 nonzero entries a row, and in every job it is sparse
// (M(..., { sparse: true })): the program writes A * u, which costs the game's 9 cycles a row (no supplied apply).
// IN PLACE and OVERSHOOT still meet A's triangle through a supplied backsolve that charges for its nonzero
// entries only. TRIANGLE's own backsolve works on the sparse A, but reads it by parts (U.right * x.below), and a
// part of a sparse matrix is an ordinary array: 21,169 cycles a sweep against the stand-in’s 1,104,
// which puts IN PLACE's worst test at 2,813,140 cycles (limit 800,000) and OVERSHOOT's at 693,852 (limit 210,000).
// Both jobs switch division off (backsolve still divides): conjugate gradients, which needs it, passed both without
// any triangular solve (421,702 and 575,310 cycles over all tests).
//
// par: the verdict of each job's reference over all tests, the error rounded up in its last digit.
import * as fp from '../../engine/fp.js';
import { relax, inPlace, overshoot, downhill, twoDirections, conjugate, precondition, plate } from '../../jobs/ch06-fields.js';
import { M, V, N, loop, once, repeat, fromGame } from '../kit.js';

// ---------- supplied programs ----------
// A stand-in for TRIANGLE's tile until a part of a sparse matrix multiplies only its stored entries (see above).
const backsolve = {
  params: [M('U', 'in', ['n', 'n'], 'upper'), V('b'), V('x', 'out')],
  does: 'Solves U·x = b, reading only the upper triangle of U. Only its nonzero entries are multiplied.',
  native({ arrays: { U, b, x } }, { P }) {
    // The program of TRIANGLE, x.here = (b.here − U.right · x.below) / U.here, without the zeros of U.
    let cost = 0;
    for (let i = U.r - 1; i >= 0; i--) {
      let dot = null;
      for (let j = i + 1; j < U.c; j++) {
        if (!U.d[i][j].m) continue;
        const t = fp.mul(U.d[i][j], x.d[j][0], P);
        dot = dot ? fp.add(dot, t, P) : t;
        cost += 2; // a multiplication, and an addition or (once) the subtraction from b.here
      }
      x.d[i][0] = fp.div(dot ? fp.sub(b.d[i][0], dot, P) : b.d[i][0], U.d[i][i], P);
      cost += 4;
    }
    return cost;
  },
};

// ---------- tests ----------
/** The matrix of a game test as rows of numbers. */
function matrixOf(test) {
  const T = plate.tableOf(test);
  return Array.from({ length: plate.CELLS }, (_, k) => {
    const row = Array(plate.CELLS).fill(0);
    row[k] = T.diag[k];
    T.nb[k].forEach((v, m) => { if (T.col[k][m] !== k) row[T.col[k][m]] = v; });
    return row;
  });
}
/** fromGame, with A handed to the program as an array. */
function onPlate(src, tol) {
  const base = fromGame(src, tol);
  return { ...base, tests: () => base.tests().map((t) => ({ ...t, inputs: { ...t.inputs, A: matrixOf(t) } })) };
}

const WORDS = { off: 'the residual f − A·u has length', of: 'of the length of f' };
const FAINT = 'faint load, old u';
const work = (...names) => names.map((name) => V(name, 'scratch'));
const sparseA = M('A', 'in', ['n', 'n'], null, { sparse: true });
/** CONJUGATE's tests: goal = 9e-10 · f'f, the threshold on r'r its stand-in always used (the game asks for 1e-8 · f'f). */
const withGoal = (job) => ({ ...job, tests: () => job.tests().map((t) => ({ ...t, inputs: { ...t.inputs, goal: 9e-10 * t.inputs.f.reduce((s, x) => s + x * x, 0) } })) });

// ---------- programs ----------
const start = ['u = 0', "ff = f' * f", 'r = f - A * u'];

const jacobi = (step) => [
  once('u = 0', "ff = f' * f"),
  repeat(1000, 'r = f - A * u', "stop if r' * r <= 1.6e-5 * ff", step),
];
const seidel = (eps, step = 'u += d') => [
  once('u = 0', "ff = f' * f"),
  repeat(1000, 'r = f - A * u', `stop if r' * r <= ${eps} * ff`, 'backsolve(A, r, d)', step),
];
// factor = 1/ω: the diagonal is scaled by a multiplication, since division is switched off
const sor = (factor, eps = '1.6e-7') => [
  once('u = 0', "ff = f' * f", 'M = A'),
  loop('M', 'diag', [`M.here *= ${factor}`]),
  repeat(1000, 'r = f - A * u', `stop if r' * r <= ${eps} * ff`, 'backsolve(M, r, d)', 'u += d'),
];
/** Conjugate gradients with its own threshold: what the two sweep jobs refuse and TWO DIRECTIONS accepts. */
const cgOwn = (eps) => [
  once(...start, 'p = r', "rr = r' * r"),
  repeat(1000,
    `stop if rr <= ${eps} * ff`, 'w = A * p', "t = rr / (p' * w)", 'u += t * p', 'r -= t * w',
    "new = r' * r", 'p = r + (new / rr) * p', 'rr = new'),
];
const steepest = (eps, t = "rr / (r' * w)") => [
  once(...start),
  repeat(1000, "rr = r' * r", `stop if rr <= ${eps} * ff`, 'w = A * r', `t = ${t}`, 'u += t * r', 'r -= t * w'),
];
const plane = [
  once(...start, "rr = r' * r", 'w = A * r', "t = rr / (r' * w)", 'p = t * r', 'u += p', 'r -= t * w'),
  repeat(1000,
    "rr = r' * r", 'stop if rr <= 9e-10 * ff',
    'w = A * r', 'q = A * p',
    "rw = r' * w", "pw = p' * w", "pq = p' * q", "rp = r' * p",
    'det = rw * pq - pw * pw', 'a = (rr * pq - rp * pw) / det', 'b = (rp * rw - rr * pw) / det',
    'p = a * r + b * p', 'u += p', 'r = r - a * w - b * q'),
];
// CONJUGATE: A sparse, and the caller's goal for r'r
const cgA = (goal = 'goal') => [
  once('u = 0', 'r = f - A * u', 'p = r', "rr = r' * r"),
  repeat(1000,
    `stop if rr <= ${goal}`, 'w = A * p', "t = rr / (p' * w)", 'u += t * p', 'r -= t * w',
    "new = r' * r", 'p = r + (new / rr) * p', 'rr = new'),
];
const steepestA = (goal = 'goal') => [
  once('u = 0', 'r = f - A * u'),
  repeat(1000, "rr = r' * r", `stop if rr <= ${goal}`, 'w = A * r', "t = rr / (r' * w)", 'u += t * r', 'r -= t * w'),
];
// (steps only: a block inside a block is left as it is)
const noReset = (sheet) => sheet.map((b) => ({ ...b, orders: b.orders.filter((s) => s !== 'u = 0') }));
const fixedStop = (sheet) => sheet.map((b) => ({ ...b, orders: b.orders.map((s) => (typeof s === 'string' ? s.replace(' * ff', '') : s)) }));

// MIXED UNITS: z = r divided entry by entry by the diagonal d, written as a loop inside the repeat
const divide = () => loop('z', 'entries', ['z.here = r.here / d.here']);
const pcg = ({ from = "f' * z", stop = 'rz <= 9e-10 * ff' } = {}) => [
  once('u = 0', 'r = f - A * u'),
  divide(),
  once(`ff = ${from}`, 'p = z', "rz = r' * z"),
  repeat(1000,
    `stop if ${stop}`, 'w = A * p', "t = rz / (p' * w)", 'u += t * p', 'r -= t * w',
    divide(), "new = r' * z", 'p = z + (new / rz) * p', 'rz = new'),
];

/** The two half-repairs every job of the chapter keeps, both caught by a faint load over an old u. */
const halfRepairs = (sheet) => ({
  'trusts the old u': { sheet: noReset(sheet), expect: 'fail', failsOn: FAINT },
  'a fixed threshold': { sheet: fixedStop(sheet), expect: 'fail', failsOn: FAINT },
});
/** What the jobs of the chapter share. */
const base = { words: WORDS, funcs: [], parts: [], loops: ['once', 'repeat'], signs: ['+=', '-='], views: [] };
/** The accept line: the residual of the final u against the length of f. */
const within = (percent) => `the residual f − A·u has a length of at most ${percent} of the length of f. The length of a column is the square root of the sum of the squares of its entries.`;

export const jobs = [
  {
    ...base, ...onPlate(relax, 1e-2), routine: 'jacobi',
    params: [sparseA, V('f'), V('u', 'inout'), ...work('r')], tiles: [],
    task: 'A metal plate is cut into 12 × 12 cells, numbered row by row. Find the temperature u of every cell from A·u = f, where f is the heat put into each cell. Every diagonal entry of A is 4. u may hold old numbers when the program starts.',
    does: 'Solves A·u = f when every diagonal entry of A is 4.',
    fresh: 'A is sparse: most of its entries are zero, and no row has more than 5 that are not. A × u, with A whole, multiplies only the nonzero entries. It is priced by the fullest row: 9 cycles a row, 1,296 in all. A part of A, or a copy of A, is priced as if no entry were zero: a product with it costs 287 cycles a row. stop if ends the block it is in as soon as its comparison holds.',
    accept: within('1%'),
    par: { cycles: 1468369, size: 6, error: 0.396 },
    hints: [
      'The residual r = f − A·u shows how far each cell’s equation is from holding. Raising one entry of u by 1 lowers the same entry of r by 4, the diagonal entry. Correct every entry of u at once by a fixed fraction of its residual, and repeat.',
      'Before the repeat, set u to 0 and work out fᵀ × f. Inside the repeat: the residual, then stop if, then the correction of u. rᵀ × r is the square of the length of r, so 1% of the length of f means 0.0001 × fᵀ × f. Give the repeat a large count, such as 1000: stop if ends it sooner.',
      'Each pass is r = f − A × u, then stop if rᵀ × r ≤ 0.00005 × fᵀ × f, then u += a number × r. Choose the number that would make one cell’s equation hold if its neighbours kept their temperatures. This is Jacobi’s method.',
    ],
    reference: jacobi('u += 0.25 * r'),
    solutions: {
      intended: { sheet: jacobi('u += 0.25 * r'), expect: 'pass' },
      naive: { sheet: jacobi('u += r'), expect: 'fail', failsOn: 'one hot cell' },
      'a little too bold': { sheet: jacobi('u += 0.3 * r'), expect: 'fail', failsOn: 'one hot cell' },
      'too timid': { sheet: jacobi('u += 0.1 * r'), expect: 'fail', failsOn: 'hot top row' },
      ...halfRepairs(jacobi('u += 0.25 * r')),
    },
  },
  {
    ...base, ...onPlate(inPlace, 1e-2), routine: 'gaussSeidel',
    // The program this job is for, a loop inside a repeat (both exist now):
    //   u = 0
    //   ff = f' * f
    //   Repeat 1000 times:
    //     e = 0
    //     Loop ↘ along the diagonal of A:
    //       t = f.here - A.left * u.above - A.here * u.here - A.right * u.below
    //       u.here += t / A.here
    //       e += t * t
    //     stop if e <= 4e-5 * ff
    // It passes every test, but A.left and A.right are parts of A, ordinary arrays, so each sweep costs about
    // 2n² = 41,000 cycles: 5,480,723 on the worst test, limit 800,000. It fits only when a part of a sparse matrix
    // multiplies its stored entries alone (about 14 cycles a row). Until then the reference is the same method as
    // whole-array steps: a backward sweep is a backsolve with A, by the supplied stand-in.
    params: [sparseA, V('f'), V('u', 'inout'), ...work('r', 'd')], natives: { backsolve }, tiles: [], disabled: ['/'],
    task: 'Find u from A·u = f on plates made of several metals. The diagonal of A is now different from row to row: 16 inside copper, smaller elsewhere. In every row it is at least the sum of the sizes of the other entries. Division is switched off in your steps. The supplied program backsolve still divides. u may hold old numbers.',
    does: 'Solves A·u = f when each diagonal entry of A is at least the sum of the sizes of the rest of its row.',
    fresh: 'backsolve(A, r, d) solves a triangular system for d: the diagonal of A and the entries right of it, times d, equal r. It ignores the entries left of the diagonal. The job supplies this program in place of yours from TRIANGLE because it multiplies only the nonzero entries, 1,104 cycles a call. Yours reads A by its parts, which are priced as if no entry were zero: 21,169 cycles a call.',
    accept: within('1%'),
    earns: 'Your program is kept as gaussSeidel. No later job calls it.',
    par: { cycles: 1449026, size: 7, error: 0.4 },
    hints: [
      'A fixed fraction of the residual that is safe in copper is too small for the other cells. Correct each cell by its own diagonal entry instead. If the cells are corrected one after another, from the last to the first, each one can use the corrections already found for the cells after it.',
      'Keep the program of RELAX and change its last step. Corrections found from the last cell to the first solve a triangular system: the diagonal of A and the entries right of it, times d, equal the residual r.',
      'Each pass is the residual r, then stop if, then backsolve(A, r, d), then u changes by d. Set u to 0 before the repeat. One pass is a backward sweep of the Gauss–Seidel method.',
    ],
    reference: seidel('1.6e-5'),
    solutions: {
      naive: { sheet: jacobi('u += 0.25 * r'), expect: 'fail', failsOn: 'hot cell, copper centre' },
      intended: { sheet: seidel('1.6e-5'), expect: 'pass' },
      'one smaller step for every cell': { sheet: jacobi('u += 0.0625 * r'), expect: 'fail', failsOn: 'hot cell, copper centre' },
      'conjugate gradients': { sheet: cgOwn('1.6e-5'), expect: 'fail', failsOn: 'hot cell, copper centre' },
      'a fixed threshold': halfRepairs(seidel('1.6e-5'))['a fixed threshold'],
    },
  },
  {
    ...base, ...onPlate(overshoot, 1e-3), routine: 'sor',
    // The reference scales the diagonal by 0.6, the relaxation number ω = 1/0.6 = 1.67. From 0.55 to 0.65 passes.
    // Meant: the program of IN PLACE with  u.here += 1.7 * t / A.here  and  3e-7 * ff (same cost problem; the real
    // backsolve on M = A, a dense copy, takes 693,852 cycles on the worst test, limit 210,000).
    params: [sparseA, V('f'), V('u', 'inout'), M('M', 'scratch'), ...work('r', 'd')], natives: { backsolve }, tiles: [], disabled: ['/'],
    task: 'Find u from A·u = f on the plates of IN PLACE, ten times more accurately and with a lower limit on cycles. In every row the diagonal entry of A is at least the sum of the sizes of the others. Division is switched off in your steps. The supplied program backsolve still divides. u may hold old numbers.',
    does: 'Solves A·u = f when each diagonal entry of A is at least the sum of the sizes of the rest of its row.',
    fresh: 'M is a scratch matrix. M = A copies A into it, and your steps may change the copy. backsolve(M, r, d) solves with the diagonal of M and the entries right of it. It is supplied in place of yours from TRIANGLE because it skips the zeros of M too: 1,104 cycles a call, where yours would cost 21,169.',
    accept: within('0.1%'),
    earns: 'Your program is kept as sor. No later job calls it.',
    par: { cycles: 586704, size: 10, error: 0.378 },
    hints: [
      'In IN PLACE the corrections of later passes keep the same signs and shrink slowly: each one is too small. Make each cell’s correction larger than its own equation asks, before the next cell uses it.',
      'backsolve divides by the diagonal of the matrix it is given, so a smaller diagonal gives larger corrections. Copy A to M and change the diagonal of M in a loop, once, before the repeat. Multiplying d after backsolve fails, because the other cells have already used the smaller corrections.',
      'In a loop over the diagonal of M, multiply M.here by one number between 0.5 and 1. At 1 this is IN PLACE again, and at 0.5 the residual stops shrinking. Try numbers near 0.6. Then run the repeat of IN PLACE with backsolve(M, r, d) and a stop 100 times lower. This is successive over-relaxation (SOR).',
    ],
    loops: ['once', 'repeat', 'diag'], signs: ['+=', '-=', '*='],
    reference: sor('0.6'),
    solutions: {
      naive: { sheet: seidel('1.6e-7'), expect: 'fail', failsOn: 'hot top row, two halves' },
      intended: { sheet: sor('0.6'), expect: 'pass' },
      'diagonal × 0.55': { sheet: sor('0.55'), expect: 'pass' },
      'diagonal × 0.65': { sheet: sor('0.65'), expect: 'pass' },
      'diagonal × 0.77': { sheet: sor('0.77'), expect: 'fail', failsOn: 'hot cell, copper centre' },
      'diagonal × 0.5': { sheet: sor('0.5'), expect: 'fail', failsOn: 'hot top row, two halves' },
      'diagonal × 1.7': { sheet: sor('1.7'), expect: 'fail', failsOn: 'hot top row, two halves' },
      'lengthens the whole correction': { sheet: seidel('1.6e-7', 'u += 1.7 * d'), expect: 'fail', failsOn: 'hot top row, two halves' },
      'conjugate gradients': { sheet: cgOwn('1.6e-7'), expect: 'fail', failsOn: 'hot cell, copper centre' },
      'a fixed threshold': halfRepairs(sor('0.6'))['a fixed threshold'],
    },
  },
  {
    ...base, ...onPlate(downhill, 1e-2), routine: 'steepestDescent',
    // A is sparse so that the tile jacobi, which writes A * u, pays only for its nonzero entries here too
    params: [sparseA, V('f'), V('u', 'inout'), ...work('r', 'w')], tiles: ['jacobi'],
    task: 'Find u from A·u = f on plates whose metals and scale are not given: the diagonal of A may be 200 on one plate and 0.08 on another. A is symmetric positive definite: Aᵀ = A, and xᵀ·A·x is above zero for every column x except zero. u may hold old numbers.',
    does: 'Solves A·u = f for a symmetric positive definite A, to a residual of 1% of the length of f.',
    accept: within('1%'),
    par: { cycles: 2110572, size: 10, error: 0.397 },
    hints: [
      'No fixed multiple of r suits every plate, so work out a new multiple t at each pass. The function E(u) = ½·uᵀ·A·u − fᵀ·u is lowest where A·u = f, and at any u it falls fastest in the direction of the residual r.',
      'Along u + t·r, E is lowest at t = (rᵀ·r) / (rᵀ·A·r). Compute w = A × r once in each pass. It gives t, and it also gives the new residual without a second product, because r changes by −t·w.',
      'Before the repeat: u = 0, r = f − A × u, and fᵀ × f. In each pass: rᵀ × r, stop if, w = A × r, the multiple t, then add t × r to u and take t × w from r. This is steepest descent.',
    ],
    reference: steepest('1.6e-5'),
    solutions: {
      naive: { sheet: [once('jacobi(A, f, u)')], expect: 'fail', failsOn: 'hot cell, scale 50' },
      intended: { sheet: steepest('1.6e-5'), expect: 'pass' },
      'a fixed multiple of r': { sheet: jacobi('u += 0.25 * r'), expect: 'fail', failsOn: 'hot cell, scale 50' },
      'smallest residual each step': { sheet: steepest('1.6e-5', "r' * w / (w' * w)"), expect: 'pass' },
      ...halfRepairs(steepest('1.6e-5')),
    },
  },
  {
    ...base, ...onPlate(twoDirections, 1e-4), routine: null,
    // Shorter, and closer to the idea, with sparse arrays (report, R1) and columns set side by side (R4).
    // D is n × 2, W is n × 2, S is 2 × 2, g and c have 2 entries, and solve is the tile of SMALL PIVOT:
    //   u = 0
    //   ff = f' * f
    //   r = f
    //   p = A * f
    //   Repeat 1000 times:
    //     stop if r' * r <= 9e-10 * ff
    //     D = [r, p]
    //     W = A * D
    //     S = D' * W
    //     g = D' * r
    //     solve(S, g, c)
    //     p = D * c
    //     u += p
    //     r -= W * c
    earns: 'This job gives no tile. CONJUGATE solves the same systems with one product A × p in each pass.',
    params: [sparseA, V('f'), V('u', 'inout'), ...work('r', 'p', 'w', 'q')], tiles: ['steepestDescent'],
    task: 'Find u from A·u = f on plates like those of DOWNHILL, a hundred times more accurately. A is symmetric positive definite, and its scale is not given. u may hold old numbers.',
    does: 'Solves A·u = f for a symmetric positive definite A, to a residual of 0.01% of the length of f.',
    accept: within('0.01%'),
    par: { cycles: 1247594, size: 24, error: 0.417 },
    hints: [
      'Steepest descent looks for the lowest E(u) = ½·uᵀ·A·u − fᵀ·u along r alone. Look for the lowest point over every a·r + b·p instead, where p is the step made in the pass before.',
      'With w = A × r and q = A × p, the best a and b solve (rᵀ·w)·a + (pᵀ·w)·b = rᵀ·r and (pᵀ·w)·a + (pᵀ·q)·b = rᵀ·p. There is no p before the first pass, so make one step of steepest descent before the repeat and keep it as p.',
      'In each pass find the five numbers rᵀ·r, rᵀ·w, pᵀ·w, pᵀ·q and rᵀ·p. Solve the two equations through det = (rᵀ·w)·(pᵀ·q) − (pᵀ·w)². Then p = a × r + b × p, u changes by the new p, and r loses a × w + b × q.',
    ],
    reference: plane,
    solutions: {
      naive: { sheet: [once('steepestDescent(A, f, u)')], expect: 'fail', failsOn: 'hot top row, scale 0.02' },
      'steepest descent to 9e-10': { sheet: steepest('9e-10'), expect: 'fail', failsOn: 'hot top row, scale 0.02' },
      intended: { sheet: plane, expect: 'pass' },
      // the same steps in exact arithmetic, so it cannot be refused here
      'conjugate gradients': { sheet: cgOwn('9e-10'), expect: 'pass' },
      ...halfRepairs(plane),
    },
  },
  {
    ...base, ...withGoal(onPlate(conjugate, 1e-4)), routine: 'conjugateGradient',
    params: [sparseA, V('f'), V('u', 'inout'), N('goal'), ...work('r', 'p', 'w')], tiles: ['steepestDescent'],
    task: 'Find u from A·u = f on plates like those of DOWNHILL, a hundred times more accurately. A is symmetric positive definite, and its scale is not given. Stop when rᵀ·r is at most goal, where r = f − A·u. u may hold old numbers.',
    does: 'Solves A·u = f for a symmetric positive definite A, until r = f − A·u has rᵀ·r ≤ goal.',
    fresh: 'goal is a number given to the program. Each test sets it to 0.0000000009 × fᵀ·f, which stops at a residual of 0.003% of the length of f. A later job that calls this program chooses its own goal.',
    accept: within('0.01%'),
    par: { cycles: 675902, size: 13, error: 0.302 },
    hints: [
      'Steepest descent corrects the same directions again and again. Move along a direction p chosen so that (new p)ᵀ·A·(old p) = 0. Then a step along the new p does not undo what the old one gained.',
      'Keep a residual r and a direction p, and start with p = r. In each pass compute w = A × p once. Move u by t × p with t = (rᵀ·r) / (pᵀ·w), and take t × w from r. The next p is the new r plus a multiple of the old p.',
      'That multiple is rᵀ × r after the change of r, divided by rᵀ × r before it. Keep the old value in a number until p has been changed, then replace it by the new one. Test it against goal with stop if at the top of the repeat. This is the conjugate gradient method.',
    ],
    reference: cgA(),
    solutions: {
      intended: { sheet: cgA(), expect: 'pass' },
      // DOWNHILL's tile runs out of cycles even at its own 1%, so steepest descent to the goal does too
      naive: { sheet: [once('steepestDescent(A, f, u)')], expect: 'fail', failsOn: 'hot top row, scale 0.02' },
      'steepest descent to the goal': { sheet: steepestA(), expect: 'fail', failsOn: 'hot top row, scale 0.02' },
      'two directions, two products a pass': { sheet: plane, expect: 'fail', failsOn: 'hot top row, scale 0.02' },
      'trusts the old u': { sheet: noReset(cgA()), expect: 'fail', failsOn: FAINT },
      'a fixed threshold': { sheet: cgA('9e-10'), expect: 'fail', failsOn: FAINT },
    },
  },
  {
    ...base, ...onPlate(precondition, 1e-4), routine: 'pcg',
    // The reference divides r by d entry by entry, a loop inside the repeat (it used to be a supplied backsolve on
    // a diagonal M). The report's shorter program changes the units and calls the tile (M is n × n; c, g, v are
    // columns), but does not fit yet: M = A is a dense copy, so each product inside the tile costs 287 cycles a
    // row, 41,328 in all, and five of them pass the limit of 170,000. It needs a copy that keeps A's pattern.
    //   M = A
    //   Loop over the rows of M:     c.here = sqrt(d.here),  M.here = M.here / c.here,  g.here = f.here / c.here
    //   Loop over the columns of M:  M.here = M.here / c.here
    //   conjugateGradient(M, g, v, 9e-10 * (g' * g))
    //   Loop over the entries of u:  u.here = v.here / c.here
    params: [sparseA, V('f'), V('d'), V('u', 'inout'), ...work('r', 'p', 'w', 'z')], tiles: ['conjugateGradient'], nesting: true,
    task: 'Find u from A·u = f when every cell has its own unit: row k and column k of A are both multiplied by the unit of cell k, a number from 0.001 to 1000. A is symmetric positive definite, and d is its diagonal. u may hold old numbers.',
    does: 'Solves A·u = f for a symmetric positive definite A with diagonal d, whatever the units of the cells.',
    fresh: 'A repeat may hold a loop here. One step cannot divide a column by another entry by entry, but a loop over the entries can.',
    accept: 'the residual f − A·u has a length of at most 0.01% of the length of f, after entry k of both is divided by the square root of entry k of d.',
    earns: 'Your program is kept as pcg. No later job calls it.',
    par: { cycles: 764416, size: 18, error: 0.313 },
    hints: [
      'conjugateGradient needs too many passes when the diagonal of A has large and small entries. Dividing row k and column k of A by the square root of entry k of d would make every diagonal entry 1. Dividing each entry of the residual by its entry of d does the same work and leaves A alone.',
      'Start from your program for CONJUGATE and add a column z, equal to r divided by d entry by entry. Fill z in a loop before the repeat, and again inside it after r changes. Build the directions from z, and use rᵀ × z wherever rᵀ × r stood.',
      'Start with p = z. In each pass t = (rᵀ × z) / (pᵀ × w), and the next p is z plus a multiple of the old p: the new rᵀ × z divided by the old one. Measure the stop by rᵀ × z too, against fᵀ × z from the first z, where u is 0 and r is f. This is the preconditioned conjugate gradient method.',
    ],
    words: { off: 'the residual, each entry divided by √d, has length', of: 'of the length of f divided in the same way' },
    loops: ['once', 'repeat', 'diag', 'entries'], funcs: ['sqrt'],
    reference: pcg(),
    solutions: {
      naive: { sheet: [once("conjugateGradient(A, f, u, 9e-10 * (f' * f))")], expect: 'fail', failsOn: 'units grow by column' },
      intended: { sheet: pcg(), expect: 'pass' },
      'measured against |f|': { sheet: pcg({ from: "f' * f" }), expect: 'fail', failsOn: 'one cell in large units' },
      'stops on the plain residual': { sheet: pcg({ stop: "r' * r <= 9e-10 * (f' * f)" }), expect: 'fail', failsOn: 'one cell in large units' },
      ...halfRepairs(pcg()),
    },
  },
];
