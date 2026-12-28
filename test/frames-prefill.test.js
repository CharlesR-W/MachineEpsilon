// Program tiles' calls (adapter tilesOf / prefillArgs): an argument is filled in only when it is certain,
// otherwise the call shows a slot ‹name› that the step check refuses plainly. Every filled-in call is run
// through the engine itself, so its arguments must pass the engine's own check.
// Run alone: node --test test/frames-prefill.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/ui/frames-adapter.js';
import { PUBLISHED } from '../src/frames/jobs.js';
import { testRun, testsOf } from '../src/frames/judge.js';

const job = (id) => A.frameJob(id);
const callOf = (j, routine, name, saved = {}) => A.tilesOf(j, saved, routine).find((t) => t.name === name)?.call;
// The faults a call's arguments can give (lang.js bindArray, takesFault, checkWant): at the call's own step.
const LIMIT_KINDS = new Set(['registers', 'cycle-cap', 'step-cap', 'call-quota', 'cancelled']);

/**
 * Run the call as the first step of `routine` (the rest of the routine and the other routines as the
 * reference has them) on the job's first test: the engine's fault at that step, null when it bound, or
 * 'not reached' when the run never got to the step.
 */
function argumentFault(j, routine, call, saved) {
  const program = A.referenceOf(j);
  program[routine] = [{ kind: 'once', orders: [call] }, ...(program[routine] || [])];
  const run = testRun(j, program, testsOf(j)[0], { saved, jobs: A.jobs, trace: { max: 4000 } });
  run.finish();
  const f = run.fault, w = f?.where;
  if (f && w && w.routine === routine && w.block === 0 && w.step === 0 && !(f.trail || []).length && !LIMIT_KINDS.has(f.kind)) return f.detail;
  const reached = !!f || (run.trace?.records || []).some((r) => r && r.routine === routine && r.b === 0);
  return reached ? null : 'not reached';
}

const SAVED = {
  none: {},
  all: A.savedFrom(Object.fromEntries(PUBLISHED.map((e) => [e.id, A.referenceOf(job(e.id))]))),
};

