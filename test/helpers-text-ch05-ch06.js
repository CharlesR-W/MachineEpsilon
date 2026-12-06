// Text checks for the v2 job text of Chapters 5 and 6 (docs/redesign/INTERFACES.md §3): card
// shape, intro items whose code compiles in the job, hints (at most three, each at most two
// sentences, naming only decks of the chapter), deck names, and no method named before the last hint.
import assert from 'node:assert/strict';
import { JobSession } from '../src/engine/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { isCardV2, cardText } from '../src/jobs/card.js';

const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
/** Sentences in a hint: a full stop, question or exclamation mark followed by a space or the end. */
const sentences = (html) => (plain(html).match(/[.?!](?=\s|$)/g) || []).length;

export function checkV2Text(jobs, methodNames) {
  const deckNames = (job) => new JobSession(job, {}, { library: referenceLibrary }).decks.map((d) => d.name);
  const chapterDecks = new Set(jobs.flatMap(deckNames));
  for (const job of jobs) {
    const names = deckNames(job);
    assert.equal(new Set(names).size, names.length, `${job.id}: two decks share a name`);
    for (const n of names) assert.ok(n.length <= 24 && n === n.trim(), `${job.id}: deck name '${n}'`);
    for (const sol of Object.values(job.solutions)) if (sol.failsOn) assert.ok(names.includes(sol.failsOn), `${job.id}: failsOn '${sol.failsOn}'`);

    assert.ok(isCardV2(job.brief), `${job.id}: the brief is not a v2 card`);
    assert.equal(job.notes, undefined, `${job.id}: notes are replaced by intro`);
    for (const re of methodNames) assert.ok(!re.test(cardText(job.brief)), `${job.id}: card names ${re}`);

    for (const item of job.intro || []) {
      assert.deepEqual(Object.keys(item).sort(), ['code', 'name', 'text'], `${job.id}: intro item keys`);
      for (const k of ['name', 'text', 'code']) assert.ok(typeof item[k] === 'string' && item[k].length > 0, `${job.id}: intro ${k}`);
      for (const re of methodNames) assert.ok(!re.test(item.text) && !re.test(item.code), `${job.id}: intro '${item.name}' names ${re}`);
      const routine = job.routines[0].name;
      const s = new JobSession(job, { [routine]: item.code }, { library: referenceLibrary });
      // an example is a fragment, so a missing final `return` is not a fault of the example
      const errs = s.errors.map((e) => e.message).filter((m) => !/must hand back/.test(m));
      assert.deepEqual(errs, [], `${job.id}: intro '${item.name}' code does not compile`);
    }

    assert.ok(Array.isArray(job.hints) && job.hints.length >= 1 && job.hints.length <= 3, `${job.id}: 1 to 3 hints`);
    job.hints.forEach((h, i) => {
      assert.ok(sentences(h) <= 2, `${job.id}: hint ${i + 1} has ${sentences(h)} sentences`);
      if (i < job.hints.length - 1) for (const re of methodNames) assert.ok(!re.test(h), `${job.id}: hint ${i + 1} names ${re}`);
      for (const [, em] of h.matchAll(/<em>([^<]*)<\/em>/g)) {
        assert.ok(chapterDecks.has(em.replace(/\s+/g, ' ')), `${job.id}: hint ${i + 1} names deck '${em}', which does not exist`);
      }
    });
  }
}
