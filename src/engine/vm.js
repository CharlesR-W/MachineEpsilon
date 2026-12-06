// vm.js — the EPSILON machine: compiles analysed routines to closures and
// runs them on an explicit stack, one statement per step (DESIGN §2, §7.3–7.5).
//
// One implementation serves stepping and fast runs: tracing (reads, writes,
// tape) is a flag. Execution pauses only at statement boundaries.

import * as fp from './fp.js';
import { Real, MachineFault } from './fp.js';
import { parse, analyze, parseShapeEntry, countStatements, finalReturn, LangError, INT_LIMIT, routineResults } from './lang.js';

export { MachineFault };

const COST = { '+': 1, '-': 1, '*': 1, '/': 4, sqrt: 8, cmp: 1, max: 1, min: 1 };
export const DEFAULT_STEP_CAP = 5_000_000;
export const DEFAULT_CYCLE_CAP = 1e9;
export const MAX_DEPTH = 32;
const TAPE_MAX = 2000;
const RECENT_MAX = 200;      // tape entries of earlier statements kept for the UI (recentTape)
const WORK_PER_CHECK = 1000;
export const IMMEDIATE_STEP_CAP = 200_000;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function fault(kind, msg) { throw new MachineFault(kind, msg); }
const CYCLE_CAP = (cap) => `over the cycle limit: this deck allows at most ${cap} cycles`;
const STEP_CAP = (cap) => `stopped after ${cap} steps, the step limit for this deck. The program may be in an endless loop: check that every while condition can become false`;

// ------------------------------------------------------------------ arrays

/** Flat storage for one array. Real arrays: Int32 mantissa, Int16 exponent, Float64 shadow. */
export class Buffer {
  constructor(name, kind, type, rows, cols, mask = null) {
    this.name = name; this.kind = kind; this.type = type;
    this.rows = rows; this.cols = cols;
    const size = rows * cols;
    this.size = size;
    this.isReal = type === 'real';
    if (this.isReal) { this.m = new Int32Array(size); this.e = new Int16Array(size); this.s = new Float64Array(size); }
    else this.iv = new Float64Array(size);
    this.mask = mask;
    this.exists = null;
    if (mask) {
      this.exists = new Uint8Array(size);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        this.exists[r * cols + c] = (mask === 'lower' ? r >= c : mask === 'upper' ? r <= c : true) ? 1 : 0;
      }
    }
  }
  /** 0-based base coordinates of flat index k */
  coords(k) { return this.kind === 'matrix' ? [Math.floor(k / this.cols), k % this.cols] : [k]; }
  label(k) { return `${this.name}[${this.coords(k).join(', ')}]`; }
}

/** A strided view of a buffer. Vectors use n0/s0 only. dlo/dhi bound (i - j) for matrix views. */
export class View {
  constructor(buf, off, n0, s0, n1, s1, isMatrix, readonly, dlo, dhi, label) {
    this.buf = buf; this.off = off; this.n0 = n0; this.s0 = s0; this.n1 = n1; this.s1 = s1;
    this.isMatrix = isMatrix; this.readonly = readonly; this.dlo = dlo; this.dhi = dhi; this.label = label;
  }
  get shape() { return this.isMatrix ? [this.n0, this.n1] : [this.n0]; }
  get type() { return this.buf.type; }
  static whole(buf, label = buf.name, readonly = false) {
    const mat = buf.kind === 'matrix';
    return new View(buf, 0, buf.rows, mat ? buf.cols : 1, mat ? buf.cols : 1, 1, mat, readonly, -Infinity, Infinity, label);
  }
  derive({ readonly = this.readonly, mask = null, label = this.label } = {}) {
    let dlo = this.dlo, dhi = this.dhi;
    if (mask === 'lower') dlo = Math.max(dlo, 0);
    else if (mask === 'upper') dhi = Math.min(dhi, 0);
    return new View(this.buf, this.off, this.n0, this.s0, this.n1, this.s1, this.isMatrix, readonly, dlo, dhi, label);
  }
}

function idxText(i) { return typeof i === 'number' ? String(i) : fp.toText(i); }
const INDEX_REAL = (i) => `an index must be an integer, but this one is the real ${idxText(i)}. '/' always gives a real, so use // for a whole-number quotient`;
const entries = (n) => `${n} entr${n === 1 ? 'y' : 'ies'}`;
// Only player subscripts wrap from the end. Native JS coordinates remain nonnegative.
const relativeIndex = (i, n) => typeof i === 'number' && i < 0 ? n + i : i;

function addr1(V, i, relative = true) {
  const raw = i;
  if (relative) i = relativeIndex(i, V.n0);
  if (typeof i !== 'number') fault('type', INDEX_REAL(i));
  if (V.n0 === 0) fault('index', `${V.label}[${i}] is out of range: ${V.label} is empty (it has no entries)`);
  if (i < 0 || i >= V.n0) {
    fault('index', `${V.label}[${raw}] is out of range: ${V.label} has ${entries(V.n0)}, ${V.label}[0] to ${V.label}[${V.n0 - 1}].`);
  }
  const k = V.off + i * V.s0;
  if (V.buf.exists !== null && V.buf.exists[k] === 0) fault('index', `${V.label}[${i}] does not exist (it is ${V.buf.label(k)}, outside the stored ${V.buf.mask} triangle)`);
  return k;
}
function addr2(V, i, j, relative = true) {
  const rawI = i, rawJ = j;
  if (relative) { i = relativeIndex(i, V.n0); j = relativeIndex(j, V.n1); }
  if (typeof i !== 'number' || typeof j !== 'number') fault('type', INDEX_REAL(typeof i !== 'number' ? i : j));
  if (V.n0 === 0 || V.n1 === 0) fault('index', `${V.label}[${i}, ${j}] is out of range: ${V.label} is empty (it has no entries)`);
  if (i < 0 || j < 0 || i >= V.n0 || j >= V.n1) {
    fault('index', `${V.label}[${rawI}, ${rawJ}] is out of range: ${V.label} has ${V.n0} row${V.n0 === 1 ? '' : 's'} (0 to ${V.n0 - 1}) and ${V.n1} column${V.n1 === 1 ? '' : 's'} (0 to ${V.n1 - 1}).`);
  }
  const d = i - j;
  if (d < V.dlo || d > V.dhi) {
    const lower = V.dlo > -Infinity;
    fault('index', `${V.label}[${i}, ${j}] does not exist here: it lies outside the ${lower ? 'lower' : 'upper'} triangular part of ${V.label}, the only part this routine may use`);
  }
  const k = V.off + i * V.s0 + j * V.s1;
  if (V.buf.exists !== null && V.buf.exists[k] === 0) fault('index', `${V.label}[${i}, ${j}] does not exist: only the ${V.buf.mask} triangle of ${V.buf.name} is stored${V.label === V.buf.name ? `, the entries with row ${V.buf.mask === 'lower' ? '≥' : '≤'} column` : ''}`);
  return k;
}

/**
 * Bounds of a half-open slice [lo, hi) of an axis of length n (lo, hi: values or null for an
 * omitted bound). Bounds are checked whether or not the slice is empty. Returns [lo, hi].
 */
function sliceBounds(lo, hi, n, label, which) {
  if (lo === null) lo = 0;
  if (hi === null) hi = n;
  if (typeof lo !== 'number' || typeof hi !== 'number') fault('type', `slice bounds must be integers, but ${idxText(typeof lo !== 'number' ? lo : hi)} is a real. '/' always gives a real, so use // for a whole-number quotient`);
  const rawLo = lo, rawHi = hi;
  lo = relativeIndex(lo, n); hi = relativeIndex(hi, n);
  if (lo < 0 || hi < 0 || lo > n || hi > n) {
    const what = which ? `the${which} of ${label}` : label;
    fault('index', `slice ${rawLo}:${rawHi} is out of range for ${what}: ${which ? `there are ${n}${which}` : `${label} has ${entries(n)}`}, so slice bounds run from ${rawLo < 0 || rawHi < 0 ? -n : 0} to ${n}.`);
  }
  return [lo, hi];
}

// Long expressions can suspend in the middle of an ordinary compiled statement. A
// traversal requests its value once. On resumption, earlier operands (including
// subscript reads and decimal operations) come from this evaluation's private cache.
class Traversal {
  constructor(key, work) { this.key = key; this.work = work; }
}

function* evaluate(vm, expression) {
  const values = new Map();
  for (;;) {
    let request;
    const previous = vm.operands;
    try {
      vm.operands = values;
      return expression();
    } catch (e) {
      if (!(e instanceof Traversal)) throw e;
      request = e;
    } finally {
      vm.operands = previous;
    }
    values.set(request.key, yield* request.work);
  }
}

function traversalValue(vm, work) {
  const key = {};
  return (f) => {
    if (vm.operands?.has(key)) return vm.operands.get(key);
    throw new Traversal(key, work(f));
  };
}

function hasTraversal(node, numeric = false) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'generator' || node.type === 'comp') return true;
  if (numeric && (node.type === 'bin' && node.op === '@' && node.left.shape === 'm'
      || node.type === 'func' && node.args.length === 1 && ['sum', 'max', 'min'].includes(node.name))) return true;
  return Object.entries(node).some(([k, child]) =>
    k !== 'body' && k !== 'elseBody' && hasTraversal(child, numeric));
}

// ------------------------------------------------------------------- frames

export class Frame {
  constructor(routine) {
    this.routine = routine;
    this.code = routine.code;
    this.pc = 0;
    this.pending = null; // statement suspended inside a traversal
    this.vars = new Array(routine.nSlots);
    this.arrays = new Array(routine.nArrays);
    this.acc = null;
    this.outs = null;
    this.callerLine = 0;
    this.extra = null; // names added by the immediate line: Map name -> slot
    this.sampleArgs = null; // copies of watched arguments, for the `after` sample (API §10.4)
  }
}

class Op {
  // step: charges a step (and counts for caps); stop: a debugger stopping point (every step op is
  // one; the final return is one without a step, API §6.9)
  constructor(line, step, stop = step) { this.line = line; this.step = step; this.stop = stop; this.next = -1; this.alt = -1; this.exec = null; this.kind = ''; }
}

// ----------------------------------------------------------------- program

/**
 * Parse and statically check a set of routines.
 * spec = {
 *   p,                                 // machine precision (1..7)
 *   routines: [{ name, params, source, features, disabled, callables: [names], owner }],
 *   natives: { name: { params, cost, run } },
 * }
 * Returns { p, routines: Map name -> info, natives, errors: LangError[] }.
 */
export function prepareProgram(spec) {
  const errors = [];
  const routines = new Map();
  const natives = spec.natives || {};
  const sigs = new Map();
  for (const r of spec.routines) sigs.set(r.name, { params: r.params, kind: 'routine' });
  for (const [n, d] of Object.entries(natives)) if (!sigs.has(n)) sigs.set(n, { params: d.params, kind: 'native' });
  for (const r of spec.routines) {
    const callables = new Map();
    for (const n of r.callables || []) if (sigs.has(n) && n !== r.name) callables.set(n, sigs.get(n));
    let ast = null, analysis = null;
    try {
      ast = parse(r.source || '');
      analysis = analyze(ast, {
        name: r.name, params: r.params,
        features: new Set(r.features || []), disabled: new Set(r.disabled || []),
        callables,
      });
      for (const e of analysis.errors) errors.push(e);
      // the register limit (API §10.7): in scalar parameters and assigned names
      if (spec.registers != null && !analysis.errors.length) {
        const names = new Set([
          ...r.params.filter((p) => p.kind === 'scalar' && p.mode === 'in').map((p) => p.name),
          ...analysis.locals,
        ]);
        if (names.size > spec.registers) {
          errors.push(new LangError(`too many names: the machine has ${spec.registers} registers, and this routine uses ${names.size} names (${[...names].join(', ')}); reuse a name, or keep values in an array`, 1, 1, r.name));
        }
      }
    } catch (e) {
      if (e instanceof LangError) { e.routine = r.name; errors.push(e); } else throw e;
    }
    routines.set(r.name, { ...r, ast, analysis, callables, size: ast ? countStatements(ast) : 0 });
  }
  // recursion through the call graph is not allowed
  const state = new Map();
  const visit = (n, path) => {
    if (state.get(n) === 1) {
      const cyc = path.slice(path.indexOf(n)).concat(n);
      const info = routines.get(path[path.length - 1]);
      const err = new LangError(`recursion is not allowed: ${cyc.join(' → ')}`, 1, 1, info.name);
      if (!errors.some((x) => x.message === err.message)) errors.push(err);
      return;
    }
    if (state.get(n) === 2) return;
    state.set(n, 1);
    const info = routines.get(n);
    if (info && info.analysis) for (const c of info.analysis.calls) if (routines.has(c) && info.callables.has(c)) visit(c, path.concat(n));
    state.set(n, 2);
  };
  for (const n of routines.keys()) visit(n, []);
  return { p: spec.p, routines, natives, errors, sigs };
}

