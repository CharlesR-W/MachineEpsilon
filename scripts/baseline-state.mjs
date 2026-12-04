// baseline-state.mjs — per-deck fingerprints of the inputs and of the machine state each listed
// solution and Bureau source leaves behind (values and shadows), to go with the figures of
// baseline.mjs. Real arrays and scalars are compared exactly; int arrays are recorded separately,
// because index-valued data moved from 1-based to 0-based (API.md §6.15).
//
// Written once on the old (1-based) order code, by running this file against a copy of the old
// tree:
//   node scripts/baseline-state.mjs <tree> > test/fixtures/order-code-state.json
// where <tree> is a checkout of the commit before the language change (default: this tree).
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const hash = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const num = (x) => (Number.isNaN(x) ? 'NaN' : x === Infinity ? 'inf' : x === -Infinity ? '-inf' : x);

/** Fingerprint a finished DeckRun: { inputs, real, ints } (real covers real arrays and all scalars). */
export function fingerprint(run, rename = {}) {
  const real = {}, ints = {}, inputs = {};
  for (const [n, a] of run.arrays) {
    const name = rename[n] || n;
    if (a.buf.isReal) real[name] = [Array.from(a.values(), num), Array.from(a.shadows(), num)];
    else ints[name] = Array.from(a.shadows());
  }
  for (const n of run.scalarNames) {
    const v = run.root.vars[run.root.routine.varSlot.get(n)];
    real[rename[n] || n] = v === undefined ? null : typeof v === 'number' ? v : [num(v.m), num(v.e), num(v.s)];
  }
  for (const [n, v] of Object.entries(run.loaded || {})) {
    if (Array.isArray(v) && v.length && (Array.isArray(v[0]) ? v[0].some((x) => !Number.isInteger(x)) : v.some((x) => !Number.isInteger(x)))) inputs[rename[n] || n] = v;
  }
  const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
  return { inputs: hash(sorted(inputs)), real: hash(sorted(real)), ints: hash(sorted(ints)) };
}

export async function stateBaseline(root) {
  const base = pathToFileURL(resolve(root)).href;
  const E = await import(`${base}/src/engine/index.js`);
  const { jobs } = await import(`${base}/src/jobs/index.js`);
  const L = await import(`${base}/src/jobs/library.js`);
  const decksOf = (job, sources, library) => {
    const session = new E.JobSession(job, sources, { library });
    if (!session.ok) return null;
    return session.decks.map((_, i) => {
      const run = new E.DeckRun(session, i, { tracing: false });
      run.run({ ms: Infinity });
      return fingerprint(run);
    });
  };
  const out = {};
  for (const job of jobs) {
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
