// The Frames judge (src/frames/judge.js, DESIGN §6): three game jobs judged with their own tests,
// drivers, checkers and limits; the old supplied programs through the adapter; one test for each
// kind of broken limit. Fixtures: test/fixtures/frames-proofs.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeJob, judgeJobAsync, testRun, testsOf, memOf } from '../src/frames/judge.js';
import { JOBS, jobById, judge } from '../src/frames/jobs.js';
import { once, repeat, V } from '../src/frames/kit.js';
import { plateOf, operatorOf } from '../src/jobs/ch08-subspaces.js';
import {
  turnJob, turnProgram, nearOneJob, nearOneProgram,
  claimedJob, bestJob, twiceJob, lengthJob, lengthProgram,
} from './fixtures/frames-proofs.js';

const jobs = [...JOBS];
// STANDING ORDER is the chapter job itself (lufactor and lusolve, p a column of row markers)
const standingOrderJob = jobById('standing-order'), standingOrderProgram = standingOrderJob.reference;
const worst = (v) => Math.max(...v.tests.map((t) => t.error));

// ---------- the three proofs ----------
test('STANDING ORDER: the game driver, checker and 1,800-cycle cap, on a Frames program', () => {
  const v = judgeJob(standingOrderJob, standingOrderProgram, { jobs });
  assert.equal(v.ok, true, v.message);
  assert.equal(v.tests.length, 6);
  for (const t of v.tests) { assert.equal(t.cap, 1800); assert.ok(t.time <= 1800, `${t.name}: ${t.time}`); assert.equal(t.result.length, 8); }
  const n7 = v.tests.find((t) => t.name === 'random, n = 7');
  assert.equal(n7.time, 1199);
  assert.ok(worst(v) < 0.25, `worst error ${worst(v)}`);
  assert.equal(v.size, 11);
  assert.equal(v.message, 'Passed every test: 3212 cycles in all, 11 steps.');
});

test('TURN: named driver calls, outs to memory, the game checker on c and s', () => {
  const v = judgeJob(turnJob, turnProgram, { jobs });
  assert.equal(v.ok, true, v.message);
  assert.equal(v.tests.length, 14);
  for (const t of v.tests) assert.equal(t.cap, 1000);
  assert.equal(Math.max(...v.tests.map((t) => t.time)), 173); // n = 12, k = 11
  assert.ok(worst(v) < 0.08, `worst error ${worst(v)}`);
  assert.equal(v.time, 968);
});

test('NEAR ONE: the table driver, rows, per-value caps and disabled division', () => {
  const v = judgeJob(nearOneJob, nearOneProgram, { jobs });
  assert.equal(v.ok, true, v.message);
  assert.deepEqual(v.tests.map((t) => t.time), [6, 6, 6, 6, 6606]);
  const every = v.tests.at(-1);
  assert.equal(every.table.total, 1101);
  assert.equal(every.cap, 22020);
  assert.ok(every.error < 0.19 && every.error > 0.18, `${every.error}`);
  assert.equal(v.size, 2);
});

// ---------- the adapter on the game's own supplied programs ----------
test('the plate operator of CLAIMED AND TRUE: u = A·f, 1,296 cycles', () => {
  const t0 = testsOf(claimedJob)[0];
  const run = testRun(claimedJob, { settle: [once('apply(f, u)')] }, t0, { jobs });
  run.finish();
  assert.equal(run.status, 'done');
  assert.equal(run.verdict().time, 1296);
  const mem = memOf(run.state), want = plateOf(t0).apply(mem.f);
  mem.u.forEach((x, i) => assert.ok(Math.abs(x - want[i]) <= 1e-6 * (1 + Math.abs(want[i])), `u[${i}] ${x} against ${want[i]}`));
});

test('the sealed apply of BEST IN SPAN: w = A·b, 27 cycles, x and y must differ', () => {
  const t0 = testsOf(bestJob)[0];
  const run = testRun(bestJob, { best: [once('apply(b, w)')] }, t0, { jobs });
  run.finish();
  assert.equal(run.verdict().time, 27);
  const mem = memOf(run.state), A = operatorOf(t0).A;
  assert.deepEqual(mem.w, A.map((row) => row.reduce((s, a, j) => s + a * mem.b[j], 0)));
  const bad = judgeJob(bestJob, { best: [once('apply(b, b)')] }, { jobs }).tests[0];
  assert.equal(bad.broken, 'fault');
  assert.equal(bad.message, 'Step 1 of block 1: inside apply: x and y must be different vectors');
  assert.equal(bad.fault.gameKind, 'native');
});

