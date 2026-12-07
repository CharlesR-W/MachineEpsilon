// Interfaces: signatures, card objects (docs/redesign/INTERFACES.md §3), the manual's parts, the expansion (docs/rework/INTERFACES.md §9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signature } from '../src/engine/index.js';
import { card, cardText, isCard } from '../src/jobs/card.js';
import { jobs } from '../src/jobs/index.js';
import { MANUAL } from '../src/ui/manual-text.js';
import { IN, OUT, VEC, MAT, makeJob } from './helpers.js';

test('signature lists arguments, array modes and ordered scalar results', () => {
  const job = makeJob({ dims: { n: 3 }, params: [
    MAT('A', 'inout'), OUT('c'), VEC('b', 'in'), VEC('x', 'out'), IN('k', 'int'), OUT('s', 'int'),
  ] });
  assert.deepEqual(signature(job, 'main'), {
    def: 'def main(A, b, x, k):',
    params: [
      { name: 'A', kind: 'matrix', type: 'real', mode: 'inout' },
      { name: 'b', kind: 'vector', type: 'real', mode: 'in' },
      { name: 'x', kind: 'vector', type: 'real', mode: 'out' },
      { name: 'k', kind: 'scalar', type: 'int', mode: 'in' },
    ],
    results: [{ name: 'c', type: 'real' }, { name: 's', type: 'int' }],
  });
});

test('card: structured, frozen, validated', () => {
  const c = card({ summary: 'Copy the vector', task: 'Copy <code>v</code>.', inputs: 'Four entries.',
    limit: 'Eight cycles.', accept: 'All entries match.', detail: '<p>One test.</p>', reference: { 'one deck': { s: '107.5' } } });
  assert.ok(isCard(c) && Object.isFrozen(c) && Object.isFrozen(c.reference['one deck']));
  assert.deepEqual(cardText(c).split('\n'), [c.summary, c.task, c.accept, c.limit, c.inputs, c.detail, 'one deck: s = 107.5']);
  assert.throws(() => `${c}`, /cardText/);
  assert.throws(() => card({ summary: 'Copy.', task: 'OK' }), /summary/);
  assert.throws(() => card({ summary: 'x'.repeat(61), task: 'OK' }), /summary/);
  for (const old of ['from', 'body', 'given', 'ret', 'acceptPlain', 'budget', 'note', 'acceptedNote']) {
    assert.throws(() => card({ summary: 'Copy', task: 'OK', [old]: 'x' }), /unknown field/, old);
  }
  assert.throws(() => card({ summary: 'Copy' }), /task/);
  assert.throws(() => card({ summary: 'Copy', task: 'T', reference: { d: 3 } }), /reference/);
  assert.equal(isCard('<p>x</p>'), false);
  for (const j of jobs) assert.ok(isCard(j.brief), j.id);
});

test('manual: three parts in manual-text.js', () => {
  assert.deepEqual(MANUAL.map((p) => p.id), ['machine', 'python', 'rules']);
  for (const p of MANUAL) {
    assert.equal(typeof p.title, 'string', p.id);
    assert.equal(typeof p.html, 'string', p.id);
    assert.ok(p.html.trim().length > 0, p.id);
  }
  const src = readFileSync(new URL('../src/ui/manual.js', import.meta.url), 'utf8');
  assert.match(src, /from '\.\/manual-text\.js'/);
});

// =================================================================== expansion (INTERFACES §9)
const demo = await import('../src/jobs/ch99-demo.js');
const campaign = await import('../src/jobs/index.js');
const { VIEW_KINDS } = await import('../src/ui/view-model.js');
const { validateViews } = await import('../src/engine/index.js');
const { runJob, validateJob } = await import('../src/engine/index.js');

/** The chapter fields of INTERFACES §9.1, checked for a set of chapters and their jobs: a list of problems. */
function chapterProblems(chapters, jobList) {
  const out = [], numbers = new Set(), slugs = new Set();
  const core = new Set(chapters.filter((c) => c.track === undefined).map((c) => c.number));
  const afterBad = (v) => {
    const list = Array.isArray(v) ? v : [v];
    if (!list.length || list.some((n) => !Number.isInteger(n))) return 'must be a core chapter number or a list of them';
    const off = list.find((n) => !core.has(n));
    return off === undefined ? null : `names chapter ${off}, which is not a core chapter`;
  };
  for (const c of chapters) {
    if (numbers.has(c.number)) out.push(`chapter number ${c.number} is used twice`);
    numbers.add(c.number);
    if (c.track !== undefined) {
      if (typeof c.track !== 'string' || !/^[a-z][a-z0-9-]*$/.test(c.track)) out.push(`chapter ${c.number}: track must be a slug`);
      else if (c.track === 'core') out.push(`chapter ${c.number}: 'core' is reserved`);
      else if (slugs.has(c.track)) out.push(`chapter ${c.number}: track '${c.track}' is used twice`);
      slugs.add(c.track);
    }
    if (c.after !== undefined) {
      if (c.track === undefined) out.push(`chapter ${c.number}: a core chapter has no 'after'`);
      else { const why = afterBad(c.after); if (why) out.push(`chapter ${c.number}: after ${why}`); }
    }
  }
  for (const j of jobList) {
    const ch = chapters.find((c) => c.number === j.chapter);
    if (!ch) { out.push(`${j.id}: chapter ${j.chapter} is not declared`); continue; }
    if (j.after !== undefined) {
      if (ch.track === undefined) out.push(`${j.id}: a core job has no 'after'`);
      else { const why = afterBad(j.after); if (why) out.push(`${j.id}: after ${why}`); }
    }
  }
  return out;
}

