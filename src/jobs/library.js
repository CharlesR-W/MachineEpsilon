// Bureau reference routines: every job's exported routines with their reference sources.
// Used when a job is requisitioned (DESIGN §7.10) and by the curriculum suite.
import { libraryEntries } from '../engine/index.js';
import { jobs } from './index.js';

/** { routineName: { source, job } } for every exported routine of every job. */
export const referenceLibrary = Object.assign({}, ...jobs.map((job) => libraryEntries(job)));

/** The reference library with some entries replaced: overrides = { name: source }. */
export function libraryWith(overrides = {}) {
  const lib = { ...referenceLibrary };
  for (const [name, source] of Object.entries(overrides)) lib[name] = { ...lib[name], source };
  return lib;
}

/** The library map to run any job with reference routines (the engine picks what it needs). */
export function libraryFor() { return referenceLibrary; }
