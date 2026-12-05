// engine-adapter.js — the ONE place the UI reads the engine's expansion data (EXPANSION §4;
// INTERFACES §9.4–9.7). Everything here is tolerant: a field the engine does not supply yet reads
// as "none", and the rows and pictures that need it are simply absent. When the engine platform
// lands, wiring it up means checking the names in this file and nothing else.
//
// ASSUMED engine fields (none exists at the time of writing, except where marked "today"):
//   run.calls / run.calls()          { name: count } of natives and routines called in this deck run
//   run.samples / run.samples()      [{ at, call, cycles, value | values }]   the `samples` series so far
//   run.table / run.table()          rows a driver kept with ctx.keep(row)                (track-12 P3)
//   run.published / run.published()  what a driver handed to views with ctx.publish(obj)  (track-10 §6)
//   run.ioState                      the natives' per-run state, `io.state`               (EXPANSION §4.1)
//   run.returned / run.returned()    scalars returned so far, `info.returned`             (track-08 need 3)
//   run.store()                      store telemetry, INTERFACES §9.6                     (track-10 §6)
//   DeckResult.calls, .samples, .table, .store, .allowance, .overAllowance, .checkOk
//   deck.cycleCap, deck.stepCap      (today)      deck.allowance, deck.calls
//   job.allowance(dims), job.limits.calls, job.limits.stepsStated, job.store
//   fault kinds 'step-cap' (today), 'call-quota'
// A demonstration job (src/jobs/ch99-demo.js) may supply `job.demo.samples|calls|table|store(ctx)`;
// those are used only where the engine gave nothing.
import { fmtInt, fmtErr, esc } from './format.js';

const call = (x, self) => (typeof x === 'function' ? x.call(self) : x);
/** The first of these members of the run (a value or a method) or of its result that is set. Never the vm: its `store` and `returned` mean other things. */
function pick(run, names) {
  for (const holder of [run, run && run.result]) {
    if (!holder) continue;
    for (const n of names) {
      let v;
      try { v = call(holder[n], holder); } catch { v = undefined; }
      if (v !== undefined && v !== null) return v;
    }
  }
  return undefined;
}

// ---------------------------------------------------------------- copies for views
/**
 * A detached, deep-frozen copy of a value: nothing reachable from it is shared with the original,
 * so nothing a view does with it (through any reflection) reaches the deck or the machine. Plain
 * objects and arrays are copied and frozen (a write throws TypeError in a module); typed arrays,
 * DataViews, ArrayBuffers, Maps, Sets and Dates are copied; functions are left out (a view has no
 * use for the deck's methods); a cycle is copied as a cycle.
 */
export function readOnly(x, seen = new Map()) {
  if (typeof x === 'function') return undefined;
  if (x === null || typeof x !== 'object') return x;
  if (seen.has(x)) return seen.get(x);
  let out;
  if (ArrayBuffer.isView(x)) {
    const buf = x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength);
    out = x instanceof DataView ? new DataView(buf) : new x.constructor(buf);
    seen.set(x, out);
    return out;
  }
  if (x instanceof ArrayBuffer) { out = x.slice(0); seen.set(x, out); return out; }
  if (x instanceof Date) { out = new Date(x.getTime()); seen.set(x, out); return out; }
  if (x instanceof Map) { out = new Map(); seen.set(x, out); for (const [k, v] of x) out.set(readOnly(k, seen), readOnly(v, seen)); return out; }
  if (x instanceof Set) { out = new Set(); seen.set(x, out); for (const v of x) out.add(readOnly(v, seen)); return out; }
  out = Array.isArray(x) ? new Array(x.length) : x instanceof Error ? { name: x.name, message: x.message } : {};   // a Fault keeps its message
  seen.set(x, out);
  for (const k of Object.keys(x)) {
    let v;
    try { v = x[k]; } catch { continue; }                 // a getter that throws is left out
    if (typeof v !== 'function') out[k] = readOnly(v, seen);
  }
  return Object.freeze(out);
}

// ---------------------------------------------------------------- telemetry
function demoCtx(run, job, test) {
  let mem = null, loaded = null;
  return {
    test, dims: (test && test.dims) || {}, cycles: run.vm.cycles, steps: run.vm.steps, finished: !!run.finished,
    get mem() { return mem || (mem = run.snapshot()); }, get loaded() { return loaded || (loaded = run.loaded); },
  };
}
function canned(run, job, test, what) {
  const fn = job && job.demo && job.demo[what];
  if (typeof fn !== 'function') return undefined;
  try { return fn(demoCtx(run, job, test)); } catch (e) { console.warn(`demo.${what} failed`, e); return undefined; }
}
/** One sample in the UI's form: { at, call, cycles, values: number[] } (a scalar measure becomes [v]). */
function sample(r, i) {
  const raw = r && (r.values ?? r.value ?? r.v);
  const values = Array.isArray(raw) ? raw.map((v) => (Number.isFinite(v) ? v : null)) : [Number.isFinite(raw) ? raw : null];
  return { at: r && typeof r.at === 'string' ? r.at : '', call: Number.isFinite(r && r.call) ? r.call : i + 1, cycles: Number.isFinite(r && r.cycles) ? r.cycles : null, values };
}
export function runCalls(run, job, test) { const c = pick(run, ['calls']) ?? canned(run, job, test, 'calls'); return c && typeof c === 'object' ? { ...c } : {}; }
export function runSamples(run, job, test) { const s = pick(run, ['samples']) ?? canned(run, job, test, 'samples'); return Array.isArray(s) ? s.map(sample) : []; }
export function runTable(run, job, test) { const t = pick(run, ['table']) ?? canned(run, job, test, 'table'); return Array.isArray(t) ? t : []; }
export function runStore(run, job, test) {
  if (!job || !job.store) return null;
  const s = pick(run, ['store']) ?? canned(run, job, test, 'store');
  return s && typeof s === 'object' && Array.isArray(s.layout) ? s : null;
}

