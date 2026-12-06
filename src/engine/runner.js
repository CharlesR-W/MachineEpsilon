// runner.js — runs a job definition against player sources (DESIGN §4.1, §7).
//
//   const session = new JobSession(job, sources, { library });
//   session.errors        // compile errors (LangError list), empty if OK
//   const run = session.startDeck(0);   // steppable DeckRun for the UI
//   const v = session.verify();         // time-sliced Verify: v.advance(8)
//   runJob(job, sources, { library })   // synchronous: everything at once

import * as fp from './fp.js';
import { MachineFault } from './fp.js';
import { parseShapeEntry, LangError, RESERVED, routineResults, BUILTINS, ITERATORS } from './lang.js';
import { prepareProgram, VM, Buffer, View, Frame, makeRootRoutine, describeValue, viewPlain, DEFAULT_STEP_CAP, DEFAULT_CYCLE_CAP } from './vm.js';
import { makeRng } from './ref.js';
import { Store } from './store.js';
import { frozenCopy, checkRow, thinRows, deckAllowance } from './platform.js';
import { validateViews, checkViewData, resolveTrace } from './views.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const KINDS = new Set(['matrix', 'vector', 'scalar']);
const MODES = new Set(['in', 'out', 'inout', 'scratch']);

// ----------------------------------------------------------- validation

/** Check a job definition; returns a list of problems (strings). */
export function validateJob(job) {
  const probs = [];
  if (!job || typeof job !== 'object') return ['job must be an object'];
  if (!job.id) probs.push('job.id is required');
  const p = job.precision;
  if (!Number.isInteger(p) || p < 1 || p > 7) probs.push(`job.precision must be an integer 1..7, got ${p}`);
  if (!Array.isArray(job.routines) || job.routines.length === 0) probs.push('job.routines must be a non-empty array');
  if (typeof job.tests !== 'function') probs.push('job.tests(rng) must be a function');
  if (typeof job.check !== 'function') probs.push('job.check(test, mem, info) must be a function');
  for (const f of job.features || []) if (f !== 'vector' && f !== 'acc') probs.push(`unknown feature '${f}'`);
  const checkDecl = (d, where) => {
    if (!d.name || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(d.name)) probs.push(`${where}: bad name '${d.name}'`);
    if (!KINDS.has(d.kind)) probs.push(`${where} ${d.name}: kind must be matrix, vector or scalar`);
    if (d.type && d.type !== 'real' && d.type !== 'int') probs.push(`${where} ${d.name}: type must be real or int`);
    if (d.mode && !MODES.has(d.mode)) probs.push(`${where} ${d.name}: mode must be in, out, inout or scratch`);
    if (d.kind === 'scalar' && d.mode === 'scratch') probs.push(`${where} ${d.name}: scalars cannot be scratch`);
    if (d.mask && d.mask !== 'lower' && d.mask !== 'upper') probs.push(`${where} ${d.name}: mask must be 'lower' or 'upper'`);
    if (d.mask && d.kind !== 'matrix') probs.push(`${where} ${d.name}: only matrices can have a mask`);
    const want = d.kind === 'matrix' ? 2 : d.kind === 'vector' ? 1 : 0;
    if ((d.shape || []).length !== want) probs.push(`${where} ${d.name}: a ${d.kind} needs a shape of length ${want}`);
    for (const s of d.shape || []) { try { parseShapeEntry(s); } catch (e) { probs.push(`${where} ${d.name}: ${e.message}`); } }
  };
  // routine and native parameters (API §6.1): no inout scalars, no reserved names
  const checkParams = (params, where) => {
    const seen = new Set();
    for (const prm of params || []) {
      checkDecl(prm, `${where} param`);
      if (seen.has(prm.name)) probs.push(`${where}: duplicate param ${prm.name}`);
      seen.add(prm.name);
      if (prm.kind === 'scalar' && prm.mode === 'inout') probs.push(`${where} ${prm.name}: a scalar parameter is 'in' or 'out' (a result), not 'inout'`);
      if (RESERVED.has(prm.name)) probs.push(`${where} ${prm.name}: '${prm.name}' is a reserved word of the order code`);
    }
  };
  for (const r of job.routines || []) {
    if (!r.name) probs.push('every routine needs a name');
    else if (RESERVED.has(r.name)) probs.push(`routine ${r.name}: '${r.name}' is a reserved word or built-in name of the order code`);
    checkParams(r.params, `routine ${r.name}`);
  }
  for (const d of job.memory || []) checkDecl(d, 'memory');
  for (const [n, d] of Object.entries(job.natives || {})) {
    if (typeof d.run !== 'function') probs.push(`native ${n}: run(io) must be a function`);
    if (RESERVED.has(n)) probs.push(`native ${n}: '${n}' is a reserved word or built-in name of the order code`);
    checkParams(d.params, `native ${n}`);
  }
  for (const d of job.dims || []) if (RESERVED.has(d)) probs.push(`dimension ${d}: '${d}' is a reserved word of the order code`);
  try { memoryDecls(job); } catch (e) { probs.push(e.message); }
  const names = new Set((job.routines || []).map((r) => r.name));
  if (job.exports !== undefined) {
    if (!Array.isArray(job.exports)) probs.push('job.exports must be an array of routine names');
    else for (const n of job.exports) if (!names.has(n)) probs.push(`job.exports: '${n}' is not one of the job's routines`);
  }
  if (job.reference !== undefined && (typeof job.reference !== 'object' || job.reference === null || Object.values(job.reference).some((v) => typeof v !== 'string')))
    probs.push('job.reference must map routine names to source text');
  probs.push(...validatePlatform(job));
  return probs;
}

const posInt = (v) => Number.isInteger(v) && v > 0;

/** The track platform's job fields (API §10). Every check is of a field a core job does not set. */
function validatePlatform(job) {
  const probs = [];
  const routineNames = (job.routines || []).map((r) => r.name);
  const nativeNames = Object.keys(job.natives || {});
  const libraryNames = Array.isArray(job.library) ? job.library : [];
  // unique names (§10.2): each callable name is exactly one callee
  const seen = new Set();
  for (const n of routineNames) { if (seen.has(n)) probs.push(`routine ${n}: two routines have this name`); seen.add(n); }
  for (const n of nativeNames) if (seen.has(n)) probs.push(`native ${n}: a routine of this job has the same name`);
  for (const n of libraryNames) if (seen.has(n) || nativeNames.includes(n)) probs.push(`job.library: '${n}' is also a ${seen.has(n) ? 'routine' : 'native'} of this job`);
  const callable = (n) => routineNames.includes(n) || nativeNames.includes(n) || libraryNames.includes(n);
  // disabled operators and built-ins (§10.3)
  if (job.disabled !== undefined) {
    if (!Array.isArray(job.disabled)) probs.push('job.disabled must be an array');
    else for (const d of job.disabled) if (d !== '/' && !(d in BUILTINS) && !ITERATORS.has(d)) probs.push(`job.disabled: '${d}' is neither '/' nor a built-in (${[...Object.keys(BUILTINS), ...ITERATORS].join(' ')})`);
  }
  const limits = job.limits || {};
  // quotas (§10.2)
  if (limits.calls !== undefined) {
    if (!limits.calls || typeof limits.calls !== 'object') probs.push('limits.calls must map names to quotas');
    else for (const [n, q] of Object.entries(limits.calls)) {
      if (!callable(n)) probs.push(`limits.calls: '${n}' is not a native, routine or library routine of this job`);
      if (!Number.isInteger(q) || q < 0) probs.push(`limits.calls.${n}: a quota is an integer ≥ 0, got ${q}`);
    }
  }
  if (limits.registers !== undefined && !posInt(limits.registers)) probs.push(`limits.registers must be a positive integer, got ${limits.registers}`);
  for (const k of ['stepsStated', 'cyclesStated']) if (limits[k] !== undefined && typeof limits[k] !== 'boolean') probs.push(`limits.${k} must be true or false`);
  // the drum (§10.7)
  if (job.store !== undefined) {
    const s = job.store;
    if (!s || typeof s !== 'object' || !posInt(s.lines) || !posInt(s.words) || !posInt(s.miss)) probs.push('job.store must be { lines, words, miss }, positive integers');
  }
  if (job.allowance !== undefined && typeof job.allowance !== 'function') probs.push('job.allowance must be a function (dims, test) → cycles');
  // samples (§10.4)
  if (job.samples !== undefined) {
    const s = job.samples;
    if (!s || typeof s !== 'object') probs.push('job.samples must be an object');
    else {
      const names = (list, what) => {
        if (list === undefined) return;
        if (!Array.isArray(list)) { probs.push(`samples.${what} must be an array of names`); return; }
        for (const n of list) {
          if (n === 'end' && what === 'at') continue;
          if (n === 'end') probs.push(`samples.${what}: a callable named 'end' cannot be watched`);
          else if (!callable(n)) probs.push(`samples.${what}: '${n}' is not a native, routine or library routine of this job`);
        }
      };
      names(s.at, 'at'); names(s.before, 'before');
      if (s.args !== undefined && (!Array.isArray(s.args) || s.args.some((a) => typeof a !== 'string'))) probs.push('samples.args must be an array of parameter names');
      else if (s.args !== undefined) {
        // each name must be a parameter of some watched callable (a library routine's are unknown here)
        const watched = [...(Array.isArray(s.at) ? s.at : []), ...(Array.isArray(s.before) ? s.before : [])];
        const paramsOf = (n) => (job.natives && job.natives[n] ? job.natives[n].params : (job.routines.find((r) => r.name === n) || {}).params);
        if (!watched.some((n) => libraryNames.includes(n))) {
          for (const a of s.args) if (!watched.some((n) => (paramsOf(n) || []).some((p) => p.name === a))) probs.push(`samples.args: '${a}' is not a parameter of any routine or native in samples.at or samples.before`);
        }
      }
      if (s.channels !== undefined && (!Array.isArray(s.channels) || !s.channels.length || s.channels.some((c) => typeof c !== 'string') || new Set(s.channels).size !== s.channels.length)) probs.push('samples.channels must be a non-empty array of distinct names');
      if (s.limit !== undefined && !(Number.isInteger(s.limit) && s.limit >= 16 && s.limit % 2 === 0)) probs.push(`samples.limit must be an even integer ≥ 16, got ${s.limit}`);
      if (typeof s.measure !== 'function') probs.push('samples.measure(test, mem, info, event) must be a function');
    }
  }
  if (job.table !== undefined) {
    const t = job.table;
    if (!t || typeof t !== 'object') probs.push('job.table must be { by, limit }');
    else {
      if (t.by !== undefined && typeof t.by !== 'string') probs.push('table.by must be a field name');
      if (t.limit !== undefined && !(Number.isInteger(t.limit) && t.limit >= 2)) probs.push(`table.limit must be an integer ≥ 2, got ${t.limit}`);
    }
  }
  probs.push(...validateViews(job));
  if (job.rejects !== undefined) {
    if (!Array.isArray(job.rejects)) probs.push('job.rejects must be an array');
    else job.rejects.forEach((r, i) => {
      if (!r || typeof r.label !== 'string' || !r.sources || typeof r.sources !== 'object' || typeof r.error !== 'string' || !r.error) probs.push(`rejects[${i}] must be { label, sources, error }`);
    });
  }
  return probs;
}

