// Chapter 8: Krylov methods. The job format is described in ../kit.js.
import * as fp from '../../engine/fp.js';
import {
  span, bestInSpan, threeVectors, copies, claimedAndTrue, oneWayFlow, shortMemory, manyShifts, operatorOf,
} from '../../jobs/ch08-subspaces.js';
import { verdict } from '../../jobs/util.js';
import { M, V, N, loop, once, repeat, fromGame, written } from '../kit.js';

// ---------- the operator ----------
// Every job reaches A only through apply(x, y), and A belongs to the test. Today a supplied program is not
// told which test is running, so the tests made by withApply open their operator when their inputs are read
// (loadDeck reads them at the start of each run). To be replaced by whatever the judge offers.
let open = null; // { test, native, cap, calls }
/** The game job's own apply (same rounding, same cost), as a supplied program with a cap on its calls. */
const apply = {
  params: [V('x'), V('y', 'out')],
  does: 'Puts A·x in y.',
  native({ arrays: { x, y } }, { P }) {
    if (!open) throw new Error('no test is open');
    if (++open.calls > open.cap) throw new Error(`this test allows ${open.cap} calls`);
    const vec = (a) => ({
      length: a.r, get: (i) => fp.toNumber(a.d[i][0]), shadow: (i) => fp.toNumber(a.d[i][0]),
      set: (i, v) => { a.d[i][0] = fp.fromValue(v, P); },
    });
    const io = { name: 'apply', p: P, test: open.test, args: { x: vec(x), y: vec(y) }, overlaps: () => false, fault(m) { throw new Error(m); } };
    const cycles = open.native.cost(io);
    open.native.run(io);
    return cycles;
  },
};
/**
 * fromGame for a job with an operator: its tests carry the operator, a cap on calls of apply (the test's own
 * calls.apply, else the job's limit) and a cap on cycles (the test's own cycleCap, else the job's limit).
 * edit(test): changes to { dims, inputs }. maxCost: where Frames needs a limit other than the game's.
 */
function withApply(src, tol, edit = () => ({}), maxCost = src.limits.cyclesPerTest) {
  const job = fromGame(src, tol), make = job.tests;
  return {
    ...job,
    tests: () => make().map((t) => {
      const e = edit(t), test = { ...t, dims: { ...t.dims, ...e.dims } }, inputs = { ...t.inputs, ...e.inputs };
      const cap = t.calls?.apply ?? src.limits.calls?.apply ?? Infinity;
      Object.defineProperty(test, 'inputs', { enumerable: true, get() { open = { test: t, native: src.natives.apply, cap, calls: 0 }; return inputs; } });
      return test;
    }),
    // A limit that differs from test to test: compared as a number while a test runs.
    maxCost: maxCost ?? { valueOf: () => open?.test.cycleCap ?? Infinity, toString() { return String(this.valueOf()); } },
  };
}

// ---------- stand-ins for tiles other chapters will earn ----------
/** A supplied program written in Frames (kit.js written). */
const standIn = written;
/** 5.1 DOMINANT */
const dominant = standIn([M('A'), V('v', 'scratch'), V('w', 'scratch'), N('lam', 'out')],
  'The eigenvalue of A of largest size, by power iteration.', [
    once('v = 0', 'first(v) = 1'),
    repeat(200, 'w = A * v', "lam = v' * w", 'v = w - lam * v', 'r = norm(v)', 'v = w / norm(w)', 'stop if r <= 0.00001 * abs(lam)'),
  ]);
/** 6.6 CONJUGATE, with the target as a parameter */
const cg = standIn(
  [V('f'), V('u', 'out'), N('goal'), V('r', 'scratch'), V('p', 'scratch'), V('w', 'scratch')],
  "Solves A·u = f by conjugate gradients, until its running r has r'r ≤ goal.", [
    once('u = 0', 'r = f', 'p = r', "rr = r' * r"),
    repeat(1000, 'stop if rr <= goal', 'apply(p, w)', "a = rr / (p' * w)", 'u += a * p', 'r -= a * w', "rn = r' * r", 'p = r + (rn / rr) * p', 'rr = rn'),
  ]);

