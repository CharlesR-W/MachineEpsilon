// The composition proof (DESIGN §9): GMRES made of three tiles, judged on the game's own tests,
// checkers and limits through fromGame(src, tol, { full: true }).
//   SPAN       earns arnoldi(b in, Q out [n,k], H out [k+1,k+1]) → m      (game job 'span', ch08)
//   STAIRCASE  earns hessenbergQR(H inout [n,n], Q out [n,n])                   (game job 'staircase', ch04)
//   ONE-WAY FLOW calls both                                               (game job 'one-way-flow', ch08)
// Each fixture adds only what the Frames job needs that the game job does not have: params, routines
// in the Frames form, the tile it earns, the tiles it is offered, and (FLOW) the Krylov size k. The
// proof jobs live here, not in src/frames/chapters/. Judge them with jobs: gmresJobs(…).
//
// Two programs per tile: the reference (§9's text, lifted from test/frames-notation.test.js) and a
// "player" program written differently, which must pass its own job and compose just as well.
import * as fp from '../../src/engine/fp.js';
import { span, oneWayFlow } from '../../src/jobs/ch08-subspaces.js';
import { staircase } from '../../src/jobs/ch04-right-angles.js';
import { fromGame, M, V, N, once, loop } from '../../src/frames/kit.js';
import { JOBS } from '../../src/frames/jobs.js';

// ---------- operators, counted ----------
/** Calls of each game operator since the last reset: SPAN's sealed apply and FLOW's plate apply. */
export const opCalls = { sealed: 0, plate: 0 };
export const resetOpCalls = () => { opCalls.sealed = 0; opCalls.plate = 0; };
const counted = (rec, key) => ({ ...rec, native: (sub, env, info) => { opCalls[key]++; return rec.native(sub, env, info); } });

// ---------- the supplied givens (§9: safe at 0, 0) ----------
/** c, s = givens(a, b): c = a/r, s = b/r with r = sqrt(a² + b²); c = 1, s = 0 when r = 0. 19 cycles. */
export const givens = {
  params: [N('a'), N('b')], returns: ['c', 's'],
  does: 'c, s of the rotation that turns (a, b) into (r, 0); 1, 0 when a = b = 0',
  native(sub, env) {
    const p = env.P, { a, b } = sub.scal, r = fp.sqrt(fp.add(fp.mul(a, a, p), fp.mul(b, b, p), p), p);
    if (r.m === 0) { sub.scal.c = fp.fromInt(1, p); sub.scal.s = fp.fromInt(0, p); } else { sub.scal.c = fp.div(a, r, p); sub.scal.s = fp.div(b, r, p); }
    return 19;
  },
};

// ---------- the programs ----------
/**
 * §9's arnoldi: two passes of Gram–Schmidt per column. One change from §9's text: §9 stops when the new
 * part is ≤ 10⁻³·|b| (a = |b|, taken once); SPAN's check wants ≤ 10⁻³·|A·Q[:, j]|, and §9's rule fails
 * 'low bulk' and 'random, n = 30' (|A·q| ≪ |b|: it stops at m = 1 with 0.4 of A·q new). So a = |A·q|,
 * taken after each apply (ARNOLDI_S9 keeps §9's text, for the test that shows this).
 */
export const ARNOLDI = [
  once('H = 0', 'w = b', "s = sqrt(b' * b)"),
  loop('Q', 'cols', [
    'Q.here = w / s', 'apply(Q.here, w)', "a = sqrt(w' * w)",
    "H.hereUp = Q.hereLeft' * w", 'w -= Q.hereLeft * H.hereUp',
    "d = Q.hereLeft' * w", 'w -= Q.hereLeft * d', 'H.hereUp += d',
    "s = sqrt(w' * w)", 'first(H.below) = s', 'm += 1', 'stop if s <= 0.001 * a',
  ]),
];
/** §9's arnoldi exactly as written there (stop relative to |b|): fails SPAN on two tests. */
export const ARNOLDI_S9 = [
  once('H = 0', 'w = b', "a = sqrt(b' * b)", 's = a'),
  loop('Q', 'cols', [
    'Q.here = w / s', 'apply(Q.here, w)',
    "H.hereUp = Q.hereLeft' * w", 'w -= Q.hereLeft * H.hereUp',
    "d = Q.hereLeft' * w", 'w -= Q.hereLeft * d', 'H.hereUp += d',
    "s = sqrt(w' * w)", 'first(H.below) = s', 'm += 1', 'stop if s <= 0.001 * a',
  ]),
];
/**
 * A player's arnoldi, written differently: the next column waits in a temporary q, made at the end of
 * a pass (so the stop comes before any division) by one division and n multiplications (other
 * rounding than w / s); each cleaning pass has its own temporary, and H's column is written once, as
 * their sum.
 */
export const PLAYER_ARNOLDI = [
  once('H = 0', 'w = b', "s = sqrt(b' * b)", 't = 1 / s', 'q = b * t'),
  loop('Q', 'cols', [
    'Q.here = q', 'apply(Q.here, w)', "a = sqrt(w' * w)",
    "d = Q.hereLeft' * w", 'w -= Q.hereLeft * d',
    "e = Q.hereLeft' * w", 'w -= Q.hereLeft * e',
    'H.hereUp = d + e', "s = sqrt(w' * w)", 'first(H.below) = s',
    'm += 1', 'stop if s <= 0.001 * a', 't = 1 / s', 'q = w * t',
  ]),
];
/** §9's hessenbergQR: a supplied givens per column, the rotation on H's rows and Q's columns. */
export const HESSQR = [
  once('Q = identity'),
  loop('H', 'diag', ['c, s = givens(H.here, first(H.below))', 'rotaterows(H, here, next, c, s)', 'rotatecols(Q, here, next, c, s)'], 'fwd', 'butLast'),
];
/**
 * A player's hessenbergQR, written differently: no givens (its own c and s, kept safe at r = 0 without a
 * conditional: e = 1 when r = 0, else 0, because sign(0) = +1; one division, then two multiplications),
 * and Qᵀ gathered by rows, turned at the end.
 */
