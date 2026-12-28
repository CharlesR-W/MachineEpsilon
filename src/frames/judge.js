// Frames — judging a program on a job's tests (DESIGN §6).
//
//   testRun(job, program, test, { saved, jobs, trace, tape, drift, ceiling }) → Run (run.js), plus
//       run.verdict() → TestVerdict, once the run is over
//   judgeJob(job, program, { saved, jobs, onTest })            → JobVerdict (synchronous)
//   judgeJobAsync(job, program, { saved, jobs, signal, sliceMs, onTest }) → Promise<JobVerdict>
//   testsOf(job)                                              → the job's tests, made once
//
// `jobs` is the list of jobs the program's tiles come from (default JOBS); a job that is not in it (a
// proof fixture) comes after every job in it. A test without job.driver loads memory and runs the job's
// routine once; with one, the driver runs as in the old game (src/engine/API.md §2.5, §10) with ctx.
// A job with job.check is checked as in the old game; without, by job.measure(test, state) as before.
//
// Limits (§6.2) apply as in src/engine/runner.js to a job that has job.limits; a job in the prototype
// format (maxCost only) is judged as before. disabled and strict always apply.
//
// No DOM and no Node-only API here.
import * as fp from '../engine/fp.js';
import { frozenCopy, checkRow, thinRows, deckAllowance } from '../engine/platform.js';
import { execSheet, callRoutine, makeState, makeEnv, FrameError, sheetSize, markIn, patternOf } from './lang.js';
import { Run } from './run.js';
import { registry, tilesFor, checkOffered, programRoutines } from './tiles.js';
import { JOBS } from './jobs.js'; // read only inside functions (jobs.js imports this module)

const ERROR_SLACK = 8 * Number.EPSILON; // as runner.js settleError
const settleError = (e) => (e > 1 && e <= 1 + ERROR_SLACK ? 1 : e);
/** Fault kinds that are a broken limit rather than a fault of the program. */
const LIMIT_KINDS = new Set(['cycle-cap', 'call-quota', 'disabled', 'registers', 'step-cap', 'not-offered', 'cancelled']);

/** ctx.fail: the driver's judgement that the test failed (not a machine fault). */
class DriverFailure extends Error {}

// ---------- tests ----------
const TESTS = new WeakMap();
/** The tests of a job, made once per job object. */
export function testsOf(job) {
  let t = TESTS.get(job);
  if (!t) TESTS.set(job, (t = job.tests()));
  return t;
}

// ---------- once per job and program ----------
const mainName = (job) => job.routine ?? job.routines?.[0]?.name ?? 'main';
/**
 * What every test of one judging shares: the callable records, the program as routines, the
 * signatures of the player's routines, the strict refusal.
 */
function prepare(job, program, { saved = {}, jobs } = {}) {
  const list = jobs || JOBS;
  const { routines, operators } = tilesFor(job, saved, list);
  const programMap = programRoutines(job, program);
  const main = mainName(job);
  const signatures = {};
  for (const r of job.routines || []) signatures[r.name] = { params: r.params, returns: r.returns };
  if (!Object.hasOwn(signatures, main) && job.params) signatures[main] = { params: job.params };
  let refusal = null;
  if (job.strict) {
    const uses = checkOffered(job, program, list);
    if (uses.length) {
      const u = uses[0], kind = u.kind === 'disabled' ? 'disabled' : 'not-offered';
      // "Step 2 of the steps outside a loop uses sqrt, which this job does not offer."
      const message = u.message;
      refusal = { kind, message, detail: message.replace(/^.*? uses /, 'it uses '), where: { routine: u.routine, block: u.block, step: u.step, position: null }, uses };
    }
  }
  // tiles not offered because the job that earns them has an authoring error (registry): a fault naming one says so
  const withheld = registry(list).withheld;
  return { job, program, programMap, main, routines, operators, signatures, refusal, list, withheld };
}

function quotasOf(job, test, P) {
  const limits = job.limits || {};
  if (!limits.calls && !test.calls) return null;
  const q = { ...(limits.calls || {}), ...(test.calls || {}) };
  for (const [name, n] of Object.entries(q)) {
    if (!Number.isInteger(n) || n < 0) throw new Error(`job ${job.id}, test '${test.name}': the call quota of ${name} must be a whole number ≥ 0, got ${n}`);
    const known = Object.hasOwn(P.routines, name) || Object.hasOwn(P.operators, name) || Object.hasOwn(P.programMap, name)
      || (job.routines || []).some((r) => r.name === name) || name === P.main;
    if (!known) throw new Error(`job ${job.id}, test '${test.name}': a call quota names ${name}, and nothing of that name can be called`);
  }
  return q;
}