/** 2.x BAND for a symmetric matrix with diagonal d and off-diagonal e (its last entry unused) */
const tridiagonalSolve = standIn([V('d', 'inout'), V('e'), V('b', 'inout'), V('x', 'out')],
  'Solves T·x = b, T with d on its diagonal and e beside it. Overwrites d and b.', [
    loop('d', 'rows', ['t = e.here / d.here', 'first(d.below) -= t * e.here', 'first(b.below) -= t * b.here'], 'fwd', 'butLast'),
    loop('d', 'rows', ['x.here = b.here / d.here']),
    loop('d', 'rows', ['x.here -= e.here * first(x.below) / d.here'], 'back', 'butLast'),
  ]);
/** CONJUGATE for A + s·I */
const shiftedCg = standIn(
  [V('f'), N('s'), V('u', 'out'), N('goal'), V('r', 'scratch'), V('p', 'scratch'), V('w', 'scratch')],
  'Solves (A + s·I)·u = f by conjugate gradients.', [
    once('u = 0', 'r = f', 'p = r', "a = r' * r"),
    repeat(1000, 'stop if a <= goal', 'apply(p, w)', 'w += s * p', "t = a / (p' * w)", 'u += t * p', 'r -= t * w', "g = r' * r", 'p = r + (g / a) * p', 'a = g'),
  ]);

/**
 * SPAN's check: the game's, then H against A·Q = Q·H (the larger error is reported). For each column j < m:
 * H[0..j, j] = Qᵀ·A·q_j and |H[j+1, j]| = the length of the part of A·q_j outside columns 0 to j, each within
 * 10⁻⁴·|A·q_j|, the game's allowance for the recurrence.
 */
function spanCheck(test, mem, info) {
  const c = span.check(test, mem, info);
  if (c.ok === false || !(c.error >= 0)) return c;
  const { A } = operatorOf(test), Q = mem.Q, H = mem.H, m = mem.m;
  let worst = 0, at = 0;
  for (let j = 0; j < m; j++) {
    const q = Q.map((row) => row[j]), y = A.map((row) => row.reduce((s, a, i) => s + a * q[i], 0));
    const h = Array.from({ length: j + 1 }, (_, i) => Q.reduce((s, row, l) => s + row[i] * y[l], 0));
    const rest = y.map((v, l) => h.reduce((s, x, i) => s - x * Q[l][i], v));
    const off = Math.max(...h.map((x, i) => Math.abs(H[i][j] - x)), Math.abs(Math.abs(H[j + 1][j]) - Math.hypot(...rest)));
    const e = off === 0 ? 0 : off / Math.hypot(...y);
    if (!(e <= worst)) { worst = e; at = j; }
  }
  const h = verdict(worst, 1e-4, 'H', `H against A·Q, worst at column ${at + 1}`);
  return h.error === undefined || h.error > c.error ? h : c;
}

const ones = (n, x) => new Array(n).fill(x);
const block = (r, c, x) => Array.from({ length: r }, () => ones(c, x));
/** Old numbers for scratch arrays the game's tests do not have: { name: [rows, cols?] }. */
const old = (sizes) => Object.fromEntries(Object.entries(sizes).map(([name, [r, c]]) => [name, c ? block(r, c, 9) : ones(r, 9)]));
// SPAN judged the game's way, A hidden: each A * column is a call of the game's apply, k calls a test.
// Where the game preloads 9s (Q, v, w on 'old numbers in Q'), H gets them too (v and w are not memory here).
const spanBase = fromGame(span, 1, { full: true });
const spanJob = {
  ...spanBase, check: spanCheck,
  tests: () => spanBase.tests().map((t) => ({ ...t, calls: { apply: t.dims.k }, ...(t.inputs.Q ? { inputs: { ...t.inputs, H: block(t.dims.k + 1, t.dims.k, 9) } } : {}) })),
};
const fails = (failsOn, ...sheet) => ({ sheet, expect: 'fail', failsOn });
const passes = (...sheet) => ({ sheet, expect: 'pass' });

// ---------- programs used more than once ----------
const twice = (order) => [order, order];
/**
 * SPAN with its cleaning passes and its stop as parameters. Column j is w / s; w = A·q_j is then cleaned
 * of columns 0 to j, what it lost gathered in H's column j, and its length s goes below the diagonal.
 */
const spanBy = (passesMade, stop = 'stop if s <= 0.001 * a') => [
  once('H = 0', 'w = b', 's = norm(b)', 'm = 0'),
  loop('Q', 'cols', [
    'Q.here = w / s', 'w = A * Q.here', 'a = norm(w)', ...passesMade.flat(),
    's = norm(w)', 'first(H.below) = s', 'm += 1', ...(stop ? [stop] : []),
  ]),
];
const clean = ["d = Q.hereLeft' * w", 'w -= Q.hereLeft * d', 'H.hereUp += d'];

