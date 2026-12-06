// engine-adapter.js — the one place the UI reads the track platform's data (src/engine/API.md §10;
// INTERFACES §9.6–9.7). Everything here is read from the engine as documented there:
//   run.calls()                       { name: count } of invocations in this deck run        (§10.1)
//   run.store()                       the drum's telemetry, or null                          (§10.7)
//   run.viewData(k)                   a view's data, detached and checked                    (§10.6; src/ui/views.js)
//   deckAllowance(job, deck)          a deck's TIME allowance, or null                       (§10.8)
//   DeckResult.calls / .quotas        on a job with quotas                                   (§10.2)
//   DeckResult.allowance / .overAllowance, .stepCap, .cycleCap                               (§10.8, §10.9)
//   job.limits.calls, deck.calls      quotas; a deck overrides the job name by name          (§10.2)
//   job.limits.stepsStated / .cyclesStated, deck.stepCap / .cycleCap                         (§10.9)
//   fault kinds 'step-cap', 'cycle-cap', 'call-quota'
//
// It also gives the job screen the redesign's engine contracts (docs/redesign/INTERFACES.md §1, §2, §4).
import * as engine from '../engine/index.js';
import { fmtInt, fmtErr, esc } from './format.js';

const { deckAllowance } = engine;

// ---------------------------------------------------------------- telemetry
/** Calls made so far in the deck run, by name. */
export function runCalls(run) { return run && typeof run.calls === 'function' ? run.calls() : {}; }
/** The drum's telemetry for the run in memory (a detached copy), or null for a job without a store. */
export function runStore(run) { return run && typeof run.store === 'function' ? run.store() : null; }

// ---------------------------------------------------------------- stated limits (INTERFACES §9.7)
/** The deck's stated cycle allowance (API §10.8), or null. */
export function allowanceOf(job, deck) {
  try { return deckAllowance(job, deck); } catch { return null; }      // a bad allowance already stopped the session; never the screen
}
/** The call quotas of a deck: { name: limit }. A deck's own `calls` overrides the job's, name by name. */
export function quotasOf(job, deck) {
  const q = { ...((job && job.limits && job.limits.calls) || {}), ...((deck && deck.calls) || {}) };
  return Object.fromEntries(Object.entries(q).filter(([, v]) => Number.isInteger(v) && v >= 0));
}
const stepCapOf = (job, deck) => (deck && deck.stepCap) ?? (job.limits || {}).stepsPerTest ?? null;
const cycleCapOf = (job, deck) => (deck && deck.cycleCap) ?? (job.limits || {}).cyclesPerTest ?? null;
/** Does the job state limits deck by deck, or count steps or calls? Then each deck's line carries its figures. */
export function hasStatedLimits(job, decks) {
  const lim = (job && job.limits) || {};
  return !!(lim.stepsStated || lim.cyclesStated || lim.calls || (job && typeof job.allowance === 'function') || (decks || []).some((d) => d.cycleCap != null || d.allowance != null || d.calls));
}
/**
 * The limit rows of one deck: [{ id, label, used, limit, over, hard }]. `used` comes from the run
 * in memory (`live`: { cycles, steps, calls }) or from a deck result; null when neither has it.
 * A stated allowance is the limit that is shown; the runaway ceiling behind it (five allowances) is
 * a guard and is left out. `hard`: going over stops the machine.
 */