// ---------------------------------------------------------------------- VM

export class VM {
  /**
   * program: from prepareProgram (must have no errors).
   * opts: { cycleCap, stepCap, tracing, test, features (for the memory-level immediate line) }
   */
  constructor(program, opts = {}) {
    this.program = program;
    this.p = program.p;
    this.P2 = 2 * program.p;
    this.cycleCap = opts.cycleCap ?? DEFAULT_CYCLE_CAP;
    this.stepCap = opts.stepCap ?? DEFAULT_STEP_CAP;
    this.tracing = !!opts.tracing;
    this.test = opts.test ?? null;
    this.cycles = 0;
    this.steps = 0;
    this.statements = 0; // statements executed so far (each counts one step)
    this.stack = [];
    this.fault = null;
    this.reads = [];
    this.writes = [];
    this.varWrites = [];
    this.tape = [];
    this.tapeTruncated = false;
    this.recentTape = [];  // traced entries of the statements before the last one, oldest first; the last RECENT_MAX at least
    this.curLine = 0;
    this.compiled = new Map();
    this.root = null; // memory-level frame (set by the runner)
    // track platform (API §10): all inert unless the runner sets them
    this.jobId = opts.jobId ?? null;
    this.runState = {};            // per-run state, io.state / ctx.state (§10.1)
    this.calls = Object.create(null);    // invocations by name (§10.1)
    this.returns = Object.create(null);  // completed calls by name
    for (const n of program.routines.keys()) { this.calls[n] = 0; this.returns[n] = 0; }
    for (const n of Object.keys(program.natives || {})) { this.calls[n] = 0; this.returns[n] = 0; }
    this.quotas = null;            // { name: quota } (§10.2)
    this.quotaHook = null;         // (name, count, quota) => never returns: raises the call-quota fault
    this.mem = null;               // the drum (store.js), null when the job has no store (§10.7)
    this.sampler = null;           // samples (§10.4): { watched(name), before(name, args), after(name, copy, results) }
    this.immediate = false;        // true while the immediate line runs: nothing is counted
    this.traversalWork = 0;       // shared by nested traversals, including reads without steps
    this.clockDue = false;         // read the clock at the next statement boundary (after a measure call)
    this.cycleMsg = opts.cycleMsg || CYCLE_CAP;
    this.stepMsg = opts.stepMsg || STEP_CAP;
    for (const [name, info] of program.routines) this.compiled.set(name, compileRoutine(this, info));
  }

  // ---------------------------------------------------------- arithmetic
  conv(n, P) {
    const r = fp.fromInt(n, P);
    if (this.tracing && this.tapeRoom() && fp.cmp(r, new Real(n, 0, n)) !== 0) this.tapePush({ op: 'convert', a: String(n), exact: String(n), stored: fp.toText(r), digits: P, cost: 0 });
    return r;
  }
  toR(x, P) { return typeof x === 'number' ? this.conv(x, P) : x; }
  rop(op, a, b, P) {
    const x = typeof a === 'number' ? this.conv(a, P) : a;
    const y = typeof b === 'number' ? this.conv(b, P) : b;
    let r;
    try {
      switch (op) {
        case '+': r = fp.add(x, y, P); break;
        case '-': r = fp.sub(x, y, P); break;
        case '*': r = fp.mul(x, y, P); break;
        default: r = fp.div(x, y, P); break;
      }
    } catch (e) {
      if (e instanceof MachineFault && e.kind === 'divide-by-zero') e.message = `division by zero: ${fp.toText(x)} / 0`;
      throw e;
    }
    this.cycles += COST[op];
    if (this.tracing && this.tapeRoom()) this.tapeOp(op, x, y, r, P);
    return r;
  }
  rsqrt(a, P) {
    const x = typeof a === 'number' ? this.conv(a, P) : a;
    if (x.m < 0) {
      // What the shadow (the same steps at about 16 digits) gives. Two runs that both round cannot
      // settle the sign of the exact number, so the message states the two results and no cause.
      const at16 = `. Carried to about 16 digits instead of ${P}, the same steps give `;
      const why = Number.isNaN(x.s) ? '' : x.s >= 0 ? `${at16}a number that is not negative: look at the rounding in the steps before this one` : `${at16}a negative number too`;
      fault('sqrt-negative', `square root of a negative number: sqrt(${fp.toText(x)})${why}`);
    }
    const r = fp.sqrt(x, P);
    this.cycles += COST.sqrt;
    if (this.tracing && this.tapeRoom()) this.tapeOp('sqrt', x, null, r, P);
    return r;
  }
  /** generic scalar arithmetic for ints and reals (used element-wise by vector ops) */
  arith(op, a, b, P) {
    if (op !== '/' && typeof a === 'number' && typeof b === 'number') {
      const r = op === '+' ? a + b : op === '-' ? a - b : a * b;
      if (r > INT_LIMIT || r < -INT_LIMIT) intOverflow(a, op, b);
      return r;
    }
    return this.rop(op, a, b, P);
  }
  cmp(op, a, b, P) {
    let c;
    if (typeof a === 'number' && typeof b === 'number') c = a < b ? -1 : a > b ? 1 : 0;
    else {
      const x = typeof a === 'number' ? this.conv(a, P) : a;
      const y = typeof b === 'number' ? this.conv(b, P) : b;
      c = fp.cmp(x, y);
      this.cycles += COST.cmp;
      if (this.tracing && this.tapeRoom()) {
        const res = cmpResult(op, c);
        this.tapePush({ op, a: fp.toText(x), b: fp.toText(y), exact: String(res), stored: String(res), digits: P, cost: 1 });
      }
    }
    return cmpResult(op, c);
  }
  maxmin(op, a, b, P) {
    if (typeof a === 'number' && typeof b === 'number') return op === 'max' ? Math.max(a, b) : Math.min(a, b);
    const x = typeof a === 'number' ? this.conv(a, P) : a;
    const y = typeof b === 'number' ? this.conv(b, P) : b;
    const c = fp.cmp(x, y);
    const pick = (op === 'max' ? c >= 0 : c <= 0) ? x : y;
    // the shadow is the same function of the shadows (DESIGN §2.1)
    const s = op === 'max' ? Math.max(x.s, y.s) : Math.min(x.s, y.s);
    const r = new Real(pick.m, pick.e, s);
    this.cycles += COST[op];
    if (this.tracing && this.tapeRoom()) this.tapePush({ op, a: fp.toText(x), b: fp.toText(y), exact: fp.toText(pick), stored: fp.toText(pick), digits: P, cost: 1 });
    return r;
  }
  accRead(f) {
    const a = f.acc;
    if (a === null) return new Real(0, 0, 0);
    const r = fp.round(a, this.p);
    if (this.tracing && this.tapeRoom() && r !== a && fp.cmp(r, a) !== 0) this.tapePush({ op: 'round', a: fp.toText(a), exact: fp.toText(a), stored: fp.toText(r), digits: this.p, cost: 0 });
    return r;
  }

  // -------------------------------------------------------------- tracing
  /** Is there room on the tape for another entry? When it is full, mark it truncated, so that no work is spent formatting entries that would be dropped. */
  tapeRoom() { if (this.tape.length < TAPE_MAX) return true; this.tapeTruncated = true; return false; }
  tapeOp(op, x, y, r, P) {
    this.tapePush({ op, a: fp.toText(x), b: y ? fp.toText(y) : null, exact: fp.exactText(op, x, y, P), stored: fp.toText(r), digits: P, cost: COST[op] });
  }
  tapePush(entry) {
    if (this.tape.length >= TAPE_MAX) { this.tapeTruncated = true; return; }
    entry.line = this.curLine;
    entry.text = tapeText(entry);
    this.tape.push(entry);
  }
  noteRead(buf, k) { this.reads.push(buf, k); }
  noteWrite(buf, k) { this.writes.push(buf, k); }
  noteVar(f, name) { this.varWrites.push(name); }

  // ---------------------------------------------------------------- memory
  read(V, k) {
    if (this.tracing) this.noteRead(V.buf, k);
    if (this.mem !== null) this.mem.touch(V.buf, k, false);
    const b = V.buf;
    return b.isReal ? new Real(b.m[k], b.e[k], b.s[k]) : b.iv[k];
  }
  store(V, k, val) {
    if (V.readonly) fault('read-only', `${V.label} is read-only here: it is an 'in' array, so this routine cannot change it`);
    const b = V.buf;
    if (this.writeJournal) {
      this.checkCaps();
      this.writeJournal.push(b.isReal ? [b, k, b.m[k], b.e[k], b.s[k]] : [b, k, b.iv[k]]);
    }
    if (b.isReal) {
      const r = typeof val === 'number' ? this.conv(val, this.p) : val;
      b.m[k] = r.m; b.e[k] = r.e; b.s[k] = r.s;
    } else {
      if (typeof val !== 'number') fault('type', `cannot store the real number ${fp.toText(val)} in the integer array ${V.label}; integer arrays hold whole numbers only`);
      b.iv[k] = val;
    }
    if (this.tracing) this.noteWrite(b, k);
    if (this.mem !== null) this.mem.touch(b, k, true);
  }
  readVec(V) {
    const n = V.n0, out = new Array(n);
    if (V.isMatrix) fault('shape', `${V.label} is a matrix; a vector was expected here`);
    for (let t = 0; t < n; t++) {
      const k = V.off + t * V.s0;
      if (V.buf.exists !== null && V.buf.exists[k] === 0) fault('index', `${V.label}[${t}] does not exist (only the ${V.buf.mask} triangle of ${V.buf.name} is stored)`);
      out[t] = this.read(V, k);
    }
    return out;
  }
  writeVec(V, vals) {
    if (V.readonly) fault('read-only', `${V.label} is read-only here: it is an 'in' array, so this routine cannot change it`);
    for (let t = 0; t < V.n0; t++) {
      const k = V.off + t * V.s0;
      if (V.buf.exists !== null && V.buf.exists[k] === 0) fault('index', `${V.label}[${t}] does not exist (only the ${V.buf.mask} triangle of ${V.buf.name} is stored)`);
    }
    if (this.writeJournal) {
      for (let t = 0; t < V.n0; t++) {
        this.candidate();
        this.store(V, V.off + t * V.s0, vals[t]);
      }
    } else {
      for (let t = 0; t < V.n0; t++) this.store(V, V.off + t * V.s0, vals[t]);
      this.steps += V.n0;
    }
  }

