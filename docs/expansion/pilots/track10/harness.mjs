// Pilot harness for Track 10 (The drum): runs programs on the real MACHINE EPSILON engine
// (old 1-based syntax, which is what the engine on master parses) and feeds every array read and
// write, in the engine's own evaluation order, into a model of the fast store.
//
// Store model (the design's §2):
//   * job memory laid out array after array, matrices by rows, each array and each row of a matrix
//     starting on a fresh line (a row of 21 numbers fills 3 lines, the last one part empty);
//     masked cells keep their slots; int arrays too;
//   * a line is W consecutive words; the store holds S lines, fully associative, least recently
//     used out; it starts empty for every deck;
//   * every read or write of a cell is a touch; a touch of an absent line costs M cycles and
//     brings the line in (writes too); hits cost nothing; no write-back cost;
//   * scalars, acc and loop counters are registers (free); natives and driver loads do not touch.
import { JobSession, VM } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';

let CUR = null;
let CALLS = null; // driver-level call records of the deck being run
const invoke0 = VM.prototype.invoke;
VM.prototype.invoke = function (name, ...rest) {
  if (CALLS && !this.stack.length) {
    const now = CUR ? { ...CUR.byArray } : {};
    if (CALLS.length) { CALLS[CALLS.length - 1].end = now; CALLS[CALLS.length - 1].completed = true; }
    CALLS.push({ routine: name, start: now });
  }
  return invoke0.call(this, name, ...rest);
};
// A miss adds M cycles at once (round 2: immediate charging, so the cycle ceiling sees it).
VM.prototype.noteRead = function (buf, k) { if (CUR && CUR.touch(buf, k, 'r')) this.cycles += CUR.M; };
VM.prototype.noteWrite = function (buf, k) { if (CUR && CUR.touch(buf, k, 'w')) this.cycles += CUR.M; };
VM.prototype.noteVar = function () {};
VM.prototype.tapeOp = function () {};
VM.prototype.tapePush = function () {};

export class Store {
  constructor({ W, S, M = 0 }, layout) {
    this.W = W; this.S = S; this.M = M; this.layout = layout; // name -> base word address
    this.log = null; // set to [] to record every touch: [array, cell, line, 'r'|'w', hit]
    this.lines = new Map(); // line -> true, insertion order = LRU order
    this.misses = 0; this.touches = 0; this.byArray = {};
  }
  touch(buf, k, rw = 'r') {
    const L = this.layout.get(buf.name);
    if (L === undefined) throw new Error('no layout for ' + buf.name);
    // every row of a matrix starts a fresh line (rows padded to whole lines); vectors are one row
    const line = buf.kind === 'matrix'
      ? L.base + Math.floor(k / buf.cols) * L.perRow + Math.floor((k % buf.cols) / this.W)
      : L.base + Math.floor(k / this.W);
    this.touches++;
    const hit = this.lines.has(line);
    if (this.log) this.log.push([buf.name, k, line, rw, hit]);
    if (hit) { this.lines.delete(line); this.lines.set(line, true); return false; }
    this.misses++;
    this.byArray[buf.name] = (this.byArray[buf.name] || 0) + 1;
    this.lines.set(line, true);
    if (this.lines.size > this.S) this.lines.delete(this.lines.keys().next().value);
    return true;
  }
  /** A driver load replaced this array on the drum: its lines leave the store, free. */
  evictArray(name, buf) {
    const L = this.layout.get(name);
    if (!L) return;
    const count = buf.kind === 'matrix' ? buf.rows * L.perRow : Math.ceil(buf.size / this.W);
    for (let t = 0; t < count; t++) this.lines.delete(L.base + t);
  }
}

/**
 * Register count as the design defines it (§2.6), from the compiler's own symbol table: the
 * routine's scalar parameters, the dimension names it can use, and every name it assigns
 * (loop counters included). Returns Map routine -> Set of names.
 */
