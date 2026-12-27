// Frames — running a program a slice at a time, and its trace (DESIGN §3.2, §3.3).
//
// A Run drives a generator from lang.js (execSheet / callRoutine) or a driver written around them. The
// generator yields once after every step at any depth: a number ≥ 0 is a stop (a step of the player's
// own program, numbered for the whole test), -1 a step inside a tile or supplied program.
//
// The trace keeps, for a window of stops, what changed in memory at each stop. It finds the changes by
// comparing memory with its own copy of the previous stop (machine numbers are immutable, so comparing
// references is exact), so it sees every writer: the step, a tile, a supplied program, a driver loading
// numbers between calls, an array made, resized or dropped. "Memory" is the run's `state` (the top level);
// a step inside one of the player's routines shows there once it reaches caller memory (whole arrays at
// once, parts when the routine returns). The record's `numbers` holds that routine's own numbers.
//
// Two instruments, both off by default and free when off (DESIGN §3.4): the tape (one entry per
// arithmetic operation, through env.hooks.op) and drift (how far each machine number is from its float64
// shadow Real.s, which follows the same operations without the machine's rounding).
//
// No DOM and no Node-only API here.

import { FrameError, openedCall, IDLE, signatureOf } from './lang.js';
import { MachineFault, toNumber, toText, exactText } from '../engine/fp.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** advance({ ms }) reads the clock at least this often in cycles (about 0.5–1 ms untraced). */
const CLOCK_CYCLES = 8192;
const isFault = (e) => e instanceof FrameError || e instanceof MachineFault;

// ---------- memory snapshots and changes ----------
/** A copy of memory that shares the (immutable) numbers: rows are new arrays, cells are the same Reals. */
function snap(st) {
  const arrays = {};
  for (const name of Object.keys(st.arrays)) arrays[name] = copyArr(st.arrays[name]);
  return { arrays, scal: { ...st.scal }, marks: { ...(st.marks || {}) } };
}
/**
 * An array's unset entries (lang.js: { n, m }) as a copy of its own: the run clears them in place as steps
 * store into them, so a snapshot that shared them would show later stops' writes. Copies are never changed.
 */
const unsetCopy = (u) => (u ? { n: u.n, m: u.m.slice() } : undefined);
function copyArr(a) {
  const c = { ...a, d: a.d.map((row) => row.slice()) };
  if (a.unset) c.unset = unsetCopy(a.unset);
  return c;
}
const meta = (a) => ({ ...a, d: undefined });

/**
 * Bring `cur` up to `st` and return the changes:
 *  { kind: 'cell', name, i, j, old, new } | { kind: 'number' | 'mark', name, old, new } |
 *  { kind: 'array', name, old, new }  (old/new: a whole array copy, or undefined when absent) |
 *  { kind: 'unset', name, old, new }  (old/new: the array's unset { n, m } copies, or undefined for none).
 * An array that appears, disappears, changes size or has its description changed is one 'array' change.
 * Unset entries only ever get stored into (n falls) or the array is made again, so comparing n finds
 * every change of them; a step that stores the very number an entry already held (cells are compared
 * by reference) still shows as an 'unset' change.
 */
function diff(cur, st) {
  const out = [];
  const A = st.arrays, C = cur.arrays;
  for (const name of Object.keys(C)) if (!Object.hasOwn(A, name)) { out.push({ kind: 'array', name, old: C[name], new: undefined }); delete C[name]; }
  for (const name of Object.keys(A)) {
    const a = A[name], c = Object.hasOwn(C, name) ? C[name] : undefined;
    if (!c || c.r !== a.r || c.c !== a.c || c.kind !== a.kind || c.mask !== a.mask || c.temp !== a.temp || String(c.dims) !== String(a.dims) || c.d.length !== a.d.length) {
      const copy = copyArr(a);
      out.push({ kind: 'array', name, old: c, new: copy });
      C[name] = { ...copy, d: copy.d.map((row) => row.slice()) }; // its own rows: later cell changes must not reach `copy`
      continue;
    }
    if ((a.unset ? a.unset.n : -1) !== (c.unset ? c.unset.n : -1)) { const u = unsetCopy(a.unset); out.push({ kind: 'unset', name, old: c.unset, new: u }); c.unset = u; }
    const ad = a.d, cd = c.d;
    for (let i = 0; i < ad.length; i++) {
      const ar = ad[i], cr = cd[i];
      for (let j = 0; j < ar.length; j++) if (ar[j] !== cr[j]) { out.push({ kind: 'cell', name, i, j, old: cr[j], new: ar[j] }); cr[j] = ar[j]; }
    }
  }
  for (const [key, kind] of [['scal', 'number'], ['marks', 'mark']]) {
    const S = st[key] || {}, K = cur[key];
    for (const name of Object.keys(K)) if (!Object.hasOwn(S, name)) { out.push({ kind, name, old: K[name], new: undefined }); delete K[name]; }
    for (const name of Object.keys(S)) if (!Object.hasOwn(K, name) || K[name] !== S[name]) { out.push({ kind, name, old: Object.hasOwn(K, name) ? K[name] : undefined, new: S[name] }); K[name] = S[name]; }
  }
  return out;
}

