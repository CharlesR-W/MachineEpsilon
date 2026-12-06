// Text checks for chapters whose jobs use card v2 and `intro` (docs/redesign/INTERFACES.md §3):
// v2 cards, no notes, at most three hints, every deck a hint names exists, and every intro
// example compiles in one of the job's routines.
import assert from 'node:assert/strict';
import { JobSession } from '../src/engine/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { isCardV2 } from '../src/jobs/card.js';

/** Emphasised phrases in hints that are fault messages, not deck names. */
const NOT_DECKS = new Set(['square root of a negative']);

export function checkV2Text(jobs) {
  for (const job of jobs) {
    const session = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
    const names = session.decks.map((d) => d.name);
    assert.ok(isCardV2(job.brief), `${job.id}: brief is not a v2 card`);
    assert.equal(job.notes, undefined, `${job.id}: notes should be replaced by intro`);
    assert.ok(job.hints.length <= 3, `${job.id}: ${job.hints.length} hints`);
    for (const h of job.hints) {
      for (const m of h.matchAll(/<em>([^<]+)<\/em>/g)) {
        assert.ok(names.includes(m[1]) || NOT_DECKS.has(m[1]), `${job.id}: hint names deck '${m[1]}', which it does not have`);
      }
    }
    for (const it of job.intro || []) {
      for (const k of ['name', 'text', 'code']) assert.equal(typeof it[k], 'string', `${job.id}: intro item lacks ${k}`);
      const errs = job.routines.map((r) => new JobSession(job, { ...job.solutions.intended.sources, [r.name]: it.code }, { library: referenceLibrary })
        .errors.map((e) => `${e.routine} ${e.line}: ${e.message}`));
      assert.ok(errs.some((e) => e.length === 0), `${job.id}: intro '${it.name}' example compiles in no routine: ${errs.flat().join('; ')}`);
    }
  }
}
