import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateV3toV4 } from '../src/ui/save-migrate-v4.js';
import { parse } from '../src/engine/lang.js';

function oldJob() {
  return {
    slot: 2, slots: [
      { sources: { factor: 'work()', solve: '# draft\n', helper: 'pass' }, result: { time: 30 } },
      { sources: { factor: '  \n', solve: 'return x' }, result: null },
      { sources: null, result: null },
    ],
    solved: true, skipped: false, notes: { hints: 2 }, accepted: { time: 30 },
    view: { deck: 1, checked: '123' },
  };
}
function oldSave(last) {
  return {
    version: 3, last, jobs: { retained: oldJob(), removed: oldJob() },
    library: { retained: { version: 3 }, removed: { version: 1 } },
    archivedLibrary: { retained: { version: 2 } },
    settings: { sound: true }, ui: { reached: 3 }, seen: { chapters: [0, 1] },
  };
}
const info = { prefixes: { retained: { factor: 'm, n = A.shape\n', solve: 'n = len(b)\n' } }, removed: ['removed'] };

test('v4 prepends the supplied lines in each slot, keeps drafts and progress, and marks figures stale', () => {
  const old = oldSave('retained'), original = structuredClone(old);
  const migrated = migrateV3toV4(old, info);
  const job = migrated.jobs.retained;
  assert.deepEqual(old, original);
  assert.equal(migrated.version, 4);
  assert.equal(migrated.last, 'retained');
  assert.deepEqual(job.slots.map((s) => s.sources), [
    { factor: 'm, n = A.shape\nwork()', solve: 'n = len(b)\n# draft\n', helper: 'pass' },
    { factor: '  \n', solve: 'n = len(b)\nreturn x' }, null,
  ]);
  assert.deepEqual(job.slots[0].result, { time: 30, stale: true });
  assert.equal(job.slots[1].result, null);
  assert.deepEqual(job.accepted, { time: 30, stale: true });
  assert.deepEqual(job.view, { deck: 1, checked: '' });
  for (const field of ['slot', 'solved', 'skipped', 'notes']) assert.deepEqual(job[field], original.jobs.retained[field]);
  for (const field of ['settings', 'ui', 'seen']) assert.deepEqual(migrated[field], original[field]);
});

test('v4 drops removed jobs, clears all pins and archives, and forgets a removed last job', () => {
  const old = oldSave('removed');
  delete old.jobs.retained.accepted;
  old.jobs.retained.solved = false;
  old.jobs.retained.skipped = true;
  const migrated = migrateV3toV4(old, { ...info, prefixes: {} });
  assert.deepEqual(Object.keys(migrated.jobs), ['retained']);
  assert.deepEqual(migrated.library, {});
  assert.deepEqual(migrated.archivedLibrary, {});
  assert.equal(migrated.last, null);
  const job = migrated.jobs.retained;
  assert.equal(job.skipped, true);
  assert.equal(job.solved, false);
  assert.equal(Object.hasOwn(job, 'accepted'), false);
  assert.equal(job.slots[0].sources.factor, 'work()');
});

test('every dimension line uses the indentation of the first executable line', () => {
  const old = oldSave('retained');
  const lines = { retained: { solve: 'n = len(b)\nm = len(x)\n' } };
  for (const indent of ['    ', '\t']) {
    const body = `\r\n# my draft\r\n  # another comment\r\n${indent}s = 0\r\n${indent}return s\r\n`;
    old.jobs.retained.slots[0].sources.solve = body;
    const next = migrateV3toV4(old, { ...info, prefixes: lines });
    const source = next.jobs.retained.slots[0].sources.solve;
    assert.equal(source, `${indent}n = len(b)\n${indent}m = len(x)\n${body}`);
    assert.doesNotThrow(() => parse(source));
  }
});