/** Routine names a solved (or requisitioned) job issues to the library: job.exports, default all its routines. */
export function jobExports(job) {
  return job.exports ? [...job.exports] : job.routines.map((r) => r.name);
}

/** Sources of the bureau reference routines: job.reference, default job.solutions.intended.sources (or {}). */
export function jobReference(job) {
  return job.reference ?? (job.solutions && job.solutions.intended && job.solutions.intended.sources) ?? {};
}

/**
 * Library entries this job contributes, ready for opts.library:
 * { name: { source, job } } for each exported routine, from `sources`
 * (the player's accepted sources) or, when absent, the reference.
 */
export function libraryEntries(job, sources = null) {
  const ref = jobReference(job);
  const out = {};
  for (const n of jobExports(job)) out[n] = { source: (sources && sources[n]) ?? ref[n] ?? '', job };
  return out;
}

// Library-tab metadata. Signatures and costs are independent of the player's saved programs.
const BUILTIN_LISTING = [
  ['sqrt', 'sqrt(x)', 'Square root.', '8 cycles'],
  ['abs', 'abs(x)', 'Absolute value.', 'free'],
  ['sign', 'sign(x)', '−1 for negative x, otherwise 1.', 'free'],
  ['min', 'min(a, b) or min(values)', 'Smallest value.', '1 cycle per real comparison, free for ints'],
  ['max', 'max(a, b) or max(values)', 'Largest value.', '1 cycle per real comparison, free for ints'],
  ['sum', 'sum(values)', 'Add from left to right.', '1 cycle per real addition, free for ints'],
  ['len', 'len(a)', 'Number of entries or matrix rows.', 'free'],
  ['dot', 'dot(u, v)', 'Sum of products.', '2n − 1 cycles (0 if empty)'],
  ['range', 'range(stop) or range(start, stop[, step])', 'Integer loop bounds.', 'free'],
  ['enumerate', 'enumerate(v)', 'Visit each index and value.', 'free'],
  ['zip', 'zip(u, v)', 'Visit corresponding entries.', 'free'],
];

/** Directly callable entries, with source visibility resolved before handing them to the UI. */
export function libraryListing(job, { library = {}, info = [], solved = new Set() } = {}) {
  const disabled = new Set(job.disabled || []);
  const builtins = BUILTIN_LISTING.filter(([name]) => !disabled.has(name))
    .map(([name, signature, description, cost]) => ({ name, signature, description, cost }));
  const natives = Object.entries(job.natives || {}).map(([name, native]) => {
    const params = native.params || [];
    const inputs = params.filter((p) => p.kind !== 'scalar' || p.mode !== 'out').map((p) => p.name);
    const outputs = routineResults(params).map((p) => p.name);
    const signature = (outputs.length ? outputs.join(', ') + ' = ' : '') + `${name}(${inputs.join(', ')})`;
    const n = native.cost ?? 0;
    const cost = native.costText ?? (typeof n === 'function' ? 'varies by call' : `${n} cycle${n === 1 ? '' : 's'}`);
    return { name, signature, description: native.description || '', cost };
  });
  const byName = new Map(info.map((entry) => [entry.name, entry]));
  const routines = [];
  for (const name of job.library || []) {
    const entry = byName.get(name);
    const implementation = Object.hasOwn(library, name) && library[name];
    if (!entry?.available || typeof implementation?.source !== 'string') continue;
    const { from } = entry, owner = implementation.job;
    routines.push({ name, signature: signature(owner, name).def, description: owner.brief?.summary || '',
      cost: null, owner: owner.id, from, source: from === 'player' || solved.has(owner.id) ? implementation.source : null });
  }
  return { builtins, natives, routines };
}

/** The job's memory: job.memory if given, else the union of routine params by name. */
export function memoryDecls(job) {
  if (job.memory) return job.memory.map((d) => ({ type: 'real', mode: 'inout', ...d }));
  const out = new Map();
  for (const r of job.routines) {
    for (const prm of r.params || []) {
      const d = { type: 'real', ...prm };
      const prev = out.get(d.name);
      if (!prev) { out.set(d.name, d); continue; }
      const same = prev.kind === d.kind && prev.type === d.type && (prev.mask || null) === (d.mask || null)
        && JSON.stringify((prev.shape || []).map(String)) === JSON.stringify((d.shape || []).map(String));
      if (!same) throw new Error(`memory: routines declare '${d.name}' differently; give job.memory explicitly or rename`);
    }
  }
  return [...out.values()];
}

function shapeOf(decl, dims, where) {
  return (decl.shape || []).map((s) => {
    const se = parseShapeEntry(s);
    if (se.sym === null) return se.off;
    if (!(se.sym in dims)) throw new Error(`${where}: deck has no dimension '${se.sym}' (needed by ${decl.name})`);
    return dims[se.sym] + se.off;
  });
}

// ------------------------------------------------------------- signature

/**
 * The read-only signature line of a routine (API §6.10), generated from its declaration:
 * { def, note, params, results, dims }. `job` is the job that declares the routine.
 */
export function signature(job, routineName) {
  const r = job.routines.find((x) => x.name === routineName);
  if (!r) throw new Error(`signature: job ${job.id} has no routine '${routineName}'`);
  const params = (r.params || []).filter((p) => !(p.kind === 'scalar' && p.mode === 'out'));
  const results = routineResults(r.params || []).map((p) => ({ name: p.name, type: p.type || 'real' }));
  const def = `def ${r.name}(${params.map((p) => ((p.type || 'real') === 'int' ? `${p.name}: int` : p.name)).join(', ')}):`;
  // every (param, axis, offset) binding a dimension; vectors before matrices, offset 0 first
  const binds = [];
  params.forEach((p, k) => (p.shape || []).forEach((e, axis) => {
    const se = parseShapeEntry(e);
    if (se.sym) binds.push({ sym: se.sym, p, axis, off: se.off, rank: (p.kind === 'vector' ? 0 : axis === 0 ? 1 : 2) * 2 + (se.off === 0 ? 0 : 1), k });
  }));
  const order = [];
  for (const b of binds) if (!order.includes(b.sym)) order.push(b.sym);
  for (const d of job.dims || []) if (!order.includes(d)) order.push(d);
  const dims = order.map((name) => {
    const cand = binds.filter((b) => b.sym === name).sort((a, b) => a.rank - b.rank || a.k - b.k);
    if (!cand.length) return { name, text: job.dimText && job.dimText[name] ? `${name} = ${job.dimText[name]}` : `${name} given` };
    const b = cand[0];
    const base = b.p.kind === 'vector' ? `len(${b.p.name})` : b.axis === 0 ? `len(${b.p.name})` : `columns of ${b.p.name}`;
    const adj = b.off > 0 ? ` - ${b.off}` : b.off < 0 ? ` + ${-b.off}` : '';
    return { name, text: `${name} = ${base}${adj}` };
  });
  const mode = (m) => params.filter((p) => p.kind !== 'scalar' && p.mode === m).map((p) => p.name);
  // "given: n = len(b), m": a statement of what the routine already has, not lines to type
  const bound = new Set(binds.map((b) => b.sym));
  const parts = dims.length ? [`given: ${dims.map((d) => (bound.has(d.name) || (job.dimText && job.dimText[d.name]) ? d.text : d.name)).join(', ')}`] : [];
  if (mode('inout').length) parts.push(`changes ${mode('inout').join(', ')}`);
  if (mode('out').length) parts.push(`writes ${mode('out').join(', ')}`);
  if (mode('scratch').length) parts.push(`scratch ${mode('scratch').join(', ')}`);
  if (results.length) parts.push(`returns ${results.map((x) => x.name).join(', ')}`);
  return {
    def, note: parts.join('; '),
    params: params.map((p) => ({ name: p.name, kind: p.kind, type: p.type || 'real', mode: p.mode })),
    results, dims,
  };
}

