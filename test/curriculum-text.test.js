import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob, signature } from '../src/engine/index.js';
import { jobs } from '../src/jobs/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { cardText, isCard } from '../src/jobs/card.js';
import { campaignMethods, methodNames } from './helpers-method-names.js';

const fields = new Set(['summary', 'task', 'accept', 'limit', 'inputs', 'detail', 'reference']);
const options = { library: referenceLibrary };
const names = new Map(jobs.map(job => [job, new JobSession(job, {}, options).decks.map(d => d.name)]));
const controlWords = new Set(['run', 'return', 'step', 'for', 'if', 'while', 'reset']);
const plain = html => html.replace(/<[^>]+>/g, '').replace(/&[a-z]+;|&#\d+;/gi, ' ').trim();
const sentences = html => (plain(html).match(/[.!?](?=\s+[A-Z(]|\s*$)/g) || []).length;

// LOWER and NO ROOTS emphasise these machine fault descriptions.
const faults = new Set(['division by zero', 'square root of a negative']);

function checkHint(job, hint) {
  assert.equal(typeof hint, 'string', job.id);
  const text = hint.replace(/\s+/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
  // Plain quotes also delimit picture titles and machine messages. Only a test label
  // introduces a quoted test name. Emphasis is the campaign's usual test-name markup.
  for (const match of text.matchAll(/<em>([^<]*)<\/em>|\b(?:test|deck)\s+["“]([^"”]+)["”]/gi)) {
    const name = match[1] ?? match[2];
    if (match[1] && faults.has(name)) continue;
    const named = jobs.some(other => names.get(other).includes(name) &&
      (other === job || text.includes(other.title)));
    assert.ok(named, `${job.id}: hint names missing test '${name}'`);
  }
}

function checkJob(job) {
  const b = job.brief;
  assert.ok(isCard(b), job.id);
  for (const key of Object.keys(b)) assert.ok(fields.has(key), `${job.id}: unknown field ${key}`);
  assert.ok([...b.summary].length <= 60 && !/\.\s*$/.test(b.summary), `${job.id}: ${b.summary}`);
  assert.ok(b.task.trim(), `${job.id}: empty task`);
  assert.ok(Array.isArray(job.hints) && job.hints.length <= 3, `${job.id}: hints`);
  const early = [job.title, cardText(b), ...job.hints.slice(0, -1)].join('\n');
  for (const re of campaignMethods) assert.doesNotMatch(early, re, job.id);
  for (const re of methodNames[job.chapter] || []) {
    assert.doesNotMatch(early, re, job.id);
    for (const item of job.intro || []) {
      assert.doesNotMatch([item.name, item.text, item.code].join('\n'), re, `${job.id}: intro ${item.name}`);
    }
  }
  assert.ok(!('notes' in job), job.id);
  const track = [10, 12].includes(job.chapter);
  if (track) {
    assert.ok(job.hints.length >= 2, job.id);
    for (const field of ['task', 'accept', 'limit', 'inputs']) {
      if (b[field]) assert.ok(sentences(b[field]) <= 2, `${job.id}: long ${field}`);
    }
  }
  for (const hint of job.hints) {
    checkHint(job, hint);
    if (track) assert.ok([1, 2].includes(sentences(hint)), `${job.id}: hint length`);
    if ([5, 6].includes(job.chapter)) {
      assert.ok((plain(hint).match(/[.?!](?=\s|$)/g) || []).length <= 2, `${job.id}: long hint`);
    }
  }
  if ('intro' in job) assert.ok(Array.isArray(job.intro), job.id);
  for (const item of job.intro || []) {
    assert.deepEqual(Object.keys(item).sort(), ['code', 'name', 'text'], job.id);
    if (track || job.chapter === 4) assert.ok(item.code.split('\n').length <= 4, `${job.id}: long example`);
    if (track) {
      assert.ok(sentences(item.text) <= 2, `${job.id}: long introduction`);
      for (const sol of Object.values(job.solutions).filter(s => s.expect === 'pass')) {
        for (const source of Object.values(sol.sources)) assert.notEqual(item.code.trim(), source.trim(), `${job.id}: example is an answer`);
      }
    }
    for (const k of ['name', 'text', 'code']) assert.ok(typeof item[k] === 'string' && item[k].trim(), `${job.id}: intro ${k}`);
    // an example is a fragment: it may leave out the routine's results (set and returned at the end),
    // which are added before compiling
    const compiles = job.routines.some(r => {
      const results = signature(job, r.name).results.map(x => x.name);
      const ret = results.length ? `\nreturn ${results.join(', ')}` : '';
      const set = results.map(x => `\n${x} = 0`).join('');
      return [item.code, item.code + ret, item.code + set + ret].some(code => {
        const { errors } = new JobSession(job, { ...job.solutions.intended.sources, [r.name]: code }, options);
        return !errors.length;
      });
    });
    assert.ok(compiles, `${job.id}: intro '${item.name}' compiles in no routine\n${item.code}`);
  }
  assert.equal(new Set(names.get(job)).size, names.get(job).length, `${job.id}: duplicate deck names`);
  for (const name of names.get(job)) {
    assert.doesNotMatch(name, /^\d/, `${job.id}: ${name}`);
    if ([4, 5, 6, 10, 12].includes(job.chapter)) assert.ok(name.length <= 24 && name === name.trim(), `${job.id}: ${name}`);
    if (track || job.chapter === 4) assert.ok(!controlWords.has(name.split(/[ ,]/)[0]), `${job.id}: ${name}`);
    if (job.chapter === 4) assert.doesNotMatch(name, /^(?:fast|verify)\b|\b(figures?|tables?|sheet|noughts?)\b/i, job.id);
  }
  for (const sol of Object.values(job.solutions)) {
    if (sol.failsOn) assert.ok(names.get(job).includes(sol.failsOn), `${job.id}: failsOn '${sol.failsOn}'`);
  }
}

for (const job of jobs) test(`campaign text: ${job.id}`, () => checkJob(job));

test('a hint naming a missing test is rejected', () => {
  for (const hint of ['Try <em>made-up deck</em>.', 'Try the test “made-up deck”.']) {
    assert.throws(() => checkHint(jobs[0], hint), /missing test 'made-up deck'/);
  }
});

test('campaign: check messages have no e-notation, and after ADD say how ERROR is formed', () => {
  const eNotation = /\d(\.\d+)?e[-+]?\d/i;
  for (const job of jobs) {
    for (const [label, sol] of Object.entries(job.solutions)) {
      const r = runJob(job, sol.sources, { library: referenceLibrary });
      for (const d of r.decks) {
        if (d.fault || d.driverFailure) continue;
        const text = `${d.label ?? ''} ${d.message ?? ''}`;
        assert.ok(!eNotation.test(text), `${job.id}/${label} deck '${d.name}': ${text}`);
        if (d.quantity == null || d.tolerance == null) continue;
        if (job.id !== 'add') assert.match(d.message, /(×|times|over) the tolerance/, `${job.id}/${label} deck '${d.name}': no tolerance clause`);
        else assert.doesNotMatch(d.message, /ERROR/, `${job.id}: ADD does not show ERROR`);
      }
    }
  }
});

test('an intro example must compile once its final return is added', () => {
  const add = jobs.find(j => j.id === 'add');
  assert.throws(() => checkJob({ ...add, intro: [{ name: 'x', text: 'y', code: 's = 1e999' }] }), /compiles in no routine/);
});