export const PLAYER_HESSENBERGQR = [
  once('Q = identity'),
  loop('H', 'diag', [
    'a = H.here', 'b = first(H.below)', 'r = sqrt(a * a + b * b)', 'e = (1 + sign(0 - r)) * 0.5',
    't = 1 / (r + e)', 'c = (a + e) * t', 's = b * t',
    'rotaterows(H, here, next, c, s)', 'rotaterows(Q, here, next, c, s)',
  ], 'fwd', 'butLast'),
  once("Q = Q'"),
];
/** §9's FLOW: arnoldi, then hessenbergQR on H with the turns in G, z = Gᵀ·(|f|, 0, …), back substitution, u = Q·y. */
export const FLOW = [
  once('m = arnoldi(f, Q, H)', 'z = 0', "first(z) = sqrt(f' * f)", 'hessenbergQR(H, G)', "z = G' * z", 'y = 0'),
  loop('H', 'diag', ['y.here = (z.here - H.right * y.below) / H.here'], 'back', 'butLast'),
  once('u = 0'),
  loop('Q', 'cols', ['u += Q.here * y.here']),
];

// ---------- SPAN (ch08): earns arnoldi ----------
const ARNOLDI_PARAMS = [V('b', 'in'), M('Q', 'out', ['n', 'k']), M('H', 'out', ['k+1', 'k+1'])];
const nines = (r, c = null) => (c === null ? new Array(r).fill(9) : Array.from({ length: r }, () => new Array(c).fill(9)));
const spanBase = fromGame(span, 1e-3, { full: true });
export const spanJob = {
  ...spanBase, routine: 'arnoldi', tiles: [],
  does: 'an orthonormal basis Q of the Krylov subspace of A and b, H with A·Q = Q·H, m its size',
  params: [...ARNOLDI_PARAMS, N('m', 'out')],
  routines: [{ name: 'arnoldi', params: ARNOLDI_PARAMS, returns: ['m'] }],
  natives: { apply: counted(spanBase.natives.apply, 'sealed') },
  reference: { arnoldi: ARNOLDI },
  // the game's tests; where the game preloads 9s (Q, v, w on 'old numbers in Q'), H gets them too
  // (v and w are temporaries here)
  tests: () => spanBase.tests().map((t) => (t.inputs.Q ? { ...t, inputs: { ...t.inputs, H: nines(t.dims.k + 1, t.dims.k + 1) } } : t)),
};

// ---------- STAIRCASE (ch04): earns hessenbergQR ----------
const HESSQR_PARAMS = [M('H', 'inout'), M('Q', 'out')];
export const staircaseJob = {
  ...fromGame(staircase, 1e-4, { full: true }), routine: 'hessenbergQR', tiles: [],
  does: 'turns an upper Hessenberg H into R, with Q·R = the H given',
  params: HESSQR_PARAMS,
  routines: [{ name: 'hessenbergQR', params: HESSQR_PARAMS, returns: [] }],
  natives: { givens },
  reference: { hessenbergQR: HESSQR },
};

// ---------- ONE-WAY FLOW (ch08): calls both ----------
export const FLOW_MEMORY = [V('f', 'in'), V('u', 'out'), M('Q', 'scratch', ['n', 'k']), M('H', 'scratch', ['k+1', 'k+1']), M('G', 'scratch', ['k+1', 'k+1']), V('z', 'scratch', ['k+1']), V('y', 'scratch', ['k+1'])];
const flowBase = fromGame(oneWayFlow, 1e-4, { full: true });
/**
 * FLOW with Krylov size k. Its memory replaces the game's scratch (Q 144×101, H 101×100, y, z, t); where
 * the game preloads 9s ('eddy 6, corners'), every array of ours but f gets 9s. limits: replaces the
 * game's limits (for the call-quota test).
 */
export function makeFlowJob(k = 64, { limits = null } = {}) {
  const K = Math.max(k + 1, 101);
  return {
    ...flowBase, routine: null, tiles: ['arnoldi', 'hessenbergQR'], dims: { k },
    limits: limits ?? flowBase.limits,
    params: FLOW_MEMORY,
    routines: [{ name: 'flow', params: FLOW_MEMORY }],
    natives: { apply: counted(flowBase.natives.apply, 'plate') },
    reference: FLOW,
    tests: () => flowBase.tests().map((t) => (t.inputs.Q
      ? { ...t, inputs: { f: t.inputs.f, u: nines(t.dims.n), Q: nines(t.dims.n, K), H: nines(K, K), G: nines(K, K), z: nines(K), y: nines(K) } }
      : t)),
  };
}
export const flowJob = makeFlowJob(64);

/** The jobs list for judging: the real list, with the three proof jobs in place of the chapter jobs of the same ids. */
export const gmresJobs = (flow = flowJob) => {
  const mine = { [spanJob.id]: spanJob, [staircaseJob.id]: staircaseJob, [flow.id]: flow };
  return JOBS.map((j) => mine[j.id] ?? j);
};