// ------------------------------------------------------------- library

/**
 * Collect every routine the job can reach: its own routines, its library,
 * and library routines' own libraries, transitively.
 * library: { routineName: { source, job } }.
 */
function collectRoutines(job, sources, library) {
  const list = [];
  const have = new Set();
  const disabled = [...(job.disabled || [])];
  const nativeNames = Object.keys(job.natives || {});
  const own = job.routines.map((r) => r.name);
  for (const r of job.routines) {
    have.add(r.name);
    list.push({
      name: r.name, params: r.params || [], source: sources[r.name] ?? r.starter ?? '',
      features: job.features || [], disabled, owner: job.id, library: false, dims: job.dims || [],
      callables: [...own, ...nativeNames, ...(job.library || [])],
    });
  }
  const queue = [...(job.library || [])];
  const missing = [];
  while (queue.length) {
    const name = queue.shift();
    if (have.has(name) || nativeNames.includes(name)) continue;
    const entry = library[name];
    if (!entry) { missing.push(name); continue; }
    const ljob = entry.job;
    const decl = ljob && ljob.routines && ljob.routines.find((r) => r.name === name);
    if (!decl) { missing.push(name); continue; }
    have.add(name);
    const siblings = ljob.routines.map((r) => r.name);
    list.push({
      name, params: decl.params || [], source: entry.source ?? '',
      features: ljob.features || [],
      // the running job's disabled built-ins apply to library code too
      disabled: [...new Set([...(ljob.disabled || []), ...disabled])],
      owner: ljob.id, library: true, dims: ljob.dims || [],
      callables: [...siblings, ...nativeNames, ...(ljob.library || [])],
      // the names this routine's own job gives it to call (unique-name rule, API §10.2)
      ownCallables: ljob === job ? [] : [...siblings, ...(ljob.library || [])].filter((n) => n !== name),
    });
    for (const n of [...siblings, ...(ljob.library || [])]) if (!have.has(n)) {
      // siblings are needed only if called; enqueue those present in the library map
      if (library[n]) queue.push(n);
    }
  }
  return { list, missing };
}

// --------------------------------------------------------------- memory

/** Inspection wrapper around one memory array (for the UI and natives). */
export class MemArray {
  constructor(buf, decl) { this.buf = buf; this.decl = decl; }
  get name() { return this.buf.name; }
  get kind() { return this.buf.kind; }
  get type() { return this.buf.type; }
  get mask() { return this.buf.mask; }
  get mode() { return this.decl.mode || 'inout'; }
  get shape() { return this.buf.kind === 'matrix' ? [this.buf.rows, this.buf.cols] : [this.buf.rows]; }
  get rows() { return this.buf.rows; }
  get cols() { return this.buf.cols; }
  /** flat index of the 0-based cell (i, j) */
  index(i, j = 0) { return i * this.buf.cols + j; }
  exists(i, j = 0) { const b = this.buf; return !b.exists || b.exists[this.index(i, j)] === 1; }
  /** machine value as a double (0 for cells that do not exist) */
  value(i, j = 0) { return this.valueAt(this.index(i, j)); }
  valueAt(k) {
    const b = this.buf;
    if (b.exists && !b.exists[k]) return 0;
    return b.isReal ? fp.toNumber({ m: b.m[k], e: b.e[k] }) : b.iv[k];
  }
  /** exact decimal text of the machine value, e.g. "1.20" ('' for cells that do not exist) */
  text(i, j = 0) {
    const b = this.buf, k = this.index(i, j);
    if (b.exists && !b.exists[k]) return '';
    return b.isReal ? fp.toText({ m: b.m[k], e: b.e[k] }) : String(b.iv[k]);
  }
  shadow(i, j = 0) { const b = this.buf, k = this.index(i, j); return b.isReal ? b.s[k] : b.iv[k]; }
  /** |v - s| / max(|s|, 10^-p · max|s| over the array) — the drift measure of DESIGN §7.4 (NaN if the shadow diverged) */
  drift(i, j = 0, p) {
    const b = this.buf; if (!b.isReal) return 0;
    const k = this.index(i, j), v = this.valueAt(k), s = b.s[k];
    if (!Number.isFinite(s)) return NaN;
    let amax = 0; for (let t = 0; t < b.size; t++) if (Number.isFinite(b.s[t]) && (!b.exists || b.exists[t])) amax = Math.max(amax, Math.abs(b.s[t]));
    const den = Math.max(Math.abs(s), 10 ** -p * amax);
    return den === 0 ? (v === 0 ? 0 : Infinity) : Math.abs(v - s) / den;
  }
  /**
   * Drift of every cell in one pass (row-major Float64Array), with the §7.4
   * scale |v − s| / max(|s|, 10^-p · max|s|): NaN where the shadow diverged,
   * 0 for int arrays and for cells that do not exist.
   */
  driftAll(p) {
    const b = this.buf, n = b.size, out = new Float64Array(n);
    if (!b.isReal) return out;
    let amax = 0;
    for (let k = 0; k < n; k++) { const s = b.s[k]; if (Number.isFinite(s) && (!b.exists || b.exists[k])) amax = Math.max(amax, Math.abs(s)); }
    const floor = 10 ** -p * amax;
    for (let k = 0; k < n; k++) {
      if (b.exists && !b.exists[k]) continue;
      const s = b.s[k];
      if (!Number.isFinite(s)) { out[k] = NaN; continue; }
      const v = this.valueAt(k), den = Math.max(Math.abs(s), floor);
      out[k] = den === 0 ? (v === 0 ? 0 : Infinity) : Math.abs(v - s) / den;
    }
    return out;
  }
  /** all machine values, row-major, as a Float64Array */
  values() { const out = new Float64Array(this.buf.size); for (let k = 0; k < out.length; k++) out[k] = this.valueAt(k); return out; }
  /** all shadows, row-major (for int arrays, the values) */
  shadows() { return this.buf.isReal ? Float64Array.from(this.buf.s) : Float64Array.from(this.buf.iv); }
  /** plain JS: number[][] for a matrix, number[] for a vector (0-based) */
  toPlain() {
    const b = this.buf;
    if (b.kind === 'matrix') return Array.from({ length: b.rows }, (_, r) => Array.from({ length: b.cols }, (_, c) => this.valueAt(r * b.cols + c)));
    return Array.from({ length: b.rows }, (_, r) => this.valueAt(r));
  }
  /** load plain JS values (rounded to p digits like inputs) */
  load(values, p) {
    const b = this.buf;
    const put = (k, x, where) => {
      if (b.exists && !b.exists[k]) return;
      if (x === undefined || x === null) x = 0;
      if (b.isReal) { const r = fp.fromValue(x, p); b.m[k] = r.m; b.e[k] = r.e; b.s[k] = r.s; }
      else {
        const n = Number(x);
        if (!Number.isInteger(n) || Math.abs(n) > 1e9) throw new Error(`input ${b.name}${where}: ${x} is not an integer within ±10^9`);
        b.iv[k] = n;
      }
    };
    if (b.kind === 'matrix') {
      if (!Array.isArray(values) || values.length !== b.rows) throw new Error(`input ${b.name}: expected ${b.rows} rows`);
      values.forEach((row, r) => {
        if (!Array.isArray(row) || row.length !== b.cols) throw new Error(`input ${b.name}: row ${r} should have ${b.cols} entries`);
        row.forEach((x, c) => put(r * b.cols + c, x, `[${r}, ${c}]`));
      });
    } else {
      if (!Array.isArray(values) && !ArrayBuffer.isView(values)) throw new Error(`input ${b.name}: expected an array`);
      if (values.length !== b.rows) throw new Error(`input ${b.name}: expected ${b.rows} entries, got ${values.length}`);
      for (let r = 0; r < b.rows; r++) put(r, values[r], `[${r}]`);
    }
  }
}