// ---------- memory as plain numbers ----------
// An entry with nothing stored in it yet (a scratch array the test did not load; lang.js `unset`) holds
// 0, and drivers and checkers read it as 0.
function plainArray(a) {
  if (a.marks) return a.d.map(([v]) => (v === null ? -1 : v)); // a column of row markers: rows from 0, −1 for none
  return a.kind === 'vec' ? a.d.map((row) => fp.toNumber(row[0])) : a.d.map((row) => row.map(fp.toNumber));
}
/** Memory as the old checkers see it: vectors number[], matrices number[][], numbers. */
export function memOf(st) {
  const mem = {};
  for (const [name, a] of Object.entries(st.arrays)) if (!a.temp && !a.hidden) mem[name] = plainArray(a); // a hidden matrix has no entries
  for (const [name, v] of Object.entries(st.scal)) mem[name] = fp.toNumber(v);
  return mem;
}

// ---------- the driver's ctx (API.md §2.5, §10.1) ----------
function makeCtx(T) {
  const { state, env, meter, test, job } = T;
  const P = env.P;
  const callable = (name) => Object.hasOwn(T.programMap, name) || Object.hasOwn(env.routines, name)
    || Object.hasOwn(env.operators, name) || (job.routines || []).some((r) => r.name === name);
  return {
    test, p: P, dims: { ...(job.dims || {}), ...(test.dims || {}) },
    get cycles() { return meter.cycles; },
    get steps() { return meter.steps; },
    fail(message) { throw new DriverFailure(String(message)); },
    read(name) {
      if (Object.hasOwn(state.arrays, name)) return state.arrays[name].hidden ? undefined : plainArray(state.arrays[name]);
      return Object.hasOwn(state.scal, name) ? fp.toNumber(state.scal[name]) : undefined;
    },
    load(name, values) {
      const a = Object.hasOwn(state.arrays, name) ? state.arrays[name] : null;
      if (!a) {
        if (typeof values !== 'number' && typeof values !== 'string') throw new Error(`load: no memory array '${name}'`);
        state.scal[name] = fp.fromValue(Number(values), P);
        return;
      }
      if (a.hidden) throw new Error(`load: '${name}' is hidden, and has no entries to load`);
      if (!values || values.length !== a.r) throw new Error(`load: '${name}' has ${a.r} ${a.kind === 'vec' ? 'entries' : 'rows'}, and ${values ? values.length : 0} were given`);
      for (let i = 0; i < a.r; i++) {
        if (a.marks) { a.d[i][0] = markIn(values[i], name); continue; }
        if (a.kind === 'vec') { a.d[i][0] = fp.fromValue(values[i], P); continue; }
        if (!values[i] || values[i].length !== a.c) throw new Error(`load: row ${i} of '${name}' needs ${a.c} numbers`);
        for (let j = 0; j < a.c; j++) a.d[i][j] = fp.fromValue(values[i][j], P);
      }
      if (a.unset) delete a.unset; // every entry now holds a number
      if (a.sparse) a.sparse = patternOf(a.d, a.r, a.c); // the pattern is what arrived
    },
    get state() { return T.runState; },
    keep(record) { T.table.push(checkRow(record)); },
    publish(name, value) {
      if (typeof name !== 'string' || !name) throw new Error('ctx.publish(name, value): name must be a non-empty string');
      T.published[name] = frozenCopy(value);
    },
    array(name) {
      if (!Object.hasOwn(state.arrays, name) || state.arrays[name].hidden) return undefined;
      const a = state.arrays[name];
      return {
        name, kind: a.kind, rows: a.r, cols: a.c, length: a.r,
        get: (i, j = 0) => (a.marks ? a.d[i][0] ?? -1 : fp.toNumber(a.d[i][a.kind === 'vec' ? 0 : j])),
        toPlain: () => plainArray(a),
      };
    },
    view(name, rows = null, cols = null) {
      const a = Object.hasOwn(state.arrays, name) ? state.arrays[name] : null;
      if (!a) throw new Error(`view: no memory array '${name}'`);
      const check = (sel, n, what) => {
        if (sel === null) return;
        const [lo, hi] = typeof sel === 'number' ? [sel, sel + 1] : sel;
        if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 0 || hi > n || hi < lo) throw new Error(`view: ${what} ${JSON.stringify(sel)} is out of range for '${name}' (size ${n})`);
      };
      if (a.kind === 'vec' && cols !== null) throw new Error(`view: '${name}' is a vector; give only rows`);
      check(rows, a.r, 'rows');
      if (a.kind !== 'vec') check(cols, a.c, 'cols');
      return { name, rows, cols };
    },
    /** yield* ctx.call(name, bindings): named bindings store the results; a positional array returns them. */
    *call(name, bindings = {}) {
      if (!callable(name)) throw new Error(`driver: unknown routine '${name}'`);
      callStep(T);
      const s0 = meter.steps;
      const { returns } = yield* callRoutine(name, bindings, state, env);
      T.returns[name] = (T.returns[name] || 0) + 1;
      if (meter.steps === s0) yield -1; // a supplied program made no step: let a slice end here
      return Array.isArray(bindings) ? returns.map(fp.toNumber) : undefined;
    },
  };
}