  // ----------------------------------------------------------------- calls
  /**
   * Call a routine or native. args align with callee params:
   *   array param -> View; 'in' scalar -> value (int or Real);
   *   'out'/'inout' scalar -> { frame, slot, name }.
   */
  invoke(name, args, caller, line) {
    const routine = this.compiled.get(name);
    const native = routine ? null : this.program.natives[name];
    if (!routine && !native) fault('type', `unknown routine '${name}'`);
    const params = routine ? routine.params : native.params;
    if (this.stack.length >= MAX_DEPTH) fault('call-depth', `calls are nested too deep: more than ${MAX_DEPTH} routines are running at once`);
    for (const fr of this.stack) if (fr.routine === routine && routine) fault('call-depth', `recursion is not allowed: ${name} is already running`);
    // bind dimensions and check shapes
    const dims = new Map(), dimFrom = new Map();
    const bound = new Array(params.length);
    for (let k = 0; k < params.length; k++) {
      const p = params[k], a = args[k];
      if (p.kind === 'scalar') continue;
      if (!(a instanceof View)) fault('type', `argument '${p.name}' of ${name} must be an array`);
      const wantMat = p.kind === 'matrix';
      if (a.isMatrix !== wantMat) fault('shape', `argument '${p.name}' of ${name} must be a ${p.kind}, got a ${a.isMatrix ? 'matrix' : 'vector'}`);
      const ptype = p.type || 'real';
      if (a.buf.type !== ptype) fault('type', `argument '${p.name}' of ${name} must be a ${ptype} ${p.kind}, got ${a.buf.type === 'int' ? 'an int' : 'a real'} ${p.kind}`);
      if (a.readonly && p.mode !== 'in') fault('read-only', `${a.label} is read-only, but ${name} may write to its '${p.name}'`);
      const shape = a.shape;
      (p.shape || []).forEach((entry, d) => {
        const se = parseShapeEntry(entry);
        const actual = shape[d];
        if (se.sym === null) {
          if (actual !== se.off) fault('shape', `shape mismatch: ${name} needs '${p.name}' of size ${se.off} in dimension ${d + 1}, got ${actual}`);
          return;
        }
        const val = actual - se.off;
        if (dims.has(se.sym)) {
          if (dims.get(se.sym) !== val) fault('shape', `shape mismatch in call to ${name}: ${se.sym} is ${dims.get(se.sym)} from '${dimFrom.get(se.sym)}' but ${val} from '${p.name}'`);
        } else { dims.set(se.sym, val); dimFrom.set(se.sym, p.name); }
      });
      bound[k] = a.derive({ readonly: a.readonly || p.mode === 'in', mask: p.mask || null, label: p.name });
    }
    for (const [d, v] of dims) if (v < 0) fault('shape', `shape mismatch in call to ${name}: ${d} would be ${v}`);
    // scalars
    for (let k = 0; k < params.length; k++) {
      const p = params[k], a = args[k];
      if (p.kind !== 'scalar') continue;
      if (p.mode === 'in') bound[k] = this.coerceScalar(a, p, name);
      else bound[k] = a; // reference
    }
    if (native) {
      const copy = this.enter(name, params, bound);
      return this.runNative(name, native, params, bound, caller, line, copy);
    }
    const f = new Frame(routine);
    f.callerLine = line;
    f.acc = null;
    for (let k = 0; k < params.length; k++) {
      const p = params[k];
      if (p.kind !== 'scalar') { f.arrays[routine.arraySlot.get(p.name)] = bound[k]; continue; }
      const slot = p.mode === 'in' ? routine.varSlot.get(p.name) : -1;
      if (p.mode === 'in') f.vars[slot] = bound[k];
      else {
        if (!f.outs) f.outs = [];
        f.outs.push({ ref: bound[k], name: p.name, type: p.type || 'real' });
      }
    }
    f.sampleArgs = this.enter(name, params, bound);
    this.stack.push(f);
    return f;
  }
  /**
   * The invocation boundary (API §10.1): binding has succeeded and the callee has not started.
   * Counts the call, applies its quota, opens a driver-level store record and takes a `before`
   * sample. Returns the copies of the watched arguments for a later `after` sample (or null).
   * Nothing here happens on the immediate line.
   */
  enter(name, params, bound) {
    if (this.immediate) return null;
    const n = ++this.calls[name];
    if (this.quotas !== null && this.quotas[name] !== undefined && n > this.quotas[name]) this.quotaHook(name, n, this.quotas[name]);
    if (this.mem !== null && this.stack.length === 0) this.mem.openCall(name);
    return this.sampler === null ? null : this.sampler.enter(name, params, bound);
  }
  /** A call has completed and its results have reached the caller. */
  leave(name, copy, results) {
    if (this.immediate) return;
    this.returns[name]++;
    if (this.mem !== null && this.stack.length === 0) this.mem.closeCall('done');
    if (this.sampler !== null) this.sampler.after(name, copy, results);
  }
  coerceScalar(v, p, name) {
    if (v === undefined) fault('unassigned', `argument '${p.name}' of ${name} has no value`);
    if ((p.type || 'real') === 'int') {
      if (typeof v !== 'number') fault('type', `argument '${p.name}' of ${name} must be an integer, got ${fp.toText(v)}`);
      return v;
    }
    return typeof v === 'number' ? this.conv(v, this.p) : v;
  }
  /**
   * End a routine activation. `values`: the returned values in result order (null: the end of the
   * body or a bare return). Every value is checked and converted before any reaches the caller.
   */
  doReturn(f, values = null) {
    let vals = null;
    if (f.outs) {
      const name = f.routine.name, outs = f.outs;
      if (values === null) fault('unassigned', `${name} ended without returning ${outs.map((o) => o.name).join(', ')}: end it with return ${outs.map((o) => o.name).join(', ')}`);
      vals = outs.map((o, k) => {
        const v = values[k];
        if (o.type === 'int') { if (typeof v !== 'number') fault('type', `${name} returns ${o.name} as a whole number, but this value is the real ${fp.toText(v)}`); return v; }
        return typeof v === 'number' ? this.conv(v, this.p) : v;
      });
      // results reach the caller only once the return's own work is within the caps (API §6.9)
      this.checkCaps();
      outs.forEach((o, k) => {
        o.ref.frame.vars[o.ref.slot] = vals[k];
        if (this.tracing && o.ref.name !== null) this.noteVar(o.ref.frame, o.ref.name);
      });
    } else if (!this.immediate) this.checkCaps(); // a call completes only within the caps (§10.1)
    // the job's routine is returning: keep its variables for display (DeckRun.endFrame)
    // (not an immediate-line call made while the run is paused between driver calls)
    if (this.stack.length === 1 && !this.returned && !this.immediate) this.returned = { routine: f.routine.name, scalars: this.frameScalars(f) };
    this.stack.pop();
    if (!this.immediate) this.leave(f.routine.name, f.sampleArgs, this.sampler === null ? null : resultsOf(f.outs, vals));
  }
  /** The cycle and step caps (checked between statements, after natives, before results are published). */
  checkCaps() {
    if (this.cycles > this.cycleCap) fault('cycle-cap', this.cycleMsg(this.cycleCap));
    if (this.steps > this.stepCap) fault('step-cap', this.stepMsg(this.stepCap));
  }
  runNative(name, native, params, bound, caller, line, copy = null) {
    // natives are the job's machinery: the drum is suspended while they run (API §10.7)
    const mem = this.mem;
    this.mem = null;
    let staged;
    try { staged = this.runNativeBody(name, native, params, bound); } finally { this.mem = mem; }
    if (!this.immediate) {
      let results = null;
      if (this.sampler !== null) {
        // from the staged values: two results bound to one destination must still differ here
        results = {};
        for (const p of params) if (staged.has(p.name)) { const { value } = staged.get(p.name); results[p.name] = typeof value === 'number' ? value : fp.toNumber(value); }
      }
      this.leave(name, copy, results);
    }
    return null;
  }
  runNativeBody(name, native, params, bound) {
    const vm = this;
    const args = {};
    const staged = new Map(), outNames = [];
    params.forEach((p, k) => {
      const b = bound[k];
      if (p.kind === 'scalar') {
        const view = (v) => (v === undefined ? { value: undefined, shadow: undefined }
          : { value: typeof v === 'number' ? v : fp.toNumber(v), shadow: typeof v === 'number' ? v : v.s });
        if (p.mode === 'in') { args[p.name] = view(b); return; }
        // a result: a handle with set(); the value is staged and reaches the caller when run ends
        const handle = {
          ...view(undefined),
          set(value, shadow = value) {
            let r;
            if ((p.type || 'real') === 'int') {
              if (!Number.isInteger(value) || Math.abs(value) > INT_LIMIT) fault('type', `native ${name} gave its int parameter '${p.name}' the value ${value}`);
              r = value;
            } else { r = fp.fromValue(value, vm.p); r.s = shadow; }
            staged.set(p.name, { ref: b, value: r });
            handle.value = typeof r === 'number' ? r : fp.toNumber(r);
            handle.shadow = typeof r === 'number' ? r : r.s;
          },
        };
        args[p.name] = handle;
        outNames.push(p.name);
        return;
      }
      args[p.name] = nativeArray(vm, b);
    });
    const io = {
      args, p: this.p, test: this.test, job: this.jobId, name,
      state: this.runState,
      fault: (msg, kind = 'native') => {
        if (!NATIVE_FAULT_KINDS.has(kind)) throw new Error(`native ${name}: io.fault kind '${kind}' is not one of ${[...NATIVE_FAULT_KINDS].join(', ')}`);
        fault(kind, msg);
      },
      overlaps: (a, b) => {
        const k1 = params.findIndex((p) => p.name === a), k2 = params.findIndex((p) => p.name === b);
        if (k1 < 0 || k2 < 0 || params[k1].kind === 'scalar' || params[k2].kind === 'scalar') throw new Error(`native ${name}: io.overlaps('${a}', '${b}') needs two array parameters`);
        return viewsOverlap(bound[k1], bound[k2]);
      },
    };
    const cost = typeof native.cost === 'function' ? native.cost(io) : (native.cost ?? 0);
    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) throw new Error(`native ${name}: cost must be a finite number ≥ 0, got ${cost}`);
    native.run(io);
    for (const n of outNames) if (!staged.has(n)) fault('native', `native ${name} did not give a value for ${n}`);
    this.cycles += cost;
    // caps apply here too, so natives called directly by a driver are bounded; results are
    // published only after them (API §6.9). Array writes made by run are not undone by a fault.
    this.checkCaps();
    for (const n of outNames) {
      const { ref, value } = staged.get(n);
      ref.frame.vars[ref.slot] = value;
      if (this.tracing && ref.name !== null) this.noteVar(ref.frame, ref.name);
    }
    return staged;
  }

  // ------------------------------------------------------------------- run
  get active() { return this.stack.length > 0; }

  /**
   * Execute up to maxSteps statements (Infinity allowed). Stops early when the
   * call stack empties ('done'), on a fault ('fault'), when deadline (ms, from
   * performance.now()) passes, or at a breakpoint. Returns 'paused' | 'done' | 'fault'.
   */
  /** stopAtFirst: a breakpoint on the first statement stops too (the run is not resuming from it). */
  run(maxSteps = Infinity, deadline = Infinity, breakpoints = null, stopAtFirst = false) {
    const stack = this.stack;
    let n = 0;
    this.ran = 0;
    this.breakpointHit = false;
    // The clock is read between statements once about WORK_PER_CHECK units of
    // work (steps, including vector elements, plus cycles) have been done, so a
    // time slice overruns by at most one statement plus that much work.
    let nextCheck = deadline === Infinity ? Infinity : this.steps + this.cycles + WORK_PER_CHECK;
    while (stack.length > 0) {
      const f = stack[stack.length - 1];
      const op = f.code[f.pc];
      if (op.stop && !f.pending) {
        if (n >= maxSteps) return 'paused';
        if ((n > 0 || stopAtFirst) && breakpoints !== null && breakpoints.has(f.routine.name + ':' + op.line)) {
          this.breakpointHit = true;
          return 'paused';
        }
        if (this.steps + this.cycles >= nextCheck || this.clockDue) {
          this.clockDue = false;
          if (now() > deadline) return 'paused';
          nextCheck = deadline === Infinity ? Infinity : this.steps + this.cycles + WORK_PER_CHECK;
        }
        n++;
        this.ran = n;
        if (op.step) this.steps++;
        this.statements++;
        if (this.tracing) this.beginStep(op);
      } else if (f.pending) {
        if (n >= maxSteps) return 'paused';
        this.ran = ++n; // finishing this statement consumes Step's budget, once
      }
      const pc = f.pc, depth = stack.length;
      try {
        const next = op.traversal ? this.executeOp(f, op, deadline) : op.exec(f);
        if (next === null) return 'paused';
        f.pc = next;
        if (op.step || op.traversal) {
          if (this.cycles > this.cycleCap) fault('cycle-cap', this.cycleMsg(this.cycleCap));
          if (this.steps > this.stepCap) fault('step-cap', this.stepMsg(this.stepCap));
        }
      } catch (e) {
        if (e instanceof MachineFault) {
          // leave the machine positioned at the faulting statement: undo the
          // pc advance and any frame the statement pushed (call) or popped (return)
          if (stack.length > depth) stack.length = depth;
          else if (stack.length < depth) stack.push(f);
          f.pc = pc; f.pending = null;
          this.setFault(e, f, op);
          return 'fault';
        }
        throw e;
      }
    }
    return 'done';
  }
  executeOp(f, op, deadline = Infinity) {
    if (!op.traversal) return op.exec(f);
    const work = f.pending ??= evaluate(this, () => this.traversalResult(f, op));
    for (;;) {
      const item = work.next();
      if (item.done) { f.pending = null; return item.value; }
      if (deadline !== Infinity && now() >= deadline) return null;
    }
  }

  // Scalar destinations and writes to aliased storage become visible together when a
  // traversal finishes within budget. The drum still counts accesses made before a fault.
  traversalResult(f, op) {
    const vars = f.vars.slice(), acc = f.acc;
    const writes = [];
    this.writeJournal = writes;
    try {
      const next = op.exec(f);
      this.checkCaps();
      return next;
    } catch (e) {
      if (e instanceof MachineFault) {
        f.vars = vars; f.acc = acc;
        for (let i = writes.length - 1; i >= 0; i--) {
          const [b, k, value, exp, shadow] = writes[i];
          if (b.isReal) { b.m[k] = value; b.e[k] = exp; b.s[k] = shadow; }
          else b.iv[k] = value;
        }
      }
      throw e;
    } finally {
      this.writeJournal = null;
    }
  }

  slicePoint() {
    if (++this.traversalWork < 64) return false;
    this.traversalWork = 0;
    return true;
  }

  candidate() {
    this.steps++;
    this.checkCaps();
  }
  /** Switch tracing on or off between statements (clears the last statement's trace). */
  setTracing(on) {
    this.tracing = !!on;
    this.reads = []; this.writes = []; this.varWrites = []; this.tape = []; this.tapeTruncated = false; this.recentTape = [];
  }
  beginStep(op) {
    if (this.tape.length) {
      const rt = this.recentTape;
      for (const e of this.tape) rt.push(e);
      if (this.tapeTruncated) rt.push({ gap: true, line: this.curLine, text: '' });   // operations of that statement not listed
      if (rt.length > 2 * RECENT_MAX) rt.splice(0, rt.length - RECENT_MAX);
    }
    this.reads = []; this.writes = []; this.varWrites = []; this.tape = []; this.tapeTruncated = false;
    this.curLine = op.line;
  }
  setFault(e, f, op) {
    this.fault = {
      kind: e.kind, message: e.message, routine: f.routine.name, line: op.line,
      stack: this.callStack(),
      statement: this.statements, // the faulting statement's number (1-based); stop at statement - 1 to land just before it
    };
  }

  // ------------------------------------------------------------ inspection
  /** [{ routine, line }] from outermost to innermost; line of the next statement (or of the call, for callers). */
  callStack() {
    const out = [];
    for (let d = 0; d < this.stack.length; d++) {
      const f = this.stack[d];
      const line = d === this.stack.length - 1 ? f.code[f.pc].line : this.stack[d + 1].callerLine;
      out.push({ routine: f.routine.name, line });
    }
    return out;
  }
  position() {
    if (!this.stack.length) return null;
    const f = this.stack[this.stack.length - 1];
    return { routine: f.routine.name, line: f.code[f.pc].line, depth: this.stack.length - 1 };
  }
  /** Read and write sets for the next op, without executing it on this machine. */
  accesses() {
    const frame = this.stack.at(-1);
    if (!frame || this.fault || !frame.code[frame.pc]?.stop) return emptyAccesses();
    this.accessPreview ??= new AccessPreview(this.program, { test: this.test });
    return this.accessPreview.inspect(this, frame);
  }
  /** The scalars of a frame: [{ name, role, type, value, text, shadow }]. */
  frameScalars(f) {
    const r = f.routine;
    const scalars = [];
    const names = [...r.varSlot.keys()].concat(f.extra ? [...f.extra.keys()] : []);
    for (const name of names) {
      const slot = r.varSlot.has(name) ? r.varSlot.get(name) : f.extra.get(name);
      scalars.push({ name, role: r.roles.get(name) || 'local', ...describeValue(f.vars[slot]) });
    }
    return scalars;
  }
  /** Describe a frame (default: innermost; depth 0 = outermost; 'root' = memory). */
  frameInfo(depth = this.stack.length - 1) {
    const f = depth === 'root' ? this.root : this.stack[depth];
    if (!f) return null;
    const r = f.routine;
    const scalars = this.frameScalars(f);
    const arrays = [];
    for (const [name, slot] of r.arraySlot) {
      const V = f.arrays[slot];
      if (!V) continue;
      arrays.push({ name, kind: V.isMatrix ? 'matrix' : 'vector', type: V.buf.type, shape: V.shape, readonly: V.readonly, array: V.buf.name, view: V });
    }
    return {
      routine: r.name,
      line: depth === 'root' ? null : (f === this.stack[this.stack.length - 1] ? f.code[f.pc].line : this.stack[depth + 1].callerLine),
      scalars, arrays,
      acc: r.usesAcc || f.acc ? describeValue(f.acc || new Real(0, 0, 0)) : null,
    };
  }
  /** Reads and writes of the statement just executed (tracing only), in base-array coordinates. */
  lastAccess() {
    const conv = (list) => {
      const out = [];
      for (let t = 0; t < list.length; t += 2) {
        const b = list[t], k = list[t + 1];
        const c = b.coords(k);
        out.push({ array: b.name, i: c[0], j: c[1] ?? null, index: k });
      }
      return out;
    };
    return { reads: conv(this.reads), writes: conv(this.writes), scalars: [...new Set(this.varWrites)] };
  }

  // --------------------------------------------------------- immediate line
  /**
   * Execute one statement (or evaluate one expression) against the paused
   * state: the innermost frame, or the memory frame if nothing is running.
   * Does not count cycles or steps. Returns
   * { ok, value?, tape, access, error? (LangError), fault? }.
   */
  execImmediate(src, opts = {}) {
    const f = this.stack.length ? this.stack[this.stack.length - 1] : this.root;
    if (!f) return { ok: false, error: new LangError('nothing to run against', 1, 1) };
    let ast;
    try {
      ast = parse(src, { allowExpr: true });
    } catch (e) { if (e instanceof LangError) return { ok: false, error: e }; throw e; }
    if (ast.length !== 1) return { ok: false, error: new LangError(ast.length ? 'type one statement at a time' : 'nothing to run', 1, 1) };
    const s = ast[0];
    if (s.body || s.branches) return { ok: false, error: new LangError('the immediate line takes one simple statement or expression (no loops or ifs)', 1, s.col) };
    if (['break', 'continue', 'return', 'pass'].includes(s.type)) return { ok: false, error: new LangError(`'${s.type}' cannot be used on the immediate line: it takes one simple statement or expression`, 1, s.col) };
    const r = f.routine;
    const extraScalars = new Set([...r.varSlot.keys(), ...(f.extra ? f.extra.keys() : [])]);
    const info = r.info;
    const params = info.params;
    const callables = info.callables || new Map();
    const an = analyze(ast, {
      name: r.name, params,
      features: new Set(info.features || []), disabled: new Set(info.disabled || []),
      callables, extraScalars, immediate: true,
      extraArrays: r.extraArrays,
    });
    if (an.errors.length) return { ok: false, error: an.errors[0] };
    const memo = this.snapshotState();
    const pending = f.pending;
    f.pending = null;
    // new local names get slots in this frame only
    for (const n of an.locals) {
      if (!r.varSlot.has(n) && !(f.extra && f.extra.has(n))) {
        if (!f.extra) f.extra = new Map();
        f.extra.set(n, f.vars.length);
        f.vars.push(undefined);
      }
    }
    const visibleSlots = f.vars.length;
    const saved = {
      stepMsg: this.stepMsg, immediateCap: this.immediateCap, traversalWork: this.traversalWork,
      statements: this.statements,
      cycles: this.cycles, steps: this.steps, tracing: this.tracing, stepCap: this.stepCap, cycleCap: this.cycleCap,
      reads: this.reads, writes: this.writes, varWrites: this.varWrites, tape: this.tape, tapeTruncated: this.tapeTruncated, curLine: this.curLine,
      recentTape: this.recentTape,
    };
    this.recentTape = this.recentTape.slice();     // the line works on a copy: a history already handed out never changes
    let result;
    const depth = this.stack.length;
    // the immediate line changes memory only: no counts, quotas, samples or drum, and natives it
    // calls see a temporary copy of the run state (API §10.1)
    const platform = { immediate: this.immediate, mem: this.mem, runState: this.runState };
    try {
      this.immediate = true;
      this.mem = null;
      this.runState = structuredClone(platform.runState);
      this.tracing = true;
      this.cycleCap = Infinity;
      const cap = opts.stepCap ?? IMMEDIATE_STEP_CAP;
      this.immediateCap = cap;
      this.stepMsg = () => `stopped: the immediate line ran more than ${cap} steps; nothing was changed`;
      this.stepCap = this.steps + cap;
      this.beginStep({ line: 0 });
      // Try may mention acc for the first time. Its compiler flags belong to this line,
      // so a failed or read-only experiment leaves the routine's register display intact.
      const c = new Compiler(this, { ...r }, f.extra);
      c.hidden = visibleSlots;
      if (s.type === 'expr') {
        c.suspending = hasTraversal(s, true);
        const shape = s.expr.shape;
        const get = shape === 'v' ? c.vx(s.expr, false) : shape === 'b' ? c.cond(s.expr) : c.sx(s.expr, false);
        const value = this.executeOp(f, { traversal: c.suspending, exec: get });
        this.checkCaps();
        if (shape === 'v' || s.expr.type === 'shape' && !s.expr.axis) {
          result = { ok: true, value: { kind: 'vector', items: value.map(describeValue) } };
        } else if (shape === 'b') {
          result = { ok: true, value: { kind: 'boolean', value } };
        } else {
          result = { ok: true, value: { kind: 'scalar', ...describeValue(value) } };
        }
      } else {
        const ops = [];
        c.stmt(s, ops, null);
        const ret = new Op(0, false); ret.exec = () => -1;
        ops.push(ret);
        link(ops);
        let pc = 0;
        while (pc >= 0 && pc < ops.length - 1) {
          pc = this.executeOp(f, ops[pc]);
          this.checkCaps();
          // a call pushed a frame: run it to completion
          if (this.stack.length > depth) {
            const st = this.runNested(depth);
            if (st) { result = { ok: false, fault: st }; break; }
          }
        }
        if (!result) result = { ok: true };
      }
    } catch (e) {
      while (this.stack.length > depth) this.stack.pop();
      if (e instanceof MachineFault) result = { ok: false, fault: { kind: e.kind, message: e.message, routine: r.name, line: 0 } };
      else if (e instanceof LangError) result = { ok: false, error: e }; // e.g. a literal out of range
      else throw e;
    } finally {
      if (result) { result.tape = this.tape; result.access = this.lastAccess(); }
      // a line that fails changes nothing: memory, variables and acc go back to how they were
      f.pending = pending;
      if (!result || !result.ok) this.restoreState(memo);
      else f.vars.length = visibleSlots;
      Object.assign(this, saved, platform);
    }
    return result;
  }
  /** Copy every buffer and variable reachable from the stack and the memory frame. */
  snapshotState() {
    const frames = this.root ? [...this.stack, this.root] : [...this.stack];
    const bufs = new Set();
    for (const f of frames) for (const V of f.arrays) if (V) bufs.add(V.buf);
    return {
      frames: frames.map((f) => ({ f, vars: f.vars.slice(), extra: f.extra && new Map(f.extra), acc: f.acc })),
      bufs: [...bufs].map((b) => (b.isReal ? { b, m: b.m.slice(), e: b.e.slice(), s: b.s.slice() } : { b, iv: b.iv.slice() })),
    };
  }
  restoreState(memo) {
    for (const { f, vars, extra, acc } of memo.frames) { f.vars = vars; f.extra = extra; f.acc = acc; }
    for (const x of memo.bufs) { if (x.iv) x.b.iv.set(x.iv); else { x.b.m.set(x.m); x.b.e.set(x.e); x.b.s.set(x.s); } }
  }
  runNested(depth) {
    // run frames above `depth` to completion; return a fault description or null
    const stack = this.stack;
    while (stack.length > depth) {
      const f = stack[stack.length - 1];
      const op = f.code[f.pc];
      if (op.step) this.steps++;
      try {
        f.pc = this.executeOp(f, op);
        if (this.steps > this.stepCap) fault('step-cap', `stopped: the immediate line ran more than ${this.immediateCap} steps; nothing was changed`);
      } catch (e) {
        if (e instanceof MachineFault) {
          const fl = { kind: e.kind, message: e.message, routine: f.routine.name, line: op.line };
          while (stack.length > depth) stack.pop();
          return fl;
        }
        throw e;
      }
    }
    return null;
  }
}