// ---------------------------------------------------------------- check

/**
 * Normalise a check verdict. error = verdict.error, else quantity / tolerance
 * (tolerance 0: error 0 if quantity is 0, else Infinity), else 0 or Infinity
 * from ok. Negative, NaN or infinite error/quantity/tolerance values make the
 * verdict invalid: the deck fails with checkError set.
 */
/**
 * ERROR at the pass mark. quantity / tolerance is a float64 quotient of float64 results, so a
 * quantity that equals its tolerance on paper (|0.997 − 1| against 0.003) can come out a few
 * units in the last place above 1. An ERROR in (1, 1 + 8·2⁻⁵²] is therefore read as exactly 1.
 * Nothing else moves: the band is about 1.8·10⁻¹⁵ wide.
 */
export const ERROR_SLACK = 8 * Number.EPSILON;
export function settleError(error) {
  return error > 1 && error <= 1 + ERROR_SLACK ? 1 : error;
}

function normalizeCheck(c) {
  if (c === true || c === false) c = { ok: c };
  if (!c || typeof c !== 'object') return invalid('check returned nothing');
  const bad = (v) => v !== undefined && v !== null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0);
  for (const k of ['error', 'quantity', 'tolerance']) if (bad(c[k])) return invalid(`${k} is ${c[k]}`, c);
  let error = c.error;
  if (error === undefined || error === null) {
    if (typeof c.quantity === 'number' && typeof c.tolerance === 'number') {
      error = c.tolerance > 0 ? c.quantity / c.tolerance : (c.quantity === 0 ? 0 : Infinity);
    } else error = c.ok === false ? Infinity : 0;
  }
  error = settleError(error);
  return {
    ok: c.ok !== false && error <= 1,
    error,
    quantity: c.quantity ?? null,
    tolerance: c.tolerance ?? null,
    label: c.label ?? null,
    message: c.message ?? '',
  };
}
function invalid(why, c = {}) {
  const msg = `invalid check verdict: ${why}`;
  return { ok: false, error: Infinity, quantity: null, tolerance: null, label: c.label ?? null, message: msg, checkError: msg };
}

// --------------------------------------------------------------- session

export class JobSession {
  /**
   * job: job definition; sources: { routineName: bodyText };
   * opts: { library: { name: { source, job } }, unavailable: { name: 'how to get it' } }
   * A routine listed in job.library but absent from the library map is an error only where
   * a program calls it; `unavailable` supplies the end of that message.
   */
  constructor(job, sources = {}, opts = {}) {
    const probs = validateJob(job);
    if (probs.length) throw new Error(`job ${job && job.id}: ${probs.join('; ')}`);
    this.job = job;
    this.sources = sources;
    this.library = opts.library || {};
    this.p = job.precision;
    this.memDecls = memoryDecls(job);
    const { list, missing } = collectRoutines(job, sources, this.library);
    this.program = prepareProgram({ p: this.p, routines: list, natives: job.natives || {}, registers: job.limits?.registers });
    this.missing = missing;
    const how = opts.unavailable || {};
    for (const e of this.program.errors) {
      const m = /^unknown routine '([^']+)'/.exec(e.message);
      if (m && missing.includes(m[1])) e.message = `library routine '${m[1]}' is not available${how[m[1]] ? `: ${how[m[1]]}` : ''}`;
    }
    // a library routine that calls a name its own job gives it, which is also one of this job's
    // routines or natives, would reach the wrong callee (API §10.2)
    const ownNames = new Set(job.routines.map((r) => r.name)), natives = new Set(Object.keys(job.natives || {}));
    for (const item of list) {
      if (!item.library || !item.ownCallables.length) continue;
      const info = this.program.routines.get(item.name);
      if (!info || !info.analysis) continue;
      for (const c of info.analysis.calls) {
        if (!item.ownCallables.includes(c) || !(ownNames.has(c) || natives.has(c))) continue;
        this.program.errors.push(new LangError(`library routine '${c}' (job ${item.owner}) has the name of this job's ${natives.has(c) ? 'native' : 'routine'} ${c}`, 1, 1, item.name));
      }
    }
    this.errors = [...this.program.errors];
    // literal range errors surface when compiling
    if (!this.errors.length) {
      try { new VM(this.program); } catch (e) { if (e instanceof LangError) this.errors.push(e); else throw e; }
    }
    // keep only errors that belong to this job's own routines up front, but report library ones too
    this.size = job.routines.reduce((s, r) => s + (this.program.routines.get(r.name)?.size || 0), 0);
    this.libraryUsed = this.reachableLibrary();
    const rng = makeRng(job.seed ?? job.id);
    this.decks = job.tests(rng);
    if (!Array.isArray(this.decks) || !this.decks.length) throw new Error(`job ${job.id}: tests(rng) must return a non-empty array`);
    this.decks.forEach((t, i) => { if (!t.name) t.name = `deck ${i + 1}`; if (!t.dims) t.dims = {}; if (!t.inputs) t.inputs = {}; });
    // per-deck platform fields (API §10.2, §10.8): authoring bugs throw here
    const limits = job.limits || {};
    this.hasQuotas = limits.calls !== undefined || this.decks.some((t) => t.calls !== undefined);
    const callable = (n) => job.routines.some((r) => r.name === n) || (job.natives && n in job.natives) || (job.library || []).includes(n);
    this.quotas = this.decks.map((t) => {
      if (!this.hasQuotas) return null;
      if (t.calls !== undefined) {
        if (!t.calls || typeof t.calls !== 'object') throw new Error(`job ${job.id}, deck '${t.name}': calls must map names to quotas`);
        for (const [n, q] of Object.entries(t.calls)) {
          if (!callable(n)) throw new Error(`job ${job.id}, deck '${t.name}': calls: '${n}' is not a native, routine or library routine of this job`);
          if (!Number.isInteger(q) || q < 0) throw new Error(`job ${job.id}, deck '${t.name}': calls.${n}: a quota is an integer ≥ 0, got ${q}`);
        }
      }
      return { ...(limits.calls || {}), ...(t.calls || {}) };
    });
    this.allowances = this.decks.map((t) => deckAllowance(job, t));
  }
  get ok() { return this.errors.length === 0; }
  /** Library routines reachable from the job's own routines (transitively). */
  reachableLibrary() {
    const seen = new Set();
    const stack = this.job.routines.map((r) => r.name);
    const own = new Set(stack);
    while (stack.length) {
      const n = stack.pop();
      const info = this.program.routines.get(n);
      if (!info || !info.analysis) continue;
      for (const c of info.analysis.calls) {
        if (!info.callables.has(c) || !this.program.routines.has(c)) continue;
        if (!own.has(c) && !seen.has(c)) { seen.add(c); stack.push(c); }
      }
    }
    return [...seen];
  }
  /** Start a steppable run of deck i. opts: { tracing = true } */
  startDeck(i, opts = {}) {
    if (!this.ok) throw new Error('cannot run: the program has errors');
    return new DeckRun(this, i, opts);
  }
  /** Grade fresh traced decks in order. Breakpoints use the same routine:line keys as DeckRun. */
  startRun({ breakpoints = new Set() } = {}) {
    if (!this.ok) throw new Error('cannot run: the program has errors');
    return new RunController(this, breakpoints);
  }
  /**
   * Time-sliced verification of every deck (fresh inputs, no tracing).
   * opts: { order, stopAtFail, keep } (see Verify).
   */
  verify(opts = {}) {
    return new Verify(this, opts);
  }
}

// --------------------------------------------------------------- deck run

const CALL = Symbol('call');
/** thrown by ctx.fail(message): ends the deck as failed without a fault */
class DriverFailure extends Error {}

/** An `in` scalar of the positional ctx.call, converted as a deck input of its type (API §10.1). */
function positionalValue(b, p, name, prec) {
  const where = `driver: argument '${p.name}' of ${name}`;
  if ((p.type || 'real') === 'int') {
    const v = typeof b === 'number' ? b : typeof b === 'string' && b.trim() !== '' ? Number(b) : NaN;
    if (!Number.isInteger(v) || Math.abs(v) > 1e9) throw new Error(`${where}: ${JSON.stringify(b)} is not an integer within ±10^9`);
    return v === 0 ? 0 : v;
  }
  if (typeof b === 'number' ? !Number.isFinite(b) : typeof b !== 'string') throw new Error(`${where}: ${String(b)} is not a finite number or a decimal string`);
  try { return fp.fromValue(b, prec); } catch (e) { throw new Error(`${where}: ${e.message}`); }
}

