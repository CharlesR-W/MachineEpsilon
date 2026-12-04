// Library maps for the curriculum suite (DESIGN §7.10). Two kinds of routine stand behind each
// exported name: the job's intended solution (what a player who solves the job files), and the
// Bureau's sealed stand-in (job.reference, read via jobReference), issued when a job is skipped.
// The Bureau's routines are correct but plain: slower, and sometimes a little less accurate.
import { libraryEntries } from '../engine/index.js';
import { jobs } from './index.js';

/** { routineName: { source, job } } for every exported routine, from each job's intended solution. */
export const referenceLibrary = Object.assign({}, ...jobs.map((job) => libraryEntries(job, job.solutions.intended.sources)));

/** { routineName: { source, job } } for every exported routine, from the Bureau's stand-ins. */
export const bureauLibrary = Object.assign({}, ...jobs.map((job) => libraryEntries(job)));

/** The intended library with some entries replaced: overrides = { name: source }. */
export function libraryWith(overrides = {}) {
  const lib = { ...referenceLibrary };
  for (const [name, source] of Object.entries(overrides)) lib[name] = { ...lib[name], source };
  return lib;
}

/** The library map to run any job with intended routines (the engine picks what it needs). */
export function libraryFor() { return referenceLibrary; }