function cmpResult(op, c) {
  switch (op) {
    case '<': return c < 0;
    case '<=': return c <= 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '==': return c === 0;
    default: return c !== 0;
  }
}

/** a % b with the sign of b (floored), for // and %; ints only, b = 0 faults */
function intMod(name, a, b) {
  if (typeof a !== 'number' || typeof b !== 'number') fault('type', `${name} takes whole numbers only, but ${fp.toText(typeof a !== 'number' ? a : b)} is a real. There is no whole-number quotient of reals; for real division use /`);
  if (b === 0) fault('divide-by-zero', `division by zero: ${a} ${name} 0`);
  let r = a % b;
  if (r !== 0 && (r < 0) !== (b < 0)) r += b;
  return r === 0 ? 0 : r;
}
function intOverflow(a, op, b) {
  fault('integer-overflow', `integer overflow: ${a} ${op} ${b} is beyond ±10⁹, the machine's integer limit. Use reals (write 1000.0, not 1000) for larger numbers`);
}

const SYM = { '+': '+', '-': '−', '*': '×', '/': '÷' };
function tapeText(t) {
  switch (t.op) {
    case 'sqrt': return `√${t.a} = ${t.exact} → ${t.stored}`;
    case 'convert': return `${t.a} → ${t.stored}`;
    case 'round': return `acc ${t.a} → ${t.stored}`;
    case 'max': case 'min': return `${t.op}(${t.a}, ${t.b}) = ${t.stored}`;
    case '<': case '<=': case '>': case '>=': case '==': case '!=':
      return `${t.a} ${t.op} ${t.b} → ${t.stored}`;
    default: return `${t.a} ${SYM[t.op]} ${t.b} = ${t.exact} → ${t.stored}`;
  }
}

