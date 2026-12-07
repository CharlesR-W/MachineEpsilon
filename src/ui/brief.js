// brief.js — what the screens read from a job's card (PLAN §2.2, INTERFACES §3).

/** The card's fields for the job screen: { task, accept, limit, inputs, detail }, each HTML or null. */
export function briefOf(job) {
  const b = job.brief || {};
  return { task: b.task ?? '', accept: b.accept ?? null, limit: b.limit ?? null, inputs: b.inputs ?? null, detail: b.detail ?? null };
}

/** The board's one line for a job. */
export const summaryOf = (job) => job.brief?.summary ?? '';

/** The job's intro items (PLAN §2.2): [{ name, text, code }]. */
export const introOf = (job) => (Array.isArray(job.intro) ? job.intro.filter((x) => x && typeof x.name === 'string') : []);
