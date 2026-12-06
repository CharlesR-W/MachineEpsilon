// brief.js — what the screens read from a job's card (PLAN §2.2, INTERFACES §3).
// A version-2 card gives its fields as they are. A version-1 card, or a plain-HTML brief, goes
// through a small fallback (its `ret` as the task, its `accept`, nothing else) that step F deletes
// with version-1 cards.

const plain = (html) => {
  const s = String(html || '').replace(/<\/p>/g, '</p> ').replace(/<[^>]*>/g, '');
  const t = s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&minus;/g, '−').replace(/&middot;/g, '·').replace(/&times;/g, '×').replace(/&le;/g, '≤').replace(/&ge;/g, '≥')
    .replace(/&hellip;/g, '…').replace(/&radic;/g, '√').replace(/&sup2;/g, '²').replace(/&#?\w+;/g, '');
  return t.replace(/\s+/g, ' ').trim();
};

/** Is this a version-2 card? */
export const isV2 = (b) => !!b && typeof b === 'object' && typeof b.summary === 'string' && typeof b.task === 'string';

/**
 * The card's fields for the job screen: { task, accept, limit, inputs, detail }, each HTML or null.
 */
export function briefOf(job) {
  const b = job.brief;
  if (isV2(b)) return { task: b.task, accept: b.accept ?? null, limit: b.limit ?? null, inputs: b.inputs ?? null, detail: b.detail ?? null };
  if (b && typeof b === 'object' && typeof b.ret === 'string') return { task: b.ret, accept: b.accept ?? null, limit: null, inputs: null, detail: null };
  return { task: typeof b === 'string' ? b : '', accept: null, limit: null, inputs: null, detail: null };
}

/** The board's one line for a job: its `summary`, else the task as plain text (the board clips it to one line). */
export function summaryOf(job) {
  const b = job.brief;
  if (isV2(b)) return b.summary;
  const t = plain(briefOf(job).task);
  return t.split(/(?<=\.)\s/)[0].replace(/\.$/, '');
}

/** The job's intro items (PLAN §2.2): [{ name, text, code }]. */
export const introOf = (job) => (Array.isArray(job.intro) ? job.intro.filter((x) => x && typeof x.name === 'string') : []);
