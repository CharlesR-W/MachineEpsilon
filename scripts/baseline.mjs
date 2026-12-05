// baseline.mjs — per-deck figures of every listed solution and every Bureau reference source of
// every job: TIME, SIZE, and per deck cycles, steps, acceptance, ERROR and fault kind.
//
// Written once on the old (1-based) order code, before the language migration, as
// test/fixtures/order-code-baseline.json; test/migration-baseline.test.js compares the converted
// sources against it. Each solution runs with the intended library, and the Bureau sources with
// the Bureau library.
//   node scripts/baseline.mjs > test/fixtures/order-code-baseline.json
import { runJob, jobReference } from '../src/engine/index.js';
import { jobs } from '../src/jobs/index.js';
import { referenceLibrary, bureauLibrary } from '../src/jobs/library.js';

export function figures(r) {
  return {
    passed: r.passed, time: r.time, size: r.size, errors: r.errors.length,
    decks: r.decks.map((d) => [d.name, d.cycles, d.steps, d.ok, d.error === Infinity ? 'inf' : d.error, d.fault ? d.fault.kind : null]),
  };
}

export function baseline() {
  const out = {};
  for (const job of jobs) {
    const rec = { par: job.par, solutions: {} };
    for (const [name, sol] of Object.entries(job.solutions || {})) rec.solutions[name] = figures(runJob(job, sol.sources, { library: referenceLibrary }));
    rec.bureau = figures(runJob(job, jobReference(job), { library: bureauLibrary }));
    out[job.id] = rec;
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) process.stdout.write(JSON.stringify(baseline(), null, 1) + '\n');
