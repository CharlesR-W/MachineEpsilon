// What the chapter files (src/frames/chapters/) are written with: parameters, blocks, test makers and
// fromGame. It must not import jobs.js, which imports the chapters.
//
// Each job earns a sign or a tile that later jobs use.
// A job: {
//   id (the game job's id in src/jobs/, where there is one), chapter, title, P (digits the machine keeps),
//   routine (name of the tile it earns; null if it earns a sign), earns (sentence shown on passing),
//   params: [{ name, kind: 'mat' | 'vec' | 'num', role: 'in' | 'out' | 'inout' | 'scratch', dims, mask }],
//   task, does (one line for its tile), fresh (what is new), accept (the passing rule, one sentence),
//   loops: kinds of block the job offers, from 'diag', 'rows', 'cols', 'entries', 'pairs', 'repeat', 'once',
//   nesting: true if a loop or repeat may hold one loop or repeat (one level deep),
//   ranges: true if loops may skip their first or last position,
//   signs, funcs, parts: extra tiles; products: the matrix products allowed (omit: all),
//   tiles: ['backsolve', …] the earned programs offered (omit: those of every job before it in JOBS),
//   natives: { name: { params, native(sub, env) → cycles, does } } supplied programs,
//   tests(): [{ name, dims: { n, … }, inputs: { … } }],
//   measure(test, state): the error as a number; passes when ≤ tol. words: how to say it.
//   reference: a program that passes, maxCost: cycle limit for one test (optional),
//   solutions: { name: { sheet, expect: 'pass' | 'fail', failsOn?: 'test name' } } other programs that
//     scripts/frames-check.mjs judges (optional).
// }
// jobs.js adds no (the running number) and fills in what is left out: tol, words, accept, loops,
// signs, funcs, parts, earns.
// Optional fields added for the platform (routines, driver, check, limits, allowance, disabled, strict,
// dims, costs, table; per test cycleCap, stepCap, calls, allowance; natives with operator or in the
// old game's form) and the rules for a job without limits: src/frames/API.md §2 and §5.
import * as fp from '../engine/fp.js';
import { makeRng } from '../engine/ref.js';
import { rowError } from '../jobs/util.js';
/** The game's table driver (one call per value, a row per value, per-value allowances), for a job that writes its own. */
export { tableDriver } from '../jobs/util.js';
import { adaptNative } from './native.js';
import { runSheet } from './lang.js';

// ---------- parameters and blocks ----------
// opts: { symmetric: true } on a masked M keeps one half of a symmetric matrix; { marks: true } on a V makes
// a column of row markers (lang.js; API.md).
export const M = (name, role = 'in', dims = ['n', 'n'], mask = null, opts = {}) => ({ name, kind: 'mat', role, dims, mask, ...opts });
export const V = (name, role = 'in', dims = ['n'], opts = {}) => ({ name, kind: 'vec', role, dims, ...opts });
export const N = (name, role = 'in') => ({ name, kind: 'num', role });
export const loop = (of, how, orders, dir = 'fwd', range = 'all') => ({ kind: 'loop', of, how, dir, range, orders });
export const once = (...orders) => ({ kind: 'once', orders });
export const repeat = (times, ...orders) => ({ kind: 'repeat', times, orders });
/** A repeat without a count: it ends when one of its own "stop if" steps holds (it must have one). */
export const until = (...orders) => ({ kind: 'repeat', times: null, orders });
/** A loop over the pairs (i, j), i < j, of the square matrix `of`: here is i, there is j (A.cross is A[i, j]). */
export const pairs = (of, orders, dir = 'fwd') => ({ kind: 'loop', of, how: 'pairs', dir, range: 'all', orders });
// A block inside a block: put a loop(…) or repeat(…) / until(…) among the orders of a loop or a repeat,
// as in loop('v', 'rows', ['t = v.here', loop('w', 'rows', ['w.here = w.here + t'])]). One level deep only;
// the job offers it with nesting: true.

// ---------- tests and measures ----------
/** The tests of a game job, for a Frames job's tests. */
export const gameTests = (src) => () => src.tests(makeRng(src.seed ?? src.id));
/** The numbers of a column in a final state. */
export const colOf = (st, name) => st.arrays[name].d.map((row) => fp.toNumber(row[0]));
/** Measure for solving a system: how far the worst equation is off. matrix(inputs) is the matrix meant. */
export const solveMeasure = (matrix) => (test, st) => rowError(matrix(test.inputs), colOf(st, 'x'), test.inputs.b);

/** Small test vectors and matrices with three-digit entries. */
export function smallTests(names, make) {
  const rng = makeRng('frames-small');
  const num = () => Math.round(rng.uniform(-9.9, 9.9) * 10) / 10 || 1.5;
  return names.map(([name, dims]) => ({ name, dims, inputs: make(dims, num) }));
}
export const vecOf = (n, num) => Array.from({ length: n }, num);
export const matOf = (m, n, num) => Array.from({ length: m }, () => vecOf(n, num));

// ---------- jobs taken from the game ----------
/**
 * The id, chapter, title, digits, tests, cycle limit and checker of a game job, to spread into a Frames
 * job. A test passes when the error the game's checker reports is at most 1; tol only turns that error
 * into the number shown to the player, so it is the job's main tolerance.
 */