/** Apply changes to a snapshot (forward). */
function apply(m, changes) {
  for (const ch of changes) {
    if (ch.kind === 'cell') m.arrays[ch.name].d[ch.i][ch.j] = ch.new;
    else if (ch.kind === 'unset') { if (ch.new === undefined) delete m.arrays[ch.name].unset; else m.arrays[ch.name].unset = ch.new; }
    else if (ch.kind === 'array') {
      if (ch.new === undefined) delete m.arrays[ch.name];
      else m.arrays[ch.name] = { ...ch.new, d: ch.new.d.map((row) => row.slice()) };
    } else {
      const K = ch.kind === 'number' ? m.scal : m.marks;
      if (ch.new === undefined) delete K[ch.name]; else K[ch.name] = ch.new;
    }
  }
}

// ---------- the trace ----------
/**
 * trace: { from = 0, max = 4000, maxCells = 200000 }. records[n] is the record of stop from + n.
 * trace.to = one past the last stop kept; trace.count = stops made in the test so far.
 */
export class Trace {
  constructor(state, meter, { from = 0, max = 4000, maxCells = 200000 } = {}, drift = false) {
    this.from = from; this.max = max; this.maxCells = maxCells; this.drift = !!drift;
    this.records = []; this.cells = 0; this.closed = false;
    this.meter = meter; this.state = state;
    this.base = null; this.cur = null;
    if (from <= 0) { this.base = snap(state); this.cur = snap(state); }
  }
  get to() { return this.from + this.records.length; }
  get count() { return this.meter ? this.meter.stops : this.to; }
  /** Does stop i get its explanation strings (a pure question; lang.js asks it before the step). */
  wants(i) { return !this.closed && i >= this.from && i < this.from + this.max; }
  /** Called by lang.js after every stop (hooks.stop). */
  add(rec) {
    if (this.closed) return;
    const i = rec.i;
    if (i < this.from) {
      if (i === this.from - 1) { this.base = snap(this.state); this.cur = snap(this.state); }
      return;
    }
    if (!this.cur) { this.closed = true; return; } // a window that starts past the stops this run made
    rec.changes = diff(this.cur, this.state);
    if (this.drift) rec.drift = worstOf(this.state);
    this.records.push(rec);
    for (const ch of rec.changes) this.cells += ch.kind === 'array' ? (ch.new ? ch.new.r * ch.new.c : 1) : 1;
    if (this.records.length >= this.max || this.cells >= this.maxCells) this.closed = true;
  }
  /**
   * The step that faulted, as one more stop (Run calls it with i = the stops made before it): its record
   * has the place of the step at fault in the player's program (lang.js sets e.top; a strict refusal or
   * an empty block, found before any step, has only e.where), what the step had changed before it
   * faulted, and fault: the error itself (kind, message, detail, where, trail). No explanation strings.
   */
  fault(e, i) {
    if (this.closed || i < this.from || !this.cur) return;
    const t = e.top || null, w = e.where || null;
    const place = t ? { b: t.b, o: t.o ?? -1, k: t.k ?? null, pos: t.pos ?? 0, pass: t.pos ?? 0, ...(t.k2 != null ? { k2: t.k2 } : {}), ...(t.inner ? { inner: t.inner } : {}) }
      : w && w.depth !== undefined && w.depth > 0 ? { b: null, o: -1, k: null, pos: 0, pass: 0 } // placed in a routine it called, with no top: only the routine is known
      : { b: w && w.block != null ? w.block : null, o: w && w.step != null ? w.step : -1, k: null, pos: 0, pass: 0 };
    const routine = (t && t.routine) || (w && !w.depth ? w.routine : null) || null;
    this.add({
      i, routine, depth: 0, call: this.meter ? this.meter.runs - 1 : 0, ...place, cycles: this.meter ? this.meter.cycles : 0, cost: 0,
      note: '', explain: {}, reads: [], writes: [], shape: null, stop: false, numbers: null, temps: null, changes: null, cuts: null, fault: e,
    });
    this.closed = true;
  }
  /** The record of stop i, or null outside the window. */
  at(i) { return i >= this.from && i < this.to ? this.records[i - this.from] : null; }
  /** Full memory (a fresh copy) after stop i, for i in [from, to); from - 1 gives the memory at `from`. */
  stateAt(i) {
    if (!this.base || i < this.from - 1 || i >= this.to) throw new RangeError(`Frames: stop ${i} is outside the trace (${this.from}..${this.to - 1})`);
    const m = snap(this.base);
    for (let n = 0; n <= i - this.from; n++) apply(m, this.records[n].changes);
    return m;
  }
}