/**
 * Samples (API §10.4): checkpoints before and after watched calls and at the end, numbered by one
 * ordinal k, measured by job.samples.measure with protected arguments, thinned online by a doubling
 * stride. Called by the VM at invocation boundaries and completions; never changes the run.
 */
class Sampler {
  constructor(run) {
    const s = run.session.job.samples;
    this.run = run;
    this.cfg = s;
    this.at = new Set((s.at || []).filter((n) => n !== 'end'));
    this.before = new Set(s.before || []);
    this.watched = [...new Set([...this.at, ...this.before])];
    this.argNames = s.args || [];
    this.channels = s.channels || ['value'];
    this.limit = s.limit ?? 2000;
    this.k = 0;
    this.stride = 1;
    this.points = [];
    this.measuring = true;
    this.errors = [];
    this.diag = {};
    this.ended = false;
  }
  /** Copies of the watched arguments of a call, read directly (no touch, never faults). */
  copyArgs(params, bound) {
    const out = {};
    params.forEach((p, k) => {
      if (!this.argNames.includes(p.name) || (p.kind === 'scalar' && p.mode === 'out')) return;
      const b = bound[k];
      if (p.kind !== 'scalar') out[p.name] = viewPlain(b);
      else out[p.name] = b === undefined ? null : typeof b === 'number' ? b : fp.toNumber(b);
    });
    return out;
  }
  enter(name, params, bound) {
    if (this.before.has(name)) this.checkpoint('before', name, () => (this.argNames.length ? this.copyArgs(params, bound) : {}), {});
    return this.at.has(name) && this.argNames.length ? this.copyArgs(params, bound) : null;
  }
  after(name, copy, results) {
    if (this.at.has(name)) this.checkpoint('call', name, () => copy || {}, results || {});
  }
  end() {
    if (this.ended) return;
    this.ended = true;
    this.checkpoint('end', 'end', () => ({}), {});
  }
  checkpoint(kind, at, argsOf, results) {
    const k = ++this.k;
    if (kind !== 'end' && !(this.measuring && (k - 1) % this.stride === 0)) return;
    const vm = this.run.vm;
    const n = kind === 'end' ? null : vm.returns[at];
    let y = this.channels.map(() => null);
    if (this.measuring) {
      try {
        const run = this.run;
        const event = {
          kind, at, k, n, args: argsOf(), results: { ...results },
          fault: kind === 'end' && run.fault ? structuredClone(run.fault) : null,
          failure: kind === 'end' ? run.driverFailure : null,
        };
        y = this.normalise(this.cfg.measure(run.deckCopy(), run.lazyMemory(), run.diagInfo(this.diag), event));
      } catch (e) {
        const err = { where: 'samples', at, k, message: String(e && e.message || e) };
        this.errors.push(err);
        this.run.diagnosticErrors.push(err);
        this.measuring = false;
        y = this.channels.map(() => null);
      }
      vm.clockDue = true;
    }
    const calls = {};
    for (const w of this.watched) calls[w] = vm.returns[w];
    this.points.push({ kind, at, k, n, cycles: vm.cycles, steps: vm.steps, calls, y });
    if (kind !== 'end' && this.points.length === this.limit) {
      this.points = this.points.filter((_, i) => i % 2 === 0);
      this.stride *= 2;
    }
  }
  normalise(r) {
    const C = this.channels;
    const val = (v) => {
      if (v === null || v === undefined) return null;
      if (typeof v !== 'number') throw new Error(`measure returned ${typeof v} for a channel; a number or null was expected`);
      return Number.isFinite(v) ? v : null;
    };
    if (r === null || typeof r === 'number') {
      if (C.length !== 1) throw new Error(`measure returned one value, but there are ${C.length} channels`);
      return [val(r)];
    }
    if (Array.isArray(r)) {
      if (r.length !== C.length) throw new Error(`measure returned ${r.length} values for ${C.length} channels`);
      return r.map(val);
    }
    if (r && typeof r === 'object') {
      for (const key of Object.keys(r)) if (!C.includes(key)) throw new Error(`measure returned an unknown channel '${key}'`);
      return C.map((c) => val(r[c]));
    }
    throw new Error(`measure returned ${r === undefined ? 'nothing' : typeof r}`);
  }
  series() {
    return {
      channels: [...this.channels],
      points: this.points.map((p) => ({ ...p, calls: { ...p.calls }, y: p.y.slice() })),
      checkpoints: this.k,
      stride: this.stride,
      errors: this.errors.map((e) => ({ ...e })),
    };
  }
}

export class DeckRun {
  constructor(session, index, opts = {}) {
    this.session = session;
    this.index = index;
    const job = session.job;
    const test = session.decks[index];
    if (!test) throw new Error(`no deck ${index}`);
    this.test = test;
    this.p = session.p;
    const limits = job.limits || {};
    // allowance and caps (API §10.8, §10.9)
    this.allowance = session.allowances[index];
    const ceiling = test.cycleCap == null && this.allowance != null;
    const allowance = this.allowance;
    this.vm = new VM(session.program, {
      cycleCap: test.cycleCap ?? (ceiling ? 5 * allowance : limits.cyclesPerTest ?? DEFAULT_CYCLE_CAP),
      stepCap: test.stepCap ?? limits.stepsPerTest ?? DEFAULT_STEP_CAP,
      tracing: opts.tracing !== false,
      test,
      jobId: job.id,
      cycleMsg: ceiling ? (cap) => `stopped at the runaway ceiling: over ${cap} cycles, five times this deck's allowance of ${allowance}` : null,
      stepMsg: limits.stepsStated ? (cap) => `over the step limit for this job: at most ${cap} steps on this deck` : null,
    });
    this.status = 'paused';
    this.fault = null;
    this.result = null;
    this.tampered = false;
    this.driverResult = undefined;
    this.driverFailure = null;
    this.authorError = null;
    // track platform state (API §10)
    this.table = [];                // ctx.keep rows, frozen
    this.publishedValues = {};      // ctx.publish
    this.diagnosticErrors = [];
    this.drum = null;
    this.sampler = null;
    this.frozenDeck = null;
    this.frozenLoaded = null;
    const quotas = session.quotas[index];
    if (quotas) {
      this.vm.quotas = quotas;
      this.vm.quotaHook = (name, n, q) => {
        throw new MachineFault('call-quota', `call quota: ${name} may be called ${q} time${q === 1 ? '' : 's'} on this deck; this was call ${n}`);
      };
    }

    // memory
    this.arrays = new Map();   // name -> MemArray
    this.views = new Map();    // name -> View (writable)
    const scalars = [];
    for (const d of session.memDecls) {
      if (d.kind === 'scalar') { scalars.push(d.name); continue; }
      const shape = shapeOf(d, test.dims, `deck '${test.name}'`);
      const buf = new Buffer(d.name, d.kind, d.type || 'real', shape[0], d.kind === 'matrix' ? shape[1] : 1, d.mask || null);
      this.arrays.set(d.name, new MemArray(buf, d));
      this.views.set(d.name, View.whole(buf));
    }
    this.scalarNames = scalars;
    const rootInfo = {
      name: '(memory)', params: [], features: job.features || [], disabled: job.disabled || [],
      callables: new Map([...session.program.sigs].filter(([n]) => job.routines.some((r) => r.name === n) || (job.library || []).includes(n) || (job.natives && n in job.natives))),
    };
    const rootR = makeRootRoutine(rootInfo, this.views, scalars, Object.keys(test.dims));
    const root = new Frame(rootR);
    for (const [name, V] of this.views) root.arrays[rootR.arraySlot.get(name)] = V;
    for (const [d, v] of Object.entries(test.dims)) root.vars[rootR.varSlot.get(d)] = v;
    this.root = root;
    this.vm.root = root;
    if (job.samples) { this.sampler = new Sampler(this); this.vm.sampler = this.sampler; }

    // the drum starts empty, and exists (layout, zero counters) even if loading faults; loading the
    // inputs touches nothing, so accounting starts after it (API §10.7)
    if (job.store) {
      const bufs = session.memDecls.filter((d) => d.kind !== 'scalar').map((d) => this.arrays.get(d.name).buf);
      this.drum = new Store(job.store, this.vm, bufs, opts.storeSink || null);
    }

    // inputs
    try {
      for (const [name, val] of Object.entries(test.inputs)) this.loadValue(name, val);
    } catch (e) {
      if (e instanceof MachineFault) { this.loaded = this.snapshot(); this.finishFault({ kind: e.kind, message: `loading inputs: ${e.message}`, routine: '(load)', line: 0, stack: [] }); return; }
      throw e;
    }
    this.loaded = this.snapshot();
    if (this.drum) this.vm.mem = this.drum;

    // driver
    const ctx = this.makeCtx();
    this.ctx = ctx;
    const driver = job.driver ? job.driver.bind(job) : function* (c) { yield* c.call(job.routines[0].name); };
    this.gen = driver(ctx, test);
    this.pump(0, opts.deadline ?? Infinity, null);
  }