/**
 * The three arguments of a view's data(test, mem, info) for the run in memory. Nothing a view does
 * with them can reach the machine: every one is a copy made for this call, and all but `mem` are
 * frozen (`mem` is the plain copy `check` gets).
 */
export function viewArgs(run, job, test, deckIndex) {
  const state = pick(run, ['ioState', 'nativeState']);
  const info = {
    loaded: readOnly(run.loaded), p: job.precision, dims: readOnly((test && test.dims) || {}),
    cycles: run.vm.cycles, steps: run.vm.steps, finished: !!run.finished, fault: run.fault ? readOnly(run.fault) : null,
    deck: Object.freeze({ name: test ? test.name : '', index: deckIndex }),
    calls: readOnly(runCalls(run, job, test)), samples: readOnly(runSamples(run, job, test)), table: readOnly(runTable(run, job, test)),
    state: readOnly(state && typeof state === 'object' ? state : {}),
    returned: readOnly(pick(run, ['returned']) || {}), published: readOnly(pick(run, ['published']) ?? null),
    store: readOnly(runStore(run, job, test)),
  };
  return [readOnly(test), run.snapshot(), Object.freeze(info)];
}

// ---------------------------------------------------------------- stated limits (INTERFACES §9.7)
/** The deck's stated cycle allowance (Track 10), or null. */
export function allowanceOf(job, deck) {
  if (deck && Number.isFinite(deck.allowance)) return deck.allowance;
  if (job && typeof job.allowance === 'function') { try { const a = job.allowance((deck && deck.dims) || {}, deck); return Number.isFinite(a) ? a : null; } catch { return null; } }
  return null;
}
/** The call quotas of a deck: { name: limit }. A deck's own `calls` replaces the job's. */
export function quotasOf(job, deck) {
  const q = (deck && deck.calls) || (job && job.limits && job.limits.calls) || null;
  return q && typeof q === 'object' ? Object.fromEntries(Object.entries(q).filter(([, v]) => Number.isFinite(v))) : {};
}
/** Does the job state limits that differ from deck to deck, or count steps or calls? Then each deck's line carries its figures. */
export function hasStatedLimits(job, decks) {
  const lim = (job && job.limits) || {};
  return !!(lim.stepsStated || lim.calls || (job && typeof job.allowance === 'function') || (decks || []).some((d) => d.cycleCap != null || d.allowance != null || d.calls));
}
/**
 * The limit rows of one deck: [{ id, label, used, limit, over, hard }]. `used` comes from the run
 * in memory (`live`: { cycles, steps, calls }) or from a deck result; null when neither has it.
 * A stated allowance is the limit that is shown; the cycle cap behind it (a guard, several times
 * larger) is then left out. `hard`: going over stops the machine.
 */
export function limitRows(job, deck, used = {}) {
  const lim = (job && job.limits) || {}, rows = [];
  const allow = allowanceOf(job, deck);
  const row = (id, label, u, limit, hard) => rows.push({ id, label, used: Number.isFinite(u) ? u : null, limit, over: Number.isFinite(u) && u > limit, hard });
  if (allow != null) row('cycles', 'Cycles', used.cycles, allow, false);
  else if (deck && deck.cycleCap != null) row('cycles', 'Cycles', used.cycles, deck.cycleCap, true);
  if (lim.stepsStated) {
    const cap = (deck && deck.stepCap) ?? lim.stepsPerTest;
    if (Number.isFinite(cap)) row('steps', 'Steps', used.steps, cap, true);
  }
  for (const [name, q] of Object.entries(quotasOf(job, deck))) row(`calls:${name}`, name, (used.calls || {})[name] ?? (used.calls ? 0 : null), q, true);
  return rows;
}
/** "69 032 of 53 529" */
export const rowText = (r) => `${r.used == null ? '—' : fmtInt(r.used)} of ${fmtInt(r.limit)}`;
/** What a finished deck used, for its line in the deck list. */
export const usedBy = (r) => (r ? { cycles: r.cycles, steps: r.steps, calls: r.calls || null } : {});

/**
 * Outcomes the new limits add to "why a deck failed" (HTML, or null when the old wording stands).
 * `inner(r)` gives the check's own reason for a result.
 */
export function limitReason(job, deck, r, inner) {
  if (!r) return null;
  if (r.fault && r.fault.kind === 'step-cap' && job.limits && job.limits.stepsStated) {
    const cap = (deck && deck.stepCap) ?? job.limits.stepsPerTest;
    return `it went over the step limit: at most ${fmtInt(cap)} steps on this deck`;
  }
  if (r.fault && r.fault.kind === 'call-quota') return esc(r.fault.message);
  if (r.overAllowance && !r.fault) {
    const allow = r.allowance ?? allowanceOf(job, deck);
    const passed = r.checkOk ?? (Number.isFinite(r.error) && r.error <= 1);
    const tail = passed ? `The answer itself passed${Number.isFinite(r.error) ? `: error ${fmtErr(r.error)} of the 1 allowed` : ''}`
      : `The answer did not pass either: ${inner({ ...r, overAllowance: false })}`;
    return `TIME ${fmtInt(r.cycles)} is over this deck's allowance of ${fmtInt(allow)} cycles. ${tail}`;
  }
  return null;
}

/** A hash of what a run was made of besides its sources: used to tell one program from another. */
export const identity = (sourcesHash, libVersions) => `${sourcesHash}:${JSON.stringify(libVersions || {})}`;