// ---------- one test ----------
function* testGen(T) {
  if (T.refusal) {
    const f = new FrameError(T.refusal.detail, null, T.refusal.kind);
    f.where = T.refusal.where;
    f.message = T.refusal.message;
    throw f;
  }
  T.loaded = memOf(T.state);
  try {
    if (T.job.driver) T.result = yield* T.job.driver(T.ctx, T.test);
    else {
      const env = { ...T.env, routine: T.main };
      // the results the main routine's signature declares start at 0, as in a call (lang.js callRoutine)
      for (const name of T.seed) if (!Object.hasOwn(T.state.scal, name)) T.state.scal[name] = fp.fromInt(0, T.job.P);
      callStep(T); // the old runner's default driver calls the routine: one step
      const r = yield* execSheet(T.programMap, T.state, env);
      T.result = r.returns.map((v) => (v === undefined ? null : fp.toNumber(v))); // as ctx.call gives them
    }
  } catch (e) {
    // the game's ctx.fail texts may start in lower case (src/jobs): the player reads a capital
    if (e instanceof DriverFailure) { T.driverFailure = e.message ? e.message[0].toUpperCase() + e.message.slice(1) : e.message; return; }
    throw e;
  }
  T.finished = true;
}

function stepCapFault(cap, stated) {
  const steps = `${cap} step${cap === 1 ? '' : 's'}`;
  return new FrameError(stated ? `Over the step limit for this job: at most ${steps} on this test` : `Over the limit of ${steps} for one test`, null, 'step-cap');
}
/**
 * A driver's ctx.call (and, without a driver, the run of the main routine) is a step, as in the old
 * runner (src/engine/API.md §2.5, §6.12): charged before the routine starts and checked against the
 * step cap then (runner.js: steps += 1, checkCaps, invoke). A supplied program called by the driver
 * thus counts one step; called from a step, it is part of that step.
 */
function callStep(T) {
  const m = T.meter;
  m.steps++;
  if (T.stepCap != null && m.steps + m.idle > T.stepCap) throw stepCapFault(T.stepCap, T.stepsStated);
}

/**
 * The step cap (old runner: test.stepCap, else limits.stepsPerTest), checked after every step. An inner
 * block that ran no step (meter.idle, lang.js) counts against it as one, though it is not a step.
 */
function* stepCapped(gen, meter, cap, stated) {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
    if (meter.steps + meter.idle > cap) throw stepCapFault(cap, stated);
    yield r.value;
  }
}

/**
 * One test as a Run (run.js), plus run.verdict(). ceiling replaces the test's cycle cap. `prepared`
 * (internal) is what judgeJob shares between tests.
 */
