// Job faults found by the adversarial review (wave 6b): SPAN's check against what GMRES relies on, wide
// switched off where it gives a lost-digits lesson away, SHORT MEMORY's registers, and the "/" of GROWTH and
// TEN TO THE K.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeJob, testRun, testsOf } from '../src/frames/judge.js';
import { offeredOf } from '../src/frames/tiles.js';
import { JOBS, jobById } from '../src/frames/jobs.js';

const failed = (v) => v.tests.filter((t) => !t.ok).map((t) => `${t.name}: ${t.message}`);
/** ONE-WAY FLOW's reference (GMRES from arnoldi, hessenbergQR, backsolve) with sheet as SPAN's arnoldi. */
const flowWith = (sheet) => judgeJob(jobById('one-way-flow'), jobById('one-way-flow').reference, { jobs: JOBS, saved: { span: { accepted: sheet } } });

test('SPAN: every program it passes, used as arnoldi, lets ONE-WAY FLOW\'s GMRES pass', () => {
  const span = jobById('span');
  const passing = [['reference', span.reference], ...Object.entries(span.solutions).filter(([, s]) => s.expect === 'pass').map(([n, s]) => [n, s.sheet])];
  assert.ok(passing.length >= 2);
  for (const [name, sheet] of passing) {
    const own = judgeJob(span, sheet, { jobs: JOBS });
    assert.ok(own.ok, `${name} on SPAN: ${failed(own).join('; ')}`);
    const v = flowWith(sheet);
    assert.ok(v.ok, `${name} as arnoldi: ${failed(v).join('; ')}`);
  }
});

test('SPAN: Q and H right but for a sign are refused with a reason, and would break GMRES', () => {
  const span = jobById('span'), { minusBelow, fromMinusB } = span.solutions;
  // H stores -s below the diagonal: A·Q = Q·H fails with H as stored
  const below = judgeJob(span, minusBelow.sheet, { jobs: JOBS });
  assert.equal(below.ok, false);
  assert.equal(below.tests[0].name, 'three stations');
  assert.match(below.tests[0].message, /^H against A·Q, worst at column 1\. The entry just below the diagonal must be s itself, where the next column of Q is w \/ s, not −s: A·Q = Q·H must hold with the signs as stored\. /);
  // started from -b: Q's first column is -b/|b|, which the game's check (an angle) cannot see
  const start = judgeJob(span, fromMinusB.sheet, { jobs: JOBS });
  assert.equal(start.ok, false);
  assert.ok(start.tests.every((t) => !t.ok));
  assert.equal(start.tests[0].message, 'The first column of Q points against b: it must be b / |b|, not −b / |b|, so that A·Q = Q·H starts from b itself');
  // both, used as arnoldi, make GMRES miss by thousands of times its tolerance
  for (const sheet of [minusBelow.sheet, fromMinusB.sheet]) {
    const v = flowWith(sheet);
    assert.equal(v.ok, false);
    assert.ok(v.tests.some((t) => t.error > 100));
  }
});

test('wide is switched off where it gives the lesson away, with the plain fault, and kept where it is taught', () => {
  const off = { takings: 'wideSum', angle: 'twoPartsWide', 'ten-to-the-k': 'twoPartsWide', 'channel-by-channel': 'wideOnce' };
  for (const [id, name] of Object.entries(off)) {
    const job = jobById(id);
    assert.ok(job.disabled.includes('wide'), id);
    assert.ok(!offeredOf(job, JOBS).funcs.includes('wide'), `${id} offers wide`);
    const r = testRun(job, job.solutions[name].sheet, testsOf(job)[0], { jobs: JOBS });
    r.finish();
    const v = r.verdict();
    assert.equal(v.fault?.kind, 'disabled', id);
    assert.match(v.fault.message, /: wide is switched off in this job$/, id);
    assert.equal(v.broken, 'disabled', id);
  }
  for (const id of ['residue', 'refine', 'two-roots']) assert.ok(offeredOf(jobById(id), JOBS).funcs.includes('wide'), `${id} keeps wide`);
  // the game's own switched-off operations are still there
  assert.deepEqual(jobById('takings').disabled, ['/', 'sqrt', 'wide']);
  assert.deepEqual(jobById('angle').disabled, ['/', 'sqrt', 'wide']);
});

test('GROWTH and TEN TO THE K offer / (changed from the game, accepted) and keep sqrt off', () => {
  for (const id of ['growth', 'ten-to-the-k']) {
    const { signs, funcs } = offeredOf(jobById(id), JOBS);
    assert.ok(!jobById(id).disabled.includes('/'), id);
    assert.ok(jobById(id).disabled.includes('sqrt'), id);
    assert.ok(!funcs.includes('sqrt'), id);
    assert.ok(signs.includes('/') || signs.includes('/='), `${id}: ${signs}`);
  }
});

test('SHORT MEMORY: its reference holds no registers of its own (the supplied gcr holds none)', () => {
  const base = jobById('short-memory'), job = { ...base, limits: { ...base.limits, registers: 0 } };
  const v = judgeJob(job, base.reference, { jobs: JOBS.map((j) => (j === base ? job : j)) });
  assert.ok(v.ok, failed(v).join('; '));
});
