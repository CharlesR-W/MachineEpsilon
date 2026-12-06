// Fingerprints of everything the core jobs produce, taken just before the track platform (API.md
// §10) was built, so that test/platform-baseline.test.js can hold every listed solution and every
// Bureau source to them: the whole Verify result (every deck result field, messages and fault
// records included, and the set of fields present), the result of each deck run separately with
// tracing on, and the real memory each deck leaves behind.
//
// Regenerate (only for a stated, deliberate change):
//   node test/platform-fingerprint.js > test/fixtures/platform-baseline.json
import { createHash } from 'node:crypto';
import { runJob, jobReference, JobSession, DeckRun, memoryDecls } from '../src/engine/index.js';
import { jobs } from '../src/jobs/index.js';
import { referenceLibrary, bureauLibrary } from '../src/jobs/library.js';
import { fingerprint } from '../scripts/baseline-state.mjs';

/** JSON with sorted keys, non-finite numbers spelled out and typed arrays as arrays. */
export function canonical(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(v) : `"#${v}"`;
  if (v === undefined) return '"#undefined"';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (ArrayBuffer.isView(v)) return canonical(Array.from(v));
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (typeof v.toJSON === 'function') return canonical(v.toJSON());
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}
const hash = (v) => createHash('sha256').update(canonical(v)).digest('hex').slice(0, 24);

/** { verify, decks: [hash per deck], runs: [hash per traced deck run], memory: [hash per deck] } */
export function fingerprintSources(job, sources, library) {
  const v = runJob(job, sources, { library });
  const { decks, ...rest } = v;
  const out = { verify: hash(rest), decks: decks.map(hash), runs: [], memory: [] };
  const session = new JobSession(job, sources, { library });
  if (!session.ok) return out;
  session.decks.forEach((_, i) => {
    const run = new DeckRun(session, i, { tracing: true });
    run.run({ ms: Infinity });
    out.runs.push(hash(run.result));
    out.memory.push(hash(fingerprint(run, memoryDecls(job))));
  });
  return out;
}

export function fingerprintJob(job) {
  const solutions = {};
  for (const [name, sol] of Object.entries(job.solutions || {})) solutions[name] = fingerprintSources(job, sol.sources, referenceLibrary);
  return { par: job.par ?? null, solutions, bureau: fingerprintSources(job, jobReference(job), bureauLibrary) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const all = {};
  for (const job of jobs.filter((j) => j.chapter <= 7)) all[job.id] = fingerprintJob(job);
  process.stdout.write(JSON.stringify(all, null, 1) + '\n');
}