  loadValue(name, val) {
    const p = this.p;
    if (this.arrays.has(name)) { this.arrays.get(name).load(val, p); return; }
    if (this.scalarNames.includes(name)) {
      const decl = this.session.memDecls.find((d) => d.name === name);
      let v;
      if ((decl.type || 'real') === 'int') {
        v = Number(val);
        if (!Number.isInteger(v) || Math.abs(v) > 1e9) throw new Error(`input ${name}: ${val} is not an integer within ±10^9`);
      } else v = fp.fromValue(val, p);
      this.root.vars[this.root.routine.varSlot.get(name)] = v;
      return;
    }
    throw new Error(`deck '${this.test.name}': input '${name}' is not in the job's memory`);
  }

  snapshot() {
    const out = {};
    for (const [n, a] of this.arrays) out[n] = a.toPlain();
    for (const n of this.scalarNames) {
      const v = this.root.vars[this.root.routine.varSlot.get(n)];
      out[n] = v === undefined ? undefined : typeof v === 'number' ? v : fp.toNumber(v);
    }
    return out;
  }

  makeCtx() {
    const run = this;
    const job = this.session.job;
    return {
      test: this.test, p: this.p, dims: this.test.dims,
      /** scored cycles so far in this deck (the immediate line adds none) */
      get cycles() { return run.vm.cycles; },
      /** steps so far in this deck (unscored) */
      get steps() { return run.vm.steps; },
      /**
       * End the deck now as failed with this message (not a fault; check is
       * not run). Throws, so `ctx.fail(...)` also leaves the driver.
       */
      fail(message) { throw new DriverFailure(String(message)); },
      /** plain JS copy of a memory array or scalar (machine values as doubles) */
      read(name) {
        if (run.arrays.has(name)) return run.arrays.get(name).toPlain();
        const v = run.root.vars[run.root.routine.varSlot.get(name)];
        return v === undefined ? undefined : typeof v === 'number' ? v : fp.toNumber(v);
      },
      /** load values into a memory array or scalar, rounded like inputs; the drum drops the array's lines */
      load(name, values) { run.loadValue(name, values); if (run.drum) run.drum.evictArray(name); },
      /** the deck run's state, shared with natives as io.state (API §10.1) */
      get state() { return run.vm.runState; },
      /** keep one row for a sweep's table (API §10.1, §10.5) */
      keep(record) { run.table.push(checkRow(record)); },
      /** hand the views a value (API §10.1) */
      publish(name, value) {
        if (typeof name !== 'string' || !name) throw new Error('ctx.publish(name, value): name must be a non-empty string');
        run.publishedValues[name] = frozenCopy(value);
      },
      /** MemArray inspector for a memory array */
      array(name) { return run.arrays.get(name); },
      /**
       * A view of a memory array for binding (API §6.16): per axis an index, a half-open 0-based
       * [lo, hi) pair, or null for all. view('B', null, 2) is column 2 of B; view('x', [0, 3]) is x[0:3].
       */
      view(name, rows = null, cols = null) {
        const V = run.views.get(name);
        if (!V) throw new Error(`view: no memory array '${name}'`);
        const range = (sel, n, what) => {
          const [lo, hi] = sel === null ? [0, n] : typeof sel === 'number' ? [sel, sel + 1] : sel;
          if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 0 || hi > n || hi < lo)
            throw new Error(`view: ${what} ${JSON.stringify(sel)} is out of range for '${name}' (size ${n})`);
          return [lo, hi];
        };
        if (!V.isMatrix) {
          if (cols !== null) throw new Error(`view: '${name}' is a vector; give only rows`);
          if (rows === null) return V;
          const [lo, hi] = range(rows, V.n0, 'rows');
          return new View(V.buf, lo * V.s0, hi - lo, V.s0, 1, 1, false, false, -Infinity, Infinity, `${name}[${lo}:${hi}]`);
        }
        const R = range(rows, V.n0, 'rows'), C = range(cols, V.n1, 'cols');
        const off = R[0] * V.s0 + C[0] * V.s1;
        if (typeof rows === 'number') return new View(V.buf, off, C[1] - C[0], V.s1, 1, 1, false, false, -Infinity, Infinity, `${name}[${rows}, :]`);
        if (typeof cols === 'number') return new View(V.buf, off, R[1] - R[0], V.s0, 1, 1, false, false, -Infinity, Infinity, `${name}[:, ${cols}]`);
        return new View(V.buf, off, R[1] - R[0], V.s0, C[1] - C[0], V.s1, true, false, -Infinity, Infinity, `${name}[sub]`);
      },
      /**
       * Call a routine (yield* ctx.call(name, bindings)). bindings map a param
       * name to a memory name, a ctx.view(...), or (for 'in' scalars) a number
       * or string. Unbound params use the memory item of the same name.
       */
      *call(name, bindings = {}) {
        const sig = run.session.program.sigs.get(name);
        const callable = job.routines.some((r) => r.name === name) || (job.library || []).includes(name) || (job.natives && name in job.natives);
        if (!sig || !callable) throw new Error(`driver: unknown routine '${name}'`);
        // the positional form (API §10.1): one entry per def-line parameter; results are returned
        if (Array.isArray(bindings)) {
          const ins = sig.params.filter((p) => !(p.kind === 'scalar' && p.mode === 'out'));
          if (bindings.length !== ins.length) throw new Error(`driver: ${name} takes ${ins.length} argument${ins.length === 1 ? '' : 's'} (${ins.map((p) => p.name).join(', ')}), got ${bindings.length}`);
          const sink = { vars: [] };
          let ai = 0, ri = 0;
          const args = sig.params.map((p) => {
            if (p.kind === 'scalar' && p.mode === 'out') return { frame: sink, slot: ri++, name: null };
            const b = bindings[ai++];
            if (p.kind !== 'scalar') {
              if (b instanceof View) return b;
              const V = run.views.get(b);
              if (!V) throw new Error(`driver: no memory array '${b}' for parameter '${p.name}' of ${name}`);
              return V;
            }
            return positionalValue(b, p, name, run.p);
          });
          run.vm.steps += 1;
          try {
            run.vm.checkCaps();
            run.vm.invoke(name, args, run.root, 0);
          } catch (e) {
            if (e instanceof MachineFault && !e.routine) e.routine = name;
            throw e;
          }
          yield CALL;
          return sink.vars.map((v) => (typeof v === 'number' ? v : fp.toNumber(v)));
        }
        const args = sig.params.map((p) => {
          const b = Object.prototype.hasOwnProperty.call(bindings, p.name) ? bindings[p.name] : p.name;
          if (p.kind !== 'scalar') {
            if (b instanceof View) return b;
            const V = run.views.get(b);
            if (!V) throw new Error(`driver: no memory array '${b}' for parameter '${p.name}' of ${name}`);
            return V;
          }
          if (p.mode === 'in') {
            if (typeof b === 'string' && run.scalarNames.includes(b)) return run.root.vars[run.root.routine.varSlot.get(b)];
            if (typeof b === 'number' && Number.isInteger(b) && (p.type || 'real') === 'int') return b;
            return fp.fromValue(b, run.p);
          }
          if (typeof b !== 'string' || !run.scalarNames.includes(b)) throw new Error(`driver: out parameter '${p.name}' of ${name} must be bound to a memory scalar`);
          return { frame: run.root, slot: run.root.routine.varSlot.get(b), name: b };
        });
        run.vm.steps += 1; // a call is a step (§7.3)
        try {
          run.vm.checkCaps();
          run.vm.invoke(name, args, run.root, 0);
        } catch (e) {
          if (e instanceof MachineFault && !e.routine) e.routine = name;
          throw e;
        }
        // a native call completes at once; yielding anyway lets a time slice end between calls
        yield CALL;
      },
    };
  }

  // ------------------------------------------------------------- execution
  get finished() { return this.status === 'done' || this.status === 'faulted'; }

  pump(maxSteps, deadline, breakpoints, checkFirst = false) {
    let left = maxSteps;
    const vm = this.vm;
    this.ran = 0;
    // a call the driver begins inside this pump does not start where the run resumed, so a breakpoint on its first
    // statement stops; that includes the first call after a slice that ended between two calls (nothing has run yet)
    this.breakpointHit = false;
    let begun = checkFirst || !vm.active;
    for (;;) {
      if (vm.active) {
        const st = vm.run(left, deadline, breakpoints, begun || this.ran > 0);
        left -= vm.ran;
        this.ran += vm.ran;
        if (st === 'fault') { this.finishFault(vm.fault); return; }
        if (st === 'paused') { this.breakpointHit = vm.breakpointHit; this.status = 'paused'; return; }
      }
      // between two driver calls: a time slice may end here (API §10.4, "Host cost and Stop")
      if (deadline !== Infinity && now() >= deadline) { this.status = 'paused'; return; }
      let r;
      try { r = this.gen.next(); } catch (e) {
        if (e instanceof DriverFailure) { this.driverFailure = e.message; this.finish(); return; }
        if (e instanceof MachineFault) {
          const st = vm.callStack();
          this.finishFault({ kind: e.kind, message: e.message, routine: st.length ? st[st.length - 1].routine : (e.routine || '(driver)'), line: st.length ? st[st.length - 1].line : 0, stack: st, statement: vm.statements });
          return;
        }
        throw e;
      }
      if (r.done) { this.driverResult = r.value; this.finish(); return; }
      begun = true;
    }
  }

  /** Execute one statement. */
  step() { this.ran = 0; if (!this.finished) this.pump(1, Infinity, null); return this.state(); }
  /**
   * Run until done, a fault, maxSteps statements, untilStatement (stop once
   * that many statements have executed in this deck), the time budget (ms),
   * or a breakpoint (Set of 'routine:line'). Returns the status; this.ran is
   * the number of statements this call executed.
   */
  run({ maxSteps = Infinity, ms = Infinity, breakpoints = null, untilStatement = Infinity } = {}) {
    this.ran = 0;
    if (this.finished) return this.status;
    const limit = Math.min(maxSteps, untilStatement - this.vm.statements);
    if (limit <= 0) return this.status;
    const deadline = ms === Infinity ? Infinity : now() + ms;
    this.pump(limit, deadline, breakpoints);
    return this.status;
  }
  /** Statements executed so far in this deck. */
  get statements() { return this.vm.statements; }
  /** Whether reads, writes and the tape are being recorded. */
  get tracing() { return this.vm.tracing; }
  /** Switch tracing on or off at any time (e.g. off for Run/Fast, on for Step). */
  setTracing(on) { this.vm.setTracing(on); }
  /** Generator interface: yields this.state() after every statement until finished. */
  *stepper() {
    while (!this.finished) { this.pump(1, Infinity, null); yield this.state(); }
  }

  finish() {
    this.status = 'done';
    if (this.sampler) this.sampler.end();
    this.result = this.makeResult(null);
  }
  finishFault(fl) {
    this.status = 'faulted';
    this.fault = fl;
    if (this.drum) this.drum.closeCall('stopped');
    if (this.sampler) this.sampler.end();
    // the call stack is kept: position, frames and registers at the fault stay inspectable
    this.result = this.makeResult(fl);
  }
  makeResult(fl) {
    const r = this.makeVerdict(fl);
    // track platform fields (API §10): each present only when its feature is in use
    const job = this.session.job, limits = job.limits || {};
    if (this.allowance != null) {
      r.allowance = this.allowance;
      r.overAllowance = this.vm.cycles > this.allowance;
      if (r.overAllowance && !fl && this.driverFailure == null) {
        r.ok = false;
        r.message = `TIME ${this.vm.cycles} is over this deck's allowance of ${this.allowance} cycles. ${r.message || ''}`.trimEnd();
      }
    }
    if (this.session.hasQuotas) {
      const q = this.session.quotas[this.index];
      r.quotas = { ...q };
      r.calls = Object.fromEntries(Object.keys(q).map((n) => [n, this.vm.calls[n] ?? 0]));
    }
    if (limits.stepsStated) r.stepCap = this.vm.stepCap;
    if (limits.cyclesStated) r.cycleCap = this.vm.cycleCap;
    if (this.sampler) r.samples = this.samples();
    if (this.table.length) r.table = { total: this.table.length, rows: thinRows(this.table, job.table || {}) };
    if (this.drum) r.store = this.drum.summary();
    return r;
  }
  makeVerdict(fl) {
    const base = { name: this.test.name, index: this.index, cycles: this.vm.cycles, steps: this.vm.steps, fault: fl };
    if (fl) return { ...base, ok: false, error: Infinity, quantity: null, tolerance: null, label: null, message: fl.message };
    if (this.driverFailure != null) return { ...base, ok: false, error: Infinity, quantity: null, tolerance: null, label: null, message: this.driverFailure, driverFailure: this.driverFailure };
    const c = this.checkNow();
    if (c.checkError) return { ...base, ok: false, error: Infinity, quantity: null, tolerance: null, label: null, message: `check failed: ${c.checkError}`, checkError: c.checkError };
    return { ...base, ...c };
  }
  /**
   * The check as it would come out if the routine stopped now, for a paused run (API §6.9): a
   * result of the outermost routine does not exist until it returns. Its provisional preview is
   * the variable that the routine's final return names in that position (`return t` previews the
   * result from t), when that variable has a value; otherwise the result is waiting (whatever
   * memory holds is not the routine's answer). Returns { waiting: [names] } instead of a verdict
   * while a memory scalar the check needs has no value.
   */
  checkLive() {
    if (this.finished || !this.vm.stack.length) return this.checkNow();
    const snap = this.snapshot();
    for (const [mem, v] of Object.entries(this.previews())) snap[mem] = v;
    const waiting = this.scalarNames.filter((n) => snap[n] === undefined);
    if (waiting.length) return { waiting };
    return this.checkNow(snap);
  }
  /**
   * Provisional values of the outermost routine's results while it runs, by the memory scalar
   * each is bound to: { memoryName: value | undefined } (undefined: waiting). Empty when no
   * routine is running. Display only: the value that counts is the one returned.
   */
  previews() {
    const out = {};
    const f = this.vm.stack[0];
    if (!f || !f.outs) return out;
    const fr = this.vm.frameInfo(0);
    const names = f.routine.preview || [];
    f.outs.forEach((o, k) => {
      if (o.ref.frame !== this.root || !this.scalarNames.includes(o.ref.name)) return;
      const local = names[k];
      const v = local ? fr.scalars.find((x) => x.name === local && x.type !== null) : null;
      out[o.ref.name] = v ? v.value : undefined;
    });
    return out;
  }
  /** Run the job's check on the current memory (works while paused). `snap` replaces the snapshot. */
  checkNow(snap = null) {
    const job = this.session.job;
    if (this.driverFailure != null) return { ok: false, error: Infinity, quantity: null, tolerance: null, label: null, message: this.driverFailure, driverFailure: this.driverFailure };
    const info = { loaded: this.loaded, result: this.driverResult, p: this.p, dims: this.test.dims, cycles: this.vm.cycles, steps: this.vm.steps, finished: this.finished };
    this.platformInfo(info);
    try {
      return normalizeCheck(job.check(this.test, snap || this.snapshot(), info));
    } catch (e) {
      return { ok: false, error: Infinity, message: String(e && e.message || e), checkError: String(e && e.message || e) };
    }
  }

  // ------------------------------------------------------- track platform
  /** Adds the platform's fields to a check's or diagnostic's info: copies, built when read. */
  platformInfo(info) {
    const run = this;
    info.calls = { ...this.vm.calls };
    info.returns = { ...this.vm.returns };
    Object.defineProperty(info, 'state', { enumerable: true, configurable: true, get() { const v = structuredClone(run.vm.runState); Object.defineProperty(info, 'state', { value: v, enumerable: true }); return v; } });
    Object.defineProperty(info, 'table', { enumerable: true, configurable: true, get() { const v = Object.freeze(run.table.slice()); Object.defineProperty(info, 'table', { value: v, enumerable: true }); return v; } });
    info.published = Object.freeze({ ...this.publishedValues });
    return info;
  }
  /** A deep-frozen copy of the deck (typed arrays as frozen plain arrays), made once. */
  deckCopy() {
    if (!this.frozenDeck) this.frozenDeck = frozenCopy(this.test, false);
    return this.frozenDeck;
  }
  /** Memory as plain copies, each array copied when first read; a fresh object per call. */
  lazyMemory() {
    const out = {};
    for (const [n, a] of this.arrays) {
      Object.defineProperty(out, n, { enumerable: true, configurable: true, get() { const v = a.toPlain(); Object.defineProperty(out, n, { value: v, enumerable: true, writable: true }); return v; } });
    }
    for (const n of this.scalarNames) {
      const v = this.root.vars[this.root.routine.varSlot.get(n)];
      out[n] = v === undefined ? undefined : typeof v === 'number' ? v : fp.toNumber(v);
    }
    return out;
  }
  /** The protected info a diagnostic function receives (API §10.4). */
  diagInfo(diag) {
    if (!this.frozenLoaded) this.frozenLoaded = frozenCopy(this.loaded ?? {}, false);
    const info = {
      p: this.p, dims: { ...this.test.dims }, cycles: this.vm.cycles, steps: this.vm.steps,
      finished: this.finished, fault: this.fault ? structuredClone(this.fault) : null, failure: this.driverFailure,
      loaded: this.frozenLoaded, diag,
    };
    return this.platformInfo(info);
  }
  /** Invocation counts by name (API §10.1). */
  calls() { return { ...this.vm.calls }; }
  /** Completed calls by name. */
  returns() { return { ...this.vm.returns }; }
  /** Values the driver published (frozen). */
  published() { return { ...this.publishedValues }; }
  /** The drum's telemetry (API §10.7), or null for a job without store. */
  store() { return this.drum ? this.drum.snapshot() : null; }
  /** The sample series so far (API §10.4), or null for a job without samples. */
  samples() { return this.sampler ? this.sampler.series() : null; }
  /** Data for view k (API §10.6), detached: { ok, kind, title, data } or { ok: false, kind, title, error }. */
  viewData(k) {
    const job = this.session.job;
    const v = job.views && job.views[k];
    if (!v) throw new Error(`viewData: job ${job.id} has no view ${k}`);
    const head = { kind: v.kind, title: v.title };
    if (v.kind === 'store') return this.drum ? { ok: true, ...head, data: this.drum.snapshot() } : { ok: false, ...head, error: 'this job has no store' };
    try {
      const info = this.diagInfo(this.sampler ? structuredClone(this.sampler.diag) : {});
      info.samples = this.samples();
      info.status = this.status;
      const data = v.data(this.deckCopy(), this.lazyMemory(), info);
      const probs = checkViewData(v.kind, data, job);
      if (probs.length) return { ok: false, ...head, error: probs.join('; ') };
      const out = structuredClone(data);
      return { ok: true, ...head, data: v.kind === 'trace' ? resolveTrace(out, info.samples, job) : out };
    } catch (e) {
      return { ok: false, ...head, error: String(e && e.message || e) };
    }
  }

  // ------------------------------------------------------------ inspection
  /** The next statement's scalar and cell accesses, including index-only scalar reads. */
  accesses() { return this.vm.accesses(); }

  /** Snapshot for the UI after a step. */
  state() {
    const vm = this.vm;
    return {
      status: this.status,
      fault: this.fault,
      position: vm.position(),
      stack: vm.callStack(),
      cycles: vm.cycles,
      steps: vm.steps,
      statements: vm.statements,
      ran: this.ran,
      access: vm.tracing ? vm.lastAccess() : null,
      tape: vm.tracing ? vm.tape : null,
      tapeTruncated: vm.tapeTruncated,
      tampered: this.tampered,
      result: this.result,
    };
  }
  /** Frame description: depth 0 = outermost routine; default innermost; 'root' = memory scalars. */
  frame(depth) { return this.vm.stack.length ? this.vm.frameInfo(depth ?? this.vm.stack.length - 1) : this.vm.frameInfo('root'); }
  /**
   * The job routine's variables as they were when it returned: { routine, scalars } with scalars
   * as in frame(); null until it has returned (and after a fault, where frame(0) still exists).
   */
  endFrame() { return this.vm.returned || null; }
  /** Memory arrays (MemArray) and scalars of the job. */
  memory() {
    return {
      arrays: [...this.arrays.values()],
      scalars: this.scalarNames.map((n) => ({ name: n, ...describeValue(this.root.vars[this.root.routine.varSlot.get(n)]) })),
      dims: { ...this.test.dims },
    };
  }
  /**
   * Run one statement or expression against the paused state. opts.stepCap
   * bounds a routine call (default 200,000 steps). A line that fails changes
   * nothing; one that succeeds and is not a pure expression marks the run tampered.
   */
  execImmediate(src, opts = {}) {
    const res = this.vm.execImmediate(src, opts);
    if (res.ok && !res.value) this.tampered = true;
    return res;
  }
}

