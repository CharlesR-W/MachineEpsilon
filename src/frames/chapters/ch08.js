// Chapter 8: Krylov methods. The job format is described in ../kit.js.
import * as fp from '../../engine/fp.js';
import {
  span, bestInSpan, threeVectors, copies, claimedAndTrue, oneWayFlow, shortMemory, manyShifts, operatorOf,
} from '../../jobs/ch08-subspaces.js';
import { verdict } from '../../jobs/util.js';
import { M, V, N, loop, once, repeat, fromGame, written } from '../kit.js';

// ---------- the operator ----------
// Every job here hides its matrix: A is a parameter declared hidden, and A * x (a column) is all it allows,
// one call of the game job's own apply each (lang.js hiddenProduct), counted against the test's calls.apply
// or the job's limit wherever the product is made, inside tiles too. The supplied apply itself is neither
// offered nor callable by name (tiles.js sealedOf).
const hiddenA = M('A', 'in', ['n', 'n'], null, { hidden: true });
/**
 * fromGame(src, tol, { full: true }), with edit(test) -> { dims, inputs } for what the Frames memory needs
 * that the game's does not have (sizes, old numbers where the game preloads them).
 */
function game(src, tol, edit = () => ({})) {
  const job = fromGame(src, tol, { full: true }), make = job.tests;
  return {
    ...job,
    tests: () => make().map((t) => {
      const e = edit(t);
      return { ...t, dims: { ...t.dims, ...e.dims }, inputs: { ...t.inputs, ...e.inputs } };
    }),
  };
}

// ---------- supplied programs no job earns ----------
/** 2.x BAND for a symmetric matrix with diagonal d and off-diagonal e (its last entry unused) */
const tridiagonalSolve = written([V('d', 'inout'), V('e'), V('b', 'inout'), V('x', 'out')],
  'Solves T·x = b, T with d on its diagonal and e beside it. Overwrites d and b.', [
    loop('d', 'rows', ['t = e.here / d.here', 'first(d.below) -= t * e.here', 'first(b.below) -= t * b.here'], 'fwd', 'butLast'),
    loop('d', 'rows', ['x.here = b.here / d.here']),
    loop('d', 'rows', ['x.here -= e.here * first(x.below) / d.here'], 'back', 'butLast'),
  ]);
/** CONJUGATE for A + s·I */
const shiftedCg = written(
  [M('A'), V('f'), N('s'), V('u', 'out'), N('goal'), V('r', 'scratch'), V('p', 'scratch'), V('w', 'scratch')],
  'Solves (A + s·I)·u = f by conjugate gradients.', [
    once('u = 0', 'r = f', 'p = r', "a = r' * r"),
    repeat(1000, 'stop if a <= goal', 'w = A * p', 'w += s * p', "t = a / (p' * w)", 'u += t * p', 'r -= t * w', "g = r' * r", 'p = r + (g / a) * p', 'a = g'),
  ]);

/**
 * SPAN's check: the game's (which takes Q[:, 0] along b either way), then what GMRES (ONE-WAY FLOW) relies on
 * from the tile, the larger error reported. Q[:, 0] points the way b does (GMRES starts from |b|·Q[:, 0]), and
 * for each column j < m, within 10⁻⁴·|A·q_j| (the game's allowance for the recurrence):
 * H[0..j, j] = Qᵀ·A·q_j; H[j+1, j] = q_{j+1}ᵀ·A·q_j, sign included, while q_{j+1} is one of the m columns
 * (so A·Q[:, :m-1] = Q[:, :m]·H as stored), and for the last column, whose new direction is not kept, the
 * length of the rest of A·q_j either way; H[i, j] = 0 for i > j + 1 (hessenbergQR reads H as Hessenberg).
 */
