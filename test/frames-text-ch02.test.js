// Chapter 2 in Frames: every visible job has targets its own program reaches, and hints and text that
// name only what its palette offers. NO ROOTS is part of HALF, and INVERSE is hidden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, jobById, judge } from '../src/frames/jobs.js';
import { FUNCS, JOINS } from '../src/frames/lang.js';
import { offeredOf } from '../src/frames/tiles.js';

const chapter = JOBS.filter((j) => j.chapter === 2);
const visible = chapter.filter((j) => !j.hidden);
const joined = new Set(Object.values(JOINS).flatMap((m) => Object.keys(m)));
const tileNames = new Set(JOBS.flatMap((j) => j.earnsTiles ?? (j.routine ? [j.routine] : [])));

test('chapter 2: BAND, ARROW and HALF are shown, INVERSE is hidden, NO ROOTS is part of HALF', () => {
  assert.deepEqual(visible.map((j) => j.id), ['band', 'arrow', 'half']);
  assert.equal(jobById('inverse').hidden, true);
  assert.ok(!JOBS.some((j) => j.id === 'no-roots'));
  const names = jobById('half').tests().map((t) => t.name);
  assert.equal(names.length, 22);
  assert.equal(new Set(names).size, names.length, 'test names are distinct');
  assert.ok(names.includes('first diagonal negative'));
});

for (const job of visible) {
  test(`${job.title}: the reference is at or under each target`, () => {
    const v = judge(job, job.reference);
    assert.equal(v.ok, true, v.message);
    for (const k of ['cycles', 'size', 'error']) assert.ok(job.par[k] > 0, k);
    assert.ok(v.time <= job.par.cycles, `cycles ${v.time}`);
    assert.ok(v.size <= job.par.size, `size ${v.size}`);
    assert.ok(v.error <= job.par.error, `error ${v.error}`);
  });

  test(`${job.title}: text and hints are complete and name only what the palette offers`, () => {
    for (const k of ['task', 'does', 'accept', 'earns']) assert.ok(typeof job[k] === 'string' && job[k].trim(), k);
    assert.ok(job.hints.length === 2 || job.hints.length === 3);
    for (const h of job.hints) assert.ok(typeof h === 'string' && h.trim() && h.length < 400, `${h.length} characters: ${h}`);
    assert.deepEqual(job.views, []);
    const o = offeredOf(job, JOBS);
    const own = new Set([...(job.earnsTiles ?? []), job.routine, ...(job.routines ?? []).map((r) => r.name)]);
    for (const text of [job.task, job.does, job.fresh, ...job.hints]) {
      for (const fn of FUNCS) if (new RegExp(`\\b${fn}\\(`).test(text)) assert.ok(o.funcs.includes(fn), `${fn} in: ${text}`);
      for (const [, part] of text.matchAll(/\b[A-Za-z]\.([A-Za-z]+)/g)) if (joined.has(part)) assert.ok(o.parts.includes(part), `${part} in: ${text}`);
      for (const [, name] of text.matchAll(/\b([a-z]\w*)\(/g)) if (tileNames.has(name) && !own.has(name)) assert.ok(o.tiles.includes(name), `${name} in: ${text}`);
    }
  });
}
