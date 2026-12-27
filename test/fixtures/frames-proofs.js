// Proof jobs for test/frames-judge.test.js (DESIGN §6): game jobs judged by the Frames judge with
// fromGame(src, tol, { full: true }), so the game's own tests, limits, driver and checker run unchanged.
// Each fixture supplies only what the Frames job needs that the game job does not have: params
// (memory), routines in the Frames form, and the program. The fixtures have no `routine`, so they earn
// no tile; judge them with jobs: [...JOBS] (or [...JOBS, earner]).
import * as fp from '../../src/engine/fp.js';
import { standingOrder } from '../../src/jobs/ch01-triangles.js';
import { turn } from '../../src/jobs/ch04-right-angles.js';
import { bestInSpan, claimedAndTrue } from '../../src/jobs/ch08-subspaces.js';
import { nearOne, length } from '../../src/jobs/ch12-small-routines.js';
import { fromGame, M, V, N, once, loop } from '../../src/frames/kit.js';
import { adaptNative } from '../../src/frames/native.js';
import { jobById } from '../../src/frames/jobs.js';

// ---------- supplied helpers for what the notation cannot say yet ----------
// Frames has no way to fill a vector with its positions, nor to read an entry at a computed index.
// These three stand in, at no cost, so the proofs test the judge rather than those gaps.
/** count(p): p[i] = i. */
const count = {
  params: [V('p', 'inout')], returns: [],
  native(sub, env) { const a = sub.arrays.p; for (let i = 0; i < a.r; i++) a.d[i][0] = fp.fromValue(i, env.P); return 0; },
};
/** gather(b, p, x): x[i] = b[p[i]]. */
const gather = {
  params: [V('b'), V('p'), V('x', 'out')], returns: [],
  native(sub) {
    const b = sub.arrays.b.d, p = sub.arrays.p.d, x = sub.arrays.x.d;
    for (let i = 0; i < x.length; i++) x[i][0] = b[fp.toNumber(p[i][0])][0];
    return 0;
  },
};
/** a = at(v, k): v[k]. */
const at = {
  params: [V('v'), N('k')], returns: ['a'],
  native(sub) { sub.scal.a = sub.arrays.v.d[fp.toNumber(sub.scal.k)][0]; return 0; },
};

// ---------- STANDING ORDER (ch01): factor once, solve for 8 right-hand sides ----------
export const standingOrderJob = {
  ...fromGame(standingOrder, 0.03, { full: true }), id: 'standing-order-proof',
  params: [M('A', 'inout'), V('p', 'inout'), V('b'), V('x', 'out'), V('w', 'scratch')],
  routines: [
    { name: 'factor', params: [M('A', 'inout'), V('p', 'out')] },
    { name: 'solve', params: [M('A'), V('p'), V('b'), V('x', 'out'), V('w', 'scratch')] },
  ],
  natives: { count, gather },
};
export const standingOrderProgram = {
  factor: [
    once('count(p)'),
    loop('A', 'diag', ['q = argmax(abs(A.hereDown))', 'swaprows(A, p, here, q)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right']),
  ],
  solve: [once('gather(b, p, x)', 'lowersolve(A, x, w)', 'backsolve(A, w, x)')],
};

// ---------- TURN (ch04): a Givens rotation, then the same rotation on u and w ----------
export const turnJob = {
  ...fromGame(turn, 1e-4, { full: true }), id: 'turn-proof',
  params: [V('x', 'inout'), V('y', 'inout'), V('u', 'inout'), V('w', 'inout'), N('k')],
  routines: [
    { name: 'turn', params: [V('x', 'inout'), V('y', 'inout'), N('k'), N('c', 'out'), N('s', 'out')] },
    { name: 'rotate', params: [V('x', 'inout'), V('y', 'inout'), N('c'), N('s')] },
  ],
  natives: { at },
};
export const turnProgram = {
  turn: [once('a = at(x, k)', 'b = at(y, k)', 'c = 1', 's = 0', 'stop if b = 0', 'h = abs(a) + abs(b)', 'a = a / h', 'b = b / h',
    'r = sqrt(a * a + b * b)', 'c = a / r', 's = b / r', 'rotate(x, y, c, s)')],
  rotate: [loop('x', 'entries', ['t = x.here', 'x.here = c * t + s * y.here', 'y.here = c * y.here - s * t'])],
};

// ---------- NEAR ONE (ch12): 1/a near 1 without division; the game's table driver ----------
export const nearOneJob = {
  ...fromGame(nearOne, 0.003, { full: true }), id: 'near-one-proof', params: [],
  routines: [{ name: 'near', params: [N('a'), N('x', 'out')] }],
};
export const nearOneProgram = { near: [once('t = 1 - a', 'x = 1 + t * (1 + t * (1 + t))')] };

// ---------- for the violations ----------
const settleParams = [V('f'), V('u', 'out'), V('r', 'scratch'), V('p', 'scratch'), V('w', 'scratch')];
/** CLAIMED AND TRUE (ch08) with the game's plate operator, five tests with their own cycle caps. */
export const claimedJob = {
  ...fromGame(claimedAndTrue, 1e-5, { full: true }), id: 'claimed-and-true-proof',
  params: settleParams, routines: [{ name: 'settle', params: settleParams }],
};

const bestParams = [V('b'), M('Q', 'scratch', ['n', 'k']), M('S', 'scratch', ['k', 'k']), V('v', 'scratch'), V('w', 'scratch'), N('lam', 'out')];
const bestBase = { ...fromGame(bestInSpan, 1e-5, { full: true }), params: bestParams, routines: [{ name: 'best', params: bestParams }] };
/** BEST IN SPAN (ch08), its first test ('in the plane', n = 3) with the apply quota set to 3. */
export const bestJob = {
  ...bestBase, id: 'best-in-span-proof',
  tests: () => [{ ...bestBase.tests()[0], calls: { apply: 3 } }],
};
/** An earlier job whose tile twice(x, y) calls the game's sealed apply twice. */
export const twiceJob = {
  id: 'apply-twice', chapter: 8, title: 'APPLY TWICE', P: 7, routine: 'twice',
  params: [V('x', 'inout'), V('y', 'inout')],
  natives: { apply: adaptNative('apply', bestInSpan.natives.apply) },
  reference: [once('apply(x, y)', 'apply(y, x)')],
  tests: () => [], tol: 1e-5, maxCost: 1e4,
};

/** LENGTH (ch12) with the game's switched-off '/' and sqrt, judged on the Frames length reference. */
const lengthFrames = jobById('length');
export const lengthJob = {
  ...fromGame(length, 0.006, { full: true }), id: 'length-full',
  params: lengthFrames.params, routines: [{ name: 'norm', params: lengthFrames.params }],
};
export const lengthProgram = lengthFrames.reference;
