// Proof jobs for test/frames-judge.test.js (DESIGN §6): game jobs judged by the Frames judge with
// fromGame(src, tol, { full: true }), so the game's own tests, limits, driver and checker run unchanged.
// Each fixture supplies only what the Frames job needs that the game job does not have: params
// (memory), routines in the Frames form, and the program. The fixtures have no `routine`, so they earn
// no tile; judge them with jobs: [...JOBS] (or [...JOBS, earner]).
import * as fp from '../../src/engine/fp.js';
import { turn } from '../../src/jobs/ch04-right-angles.js';
import { bestInSpan, claimedAndTrue } from '../../src/jobs/ch08-subspaces.js';
import { nearOne, length } from '../../src/jobs/ch12-small-routines.js';
import { fromGame, M, V, N, once, loop } from '../../src/frames/kit.js';
import { adaptNative } from '../../src/frames/native.js';
import { jobById } from '../../src/frames/jobs.js';

// ---------- supplied helpers for what the notation cannot say yet ----------
// Frames has no way to read an entry at a computed index. This stands in, at no cost, so the proofs
// test the judge rather than that gap. (STANDING ORDER is now the chapter job itself.)
/** a = at(v, k): v[k]. */
const at = {
  params: [V('v'), N('k')], returns: ['a'],
  native(sub) { sub.scal.a = sub.arrays.v.d[fp.toNumber(sub.scal.k)][0]; return 0; },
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