// ---------- deliberate violations ----------
test('per-test cycle caps (CLAIMED AND TRUE): 450 applies against caps of 190,000 to 1,500,000', () => {
  const v = judgeJob(claimedJob, { settle: [repeat(450, 'apply(f, u)')] }, { jobs });
  assert.deepEqual(v.tests.map((t) => t.cap), [190000, 520000, 690000, 1500000, 1180000]);
  assert.deepEqual(v.tests.map((t) => t.broken), ['cycle-cap', 'cycle-cap', 'error', 'error', 'error']);
  const [a, b, c] = v.tests;
  assert.equal(a.message, 'Step 1 of the repeat block, on pass 147: inside apply: over the limit of 190000 cycles for one test');
  assert.equal(a.time, 146 * 1296);
  assert.equal(a.calls.apply, 147);
  assert.equal(b.message, 'Step 1 of the repeat block, on pass 402: inside apply: over the limit of 520000 cycles for one test');
  assert.equal(c.time, 450 * 1296);
  assert.deepEqual(v.broken, ['cycle-cap', 'error']);
  assert.equal(v.ok, false);
});

test('a call quota (BEST IN SPAN, apply 3 times): the 4th call from the program', () => {
  const t = judgeJob(bestJob, { best: [repeat(4, 'apply(b, w)')] }, { jobs }).tests[0];
  assert.equal(t.broken, 'call-quota');
  assert.equal(t.message, 'Step 1 of the repeat block, on pass 4: at most 3 products with A (calls of apply) are allowed in one test, and this is number 4');
  assert.deepEqual(t.quotas, { apply: 3 });
  assert.equal(t.calls.apply, 3);
  assert.equal(t.time, 81);
});

test('a call quota counts the calls a tile makes', () => {
  const t = judgeJob(bestJob, { best: [once('apply(b, w)', 'apply(b, w)', 'twice(v, w)')] }, { jobs: [...JOBS, twiceJob] }).tests[0];
  assert.equal(t.broken, 'call-quota');
  assert.equal(t.message, 'Step 3 of block 1: inside twice (step 2 of block 1): at most 3 products with A (calls of apply) are allowed in one test, and this is number 4');
  assert.deepEqual(t.fault.trail, ['twice']);
  assert.equal(t.calls.apply, 3);
});