export function testRun(job, program, test, opts = {}) {
  const { trace = null, tape = null, drift = null, ceiling } = opts;
  const P = opts.prepared || prepare(job, program, opts);
  const limits = job.limits || null;
  const allowance = limits ? deckAllowance(job, test) : null;
  const cap = !limits ? (job.maxCost ?? Infinity)
    : test.cycleCap ?? (allowance != null ? 5 * allowance : limits.cyclesPerTest ?? job.maxCost ?? 1e9);
  const stepCap = limits ? (test.stepCap ?? limits.stepsPerTest ?? null) : null;
  const quotas = limits ? quotasOf(job, test, P) : null;
  const state = makeState(job.params || [], test, job.P, job.dims);
  const T = {
    job, test, programMap: P.programMap, main: P.main, refusal: P.refusal, state,
    runState: {}, table: [], published: {}, returns: {}, result: undefined, loaded: null,
    driverFailure: null, finished: false, allowance, cap, capFromAllowance: !!limits && test.cycleCap == null && allowance != null,
    stepCap, stepsStated: !!(limits && limits.stepsStated), quotas, withheld: P.withheld,
  };
  // the main routine's results (its `out` numbers, or the names its signature returns): they are the
  // run's result and do not count against limits.registers
  const sig = P.signatures[P.main];
  const returns = !sig ? [] : Array.isArray(sig.returns) ? sig.returns.map(String)
    : (sig.params || []).filter((q) => q.kind === 'num' && q.role === 'out').map((q) => q.name);
  const env = makeEnv({
    P: job.P, routines: P.routines, operators: P.operators, program: P.programMap, signatures: P.signatures,
    products: job.products, costs: job.costs, disabled: job.disabled, ceiling: cap, quotas,
    registers: limits ? limits.registers ?? null : null, returns,
  });
  env.judge = { test, job: job.id, state: T.runState }; // what an old supplied program's io sees (native.js)
  env.dims = { ...(job.dims || {}), ...(test.dims || {}) }; // sizes for the working arrays of the player's own routines
  T.env = env; T.meter = env.meter;
  T.seed = sig && Array.isArray(sig.returns) ? returns : []; // declared results (not old `out` numbers)
  T.ctx = makeCtx(T);
  let gen = testGen(T);
  if (stepCap != null) gen = stepCapped(gen, env.meter, stepCap, T.stepsStated);
  const run = new Run(gen, { state, env, meter: env.meter, ceiling, trace, tape, drift });
  run.test = test;
  run.verdict = () => verdictOf(T, run);
  return run;
}

// ---------- verdicts (§6.3) ----------
/**
 * A check's answer as a verdict. Accepted: true or false; or an object with a boolean `ok`, a numeric
 * `error` ≥ 0 (Infinity allowed), or `quantity` and `tolerance` (finite, ≥ 0), with `label` and `message`
 * beside them. Anything else (nothing, {}, an array, a Promise, misspelt fields, a field of the wrong
 * type) is invalid: the test is not judged and checkError says why.
 */
function normalizeCheck(c) {
  if (c === true || c === false) c = { ok: c };
  if (c === undefined || c === null) return invalid('check returned nothing');
  if (typeof c !== 'object') return invalid(`check returned ${typeof c} ${String(c)}`);
  if (Array.isArray(c)) return invalid('check returned an array');
  if (typeof c.then === 'function') return invalid('check returned a Promise (a check must answer at once)');
  const has = (k) => c[k] !== undefined && c[k] !== null;
  if (has('ok') && typeof c.ok !== 'boolean') return invalid(`ok is ${String(c.ok)}, not true or false`, c);
  if (has('error') && (typeof c.error !== 'number' || Number.isNaN(c.error) || c.error < 0)) return invalid(`error is ${String(c.error)}`, c);
  const bad = (v) => v !== undefined && v !== null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0);
  for (const k of ['quantity', 'tolerance']) if (bad(c[k])) return invalid(`${k} is ${String(c[k])}`, c);
  if (has('quantity') !== has('tolerance') && !has('error') && !has('ok')) return invalid(`${has('quantity') ? 'quantity' : 'tolerance'} is given without ${has('quantity') ? 'tolerance' : 'quantity'}`, c);
  if (!has('ok') && !has('error') && !has('quantity')) {
    const keys = Object.keys(c);
    return invalid(`it has none of ok, error, or quantity with tolerance${keys.length ? ` (it has ${keys.join(', ')})` : ''}`, c);
  }
  let error = c.error;
  if (error === undefined || error === null) {
    if (typeof c.quantity === 'number' && typeof c.tolerance === 'number') error = c.tolerance > 0 ? c.quantity / c.tolerance : (c.quantity === 0 ? 0 : Infinity);
    else error = c.ok === false ? Infinity : 0;
  }
  error = settleError(error);
  const out = { ok: c.ok !== false && error <= 1, error, quantity: c.quantity ?? null, tolerance: c.tolerance ?? null, label: c.label ?? null, message: c.message ?? '' };
  if (c.parts !== undefined && c.parts !== null) Object.assign(out, partsOf(c.parts));
  return out;
}
/**
 * A check's `parts` (§4): [{ name, error, where? }], each requirement by a plain name, its error as a multiple
 * of its own allowance, and where it is worst (a phrase, or { rows | columns | entries: [indices from 0], of? }).
 * Only ever passed on: the verdict's ok and error stay the check's. Malformed entries are left out, and
 * partsError says which for the author; a test never fails because of them.
 */