/**
 * The chapter's old arnoldi, W = A·Q in place of H, for BEST IN SPAN and COPIES until the next wave
 * rewrites them on SPAN's arnoldi(A, b, Q, H) and removes this.
 */
const cleanW = "w -= Q.left * (Q.left' * w)";
const arnoldiW = standIn([V('b'), M('Q', 'out', ['n', 'k']), M('W', 'out', ['n', 'k']), N('m', 'out'), V('w', 'scratch')],
  'Perpendicular columns Q of length one spanning b, A·b, A²·b, …, with W = A·Q; m counts them.', [
    once('w = b', 'a = norm(b)', 'm = 0'),
    loop('Q', 'cols', [cleanW, cleanW, 's = norm(w)', 'stop if s <= 0.001 * a', 'Q.here = w / s', 'm += 1', 'apply(Q.here, W.here)', 'w = W.here', 'a = norm(w)']),
  ]);

/** The largest eigenvalue of S by power iteration from (1, 1, …, 1); y and z have one entry per column. */
const largest = [
  once('y = 1', 'y /= norm(y)'),
  repeat(100, 'z = S * y', "lam = y' * z", 'y = z / norm(z)'),
];
/** Power iteration on A itself with every call allowed. */
const powerOnA = [
  once('w = b'),
  loop('Q', 'cols', ['Q.here = w / norm(w)', 'apply(Q.here, w)', "lam = Q.here' * w"]),
];

/** Three-term Lanczos; extra: lines run on w after the two subtractions. */
const lanczosBy = (extra = [], keep = []) => [
  once('v = b / norm(b)', 'u = 0', 's = 0'),
  loop('d', 'rows', [
    ...keep, 'apply(v, w)', 'w -= s * u', "d.here = v' * w", 'w -= d.here * v', ...extra,
    's = norm(w)', 'e.here = s', 'u = v', 'v = w / s',
  ]),
];

/** GCR: each new direction starts as r; its image is made perpendicular to the earlier images. */
const gcrBy = (target) => [
  once('u = 0', 'r = f', 'goal = ' + target),
  loop('Q', 'cols', [
    'stop if norm(r) <= goal',
    'Q.here = r', 'apply(Q.here, W.here)',
    "h.above = W.left' * W.here", 'W.here -= W.left * h.above', 'Q.here -= Q.left * h.above',
    't = norm(W.here)', 'W.here /= t', 'Q.here /= t',
    "a = W.here' * r", 'u += a * Q.here', 'r -= a * W.here',
  ]),
];