test('an allowance (TURN, 30 cycles): over it fails; over five times it stops', () => {
  const v = judgeJob({ ...turnJob, allowance: () => 30 }, turnProgram, { jobs });
  const by = Object.fromEntries(v.tests.map((t) => [t.name, t]));
  assert.equal(by['y[k] is already 0'].ok, true);
  assert.equal(by['y[k] is already 0'].allowance, 30);
  const over = by['x[0] = 3, y[0] = 4'];
  assert.equal(over.broken, 'allowance');
  assert.match(over.message, /^65 cycles, over this test's allowance of 30\. /);
  const stopped = by['n = 12, k = 11'];
  assert.equal(stopped.cap, 150);
  assert.equal(stopped.broken, 'cycle-cap');
  assert.match(stopped.message, /over the limit of 150 cycles for one test, five times this test's allowance of 30$/);
  assert.deepEqual(v.broken, ['allowance', 'cycle-cap']);
});

test('size (STANDING ORDER with at most 5 steps)', () => {
  const v = judgeJob({ ...standingOrderJob, limits: { ...standingOrderJob.limits, size: 5 } }, standingOrderProgram, { jobs });
  assert.equal(v.ok, false);
  assert.ok(v.tests.every((t) => t.ok));
  assert.deepEqual(v.broken, ['size']);
  assert.equal(v.message, 'The program has 11 steps, and this job allows at most 5.');
});

test('time (NEAR ONE with at most 1,000 cycles in all)', () => {
  const v = judgeJob({ ...nearOneJob, limits: { ...nearOneJob.limits, cycles: 1000 } }, nearOneProgram, { jobs });
  assert.deepEqual(v.broken, ['time']);
  assert.equal(v.message, 'The tests took 6630 cycles in all, and this job allows at most 1000.');
});

test('steps: the game step cap, and the driver failing a value', () => {
  const three = { near: [once('t = 1 - a', 'u = t * t', 'x = 1 + t + u')] };
  const capped = { ...nearOneJob, tests: () => [{ ...testsOf(nearOneJob)[0], stepCap: 2 }] };
  const t = judgeJob(capped, three, { jobs }).tests[0];
  assert.equal(t.broken, 'step-cap');
  assert.equal(t.message, 'Over the step limit for this job: at most 2 steps on this test');
  const one = { ...nearOneJob, tests: () => [{ ...testsOf(nearOneJob)[0], stepCap: 1 }] };
  assert.equal(judgeJob(one, three, { jobs }).tests[0].message, 'Over the step limit for this job: at most 1 step on this test');
  const slow = { near: [once('t = 1 - a'), repeat(30, 't = t * 1'), once('x = 1 + t')] };
  const v = judgeJob(nearOneJob, slow, { jobs });
  assert.equal(v.tests[0].broken, 'cycle-cap');
  assert.equal(v.tests[0].message, 'In near, step 1 of the repeat block, on pass 20: over the limit of 20 cycles for one test');
  assert.equal(v.tests[4].broken, 'error');
  assert.equal(v.tests[4].message, 'Value 0.9 took 32 cycles; at most 20 are allowed');
});

test('disabled / and sqrt (LENGTH): a fault naming the step; the Frames length job still passes', () => {
  const v = judgeJob(lengthJob, lengthProgram, { jobs });
  const t = v.tests[0];
  assert.equal(t.broken, 'disabled');
  assert.equal(t.message, 'Step 3 of block 1: sqrt is switched off in this job');
  assert.deepEqual(t.fault.where, { routine: 'norm', block: 0, step: 2, position: t.fault.where.position });
  assert.equal(v.tests.find((x) => x.name === 'zero vector').ok, true); // stops before step 3
  const div = judgeJob(nearOneJob, { near: [once('x = 1 / a')] }, { jobs }).tests[0];
  assert.equal(div.message, 'In near, step 1 of block 1: division is switched off in this job');
  const frames = judge(jobById('length'), lengthProgram);
  assert.equal(frames.ok, true, frames.message);
});

test("registers: the job's out numbers are the result and do not count", () => {
  const job = { ...jobById('length'), limits: { registers: 0 } };
  const v = judgeJob(job, job.reference, { jobs }); // it names only s
  assert.equal(v.ok, true, v.message);
  const t = v.tests[0];
  assert.ok(Array.isArray(t.result) && t.result.length === 1 && typeof t.result[0] === 'number');
  const r = judgeJob(job, [once("t = v' * v", 's = sqrt(t)')], { jobs }).tests[0];
  assert.equal(r.broken, 'registers');
  assert.match(r.message, /^Step 1 of block 1: not enough registers: t would be one more number, and this job's machine has 0 registers beyond its memory\. Reuse/);
});

test('strict: a loop the job does not offer is refused before the test runs', () => {
  const v = judgeJob({ ...turnJob, strict: true, loops: ['once'] }, turnProgram, { jobs });
  assert.ok(v.tests.every((t) => t.broken === 'not-offered' && t.time === 0));
  assert.equal(v.tests[0].message, 'In rotate, block 1 is a loop over the entries of x, which this job does not offer.');
  const d = judgeJob({ ...nearOneJob, strict: true }, { near: [once('x = 1 / a')] }, { jobs }).tests[0];
  assert.equal(d.broken, 'disabled');
  assert.match(d.message, /^Step 1 of the steps outside a loop uses division, which is switched off in this job\.$/);
});

test('judgeJobAsync: the same verdict in slices; a cancel stops the test running', async () => {
  const sync = judgeJob(turnJob, turnProgram, { jobs });
  const slices = await judgeJobAsync(turnJob, turnProgram, { jobs, sliceMs: 1 });
  assert.deepEqual(slices.tests.map((t) => [t.time, t.error]), sync.tests.map((t) => [t.time, t.error]));
  assert.equal(slices.message, sync.message);
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 0);
  const v = await judgeJobAsync(claimedJob, { settle: [repeat(450, 'apply(f, u)')] }, { jobs, signal: ac.signal, sliceMs: 0 });
  assert.equal(v.cancelled, true);
  assert.equal(v.ok, false);
  assert.equal(v.tests.length, 1);
  assert.equal(v.tests[0].broken, 'cancelled');
  assert.equal(v.tests[0].message, 'The run was stopped');
  assert.ok(v.broken.includes('cancelled'));
});

test('judgeJobAsync: between(i, verdict) is awaited between tests, and a signal set there stops the next', async () => {
  const n = testsOf(turnJob).length, seen = [];
  assert.ok(n >= 2);
  const v = await judgeJobAsync(turnJob, turnProgram, { jobs, between: async (i, t) => { seen.push([i, typeof t.time]); await new Promise((res) => setTimeout(res, 2)); } });
  assert.deepEqual(seen, Array.from({ length: n - 1 }, (_, i) => [i, 'number']));
  assert.equal(v.tests.length, n);
  const ac = new AbortController();
  const w = await judgeJobAsync(turnJob, turnProgram, { jobs, signal: ac.signal, between: async () => { ac.abort(); } });
  assert.deepEqual([w.cancelled, w.tests.length], [true, 1]);
});

// ---------- driver calls as steps; a check's answer ----------
/** A job in the game's form whose driver calls `calls` in turn; the routine empty does nothing, the supplied poke costs 5. */
function callerJob(calls, { stepCap = null, check = () => true } = {}) {
  return {
    id: 'caller-proof', chapter: 0, title: 'CALLER', P: 7, params: [V('b')],
    routines: [{ name: 'empty', params: [V('b')], returns: [] }],
    natives: { poke: { params: [V('b')], returns: [], native: () => 5 } },
    limits: { stepsPerTest: 1000, stepsStated: true },
    tests: () => [{ name: 'one', dims: { n: 2 }, inputs: { b: [1, 2] }, ...(stepCap === null ? {} : { stepCap }) }],
    *driver(ctx) { for (const name of calls) yield* ctx.call(name); },
    check,
  };
}
const caller = (calls, opts) => { const job = callerJob(calls, opts); return judgeJob(job, { empty: [] }, { jobs: [job] }).tests[0]; };

test("a driver's call is a step, charged before the routine starts (old runner: steps += 1, caps, invoke)", () => {
  const three = caller(['empty', 'empty', 'empty']);
  assert.equal(three.ok, true, three.message);
  assert.equal(three.steps, 3);
  assert.equal(caller(['empty', 'empty', 'empty'], { stepCap: 3 }).ok, true);
  const over = caller(['empty', 'empty', 'empty'], { stepCap: 2 });
  assert.equal(over.broken, 'step-cap');
  assert.equal(over.message, 'Over the step limit for this job: at most 2 steps on this test');
  // a supplied program called by the driver: one step; over the cap, it never runs
  const poke = caller(['poke']);
  assert.deepEqual([poke.ok, poke.steps, poke.time], [true, 1, 5]);
  const stopped = caller(['poke', 'poke'], { stepCap: 1 });
  assert.deepEqual([stopped.broken, stopped.steps, stopped.time], ['step-cap', 2, 5]);
  // without a driver, the run of the main routine is the call of the old default driver: one step
  const plain = judgeJob(nearOneJob, nearOneProgram, { jobs }).tests[0];
  assert.equal(plain.steps, 3); // NEAR ONE's table driver: one call and two steps for the one value
});

test("a check's malformed answer is not judged; true, false, ok, error (also Infinity) and quantity / tolerance are", () => {
  const UNJUDGED = "This test could not be judged: the job's check went wrong.";
  for (const [answer, why] of [
    [{}, /none of ok, error, or quantity with tolerance/], [[], /an array/], [Promise.resolve(true), /a Promise/],
    [{ erorr: 0 }, /\(it has erorr\)/], [{ ok: 'yes' }, /ok is yes/], [{ quantity: 0.1 }, /quantity is given without tolerance/],
    [{ error: NaN }, /error is NaN/], [{ quantity: 1, tolerance: -1 }, /tolerance is -1/], [undefined, /returned nothing/], [1, /returned number 1/],
  ]) {
    const t = caller(['empty'], { check: () => answer });
    assert.equal(t.ok, false, JSON.stringify(answer));
    assert.equal(t.error, Infinity);
    assert.equal(t.message, UNJUDGED);
    assert.match(t.checkError, /^invalid check verdict: /);
    assert.match(t.checkError, why);
  }
  for (const [answer, ok, error] of [
    [true, true, 0], [false, false, Infinity], [{ ok: true, label: 'x' }, true, 0], [{ error: 0.5 }, true, 0.5],
    [{ error: Infinity, message: 'no answer' }, false, Infinity], [{ quantity: 1, tolerance: 4 }, true, 0.25], [{ quantity: 3, tolerance: 1 }, false, 3],
  ]) {
    const t = caller(['empty'], { check: () => answer });
    assert.deepEqual([t.ok, t.error, t.checkError], [ok, error, undefined], JSON.stringify(answer));
  }
});