/** { type: 'int'|'real'|null, value (number), text, shadow } for a scalar value */
export function describeValue(v) {
  if (v === undefined || v === null) return { type: null, value: null, text: '—', shadow: null };
  if (typeof v === 'number') return { type: 'int', value: v, text: String(v), shadow: v };
  return { type: 'real', value: fp.toNumber(v), text: fp.toText(v), shadow: v.s };
}

const NATIVE_FAULT_KINDS = new Set(['native', 'divide-by-zero', 'sqrt-negative', 'overflow', 'shape', 'index', 'type']);

/** The flat cells of a view that exist (within its triangle and the buffer's mask). */
function* viewCells(V) {
  const b = V.buf;
  if (!V.isMatrix) {
    for (let t = 0; t < V.n0; t++) { const k = V.off + t * V.s0; if (b.exists === null || b.exists[k]) yield k; }
    return;
  }
  for (let i = 0; i < V.n0; i++) for (let j = 0; j < V.n1; j++) {
    const d = i - j;
    if (d < V.dlo || d > V.dhi) continue;
    const k = V.off + i * V.s0 + j * V.s1;
    if (b.exists === null || b.exists[k]) yield k;
  }
}
/** Whether two views share any cell of memory (API §10.9, io.overlaps). */
export function viewsOverlap(A, B) {
  if (A.buf !== B.buf) return false;
  const a = new Set(viewCells(A));
  for (const k of viewCells(B)) if (a.has(k)) return true;
  return false;
}
/** A view's machine values as plain numbers, read directly (no touch, never faults; masked cells 0). */
export function viewPlain(V) {
  const b = V.buf;
  const val = (k) => (b.exists !== null && !b.exists[k] ? 0 : b.isReal ? fp.toNumber({ m: b.m[k], e: b.e[k] }) : b.iv[k]);
  if (!V.isMatrix) return Array.from({ length: V.n0 }, (_, t) => val(V.off + t * V.s0));
  return Array.from({ length: V.n0 }, (_, i) => Array.from({ length: V.n1 }, (_, j) => {
    const d = i - j;
    return d < V.dlo || d > V.dhi ? 0 : val(V.off + i * V.s0 + j * V.s1);
  }));
}
function resultsOf(outs, vals) {
  const r = {};
  if (outs) outs.forEach((o, k) => { const v = vals[k]; r[o.name] = typeof v === 'number' ? v : fp.toNumber(v); });
  return r;
}

function nativeArray(vm, V) {
  const at = (i, j) => (V.isMatrix ? addr2(V, i, j, false) : addr1(V, i, false));
  const val = (k) => { const x = vm.read(V, k); return typeof x === 'number' ? x : fp.toNumber(x); };
  const sh = (k) => { const x = vm.read(V, k); return typeof x === 'number' ? x : x.s; };
  return {
    rows: V.n0, cols: V.isMatrix ? V.n1 : 1, length: V.n0, type: V.buf.type,
    get: (i, j) => val(at(i, j)),
    shadow: (i, j) => sh(at(i, j)),
    set(i, a, b, c) {
      // vector: set(i, value, shadow?)   matrix: set(i, j, value, shadow?)
      let k, value, shadow;
      if (V.isMatrix) { k = at(i, a); value = b; shadow = c === undefined ? b : c; }
      else { k = at(i); value = a; shadow = b === undefined ? a : b; }
      if (V.buf.isReal) {
        const r = fp.fromValue(value, vm.p);
        r.s = shadow;
        vm.store(V, k, r);
      } else {
        if (!Number.isInteger(value) || Math.abs(value) > INT_LIMIT) fault('type', `native wrote a non-integer to ${V.label}`);
        vm.store(V, k, value);
      }
    },
  };
}

// --------------------------------------------------------------- compiler

function link(ops) {
  // default fall-through, then jump threading
  for (let i = 0; i < ops.length; i++) if (ops[i].next === -1) ops[i].next = i + 1;
  const resolve = (pc) => {
    let guard = 0;
    while (pc >= 0 && pc < ops.length && ops[pc].kind === 'jump' && guard++ < ops.length) pc = ops[pc].next;
    return pc;
  };
  for (const op of ops) { op.next = resolve(op.next); if (op.alt !== -1) op.alt = resolve(op.alt); }
}

function compileRoutine(vm, info) {
  const r = {
    name: info.name, params: info.params, info,
    varSlot: new Map(), arraySlot: new Map(), roles: new Map(),
    nSlots: 0, nArrays: 0, code: null, usesAcc: false,
    extraArrays: null,
  };
  for (const p of info.params) {
    if (p.kind === 'scalar') { if (p.mode === 'in') { r.varSlot.set(p.name, r.nSlots++); r.roles.set(p.name, 'in'); } }
    else r.arraySlot.set(p.name, r.nArrays++);
  }
  for (const l of info.analysis.locals) if (!r.varSlot.has(l)) r.varSlot.set(l, r.nSlots++);
  // the provisional preview of each result (API §6.9): the variable the final return names
  const fin = finalReturn(info.ast);
  r.preview = fin && fin.values.length ? fin.values.map((v) => (v.type === 'name' ? v.name : null)) : null;
  const c = new Compiler(vm, r, null);
  const ops = [];
  c.block(info.ast, ops, null);
  const lastLine = lastLineOf(info.ast) || 1;
  const ret = new Op(lastLine, false);
  ret.kind = 'return';
  ret.exec = (f) => { vm.doReturn(f, null); return 0; };
  ops.push(ret);
  link(ops);
  r.code = ops;
  r.nSlots = Math.max(r.nSlots, c.slotCount());
  return r;
}

function lastLineOf(stmts) {
  let L = 0;
  for (const s of stmts || []) {
    L = Math.max(L, s.line);
    if (s.body) L = Math.max(L, lastLineOf(s.body));
    if (s.branches) for (const b of s.branches) L = Math.max(L, lastLineOf(b.body));
    if (s.elseBody) L = Math.max(L, lastLineOf(s.elseBody));
  }
  return L;
}

/** Builds a memory-level pseudo routine for the immediate line when nothing is running. */
export function makeRootRoutine(info, arrays, scalars) {
  const r = {
    name: '(memory)', params: [], info,
    varSlot: new Map(), arraySlot: new Map(), roles: new Map(),
    nSlots: 0, nArrays: 0, code: [], usesAcc: false, extraArrays: new Map(),
  };
  for (const [name, V] of arrays) { r.arraySlot.set(name, r.nArrays++); r.extraArrays.set(name, { kind: V.isMatrix ? 'matrix' : 'vector', type: V.buf.type, mode: 'inout' }); }
  for (const name of scalars) { r.varSlot.set(name, r.nSlots++); r.roles.set(name, 'memory'); }
  const end = new Op(0, false); end.exec = () => 0;
  r.code = [end];
  return r;
}

class Compiler {
  constructor(vm, routine, extra) {
    this.vm = vm; this.r = routine; this.extra = extra;
    this.hidden = routine.nSlots;
    this.bindings = new Map();
    this.p = vm.p; this.P2 = vm.P2;
  }
  slotCount() { return this.hidden; }
  newHidden() { return this.hidden++; }
  varSlot(name) {
    if (this.bindings.has(name)) return this.bindings.get(name);
    if (this.r.varSlot.has(name)) return this.r.varSlot.get(name);
    if (this.extra && this.extra.has(name)) return this.extra.get(name);
    throw new Error(`internal: no slot for ${name}`);
  }

  block(stmts, ops, loop) { for (const s of stmts) this.stmt(s, ops, loop); }

  stmt(s, ops, loop) {
    const outer = this.suspending;
    this.suspending = hasTraversal(s, true);
    try { this.compileStmt(s, ops, loop); }
    finally { this.suspending = outer; }
  }

  op(line, step, stop = step) {
    const op = new Op(line, step, stop);
    op.traversal = this.suspending;
    return op;
  }

  operand(fn) {
    if (!this.suspending) return fn;
    const vm = this.vm;
    return (f) => {
      const values = vm.operands;
      if (!values) return fn(f);
      if (!values.has(fn)) values.set(fn, fn(f));
      return values.get(fn);
    };
  }

