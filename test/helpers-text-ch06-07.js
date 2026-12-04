// Text checks shared by the Chapter 6 and 7 curriculum tests: deck names, the decks memos and tips
// name, plain acceptance sentences, and syntax examples that compile.
import assert from 'node:assert/strict';
import { JobSession } from '../src/engine/index.js';
import { referenceLibrary } from '../src/jobs/library.js';

const decksOf = (job) => new JobSession(job, {}, { library: referenceLibrary }).decks;

/** Shared text checks for Chapters 6 and 7 . */
export function checkChapterText(jobs) {
  for (const job of jobs) {
    const names = decksOf(job).map((d) => d.name);
    assert.equal(new Set(names).size, names.length, `${job.id}: deck names repeat`);
    for (const n of names) assert.ok(n.length <= 24 && n === n.trim(), `${job.id}: deck name '${n}' longer than 24 characters`);
    // every deck a memo or tip names in <em> exists on this job
    const text = [...job.hints, ...(job.notes?.tips || []).map((t) => t.html)].join('\n');
    for (const m of text.matchAll(/<em>([^<]+)<\/em>/g)) assert.ok(names.includes(m[1]), `${job.id}: memo names deck '${m[1]}', which it does not have`);
    for (const t of job.notes?.tips || []) if (t.deck) assert.ok(names.includes(t.deck), `${job.id}: tip ${t.id} names deck '${t.deck}'`);
    assert.ok(job.brief.acceptPlain, `${job.id}: no acceptPlain`);
    for (const it of job.notes?.syntax || []) {
      const routine = it.routine || job.routines[0].name;
      const s = new JobSession(job, { [routine]: it.code }, { library: referenceLibrary });
      assert.deepEqual(s.errors.map((e) => e.message), [], `${job.id}: syntax example ${it.id} does not compile`);
    }
  }
}

