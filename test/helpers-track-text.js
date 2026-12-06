// Player text of the track chapters 10 and 12 in the redesign's form (docs/redesign/INTERFACES.md
// §3, TEXT-BRIEF.md): v2 cards, `intro` items whose examples compile in the job, at most three
// hints of at most two sentences, and no method named before the last hint.
import assert from 'node:assert/strict';
import { JobSession } from '../src/engine/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { cardText, isCardV2 } from '../src/jobs/card.js';

const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&[a-z]+;|&#\d+;/gi, ' ').replace(/\s+/g, ' ').trim();
/** Sentences in a piece of player text: ends of sentence followed by a capital or the end. */
export const sentences = (html) => (plain(html).match(/[.!?](?=\s+[A-Z(]|\s*$)/g) || []).length;
/** Words a hint may set in <em> that are not test names. */
const EMPHASIS = new Set(['overflow']);
const CONTROL_WORDS = new Set(['run', 'return', 'step', 'for', 'if', 'while', 'reset']);
const sessionOf = (job, sources = {}) => new JobSession(job, sources, { library: referenceLibrary });

/** Everything a player reads before the last hint: title, card, intro items. */
export const textBeforeLastHint = (job) => [job.title, cardText(job.brief),
  ...(job.intro || []).flatMap((it) => [it.name, it.text, it.code]), ...job.hints.slice(0, -1)].join('\n');

export function checkTrackText(jobs, methodNames) {
  const chapterTests = new Set(jobs.flatMap((job) => sessionOf(job).decks.map((d) => d.name)));
  for (const job of jobs) {
    const names = sessionOf(job).decks.map((d) => d.name);
    assert.equal(new Set(names).size, names.length, `${job.id}: two tests share a name`);
    for (const n of names) {
      assert.ok(n.length <= 24, `${job.id}: test name '${n}' is longer than 24 characters`);
      assert.ok(!CONTROL_WORDS.has(n.split(/[ ,]/)[0]), `${job.id}: test name '${n}' starts with a control word`);
    }
    for (const sol of Object.values(job.solutions)) if (sol.failsOn) assert.ok(names.includes(sol.failsOn), `${job.id}: failsOn '${sol.failsOn}'`);

    assert.ok(isCardV2(job.brief), `${job.id}: the card is not v2`);
    assert.equal(job.notes, undefined, `${job.id}: notes are replaced by intro`);
    for (const k of ['task', 'accept', 'limit', 'inputs']) {
      if (job.brief[k]) assert.ok(sentences(job.brief[k]) <= 2, `${job.id}: card ${k} has more than two sentences`);
    }

    assert.ok(job.hints.length >= 2 && job.hints.length <= 3, `${job.id}: ${job.hints.length} hints`);
    job.hints.forEach((h, i) => {
      assert.ok(sentences(h) >= 1 && sentences(h) <= 2, `${job.id}: hint ${i + 1} has ${sentences(h)} sentences`);
      for (const [, em] of h.matchAll(/<em>([^<]*)<\/em>/g)) {
        assert.ok(chapterTests.has(em) || EMPHASIS.has(em), `${job.id}: hint ${i + 1} names test '${em}', which does not exist`);
      }
    });

    for (const it of job.intro || []) {
      assert.deepEqual(Object.keys(it).filter((k) => !['name', 'text', 'code'].includes(k)), [], `${job.id}: intro keys`);
      for (const k of ['name', 'text', 'code']) assert.equal(typeof it[k], 'string', `${job.id}: intro ${k}`);
      assert.ok(sentences(it.text) <= 2, `${job.id}: intro '${it.name}' text is long`);
      assert.ok(it.code.split('\n').length <= 4, `${job.id}: intro '${it.name}' example is longer than 4 lines`);
      const routine = job.routines[0].name;
      const errs = sessionOf(job, { [routine]: it.code }).errors.filter((e) => e.routine === routine);
      assert.deepEqual(errs.map((e) => e.message), [], `${job.id}: intro '${it.name}' example does not compile`);
      for (const sol of Object.values(job.solutions)) {
        if (sol.expect === 'pass') assert.notEqual(it.code.trim(), (sol.sources[routine] || '').trim(), `${job.id}: intro '${it.name}' is an answer`);
      }
    }
    for (const re of methodNames) assert.ok(!re.test(textBeforeLastHint(job)), `${job.id}: names ${re} before the last hint`);
  }
}