  compileStmt(s, ops, loop) {
    const vm = this.vm;
    switch (s.type) {
      case 'assign': return this.assign(s, ops);
      case 'swap': return this.swap(s, ops);
      case 'call': return this.call(s, ops);
      case 'break': case 'continue': {
        const op = this.op(s.line, true);
        op.exec = () => op.next;
        (s.type === 'break' ? loop.breaks : loop.continues).push(op);
        ops.push(op);
        return;
      }
      case 'pass': return;
      case 'return': {
        // the final return (API §6.9) is the routine's ending: no step, but the debugger stops on it
        const op = this.op(s.line, !s.final, true);
        const vals = s.values.map((v) => this.sx(v, false));
        if (vals.length) op.exec = (f) => { const v = vals.map((g) => g(f)); vm.doReturn(f, v); return 0; };
        if (!vals.length) op.exec = (f) => { if (f.outs) throw new Error('internal: bare return with results'); vm.doReturn(f, []); return 0; };
        ops.push(op);
        return;
      }
      case 'while': {
        const test = this.op(s.line, true);
        const C = this.cond(s.cond);
        test.exec = (f) => (C(f) ? test.next : test.alt);
        ops.push(test);
        const L = { breaks: [], continues: [] };
        this.block(s.body, ops, L);
        const back = this.op(s.line, false); back.kind = 'jump';
        back.next = ops.indexOf(test);
        back.exec = () => back.next;
        ops.push(back);
        test.alt = ops.length;
        for (const b of L.breaks) b.next = ops.length;
        for (const c of L.continues) c.next = back.next;
        return;
      }
      case 'unpack': {
        const op = this.op(s.line, true), array = this.viewRef(s.expr.array);
        const slots = s.targets.map((t) => this.varSlot(t.name));
        op.exec = (f) => {
          const shape = array(f).shape;
          for (let i = 0; i < slots.length; i++) {
            f.vars[slots[i]] = shape[i];
            if (vm.tracing) vm.noteVar(f, s.targets[i].name);
          }
          return op.next;
        };
        ops.push(op);
        return;
      }
      case 'foreach': {
        const init = this.op(s.line, true), next = this.op(s.line, true);
        const iterSlot = this.newHidden(), indexSlot = this.newHidden();
        const slots = s.vars.map((name) => this.varSlot(name)), iter = this.iterator(s.iter);
        const visit = (f, k, op) => {
          const source = f.vars[iterSlot];
          if (k >= source.length) return op.alt;
          const vals = source.at(k, vm);
          f.vars[indexSlot] = k;
          for (let j = 0; j < slots.length; j++) {
            f.vars[slots[j]] = vals[j];
            if (vm.tracing) vm.noteVar(f, s.vars[j]);
          }
          return op.next;
        };
        init.exec = (f) => { f.vars[iterSlot] = iter(f); return visit(f, 0, init); };
        next.exec = (f) => visit(f, f.vars[indexSlot] + 1, next);
        ops.push(init);
        next.next = ops.length;
        const L = { breaks: [], continues: [] };
        this.block(s.body, ops, L);
        const increment = ops.length;
        ops.push(next);
        init.alt = next.alt = ops.length;
        for (const b of L.breaks) b.next = ops.length;
        for (const c of L.continues) c.next = increment;
        return;
      }
      case 'for': {
        const From = s.from ? this.sx(s.from, false) : () => 0, To = this.sx(s.to, false), Step = s.step ? this.sx(s.step, false) : () => 1;
        const vslot = this.varSlot(s.var), cslot = this.newHidden(), hslot = this.newHidden(), sslot = this.newHidden();
        const name = s.var;
        const init = this.op(s.line, true);
        init.exec = (f) => {
          const lo = From(f), hi = To(f), st = Step(f);
          for (const v of [lo, hi, st]) if (typeof v !== 'number') fault('type', `range takes whole numbers, but ${describeValue(v).text} is a real. '/' always gives a real, so use // for a whole-number quotient`);
          if (st === 0) fault('type', `range step must not be 0`);
          if (st > 0 ? lo >= hi : lo <= hi) return init.alt;
          f.vars[cslot] = lo; f.vars[hslot] = hi; f.vars[sslot] = st; f.vars[vslot] = lo;
          if (vm.tracing) vm.noteVar(f, name);
          return init.next;
        };
        ops.push(init);
        const L = { breaks: [], continues: [] };
        const bodyStart = ops.length;
        this.block(s.body, ops, L);
        const nxt = this.op(s.line, true);
        nxt.exec = (f) => {
          const st = f.vars[sslot], c = f.vars[cslot] + st;
          if (st > 0 ? c >= f.vars[hslot] : c <= f.vars[hslot]) return nxt.alt;
          f.vars[cslot] = c; f.vars[vslot] = c;
          if (vm.tracing) vm.noteVar(f, name);
          return bodyStart;
        };
        nxt.next = bodyStart;
        const nxtIndex = ops.length;
        ops.push(nxt);
        init.alt = ops.length; nxt.alt = ops.length;
        for (const b of L.breaks) b.next = ops.length;
        for (const c of L.continues) c.next = nxtIndex;
        return;
      }
      case 'if': {
        const jumps = [];
        let prevTest = null;
        for (const br of s.branches) {
          const t = this.op(br.line, true);
          const C = this.cond(br.cond);
          t.exec = (f) => (C(f) ? t.next : t.alt);
          if (prevTest) prevTest.alt = ops.length;
          ops.push(t);
          this.block(br.body, ops, loop);
          const j = this.op(br.line, false); j.kind = 'jump'; j.exec = () => j.next;
          ops.push(j); jumps.push(j);
          prevTest = t;
        }
        prevTest.alt = ops.length;
        if (s.elseBody) this.block(s.elseBody, ops, loop);
        for (const j of jumps) j.next = ops.length;
        return;
      }
      default: throw new Error('internal: unknown statement ' + s.type);
    }
  }

  iterator(iter) {
    if (iter.kind === 'range') {
      const args = iter.args.map((a) => this.sx(a, false));
      return (f) => {
        const values = args.map((get) => get(f));
        for (const n of values) if (typeof n !== 'number') fault('type', 'range takes integer bounds; use // for a whole-number quotient');
        const [lo, hi, step = 1] = values.length === 1 ? [0, values[0]] : values;
        if (step === 0) fault('type', 'range step must not be 0');
        return { length: Math.max(0, Math.ceil((hi - lo) / step)), at: (k) => [lo + k * step] };
      };
    }
    const views = iter.args.map((a) => this.viewRef(a));
    return (f) => {
      const vectors = views.map((get) => get(f));
      const length = vectors[0].n0;
      if (vectors.some((v) => v.n0 !== length)) fault('shape', 'zip requires vectors of equal length');
      return { length, at(k, machine) {
        const values = vectors.map((v) => machine.read(v, addr1(v, k)));
        return iter.kind === 'enumerate' ? [k, values[0]] : values;
      } };
    };
  }

  comprehension(node, wide, reducer = null) {
    const vm = this.vm, P = wide ? this.P2 : this.p;
    const iter = this.iterator(node.iter);
    const slots = node.vars.map(() => this.newHidden());
    const outer = this.bindings;
    this.bindings = new Map(outer);
    node.vars.forEach((name, k) => this.bindings.set(name, slots[k]));
    const value = this.sx(node.value, wide);
    const filter = node.filter && this.cond(node.filter, wide);
    this.bindings = outer;
    const nested = hasTraversal(node.value, true) || hasTraversal(node.filter, true);
    const nestedIter = hasTraversal(node.iter, true);
    return traversalValue(vm, function* (f) {
      const source = nestedIter ? yield* evaluate(vm, () => iter(f)) : iter(f);
      const items = reducer ? null : [];
      const limit = items ? (vm.root?.arrays || f.arrays).reduce((n, v) => Math.max(n, v.buf.size), 64) : 0;
      const candidate = () => (!filter || filter(f)) ? value(f) : undefined;
      let total;
      for (let k = 0; k < source.length; k++) {
        vm.candidate();
        const vals = source.at(k, vm);
        for (let j = 0; j < slots.length; j++) f.vars[slots[j]] = vals[j];
        const item = nested ? yield* evaluate(vm, candidate) : candidate();
        if (item !== undefined) {
          if (items) {
            if (items.length >= limit) fault('shape', `comprehension is too long: this job allows up to ${limit} entries`);
            items.push(item);
          } else total = reduceItem(vm, reducer, total, item, P);
        }
        vm.checkCaps();
        if (vm.slicePoint()) yield;
      }
      return items ?? reductionResult(reducer, total);
    });
  }

  // ---------------------------------------------------------- assignment
  assign(s, ops) {
    const vm = this.vm;
    const op = this.op(s.line, true);
    const t = s.target;
    const bop = s.op === '=' ? null : s.op[0];
    if (s.acc) {
      this.r.usesAcc = true;
      const P = this.P2;
      const R = this.sx(s.expr, true);
      op.exec = (f) => {
        let v = R(f);
        if (bop) v = vm.arith(bop, f.acc || new Real(0, 0, 0), v, P);
        v = typeof v === 'number' ? vm.conv(v, P) : fp.round(v, P);
        f.acc = v;
        if (vm.tracing) vm.noteVar(f, 'acc');
        return op.next;
      };
    } else if (s.vector) {
      const TV = this.viewRef(t);
      const vecRhs = s.expr.shape === 'v';
      const R = vecRhs ? this.vx(s.expr, false) : this.sx(s.expr, false);
      const P = this.p;
      op.exec = (f) => {
        const V = TV(f);
        if (V.readonly) fault('read-only', `${V.label} is read-only here: it is an 'in' array, so this routine cannot change it`);
        const n = V.n0;
        let vals;
        if (vecRhs) {
          vals = R(f);
          if (vals.length !== n) fault('shape', `vector lengths differ: ${n} entries on the left, ${vals.length} on the right`);
        } else { const x = R(f); vals = new Array(n).fill(x); }
        if (bop) {
          const old = vm.readVec(V);
          for (let k = 0; k < n; k++) vals[k] = vm.arith(bop, old[k], vals[k], P);
        }
        vm.writeVec(V, vals);
        return op.next;
      };
    } else if (t.type === 'name') {
      const slot = this.varSlot(t.name), name = t.name;
      const R = this.sx(s.expr, false);
      const P = this.p;
      if (!bop) op.exec = (f) => { f.vars[slot] = R(f); if (vm.tracing) vm.noteVar(f, name); return op.next; };
      else {
        const isDiv = bop === '/';
        op.exec = (f) => {
          const old = f.vars[slot];
          if (old === undefined) unassigned(name);
          const v = R(f);
          f.vars[slot] = isDiv ? vm.rop('/', old, v, P) : vm.arith(bop, old, v, P);
          if (vm.tracing) vm.noteVar(f, name);
          return op.next;
        };
      }
    } else {
      // element
      const A = this.addrFn(t);
      const R = this.sx(s.expr, false);
      const P = this.p;
      op.exec = (f) => {
        const [V, k] = A(f);
        let v = R(f);
        if (bop) v = bop === '/' ? vm.rop('/', vm.read(V, k), v, P) : vm.arith(bop, vm.read(V, k), v, P);
        vm.store(V, k, v);
        return op.next;
      };
    }
    ops.push(op);
  }

  swap(s, ops) {
    const vm = this.vm;
    const op = this.op(s.line, true);
    if (s.vector) {
      const A = this.viewRef(s.a), B = this.viewRef(s.b);
      op.exec = (f) => {
        const VA = A(f), VB = B(f);
        if (VA.n0 !== VB.n0) fault('shape', `cannot swap vectors of different lengths (${VA.n0} and ${VB.n0})`);
        const a = vm.readVec(VA), b = vm.readVec(VB);
        vm.writeVec(VA, b); vm.writeVec(VB, a);
        return op.next;
      };
    } else {
      const get = (t) => {
        if (t.type === 'name') {
          const slot = this.varSlot(t.name), name = t.name;
          return {
            read: (f) => { const v = f.vars[slot]; if (v === undefined) unassigned(name); return v; },
            loc: () => null,
            write: (f, _l, v) => { f.vars[slot] = v; if (vm.tracing) vm.noteVar(f, name); },
          };
        }
        const A = this.addrFn(t);
        return { loc: A, read: null, write: (f, l, v) => vm.store(l[0], l[1], v) };
      };
      const X = get(s.a), Y = get(s.b);
      op.exec = (f) => {
        const lx = X.loc(f), ly = Y.loc(f);
        const vx = lx ? vm.read(lx[0], lx[1]) : X.read(f);
        const vy = ly ? vm.read(ly[0], ly[1]) : Y.read(f);
        X.write(f, lx, vy); Y.write(f, ly, vx);
        return op.next;
      };
    }
    ops.push(op);
  }

  call(s, ops) {
    const vm = this.vm;
    const op = this.op(s.line, true);
    op.kind = 'call';
    const sig = this.r.info.callables.get(s.name);
    let ai = 0, ti = 0;
    const argFns = sig.params.map((p) => {
      if (p.kind === 'scalar' && p.mode === 'out') {
        const t = s.targets[ti++];
        const slot = this.varSlot(t.name), name = t.name;
        return (f) => ({ frame: f, slot, name });
      }
      const a = s.args[ai++];
      if (p.kind !== 'scalar') return this.viewRef(a);
      return this.sx(a, false);
    });
    const name = s.name;
    op.exec = (f) => {
      const args = argFns.map((g) => g(f));
      if (op.traversal) vm.checkCaps();
      vm.invoke(name, args, f, op.line);
      return op.next;
    };
    ops.push(op);
  }

