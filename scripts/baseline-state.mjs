// Regenerate the post-redesign deck state with node scripts/baseline-state.mjs [checkout].
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const hash = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const num = (x) => (Number.isNaN(x) ? 'NaN' : x === Infinity ? 'inf' : x === -Infinity ? '-inf' : x);

/**
 * Fingerprint a finished DeckRun: { inputs, real, ints }. Memory is classified by its declared
 * type (`decls`, from memoryDecls): `real` covers the real arrays and real scalars left behind
 * (values and shadows); `inputs` the real arrays and real scalars as loaded; `ints` the int arrays
 * and int scalars left behind.
 */
export function fingerprint(run, decls) {
  const type = new Map(decls.map((d) => [d.name, d.type || 'real']));
  const real = {}, ints = {}, inputs = {};
  for (const [n, a] of run.arrays) {
    if (a.buf.isReal) real[n] = [Array.from(a.values(), num), Array.from(a.shadows(), num)];
    else ints[n] = Array.from(a.shadows());
  }
  for (const n of run.scalarNames) {
    const v = run.root.vars[run.root.routine.varSlot.get(n)];
    const val = v === undefined ? null : typeof v === 'number' ? v : [num(v.m), num(v.e), num(v.s)];
    (type.get(n) === 'int' ? ints : real)[n] = val;
  }
  for (const [n, v] of Object.entries(run.loaded || {})) {
    if (type.get(n) !== 'int') inputs[n] = v === undefined ? null : v;
  }
  const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
  return { inputs: hash(sorted(inputs)), real: hash(sorted(real)), ints: hash(sorted(ints)) };
}

export async function stateBaseline(root) {
  const base = pathToFileURL(resolve(root)).href;
  const E = await import(`${base}/src/engine/index.js`);
  const { jobs } = await import(`${base}/src/jobs/index.js`);
  const { jobs: demoJobs } = await import(`${base}/src/jobs/ch99-demo.js`);
  const L = await import(`${base}/src/jobs/library.js`);
  const decksOf = (job, sources, library) => {
    const session = new E.JobSession(job, sources, { library });
    if (!session.ok) return null;
    return session.decks.map((_, i) => {
      const run = new E.DeckRun(session, i, { tracing: false });
      run.run({ ms: Infinity });
      return fingerprint(run, E.memoryDecls(job));
    });
  };
  const out = {};
  for (const job of [...jobs, ...demoJobs]) {
    const rec = { solutions: {} };
    for (const [name, sol] of Object.entries(job.solutions || {})) rec.solutions[name] = decksOf(job, sol.sources, L.referenceLibrary);
    rec.bureau = decksOf(job, E.jobReference(job), L.bureauLibrary);
    out[job.id] = rec;
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.argv[2] || new URL('..', import.meta.url).pathname;
  process.stdout.write(JSON.stringify(await stateBaseline(root), null, 1) + '\n');
}