// ---------- tape ----------
/**
 * tape: { from = 0, max = 2000 }. One entry per arithmetic operation of the machine (+ − × / sqrt, at any
 * depth: steps, tiles written in Frames, the built-in rotaterows / rotatecols), numbered from 0 for the
 * whole run; entries[n] is operation from + n: { i, stop, op, a, b, result, wide } with machine numbers
 * (b null for sqrt). `stop` is the stop of the player's program the operation belongs to (a tile's
 * operations belong to the step that called it). `wide` is true for an operation inside wide(…), whose
 * result keeps twice the machine's digits (the rounding wide makes at its end is not an operation).
 * count = operations so far. Supplied programs (natives) are not
 * seen unless they call env.hooks.op themselves; their cycles are still charged.
 */
export class Tape {
  constructor(meter, { from = 0, max = 2000 } = {}) {
    this.from = from; this.max = max; this.entries = []; this.count = 0; this.meter = meter;
  }
  get to() { return this.from + this.entries.length; }
  /** The entry of operation i, or null outside the window. */
  at(i) { return i >= this.from && i < this.to ? this.entries[i - this.from] : null; }
  /** The function for env.hooks.op. */
  hook() {
    const lo = this.from, hi = this.from + this.max, meter = this.meter, entries = this.entries;
    return (op, a, b, result, wide = false) => {
      const i = this.count++;
      if (i >= lo && i < hi) entries.push({ i, stop: meter ? meter.stops : -1, op, a, b, result, wide });
    };
  }
}
/**
 * A tape entry as text: { a, b, exact, result }; exact is the unrounded result (fp.exactText), worked out
 * for 2P digits when the entry is inside wide (its result shows all 2P digits).
 */
export function tapeText(entry, P) {
  const { op, a, b, result } = entry;
  return { a: toText(a), b: b ? toText(b) : null, exact: exactText(op, a, b, entry.wide ? 2 * P : P), result: toText(result) };
}

// ---------- drift ----------
const gap = (x) => { const g = Math.abs(toNumber(x) - x.s); return Number.isNaN(g) ? Infinity : g; };
/**
 * How far memory has drifted from the same computation without the machine's rounding:
 * { [array]: { worst, at: [i, j], rel } } with worst = max |machine − shadow| over the array, at its
 * first place, and rel = worst / the largest |machine| entry of the array (0 for an array of zeros).
 * Temporaries are included (they carry temp: true in the state). The shadow of a number read in
 * (memory loaded from a test, a number written in a step, a driver's load) is its machine value: drift
 * counts the rounding of operations, not of reading numbers in.
 */