export const jobs = [
  // ---------- 8.1 ----------
  {
    ...spanJob, routine: 'arnoldi',
    params: [M('A', 'in', ['n', 'n'], null, { hidden: true }), V('b'), M('Q', 'out', ['n', 'k']), M('H', 'out', ['k+1', 'k']), N('m', 'out')],
    task: 'Fill Q with perpendicular columns of length one: the first j span b, A·b, …, Aʲ⁻¹·b. Fill H so that A·Q = Q·H on the columns made. Stop where nothing new is left; m counts the columns.',
    does: 'Perpendicular columns Q of length one spanning b, A·b, A²·b, …, with A·Q = Q·H (H one row taller than wide); m counts them.',
    fresh: 'A is hidden: A * Q.here is all it allows, one call of the job\'s apply each, k calls a test.',
    accept: 'the rule of the game job, and each column j < m of H within 0.01% of |A·Q[:, j]|: Qᵀ·A·Q[:, j] down to the diagonal, and below it the length of the rest of A·Q[:, j]',
    loops: ['once', 'cols'], signs: ['-=', '+=', '/=', 'stop if'], parts: ['Q.hereLeft', 'H.hereUp'],
    reference: spanBy(twice(clean)),
    solutions: {
      intended: passes(...spanBy(twice(clean))),
      // Powers of A first, made perpendicular afterwards. Its k calls are spent on the powers, so H is
      // left 0: it fails H on every test, and the game's own check from bridge, k = 8 on.
      naive: fails('bridge, k = 10 (40)', once('H = 0', 'w = b', 'm = 0'),
        loop('Q', 'cols', ['Q.here = w / norm(w)', 'm += 1', 'w = A * Q.here']),
        loop('Q', 'cols', [...twice("Q.here -= Q.left * (Q.left' * Q.here)"), 'Q.here /= norm(Q.here)'])),
      onePass: fails('low bulk', ...spanBy([clean])),
      noStop: fails('no new direction', ...spanBy(twice(clean), '')),
      stopAtZero: fails('three notes', ...spanBy(twice(clean), 'stop if s <= 0')),
    },
  },
  // ---------- 8.2 ----------
  {
    ...withApply(bestInSpan, 1e-5, ({ dims: { n, k } }) => ({ inputs: old({ W: [n, k], y: [k], z: [k] }) })),
    routine: null, natives: { apply, dominant, arnoldiW },
    params: [V('b'), M('Q', 'out', ['n', 'k']), M('S', 'out', ['k', 'k']), N('lam', 'out'),
      M('W', 'scratch', ['n', 'k']), V('y', 'scratch', ['k']), V('z', 'scratch', ['k']), V('w', 'scratch')],
    task: 'With k calls of apply, find the largest eigenvalue of A as well as they allow.',
    loops: ['once', 'cols', 'diag', 'repeat'], signs: ['-=', '+=', '/=', 'stop if'],
    reference: [once('m = arnoldiW(b, Q, W, w)', "S = Q' * W"), ...largest],
    solutions: {
      byHand: passes(once('w = b', 'S = 0'),
        loop('Q', 'cols', [
          'Q.here = w / norm(w)', 'apply(Q.here, w)',
          ...twice(null).flatMap(() => ["y.hereUp = Q.hereLeft' * w", 'S.hereUp += y.hereUp', 'w -= Q.hereLeft * y.hereUp']),
          "S.left = S.above'",
        ]), ...largest),
      withDominant: passes(once('m = arnoldiW(b, Q, W, w)', "S = Q' * W", 'lam = dominant(S, y, z)')),
      naive: fails('in the plane', ...powerOnA),
      applyAgain: fails('in the plane', once('m = arnoldiW(b, Q, W, w)'),
        loop('Q', 'cols', ['apply(Q.here, W.here)']), once("S = Q' * W"), ...largest),
      onePass: fails('clear leader', once('w = b', 'S = 0'),
        loop('Q', 'cols', [
          'Q.here = w / norm(w)', 'apply(Q.here, w)',
          "S.hereUp = Q.hereLeft' * w", 'w -= Q.hereLeft * S.hereUp', "S.left = S.above'",
        ]), ...largest),
    },
  },
  // ---------- 8.3 ----------
  {
    ...withApply(threeVectors, 1e-3, ({ dims: { k }, inputs }) => ({ inputs: { e: [...(inputs?.e ?? ones(k - 1, 0)), 9].slice(0, k) } })),
    routine: 'lanczos', natives: { apply },
    params: [V('b'), V('d', 'out', ['k']), V('e', 'out', ['k']), V('u', 'scratch'), V('v', 'scratch'), V('w', 'scratch')],
    task: 'Find the k-by-k tridiagonal matrix of A on the span of b, A·b, …: d is its diagonal, e the entries beside it.',
    does: 'The tridiagonal matrix (d, e) of A on the span of b, A·b, …, from three vectors.',
    loops: ['once', 'rows', 'entries'], signs: ['-=', '+=', '/='],
    reference: lanczosBy(),
    solutions: {
      dBeforeStepBack: passes(once('v = b / norm(b)', 'u = 0', 's = 0'),
        loop('d', 'rows', ['apply(v, w)', "d.here = v' * w", 'w -= d.here * v', 'w -= s * u', 's = norm(w)', 'e.here = s', 'u = v', 'v = w / s'])),
      naive: fails('three 47', once('v = b / norm(b)', 'd = 0', 'e = 0'),
        loop('d', 'rows', ['apply(v, w)', "a = v' * w", 'v = w / norm(w)']), once('first(d) = a')),
    },
  },
  // ---------- 8.4 ----------
  {
    ...withApply(copies, 1e-3, ({ dims: { n, k }, inputs }) => ({ inputs: { ...old({ W: [n, k], u: [n], v: [n], y: [k] }), e: [...(inputs?.e ?? ones(k - 1, 0)), 9].slice(0, k) } }), 1100000),
    routine: null, natives: { apply, arnoldiW },
    params: [V('b'), V('d', 'out', ['k']), V('e', 'out', ['k']), M('Q', 'scratch', ['n', 'k']), M('W', 'scratch', ['n', 'k']),
      V('y', 'scratch', ['k']), V('u', 'scratch'), V('v', 'scratch'), V('w', 'scratch')],
    task: 'As in THREE VECTORS, but each eigenvalue of A may appear once only.',
    loops: ['once', 'rows', 'cols', 'entries'], signs: ['-=', '+=', '/='], ranges: true, parts: ['Q.hereLeft'],
    reference: lanczosBy(["w -= Q.hereLeft * (Q.hereLeft' * w)"], ['Q.here = v']),
    solutions: {
      composed: passes(once('m = arnoldiW(b, Q, W, w)'),
        loop('Q', 'cols', ["y.hereDown = Q.hereRight' * W.here", 'd.here = y.here', 'e.here = first(y.below)'], 'fwd', 'butLast'),
        loop('Q', 'cols', ["d.here = Q.here' * W.here"])),
      twice: passes(...lanczosBy(twice("w -= Q.hereLeft * (Q.hereLeft' * w)"), ['Q.here = v'])),
      naive: fails('copies 1', once('lanczos(b, d, e, u, v, w)')),
    },
  },
  // ---------- 8.5 ----------
  {
    ...withApply(claimedAndTrue, 1e-5, ({ dims: { n } }) => ({ inputs: old({ d: [n], s: [n] }) })),
    routine: null, natives: { apply, cg },
    params: [V('f'), V('u', 'out'), V('d', 'scratch'), V('r', 'scratch'), V('s', 'scratch'), V('p', 'scratch'), V('w', 'scratch')],
    task: 'Solve A·u = f to within 0.001%.',
    loops: ['once', 'repeat'], signs: ['-=', '+=', 'stop if'],
    reference: [
      once('u = 0'),
      repeat(20, 'apply(u, w)', 'r = f - w', "stop if r' * r <= 0.000000000016 * (f' * f)", "cg(r, d, 0.0000001 * (r' * r), s, p, w)", 'u += d'),
    ],
    solutions: {
      naive: fails('strips 1/10000, rivet', once("cg(f, u, 0.000000000016 * (f' * f), s, p, w)")),
      // The target of every inner run set from f.
      fixedGoal: passes(once('u = 0'),
        repeat(20, 'apply(u, w)', 'r = f - w', "stop if r' * r <= 0.000000000016 * (f' * f)", "cg(r, d, 0.000000000005 * (f' * f), s, p, w)", 'u += d')),
      aimLower: fails('strips 1/10000, rivet', once("cg(f, u, 0.0000000000000016 * (f' * f), s, p, w)")),
      measureEveryStep: fails('strips 1/10000, rivet',
        once('u = 0', 'r = f', 'p = r', "a = r' * r", "g = 0.000000000016 * (f' * f)"),
        repeat(1000, 'stop if a <= g', 'apply(p, w)', "u += a / (p' * w) * p", 'apply(u, w)', 'r = f - w', "c = r' * r", 'p = r + (c / a) * p', 'a = c')),
    },
  },
  // ---------- 8.6 ----------
  // GMRES from tiles, size 6. It runs today with k = 64, 68 or 72 columns if the job also lends b, v [n] and
  // y, t [k], and the limit is 5,000,000 cycles (3,799,577 to 4,714,293 a test; worst error 0.45, 0.11, 0.084).
  // With temporary arrays (request R1) it needs no lent arrays:
  //   m = arnoldi(f, Q, W)                   W = A·Q, so f − A·(Q·y) = f − W·y
  //   b = f;  qr(W, t, b)                    the shortest f − W·y: least squares
  //   for each diagonal entry of W, backwards:  y.here = (b.here − W.right·y.below) / W.here
  //   u = Q·y
  {
    ...withApply(oneWayFlow, 1e-4, ({ dims: { n } }) => ({ dims: { k: 100 }, inputs: old({ Q: [n, 100], W: [n, 100], h: [100], r: [n] }) })),
    routine: 'gcr', natives: { apply },
    params: [V('f'), V('u', 'out'), M('Q', 'scratch', ['n', 'k']), M('W', 'scratch', ['n', 'k']), V('h', 'scratch', ['k']), V('r', 'scratch')],
    task: 'Solve A·u = f to within 0.01%. A is not symmetric.',
    does: 'Solves A·u = f for any A by GCR, keeping one direction per column of Q.',
    loops: ['once', 'cols', 'repeat'], signs: ['-=', '+=', '/=', 'stop if'],
    reference: gcrBy('0.00004 * norm(f)'),
    solutions: {
      // Conjugate gradients. h holds 1 in the previous position, so Q.left * h.above is the previous direction.
      naive: fails('stream 3, edge', once('u = 0', 'r = f', 'h = 0', "a = r' * r", 'c = 0'),
        loop('Q', 'cols', [
          'stop if norm(r) <= 0.00004 * norm(f)',
          'Q.here = r + c * (Q.left * h.above)', 'h.above = 0', 'h.here = 1', 'apply(Q.here, W.here)',
          "t = a / (Q.here' * W.here)", 'u += t * Q.here', 'r -= t * W.here', "g = r' * r", 'c = g / a', 'a = g',
        ])),
      alongR: fails('eddy 4, rivet', once('u = 0', 'r = f'),
        loop('Q', 'cols', ['stop if norm(r) <= 0.00004 * norm(f)', 'Q.here = r', 'apply(Q.here, W.here)', "t = (W.here' * r) / (W.here' * W.here)", 'u += t * Q.here', 'r -= t * W.here'])),
    },
  },
  // ---------- 8.7 ----------
  {
    ...withApply(shortMemory, 1e-4, ({ dims: { n } }) => ({ dims: { k: 5 }, inputs: old({ Q: [n, 5], W: [n, 5], h: [5], d: [n], r: [n], s: [n], w: [n] }) })),
    routine: null, natives: { apply },
    params: [V('f'), V('u', 'out'), M('Q', 'scratch', ['n', 'k']), M('W', 'scratch', ['n', 'k']), V('h', 'scratch', ['k']),
      V('d', 'scratch'), V('r', 'scratch'), V('s', 'scratch'), V('w', 'scratch')],
    task: 'As in ONE-WAY FLOW, with room for five directions.',
    loops: ['once', 'cols', 'repeat'], signs: ['-=', '+=', '/=', 'stop if'],
    reference: [once('u = 0'),
      repeat(60, 'apply(u, w)', 'r = f - w', 'stop if norm(r) <= 0.00004 * norm(f)', 'gcr(r, d, Q, W, h, s)', 'u += d')],
    solutions: {
      naive: fails('eddy 2, rivet', once('u = 0', 'r = f'),
        repeat(199, 'stop if norm(r) <= 0.00004 * norm(f)', 'apply(r, w)', "t = (w' * r) / (w' * w)", 'u += t * r', 'r -= t * w')),
    },
  },
  // ---------- 8.8 ----------
  {
    ...withApply(manyShifts, 1e-4, ({ dims: { n } }) => ({ dims: { k: 65, j: 6 }, inputs: old({ Q: [n, 65], d: [65], e: [65], g: [65], p: [65], y: [65], u: [n], v: [n], w: [n] }) })),
    routine: null, natives: { apply, tridiagonalSolve, shiftedCg },
    params: [V('f'), V('s', 'in', ['j']), M('U', 'out', ['n', 'j']), M('Q', 'scratch', ['n', 'k']),
      ...['d', 'e', 'g', 'p', 'y'].map((x) => V(x, 'scratch', ['k'])), V('u', 'scratch'), V('v', 'scratch'), V('w', 'scratch')],
    loops: ['once', 'cols', 'rows', 'repeat'], signs: ['-=', '+=', '/=', 'stop if'],
    task: 'Column j of U must solve (A + s·I)·u = f for entry j of s, to within 0.01%.',
    reference: [
      once('t = norm(f)', 'v = f / t', 'u = 0', 'c = 0'),
      loop('Q', 'cols', ['Q.here = v', 'apply(v, w)', 'w -= c * u', "d.here = v' * w", 'w -= d.here * v', 'c = norm(w)', 'e.here = c', 'u = v', 'v = w / c']),
      loop('U', 'cols', ['p = 1', 'p = d + s.here * p', 'g = 0', 'first(g) = t', 'tridiagonalSolve(p, e, g, y)', 'U.here = Q * y']),
    ],
    solutions: {
      // Conjugate gradients once for each shift.
      naive: fails('halves 1/3, rivet', loop('U', 'cols', [
        'shiftedCg(f, s.here, U.here, 0.0000000016 * (f\' * f), u, v, w)'])),
    },
  },
];
