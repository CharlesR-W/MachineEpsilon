// What a player reads and aims at in chapter 5 of the Frames game: targets, hints, texts, and the split of
// SPECTRUM, LARGER into LAST ROW and the rest. That the listed solutions behave as marked is checked by
// scripts/frames-check.mjs ch05.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, jobById, judge } from '../src/frames/jobs.js';
import { offeredOf, checkOffered } from '../src/frames/tiles.js';

const jobs = JOBS.filter((j) => j.chapter === 5 && !j.hidden);
const TEXTS = ['task', 'does', 'fresh', 'accept', 'earns'];
const textsOf = (job) => [...TEXTS.map((k) => [k, job[k]]), ...job.hints.map((h, i) => [`hint ${i + 1}`, h])].filter(([, t]) => t);
const JOINED = ['aboveLeft', 'belowRight', 'aboveRight', 'belowLeft', 'hereDown', 'rightDown'];

test('chapter 5 has nine jobs, LAST ROW just before SPECTRUM, LARGER', () => {
  assert.deepEqual(jobs.map((j) => j.id), ['dominant', 'quotient', 'nearest', 'fast', 'no-shear', 'spectrum', 'three-diagonals', 'last-row', 'spectrum-larger']);
});

for (const job of jobs) {
  test(`${job.title}: targets the reference meets, on every test`, () => {
    for (const k of ['cycles', 'size', 'error']) assert.ok(Number.isFinite(job.par?.[k]) && job.par[k] > 0, `par.${k}`);
    assert.ok(job.par.error <= 1, 'an error above 1 does not pass');
    const v = judge(job, job.reference);
    assert.equal(v.ok, true);
    assert.ok(v.time <= job.par.cycles, `time ${v.time}`);
    assert.ok(v.size <= job.par.size, `size ${v.size}`);
    assert.ok(v.error <= job.par.error, `error ${v.error}`);
    const dearest = Math.max(...v.tests.map((t) => t.time));
    assert.ok(dearest <= 0.9 * job.maxCost, `under 10% room: ${dearest} of ${job.maxCost}`);
  });

  test(`${job.title}: texts and hints`, () => {
    for (const k of ['task', 'does', 'accept', 'earns']) assert.ok(typeof job[k] === 'string' && job[k].trim(), k);
    assert.ok(Array.isArray(job.views) && job.views.every((v) => ['tape', 'drift'].includes(v)));
    assert.ok(job.words.off && !/equation/.test(job.words.off + job.accept), 'the default words are about equations');
    assert.ok(job.hints.length === 2 || job.hints.length === 3);
    for (const h of job.hints) assert.ok(typeof h === 'string' && h.trim() && h.length < 400, `${h.length} characters: ${h}`);
    for (const [k, t] of textsOf(job)) assert.doesNotMatch(t, /<[a-z/]|&[a-z]+;/i, `${k} is plain text`);
  });

  test(`${job.title}: texts name only what the job offers`, () => {
    const off = offeredOf(job, JOBS);
    const calls = new Set([...off.funcs, ...off.tiles]);
    const arrays = new Set(job.params.filter((p) => p.kind !== 'num').map((p) => p.name));
    const joined = new Set(off.parts.map((p) => p.split('.')[1]));
    for (const [k, t] of textsOf(job)) {
      for (const [, name] of t.matchAll(/\b([A-Za-z]\w*)\(/g)) assert.ok(calls.has(name), `${k} calls ${name}`);
      for (const [, name, part] of t.matchAll(/\b([A-Za-z]\w*)\.([a-z]\w*)/g)) {
        assert.ok(arrays.has(name), `${k} names ${name}.${part}`);
        assert.ok(!JOINED.includes(part) || joined.has(part), `${k} names the joined part ${name}.${part}`);
      }
      if (/\bidentity\b/.test(t)) assert.ok(calls.has('identity'), k);
    }
    assert.deepEqual(checkOffered(job, job.reference, JOBS), []);
  });
}

test('a supplied program is described in the task of the job that offers it, and none is there only for a solution', () => {
  const supplied = Object.fromEntries(jobs.filter((j) => j.natives).map((j) => [j.id, Object.keys(j.natives)]));
  assert.deepEqual(supplied, { fast: ['shifted'], 'last-row': ['corner', 'qrstep'] });
  for (const [id, names] of Object.entries(supplied)) for (const n of names) assert.match(jobById(id).task, new RegExp(`\\b${n}\\(`), `${id}: ${n}`);
});

test('SPECTRUM, LARGER uses the tile LAST ROW earns', () => {
  assert.equal(jobById('last-row').routine, 'settle');
  assert.ok(offeredOf(jobById('spectrum-larger'), JOBS).tiles.includes('settle'));
  assert.ok(!offeredOf(jobById('last-row'), JOBS).tiles.includes('settle'));
});