const H_RULES = {
  up: "Down to the diagonal, its entries must be Q' * w for w = A * (this column of Q), one for each column of Q so far",
  sub: 'The entry just below the diagonal must be s itself, where the next column of Q is w / s, not −s: A·Q = Q·H must hold with the signs as stored',
  last: 'The entry just below the diagonal must be the length of what is left of A times this column of Q',
  low: 'The entries further below the diagonal must be 0',
};
function spanCheck(test, mem, info) {
  const c = span.check(test, mem, info);
  if (c.ok === false || !(c.error >= 0)) return c;
  const { A } = operatorOf(test), Q = mem.Q, H = mem.H, m = mem.m, b = info.loaded.b;
  if (!(Q.reduce((s, row, l) => s + row[0] * b[l], 0) > 0)) {
    return { ok: false, label: 'Q', message: 'The first column of Q points against b: it must be b / |b|, not −b / |b|, so that A·Q = Q·H starts from b itself' };
  }
  let worst = 0, at = 0, why = 'up';
  for (let j = 0; j < m; j++) {
    const q = Q.map((row) => row[j]), y = A.map((row) => row.reduce((s, a, i) => s + a * q[i], 0)), size = Math.hypot(...y);
    const h = Array.from({ length: j + 1 }, (_, i) => Q.reduce((s, row, l) => s + row[i] * y[l], 0));
    const rest = y.map((v, l) => h.reduce((s, x, i) => s - x * Q[l][i], v));
    const sub = j + 1 < m ? Math.abs(H[j + 1][j] - Q.reduce((s, row, l) => s + row[j + 1] * y[l], 0))
      : Math.abs(Math.abs(H[j + 1][j]) - Math.hypot(...rest));
    const offs = { up: Math.max(...h.map((x, i) => Math.abs(H[i][j] - x))), [j + 1 < m ? 'sub' : 'last']: sub,
      low: Math.max(0, ...H.slice(j + 2).map((row) => Math.abs(row[j]))) };
    for (const [w, off] of Object.entries(offs)) {
      const e = off === 0 ? 0 : off / size;
      if (!(e <= worst)) { worst = e; at = j; why = w; }
    }
  }
  const h = verdict(worst, 1e-4, 'H', `H against A·Q, worst at column ${at + 1}${worst > 1e-4 ? `. ${H_RULES[why]}` : ''}`);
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
/** A sheet with one step put in place of another, wherever it is. */
const swap = (sheet, from, to) => sheet.map((b) => ({ ...b, orders: b.orders.map((o) => (o === from ? to : o)) }));

/** S = QᵀAQ from SPAN's H: its upper triangle, mirrored (for symmetric A, H is tridiagonal but for rounding). */
const sFromH = loop('Q', 'cols', ['S.hereUp = H.hereUp', "S.left = S.above'"]);
/** The largest eigenvalue of S by power iteration from (1, 1, …, 1); y and z have one entry per column. */
const largest = [
  once('y = 1', 'y /= norm(y)'),
  repeat(100, 'z = S * y', "lam = y' * z", 'y = z / norm(z)'),
];

/** Three-term Lanczos; extra: lines run on w after the two subtractions. */
const lanczosBy = (extra = [], keep = []) => [
  once('v = b / norm(b)', 'u = 0', 's = 0'),
  loop('d', 'rows', [
    ...keep, 'w = A * v', 'w -= s * u', "d.here = v' * w", 'w -= d.here * v', ...extra,
    's = norm(w)', 'e.here = s', 'u = v', 'v = w / s',
  ]),
];

/** GCR: each new direction starts as r; its image is made perpendicular to the earlier images (h: one entry per column). */
const gcrBy = (target, h = 'h') => [
  once('u = 0', 'r = f', 'goal = ' + target),
  loop('Q', 'cols', [
    'stop if norm(r) <= goal',
    'Q.here = r', 'W.here = A * Q.here',
    `${h}.above = W.left' * W.here`, `W.here -= W.left * ${h}.above`, `Q.here -= Q.left * ${h}.above`,
    't = norm(W.here)', 'W.here /= t', 'Q.here /= t',
    "a = W.here' * r", 'u += a * Q.here', 'r -= a * W.here',
  ]),
];
/**
 * SHORT MEMORY's GCR, supplied: no job earns it now that ONE-WAY FLOW earns gmres, and gmres keeps Q and H
 * as working arrays of its own, more numbers than SHORT MEMORY's 16 registers. Its columns are lent, not
 * private (Q, W, h and r are the caller's), so the program holds no registers beyond the job's memory.
 */
const gcr = written([M('A'), V('f'), V('u', 'out'), M('Q', 'inout', ['n', 'k']), M('W', 'inout', ['n', 'k']), V('h', 'inout', ['k']), V('r', 'inout')],
  'Solves A·u = f by GCR, one direction per column of Q, until |f − A·u| ≤ 0.00004·|f| or the columns run out. W holds A·Q; r is left at f − A·u.',
  gcrBy('0.00004 * norm(f)'));

/** ONE-WAY FLOW: GMRES from three tiles. H·y as near (|f|, 0, …, 0) as it can be: hessenbergQR turns H and g together. */
const GMRES = [once('m = arnoldi(A, f, Q, H)', 'g = 0', 'first(g) = norm(f)', 'hessenbergQR(H, g)', 'backsolve(H, g, y)', 'u = Q * y')];

export const jobs = [
  // ---------- 8.1 ----------
  {
    ...spanJob, routine: 'arnoldi',
    params: [M('A', 'in', ['n', 'n'], null, { hidden: true }), V('b'), M('Q', 'out', ['n', 'k']), M('H', 'out', ['k+1', 'k']), N('m', 'out')],
    task: 'Fill Q with perpendicular columns of length one: the first j span b, A·b, …, Aʲ⁻¹·b. Fill H so that A·Q = Q·H on the columns made. Stop where nothing new is left; m counts the columns.',
    does: 'Perpendicular columns Q of length one spanning b, A·b, A²·b, …, with A·Q = Q·H (H one row taller than wide); m counts them.',
    fresh: 'A is hidden: A * Q.here is all it allows, one call of the job\'s apply each, k calls a test.',
    accept: 'the rule of the game job; the first column of Q is b / |b| (not −b / |b|); and each column j < m of H within 0.01% of |A·Q[:, j]|: Qᵀ·A·Q[:, j] down to the diagonal, just below it Q[:, j+1]ᵀ·A·Q[:, j] with its sign (for the last column, the length of the rest of A·Q[:, j]), and 0 further below, so that A·Q = Q·H holds with H as stored',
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
      // Q and H right but for signs, which the game's Q alone cannot see; GMRES (ONE-WAY FLOW) fails with either.
      minusBelow: fails('three stations', ...swap(spanBy(twice(clean)), 'first(H.below) = s', 'first(H.below) = -s')),
      fromMinusB: fails('three stations', ...swap(spanBy(twice(clean)), 'w = b', 'w = -b')),
      // H not cleared: the old numbers below its diagonal stay, and hessenbergQR would take them for entries
      oldBelow: fails('old numbers in Q', ...swap(spanBy(twice(clean)), 'H = 0', 'm = 0')),
    },
  },
  // ---------- 8.2 ----------
  {
    // where the game preloads old numbers (Q, S, v and w on 'old numbers in S'), H, y and z get them too
    ...game(bestInSpan, 1e-5, ({ dims: { n, k }, inputs }) => (inputs.S ? { inputs: old({ H: [k + 1, k], y: [k], z: [k] }) } : {})),
    routine: null,
    params: [hiddenA, V('b'), M('Q', 'scratch', ['n', 'k']), M('H', 'scratch', ['k+1', 'k']), M('S', 'scratch', ['k', 'k']),
      V('y', 'scratch', ['k']), V('z', 'scratch', ['k']), N('lam', 'out')],
    task: 'With k products A * x, find the largest eigenvalue of A as well as they allow.',
    fresh: 'A is hidden: A * x is all it allows, k products a test.',
    loops: ['once', 'cols', 'diag', 'repeat'], signs: ['-=', '+=', '/=', 'stop if'], parts: ['Q.hereLeft', 'H.hereUp', 'S.hereUp', 'y.hereUp'],
    reference: [once('m = arnoldi(A, b, Q, H)'), sFromH, ...largest],
    solutions: {
      byHand: passes(once('w = b', 'S = 0'),
        loop('Q', 'cols', [
          'Q.here = w / norm(w)', 'w = A * Q.here',
          ...twice(null).flatMap(() => ["y.hereUp = Q.hereLeft' * w", 'S.hereUp += y.hereUp', 'w -= Q.hereLeft * y.hereUp']),
          "S.left = S.above'",
        ]), ...largest),
      // ch05's dominant on S, from (1, 1, …, 1)
      withDominant: passes(once('m = arnoldi(A, b, Q, H)'), sFromH, once('y = 1', 'lam = dominant(S, y)')),
      naive: fails('in the plane', once('w = b'), loop('Q', 'cols', ['Q.here = w / norm(w)', 'w = A * Q.here', "lam = Q.here' * w"])),
      // S = Qᵀ·(A·Q) made again: k more products
      applyAgain: fails('in the plane', once('m = arnoldi(A, b, Q, H)'),
        loop('Q', 'cols', ['w = A * Q.here', "S.hereUp = Q.hereLeft' * w", "S.left = S.above'"]), ...largest),
      onePass: fails('clear leader', once('w = b', 'S = 0'),
        loop('Q', 'cols', [
          'Q.here = w / norm(w)', 'w = A * Q.here',
          "S.hereUp = Q.hereLeft' * w", 'w -= Q.hereLeft * S.hereUp', "S.left = S.above'",
        ]), ...largest),
    },
  },
  // ---------- 8.3 ----------
  {
    // e has k entries here (the game's k − 1, and one more the program may fill)
    ...game(threeVectors, 1e-3, ({ dims: { k }, inputs }) => ({ inputs: { e: [...(inputs?.e ?? ones(k - 1, 0)), 9].slice(0, k) } })),
    routine: 'lanczos',
    params: [hiddenA, V('b'), V('d', 'out', ['k']), V('e', 'out', ['k']), V('u', 'scratch'), V('v', 'scratch'), V('w', 'scratch')],
    task: 'Find the k-by-k tridiagonal matrix of A on the span of b, A·b, …: d is its diagonal, e the entries beside it.',
    does: 'The tridiagonal matrix (d, e) of A on the span of b, A·b, …, from three vectors.',
    fresh: 'This machine has 16 registers beyond its memory: u, v and w are the only room for columns.',
    loops: ['once', 'rows', 'entries'], signs: ['-=', '+=', '/='],
    reference: lanczosBy(),
    solutions: {
      dBeforeStepBack: passes(once('v = b / norm(b)', 'u = 0', 's = 0'),
        loop('d', 'rows', ['w = A * v', "d.here = v' * w", 'w -= d.here * v', 'w -= s * u', 's = norm(w)', 'e.here = s', 'u = v', 'v = w / s'])),
      naive: fails('three 47', once('v = b / norm(b)', 'd = 0', 'e = 0'),
        loop('d', 'rows', ['w = A * v', "a = v' * w", 'v = w / norm(w)']), once('first(d) = a')),
    },
  },
  // ---------- 8.4 ----------
  {
    // where the game preloads old numbers (d, e, Q and w on 'old numbers'), H, u and v get them too
    ...game(copies, 1e-3, ({ dims: { n, k }, inputs }) => ({
      inputs: { ...(inputs.Q ? old({ H: [k + 1, k], u: [n], v: [n] }) : {}), e: [...(inputs?.e ?? ones(k - 1, 0)), 9].slice(0, k) },
    })),
    routine: null,
    params: [hiddenA, V('b'), V('d', 'out', ['k']), V('e', 'out', ['k']), M('Q', 'scratch', ['n', 'k']), M('H', 'scratch', ['k+1', 'k']),
      V('u', 'scratch'), V('v', 'scratch'), V('w', 'scratch')],
    task: 'As in THREE VECTORS, but each eigenvalue of A may appear once only.',
    loops: ['once', 'rows', 'cols', 'entries'], signs: ['-=', '+=', '/='], ranges: true, parts: ['Q.hereLeft'],
    reference: lanczosBy(["w -= Q.hereLeft * (Q.hereLeft' * w)"], ['Q.here = v']),
    solutions: {
      // SPAN's arnoldi: H is then tridiagonal but for rounding
      composed: passes(once('m = arnoldi(A, b, Q, H)'), loop('Q', 'cols', ['d.here = H.here', 'e.here = first(H.below)'])),
      twice: passes(...lanczosBy(twice("w -= Q.hereLeft * (Q.hereLeft' * w)"), ['Q.here = v'])),
      naive: fails('copies 1', once('lanczos(A, b, d, e)')),
    },
  },
  // ---------- 8.5 ----------
  {
    ...game(claimedAndTrue, 1e-5),
    routine: null,
    params: [hiddenA, V('f'), V('u', 'out'), V('d', 'scratch'), V('r', 'scratch')],
    task: 'Solve A·u = f to within 0.001%.',
    loops: ['once', 'repeat'], signs: ['-=', '+=', 'stop if'],
    // ch06's conjugateGradient, aimed each time at a part of what is left
    reference: [
      once('u = 0'),
      repeat(20, 'r = f - A * u', "stop if r' * r <= 0.000000000016 * (f' * f)", 'd = 0', "conjugateGradient(A, r, d, 0.0000001 * (r' * r))", 'u += d'),
    ],
    solutions: {
      naive: fails('strips 1/10000, rivet', once('u = 0', "conjugateGradient(A, f, u, 0.000000000016 * (f' * f))")),
      // The target of every inner run set from f.
      fixedGoal: passes(once('u = 0'),
        repeat(20, 'r = f - A * u', "stop if r' * r <= 0.000000000016 * (f' * f)", 'd = 0', "conjugateGradient(A, r, d, 0.000000000005 * (f' * f))", 'u += d')),
      aimLower: fails('strips 1/10000, rivet', once('u = 0', "conjugateGradient(A, f, u, 0.0000000000000016 * (f' * f))")),
      measureEveryStep: fails('strips 1/10000, rivet',
        once('u = 0', 'r = f', 'd = r', "a = r' * r", "g = 0.000000000016 * (f' * f)"),
        repeat(1000, 'stop if a <= g', 'w = A * d', "u += a / (d' * w) * d", 'r = f - A * u', "c = r' * r", 'd = r + (c / a) * d', 'a = c')),
    },
  },
  // ---------- 8.6 ----------
  // GMRES from three tiles: SPAN's arnoldi, STAIRCASE's hessenbergQR, TRIANGLE's backsolve. k = 64 columns,
  // 64 products a test: k = 60 misses eddy 6 by about 1.5 times; k = 66 still fits and k = 68 goes over 3,000,000 cycles
  // (test/frames-gmres.test.js). The game's memory has 101 columns, which 100 calls cannot fill.
  {
    // where the game preloads old numbers ('eddy 6, corners'), every array of ours but f gets them
    ...game(oneWayFlow, 1e-4, ({ dims: { n }, inputs }) => ({
      dims: { k: 64 }, inputs: inputs.Q ? old({ u: [n], Q: [n, 64], H: [65, 64], g: [65], y: [64], W: [n, 64], r: [n] }) : {},
    })),
    routine: 'gmres', dims: { k: 64 }, // k also sizes the working arrays of gmres called elsewhere
    params: [hiddenA, V('f'), V('u', 'out'), M('Q', 'scratch', ['n', 'k']), M('H', 'scratch', ['k+1', 'k']), V('g', 'scratch', ['k+1']),
      V('y', 'scratch', ['k']), M('W', 'scratch', ['n', 'k']), V('r', 'scratch')],
    task: 'Solve A·u = f to within 0.01%. A is not symmetric.',
    does: 'Solves A·u = f for any A by GMRES on k columns, as far as they go.',
    loops: ['once', 'cols'], signs: ['-=', '+=', '/=', 'stop if'],
    reference: GMRES,
    solutions: {
      // GCR keeps A·Q in W as well, and stops when its running r is small enough
      gcr: passes(...gcrBy('0.00004 * norm(f)', 'y')),
      // Conjugate gradients. y holds 1 in the previous position, so Q.left * y.above is the previous direction.
      naive: fails('stream 3, edge', once('u = 0', 'r = f', 'y = 0', "a = r' * r", 'c = 0'),
        loop('Q', 'cols', [
          'stop if norm(r) <= 0.00004 * norm(f)',
          'Q.here = r + c * (Q.left * y.above)', 'y.above = 0', 'y.here = 1', 'W.here = A * Q.here',
          "t = a / (Q.here' * W.here)", 'u += t * Q.here', 'r -= t * W.here', "b = r' * r", 'c = b / a', 'a = b',
        ])),
      alongR: fails('eddy 4, rivet', once('u = 0', 'r = f'),
        loop('Q', 'cols', ['stop if norm(r) <= 0.00004 * norm(f)', 'Q.here = r', 'W.here = A * Q.here', "t = (W.here' * r) / (W.here' * W.here)", 'u += t * Q.here', 'r -= t * W.here'])),
    },
  },
  // ---------- 8.7 ----------
  {
    ...game(shortMemory, 1e-4, ({ dims: { n } }) => ({ dims: { k: 5 }, inputs: old({ Q: [n, 5], W: [n, 5], h: [5], d: [n], r: [n], s: [n], w: [n] }) })),
    routine: null, natives: { ...fromGame(shortMemory, 1e-4, { full: true }).natives, gcr },
    params: [hiddenA, V('f'), V('u', 'out'), M('Q', 'scratch', ['n', 'k']), M('W', 'scratch', ['n', 'k']), V('h', 'scratch', ['k']),
      V('d', 'scratch'), V('r', 'scratch'), V('s', 'scratch'), V('w', 'scratch')],
    task: 'As in ONE-WAY FLOW, with room for five directions.',
    fresh: 'This machine has 16 registers beyond its memory: gmres, which keeps its columns to itself, does not fit.',
    loops: ['once', 'cols', 'repeat'], signs: ['-=', '+=', '/=', 'stop if'],
    // GCR(5), restarted from the true residual
    reference: [once('u = 0'),
      repeat(60, 'w = A * u', 'r = f - w', 'stop if norm(r) <= 0.00004 * norm(f)', 'gcr(A, r, d, Q, W, h, s)', 'u += d')],
    solutions: {
      naive: fails('eddy 2, rivet', once('u = 0', 'r = f'),
        repeat(199, 'stop if norm(r) <= 0.00004 * norm(f)', 'w = A * r', "t = (w' * r) / (w' * w)", 'u += t * r', 'r -= t * w')),
    },
  },
  // ---------- 8.8 ----------
  {
    ...game(manyShifts, 1e-4, ({ dims: { n } }) => ({ dims: { k: 65, j: 6 }, inputs: old({ Q: [n, 65], d: [65], e: [65], g: [65], p: [65], y: [65], u: [n], v: [n], w: [n] }) })),
    routine: null, natives: { ...fromGame(manyShifts, 1e-4, { full: true }).natives, tridiagonalSolve, shiftedCg },
    params: [hiddenA, V('f'), V('s', 'in', ['j']), M('U', 'out', ['n', 'j']), M('Q', 'scratch', ['n', 'k']),
      ...['d', 'e', 'g', 'p', 'y'].map((x) => V(x, 'scratch', ['k'])), V('u', 'scratch'), V('v', 'scratch'), V('w', 'scratch')],
    loops: ['once', 'cols', 'rows', 'repeat'], signs: ['-=', '+=', '/=', 'stop if'],
    task: 'Column j of U must solve (A + s·I)·u = f for entry j of s, to within 0.01%.',
    reference: [
      once('t = norm(f)', 'v = f / t', 'u = 0', 'c = 0'),
      loop('Q', 'cols', ['Q.here = v', 'w = A * v', 'w -= c * u', "d.here = v' * w", 'w -= d.here * v', 'c = norm(w)', 'e.here = c', 'u = v', 'v = w / c']),
      loop('U', 'cols', ['p = 1', 'p = d + s.here * p', 'g = 0', 'first(g) = t', 'tridiagonalSolve(p, e, g, y)', 'U.here = Q * y']),
    ],
    solutions: {
      // Conjugate gradients once for each shift.
      naive: fails('halves 1/3, rivet', loop('U', 'cols', [
        'shiftedCg(A, f, s.here, U.here, 0.0000000016 * (f\' * f))'])),
    },
  },
];