export function driftOf(state) {
  const out = {};
  for (const name of Object.keys(state.arrays)) {
    const a = state.arrays[name];
    if (a.marks || a.hidden) continue; // row markers are not numbers; a hidden matrix's entries are never seen
    const d = a.d;
    let worst = 0, at = [0, 0], big = 0;
    for (let i = 0; i < d.length; i++) {
      const row = d[i];
      for (let j = 0; j < row.length; j++) {
        const x = row[j], g = gap(x), m = Math.abs(toNumber(x));
        if (g > worst) { worst = g; at = [i, j]; }
        if (m > big) big = m;
      }
    }
    out[name] = { worst, at, rel: worst === 0 ? 0 : big > 0 ? worst / big : Infinity };
  }
  return out;
}
/** { [array]: worst } for a trace record. */
function worstOf(state) {
  const out = {};
  for (const name of Object.keys(state.arrays)) {
    if (state.arrays[name].marks || state.arrays[name].hidden) continue;
    let worst = 0;
    for (const row of state.arrays[name].d) for (let j = 0; j < row.length; j++) { const g = gap(row[j]); if (g > worst) worst = g; }
    out[name] = worst;
  }
  return out;
}

/**
 * Run again from the start with a trace window that holds stop i, and stop there.
 * makeRun(traceOptions) must return a fresh Run of the same test. → that Run (paused after stop i,
 * or finished / faulted earlier).
 */
export function replayTo(makeRun, i, { from = i, max = 4000, maxCells = 200000 } = {}) {
  const run = makeRun({ from: Math.min(from, i), max, maxCells });
  run.advance({ stops: i + 1 });
  return run;
}

/**
 * Open the call of a tile (or of one of the player's routines) made at stop i as a run of its own, for the
 * screen to show what happens inside it. makeRun(traceOptions) must return a fresh Run of the same test
 * (as for replayTo); it is run again, untraced, as far as stop i, where the call is caught as it is about
 * to run. which: the call's place among the calls of that step, from 0 (`c, s = givens(a, b)` has one;
 * `x = f(u) + g(v)` two). → a new Run, not started, of the called program on exactly what it was handed
 * (same machine digits, costs and switched-off operations; cycles from 0; no cycle ceiling, call quotas or
 * register limit), traced as asked, with run.call = { name, stop: i, which, sheet, params, returns, own } (sheet: the
 * called program's blocks, as its trace records count them; params: its parameters; returns: the names of
 * its results, in order; own: one of the player's own routines); its result is
 * { returns } in the order of the program's results. null when stop i makes no such call (or the run
 * ended before it) or the program called is a supplied one (it has no steps). Opening a call inside the
 * opened run works the same way: openCall((t) => openCall(makeRun, i, { trace: t }), j).
 */
export function openCall(makeRun, i, { which = 0, trace = true, tape = null, drift = null } = {}) {
  const outer = makeRun(null);
  if (!outer.env || !outer.env.hooks) throw new Error('Frames: openCall needs a Run made with its env');
  let held = null;
  outer.env.hooks.call = (stop, n) => (stop === i && n === which ? (c) => { held = c; } : null);
  try { outer.advance({ stops: i + 1 }); } finally { outer.cancel(); }
  const o = held && openedCall(held);
  if (!o) return null;
  const run = new Run(o.gen, { state: o.state, env: o.env, trace, tape, drift });
  // sheet and params: what the screen draws the opened program with (its steps, the arrays it was handed)
  run.call = { name: held.name, stop: i, which, sheet: held.rec.sheet, params: held.rec.params || [], returns: signatureOf(held.rec, held.name).rets, own: !!held.rec.own };
  return run;
}

// ---------- Run ----------
/**
 * new Run(gen, { state, env, meter, ceiling, trace, tape, drift })
 *  gen: a generator from execSheet / callRoutine, or a driver that yield*s them.
 *  env: the env (from makeEnv) the generator was made with; needed for a trace (Run installs
 *       env.hooks.stop and env.hooks.tracing) and supplies the meter. Build the generator and the Run
 *       before the first advance: the generator reads env when it starts.
 *  meter: the test's meter if no env is given. ceiling: sets meter.ceiling.
 *  trace: true or { from, max, maxCells }; drift: true also puts { [array]: worst } (driftOf) in every
 *       trace record as `drift`. tape: true or { from, max } → run.tape (a Tape). Both need `env`
 *       (tape installs env.hooks.op); off, they cost nothing.
 */
