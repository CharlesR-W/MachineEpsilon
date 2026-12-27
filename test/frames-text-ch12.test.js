// Chapter 12's player text: every job on the list has par figures its reference meets, two or three hints,
// a task and a tile line, and names only what its palette offers. Table jobs state their per-value allowance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, judge } from '../src/frames/jobs.js';
import { testsOf } from '../src/frames/judge.js';
import { offeredOf, checkOffered } from '../src/frames/tiles.js';

const ch12 = JOBS.filter((j) => j.chapter === 12);
const shown = ch12.filter((j) => !j.hidden);
const textsOf = (j) => ['task', 'does', 'fresh', 'accept', 'earns'].map((k) => [k, j[k] || '']).concat((j.hints || []).map((h, i) => [`hint ${i + 1}`, h]));
/** Every function or tile name used anywhere in the game's jobs. */
const NAMES = new Set(JOBS.flatMap((j) => { const o = offeredOf(j, JOBS); return [...o.funcs, ...o.tiles]; }));

test('ANGLE is dropped from the list; the other nine jobs are shown, NEAR ONE among them', () => {
  assert.deepEqual(ch12.filter((j) => j.hidden).map((j) => j.id), ['angle']);
  assert.equal(shown.length, 9);
  assert.ok(shown.some((j) => j.id === 'near-one'));
});

for (const job of shown) {
  test(`${job.title}: par is three positive numbers, and the reference meets each`, () => {
    const v = judge(job, job.reference);
    assert.equal(v.ok, true, v.message);
    for (const k of ['cycles', 'size', 'error']) assert.ok(Number.isFinite(job.par?.[k]) && job.par[k] > 0, `par.${k}`);
    assert.ok(v.time <= job.par.cycles, `time ${v.time}`);
    assert.ok(v.size <= job.par.size, `size ${v.size}`);
    assert.ok(v.error <= job.par.error && job.par.error <= 1, `error ${v.error}`);
  });

  test(`${job.title}: a task, a tile line, views, and two or three hints under 400 characters`, () => {
    for (const k of ['task', 'does', 'accept']) assert.ok(typeof job[k] === 'string' && job[k].trim(), k);
    assert.ok(Array.isArray(job.views) && job.views.every((x) => ['tape', 'drift'].includes(x)), 'views');
    assert.ok(job.hints.length === 2 || job.hints.length === 3, 'two or three hints');
    for (const h of job.hints) assert.ok(typeof h === 'string' && h.trim() && h.length < 400, h);
    assert.ok(!job.hints.at(-1).trim().endsWith('?'), 'the last hint is not a question');
  });

  test(`${job.title}: the text names only what the palette offers, and the reference uses only that`, () => {
    const o = offeredOf(job, JOBS), arrays = new Set(job.params.filter((p) => p.kind !== 'num').map((p) => p.name));
    for (const [where, text] of textsOf(job)) {
      for (const [, name] of text.matchAll(/\b([a-z]+)\(/g)) if (NAMES.has(name)) assert.ok(o.funcs.includes(name) || o.tiles.includes(name), `${where}: ${name}`);
      for (const [, name] of text.matchAll(/\b(\w+)\.(?:here|above|below)\b/g)) assert.ok(arrays.has(name), `${where}: ${name}.here`);
      if (/\bstop if\b/i.test(text)) assert.ok(o.funcs.includes('stop if'), `${where}: stop if`);
      if (/\brepeat until\b/i.test(text)) assert.ok(o.loops.kinds.includes('until'), `${where}: repeat until`);
      if (/\bin a repeat\b/i.test(text)) assert.ok(o.loops.kinds.includes('repeat'), `${where}: repeat`);
    }
    assert.deepEqual(checkOffered(job, job.reference, JOBS), []);
  });

  if (testsOf(job)[0].values) test(`${job.title}: the text states how many values are tried and the cycles for each`, () => {
    const tests = testsOf(job), n = tests.reduce((s, t) => s + t.values.length, 0);
    assert.ok(job.task.includes(`${n.toLocaleString('en-US')} values`), `${n} values`);
    assert.ok(job.accept.includes(`at most ${(tests[0].cycleCap / tests[0].values.length).toLocaleString('en-US')} cycles`), 'cycles for each value');
  });
}