  // ------------------------------------------------------ array references
  /** Ordinary programs pay no extra work for the debugger's subscript classification. */
  indexExpr(node) {
    const evaluate = this.sx(node, false);
    return this.vm instanceof AccessPreview ? this.vm.subscript(evaluate) : evaluate;
  }

  /** closure (f) => View for a bare array name or a slice expression */
  arrayRef(node) {
    const slot = this.r.arraySlot.get(node.name);
    if (slot === undefined) throw new Error('internal: no array ' + node.name);
    if (!node.transposed) return (f) => f.arrays[slot];
    return (f) => {
      const v = f.arrays[slot];
      if (v.buf.mask || v.dlo !== -Infinity || v.dhi !== Infinity)
        fault('index', `cannot transpose ${v.label}: it has a triangular mask`);
      return new View(v.buf, v.off, v.n1, v.s1, v.n0, v.s0, true, v.readonly, -Infinity, Infinity, v.label + '.T');
    };
  }

  viewRef(node) { return this.operand(this.viewRefValue(node)); }
  viewRefValue(node) {
    const array = this.arrayRef(node);
    if (node.type === 'name') return array;
    const parts = node.parts.map((p) => (p.type === 'at' ? { t: 'at', e: this.indexExpr(p.expr) }
      : p.type === 'range' ? { t: 'range', lo: p.lo ? this.indexExpr(p.lo) : null, hi: p.hi ? this.indexExpr(p.hi) : null } : { t: 'all' }));
    const label = node.name;
    return (f) => {
      const V = array(f);
      if (!V.isMatrix) {
        const p0 = parts[0];
        if (p0.t === 'all') return V;
        const [lo, hi] = sliceBounds(p0.lo ? p0.lo(f) : null, p0.hi ? p0.hi(f) : null, V.n0, V.label, '');
        if (hi <= lo) return new View(V.buf, V.off, 0, V.s0, 1, 1, false, V.readonly, -Infinity, Infinity, `${label}[${lo}:${hi}]`);
        return new View(V.buf, V.off + lo * V.s0, hi - lo, V.s0, 1, 1, false, V.readonly, -Infinity, Infinity, `${label}[${lo}:${hi}]`);
      }
      const [p0, p1] = parts;
      // [first, last (inclusive), fixed index?] or null when empty
      const ev = (p, n, which) => {
        if (p.t === 'at') {
          const raw = p.e(f), i = relativeIndex(raw, n);
          if (typeof i !== 'number') fault('type', INDEX_REAL(i));
          if (i < 0 || i >= n) fault('index', `index ${raw} is out of range for the${which} of ${V.label}: they are numbered 0 to ${n - 1}.`);
          return [i, i, true];
        }
        if (p.t === 'all') return n === 0 ? null : [0, n - 1, false];
        const [lo, hi] = sliceBounds(p.lo ? p.lo(f) : null, p.hi ? p.hi(f) : null, n, V.label, which);
        return hi > lo ? [lo, hi - 1, false] : null;
      };
      const R = ev(p0, V.n0, ' rows'), C = ev(p1, V.n1, ' columns');
      const isRowFixed = R && R[2], isColFixed = C && C[2];
      const txt = (X) => (X[0] === X[1] && X[2] ? `${X[0]}` : `${X[0]}:${X[1] + 1}`);
      if (isRowFixed || isColFixed) {
        // a vector view (row or column slice)
        if (!R || !C) return new View(V.buf, V.off, 0, 1, 1, 1, false, V.readonly, -Infinity, Infinity, `${label}[slice]`);
        // check the view-level triangle restriction over the whole slice
        const dmin = R[0] - C[1], dmax = R[1] - C[0];
        if (dmin < V.dlo || dmax > V.dhi) fault('index', `${label}[${txt(R)}, ${txt(C)}] reaches outside the part of ${label} this routine may use (its ${V.dlo > -Infinity ? 'lower' : 'upper'} triangular part)`);
        const off = V.off + R[0] * V.s0 + C[0] * V.s1;
        if (isRowFixed) return new View(V.buf, off, C[1] - C[0] + 1, V.s1, 1, 1, false, V.readonly, -Infinity, Infinity, `${label}[${R[0]}, ${txt(C)}]`);
        return new View(V.buf, off, R[1] - R[0] + 1, V.s0, 1, 1, false, V.readonly, -Infinity, Infinity, `${label}[${txt(R)}, ${C[0]}]`);
      }
      if (!R || !C) return new View(V.buf, V.off, R ? R[1] - R[0] + 1 : 0, V.s0, C ? C[1] - C[0] + 1 : 0, V.s1, true, V.readonly, -Infinity, Infinity, `${label}[slice]`);
      const shift = R[0] - C[0];
      return new View(V.buf, V.off + R[0] * V.s0 + C[0] * V.s1, R[1] - R[0] + 1, V.s0, C[1] - C[0] + 1, V.s1, true, V.readonly,
        V.dlo - shift, V.dhi - shift, `${label}[${txt(R)}, ${txt(C)}]`);
    };
  }

  /** closure (f) => [View, flatIndex] for an element target */
  addrFn(node) { return this.operand(this.addrFnValue(node)); }
  addrFnValue(node) {
    const array = this.arrayRef(node);
    if (node.parts.length === 1) {
      const I = this.indexExpr(node.parts[0].expr);
      return (f) => { const V = array(f); return [V, addr1(V, I(f))]; };
    }
    const I = this.indexExpr(node.parts[0].expr), J = this.indexExpr(node.parts[1].expr);
    return (f) => { const V = array(f); return [V, addr2(V, I(f), J(f))]; };
  }

  // ----------------------------------------------------------- expressions
  cond(node, wide = false) { return this.operand(this.condValue(node, wide)); }
  condValue(node, wide) {
    const vm = this;
    switch (node.type) {
      case 'cmp': {
        const L = this.sx(node.left, wide), R = this.sx(node.right, wide), op = node.op, P = wide ? this.P2 : this.p, m = this.vm;
        return (f) => m.cmp(op, L(f), R(f), P);
      }
      case 'logic': {
        const L = vm.cond(node.left, wide), R = vm.cond(node.right, wide);
        return node.op === 'and' ? (f) => L(f) && R(f) : (f) => L(f) || R(f);
      }
      case 'not': { const E = vm.cond(node.expr, wide); return (f) => !E(f); }
      default: throw new Error('internal: not a condition');
    }
  }

  /** scalar expression; wide = evaluate at 2p (acc statements) */
  sx(node, wide) { return this.operand(this.sxValue(node, wide)); }
  sxValue(node, wide) {
    const vm = this.vm;
    const P = wide ? this.P2 : this.p;
    switch (node.type) {
      case 'int': { const v = node.value; return () => v; }
      case 'real': {
        let r;
        try { r = fp.fromString(node.text, P); } catch (e) { throw new LangError(`number ${node.text} is out of range: a real's size must round to less than 10³⁰¹`, node.line, node.col, this.r.name); }
        return () => r;
      }
      case 'acc':
        this.r.usesAcc = true;
        if (wide) return (f) => f.acc || new Real(0, 0, 0);
        return (f) => vm.accRead(f);
      case 'name': {
        const slot = this.varSlot(node.name), name = node.name;
        return (f) => { const v = f.vars[slot]; if (v === undefined) unassigned(name); return v; };
      }
      case 'shape': {
        const view = this.viewRef(node.array);
        if (!node.axis) return (f) => view(f).shape;
        const axis = this.indexExpr(node.axis);
        return (f) => {
          const shape = view(f).shape, raw = axis(f);
          if (typeof raw !== 'number') fault('type', INDEX_REAL(raw));
          const k = relativeIndex(raw, shape.length);
          if (k < 0 || k >= shape.length) fault('index', `shape index ${raw} is out of range for ${shape.length} dimensions`);
          return shape[k];
        };
      }
      case 'index': {
        if (node.transposed) {
          const address = this.addrFn(node);
          return (f) => { const [v, k] = address(f); return vm.read(v, k); };
        }
        const slot = this.r.arraySlot.get(node.name);
        if (node.parts.length === 1) {
          const I = this.indexExpr(node.parts[0].expr);
          return (f) => {
            const V = f.arrays[slot];
            const k = addr1(V, I(f));
            if (vm.tracing) vm.noteRead(V.buf, k);
            if (vm.mem !== null) vm.mem.touch(V.buf, k, false);
            const b = V.buf;
            return b.isReal ? new Real(b.m[k], b.e[k], b.s[k]) : b.iv[k];
          };
        }
        const I = this.indexExpr(node.parts[0].expr), J = this.indexExpr(node.parts[1].expr);
        return (f) => {
          const V = f.arrays[slot];
          const k = addr2(V, I(f), J(f));
          if (vm.tracing) vm.noteRead(V.buf, k);
          if (vm.mem !== null) vm.mem.touch(V.buf, k, false);
          const b = V.buf;
          return b.isReal ? new Real(b.m[k], b.e[k], b.s[k]) : b.iv[k];
        };
      }
      case 'pos': return this.sx(node.expr, wide);
      case 'neg': {
        const E = this.sx(node.expr, wide);
        return (f) => { const v = E(f); return typeof v === 'number' ? (v === 0 ? 0 : -v) : fp.neg(v); };
      }
      case 'bin': {
        if (node.op === '@') {
          const L = this.vx(node.left, wide), R = this.vx(node.right, wide);
          return (f) => dotProduct(vm, L(f), R(f), P);
        }
        const L = this.sx(node.left, wide), R = this.sx(node.right, wide);
        switch (node.op) {
          case '+': return (f) => { const a = L(f), b = R(f); if (typeof a === 'number' && typeof b === 'number') { const r = a + b; if (r > INT_LIMIT || r < -INT_LIMIT) intOverflow(a, '+', b); return r; } return vm.rop('+', a, b, P); };
          case '-': return (f) => { const a = L(f), b = R(f); if (typeof a === 'number' && typeof b === 'number') { const r = a - b; if (r > INT_LIMIT || r < -INT_LIMIT) intOverflow(a, '-', b); return r; } return vm.rop('-', a, b, P); };
          case '*': return (f) => { const a = L(f), b = R(f); if (typeof a === 'number' && typeof b === 'number') { const r = a * b; if (r > INT_LIMIT || r < -INT_LIMIT) intOverflow(a, '*', b); return r === 0 ? 0 : r; } return vm.rop('*', a, b, P); };
          case '//': return (f) => { const a = L(f), b = R(f); const r = intMod('//', a, b); const q = (a - r) / b; return q === 0 ? 0 : q; };
          case '%': return (f) => intMod('%', L(f), R(f));
          default: return (f) => vm.rop('/', L(f), R(f), P);
        }
      }
      case 'func': {
        const name = node.name;
        if (['sum', 'max', 'min'].includes(name) && node.args.length === 1) {
          const arg = node.args[0];
          if (arg.type === 'generator') return this.comprehension(arg, wide, name);
          const view = ['name', 'index'].includes(arg.type);
          const get = view ? this.viewRef(arg) : this.vx(arg, wide);
          return traversalValue(vm, function* (f) {
            const source = yield* evaluate(vm, () => get(f));
            const length = view ? source.n0 : source.length;
            let total;
            for (let k = 0; k < length; k++) {
              vm.candidate();
              const value = view ? vm.read(source, addr1(source, k)) : source[k];
              total = reduceItem(vm, name, total, value, P);
              vm.checkCaps();
              if (vm.slicePoint()) yield;
            }
            return reductionResult(name, total);
          });
        }
        if (name === 'dot') {
          const U = this.vx(node.args[0], wide), W = this.vx(node.args[1], wide);
          return (f) => dotProduct(vm, U(f), W(f), P);
        }
        if (name === 'len') { const VR = this.viewRef(node.args[0]); return (f) => VR(f).n0; }
        const args = node.args.map((a) => this.sx(a, wide));
        const A = args[0], B = args[1];
        switch (name) {
          case 'sqrt': return (f) => vm.rsqrt(A(f), P);
          case 'abs': return (f) => { const v = A(f); return typeof v === 'number' ? Math.abs(v) : fp.abs(v); };
          case 'sign': return (f) => { const v = A(f); return (typeof v === 'number' ? v : v.m) >= 0 ? 1 : -1; };
          case 'max': return (f) => vm.maxmin('max', A(f), B(f), P);
          case 'min': return (f) => vm.maxmin('min', A(f), B(f), P);
          default: throw new Error('internal: builtin ' + name);
        }
      }
      default: throw new Error('internal: not a scalar expression: ' + node.type);
    }
  }

