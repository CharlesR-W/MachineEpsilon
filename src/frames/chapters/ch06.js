// Chapter 6: iterative methods on a 12 × 12 plate (n = 144 unknowns). The job format is described in ../kit.js.
//
// A is a real 144 × 144 array here, with at most 5 nonzero entries a row, and in every job it is sparse
// (M(..., { sparse: true })): the program writes A * u, which costs the game's 9 cycles a row (no supplied apply).
// IN PLACE and OVERSHOOT still meet A's triangle through a supplied backsolve that charges for its nonzero
// entries only. TRIANGLE's own backsolve works on the sparse A, but reads it by parts (U.right * x.below), and a
// part of a sparse matrix is an ordinary array: 21,169 cycles a sweep against the stand-in’s 1,104,
// which puts IN PLACE's worst test at 2,813,140 cycles (limit 800,000) and OVERSHOOT's at 693,852 (limit 210,000).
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
const seidel = (eps) => [
  once('u = 0', "ff = f' * f"),
  repeat(1000, 'r = f - A * u', `stop if r' * r <= ${eps} * ff`, 'backsolve(A, r, d)', 'u += d'),
];
const sor = (omega, eps = '1.6e-7') => [
  once('u = 0', "ff = f' * f", 'M = A'),
  loop('M', 'diag', [`M.here /= ${omega}`]),
  repeat(1000, 'r = f - A * u', `stop if r' * r <= ${eps} * ff`, 'backsolve(M, r, d)', 'u += d'),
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
const base = { words: WORDS, funcs: [], parts: [], loops: ['once', 'repeat'], signs: ['+=', '-='] };

export const jobs = [
  {
    ...base, ...onPlate(relax, 1e-2), routine: 'jacobi',
    params: [sparseA, V('f'), V('u', 'inout'), ...work('r')], tiles: [],
    task: 'Solve A·u = f. Every diagonal entry of A is 4.',
    does: 'Solves A·u = f when every diagonal entry of A is 4.',
    fresh: 'A is sparse: A * u multiplies only its nonzero entries, 9 cycles a row. stop if ends the block.',
    accept: 'the residual f − A·u is at most 1% of the length of f.',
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
    params: [sparseA, V('f'), V('u', 'inout'), ...work('r', 'd')], natives: { backsolve }, tiles: [],
    task: 'Solve A·u = f on plates of mixed metals: the diagonal of A changes from row to row.',
    does: 'Solves A·u = f when each diagonal entry of A is at least the rest of its row together.',
    fresh: 'nothing.',
    accept: 'the residual f − A·u is at most 1% of the length of f.',
    reference: seidel('1.6e-5'),
    solutions: {
      naive: { sheet: jacobi('u += 0.25 * r'), expect: 'fail', failsOn: 'hot cell, copper centre' },
      'a fixed threshold': halfRepairs(seidel('1.6e-5'))['a fixed threshold'],
    },
  },
  {
    ...base, ...onPlate(overshoot, 1e-3), routine: 'sor',
    // Meant: the program of IN PLACE with  u.here += 1.7 * t / A.here  and  3e-7 * ff (same cost problem; the real
    // backsolve on M = A, a dense copy, takes 693,852 cycles on the worst test, limit 210,000).
    params: [sparseA, V('f'), V('u', 'inout'), M('M', 'scratch'), ...work('r', 'd')], natives: { backsolve }, tiles: [],
    task: 'Solve A·u = f on the same plates, ten times more accurately, in fewer cycles.',
    does: 'Solves A·u = f when each diagonal entry of A is at least the rest of its row together.',
    fresh: 'nothing.',
    accept: 'the residual f − A·u is at most 0.1% of the length of f.',
    loops: ['once', 'repeat', 'diag'], signs: ['+=', '-=', '/=', '*='],
    reference: sor('1.7'),
    solutions: {
      naive: { sheet: seidel('1.6e-7'), expect: 'fail', failsOn: 'hot top row, two halves' },
      'omega 1.6': { sheet: sor('1.6'), expect: 'pass' },
      'omega 1.8': { sheet: sor('1.8'), expect: 'pass' },
      'omega 1.3': { sheet: sor('1.3'), expect: 'fail', failsOn: 'hot cell, copper centre' },
      'omega 2': { sheet: sor('2'), expect: 'fail', failsOn: 'hot top row, two halves' },
      'a fixed threshold': halfRepairs(sor('1.7'))['a fixed threshold'],
    },
  },
  {
    ...base, ...onPlate(downhill, 1e-2), routine: 'steepestDescent',
    // A is sparse so that the tile jacobi, which writes A * u, pays only for its nonzero entries here too
    params: [sparseA, V('f'), V('u', 'inout'), ...work('r', 'w')], tiles: ['jacobi'],
    task: 'Solve A·u = f on plates of unknown material and scale. A is symmetric positive definite.',
    does: 'Solves A·u = f for a symmetric positive definite A.',
    fresh: 'nothing.',
    accept: 'the residual f − A·u is at most 1% of the length of f.',
    reference: steepest('1.6e-5'),
    solutions: {
      naive: { sheet: [once('jacobi(A, f, u)')], expect: 'fail', failsOn: 'hot cell, scale 50' },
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
    earns: 'Nothing new is earned: CONJUGATE does the same work with one product a step.',
    params: [sparseA, V('f'), V('u', 'inout'), ...work('r', 'p', 'w', 'q')], tiles: ['steepestDescent'],
    task: 'Solve A·u = f on plates of the same kind, a hundred times more accurately.',
    does: 'Solves A·u = f for a symmetric positive definite A.',
    fresh: 'nothing.',
    accept: 'the residual f − A·u is at most 0.01% of the length of f.',
    reference: plane,
    solutions: {
      naive: { sheet: [once('steepestDescent(A, f, u)')], expect: 'fail', failsOn: 'hot top row, scale 0.02' },
      'steepest descent to 9e-10': { sheet: steepest('9e-10'), expect: 'fail', failsOn: 'hot top row, scale 0.02' },
      ...halfRepairs(plane),
    },
  },
  {
    ...base, ...withGoal(onPlate(conjugate, 1e-4)), routine: 'conjugateGradient',
    params: [sparseA, V('f'), V('u', 'inout'), N('goal'), ...work('r', 'p', 'w')], tiles: ['steepestDescent'],
    task: 'Solve A·u = f as accurately, with one scratch column fewer and in fewer cycles.',
    does: 'Solves A·u = f for a symmetric positive definite A, until the residual r = f − A·u has r\'r ≤ goal.',
    fresh: 'goal: stop once r\'r is at most goal (each test gives 9e-10 · f\'f). A is sparse: A * u multiplies only its nonzero entries, 9 cycles a row.',
    accept: 'the residual f − A·u is at most 0.01% of the length of f.',
    reference: cgA(),
    solutions: {
      // DOWNHILL's tile runs out of cycles even at its own 1%, so steepest descent to the goal does too
      naive: { sheet: [once('steepestDescent(A, f, u)')], expect: 'fail', failsOn: 'hot top row, scale 0.02' },
      'steepest descent to the goal': { sheet: steepestA(), expect: 'fail', failsOn: 'hot top row, scale 0.02' },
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
    task: 'Solve A·u = f where each cell’s row and column of A are in that cell’s own units. d is the diagonal of A.',
    does: 'Solves A·u = f for a symmetric positive definite A with diagonal d, whatever its units.',
    fresh: 'nothing.',
    accept: 'with entry k divided by the square root of d(k), the residual f − A·u is at most 0.01% of the length of f.',
    words: { off: 'the residual, each entry divided by √d, has length', of: 'of the length of f divided in the same way' },
    loops: ['once', 'repeat', 'diag', 'entries'], funcs: ['sqrt'],
    reference: pcg(),
    solutions: {
      naive: { sheet: [once("conjugateGradient(A, f, u, 9e-10 * (f' * f))")], expect: 'fail', failsOn: 'units grow by column' },
      'measured against |f|': { sheet: pcg({ from: "f' * f" }), expect: 'fail', failsOn: 'one cell in large units' },
      'stops on the plain residual': { sheet: pcg({ stop: "r' * r <= 9e-10 * (f' * f)" }), expect: 'fail', failsOn: 'one cell in large units' },
      ...halfRepairs(pcg()),
    },
  },
];