/** UI-driven graded run. Keep the last deck so its stack, memory and trace stay inspectable. */
export class RunController {
  constructor(session, breakpoints) {
    this.session = session;
    this.breakpoints = breakpoints;
    this.status = 'running';
    this.decks = [];
    this.current = null;
    this.result = null;
    this.breakStatement = null;
  }

  advance(ms = 8) {
    if (this.status !== 'running') return this.status;
    const deadline = ms === Infinity ? Infinity : now() + ms;
    do {
      if (!this.current) this.current = new DeckRun(this.session, this.decks.length, { tracing: true, deadline });
      const deck = this.current;
      if (deck.tampered) {
        this.restart();
        continue;
      }
      if (!deck.finished) {
        // Continue bypasses exactly the statement that stopped. A time slice with no
        // execution keeps that bypass alive. Stepping to another statement cancels it.
        deck.pump(Infinity, deadline, this.breakpoints, deck.statements !== this.breakStatement);
        if (deck.breakpointHit) {
          this.breakStatement = deck.statements;
          this.status = 'breakpoint';
          break;
        }
      }
      if (!deck.finished) break;
      this.decks.push(deck.result);
      const complete = this.decks.length === this.session.decks.length;
      if (!deck.result.ok || complete) {
        this.result = { ...aggregate(this.session, this.decks.slice()), complete };
        if (deck.fault) this.status = 'fault';
        else if (!deck.result.ok) this.status = 'rejected';
        else this.status = this.result.passed ? 'accepted' : 'over-limit';
        break;
      }
      this.current = null;
      this.breakStatement = null;
    } while (now() < deadline);
    return this.status;
  }