  /** vector expression -> closure returning an array of values */
  vx(node, wide) { return this.operand(this.vxValue(node, wide)); }
  vxValue(node, wide) {
    const vm = this.vm;
    const P = wide ? this.P2 : this.p;
    switch (node.type) {
      case 'comp': return this.comprehension(node, wide);
      case 'name': case 'index': {
        const VR = this.viewRef(node);
        return (f) => vm.readVec(VR(f));
      }
      case 'pos': return this.vx(node.expr, wide);
      case 'neg': {
        const E = this.vx(node.expr, wide);
        return (f) => E(f).map((v) => (typeof v === 'number' ? (v === 0 ? 0 : -v) : fp.neg(v)));
      }
      case 'bin': {
        if (node.op === '@') {
          const matrix = this.viewRef(node.left);
          const view = ['name', 'index'].includes(node.right.type);
          const rhs = view ? this.viewRef(node.right) : this.vx(node.right, wide);
          return traversalValue(vm, function* (f) {
            const A = yield* evaluate(vm, () => matrix(f));
            const x = yield* evaluate(vm, () => rhs(f));
            if (A.n1 !== (view ? x.n0 : x.length)) fault('shape', 'matrix columns and vector length must agree for @');
            const out = [];
            for (let i = 0; i < A.n0; i++) {
              const row = [], vector = view ? [] : x;
              if (A.n1 && (i < A.dlo + A.n1 - 1 || i > A.dhi))
                fault('index', `row ${i} reaches outside the triangular part of ${A.label}`);
              for (let j = 0; j < A.n1; j++) {
                row.push(vm.read(A, addr2(A, i, j)));
                if (vm.slicePoint()) yield;
              }
              if (view) for (let j = 0; j < A.n1; j++) {
                vector.push(vm.read(x, addr1(x, j)));
                if (vm.slicePoint()) yield;
              }
              // Match dot's accounting: all element steps precede the first product.
              vm.steps += A.n1;
              vm.checkCaps();
              let total = new Real(0, 0, 0);
              for (let j = 0; j < A.n1; j++) {
                const product = vm.rop('*', row[j], vector[j], P);
                total = j === 0 ? product : vm.rop('+', total, product, P);
                vm.checkCaps();
                if (vm.slicePoint()) yield;
              }
              out.push(total);
              if (vm.slicePoint()) yield;
            }
            return out;
          });
        }
        const op = node.op;
        const lv = node.left.shape === 'v', rv = node.right.shape === 'v';
        const L = lv ? this.vx(node.left, wide) : this.sx(node.left, wide);
        const R = rv ? this.vx(node.right, wide) : this.sx(node.right, wide);
        return (f) => {
          const a = L(f), b = R(f);
          if (lv && rv) {
            if (a.length !== b.length) fault('shape', `vector lengths differ: ${a.length} and ${b.length}`);
            return a.map((x, k) => vm.arith(op, x, b[k], P));
          }
          if (lv) return a.map((x) => (op === '/' ? vm.rop('/', x, b, P) : vm.arith(op, x, b, P)));
          return b.map((y) => vm.arith(op, a, y, P));
        };
      }
      default: throw new Error('internal: not a vector expression: ' + node.type);
    }
  }
}

function emptyAccesses() {
  return { scalarReads: [], scalarWrites: [], indexOnly: [], cellReads: [], cellWrites: [] };
}

/** Header only, even for an elif: a generator in a later branch or body is a different line. */
function statementOnLine(statements, line) {
  for (const s of statements || []) {
    if (s.type === 'if') {
      for (const branch of s.branches) {
        if (branch.line === line) return { type: 'condition', cond: branch.cond };
        const child = statementOnLine(branch.body, line);
        if (child) return child;
      }
      const child = statementOnLine(s.elseBody, line);
      if (child) return child;
    } else {
      if (s.line === line) return s;
      const child = statementOnLine(s.body, line);
      if (child) return child;
    }
  }
  return null;
}

/** Execute one compiled op against a disposable frame. Read from the original strided views,
 * intercept stores before they touch the buffer, and stop calls at the caller boundary.
 * Compiling for this separate VM keeps the hot path and the live machine's hooks untouched. */
class AccessPreview extends VM {
  // The frame is disposable. Taking the live VM's rollback snapshot here would itself
  // read every scalar through the debugger's instrumentation.
  traversalResult(f, op) {
    // writeVec checks the cap before each transactional store; preview has no buffers to undo.
    this.writeJournal = [];
    try {
      const next = op.exec(f);
      this.checkCaps();
      return next;
    } finally { this.writeJournal = null; }
  }

  inspect(live, original) {
    this.scalarUses = new Map(); // name → whether any read was outside a subscript
    this.written = new Set();
    this.readCells = new Map();
    this.writtenCells = new Map();
    this.indexDepth = 0;
    this.cycles = live.cycles;
    this.steps = live.steps;
    this.stepCap = live.stepCap;
    this.cycleCap = live.cycleCap;
    // Include would-be misses in cap checks without firing the drum's hooks or updating it.
    const cost = live.mem?.previewCost?.();
    this.mem = { touch: (buf, k, write) => {
      this.recordCell(write ? this.writtenCells : this.readCells, buf, k);
      if (cost) this.cycles += cost(buf, k);
    } };
    const routine = this.compiled.get(original.routine.name);
    const f = new Frame(routine);
    f.pc = original.pc;
    f.arrays = original.arrays;
    f.outs = original.outs;
    const names = new Map([...routine.varSlot, ...(original.extra || [])]
      .map(([name, slot]) => [String(slot), name]));
    f.vars = new Proxy(original.vars.slice(), {
      get: (slots, k) => {
        if (names.has(k)) this.scalarRead(names.get(k));
        return slots[k];
      },
      set: (slots, k, value) => {
        if (names.has(k)) this.written.add(names.get(k));
        slots[k] = value;
        return true;
      },
    });
    let acc = original.acc;
    Object.defineProperty(f, 'acc', {
      get: () => { this.scalarRead('acc'); return acc; },
      set: (v) => { this.written.add('acc'); acc = v; },
    });
    const op = f.code[f.pc];
    if (op.step) this.steps++;
    try {
      const stmt = op.traversal && statementOnLine(routine.info.ast, op.line);
      if (stmt && hasTraversal(stmt)) this.describeTraversal(f, stmt);
      else this.executeOp(f, op);
    } catch (e) {
      // A bad access cannot name a valid cell. Keep the reads done before the fault.
      if (!(e instanceof MachineFault)) throw e;
    }
    const out = emptyAccesses();
    for (const [name, ordinary] of this.scalarUses) (ordinary ? out.scalarReads : out.indexOnly).push(name);
    out.scalarWrites = [...this.written];
    out.cellReads = [...this.readCells.values()];
    out.cellWrites = [...this.writtenCells.values()];
    // Keep compiled code between queries, but release the last query's cell set and private LRU.
    this.readCells.clear();
    this.writtenCells.clear();
    this.mem = null;
    return out;
  }
  subscript(evaluate) {
    return (f) => {
      this.indexDepth++;
      try { return evaluate(f); } finally { this.indexDepth--; }
    };
  }
  scalarRead(name, subscript = this.indexDepth > 0) {
    if (!this.scalarUses.has(name) || !subscript) this.scalarUses.set(name, !subscript);
  }
  recordCell(cells, buf, index) {
    const key = buf.name + ':' + index;
    if (cells.has(key)) return;
    const [i, j = null] = buf.coords(index);
    cells.set(key, { array: buf.name, i, j, index });
  }
  recordView(view, mode) {
    for (const index of viewCells(view)) {
      if (mode !== 'out') this.recordCell(this.readCells, view.buf, index);
      if (mode !== 'in') this.recordCell(this.writtenCells, view.buf, index);
    }
  }
  /** Generators can visit a billion candidates. Walk their syntax, never their iterators.
   * The conservative sets contain entire frame views, and omit comprehension-local binders. */
  describeTraversal(f, stmt) {
    const visit = (node, mode = 'in', bound = new Set(), subscript = false) => {
      if (!node || typeof node !== 'object') return;
      const children = (xs, inside = subscript) => {
        for (const x of xs) visit(x, 'in', bound, inside);
      };
      if (node.type === 'comp' || node.type === 'generator') {
        const locals = new Set([...bound, ...node.vars]);
        visit(node.value, 'in', locals, subscript);
        children(node.iter.args);
        visit(node.filter, 'in', locals, subscript);
      } else if (['index', 'name', 'acc'].includes(node.type)) {
        const name = node.type === 'acc' ? 'acc' : node.name;
        if (!bound.has(name)) {
          const array = f.routine.arraySlot.get(name);
          if (array !== undefined) this.recordView(f.arrays[array], mode);
          else {
            if (mode !== 'out') this.scalarRead(name, subscript);
            if (mode !== 'in') this.written.add(name);
          }
        }
        children(node.parts || [], true);
      } else if (node.type === 'shape') {
        visit(node.array, 'in', bound, subscript);
        visit(node.axis, 'in', bound, true);
      } else {
        children(Object.values(node));
      }
    };
    switch (stmt.type) {
      case 'assign':
        visit(stmt.target, stmt.op === '=' ? 'out' : 'inout');
        visit(stmt.expr);
        break;
      case 'unpack':
        for (const target of stmt.targets) visit(target, 'out');
        visit(stmt.expr);
        break;
      case 'swap':
        visit(stmt.a, 'inout'); visit(stmt.b, 'inout');
        break;
      case 'call': {
        let a = 0, t = 0;
        for (const param of this.program.sigs.get(stmt.name).params) {
          if (param.kind === 'scalar' && param.mode === 'out') visit(stmt.targets[t++], 'out');
          else visit(stmt.args[a++], param.mode);
        }
        break;
      }
      case 'foreach':
        for (const name of stmt.vars) this.written.add(name);
        visit(stmt.iter.args);
        break;
      case 'for':
        this.written.add(stmt.var);
        visit([stmt.from, stmt.to, stmt.step]);
        break;
      case 'return': visit(stmt.values); break;
      default: visit(stmt.cond); break;
    }
  }
  store(view, index, value) {
    // A faulting store does not touch its destination, just as on the running machine.
    if (view.readonly) fault('read-only', 'read-only destination');
    if (!view.buf.isReal && typeof value !== 'number') fault('type', 'real in integer destination');
    this.mem.touch(view.buf, index, true);
  }
  invoke(name, args) {
    this.program.sigs.get(name).params.forEach((param, k) => {
      const arg = args[k];
      if (param.kind === 'scalar') {
        if (param.mode === 'out') this.written.add(arg.name);
        return;
      }
      this.recordView(arg, param.mode);
    });
  }
  // A return evaluates its expressions in this frame. The caller's slots are outside it.
  doReturn() {}
}

function reduceItem(vm, op, total, item, P) {
  if (total === undefined) return item;
  return op === 'sum' ? vm.arith('+', total, item, P) : vm.maxmin(op, total, item, P);
}
function reductionResult(op, total) {
  if (total !== undefined) return total;
  if (op === 'sum') return 0;
  fault('shape', `${op} needs at least one value; the sequence is empty`);
}

function dotProduct(vm, u, w, P) {
  if (u.length !== w.length) fault('shape', `dot: vector lengths differ (${u.length} and ${w.length})`);
  const n = u.length;
  vm.steps += n;
  // dot is always real (§2.4): int elements are converted (rounded to P) and every operation costs
  if (n === 0) return new Real(0, 0, 0);
  let s = vm.rop('*', u[0], w[0], P);
  for (let k = 1; k < n; k++) s = vm.rop('+', s, vm.rop('*', u[k], w[k], P), P);
  return s;
}

function unassigned(name) { fault('unassigned', `'${name}' has no value yet: assign it before reading it; for a total, put ${name} = 0 before the loop`); }
