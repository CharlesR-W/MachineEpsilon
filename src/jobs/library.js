// Bureau reference routines: the intended solution of every job, by routine name.
// Used when a job is requisitioned (DESIGN §7.10) and by the curriculum suite.
import { jobs } from './index.js';

/** { routineName: { source, job } } for every routine of every job. */
export const referenceLibrary = {};
for (const job of jobs) {
  const intended = job.solutions?.intended;
  if (!intended) continue;
  for (const r of job.routines) {
    referenceLibrary[r.name] = { source: intended.sources[r.name] ?? r.starter ?? '', job };
  }
}

/** The reference library with some entries replaced: overrides = { name: source }. */
export function libraryWith(overrides = {}) {
  const lib = { ...referenceLibrary };
  for (const [name, source] of Object.entries(overrides)) lib[name] = { ...lib[name], source };
  return lib;
}

/** The library map to run `job` with reference routines (the whole map; the engine picks). */
export function libraryFor() { return referenceLibrary; }
