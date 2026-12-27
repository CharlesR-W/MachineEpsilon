// Every Frames job's reference program passes all its tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, judge } from '../src/frames/jobs.js';

for (const job of JOBS) {
  test(`frames ${job.id}: the reference passes every test`, () => {
    const { decks } = judge(job, job.reference);
    assert.ok(decks.length > 0, 'the job has tests');
    const failing = decks.filter((d) => !d.ok).map((d) => `${d.name}: ${d.fault ? d.fault.message : `error ${d.value}, allowed ${job.tol}`}`);
    assert.deepEqual(failing, []);
  });
}