export function limitRows(job, deck, used = {}) {
  const lim = (job && job.limits) || {}, rows = [];
  const allow = allowanceOf(job, deck);
  const row = (id, label, u, limit, hard) => rows.push({ id, label, used: Number.isFinite(u) ? u : null, limit, over: Number.isFinite(u) && u > limit, hard });
  if (allow != null) row('cycles', 'Cycles', used.cycles, allow, false);
  else if (lim.cyclesStated || (deck && deck.cycleCap != null)) { const cap = cycleCapOf(job, deck); if (Number.isFinite(cap)) row('cycles', 'Cycles', used.cycles, cap, true); }
  if (lim.stepsStated) { const cap = stepCapOf(job, deck); if (Number.isFinite(cap)) row('steps', 'Steps', used.steps, cap, true); }
  for (const [name, q] of Object.entries(quotasOf(job, deck))) row(`calls:${name}`, name, (used.calls || {})[name] ?? (used.calls ? 0 : null), q, true);
  return rows;
}
/** "69 032 of 53 529" */
export const rowText = (r) => `${r.used == null ? '—' : fmtInt(r.used)} of ${fmtInt(r.limit)}`;
/** What a finished deck used, for its line in the deck list. */
export const usedBy = (r) => (r ? { cycles: r.cycles, steps: r.steps, calls: r.calls || null } : {});

/**
 * Outcomes the stated limits add to "why a deck failed" (HTML, or null when the old wording stands).
 * `inner(r)` gives the check's own reason for a result.
 */
export function limitReason(job, deck, r, inner) {
  if (!r) return null;
  if (r.fault && r.fault.kind === 'step-cap' && job.limits && job.limits.stepsStated) {
    return `it went over the step limit: at most ${fmtInt(r.stepCap ?? stepCapOf(job, deck))} steps on this deck`;
  }
  if (r.fault && r.fault.kind === 'call-quota') {
    const m = /^call quota: (\S+) may be called (\d+) times? on this deck/.exec(r.fault.message || '');
    return m ? `it called <code>${esc(m[1])}</code> more than the ${fmtInt(Number(m[2]))} ${m[2] === '1' ? 'time' : 'times'} this deck allows` : esc(r.fault.message);
  }
  if (r.fault && r.fault.kind === 'cycle-cap' && r.allowance != null && (!deck || deck.cycleCap == null)) {
    return `it was stopped at ${fmtInt(5 * r.allowance)} cycles, five times this deck's allowance of ${fmtInt(r.allowance)}`;
  }
  if (r.overAllowance && !r.fault) {
    if (r.driverFailure != null) return null;                       // the driver's own failure is the reason
    const passed = Number.isFinite(r.error) && r.error <= 1;
    // the engine's message leads with the TIME sentence (API §10.8); the check's own follows it
    const own = { ...r, overAllowance: false, message: String(r.message || '').replace(/^TIME \d+ is over this deck's allowance of \d+ cycles\.\s*/, '') };
    const tail = passed ? `The answer itself passed: error ${fmtErr(r.error)} of the 1 allowed` : `The answer did not pass either: ${inner(own)}`;
    return `it took ${fmtInt(r.cycles)} cycles, over this deck's allowance of ${fmtInt(r.allowance ?? allowanceOf(job, deck))}. ${tail}`;
  }
  return null;
}

/** A hash of what a run was made of besides its sources: used to tell one program from another. */
export const identity = (sourcesHash, libVersions) => `${sourcesHash}:${JSON.stringify(libVersions || {})}`;

// ---------------------------------------------------------------- Run (INTERFACES §1)
/** The Run controller of INTERFACES §1. */
export const startRun = (session, breakpoints) => session.startRun({ breakpoints });

// ---------------------------------------------------------------- access preview (INTERFACES §2)
const NO_ACCESS = Object.freeze({ scalarReads: [], scalarWrites: [], indexOnly: [], cellReads: [], cellWrites: [] });
/** What the next statement of `run` reads and writes, or the empty lists when nothing is next. */
export function accessesOf(run) {
  if (!run || run.finished || !run.vm.active) return NO_ACCESS;
  try { return run.accesses() || NO_ACCESS; } catch (e) { console.warn('accesses()', e); return NO_ACCESS; }
}

// ---------------------------------------------------------------- library listing (INTERFACES §4)
/** Everything callable in a job: { builtins, natives, routines }. `lib` is progress.libraryFor(job). */
export const listing = (job, lib, solved) => engine.libraryListing(job, { library: lib.map, info: lib.info, solved });