test('chapters: track and after are well formed in the campaign and in the demonstration chapters', () => {
  // the campaign as it ships, whatever tracks it has by now
  assert.deepEqual(chapterProblems(campaign.chapters, campaign.jobs), []);
  for (const c of campaign.chapters.filter((x) => x.number <= 7)) assert.equal(c.track, undefined, `Chapter ${c.number} is core`);
  // the campaign as ?demo shows it: the core with the demonstration tracks in place of the real ones
  const shown = demo.withDemo(campaign.chapters, campaign.jobs);
  const all = shown.chapters;
  assert.deepEqual(chapterProblems(shown.chapters, shown.jobs), []);
  assert.ok(shown.chapters.filter((c) => c.track !== undefined).every((c) => demo.chapters.includes(c)), 'no real track is mixed in');
  assert.equal(new Set(shown.jobs.map((j) => j.id)).size, shown.jobs.length, 'job ids are unique');
  // the demonstration fills the board to twenty chapters, with every form of `after`
  assert.equal(new Set(all.map((c) => c.number)).size, 8 + demo.chapters.length);
  assert.equal(demo.chapters.length, 12);
  assert.ok(demo.chapters.some((c) => typeof c.after === 'number'));
  assert.ok(demo.chapters.some((c) => Array.isArray(c.after) && c.after.length === 3));
  assert.ok(demo.chapters.some((c) => c.after === undefined));
  assert.ok(demo.jobs.some((j) => j.after !== undefined));
  // the checker itself
  const core = [{ number: 0 }, { number: 1 }];
  assert.match(chapterProblems([...core, { number: 8, track: 'core' }], [])[0], /reserved/);
  assert.match(chapterProblems([...core, { number: 8, track: 'a', after: [3] }], [])[0], /not a core chapter/);
  assert.match(chapterProblems([...core, { number: 8, track: 'a', after: '1' }], [])[0], /core chapter number/);
  assert.match(chapterProblems([{ number: 0, after: 0 }], [])[0], /a core chapter has no 'after'/);
  assert.match(chapterProblems([...core, { number: 8, track: 'a' }, { number: 9, track: 'a' }], [])[0], /used twice/);
  assert.match(chapterProblems(core, [{ id: 'x', chapter: 1, after: 0 }])[0], /a core job has no 'after'/);
  assert.match(chapterProblems([...core, { number: 8, track: 'a' }], [{ id: 'x', chapter: 8, after: [8] }])[0], /not a core chapter/);
});

test('demonstration chapter: its jobs are valid, their solutions behave as declared, and their views are sound', () => {
  for (const job of demo.jobs) {
    assert.doesNotThrow(() => validateJob(job), job.id);
    assert.deepEqual(validateViews(job), [], job.id);
    for (const [name, s] of Object.entries(job.solutions || {})) {
      const r = runJob(job, s.sources);
      assert.equal(r.passed, s.expect === 'pass', `${job.id} / ${name}: expected ${s.expect}`);
    }
  }
  assert.deepEqual([...VIEW_KINDS], ['spy', 'heat', 'trace', 'plot', 'ticks', 'field', 'store']);
  // the demonstration does not ship: index.html loads it only with ?demo, and the campaign does not import it
  assert.ok(!readFileSync(new URL('../src/jobs/index.js', import.meta.url), 'utf8').includes('ch99-demo'));
  assert.match(readFileSync(new URL('../src/ui/main.js', import.meta.url), 'utf8'), /has\('demo'\)[^\n]*\n?[^\n]*ch99-demo|ch99-demo/);
});

test('views of the expansion: the interface document and API §10.6 describe every kind and key', async () => {
  // §9 is in the interface document, with each view kind and the new chapter fields
  const doc = readFileSync(new URL('../docs/rework/INTERFACES.md', import.meta.url), 'utf8');
  assert.match(doc, /^## 9\. /m);
  // the schema of views has one reference, API §10.6: it names every kind and every key the validator accepts, and §9.4 points to it
  const api = readFileSync(new URL('../src/engine/API.md', import.meta.url), 'utf8');
  const ref = api.slice(api.indexOf('### 10.6 Views'), api.indexOf('### 10.7 '));
  const { VIEW_KEYS } = await import('../src/engine/views.js');
  for (const k of VIEW_KINDS) assert.ok(ref.includes(`\`${k}\``), `API §10.6 names the view kind ${k}`);
  for (const [kind, keys] of Object.entries(VIEW_KEYS)) for (const key of keys) assert.ok(new RegExp(`\`${key}\\??[\`:]|[{ ,]${key}\\??:`).test(ref), `API §10.6 documents '${key}' of ${kind}`);
  const s94 = doc.slice(doc.indexOf('### 9.4 Views'), doc.indexOf('### 9.5 '));
  assert.match(s94, /API\.md` §10\.6/);
  assert.ok(!/\| `spy` \|/.test(doc), 'INTERFACES does not carry a second copy of the schema table');
  for (const word of ['`track`', '`after`', 'memory-hierarchy', 'engine-adapter.js']) assert.ok(doc.includes(word), word);
});