export function registersBySession(session) {
  const out = new Map();
  for (const [name, r] of session.program.routines) {
    if (!r.analysis) continue;
    const s = new Set();
    for (const p of r.params) if (p.kind === 'scalar') s.add(p.name);
    for (const d of r.analysis.dims) s.add(d);
    for (const l of r.analysis.locals) s.add(l);
    out.set(name, s);
  }
  return out;
}
/** Old regex count (round 1), kept for comparison only. */
export function registersOf(src, arrayNames) {
  const names = new Set();
  for (const m of src.matchAll(/^\s*(?:for\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*(?:[-+*\/]?=(?!=))/gm)) names.add(m[1]);
  for (const a of arrayNames) names.delete(a);
  return names;
}

/** Lay out the deck's arrays in lines: each array, and each row of a matrix, starts a fresh line. */
export function layoutOf(run, W) {
  const layout = new Map();
  let line = 0;
  for (const d of run.session.memDecls) {
    if (d.kind === 'scalar') continue;
    const b = run.arrays.get(d.name).buf;
    const perRow = b.kind === 'matrix' ? Math.ceil(b.cols / W) : 0;
    layout.set(d.name, { base: line, perRow });
    line += b.kind === 'matrix' ? b.rows * perRow : Math.ceil(b.size / W);
  }
  return layout;
}

/**
 * Run every deck of `job` with `sources`, counting misses.
 * Returns { decks: [{ name, ok, error, cycles (arithmetic only), misses, byArray, total, steps, fault }], time }.
 */
export function pilot(job, sources, cfg, opts = {}) {
  const { W, S, M } = cfg;
  const session = new JobSession(job, sources, { library: opts.library || {} });
  if (!session.ok) throw new Error('compile errors: ' + session.errors.map((e) => `${e.routine}:${e.line} ${e.message}`).join('; '));
  const registers = registersBySession(session);
  const decks = [];
  const only = opts.only ? new Set(opts.only) : null;
  session.decks.forEach((d, i) => {
    if (only && !only.has(d.name)) return;
    CUR = null;
    // the runaway ceiling: 5 x the deck's allowance, unless opts.uncapped (research measurements)
    const allowance = opts.allowance ? opts.allowance(d) : null;
    d.cycleCap = opts.uncapped || !allowance ? 1e12 : 5 * allowance;
    CALLS = [];
    const calls = CALLS;
    const run = session.startDeck(i, { tracing: true });
    const store = new Store({ W, S, M }, layoutOf(run, W));
    if (opts.log) store.log = [];
    const load0 = run.loadValue.bind(run);
    run.loadValue = (name, values) => { load0(name, values); if (run.arrays.has(name)) store.evictArray(name, run.arrays.get(name).buf); };
    CUR = store;
    run.run({});
    CUR = null;
    const r = run.result;
    if (calls.length) { const last = calls[calls.length - 1]; last.end = { ...store.byArray }; last.completed = !r.fault; }
    CALLS = null;
    const callDeltas = calls.map((c) => ({ routine: c.routine, completed: c.completed, byArray: Object.fromEntries(Object.keys(c.end).map((a) => [a, c.end[a] - (c.start[a] || 0)]).filter(([, v]) => v)) }));
    const total = r.cycles;                       // drum cycles are already in r.cycles
    decks.push({
      name: d.name, checkOk: r.ok, ok: r.ok && !(allowance && total > allowance) && !r.fault, error: r.error, cycles: total - M * store.misses, misses: store.misses,
      byArray: store.byArray, total, steps: r.steps, allowance,
      overAllowance: allowance ? total > allowance : false,
      fault: r.fault ? r.fault.kind + ': ' + r.fault.message : null, message: r.message,
      calls: callDeltas, log: store.log,
    });
  });
  return { decks, time: decks.reduce((s, d) => s + d.total, 0), registers };
}

/** Pretty one-line summary per deck. */
export function show(label, res, extra = '') {
  for (const d of res.decks) {
    const arr = Object.entries(d.byArray).map(([k, v]) => `${k}:${v}`).join(' ');
    console.log(`${label.padEnd(34)} ${d.name.padEnd(18)} ok=${d.ok ? 'Y' : 'n'} err=${Number.isFinite(d.error) ? d.error.toFixed(3) : d.error} arith=${d.cycles} misses=${d.misses} [${arr}] total=${d.total}${d.fault ? ' FAULT ' + d.fault : ''} ${extra}`);
  }
}

/** Minimal job builder. */
export function job({ id, precision = 4, features = ['vector'], dims = ['n'], routines, memory, tests, check, driver, library }) {
  const j = { id, precision, features, dims, routines, tests, check: check || (() => true), limits: { cyclesPerTest: 1e9, stepsPerTest: 5e7 } };
  if (memory) j.memory = memory;
  if (driver) j.driver = driver;
  if (library) j.library = library;
  return j;
}
export const mat = (name, mode, shape = ['n', 'n'], type = 'real') => ({ name, kind: 'matrix', type, shape, mode });
export const vec = (name, mode, shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });
