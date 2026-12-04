// Chapters 0 and 1: card fields, deck names, the job `notes` (docs/rework/INTERFACES.md §1–2),
// and the guided job 0.0 ADD (ONBOARDING §7.1–7.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob } from '../src/engine/index.js';
import { jobs, jobById } from '../src/jobs/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { cardText } from '../src/jobs/card.js';
import { isPointTarget } from '../src/ui/unlocks.js';
import { MANUAL_SECTION_IDS } from '../src/ui/manual-sections.js';

const mine = jobs.filter((j) => j.chapter <= 1);
const deckNames = (job) => new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary }).decks.map((d) => d.name);

// INTERFACES §2.2: each event and the fields a condition may name (source is allowed on all).
const EVENTS = {
  edit: ['source'], step: ['line', 'count', 'rounded', 'source'], run: ['deck', 'passed', 'fault'],
  checked: ['accepted', 'failedDeck', 'source'], fault: ['kind', 'line'], 'compile-error': ['message'],
  deck: ['deck', 'index'], restart: ['deck'], view: ['view'], pause: ['line', 'reason'],
  immediate: ['text', 'ok'], hint: ['k'], next: [], 'after-accept': [],
};
const FAULT_KINDS = ['unassigned', 'divide-by-zero', 'sqrt-negative', 'overflow', 'integer-overflow', 'index', 'shape',
  'type', 'read-only', 'call-depth', 'native', 'cycle-cap', 'step-cap'];
// INTERFACES §2.6, for the jobs of chapters 0 and 1.
const CANONICAL = {
  add: [['statements', 'names']], total: [['for', 'control']], product: [['compound-assign', 'names']],
  table: [['matrix-index', 'arrays']], 'small-difference': [['sqrt-divide', 'builtins']], triangle: [['downto', 'control']],
  eliminate: [['calls', 'calls']], zero: [['if-while-swap', 'control']], 'small-pivot': [['abs-max-min', 'builtins']],
  'standing-order': [['int-scratch', 'arrays']],
};
const GUIDED = ['add', 'product', 'small-difference'];
const CONTROL_WORDS = ['run', 'return', 'step', 'for', 'if', 'while', 'fast', 'reset', 'verify'];

function checkCondition(where, c, { tip = false } = {}) {
  if (c.state !== undefined) {
    assert.deepEqual(Object.keys(c).sort(), ['is', 'state'], `${where}: state condition keys`);
    assert.equal(c.state, 'view', where);
    assert.ok(['value', 'drift', 'log'].includes(c.is), where);
    return;
  }
  assert.ok(Object.hasOwn(EVENTS, c.on), `${where}: unknown event ${c.on}`);
  if (c.on === 'after-accept') assert.ok(tip, `${where}: after-accept is for tips only`);
  for (const k of Object.keys(c)) {
    if (k === 'on' || (tip && (k === 'id' || k === 'html'))) continue;
    assert.ok(k === 'source' || EVENTS[c.on].includes(k), `${where}: ${c.on} has no field ${k}`);
  }
  if (c.source !== undefined) new RegExp(c.source); // eslint-disable-line no-new
  if (c.on === 'fault' && c.kind !== undefined) assert.ok(FAULT_KINDS.includes(c.kind), `${where}: fault kind ${c.kind}`);
  if (c.on === 'run' && c.fault != null) assert.ok(FAULT_KINDS.includes(c.fault), `${where}: fault kind ${c.fault}`);
}

/** Placeholders in step/tip HTML must be {failedDeck} or a scalar output of the job's routines. */
function checkPlaceholders(where, html, job) {
  const scalars = new Set(job.routines.flatMap((r) => r.params.filter((p) => p.kind === 'scalar' && p.mode !== 'in').map((p) => p.name)));
  for (const [, name] of html.matchAll(/\{(\w+)\}/g)) {
    assert.ok(name === 'failedDeck' || scalars.has(name), `${where}: unknown placeholder {${name}}`);
  }
}

test('ch0–1: every card has acceptPlain; budget only where a real budget exists; ret is self-contained', () => {
  for (const job of mine) {
    assert.equal(typeof job.brief.acceptPlain, 'string', `${job.id}: acceptPlain`);
    const budgeted = job.id === 'ledger' || job.id === 'standing-order';
    assert.equal(typeof job.brief.budget === 'string', budgeted, `${job.id}: budget`);
    assert.ok(!/as above|as before|see above/i.test(job.brief.ret), `${job.id}: ret refers back`);
    assert.ok(!/\bfigures?\b|\btable\b|\bnought|answer sheet/i.test(cardText(job.brief).replace(/TABLE/g, '')), `${job.id}: card uses a non-glossary word`);
  }
});

test('ch0–1: deck names describe the deck (ONBOARDING §6.5)', () => {
  for (const job of mine) {
    const names = deckNames(job);
    assert.equal(new Set(names).size, names.length, `${job.id}: duplicate deck names`);
    for (const name of names) {
      assert.ok(name.length <= 24, `${job.id}: '${name}' is longer than 24 characters`);
      assert.equal(name, name.toLowerCase(), `${job.id}: '${name}' is not lowercase`);
      const words = name.split(/[^a-z]+/);
      for (const w of CONTROL_WORDS) assert.ok(!words.includes(w), `${job.id}: '${name}' contains '${w}'`);
    }
  }
});

test('ch0–1: hints and notes name only decks that exist', () => {
  // A deck is named in <em>…</em>; other emphasised phrases are fault messages or panel names.
  const notDecks = new Set(['s has no value', 'New in this job', 'division by zero', '{failedDeck}']);
  for (const job of mine) {
    const names = new Set(deckNames(job));
    const texts = [...job.hints, ...(job.notes?.steps || []).flatMap((s) => s.variants ? s.variants.map((v) => v.html) : [s.html]),
      ...(job.notes?.tips || []).map((t) => t.html)];
    for (const t of texts) {
      for (const [, em] of t.matchAll(/<em>([^<]*)<\/em>/g)) {
        assert.ok(names.has(em) || notDecks.has(em), `${job.id}: '${em}' is not a deck`);
      }
    }
  }
});

test('ch0–1: notes follow INTERFACES §2 (syntax compiles, conditions, points, steps)', () => {
  const ids = new Set();
  for (const job of mine) {
    const notes = job.notes;
    if (CANONICAL[job.id]) assert.ok(notes?.syntax, `${job.id}: needs a syntax box`);
    if (GUIDED.includes(job.id)) assert.ok(notes?.steps, `${job.id}: guided job needs steps`);
    if (!notes) continue;
    for (const k of Object.keys(notes)) assert.ok(['syntax', 'steps', 'tips'].includes(k), `${job.id}: notes.${k}`);
    const names = deckNames(job);
    for (const [i, item] of (notes.syntax || []).entries()) {
      const where = `${job.id} syntax ${i}`;
      for (const k of Object.keys(item)) assert.ok(['id', 'html', 'code', 'manual', 'routine'].includes(k), `${where}: key ${k}`);
      assert.ok(!ids.has(item.id), `${where}: duplicate id ${item.id}`); ids.add(item.id);
      const canon = CANONICAL[job.id]?.find(([id]) => id === item.id);
      if (canon) assert.equal(item.manual, canon[1], `${where}: manual section`);
      else assert.ok(item.id.startsWith(`${job.id}:`), `${where}: non-canonical id ${item.id}`);
      assert.ok(MANUAL_SECTION_IDS.includes(item.manual), `${where}: manual ${item.manual}`);
      const lines = item.code.split('\n');
      assert.ok(lines.length >= 1 && lines.length <= 4, `${where}: 1–4 lines`);
      const routine = item.routine ?? job.routines[0].name;
      assert.ok(job.routines.some((r) => r.name === routine), `${where}: routine ${routine}`);
      // Compiled exactly as written, with the job's real parameters, features and library.
      const s = new JobSession(job, { ...job.solutions.intended.sources, [routine]: item.code }, { library: referenceLibrary });
      assert.deepEqual(s.errors, [], `${where}: example does not compile`);
      for (const sol of Object.values(job.solutions)) {
        if (sol.expect === 'pass') assert.notEqual(item.code.trim(), (sol.sources[routine] || '').trim(), `${where}: example is an answer`);
      }
    }
    if (notes.steps) {
      assert.ok(GUIDED.includes(job.id), `${job.id}: steps only on the guided jobs`);
      assert.ok(notes.steps.length >= 2 && notes.steps.length <= 4, `${job.id}: 2–4 steps`);
      assert.ok(notes.steps.filter((s) => s.done.on === 'next').length <= 1, `${job.id}: at most one next step`);
      notes.steps.forEach((step, i) => {
        const where = `${job.id} step ${i + 1}`;
        for (const k of Object.keys(step)) assert.ok(['html', 'variants', 'point', 'done', 'needs', 'button'].includes(k), `${where}: key ${k}`);
        assert.ok((step.html === undefined) !== (step.variants === undefined), `${where}: exactly one of html / variants`);
        if (step.point) assert.ok(isPointTarget(step.point, names), `${where}: point ${step.point}`);
        checkCondition(where, step.done);
        if (step.needs) assert.ok(['run', 'failed-run'].includes(step.needs), where);
        if (step.button) assert.equal(step.done.on, 'next', `${where}: button only on a next step`);
        const texts = step.variants ? step.variants.map((v) => v.html) : [step.html];
        texts.forEach((t) => checkPlaceholders(where, t, job));
        if (step.variants) {
          step.variants.forEach((v, k) => {
            const last = k === step.variants.length - 1;
            assert.equal(v.when === undefined, last, `${where}: only the last variant has no when`);
            if (v.when) checkPlaceholders(where, Object.keys(v.when.out).map((n) => `{${n}}`).join(''), job);
          });
        }
      });
    }
    const tipIds = new Set();
    for (const tip of notes.tips || []) {
      assert.ok(!tipIds.has(tip.id), `${job.id}: duplicate tip ${tip.id}`); tipIds.add(tip.id);
      checkCondition(`${job.id} tip ${tip.id}`, tip, { tip: true });
      checkPlaceholders(`${job.id} tip ${tip.id}`, tip.html, job);
      if (tip.on === 'run' && tip.deck) assert.ok(names.includes(tip.deck), `${job.id} tip ${tip.id}: deck ${tip.deck}`);
    }
  }
});

test('0.0 ADD: first in Chapter 0, gates 0.1, and plays as ONBOARDING §7.2 describes', () => {
  const ch0 = jobs.filter((j) => j.chapter === 0);
  assert.equal(ch0[0].id, 'add');
  assert.equal(ch0[0].order, 0);
  assert.ok(!ch0[0].optional, 'ADD must not be optional, so 0.1 opens only after it');
  assert.equal(ch0[1].id, 'total');
  const job = jobById.add;
  assert.deepEqual(job.exports, [], 'ADD files nothing in the library');
  assert.deepEqual(deckNames(job), ['four numbers']);
  assert.equal(job.brief.reference['four numbers'].s, '107.5');
  const outS = (src) => {
    const s = new JobSession(job, { add: src }, { library: referenceLibrary });
    const r = s.startDeck(0, {}); r.run();
    return r.snapshot().s;
  };
  // The starter is the program the player first runs: not accepted.
  assert.equal(runJob(job, { add: job.routines[0].starter }, { library: referenceLibrary }).passed, false);
  // The one-term edit is accepted, and 107.5 is stored as 108 (step 3's first variant).
  assert.equal(outS(job.solutions.intended.sources.add), 108);
  assert.equal(job.notes.steps[2].variants[0].when.out.s, 108);
  // The other variant quotes the reversed order's result.
  assert.equal(outS('s = v[3] + v[2] + v[1] + v[0]\nreturn s\n'), 107);
  assert.match(job.notes.steps[2].variants[1].html, /gives 107\./);
});

test('0.2 PRODUCT: the first deck rounds as the tape step says', () => {
  const job = jobById.product;
  const s = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
  assert.equal(s.decks[0].name, 'three items');
  const r = s.startDeck(0, {}); r.run();
  assert.equal(r.snapshot().s, 8.64);
});

test('0.4 SMALL DIFFERENCE: the card\'s formula fails first on x = 40, which the steps describe', () => {
  const job = jobById['small-difference'];
  const r = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
  assert.equal(r.decks.find((d) => !d.ok).name, 'x = 40');
  assert.equal(job.notes.steps[1].needs, 'failed-run');
});

test('1.5 SMALL PIVOT: rows are on similar scales, as the card says (largest entries within 10×)', () => {
  const job = jobById['small-pivot'];
  const s = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
  for (const d of s.decks) {
    const big = d.inputs.A.map((row) => Math.max(...row.map(Math.abs)));
    assert.ok(Math.max(...big) <= 10 * Math.min(...big), `'${d.name}': row sizes ${big}`);
  }
});
