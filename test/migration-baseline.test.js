// Freeze the converted programs and independently account for differences from 4813ec6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runJob, jobReference, JobSession, DeckRun, memoryDecls } from '../src/engine/index.js';
import { removed } from '../src/jobs/save-migration-info.js';
import { referenceLibrary, bureauLibrary } from '../src/jobs/library.js';
import { figures, baselineJobs } from '../scripts/baseline.mjs';
import { fingerprint } from '../scripts/baseline-state.mjs';

const BASE = JSON.parse(readFileSync(new URL('./fixtures/order-code-baseline.json', import.meta.url)));
const STATE = JSON.parse(readFileSync(new URL('./fixtures/order-code-state.json', import.meta.url)));

const BEFORE = JSON.parse(readFileSync(new URL('./fixtures/redesign-before.json', import.meta.url)));

function states(job, sources, library) {
  const session = new JobSession(job, sources, { library });
  if (!session.ok) return null;
  return session.decks.map((_, i) => {
    const run = new DeckRun(session, i, { tracing: false });
    run.run({ ms: Infinity });
    return fingerprint(run, memoryDecls(job));
  });
}

function compare(label, job, sources, library, base, state, solution) {
  const now = figures(runJob(job, sources, { library }));
  if (solution) {
    assert.equal(now.passed, solution.expect === 'pass', `${label}: declared outcome`);
    if (solution.failsOn) {
      const deck = now.decks.find(([name]) => name === solution.failsOn);
      assert.equal(deck?.[3], false, `${label}: must fail ${solution.failsOn}`);
    }
  }
  assert.equal(now.errors, base.errors, `${label}: compile errors`);
  assert.equal(now.passed, base.passed, `${label}: accepted`);
  assert.equal(now.size, base.size, `${label}: SIZE`);
  assert.equal(now.time, base.time, `${label}: TIME`);
  assert.equal(now.decks.length, base.decks.length, `${label}: number of decks`);
  now.decks.forEach((d, k) => {
    const [, cycles, steps, ok, error, fault] = base.decks[k];
    const name = `${label}, deck ${k} (${d[0]})`;
    assert.deepEqual([d[1], d[2], d[3], d[4], d[5]], [cycles, steps, ok, error, fault], `${name}: [cycles, steps, ok, error, fault]`);
  });
  const st = states(job, sources, library);
  if (state === null) { assert.equal(st, null, `${label}: state`); return; }
  assert.deepEqual(st, state, `${label}: loaded inputs and final memory (values and shadows)`);
}

// Deck names may be edited. Compare decks by position, as runJob executes them.
for (const job of baselineJobs) {
  test(`migration baseline: ${job.id} ${job.title || ''}`, { skip: !BASE[job.id] && 'added after the baseline' }, () => {
    const base = BASE[job.id], state = STATE[job.id];
    assert.deepEqual(job.par, base.par, 'par');
    assert.deepEqual(Object.keys(job.solutions || {}).sort(), Object.keys(base.solutions).sort(), 'listed solutions');
    for (const [name, sol] of Object.entries(job.solutions || {})) compare(`${job.id}/${name}`, job, sol.sources, referenceLibrary, base.solutions[name], state.solutions[name], sol);
    compare(`${job.id}/bureau`, job, jobReference(job), bureauLibrary, base.bureau, state.bureau);
  });
}

test('every numerical change from 4813ec6 appears in the per-deck exception report', () => {
  const retained = Object.keys(BEFORE).filter((id) => !removed.includes(id)).sort();
  assert.deepEqual(baselineJobs.map((j) => j.id).filter((id) => Object.hasOwn(BEFORE, id)).sort(), retained);
  for (const id of retained) assert.ok(BASE[id], `missing converted figures for ${id}`);
  const rows = ['job,solution,deck,old cycles,new cycles,old ERROR,new ERROR,old pass,new pass,old fault,new fault,cause'];
  for (const job of baselineJobs) {
    const old = BEFORE[job.id], now = BASE[job.id];
    if (!old) continue;
    assert.deepEqual(Object.keys(old.solutions).sort(), Object.keys(now.solutions).sort(), job.id);
    for (const label of [...Object.keys(old.solutions), 'Bureau']) {
      const a = label === 'Bureau' ? old.bureau : old.solutions[label];
      const b = label === 'Bureau' ? now.bureau : now.solutions[label];
      assert.deepEqual([b.passed, b.errors, b.decks.length], [a.passed, a.errors, a.decks.length], job.id + '/' + label);
      b.decks.forEach((deck, i) => {
        const [name, oldTime, , oldPass, oldError, oldFault] = a.decks[i];
        const [, time, , pass, error, fault] = deck;
        if (oldTime === time && oldPass === pass && oldError === error && oldFault === fault) return;
        assert.ok(['dominant', 'quotient', 'nearest', 'fast', 'spectrum'].includes(job.id), job.id + '/' + label);
        let cause = label === 'Bureau' ? 'Bureau column scan replaced by row dots' : 'row dot seeds its sum with the first product';
        if (job.id === 'spectrum') cause += ' (through dominant)';
        if (oldFault === 'cycle-cap' || fault === 'cycle-cap') cause += ' (cycle cap affected execution)';
        const row = [job.id, label, name, oldTime, time, oldError, error, oldPass, pass, oldFault, fault, cause];
        rows.push(row.map((v) => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(','));
      });
    }
  }
  const report = readFileSync(new URL('./fixtures/redesign-exceptions.csv', import.meta.url), 'utf8');
  assert.equal(report, rows.join('\n') + '\n');
});