// These decks already contain machine numbers. Give the game's checker the original
// inputs and a numeric copy of the final state, including any overwritten arguments.
//
// With { full: true } (DESIGN §6.2) the job also carries the game's limits, allowance, disabled, driver,
// check and table, and its supplied programs adapted to Frames records (native.js; operators unless
// operator: false). The judge then applies the game's caps, quotas and allowances and runs its driver
// and checker unchanged. The author still writes params (memory), routines and the reference.
// calls: { gameName: framesName } renames what the game's driver calls (STANDING ORDER's factor and
// solve are lufactor and lusolve here, solve being SMALL PIVOT's tile); the driver is otherwise unchanged.
// parts: (test, mem, info, gameVerdict) → [{ name, error, where? }] names what the game's check measured, each
// requirement by itself (API.md §4 "Check"): added to the check's answer ({ full: true }), and given as the
// job's explain for a measure-judged job. It never changes the verdict; if it throws, no parts are given.
const memOfState = (st) => {
  const mem = {};
  for (const [name, a] of Object.entries(st.arrays)) {
    mem[name] = a.marks ? a.d.map(([v]) => (v === null ? -1 : v)) : a.kind === 'vec' ? a.d.map(([v]) => fp.toNumber(v)) : a.d.map(row => row.map(fp.toNumber));
  }
  for (const [name, v] of Object.entries(st.scal)) mem[name] = fp.toNumber(v);
  return mem;
};
export function fromGame(src, tol, { full = false, calls = null, parts = null } = {}) {
  const job = {
    id: src.id, chapter: src.chapter, title: src.title, P: src.precision,
    tests: gameTests(src),
    maxCost: src.limits?.cyclesPerTest, tol, // a game job without limits has no cap
    measure(test, st) {
      const mem = memOfState(st);
      const verdict = src.check(test, mem, { loaded: test.inputs });
      // The game reports error as a multiple of the permitted error, even when
      // several quantities with different tolerances compete for the worst one.
      return verdict.error === undefined ? Infinity : verdict.error * tol;
    },
  };
  if (parts) {
    job.explain = (test, st) => {
      const mem = memOfState(st), info = { loaded: test.inputs };
      return parts(test, mem, info, src.check(test, mem, info));
    };
  }
  if (!full) return job;
  job.limits = { ...(src.limits || {}) };
  for (const k of ['allowance', 'driver', 'check', 'table']) if (src[k] !== undefined) job[k] = src[k];
  if (parts && src.check) job.check = withParts(src.check, parts);
  if (calls && src.driver) job.driver = function* (ctx, test) {
    const c = Object.create(ctx); // ctx's getters and methods use no `this`
    c.call = (name, bindings) => ctx.call(Object.hasOwn(calls, name) ? calls[name] : name, bindings);
    return yield* src.driver(c, test);
  };
  if (src.disabled) job.disabled = [...src.disabled];
  if (src.natives) job.natives = Object.fromEntries(Object.entries(src.natives).map(([name, r]) => [name, adaptNative(name, r)]));
  return job;
}

/**
 * A check that also names its parts: check's own answer, with parts(test, mem, info, answer) added as `parts`
 * when the answer is an object. The answer is otherwise passed on unchanged, so the verdict is the same; a
 * parts function that throws adds nothing.
 */
export function withParts(check, parts) {
  return function checkWithParts(test, mem, info) {
    const c = check(test, mem, info);
    if (!c || typeof c !== 'object' || Array.isArray(c)) return c;
    let named;
    try { named = parts(test, mem, info, c); } catch { return c; }
    return named === undefined || named === null ? c : { ...c, parts: named };
  };
}

/**
 * A parts function for fromGame from the game check's `figures` ([{ label, error }] in a fixed order; the
 * game's worstOf and ch05's eigen checks give them): names[i] names figure i, either a string or
 * { name, where(mem, test) } (where's answer as for a part). Figures past the end of names get no part.
 */
export const figureParts = (names) => (test, mem, info, c) => (c.figures || []).flatMap((f, i) => {
  const n = names[i];
  if (!n) return [];
  const where = typeof n === 'object' && n.where ? n.where(mem, test) : undefined;
  return [{ name: typeof n === 'string' ? n : n.name, error: f.error, ...(where ? { where } : {}) }];
});
/**
 * Where columns 0 to m − 1 of Q are furthest from orthonormal, for a part's where: { columns: [i, j] } for the
 * pair whose dot product is furthest from 0, or { columns: [i] } when column i's length is furthest from 1.
 */
export function orthoWhere(Q, m = Q[0]?.length ?? 0) {
  let worst = -1, at = [0];
  for (let i = 0; i < m; i++) {
    for (let j = i; j < m; j++) {
      let d = 0;
      for (const row of Q) d += row[i] * row[j];
      const off = Math.abs(d - (i === j ? 1 : 0));
      const e = Number.isNaN(off) ? Infinity : off;
      if (e > worst) { worst = e; at = i === j ? [i] : [i, j]; }
    }
  }
  return { columns: at };
}

// ---------- supplied programs written in Frames ----------
/**
 * Run a sheet written in Frames inside a supplied program. Returns what the program should add to its own
 * cost: 0 while a test runs, because the sheet's steps were already charged on the test's meter as they ran
 * (env.meter is shared with the caller); the sheet's cost when there is no meter (a supplied program called
 * on its own). Returning run.cost under a meter charged every step twice, once more per level of nesting.
 */
export function runWritten(sheet, st, env) {
  const run = runSheet(sheet, st, env, { trace: false });
  if (run.error) throw run.error;
  return env.meter ? 0 : run.cost;
}
/** A supplied program written in Frames itself (a stand-in for a tile, or a player program a driver calls). */
export const written = (params, does, sheet) => ({ params, does, native: (sub, env) => runWritten(sheet, sub, env) });
