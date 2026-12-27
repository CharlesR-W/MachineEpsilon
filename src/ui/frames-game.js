// frames-game.js — the published job list of the Frames game and the questions the screens ask of it:
// which job is next, what Continue opens, what a link opens. The list comes from the engine by way of
// frames-adapter.js; the rules are navigation.js; what is accepted is the store's.
import * as store from './store.js';
import { publishedList, frameJob, mainLine } from './frames-adapter.js';
import { nextUp, continueAt, resolveLink, chapterProgress } from './navigation.js';

/** [{ id, chapter, main, hidden, frames, title }] in playing order. */
export let list = [];
/** True when the page shows the old typed game (?typed, a fixture or the demonstration jobs): no Frames screens. */
export let typed = false;

export function init(oldJobs, opts = {}) { list = publishedList(oldJobs); typed = !!opts.typed; }
export const entry = (id) => list.find((e) => e.id === id) || null;
/** The Set of accepted job ids. */
export const done = () => store.acceptedIds(list);
/** { accepted, old, recheck } for one job. */
export const state = (id) => store.acceptance(entry(id));
/** The job "Next" opens after `id` (a list entry), or null when every job is accepted. */
export const next = (id) => nextUp(list, done(), id);
/** The job "Continue" opens, or null. */
export const resume = () => continueAt(list, done(), store.last());
/** { job, notice } for a link to a job: no job means open the board and show the notice. */
export const resolve = (id) => resolveLink(list, id);
export const progress = () => chapterProgress(list, done());
/** A main-line job's number, from 1 (its place in jobs.js MAIN_LINE); '' for the others. */
export const no = (id) => { const i = mainLine().findIndex((j) => j.id === id); return i < 0 ? '' : String(i + 1); };
/** "3 TRIANGLE" or "ROTATE". */
export const label = (id) => { const j = frameJob(id) || entry(id); return j ? `${no(id)} ${j.title}`.trim() : id; };
