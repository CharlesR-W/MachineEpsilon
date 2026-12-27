// Tables (engine/tables): chapter 12's table jobs judged by the game's table driver and check, with the full
// decks, the per-value allowances, the switched-off operations (/ and sqrt in 12.1 to 12.3) and TAKINGS's
// per-test caps. Each misuse has its own test, checking the fault's kind and message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS } from '../src/frames/jobs.js';
import { judgeJob, testsOf } from '../src/frames/judge.js';
import { once, repeat } from '../src/frames/kit.js';

const byId = (id) => JOBS.find((j) => j.id === id);
/** The job with only the named test. */
const only = (job, name) => ({ ...job, tests: () => testsOf(job).filter((t) => t.name === name) });
/** The first test that does not pass: its kind of fault (or null) and the job's message. */
const firstBad = (v) => { const t = v.tests.find((x) => !x.ok); assert.ok(t, 'a test fails'); return { name: t.name, kind: t.fault?.kind ?? null, message: v.message, t }; };

// ---------- decks ----------
test('table jobs: the game\'s full decks, and caps of values × the per-value allowance', () => {
  const want = {
    'near-one': [1105, 20], 'no-divider': [9007, 30], root: [2339, 1000], growth: [3094, 250],
    'ten-to-the-k': [3346, 300], angle: [3453, 200], 'even-error': [27575, 7],
  };
  for (const [id, [values, per]] of Object.entries(want)) {
    const tests = testsOf(byId(id));
    assert.equal(tests.reduce((s, t) => s + t.values.length, 0), values, `${id} values`);
    for (const t of tests) assert.equal(t.cycleCap, per * t.values.length, `${id} ${t.name}`);
    assert.ok(byId(id).driver && byId(id).check, `${id} has the game's driver and check`);
  }
});

// ---------- switched-off operations ----------
test('NEAR ONE, NO DIVIDER and ROOT switch off / and sqrt', () => {
  for (const id of ['near-one', 'no-divider', 'root']) assert.deepEqual(byId(id).disabled, ['/', 'sqrt'], id);
});

test('a typed / is a fault: division is switched off', () => {
  const r = firstBad(judgeJob(byId('near-one'), [once('x = 1 / a')], { jobs: JOBS }));
  assert.equal(r.kind, 'disabled');
  assert.equal(r.message, 'On the test "a = 1": In near, step 1 of block 1: division is switched off in this job');
});

test('/= is a fault: division is switched off', () => {
  const r = firstBad(judgeJob(byId('near-one'), [once('x = 1', 'x /= a')], { jobs: JOBS }));
  assert.equal(r.kind, 'disabled');
  assert.equal(r.message, 'On the test "a = 1": In near, step 2 of block 1: division is switched off in this job');
});

test('a tile that divides, called from the job, is a fault inside the tile', () => {
  const saved = { 'near-one': { accepted: [once('x = 1 / a')] } };
  const r = firstBad(judgeJob(byId('no-divider'), [once('x = near(a)')], { jobs: JOBS, saved }));
  assert.equal(r.kind, 'disabled');
  assert.deepEqual(r.t.fault.trail, ['near']);
  assert.equal(r.message, 'On the test "a = 1": In recip, step 1 of block 1: inside near (step 1 of block 1): division is switched off in this job');
});

test('sqrt is a fault in ROOT: sqrt is switched off', () => {
  const r = firstBad(judgeJob(byId('root'), [once('r = sqrt(a)')], { jobs: JOBS }));
  assert.equal(r.kind, 'disabled');
  assert.equal(r.message, 'On the test "a = 2": In root, step 1 of block 1: sqrt is switched off in this job');
});

// ---------- verdicts ----------
test('a table that is not accurate enough names its worst value and by how much', () => {
  const v = judgeJob(only(byId('near-one'), 'every a'), [once('x = 2 - a')], { jobs: JOBS });
  assert.equal(v.ok, false);
  assert.equal(v.tests[0].table.total, 1101);
  assert.equal(v.message, 'On the test "every a": Worst at a = 0.9006: x = 1.099, 1/a = 1.11. 3.4× the tolerance');
});

test('a value over its allowance fails the table and is named, though the deck is under its cap', () => {
  const near = byId('near-one');
  const v = judgeJob(only(near, 'every a'), [...near.reference, repeat(20, 'stop if a < 1.05', 'x = x')], { jobs: JOBS });
  const t = v.tests[0];
  assert.ok(t.time < t.cap, 'the deck as a whole is under its cap');
  assert.deepEqual(v.broken, ['error']);
  assert.equal(v.message, 'On the test "every a": value 1.05 took 26 cycles; at most 20 are allowed');
});

test('a single value over its allowance is stopped by the cap', () => {
  const r = firstBad(judgeJob(byId('even-error'), byId('even-error').solutions.fourTerms.sheet, { jobs: JOBS }));
  assert.equal(r.kind, 'cycle-cap');
  assert.equal(r.message, 'On the test "x = 0.1": In main, step 2 of block 1: over the limit of 7 cycles for one test');
});

// ---------- TAKINGS ----------
test('TAKINGS: each test is capped at floor(3.6 n) + 4 cycles', () => {
  for (const t of testsOf(byId('takings'))) assert.equal(t.cycleCap, Math.floor(3.6 * t.dims.n) + 4, t.name);
});

test('TAKINGS: compensated summation is stopped by the cap; the reference passes', () => {
  const tk = byId('takings');
  const r = firstBad(judgeJob(only(tk, 'steady takings'), tk.solutions.compensated.sheet, { jobs: JOBS }));
  assert.equal(r.kind, 'cycle-cap');
  assert.equal(r.message, 'On the test "steady takings": Step 3 of the loop over the entries of v, at entry 923: over the limit of 3690 cycles for one test');
  assert.equal(judgeJob(only(tk, 'steady takings'), tk.reference, { jobs: JOBS }).ok, true);
});
