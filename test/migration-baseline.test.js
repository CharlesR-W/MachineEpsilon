// The order-code migration (API.md §6.15) changed the language, not the machine: every listed
// solution and every Bureau source, converted, must give the figures and leave the state that it
// gave on the old code, deck by deck. The baselines were frozen on the old code:
//   test/fixtures/order-code-baseline.json  (scripts/baseline.mjs): par, TIME, SIZE, and per deck
//     cycles, steps, acceptance, ERROR, fault kind
//   test/fixtures/order-code-state.json     (scripts/baseline-state.mjs): per deck fingerprints of
//     the real inputs and of the real memory and scalars left behind (values and shadows)
// Decks are compared by position: their names may change (for example x[1] became x[0]).
// Integer arrays and scalars are not compared: index-valued data moved to 0-based.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runJob, jobReference, JobSession, DeckRun, memoryDecls } from '../src/engine/index.js';
import { jobs } from '../src/jobs/index.js';
import { referenceLibrary, bureauLibrary } from '../src/jobs/library.js';
import { figures } from '../scripts/baseline.mjs';
import { fingerprint } from '../scripts/baseline-state.mjs';

const BASE = JSON.parse(readFileSync(new URL('./fixtures/order-code-baseline.json', import.meta.url)));
const STATE = JSON.parse(readFileSync(new URL('./fixtures/order-code-state.json', import.meta.url)));

// Memory names that changed in the migration, by job: old name -> new (the scalar result lambda
// became lam; SPECTRUM's vector lam kept its name).
const LAM = { lambda: 'lam' };
const RENAME = { dominant: LAM, quotient: LAM, nearest: LAM, fast: LAM };

// Deliberate differences, by `jobId/solution` (or `jobId/bureau`), each with its reason. Keep empty
// unless a difference is a stated change of the language (API.md §6.15).
const EXCEPTIONS = {};

function states(job, sources, library) {
  const session = new JobSession(job, sources, { library });
  if (!session.ok) return null;
  return session.decks.map((_, i) => {
    const run = new DeckRun(session, i, { tracing: false });
    run.run({ ms: Infinity });
    // fingerprints were taken under the old names; map the new names back
    const back = Object.fromEntries(Object.entries(RENAME[job.id] || {}).map(([o, n]) => [n, o]));
    return fingerprint(run, memoryDecls(job), back);
  });
}

function compare(label, job, sources, library, base, state) {
  if (EXCEPTIONS[label]) return;
  const now = figures(runJob(job, sources, { library }));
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
  st.forEach((s, k) => {
    assert.equal(s.inputs, state[k].inputs, `${label}, deck ${k}: real inputs differ from the old deck`);
    assert.equal(s.real, state[k].real, `${label}, deck ${k}: real memory or scalars left behind differ`);
  });
}

for (const job of jobs) {
  // a job written after the order-code change has nothing to be compared with
  const skip = BASE[job.id] ? false : 'no frozen baseline: the job was added after the order-code change';
  test(`migration baseline: ${job.id} ${job.title || ''}`, { skip }, () => {
    const base = BASE[job.id], state = STATE[job.id];
    assert.deepEqual(job.par, base.par, 'par');
    assert.deepEqual(Object.keys(job.solutions || {}).sort(), Object.keys(base.solutions).sort(), 'listed solutions');
    for (const [name, sol] of Object.entries(job.solutions || {})) compare(`${job.id}/${name}`, job, sol.sources, referenceLibrary, base.solutions[name], state.solutions[name]);
    compare(`${job.id}/bureau`, job, jobReference(job), bureauLibrary, base.bureau, state.bureau);
  });
}