const INDEX_KEYS = ['rows', 'columns', 'entries'];
function partOf(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return 'not an object';
  if (typeof p.name !== 'string' || !p.name.trim()) return 'name is not a nonempty string';
  if (typeof p.error !== 'number' || Number.isNaN(p.error) || p.error < 0) return `error is ${String(p.error)}`;
  const part = { name: p.name.trim(), error: p.error };
  const w = p.where;
  if (typeof w === 'string' && w.trim()) part.where = w.trim();
  else if (w && typeof w === 'object' && !Array.isArray(w)) {
    const keys = INDEX_KEYS.filter((k) => w[k] !== undefined);
    if (keys.length !== 1) return 'where needs exactly one of rows, columns or entries';
    const at = w[keys[0]];
    if (!Array.isArray(at) || !at.length || !at.every((i) => Number.isInteger(i) && i >= 0)) return `where.${keys[0]} is not a list of indices from 0`;
    if (w.of !== undefined && (typeof w.of !== 'string' || !w.of)) return 'where.of is not a name';
    part.where = { [keys[0]]: at.slice(), ...(w.of ? { of: w.of } : {}) };
  } else if (w !== undefined && w !== null) return `where is ${String(w)}`;
  return part;
}
function partsOf(raw) {
  if (!Array.isArray(raw)) return { partsError: 'parts is not an array' };
  const parts = [], bad = [];
  raw.forEach((p, i) => { const r = partOf(p); if (typeof r === 'string') bad.push(`parts[${i}]: ${r}`); else parts.push(r); });
  return { ...(parts.length ? { parts } : {}), ...(bad.length ? { partsError: bad.join('; ') } : {}) };
}
// A check that throws or answers nonsense is the job's fault: checkError says what for the author, and
// the player is told only that the test could not be judged.
const UNJUDGED = "This test could not be judged: the job's check went wrong.";
function invalid(why, c = {}) {
  const msg = `invalid check verdict: ${why}`;
  return { ok: false, error: Infinity, quantity: null, tolerance: null, label: c.label ?? null, message: UNJUDGED, checkError: msg };
}

/** The check of a finished test: the old game's check, else the job's measure. */
function checkOf(T) {
  const { job, test, meter } = T;
  if (typeof job.check === 'function') {
    const info = {
      loaded: T.loaded, result: T.result, p: job.P, dims: test.dims, cycles: meter.cycles, steps: meter.steps, finished: T.finished,
      calls: { ...meter.calls }, returns: { ...T.returns },
      state: structuredClone(T.runState), table: Object.freeze(T.table.slice()), published: Object.freeze({ ...T.published }),
    };
    let c;
    try { c = normalizeCheck(job.check(test, memOf(T.state), info)); } catch (e) {
      const msg = `check failed: ${String((e && e.message) || e)}`;
      return { ok: false, error: Infinity, quantity: null, tolerance: null, label: null, message: UNJUDGED, checkError: msg };
    }
    return { ...c, value: job.tol != null ? c.error * job.tol : c.error };
  }
  let value;
  try { value = job.measure(test, T.state); } catch { value = Infinity; }
  if (typeof value !== 'number' || Number.isNaN(value)) value = Infinity;
  const tol = job.tol ?? 0.03;
  const error = settleError(tol > 0 ? value / tol : value === 0 ? 0 : Infinity);
  const out = { ok: value <= tol, error, value, quantity: value, tolerance: tol, label: null, message: '' };
  // A measure-judged job may name what failed: job.explain(test, state) → parts, asked only of a failed test.
  if (!out.ok && typeof job.explain === 'function') {
    try { Object.assign(out, partsOf(job.explain(test, T.state))); } catch (e) { out.partsError = `explain failed: ${String((e && e.message) || e)}`; }
  }
  return out;
}

