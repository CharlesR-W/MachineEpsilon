// Chapter 8: Krylov methods. The job format is described in ../kit.js.
import * as fp from '../../engine/fp.js';
import {
  span, bestInSpan, threeVectors, copies, claimedAndTrue, oneWayFlow, shortMemory, manyShifts, operatorOf, spanMeasures,
} from '../../jobs/ch08-subspaces.js';
import { verdict, fmtMeasure } from '../../jobs/util.js';
import { M, V, N, loop, once, repeat, fromGame, written, orthoWhere } from '../kit.js';

// ---------- the operator ----------
// Every job here hides its matrix: A is a parameter declared hidden, and A * x (a column) is all it allows,
// one call of the game job's own apply each (lang.js hiddenProduct), counted against the test's calls.apply
// or the job's limit wherever the product is made, inside tiles too. The supplied apply itself is neither
// offered nor callable by name (tiles.js sealedOf).
const hiddenA = M('A', 'in', ['n', 'n'], null, { hidden: true });
/**
 * fromGame(src, tol, { full: true }), with edit(test) -> { dims, inputs } for what the Frames memory needs
 * that the game's does not have (sizes, old numbers where the game preloads them), and names: { the game's
 * test name: the name shown here }, where the game's says nothing about what is in the test.
 */
function game(src, tol, edit = () => ({}), names = {}) {
  const job = fromGame(src, tol, { full: true }), make = job.tests;
  return {
    ...job,
    tests: () => make().map((t) => {
      const e = edit(t);
      return { ...t, name: names[t.name] ?? t.name, dims: { ...t.dims, ...e.dims }, inputs: { ...t.inputs, ...e.inputs } };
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
// What each part of SPAN's check is called when a test fails (API.md §4 "Check": parts): the game's three
// measures (its figures), then the rules for H, each with the column where it is worst.
const SPAN_PARTS = {
  orth: 'the columns of Q must be orthonormal',
  start: 'the first column of Q must point along b',
  rec: 'A times each column of Q must be a combination of that column, the columns before it and the next one',
};
const H_PARTS = {
  up: "each column of H, down to the diagonal, must hold Q' * w, where w = A * (that column of Q)",
  sub: 'the entry just below the diagonal of H must be s, where the next column of Q is w / s',
  last: 'the last entry below the diagonal of H must be the length of what is left of w = A * (the last column of Q)',
  low: 'the entries of H further below the diagonal must be 0',
};
/** The game's label and message for SPAN's three measures, with the columns of Q counted from 1 and no slices. */
const SPAN_LABELS = {
  orth: '‖QᵀQ − I‖ over the first m columns of Q',
  start: 'the sine of the angle between column 1 of Q and b',
  rec: 'the largest part of A × (a column of Q) outside that column, the columns before it and the next one, as a fraction of its length,',
};
const SPAN_NEW = 1e-3; // the game's: less than this of A × (column) outside the columns so far is nothing new
/** What is wrong with m, the number of columns made (the game's rules, in Frames words); '' when m is right. */
function spanCount({ problem, stop, fresh }, m, k) {
  if (problem) return `m is ${m}; it must be a whole number from 1 to ${k}`;
  if (!stop) return '';
  const cols = (j) => (j === 1 ? 'column 1' : `columns 1 to ${j}`);
  const early = fresh.slice(0, m - 1).findIndex((x) => !(x >= SPAN_NEW)) + 1; // the first column that leads nowhere new
  if (early) return `Only ${fmtMeasure(fresh[early - 1])} of the length of A × (column ${early} of Q) is perpendicular to ${cols(early)}, under 10⁻³, so m should be ${early}, not ${m}`;
  return `${fmtMeasure(fresh[m - 1])} of the length of A × (column ${m} of Q) is perpendicular to ${cols(m)}, over 10⁻³, so m = ${m} stops too early`;
}
/** The game's own check of SPAN, its sentences said in Frames words. */
function spanGame(test, mem, info) {
  const c = span.check(test, mem, info);
  if (c.ok === false) {
    const why = spanCount(spanMeasures(operatorOf(test).A, info.loaded.b, mem.Q, mem.m, test.dims.k), mem.m, test.dims.k);
    return why ? { ...c, message: why } : c;
  }
  const worst = (c.figures || []).reduce((a, f) => (a && !(f.error > a.error) ? a : f), null);
  if (!worst) return c;
  return { ...c, label: SPAN_LABELS[worst.label], message: (c.message ?? '').replace(/^Worst at j = \d+/, `Worst at column ${worst.at + 1} of Q`) };
}
function spanCheck(test, mem, info) {
  const c = spanGame(test, mem, info);
  if (c.ok === false || !(c.error >= 0)) return c;
  const { A } = operatorOf(test), Q = mem.Q, H = mem.H, m = mem.m, b = info.loaded.b;
  if (!(Q.reduce((s, row, l) => s + row[0] * b[l], 0) > 0)) {
    return { ok: false, label: 'Q', message: 'The first column of Q points against b: it must be b / |b|, not −b / |b|, so that A·Q = Q·H starts from b itself' };
  }
  const parts = (c.figures || []).map((f) => ({
    name: SPAN_PARTS[f.label], error: f.error,
    where: f.label === 'orth' ? orthoWhere(Q, m) : f.label === 'rec' ? { columns: [f.at] } : undefined,
  }));
  const worstOf = {}; // H's rules: { rule: [error, column] }, the worst column of each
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
      if (!worstOf[w] || !(e <= worstOf[w][0])) worstOf[w] = [e, j];
    }
  }
  for (const [w, [e, j]] of Object.entries(worstOf)) parts.push({ name: H_PARTS[w], error: e >= 0 ? e / 1e-4 : Infinity, where: { columns: [j] } });
  const h = verdict(worst, 1e-4, 'H', `H against A·Q, worst at column ${at + 1}${worst > 1e-4 ? `. ${H_RULES[why]}` : ''}`);
  return { ...(h.error === undefined || h.error > c.error ? h : c), parts };
}

/** MANY SHIFTS' check: the game's, with the columns of U counted from 1 and no slices in its words. */
function shiftsCheck(test, mem, info) {
  const c = manyShifts.check(test, mem, info), at = /^Worst at k = (\d+), s = (.*)$/.exec(c.message ?? '');
  return { ...c, label: 'the largest |f − (A + s·I)·u| as a fraction of |f|', ...(at && { message: `Worst in column ${Number(at[1]) + 1} of U, where s = ${at[2]}` }) };
}

const ones = (n, x) => new Array(n).fill(x);
const block = (r, c, x) => Array.from({ length: r }, () => ones(c, x));
/** Old numbers for scratch arrays the game's tests do not have: { name: [rows, cols?] }. */
const old = (sizes) => Object.fromEntries(Object.entries(sizes).map(([name, [r, c]]) => [name, c ? block(r, c, 9) : ones(r, 9)]));
// SPAN judged the game's way, A hidden: each A * column is a call of the game's apply, k calls a test.
// Where the game preloads 9s (Q, v, w on 'old numbers in Q'), H gets them too (v and w are not memory here).
const spanBase = fromGame(span, 1, { full: true });
const SPAN_NAMES = {
  small: 'n = 20, k = 4', 'bridge, k = 8': 'n = 40, k = 8', 'bridge, k = 10 (40)': 'n = 40, k = 10', 'bridge, k = 10 (60)': 'n = 60, k = 10',
  'low bulk': 'one large eigenvalue', 'three notes': 'b from 3 eigenvectors',
};
const spanJob = {
  ...spanBase, check: spanCheck,
  tests: () => spanBase.tests().map((t) => ({ ...t, name: SPAN_NAMES[t.name] ?? t.name, calls: { apply: t.dims.k }, ...(t.inputs.Q ? { inputs: { ...t.inputs, H: block(t.dims.k + 1, t.dims.k, 9) } } : {}) })),
};
// What the texts below repeat. The screen shows them as plain text.
const hidden = (x) => `A is hidden: the only thing you can do with it is multiply it by a column, as in A × ${x}.`;
const RESIDUAL_WORDS = { off: 'the residual f − A·u is', of: 'of the length of f' };
const EIGEN_WORDS = { off: 'the eigenvalue is off by', of: 'of the largest eigenvalue of A' };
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

/** GCR with one or two earlier directions (p, and o), and A times each (q, and z). */
const KEEP_ONE = ['stop if norm(r) <= 0.00004 * norm(f)', 'w = A * r', "c = q' * w", 'p = r - c * p', 'q = w - c * q',
  't = norm(q)', 'p /= t', 'q /= t', "a = q' * r", 'u += a * p', 'r -= a * q'];
const KEEP_TWO = ['stop if norm(r) <= 0.00004 * norm(f)', 'w = A * r', "c = q' * w", "e = z' * w", 'v = r - c * p - e * o', 'w -= c * q', 'w -= e * z',
  'o = p', 'z = q', 't = norm(w)', 'p = v / t', 'q = w / t', "a = q' * r", 'u += a * p', 'r -= a * q'];

export const jobs = [
  // ---------- 8.1 ----------
  {
    ...spanJob, routine: 'arnoldi',
    params: [M('A', 'in', ['n', 'n'], null, { hidden: true }), V('b'), M('Q', 'out', ['n', 'k']), M('H', 'out', ['k+1', 'k']), N('m', 'out')],
    task: 'Fill Q with an orthonormal basis of the Krylov subspace of A and b: all combinations of b, A·b, A²·b and so on. Orthonormal columns have length 1 and are perpendicular to each other. A times a column of Q is a combination of the columns up to that one, plus a remainder perpendicular to them. Put the amounts of the combination in the same column of H, down to the diagonal, and the length of the remainder just below the diagonal. The next column of Q is the remainder divided by its length. Stop after a column whose remainder is at most 0.1% as long as A times that column; otherwise go on to all k columns. Put the number of columns you made in m.',
    does: 'm = arnoldi(A, b, Q, H) fills Q with an orthonormal basis of the span of b, A·b, A²·b and so on. Column j of H says how to make A times column j of Q from the columns of Q. m counts the columns.',
    fresh: 'A is hidden: the only thing you can do with it is multiply it by a column, as in A × Q.here. Each product is one call of apply, and a test allows k calls. '
      + 'The first column of Q must be b / |b|, with a plus sign. H has k + 1 rows and k columns. '
      + 'H.hereUp is a column of H from the top down to the diagonal. first(H.below) is the entry just under the diagonal: a length, so never negative. Every entry further down must be 0. '
      + 'Q.hereLeft is the columns of Q up to and including this one.',
    accept: 'the columns of Q are orthonormal to within 0.001, the first is b / |b|, m is where the task says to stop, and each column of H gives back A times that column of Q to within 0.01%, on every test.',
    earns: 'arnoldi is now a tile in later jobs: m = arnoldi(A, b, Q, H).',
    words: { off: 'the worst check is at', of: 'of what is allowed' },
    hints: [
      'On the test "n = 40, k = 10", only 0.004% of the length of A⁸·b is perpendicular to b, A·b and the other lower powers. Rounding has already changed that part by a few percent. So make each product perpendicular to the columns so far before you multiply by A again.',
      'Clear H and start with w = b. Loop over the columns of Q: Q.here is w divided by its length, and then w = A × Q.here. The column Q.hereLeftᵀ × w holds the amount of each column so far in w. Subtract Q.hereLeft times those amounts from w, and add them to H.hereUp.',
      'One subtraction leaves too much rounding error on the test "one large eigenvalue". Do it twice, and add both sets of amounts to H.hereUp. Keep a = norm(w) from before the subtractions. Afterwards s = norm(w) goes in first(H.below) and m goes up by 1. Stop if s ≤ 0.001 × a. This is the Arnoldi process.',
    ],
    par: { cycles: 249854, size: 18, error: 0.0173 }, views: ['drift'],
    loops: ['once', 'cols'], signs: ['-=', '+=', '/=', 'stop if'], parts: ['Q.hereLeft', 'H.hereUp'],
    reference: spanBy(twice(clean)),
    solutions: {
      intended: passes(...spanBy(twice(clean))),
      // Powers of A first, made perpendicular afterwards. Its k calls are spent on the powers, so H is
      // left 0: it fails H on every test, and the game's own check from n = 40, k = 8 on.
      naive: fails('n = 40, k = 10', once('H = 0', 'w = b', 'm = 0'),
        loop('Q', 'cols', ['Q.here = w / norm(w)', 'm += 1', 'w = A * Q.here']),
        loop('Q', 'cols', [...twice("Q.here -= Q.left * (Q.left' * Q.here)"), 'Q.here /= norm(Q.here)'])),
      onePass: fails('one large eigenvalue', ...spanBy([clean])),
      noStop: fails('no new direction', ...spanBy(twice(clean), '')),
      stopAtZero: fails('b from 3 eigenvectors', ...spanBy(twice(clean), 'stop if s <= 0')),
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
    ...game(bestInSpan, 1e-5, ({ dims: { n, k }, inputs }) => (inputs.S ? { inputs: old({ H: [k + 1, k], y: [k], z: [k] }) } : {}),
    { 'in the plane': 'n = 3, k = 2', 'clear leader': 'second eigenvalue far below', 'best 3': 'n = 60 (1)', 'best 4': 'n = 60 (2)', 'best 11': 'n = 60 (3)', 'best 14': 'n = 60 (4)' }),
    routine: null,
    params: [hiddenA, V('b'), M('Q', 'scratch', ['n', 'k']), M('H', 'scratch', ['k+1', 'k']), M('S', 'scratch', ['k', 'k']),
      V('y', 'scratch', ['k']), V('z', 'scratch', ['k']), N('lam', 'out')],
    task: 'Put the largest eigenvalue of A in lam, with at most k products of A and a column. k is the number of columns of Q: 2 on the test "n = 3, k = 2" and 10 on the others. A is symmetric and none of its eigenvalues is negative. The other arrays are working space.',
    does: 'Finds the largest eigenvalue of a symmetric A from k products with A.',
    fresh: 'A × column is counted wherever it is made, also inside a tile: dominant(A, y) would use up the k products. S.hereUp is a column of S from the top down to the diagonal.',
    accept: 'lam is within 0.001% of the largest eigenvalue of A, on every test.',
    earns: 'No tile is earned: call arnoldi and dominant when you need this.', words: EIGEN_WORDS,
    hints: [
      'Multiplying b by A again and again uses only the last column and ignores the earlier ones. On "n = 3, k = 2", b = (1, 0, 0) and A·b = (2, 1, 0). The eigenvector you need is (1, 1, 0), a combination of the two. Look for the best combination of all the columns you make.',
      'Let Q be the orthonormal columns from arnoldi. For a column x = Q·y, xᵀ·A·x = yᵀ·S·y, where S = Qᵀ·A·Q has k rows and k columns. The largest eigenvalue of S is the best estimate these columns allow. S costs no more products with A: H already holds how much of each column of Q is in A·Q, and the remainders are perpendicular to Q. So S is H without its last row.',
      'Call arnoldi(A, b, Q, H) first. Then loop over the columns of Q: copy H.hereUp into S.hereUp, and copy S.aboveᵀ into S.left so that S is exactly symmetric. After the loop, start from y = 1 and use dominant on S. S is not hidden, so its products are not counted. This is the Rayleigh–Ritz method.',
    ],
    par: { cycles: 542914, size: 6, error: 0.167 }, views: [],
    loops: ['once', 'cols', 'diag', 'repeat'], signs: ['-=', '+=', '/=', 'stop if'], parts: ['Q.hereLeft', 'H.hereUp', 'S.hereUp', 'y.hereUp'],
    // ch05's dominant on S, from (1, 1, …, 1)
    reference: [once('m = arnoldi(A, b, Q, H)'), sFromH, once('y = 1', 'lam = dominant(S, y)')],
    solutions: {
      byHand: passes(once('w = b', 'S = 0'),
        loop('Q', 'cols', [
          'Q.here = w / norm(w)', 'w = A * Q.here',
          ...twice(null).flatMap(() => ["y.hereUp = Q.hereLeft' * w", 'S.hereUp += y.hereUp', 'w -= Q.hereLeft * y.hereUp']),
          "S.left = S.above'",
        ]), ...largest),
      ownIteration: passes(once('m = arnoldi(A, b, Q, H)'), sFromH, ...largest),
      // dominant on A itself: its products are counted, and k are not enough
      dominantOnA: fails('n = 3, k = 2', once('w = b', 'lam = dominant(A, w)')),
      naive: fails('n = 3, k = 2', once('w = b'), loop('Q', 'cols', ['Q.here = w / norm(w)', 'w = A * Q.here', "lam = Q.here' * w"])),
      // S = Qᵀ·(A·Q) made again: k more products
      applyAgain: fails('n = 3, k = 2', once('m = arnoldi(A, b, Q, H)'),
        loop('Q', 'cols', ['w = A * Q.here', "S.hereUp = Q.hereLeft' * w", "S.left = S.above'"]), ...largest),
      onePass: fails('second eigenvalue far below', once('w = b', 'S = 0'),
        loop('Q', 'cols', [
          'Q.here = w / norm(w)', 'w = A * Q.here',
          "S.hereUp = Q.hereLeft' * w", 'w -= Q.hereLeft * S.hereUp', "S.left = S.above'",
        ]), ...largest),
    },
  },
  // ---------- 8.3 ----------
  {
    // e has k entries here (the game's k − 1, and one more the program may fill)
    ...game(threeVectors, 1e-3, ({ dims: { k }, inputs }) => ({ inputs: { e: [...(inputs?.e ?? ones(k - 1, 0)), 9].slice(0, k) } }),
    { 'clear leader': 'second eigenvalue far below', 'three 47': 'second eigenvalue close (1)', 'three 96': 'second eigenvalue close (2)', 'three 105': 'second eigenvalue close (3)' }),
    routine: 'lanczos',
    params: [hiddenA, V('b'), V('d', 'out', ['k']), V('e', 'out', ['k']), V('u', 'scratch'), V('v', 'scratch'), V('w', 'scratch')],
    task: 'Fill d and e with a tridiagonal matrix T whose largest eigenvalue is the largest eigenvalue of A. T has k rows and k columns, nonzero only on the diagonal and just beside it. d is the diagonal, and e.here is the entry to the right of d.here and also the one below it. The last entry of e is not used. A is symmetric, n = 150 and k = 30. At most 30 products with A are allowed.',
    does: 'lanczos(A, b, d, e) gives the tridiagonal matrix of a symmetric A on the span of b, A·b, A²·b and so on. d is its diagonal, e the entries beside it.',
    fresh: 'This machine has 16 registers: room for 16 numbers beyond the arrays of the job. u, v and w are the only room for columns. A temporary column stops the run, and so does a tile with working columns of its own. ' + hidden('v'),
    accept: 'the largest eigenvalue of T is within 0.001% of the largest eigenvalue of A, on every test.',
    earns: 'lanczos is now a tile in later jobs: lanczos(A, b, d, e).', words: EIGEN_WORDS,
    hints: [
      'In BEST IN SPAN, S is tridiagonal except for rounding, because A is symmetric. A times a column of Q is then a combination of three columns only: the column before, the column itself and the next one. So each new column needs only the last two, and Q need not be stored.',
      'Loop over the entries of d. v is the current column and u is the one before. In each step, w = A × v. Subtract from w its part along u and its part along v. The amount along v is d.here. The length of what is left is e.here, and w divided by that length is the next column.',
      'Start with v = b / norm(b), u = 0 and s = 0. The amount of u in w is the length s from the step before, so subtract s × u first. Then d.here is vᵀ × w. After the second subtraction, keep the new length in s and in e.here. Last, move v to u and w / s to v. This is the Lanczos process.',
    ],
    par: { cycles: 962276, size: 12, error: 0.252 }, views: [],
    loops: ['once', 'rows', 'entries'], signs: ['-=', '+=', '/='],
    reference: lanczosBy(),
    solutions: {
      dBeforeStepBack: passes(once('v = b / norm(b)', 'u = 0', 's = 0'),
        loop('d', 'rows', ['w = A * v', "d.here = v' * w", 'w -= d.here * v', 'w -= s * u', 's = norm(w)', 'e.here = s', 'u = v', 'v = w / s'])),
      naive: fails('second eigenvalue close (1)', once('v = b / norm(b)', 'd = 0', 'e = 0'),
        loop('d', 'rows', ['w = A * v', "a = v' * w", 'v = w / norm(w)']), once('first(d) = a')),
      // only the part along v is subtracted
      forgetsU: fails('second eigenvalue far below', once('v = b / norm(b)'),
        loop('d', 'rows', ['w = A * v', "d.here = v' * w", 'w -= d.here * v', 's = norm(w)', 'e.here = s', 'v = w / s'])),
    },
  },
  // ---------- 8.4 ----------
  {
    // where the game preloads old numbers (d, e, Q and w on 'old numbers'), H, u and v get them too
    ...game(copies, 1e-3, ({ dims: { n, k }, inputs }) => ({
      inputs: { ...(inputs.Q ? old({ H: [k + 1, k], u: [n], v: [n] }) : {}), e: [...(inputs?.e ?? ones(k - 1, 0)), 9].slice(0, k) },
    }), { 'copies 1': 'n = 100 (1)', 'copies 2': 'n = 100 (2)', 'copies 3': 'n = 100 (3)', 'copies 4': 'n = 100 (4)' }),
    routine: null,
    params: [hiddenA, V('b'), V('d', 'out', ['k']), V('e', 'out', ['k']), M('Q', 'scratch', ['n', 'k']), M('H', 'scratch', ['k+1', 'k']),
      V('u', 'scratch'), V('v', 'scratch'), V('w', 'scratch')],
    task: 'Fill d and e with a tridiagonal matrix T whose four largest eigenvalues are the four largest eigenvalues of A. T has k rows and k columns, with d on its diagonal and e.here just right of and just below d.here. The last entry of e is not used. A is symmetric, n = 100 and k = 40, and its eigenvalues are all different. At most 40 products with A are allowed.',
    does: 'Gives a tridiagonal matrix with the four largest eigenvalues of a symmetric A, each of them once.',
    fresh: 'Q has room for all 40 columns, and there is no limit on registers. ' + hidden('v'),
    accept: 'each of the four largest eigenvalues of T, repeats counted, differs from the matching eigenvalue of A by at most 0.001% of the largest eigenvalue of A, on every test.',
    earns: 'No tile is earned. arnoldi also makes every column perpendicular to all the earlier ones.', words: EIGEN_WORDS,
    hints: [
      'On the test "n = 100 (1)", lanczos(A, b, d, e) gives a T that has the largest eigenvalue of A four times. The second largest eigenvalue of A is 0.66 times the largest. In exact arithmetic the columns v are perpendicular. With 7 digits, the late ones are far from perpendicular to the early ones.',
      'Once T has the largest eigenvalue, rounding puts a little of its eigenvector back into w. Each product with A makes that part larger, and the run finds the same eigenvalue again. Keep every column in Q, and make w perpendicular to all of them.',
      'Loop over the entries of d with u, v and w, as THREE VECTORS does, and begin each step with Q.here = v. After subtracting s × u and d.here × v from w, subtract Q.left × (Q.leftᵀ × w) as well. Only then take s = norm(w). This is the Lanczos process with full reorthogonalization.',
    ],
    par: { cycles: 2598648, size: 14, error: 0.0497 }, views: ['drift'],
    loops: ['once', 'rows', 'cols', 'entries'], signs: ['-=', '+=', '/='], ranges: true, parts: ['Q.hereLeft'],
    reference: lanczosBy(["w -= Q.left * (Q.left' * w)"], ['Q.here = v']),
    solutions: {
      hereToo: passes(...lanczosBy(["w -= Q.hereLeft * (Q.hereLeft' * w)"], ['Q.here = v'])),
      // SPAN's arnoldi: H is then tridiagonal but for rounding
      composed: passes(once('m = arnoldi(A, b, Q, H)'), loop('Q', 'cols', ['d.here = H.here', 'e.here = first(H.below)'])),
      twice: passes(...lanczosBy(twice("w -= Q.hereLeft * (Q.hereLeft' * w)"), ['Q.here = v'])),
      naive: fails('n = 100 (1)', once('lanczos(A, b, d, e)')),
    },
  },
  // ---------- 8.5 ----------
  {
    ...game(claimedAndTrue, 1e-5),
    routine: null,
    params: [hiddenA, V('f'), V('u', 'out'), V('d', 'scratch'), V('r', 'scratch')],
    task: 'Solve A·u = f for u. A is the matrix of a 12 by 12 plate (n = 144) with copper strips that conduct up to 10,000 times better than the other cells. f is the heat put into each cell. A is symmetric positive definite. Each test has its own cycle limit, from 190,000 to 1,500,000.',
    does: 'Solves A·u = f for a symmetric positive definite A until the residual f − A·u itself is small.',
    fresh: hidden('u'),
    accept: 'the residual f − A·u, worked out from your u, is at most 0.001% of the length of f, on every test.',
    earns: 'No tile is earned.', words: RESIDUAL_WORDS,
    hints: [
      'On the test "strips 1/10000, rivet" (heat put into one cell), conjugateGradient stops when its own r is 0.0004% of the length of f. The residual f − A·u is then 0.0039%. The tile updates u and r in separate steps with separate rounding, so its r drifts away from f − A·u.',
      'A smaller goal does not help, because the tile looks only at its own r. When the tile stops, work out r = f − A × u yourself. If r is still too long, solve A·d = r for a correction d, and add d to u. REFINE does the same with lusolve.',
      'Start from u = 0. In a repeat: set r = f − A × u, stop if rᵀ × r is at most 0.000000000016 × (fᵀ × f), set d = 0, call conjugateGradient with r and d in place of f and u, and add d to u. A goal near 0.000000000005 × (fᵀ × f) is a little below the limit. This is residual replacement.',
    ],
    par: { cycles: 2139263, size: 7, error: 0.268 }, views: ['drift'],
    loops: ['once', 'repeat'], signs: ['-=', '+=', 'stop if'],
    // ch06's conjugateGradient, aimed each time a little below the limit
    reference: [
      once('u = 0'),
      repeat(20, 'r = f - A * u', "stop if r' * r <= 0.000000000016 * (f' * f)", 'd = 0', "conjugateGradient(A, r, d, 0.000000000005 * (f' * f))", 'u += d'),
    ],
    solutions: {
      // The target of every inner run set from what is left.
      partOfR: passes(once('u = 0'),
        repeat(20, 'r = f - A * u', "stop if r' * r <= 0.000000000016 * (f' * f)", 'd = 0', "conjugateGradient(A, r, d, 0.0000001 * (r' * r))", 'u += d')),
      naive: fails('strips 1/10000, rivet', once('u = 0', "conjugateGradient(A, f, u, 0.000000000016 * (f' * f))")),
      aimLower: fails('strips 1/10000, rivet', once('u = 0', "conjugateGradient(A, f, u, 0.0000000000000016 * (f' * f))")),
      measureEveryStep: fails('strips 1/10000, rivet',
        once('u = 0', 'r = f', 'd = r', "a = r' * r", "g = 0.000000000016 * (f' * f)"),
        repeat(1000, 'stop if a <= g', 'w = A * d', "u += a / (d' * w) * d", 'r = f - A * u', "c = r' * r", 'd = r + (c / a) * d', 'a = c')),
    },
  },
  // ---------- 8.6 ----------
  // GMRES from three tiles: SPAN's arnoldi, STAIRCASE's hessenbergQR, TRIANGLE's backsolve. k = 64 columns,
  // 64 products a test: k = 60 misses eddy 6 by about 1.5 times. The game's limit of 3,000,000 cycles left the
  // reference (2,772,513) 7.6% of room; 3,300,000 leaves 16%. k = 68 still fits and k = 72 goes over
  // (test/frames-gmres.test.js). Programs that keep one or two earlier directions fail on error at any limit.
  // The game's memory has 101 columns, which 100 calls cannot fill.
  {
    // where the game preloads old numbers ('eddy 6, corners'), every array of ours but f gets them
    ...game(oneWayFlow, 1e-4, ({ dims: { n }, inputs }) => ({
      dims: { k: 64 }, inputs: inputs.Q ? old({ u: [n], Q: [n, 64], H: [65, 64], g: [65], y: [64], W: [n, 64], r: [n] }) : {},
    })),
    routine: 'gmres', dims: { k: 64 }, // k also sizes the working arrays of gmres called elsewhere
    params: [hiddenA, V('f'), V('u', 'out'), M('Q', 'scratch', ['n', 'k']), M('H', 'scratch', ['k+1', 'k']), V('g', 'scratch', ['k+1']),
      V('y', 'scratch', ['k']), M('W', 'scratch', ['n', 'k']), V('r', 'scratch')],
    limits: { ...oneWayFlow.limits, cyclesPerTest: 3300000 }, maxCost: 3300000,
    task: 'Solve A·u = f for u, where A is not symmetric. A is the matrix of a 12 by 12 plate (n = 144) with a stream carrying heat across it. f is the heat put into each cell. xᵀ × A × x is positive for every column x except 0. At most 100 products with A are allowed.',
    does: 'gmres(A, f, u) solves A·u = f for an A that need not be symmetric, from one run of arnoldi with 64 columns.',
    fresh: 'Q, H and W have k = 64 columns, and H and g have k + 1 rows. A program need not use all of them. ' + hidden('f'),
    accept: 'the residual f − A·u is at most 0.01% of the length of f, on every test.',
    earns: 'gmres is now a tile in later jobs: gmres(A, f, u).', words: RESIDUAL_WORDS,
    hints: [
      'conjugateGradient chooses its steps for a symmetric A. Here it uses up the 100 products on every test. arnoldi works for any A. Look for u as a combination of the columns it makes: u = Q·y, with the y that makes f − A·u as short as possible.',
      'Start arnoldi from f. Its first column is f / |f|, so f is Q·g with g = (|f|, 0, …, 0). H says how to make A·Q from the columns of Q, so the length of f − A·u is the length of g − H·y. So y solves a small least squares problem, and H is zero below the entries just under its diagonal.',
      'No loop is needed. After m = arnoldi(A, f, Q, H), set g = 0 and first(g) = norm(f). hessenbergQR(H, g) makes H upper triangular and applies the same rotations to g. Then backsolve with H and g gives y, and u is Q times y. This is GMRES, the generalized minimal residual method.',
    ],
    par: { cycles: 8317539, size: 6, error: 0.456 }, views: [],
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
      // the tile of chapter 6: it uses up the products
      conjugateTile: fails('stream 3, edge', once("conjugateGradient(A, f, u, 0.0000000016 * (f' * f))")),
      // GCR that keeps only the last direction p and q = A·p, 64 steps
      oneDirection: fails('eddy 4, rivet', once('u = 0', 'r = f', 'p = 0 * f', 'q = 0 * f'), loop('Q', 'cols', KEEP_ONE)),
      twoDirections: fails('eddy 4, rivet', once('u = 0', 'r = f', 'p = 0 * f', 'q = 0 * f', 'o = 0 * f', 'z = 0 * f'), loop('Q', 'cols', KEEP_TWO)),
      alongR: fails('eddy 4, rivet', once('u = 0', 'r = f'),
        loop('Q', 'cols', ['stop if norm(r) <= 0.00004 * norm(f)', 'Q.here = r', 'W.here = A * Q.here', "t = (W.here' * r) / (W.here' * W.here)", 'u += t * Q.here', 'r -= t * W.here'])),
    },
  },
  // ---------- 8.7 ----------
  // Not shown: the arrays here hold 2,021 numbers where the game lent 928, so the lesson (little memory) is
  // not enforced, and the reference has 4% of room. It stays judged and checked.
  {
    hidden: true,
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
    check: shiftsCheck, routine: null, natives: { ...fromGame(manyShifts, 1e-4, { full: true }).natives, tridiagonalSolve, shiftedCg },
    params: [hiddenA, V('f'), V('s', 'in', ['j']), M('U', 'out', ['n', 'j']), M('Q', 'scratch', ['n', 'k']),
      ...['d', 'e', 'g', 'p', 'y'].map((x) => V(x, 'scratch', ['k'])), V('u', 'scratch'), V('v', 'scratch'), V('w', 'scratch')],
    loops: ['once', 'cols', 'rows', 'repeat'], signs: ['-=', '+=', '/=', 'stop if'],
    task: 'Solve (A + s·I)·u = f for each of the six numbers in s, and put each u in its own column of U. I is the identity matrix, so s·I adds s to every diagonal entry of A. A is the matrix of a 12 by 12 plate (n = 144) and is symmetric positive definite. The first number in s is 0 and the others are positive. At most 65 products with A are allowed in all.',
    does: 'Solves (A + s·I)·u = f for six numbers s from one set of 65 products with A.',
    fresh: 'Two tiles are supplied for this job, and you need not write them. tridiagonalSolve(d, e, b, x) solves T·x = b, where T is tridiagonal with d on its diagonal and e beside it. It overwrites d and b. '
      + 'shiftedCg(A, f, s, u, goal) solves (A + s·I)·u = f by conjugate gradients, until its r has rᵀ·r at most goal. In a loop over the columns of U, s.here is the number for this column. ' + hidden('v'),
    accept: 'for each of the six numbers, the residual f − (A + s·I)·u is at most 0.01% of the length of f, on every test.',
    earns: 'No tile is earned.', words: { off: 'the worst residual f − (A + s·I)·u is', of: 'of the length of f' },
    hints: [
      'Six runs of shiftedCg use up the 65 products before U is full, even when each run starts from the u before it. But f, A·f, A²·f and so on span the same subspace as f, (A + s·I)·f, (A + s·I)²·f and so on. So one orthonormal Q, made with A alone, serves all six numbers.',
      'Use the 65 products in one loop over the columns of Q. A is symmetric, so Qᵀ·A·Q is tridiagonal, with d on its diagonal and e beside it. Qᵀ·(A + s·I)·Q is the same matrix with s added to every entry of d. Each s then needs one call of tridiagonalSolve and no product with A.',
      'Loop 1: Q.here = v, w = A × v, then subtract the parts of w along u and v and fill d.here and e.here. Loop 2, over the columns of U: p = 1 and then p = d + s.here × p adds s.here to all of d. Set g = 0 and first(g) = norm(f), solve for y with p, e and g, and take Q × y. This is the multi-shift Lanczos method.',
    ],
    par: { cycles: 1207785, size: 21, error: 0.0966 }, views: [],
    reference: [
      once('t = norm(f)', 'v = f / t', 'u = 0', 'c = 0'),
      loop('Q', 'cols', ['Q.here = v', 'w = A * v', 'w -= c * u', "d.here = v' * w", 'w -= d.here * v', 'c = norm(w)', 'e.here = c', 'u = v', 'v = w / c']),
      loop('U', 'cols', ['p = 1', 'p = d + s.here * p', 'g = 0', 'first(g) = t', 'tridiagonalSolve(p, e, g, y)', 'U.here = Q * y']),
    ],
    solutions: {
      // Conjugate gradients once for each shift.
      naive: fails('halves 1/3, rivet', loop('U', 'cols', [
        'shiftedCg(A, f, s.here, U.here, 0.0000000016 * (f\' * f))'])),
      // The same, each run started from the u before it (w): solve for the change v.
      warmStart: fails('uniform, rivet', once('w = 0 * f', 'v = 0 * f'), loop('U', 'cols', [
        'r = f - A * w', 'r -= s.here * w', "shiftedCg(A, r, s.here, v, 0.0000000016 * (f' * f))", 'w += v', 'U.here = w'])),
    },
  },
];
