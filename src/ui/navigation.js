// navigation.js — what is accepted and which job comes next. Pure functions over the published job
// list, in playing order: [{ id, chapter, main, hidden, frames }]. No job is ever locked. `done` is
// the Set of accepted ids from acceptedIds().

/** { accepted, old }: `old` marks a job accepted in the old typed language, which does not accept a Frames job. */
export function acceptance(save, job) {
  const old = !!save.jobs[job.id]?.solved;
  return { accepted: job.frames ? !!save.frames.jobs[job.id]?.accepted : old, old };
}
export const acceptedIds = (save, jobs) => new Set(jobs.filter((j) => acceptance(save, j).accepted).map((j) => j.id));

/**
 * What "Next job" opens after job `id`: the next main-line job still to do, then one passed over
 * earlier; with the main line done, the rest of this chapter, then the other chapters. Each search
 * starts after `id` and wraps round. Null when every job is accepted: open the board.
 */
export function nextUp(jobs, done, id = null) {
  const at = jobs.findIndex((j) => j.id === id), here = jobs[at];
  const open = [...jobs.slice(at + 1), ...jobs.slice(0, at + 1)].filter((j) => !j.hidden && !done.has(j.id) && j.id !== id);
  // A side job's place in the list says nothing about the main line: go to its first open job.
  const main = here?.main ? open.find((j) => j.main) : jobs.find((j) => j.main && open.includes(j));
  return main || open.find((j) => j.chapter === here?.chapter) || open[0] || null;
}

/**
 * What "Continue" opens: the first main-line job still to do, whatever was opened last (a jump ahead or a
 * side job does not move it). With the main line done: the job last opened if it is still to do, else the
 * one after it. Null: all accepted.
 */
export function continueAt(jobs, done, last = null) {
  const main = jobs.find((j) => j.main && !j.hidden && !done.has(j.id));
  if (main) return main;
  const job = jobs.find((j) => j.id === last && !j.hidden);
  return job && !done.has(job.id) ? job : nextUp(jobs, done, job?.id);
}

/** What a link to a job opens: { job, notice }. With no job, open the board and show the notice. */
export function resolveLink(jobs, id) {
  const job = jobs.find((j) => j.id === id);
  if (job && !job.hidden) return { job, notice: null };
  return { job: null, notice: job ? 'This job is not in the game at present. Any program you wrote for it is still in your save.' : 'There is no job at this link.' };
}

/** Per chapter, in list order: { chapter, main: { done, total }, side: { done, total } }. */
export function chapterProgress(jobs, done) {
  const out = new Map();
  for (const j of jobs) {
    if (j.hidden) continue;
    if (!out.has(j.chapter)) out.set(j.chapter, { chapter: j.chapter, main: { done: 0, total: 0 }, side: { done: 0, total: 0 } });
    const count = out.get(j.chapter)[j.main ? 'main' : 'side'];
    count.total++;
    if (done.has(j.id)) count.done++;
  }
  return [...out.values()];
}