const fmt = (x) => (Number.isFinite(x) ? Number(x.toPrecision(3)).toString() : String(x));

function faultInfo(f, T) {
  const kind = f instanceof FrameError ? f.kind : 'arithmetic';
  let detail = f.detail ?? f.message, message = f.message;
  if (kind === 'cycle-cap' && T.capFromAllowance && f instanceof FrameError && !/allowance/.test(f.detail)) {
    f.detail = `${f.detail}, five times this test's allowance of ${T.allowance}`;
    f.compose();
    detail = f.detail; message = f.message;
  }
  // "No program is called arnoldi: span, which earns it, has an authoring error (…)"
  const name = f instanceof FrameError && /^No program is called (\S+)$/.exec(f.detail)?.[1];
  const held = name && T.withheld && Object.hasOwn(T.withheld, name) ? T.withheld[name] : null;
  if (held) {
    f.detail = `${f.detail}: ${held.id}, which earns it, has an authoring error (${held.message})`;
    f.compose();
    detail = f.detail; message = f.message;
  }
  const w = f.where;
  return {
    kind, message, detail,
    where: w ? { routine: w.routine, block: w.block, step: w.step ?? null, position: w.position ?? null, ...(w.inner ? { inner: { step: w.inner.step ?? null, position: w.inner.position ?? null } } : {}) } : null,
    trail: (f.trail || []).map((t) => t.routine),
    gameKind: f.gameKind,
  };
}

/**
 * A verdict's table: { total, rows } (rows thinned for display by job.table), and, worked out from every
 * row before thinning, worst: the WORST rows with the largest |row[by]|, largest first (thinning keeps one
 * row per stretch, so the worst few may not all be among rows), and over: how many rows have |row[by]|
 * over job.tol (not a number, or NaN, counts as over; null when the job has no numeric tol).
 */
const WORST = 8;
function tableOfRun(all, job) {
  const by = job.table?.by ?? 'error', tol = job.tol;
  const score = (r) => { const v = r[by]; return typeof v !== 'number' ? -1 : Number.isFinite(v) ? Math.abs(v) : Infinity; };
  const worst = [];
  for (const r of all) {
    const s = score(r);
    if (worst.length === WORST && s <= score(worst[WORST - 1])) continue;
    let at = worst.length;
    while (at > 0 && score(worst[at - 1]) < s) at--;
    worst.splice(at, 0, r);
    if (worst.length > WORST) worst.pop();
  }
  const over = typeof tol === 'number' && Number.isFinite(tol) ? all.reduce((n, r) => n + (typeof r[by] === 'number' && Math.abs(r[by]) <= tol ? 0 : 1), 0) : null;
  return { total: all.length, rows: thinRows(all, job.table || {}), worst, over };
}

function verdictOf(T, run) {
  if (run.running) throw new Error('Frames: verdict() is for a run that is over; finish it first');
  if (run.error) throw run.error;
  const m = T.meter, cycles = m.cycles;
  const base = {
    name: T.test.name, ok: false, error: Infinity, value: Infinity, time: cycles, cost: cycles, steps: m.steps,
    calls: { ...m.calls }, cap: T.cap, allowance: T.allowance, fault: null, broken: null, message: '',
    result: T.result, table: T.table.length ? tableOfRun(T.table, T.job) : null,
    published: Object.freeze({ ...T.published }),
  };
  if (T.quotas) base.quotas = { ...T.quotas };
  if (run.status === 'cancelled' || run.status === 'fault') {
    const fault = faultInfo(run.fault, T);
    return { ...base, fault, broken: LIMIT_KINDS.has(fault.kind) ? fault.kind : 'fault', message: fault.message };
  }
  if (T.driverFailure != null) return { ...base, broken: 'error', message: T.driverFailure, driverFailure: T.driverFailure };
  const c = checkOf(T);
  const v = { ...base, ok: c.ok, error: c.error, value: c.value, quantity: c.quantity, tolerance: c.tolerance, label: c.label, message: c.message };
  if (c.checkError) v.checkError = c.checkError;
  if (c.parts) v.parts = c.parts;
  if (c.partsError) v.partsError = c.partsError;
  if (!c.ok) {
    v.broken = 'error';
    if (!v.message) {
      v.message = Number.isFinite(c.error) ? `The answer is off by ${fmt(c.error)} times what is allowed.`
        : typeof T.job.check === 'function' ? 'The answer does not pass this test.'
          : 'The answer could not be measured: a result is missing or is not a finite number.';
    }
  }
  if (T.allowance != null && cycles > T.allowance) {
    v.ok = false; v.broken = 'allowance'; v.overAllowance = true;
    v.message = `${cycles} cycles, over this test's allowance of ${T.allowance}. ${v.message || ''}`.trimEnd();
  }
  if (v.ok && !v.message) v.message = `Passed in ${cycles} cycle${cycles === 1 ? '' : 's'}.`;
  return v;
}