export class Run {
  constructor(gen, { state = null, env = null, meter = null, ceiling, trace = null, tape = null, drift = null } = {}) {
    this.gen = gen; this.state = state; this.env = env;
    this.meter = meter || (env && env.meter) || null;
    if (ceiling !== undefined && ceiling !== null && this.meter) this.meter.ceiling = ceiling;
    this.status = 'ready'; this.fault = null; this.error = null; this.result = undefined;
    this.trace = null; this.tape = null; this.drift = !!drift;
    if (tape) {
      if (!env || !env.hooks) throw new Error('Frames: a Run with a tape needs the env its generator was made with');
      const tp = new Tape(this.meter, tape === true ? {} : tape), h = tp.hook(), prev = env.hooks.op;
      env.hooks.op = prev ? (op, a, b, r, w) => { prev(op, a, b, r, w); h(op, a, b, r, w); } : h;
      this.tape = tp;
    }
    if (trace) {
      if (!env || !env.hooks) throw new Error('Frames: a traced Run needs the env its generator was made with');
      if (!state) throw new Error('Frames: a traced Run needs the state its generator runs on');
      const t = new Trace(state, this.meter, trace === true ? {} : trace, this.drift);
      const prev = env.hooks.stop;
      env.hooks.stop = prev ? (r) => { prev(r); t.add(r); } : (r) => t.add(r);
      env.hooks.tracing = (i) => t.wants(i);
      this.trace = t;
    }
  }
  get cycles() { return this.meter ? this.meter.cycles : 0; }
  get steps() { return this.meter ? this.meter.steps : 0; }
  get stops() { return this.meter ? this.meter.stops : 0; }
  get calls() { return this.meter ? this.meter.calls : {}; }
  get running() { return this.status === 'ready' || this.status === 'paused'; }
  /**
   * The faulted step's number as a stop (the stops made before it), or -1 when the run has not faulted.
   * A traced run keeps it as its last record (Trace.fault); `stops` does not count it.
   */
  get faultStop() { return this.status === 'fault' && this.fault ? this.stops : -1; }

  /**
   * Run until `steps` more steps (any depth), `stops` more stops of the player's program, or `ms`
   * milliseconds have passed, or the end. With nothing given, one step. → status.
   */
  advance({ steps = Infinity, ms = Infinity, stops = Infinity } = {}) {
    if (!this.running) return this.status;
    if (steps === Infinity && ms === Infinity && stops === Infinity) steps = 1;
    const t0 = ms === Infinity ? 0 : now(), m = this.meter;
    // the clock is read every 16 steps, or sooner once CLOCK_CYCLES have passed since the last reading:
    // 16 long steps (GMRES at k = 64 has steps of 18,000 cycles) took 12–20 ms against a slice of 8
    // an IDLE yield (an inner block that ran no step) is not a step, but it is a turn for the clock
    let n = 0, s = 0, t = 0, c = m ? m.cycles : 0;
    try {
      for (;;) {
        const r = this.gen.next();
        if (r.done) { this.result = r.value; this.status = 'done'; return this.status; }
        t++;
        if (r.value !== IDLE) {
          n++;
          if (r.value >= 0) s++;
          if (n >= steps || s >= stops) break;
        }
        if (t0 && ((t & 15) === 0 || (m && m.cycles - c >= CLOCK_CYCLES))) {
          if (now() - t0 >= ms) break;
          if (m) c = m.cycles;
        }
      }
    } catch (e) {
      this.status = 'fault';
      if (isFault(e)) { this.fault = e; if (this.trace) this.trace.fault(e, m ? m.stops : 0); return this.status; }
      this.error = e;
      throw e;
    }
    this.status = 'paused';
    return this.status;
  }
  /** To the end, synchronously. → status. */
  finish() {
    while (this.running) this.advance({ steps: 1 << 20 });
    return this.status;
  }
  /** To the end, giving the event loop a turn every sliceMs. An aborted signal cancels. → status. */
  async finishAsync({ sliceMs = 8, signal = null, onSlice = null } = {}) {
    while (this.running) {
      if (signal && signal.aborted) { this.cancel(); break; }
      this.advance({ ms: sliceMs });
      if (onSlice) onSlice(this);
      if (this.running) await new Promise((res) => setTimeout(res, 0));
    }
    return this.status;
  }
  /** Stop for good; the state stays readable. */
  cancel() {
    if (!this.running) return this.status;
    try { this.gen.return(undefined); } catch { /* a generator's finally may fault; the run is over anyway */ }
    this.status = 'cancelled';
    this.fault = new FrameError('The run was stopped', null, 'cancelled');
    return this.status;
  }
}
