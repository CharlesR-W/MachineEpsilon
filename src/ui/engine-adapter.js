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
// It also bridges the redesign's engine contracts (docs/redesign/INTERFACES.md §1, §2, §4) while
// step A is landing: each function uses the engine's own implementation when it exists and a
// small stand-in otherwise. Step F deletes the stand-ins.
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
const posKey = (pos) => (pos ? `${pos.routine}:${pos.line}` : null);
const now = () => performance.now();

/** session.startRun({ breakpoints }), or the stand-in below while the engine has none. */
export function startRun(session, breakpoints) {
  return typeof session.startRun === 'function' ? session.startRun({ breakpoints }) : new RunStandIn(session, breakpoints);
}

/** The aggregate of finished tests, as the engine's Verify gives it. */
function aggregate(session, decks) {
  const limits = session.job.limits || {};
  const sorted = [...decks].sort((a, b) => a.index - b.index);
  const time = sorted.reduce((s, d) => s + d.cycles, 0);
  const error = sorted.length ? Math.max(...sorted.map((d) => d.error)) : Infinity;
  const failures = [];
  for (const d of sorted) if (!d.ok) failures.push(`deck '${d.name}': ${d.fault ? `fault: ${d.fault.message}` : d.message || 'not accepted'}`);
  if (limits.cycles != null && time > limits.cycles) failures.push(`TIME ${time} is over the limit of ${limits.cycles}`);
  if (limits.size != null && session.size > limits.size) failures.push(`SIZE ${session.size} is over the limit of ${limits.size}`);
  return {
    passed: failures.length === 0, errors: [], time, size: session.size, error, decks: sorted, failures,
    limits: { cycles: limits.cycles ?? null, size: limits.size ?? null, cyclesPerTest: limits.cyclesPerTest ?? null },
    libraryUsed: session.libraryUsed, complete: sorted.length === session.decks.length,
  };
}

/** The Run controller of INTERFACES §1, built on DeckRun. Same members and statuses. */
class RunStandIn {
  constructor(session, breakpoints) {
    if (!session.ok) throw new Error('cannot run: the program has errors');
    this.session = session; this.bps = breakpoints || new Set();
    this.status = 'running'; this.current = null; this.decks = []; this.result = null;
    this.i = 0; this.pass = null; this.last = null;
  }
  advance(ms = 8) {
    if (this.status !== 'running') return this.status;
    const deadline = ms === Infinity ? Infinity : now() + ms, n = this.session.decks.length;
    for (;;) {
      if (!this.current) {
        if (this.i >= n) return this.final(this.result = aggregate(this.session, this.decks), true);
        this.current = this.session.startDeck(this.i, { tracing: false });
        this.pass = null;
        // a new test already stands before its first statement, where DeckRun.run does not check breakpoints
        const k0 = this.current.vm.active ? posKey(this.current.vm.position()) : null;
        if (k0 && this.bps.has(k0)) { this.pass = k0; this.current.setTracing(true); this.status = 'breakpoint'; return this.status; }
      }
      const run = this.current;
      if (!run.finished) {
        run.run({ ms: deadline === Infinity ? Infinity : Math.max(0, deadline - now()), breakpoints: this.bps.size ? this.bps : null });
        if (run.ran > 0) this.pass = null;
        if (!run.finished) {
          const k = posKey(run.vm.active ? run.vm.position() : null);
          if (k && this.bps.has(k) && k !== this.pass) { run.setTracing(true); this.status = 'breakpoint'; return this.status; }
          if (now() >= deadline) return this.status;
          continue;
        }
      }
      this.decks.push(run.result);
      if (run.fault || !run.result.ok) {
        run.setTracing(true);
        this.result = aggregate(this.session, this.decks);
        this.result.passed = false;
        this.status = run.fault ? 'fault' : 'rejected';
        return this.status;
      }
      this.last = run; this.current = null; this.i++;
      if (this.i < n && now() >= deadline) return this.status;
    }
  }
  final(result) {
    this.current = this.last;
    if (this.current) this.current.setTracing(true);
    this.status = result.passed ? 'accepted' : 'over-limit';
    return this.status;
  }
  continue() {
    if (this.status !== 'breakpoint') return this.status;
    if (this.current.tampered) { this.decks = []; this.i = 0; this.current = null; this.last = null; }
    else { this.current.setTracing(false); this.pass = this.current.finished ? null : posKey(this.current.vm.position()); }
    this.status = 'running';
    return this.status;
  }
  stop() { if (this.status === 'running' || this.status === 'breakpoint') { this.status = 'stopped'; this.current = null; } }
}

// ---------------------------------------------------------------- access preview (INTERFACES §2)
const NO_ACCESS = Object.freeze({ scalarReads: [], scalarWrites: [], indexOnly: [], cellReads: [], cellWrites: [] });
/** What the next statement of `run` reads and writes, or the empty lists (no preview in this engine, or nothing next). */
export function accessesOf(run) {
  if (!run || run.finished || typeof run.accesses !== 'function') return NO_ACCESS;
  try { return run.accesses() || NO_ACCESS; } catch (e) { console.warn('accesses()', e); return NO_ACCESS; }
}

// ---------------------------------------------------------------- library listing (INTERFACES §4)
// stand-in descriptions until the engine's listing exists
const BUILTIN_STANDIN = {
  sqrt: ['sqrt(x)', 'Square root, rounded to p digits.'], abs: ['abs(x)', 'Size of x.'], sign: ['sign(x)', '−1, 0 or 1.'],
  max: ['max(a, b)', 'The larger of two numbers.'], min: ['min(a, b)', 'The smaller of two numbers.'],
  len: ['len(v)', 'Number of entries of v; len(A) is the number of rows.'], dot: ['dot(x, y)', 'x[0]·y[0] + x[1]·y[1] + …, rounded after each step.'],
};
/** Everything callable in a job: { builtins, natives, routines } as INTERFACES §4 describes. */
export function listing(job, lib, solved) {
  if (typeof engine.libraryListing === 'function') return engine.libraryListing(job, { library: lib.map, info: lib.info, solved });
  const off = new Set(job.disabled || []);
  const builtins = Object.keys(engine.BUILTINS).filter((n) => !off.has(n)).map((n) => {
    const [signature, description] = BUILTIN_STANDIN[n] || [`${n}(…)`, ''];
    return { name: n, signature, description, cost: null };
  });
  const natives = Object.entries(job.natives || {}).map(([name, nat]) => ({
    name, signature: `${name}(${(nat.params || []).map((p) => p.name).join(', ')})`, description: nat.description || '',
    cost: nat.costText || (typeof nat.cost === 'number' ? `${nat.cost} cycles` : typeof nat.cost === 'function' ? 'varies by call' : '0 cycles'),
  }));
  const routines = lib.info.filter((i) => i.available && (job.library || []).includes(i.name)).map((i) => {
    let signature = `def ${i.name}(…):`;
    try { signature = engine.signature(i.owner, i.name).def; } catch { /* keep the bare name */ }
    const brief = i.owner && i.owner.brief;
    const open = i.from === 'player' || solved.has(i.owner && i.owner.id);
    return { name: i.name, signature, description: brief && typeof brief.summary === 'string' ? brief.summary : '', cost: null,
      owner: i.owner ? i.owner.id : null, from: i.from, source: open && lib.map[i.name] ? lib.map[i.name].source : null };
  });
  return { builtins, natives, routines };
}
