// The Bureau's sealed stand-ins (job.reference, DESIGN §7.10): each is correct on its own job but
// plainly slower than the intended solution, and every later job stays solvable with them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, jobExports, jobReference } from '../src/engine/index.js';
import { jobs } from '../src/jobs/index.js';
import { referenceLibrary, bureauLibrary } from '../src/jobs/library.js';

const MIN_SLOWDOWN = 1.3;   // Bureau cycles on its own job ≥ 1.3 × the intended solution's

const describe = (r) => r.failures.join('\n') || r.errors.map((e) => `${e.routine}:${e.line} ${e.message}`).join('\n');

for (const job of jobs.filter((j) => jobExports(j).length)) {
  test(`Bureau ${jobExports(job).join(', ')} (${job.id}): passes its own job, ≥ ${MIN_SLOWDOWN}× slower`, () => {
    const bureau = jobReference(job);
    for (const n of job.routines.map((r) => r.name)) assert.equal(typeof bureau[n], 'string', `${job.id}: no Bureau source for ${n}`);
    for (const n of jobExports(job)) assert.match(bureau[n], /^# Bureau/, `${job.id}: Bureau ${n} lacks its descriptive first line`);
    const mine = runJob(job, job.solutions.intended.sources, { library: referenceLibrary });
    const theirs = runJob(job, bureau, { library: bureauLibrary });
    assert.ok(theirs.passed, `${job.id}: Bureau routine fails its own job\n${describe(theirs)}`);
    assert.ok(theirs.time >= MIN_SLOWDOWN * mine.time, `${job.id}: Bureau ${theirs.time} cycles vs intended ${mine.time}`);
  });
}

for (const job of jobs) {
  const used = runJob(job, job.solutions.intended.sources, { library: referenceLibrary }).libraryUsed;
  if (!used.length) continue;
  test(`${job.id}: the intended solution passes on Bureau routines (${used.join(', ')})`, () => {
    const r = runJob(job, job.solutions.intended.sources, { library: bureauLibrary });
    assert.ok(r.passed, `${job.id}\n${describe(r)}`);
  });
}
