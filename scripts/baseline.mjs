// Regenerate the post-redesign figures with node scripts/baseline.mjs.
// The immutable pre-redesign figures in redesign-before.json were measured at 4813ec6.
import { runJob, jobReference } from '../src/engine/index.js';
import { jobs } from '../src/jobs/index.js';
import { jobs as demoJobs } from '../src/jobs/ch99-demo.js';
import { referenceLibrary, bureauLibrary } from '../src/jobs/library.js';

export const baselineJobs = [...jobs, ...demoJobs];

export function figures(r) {
  return {
    passed: r.passed, time: r.time, size: r.size, errors: r.errors.length,
    decks: r.decks.map((d) => [d.name, d.cycles, d.steps, d.ok, d.error === Infinity ? 'inf' : d.error, d.fault ? d.fault.kind : null]),
  };
}

export function baseline() {
  const out = {};
  for (const job of baselineJobs) {
    const rec = { par: job.par, solutions: {} };
    for (const [name, sol] of Object.entries(job.solutions || {})) rec.solutions[name] = figures(runJob(job, sol.sources, { library: referenceLibrary }));
    rec.bureau = figures(runJob(job, jobReference(job), { library: bureauLibrary }));
    out[job.id] = rec;
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) process.stdout.write(JSON.stringify(baseline(), null, 1) + '\n');
