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
// No DOM and no Node-only API here.

import { FrameError } from './lang.js';
import { MachineFault } from '../engine/fp.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const isFault = (e) => e instanceof FrameError || e instanceof MachineFault;

// ---------- memory snapshots and changes ----------
/** A copy of memory that shares the (immutable) numbers: rows are new arrays, cells are the same Reals. */
function snap(st) {
  const arrays = {};
  for (const name of Object.keys(st.arrays)) {
    const a = st.arrays[name];
    arrays[name] = { ...a, d: a.d.map((row) => row.slice()) };
  }
  return { arrays, scal: { ...st.scal }, marks: { ...(st.marks || {}) } };
}
const meta = (a) => ({ ...a, d: undefined });

/**
 * Bring `cur` up to `st` and return the changes:
 *  { kind: 'cell', name, i, j, old, new } | { kind: 'number' | 'mark', name, old, new } |
 *  { kind: 'array', name, old, new }  (old/new: a whole array copy, or undefined when absent).
 * An array that appears, disappears, changes size or has its description changed is one 'array' change.
 */
function diff(cur, st) {
  const out = [];
  const A = st.arrays, C = cur.arrays;
  for (const name of Object.keys(C)) if (!Object.hasOwn(A, name)) { out.push({ kind: 'array', name, old: C[name], new: undefined }); delete C[name]; }
  for (const name of Object.keys(A)) {
    const a = A[name], c = Object.hasOwn(C, name) ? C[name] : undefined;
    if (!c || c.r !== a.r || c.c !== a.c || c.kind !== a.kind || c.mask !== a.mask || c.temp !== a.temp || String(c.dims) !== String(a.dims) || c.d.length !== a.d.length) {
      const copy = { ...a, d: a.d.map((row) => row.slice()) };
      out.push({ kind: 'array', name, old: c, new: copy });
      C[name] = copy;
      continue;
    }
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
  constructor(state, meter, { from = 0, max = 4000, maxCells = 200000 } = {}) {
    this.from = from; this.max = max; this.maxCells = maxCells;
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
    this.records.push(rec);
    for (const ch of rec.changes) this.cells += ch.kind === 'array' ? (ch.new ? ch.new.r * ch.new.c : 1) : 1;
    if (this.records.length >= this.max || this.cells >= this.maxCells) this.closed = true;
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

// ---------- Run ----------
/**
 * new Run(gen, { state, env, meter, ceiling, trace, tape, drift })
 *  gen: a generator from execSheet / callRoutine, or a driver that yield*s them.
 *  env: the env (from makeEnv) the generator was made with; needed for a trace (Run installs
 *       env.hooks.stop and env.hooks.tracing) and supplies the meter. Build the generator and the Run
 *       before the first advance: the generator reads env when it starts.
 *  meter: the test's meter if no env is given. ceiling: sets meter.ceiling.
 *  trace: true or { from, max, maxCells }. tape, drift: not yet (the instruments round).
 */
export class Run {
  constructor(gen, { state = null, env = null, meter = null, ceiling, trace = null, tape = null, drift = null } = {}) {
    this.gen = gen; this.state = state; this.env = env;
    this.meter = meter || (env && env.meter) || null;
    if (ceiling !== undefined && ceiling !== null && this.meter) this.meter.ceiling = ceiling;
    this.status = 'ready'; this.fault = null; this.error = null; this.result = undefined;
    this.trace = null; this.tape = null; this.drift = drift || null;
    if (tape) this.tapeOptions = tape; // seam for the instruments round (hooks.op)
    if (trace) {
      if (!env || !env.hooks) throw new Error('Frames: a traced Run needs the env its generator was made with');
      if (!state) throw new Error('Frames: a traced Run needs the state its generator runs on');
      const t = new Trace(state, this.meter, trace === true ? {} : trace);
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
   * Run until `steps` more steps (any depth), `stops` more stops of the player's program, or `ms`
   * milliseconds have passed, or the end. With nothing given, one step. → status.
   */
  advance({ steps = Infinity, ms = Infinity, stops = Infinity } = {}) {
    if (!this.running) return this.status;
    if (steps === Infinity && ms === Infinity && stops === Infinity) steps = 1;
    const t0 = ms === Infinity ? 0 : now();
    let n = 0, s = 0;
    try {
      for (;;) {
        const r = this.gen.next();
        if (r.done) { this.result = r.value; this.status = 'done'; return this.status; }
        n++;
        if (r.value >= 0) s++;
        if (n >= steps || s >= stops) break;
        if (t0 && (n & 15) === 0 && now() - t0 >= ms) break;
      }
    } catch (e) {
      this.status = 'fault';
      if (isFault(e)) { this.fault = e; return this.status; }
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
