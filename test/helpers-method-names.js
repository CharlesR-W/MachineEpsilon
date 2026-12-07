// helpers-method-names.js — which method names a job's text may use (docs/redesign/TERMS.md).
//
// The registry (src/jobs/methods.js) lists only *methods*: the idea a job wants the player
// to come up with, keyed to the job that teaches it. Ordinary vocabulary (sparse, tridiagonal,
// orthonormal, least squares, condition number, Krylov subspace, ...) is not listed and is allowed
// everywhere. A job's title, summary and its chapter's intro name no method at all; the rest of its
// card, its intro and its memos but the last may name a method once the job has seen the teaching
// job; its last memo may also name the job's own methods.
import { chapters, jobs } from '../src/jobs/index.js';
import { methods } from '../src/jobs/methods.js';
import { cardText } from '../src/jobs/card.js';

export const registry = methods;

const byId = new Map(jobs.map((j) => [j.id, j]));
for (const m of registry) if (!byId.has(m.job)) throw new Error(`method-names: '${m.name}' names unknown job '${m.job}'`);

const chapterOf = (n) => chapters.find((c) => c.number === n);
const isTrack = (ch) => !!(ch && typeof ch.track === 'string' && ch.track && ch.track !== 'core');
const nums = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]).filter(Number.isInteger);

/** The highest core chapter a job comes after: its own chapter − 1 for the core, else max of its `after`s. */
function coreBefore(job) {
  const ch = chapterOf(job.chapter);
  if (!isTrack(ch)) return job.chapter - 1;
  const after = [...nums(ch.after), ...nums(job.after)];
  return after.length ? Math.max(...after) : -1;
}

/** Has `job` seen the job (a required one) with id `teacherId`: does the teacher come before it in the suggested order? */
export function hasSeen(job, teacherId) {
  const t = byId.get(teacherId);
  if (!t || t.id === job.id || t.optional) return false; // a player may skip an optional job
  if (t.chapter === job.chapter) return (t.order ?? 0) < (job.order ?? 0);
  return !isTrack(chapterOf(t.chapter)) && t.chapter <= coreBefore(job);
}

/** The registry entries `job`'s text of this kind may not match. kind: 'headline' | 'early' | 'last'. */
export function bannedIn(job, kind) {
  if (kind === 'headline') return registry;
  return registry.filter((m) => !hasSeen(job, m.job) && !(kind === 'last' && m.job === job.id));
}

// Routine names are save keys; these predate the rule and stay.
const KEPT_ROUTINE_NAMES = new Set(['precondition']);

const strip = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/&ndash;|&#8211;/g, '–');
const hintText = (h) => strip(typeof h === 'string' ? h : h?.text);

/** Every violation in a job's player text, as strings: [] when it names nothing it may not. */
export function methodViolations(job) {
  const out = [];
  const b = job.brief;
  const headline = [job.title, b.summary].map(strip).join('\n');
  const { summary, ...rest } = b;
  const early = [strip(cardText({ ...rest, summary: '', task: rest.task ?? '' })),
    ...(job.intro || []).map((i) => strip([i.name, i.text, i.code].join('\n'))),
    ...(job.routines || []).map((r) => r.name).filter((n) => !KEPT_ROUTINE_NAMES.has(n)),
    ...(job.views || []).map((v) => strip([v.title, v.about].join('\n'))),
    ...(job.hints || []).slice(0, -1).map(hintText)].join('\n');
  const last = (job.hints || []).length ? hintText(job.hints.at(-1)) : '';
  for (const [kind, text] of [['headline', headline], ['early', early], ['last', last]]) {
    const banned = bannedIn(job, kind), allowed = registry.filter((m) => !banned.includes(m));
    // A match is excused when an allowed entry's match covers it: in SPECTRUM's last memo
    // "Jacobi eigenvalue method" is its own method, though /jacobi/ alone is RELAX's.
    const spans = allowed.flatMap((m) => [...text.matchAll(new RegExp(m.re.source, m.re.flags.replace('g', '') + 'g'))]
      .map((h) => [h.index, h.index + h[0].length]));
    for (const m of banned) {
      for (const h of text.matchAll(new RegExp(m.re.source, m.re.flags.replace('g', '') + 'g'))) {
        const [a, z] = [h.index, h.index + h[0].length];
        if (spans.some(([x, y]) => x <= a && z <= y)) continue;
        out.push(`${job.id} ${kind}: '${h[0]}' names ${m.name} (taught by ${m.job})`);
        break;
      }
    }
  }
  return out;
}

/** Violations in a chapter's intro (no method at all). */
export const chapterViolations = (ch) =>
  registry.filter((m) => m.re.test(strip(ch.intro))).map((m) => `chapter ${ch.number} intro names ${m.name}`);