  restart() {
    this.current = null;
    this.breakStatement = null;
    this.decks = [];
  }

  continue() {
    if (this.status === 'breakpoint') {
      if (this.current.tampered) this.restart();
      this.status = 'running';
    }
    return this.status;
  }

  stop() {
    if (this.status === 'running' || this.status === 'breakpoint') {
      this.current = null;
      this.status = 'stopped';
    }
  }
}

// ----------------------------------------------------------------- verify

/**
 * opts.order: deck indices in the order to run them (default: every deck, in deck order).
 * opts.stopAtFail: finish at the first deck that is not accepted; `failed` is then its DeckRun
 *   (memory as the deck ended) and `result.complete` is false.
 * opts.keep: a deck index whose finished DeckRun is kept in `kept`.
 * `decks` holds the DeckResults in the order run; `result.decks` is sorted by deck index.
 */
export class Verify {
  constructor(session, opts = {}) {
    this.session = session;
    this.order = opts.order ? [...opts.order] : session.decks.map((_, i) => i);
    this.stopAtFail = !!opts.stopAtFail;
    this.keep = opts.keep ?? null;
    this.kept = null;
    this.failed = null;
    this.i = 0;
    this.decks = [];
    this.current = null;
    this.done = false;
    this.stopped = false;
    this.result = null;
    if (!session.ok || !this.order.length) this.finishAll();
  }
  get progress() { return { deck: this.i, of: this.order.length }; }
  finishAll() {
    this.done = true;
    this.result = aggregate(this.session, [...this.decks].sort((a, b) => a.index - b.index));
    this.result.complete = this.session.ok && this.decks.length === this.session.decks.length;
  }
  /** Work for about `ms` milliseconds (Infinity: to the end). Returns true when finished. */
  advance(ms = 8) {
    if (this.done || this.stopped) return this.done;
    const deadline = ms === Infinity ? Infinity : now() + ms;
    while (!this.done) {
      if (!this.current) this.current = new DeckRun(this.session, this.order[this.i], { tracing: false, deadline });
      this.current.run({ ms: deadline === Infinity ? Infinity : Math.max(0, deadline - now()) });
      if (this.current.finished) {
        const run = this.current;
        this.decks.push(run.result);
        if (run.index === this.keep) this.kept = run;
        this.current = null;
        this.i++;
        if (this.stopAtFail && !run.result.ok) { this.failed = run; this.finishAll(); }
        else if (this.i >= this.order.length) this.finishAll();
      }
      if (deadline !== Infinity && now() >= deadline) break;
    }
    return this.done;
  }
  stop() { this.stopped = true; this.current = null; }
}

function aggregate(session, decks) {
  const job = session.job;
  const limits = job.limits || {};
  const time = decks.reduce((s, d) => s + d.cycles, 0);
  const error = decks.length ? Math.max(...decks.map((d) => d.error)) : Infinity;
  const failures = [];
  if (session.errors.length) failures.push('the program has errors');
  for (const d of decks) if (!d.ok) failures.push(`deck '${d.name}': ${d.fault ? `fault: ${d.fault.message}` : d.message || 'not accepted'}`);
  if (limits.cycles != null && time > limits.cycles) failures.push(`TIME ${time} is over the limit of ${limits.cycles}`);
  if (limits.size != null && session.size > limits.size) failures.push(`SIZE ${session.size} is over the limit of ${limits.size}`);
  return {
    passed: failures.length === 0,
    errors: session.errors.map((e) => e.toJSON()),
    time, size: session.size, error,
    decks, failures,
    limits: { cycles: limits.cycles ?? null, size: limits.size ?? null, cyclesPerTest: limits.cyclesPerTest ?? null },
    libraryUsed: session.libraryUsed,
  };
}

/** Synchronous: compile, run every deck, aggregate. */
export function runJob(job, sources = {}, opts = {}) {
  const session = new JobSession(job, sources, opts);
  const v = session.verify();
  v.advance(Infinity);
  return v.result;
}