/** The verdict of a whole job from its test verdicts. */
function jobVerdict(P, tests, { cancelled = false } = {}) {
  const job = P.job, limits = job.limits || {};
  const time = tests.reduce((s, t) => s + t.time, 0), size = sheetSize(P.program);
  const broken = [];
  for (const t of tests) if (t.broken && !broken.includes(t.broken)) broken.push(t.broken);
  const msgs = [];
  const firstBad = tests.find((t) => !t.ok);
  if (firstBad) msgs.push(`On the test "${firstBad.name}": ${firstBad.message}`);
  if (limits.size != null && size > limits.size) {
    broken.push('size');
    msgs.push(`The program has ${size} steps, and this job allows at most ${limits.size}.`);
  }
  if (limits.cycles != null && time > limits.cycles) {
    broken.push('time');
    msgs.push(`The tests took ${time} cycles in all, and this job allows at most ${limits.cycles}.`);
  }
  if (cancelled && !broken.includes('cancelled')) broken.push('cancelled');
  const ok = !cancelled && !broken.length && tests.every((t) => t.ok);
  return {
    ok, tests, decks: tests, time, size, error: Math.max(0, ...tests.map((t) => t.error)), broken,
    message: ok ? `Passed every test: ${time} cycle${time === 1 ? '' : 's'} in all, ${size} step${size === 1 ? '' : 's'}.` : msgs.join(' ') || 'The run was stopped.',
    limits: { size: limits.size ?? null, cycles: limits.cycles ?? null, cyclesPerTest: limits.cyclesPerTest ?? job.maxCost ?? null },
    cancelled,
  };
}

/** Every test, synchronously. onTest(verdict, i) after each. */
export function judgeJob(job, program, { saved = {}, jobs, onTest } = {}) {
  const P = prepare(job, program, { saved, jobs });
  const tests = testsOf(job).map((test, i) => {
    const run = testRun(job, program, test, { prepared: P });
    run.finish();
    const v = run.verdict();
    if (onTest) onTest(v, i);
    return v;
  });
  return jobVerdict(P, tests);
}

/**
 * Every test, a slice at a time (at most sliceMs between turns of the event loop). An aborted signal
 * stops the test running; the verdict then has cancelled: true, ok: false and the tests judged so far
 * (the stopped one with broken 'cancelled'). between(i, verdict), if given, is awaited after test i is
 * judged and before the next starts (not after the last): a caller can wait there for anything it needs
 * to do between tests; the signal is looked at again once it resolves.
 */
export async function judgeJobAsync(job, program, { saved = {}, jobs, signal = null, sliceMs = 8, onTest, between = null } = {}) {
  const P = prepare(job, program, { saved, jobs });
  const tests = [], all = testsOf(job);
  for (const [i, test] of all.entries()) {
    if (signal && signal.aborted) return jobVerdict(P, tests, { cancelled: true });
    const run = testRun(job, program, test, { prepared: P });
    await run.finishAsync({ sliceMs, signal });
    const v = run.verdict();
    tests.push(v);
    if (onTest) onTest(v, i);
    if (run.status === 'cancelled') return jobVerdict(P, tests, { cancelled: true });
    await new Promise((res) => setTimeout(res, 0));
    if (between && i + 1 < all.length) await between(i, v);
  }
  return jobVerdict(P, tests);
}
