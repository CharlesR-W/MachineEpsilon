// The composition proof (DESIGN §9), now on the chapter jobs themselves: ONE-WAY FLOW (ch08) is GMRES from
// three earned tiles, judged on the game's own tests, checker and limits.
//   SPAN       earns m = arnoldi(A, b, Q, H)    A hidden, Q [n,k], H [k+1,k]   (ch08)
//   STAIRCASE  earns hessenbergQR(H, g)         H [k+1,k], g [k+1]             (ch04)
//   TRIANGLE   earns backsolve(U, b, x)         U and b tall                   (ch01)
//   ONE-WAY FLOW calls all three: m = arnoldi(A, f, Q, H), g = (|f|, 0, …), hessenbergQR(H, g),
//                backsolve(H, g, y), u = Q * y.
// This file adds only counters on the two operators, ONE-WAY FLOW with another Krylov size k (for the
// sweep) and a "player" program for arnoldi and for hessenbergQR, written differently from the chapter's
// references, which must pass their own jobs and compose just as well. Judge with jobs: gmresJobs(…).
import { JOBS } from '../../src/frames/jobs.js';
import { once, loop } from '../../src/frames/kit.js';

const byId = (id) => JOBS.find((j) => j.id === id);

// ---------- operators, counted ----------
/** Products since the last reset: SPAN's sealed apply and ONE-WAY FLOW's plate apply. */
export const opCalls = { sealed: 0, plate: 0 };
export const resetOpCalls = () => { opCalls.sealed = 0; opCalls.plate = 0; };
const counted = (rec, key) => ({ ...rec, native: (sub, env, info) => { opCalls[key]++; return rec.native(sub, env, info); } });

// ---------- the jobs ----------
const span = byId('span'), flow = byId('one-way-flow');
export const spanJob = { ...span, natives: { ...span.natives, apply: counted(span.natives.apply, 'sealed') } };
export const staircaseJob = byId('staircase');
const nines = (r, c = null) => (c === null ? new Array(r).fill(9) : Array.from({ length: r }, () => new Array(c).fill(9)));
/**
 * ONE-WAY FLOW with Krylov size k (the chapter's is 64). Where the chapter preloads 9s ('eddy 6, corners'),
 * they are made again at size k. limits: in place of the game's (for the call-quota test).
 */
export function makeFlowJob(k = 64, { limits = null } = {}) {
  return {
    ...flow, dims: { k }, limits: limits ?? flow.limits,
    natives: { ...flow.natives, apply: counted(flow.natives.apply, 'plate') },
    tests: () => flow.tests().map((t) => {
      const n = t.dims.n, dims = { ...t.dims, k };
      if (!t.inputs.Q) return { ...t, dims };
      return { ...t, dims, inputs: { f: t.inputs.f, u: nines(n), Q: nines(n, k), H: nines(k + 1, k), g: nines(k + 1), y: nines(k), W: nines(n, k), r: nines(n) } };
    }),
  };
}
export const flowJob = makeFlowJob(64);

/** The jobs list for judging: the real list, with the counted jobs in place of the chapter jobs of the same ids. */
export const gmresJobs = (f = flowJob) => {
  const mine = { [spanJob.id]: spanJob, [f.id]: f };
  return JOBS.map((j) => mine[j.id] ?? j);
};

// ---------- the programs ----------
/** SPAN's reference: two passes of Gram–Schmidt per column, stopping when the new part is ≤ 10⁻³·|A·q|. */
export const ARNOLDI = span.reference;
/** §9's arnoldi as written there: the stop relative to |b|, taken once. It fails SPAN on two tests. */
export const ARNOLDI_S9 = [
  once('H = 0', 'w = b', 'a = norm(b)', 's = a', 'm = 0'),
  loop('Q', 'cols', [
    'Q.here = w / s', 'w = A * Q.here',
    "H.hereUp = Q.hereLeft' * w", 'w -= Q.hereLeft * H.hereUp',
    "d = Q.hereLeft' * w", 'w -= Q.hereLeft * d', 'H.hereUp += d',
    's = norm(w)', 'first(H.below) = s', 'm += 1', 'stop if s <= 0.001 * a',
  ]),
];
/**
 * A player's arnoldi, written differently: the next column waits in a temporary q, made at the end of
 * a pass (so the stop comes before any division) by one division and n multiplications (other
 * rounding than w / s); each cleaning pass has its own temporary, and H's column is written once, as
 * their sum.
 */
export const PLAYER_ARNOLDI = [
  once('H = 0', 'w = b', "s = sqrt(b' * b)", 't = 1 / s', 'q = b * t', 'm = 0'),
  loop('Q', 'cols', [
    'Q.here = q', 'w = A * Q.here', "a = sqrt(w' * w)",
    "d = Q.hereLeft' * w", 'w -= Q.hereLeft * d',
    "e = Q.hereLeft' * w", 'w -= Q.hereLeft * e',
    'H.hereUp = d + e', "s = sqrt(w' * w)", 'first(H.below) = s',
    'm += 1', 'stop if s <= 0.001 * a', 't = 1 / s', 'q = w * t',
  ]),
];
/** STAIRCASE's reference: givens per column, the rotation on H's rows and g together. */
export const HESSQR = staircaseJob.reference;
/**
 * A player's hessenbergQR, written differently: no givens (its own c and s, kept safe at r = 0 without a
 * conditional: e = 1 when r = 0, else 0, because sign(0) = +1; one division, then two multiplications),
 * and g turned by a rotation of its own.
 */
export const PLAYER_HESSENBERGQR = [
  loop('H', 'diag', [
    'a = H.here', 'b = first(H.below)', 'r = sqrt(a * a + b * b)', 'e = (1 + sign(0 - r)) * 0.5',
    't = 1 / (r + e)', 'c = (a + e) * t', 's = b * t',
    'rotaterows(H, here, next, c, s)', 'rotaterows(g, here, next, c, s)',
  ]),
];
/** ONE-WAY FLOW's reference: GMRES from the three tiles. */
export const FLOW = flow.reference;