test('every call a tile fills in completely passes the engine\'s argument check, in every routine of every published job', () => {
  // the check itself catches the reported fault, and passes a right call
  assert.match(argumentFault(job('standing-order'), 'lusolve', 'backsolve(A, p, b)', {}), /wants numbers for b, and p holds row markers/);
  assert.equal(argumentFault(job('refine'), 'refine', 'residual(A, b, x, r)', {}), null);
  const seen = new Set(), bad = [], unreached = [];
  let checked = 0, slotted = 0;
  for (const e of PUBLISHED) {
    const j = job(e.id);
    for (const r of A.routinesOf(j)) {
      for (const [which, saved] of Object.entries(SAVED)) {
        for (const t of A.tilesOf(j, saved, r.name)) {
          if (A.slotsIn(t.call).length) { slotted++; continue; }
          const key = `${j.id}|${r.name}|${t.call}|${t.from === 'yours'}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const f = argumentFault(j, r.name, t.call, saved);
          checked++;
          if (f === 'not reached') unreached.push(`${j.id} ${r.name}: ${t.call}`);
          else if (f) bad.push(`${j.id} ${r.name} (${which}): ${t.call} → ${f}`);
        }
      }
    }
  }
  console.log(`prefill: ${checked} calls with no slot run through the engine, ${slotted} with a slot; not reached: ${unreached.length}${unreached.length ? ` (${unreached.slice(0, 5).join('; ')})` : ''}`);
  assert.deepEqual(bad, []);
  assert.ok(checked > 20, `only ${checked} filled-in calls were checked`);
});

test('the reported cases: slots, never the wrong array', () => {
  const so = job('standing-order'), rf = job('refine');
  // STANDING ORDER, in lusolve: p holds row markers and never goes to backsolve's b
  assert.equal(callOf(so, 'lusolve', 'backsolve'), 'backsolve(A, ‹b›, x)');
  assert.equal(callOf(so, 'lufactor', 'backsolve'), 'backsolve(A, ‹b›, ‹x›)');
  // REFINE: residual(A, x, b, r) and lusolve(A, p, b, x) with b, x, r, d all columns of n: slots
  assert.equal(callOf(rf, 'refine', 'residual'), 'residual(‹A›, ‹x›, ‹b›, ‹r›)');
  assert.equal(callOf(rf, 'refine', 'lusolve'), 'lusolve(‹A›, p, ‹b›, ‹x›)');
  // lufactor overwrites its matrix, so never the job's A that must be kept: F, and p for the row markers
  assert.equal(callOf(rf, 'refine', 'lufactor'), 'lufactor(F, p)');
  for (const call of [callOf(so, 'lusolve', 'backsolve'), callOf(rf, 'refine', 'residual'), callOf(rf, 'refine', 'lusolve'), callOf(rf, 'refine', 'lufactor')]) {
    assert.ok(!/\bp\b/.test(call.replace(/lusolve\(‹A›, p|lufactor\(F, p/, '')), `p only where row markers go: ${call}`);
  }
  // with no routine named, the first routine's arrays (STANDING ORDER: lufactor)
  assert.equal(callOf(so, null, 'backsolve'), callOf(so, 'lufactor', 'backsolve'));
});

test('a hidden matrix only to a parameter declared hidden: SPAN\'s backsolve gets a slot, arnoldi gets A', () => {
  const span = job('span'), rt = A.routinesOf(span)[0].name;
  // backsolve reads U's entries, so A there faults at once; the tile leaves U open
  const run = testRun(span, { [rt]: [{ kind: 'once', orders: ['w = b', 'backsolve(A, b, w)'] }] }, testsOf(span)[0], { jobs: A.jobs });
  run.finish();
  assert.match(run.fault?.detail || '', /^U is hidden: its entries cannot be read/);
  assert.equal(callOf(span, rt, 'backsolve'), 'backsolve(‹U›, b, ‹x›)');
  for (const t of A.tilesOf(span, {}, rt)) assert.ok(!/[(,] ?A\b/.test(t.call), `SPAN: no tile hands over the hidden A: ${t.call}`);
  // arnoldi (earned in SPAN) declares A hidden: in ONE-WAY FLOW its tile is given the hidden A
  const flow = job('one-way-flow');
  assert.match(callOf(flow, A.routinesOf(flow)[0].name, 'arnoldi'), /^m = arnoldi\(A, /);
});

test('prefillArgs: kind, markers, role, sizes, one fit only, no name twice', () => {
  const M = (name, role, dims = ['n', 'n'], o = {}) => ({ name, kind: 'mat', role, dims, ...o });
  const V = (name, role, dims = ['n'], o = {}) => ({ name, kind: 'vec', role, dims, ...o });
  const N = (name, role) => ({ name, kind: 'num', role });
  // markers only to markers
  assert.deepEqual(A.prefillArgs([V('p', 'in', ['n'], { marks: true }), V('b', 'in')], [V('p', 'in', ['n'], { marks: true }), V('b', 'in')]), ['p', 'b']);
  // a written parameter never gets the routine's input
  assert.deepEqual(A.prefillArgs([M('A', 'inout')], [M('A', 'in'), M('F', 'scratch')]), ['F']);
  assert.deepEqual(A.prefillArgs([M('A', 'inout')], [M('A', 'in')]), [null]);
  // two fit: a slot
  assert.deepEqual(A.prefillArgs([V('b', 'in')], [V('b', 'in'), V('x', 'out')]), [null]);
  // sizes settle it: A is m by n, so x has n entries and b has m
  assert.deepEqual(A.prefillArgs([M('A', 'in', ['m', 'n']), V('x', 'in', ['n']), V('b', 'in', ['m'])], [M('G', 'in', ['r', 'c']), V('u', 'in', ['c']), V('w', 'in', ['r'])]), ['G', 'u', 'w']);
  // a square parameter wants a square array; fixed sizes must match
  assert.deepEqual(A.prefillArgs([M('A', 'in')], [M('B', 'in', ['m', 'n'])]), [null]);
  assert.deepEqual(A.prefillArgs([V('v', 'in', [2])], [V('w', 'in', ['n'])]), [null]);
  // a triangle or half-stored array only to the same kind of parameter; a hidden one only to a read parameter declared hidden
  assert.deepEqual(A.prefillArgs([M('U', 'in')], [M('A', 'in', ['n', 'n'], { mask: 'lower' })]), [null]);
  assert.deepEqual(A.prefillArgs([M('L', 'in', ['n', 'n'], { mask: 'lower' })], [M('A', 'in', ['n', 'n'], { mask: 'lower' })]), ['A']);
  assert.deepEqual(A.prefillArgs([M('B', 'inout')], [M('H', 'inout', ['n', 'n'], { hidden: true })]), [null]);
  assert.deepEqual(A.prefillArgs([M('U', 'in')], [M('A', 'in', ['n', 'n'], { hidden: true })]), [null]);
  assert.deepEqual(A.prefillArgs([M('B', 'in', ['n', 'n'], { hidden: true })], [M('A', 'in', ['n', 'n'], { hidden: true })]), ['A']);
  // numbers: an input from a number the routine is given, not from the one it must give
  assert.deepEqual(A.prefillArgs([N('a', 'in')], [N('x', 'out'), N('t', 'in')]), ['t']);
  // one name for two parameters: both left open
  assert.deepEqual(A.prefillArgs([V('x', 'in'), V('b', 'in')], [V('v', 'in')]), [null, null]);
});

test('slots: the step check refuses them with a plain sentence; a click fills one', () => {
  for (const text of ['backsolve(A, ‹b›, x)', 'residual(‹A›, ‹x›, ‹b›, ‹r›)', 'x = ‹b', 'lufactor(F, ‹p›)']) {
    const c = A.checkStep(text);
    assert.equal(c.ok, false, text);
    assert.equal(c.unfinished, false, text);
    assert.match(c.message, /^Fill in (‹\w+›|the empty place): pick a part or a name for it\.$/, text);
  }
  assert.equal(A.checkStep('backsolve(A, ‹b›, x)').message, 'Fill in ‹b›: pick a part or a name for it.');
  assert.equal(A.checkStep('backsolve(A, b, x)').ok, true);
  assert.deepEqual(A.slotsIn('f(‹A›, p, ‹b›)'), [{ start: 2, end: 5, name: 'A' }, { start: 10, end: 13, name: 'b' }]);
  // the slot the selection touches, else the first; the caret after the name put in
  assert.deepEqual(A.fillSlot('f(‹A›, p, ‹b›)', 10, 13, 'w'), ['f(‹A›, p, w)', 11]);
  assert.deepEqual(A.fillSlot('f(‹A›, p, ‹b›)', 15, 15, 'F'), ['f(F, p, ‹b›)', 3]);
  assert.deepEqual(A.fillSlot('f(‹A›, p, ‹b›)', 0, 0, 'A.below'), ['f(A.below, p, ‹b›)', 9]);
  // a sign or a new name goes in at the caret as before; no slot, nothing to fill
  assert.equal(A.fillSlot('f(‹A›, p)', 2, 5, '+'), null);
  assert.equal(A.fillSlot('f(‹A›, p)', 2, 5, 't ='), null);
  assert.equal(A.fillSlot('f(A, p)', 2, 3, 'B'), null);
  assert.deepEqual(A.slotNear('f(‹A›, p, ‹b›)', 6), [10, 13]);
  assert.deepEqual(A.slotNear('f(‹A›, p, ‹b›)', 14), [2, 5]);
  assert.equal(A.slotNear('f(A)', 0), null);
});
