// Player-facing job text across the whole campaign: syntax boxes link to real manual sections and
// compile, every deck the text names exists, task lines are instructions, and check messages
// carry no e-notation (docs/rework/INTERFACES.md §1–2, STYLE.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob } from '../src/engine/index.js';
import { jobs } from '../src/jobs/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { MANUAL_SECTION_IDS } from '../src/ui/manual-sections.js';

const session = (job) => new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
const deckNames = (job) => session(job).decks.map((d) => d.name);

/** Emphasised phrases in job text that are not deck names: fault messages, panel names, terms. */
const NOT_DECKS = new Set(['s has no value', 'New in this job', 'division by zero', '{failedDeck}', 'square root of a negative', 'normal', 'overflow']);

/** Every hint, step and tip HTML string of a job. */
function noteTexts(job) {
  const n = job.notes || {};
  return [
    ...job.hints,
    ...(n.steps || []).flatMap((s) => (s.variants ? s.variants.map((v) => v.html) : [s.html])),
    ...(n.tips || []).map((t) => t.html),
  ];
}

test('campaign: every syntax box links to a manual section and its example compiles in its job', () => {
  for (const job of jobs) {
    for (const item of job.notes?.syntax || []) {
      const where = `${job.id} syntax ${item.id}`;
      assert.ok(MANUAL_SECTION_IDS.includes(item.manual), `${where}: manual section '${item.manual}' does not exist`);
      const routine = item.routine ?? job.routines[0].name;
      assert.ok(job.routines.some((r) => r.name === routine), `${where}: routine ${routine}`);
      const s = new JobSession(job, { ...job.solutions.intended.sources, [routine]: item.code }, { library: referenceLibrary });
      assert.deepEqual(s.errors.map((e) => `${e.line}: ${e.message}`), [], `${where}: example does not compile`);
    }
  }
});

test('campaign: every deck named in hints, steps and tips exists', () => {
  for (const job of jobs) {
    const names = new Set(deckNames(job));
    for (const t of noteTexts(job)) {
      // a deck of another job may be named when the text names that job too ("… in NEARLY PARALLEL")
      const flat = t.replace(/\s+/g, ' ');
      const other = new Set(jobs.filter((j) => j !== job && flat.includes(j.title)).flatMap(deckNames));
      for (const [, em] of t.matchAll(/<em>([^<]*)<\/em>/g)) {
        const name = em.replace(/\s+/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
        assert.ok(names.has(name) || other.has(name) || NOT_DECKS.has(name), `${job.id}: '${em}' is named like a deck but no deck has that name`);
      }
    }
    for (const tip of job.notes?.tips || []) if (tip.deck !== undefined) assert.ok(names.has(tip.deck), `${job.id} tip ${tip.id}: deck '${tip.deck}'`);
    for (const step of job.notes?.steps || []) {
      if (step.point?.startsWith('deck:')) assert.ok(names.has(step.point.slice(5)), `${job.id}: step points at deck '${step.point}'`);
      for (const c of [step.done]) if (c.deck !== undefined) assert.ok(names.has(c.deck), `${job.id}: step condition deck '${c.deck}'`);
    }
    for (const [label, sol] of Object.entries(job.solutions)) {
      if (sol.failsOn) assert.ok(names.has(sol.failsOn), `${job.id}/${label}: failsOn '${sol.failsOn}'`);
    }
  }
});

test('campaign: deck names do not start with a digit (they follow "Deck N, " on screen)', () => {
  for (const job of jobs) for (const name of deckNames(job)) assert.ok(!/^\d/.test(name), `${job.id}: deck '${name}'`);
});

test('campaign: every task line (ret) is an instruction', () => {
  for (const job of jobs) {
    const ret = job.brief.ret.replace(/<[^>]+>/g, '');
    assert.match(ret, /^(Set|Solve|Find|Write|Overwrite|Return) /, `${job.id}: ret should start with a verb: ${ret.slice(0, 60)}`);
  }
});

test('campaign: check messages have no e-notation, and from 0.4 on say how ERROR is formed', () => {
  const eNotation = /\d(\.\d+)?e[-+]?\d/i;
  const before04 = new Set(['add', 'total', 'product', 'table']);
  for (const job of jobs) {
    for (const [label, sol] of Object.entries(job.solutions)) {
      const r = runJob(job, sol.sources, { library: referenceLibrary });
      for (const d of r.decks) {
        if (d.fault || d.driverFailure) continue;
        const text = `${d.label ?? ''} ${d.message ?? ''}`;
        assert.ok(!eNotation.test(text), `${job.id}/${label} deck '${d.name}': ${text}`);
        if (d.quantity == null || d.tolerance == null) continue;
        assert.ok(!/ \/ /.test(d.label), `${job.id}: label '${d.label}' is a formula, not the card's words`);
        if (!before04.has(job.id)) assert.match(d.message, /ERROR for this deck/, `${job.id}/${label} deck '${d.name}': no ERROR clause`);
        else assert.doesNotMatch(d.message, /ERROR/, `${job.id}: ERROR is not shown before 0.4`);
      }
    }
  }
});
