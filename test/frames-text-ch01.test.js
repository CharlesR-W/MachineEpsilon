// frames-text-ch01.test.js — chapter 1 as the player meets it: targets, hints and text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, jobById, judge } from '../src/frames/jobs.js';
import { offeredOf } from '../src/frames/tiles.js';
import { PARTS, JOINS } from '../src/frames/lang.js';
import { testsOf } from '../src/frames/judge.js';

const jobs = JOBS.filter((j) => j.chapter === 1 && !j.hidden);
const FUNCS = [...new Set(JOBS.flatMap((j) => j.funcs))].filter((f) => /^[a-z]+$/.test(f) && !['sign', 'first'].includes(f)); // those two are English words too
const JOINED = new Set(Object.values(JOINS).flatMap((j) => Object.keys(j)));
const textsOf = (j) => ({ task: j.task, does: j.does, fresh: j.fresh ?? '', earns: j.earns, accept: j.accept, ...Object.fromEntries(j.hints.map((h, i) => [`hint ${i + 1}`, h])) });

/** The names in a text that the job does not offer: parts, functions, programs called and signs. */
function strangers(job, text) {
  const off = offeredOf(job, JOBS), out = [];
  const arrays = [...job.params, ...(job.routines || []).flatMap((r) => r.params)].filter((p) => p.kind !== 'num').map((p) => p.name);
  const own = [job.routine, ...(job.earnsTiles || [])];
  for (const [ref, name, part] of text.matchAll(/\b([A-Za-z]\w*)\.([a-z]\w*)/g)) {
    if (!arrays.includes(name) || !PARTS.includes(part) || (JOINED.has(part) && !off.parts.includes(ref))) out.push(ref);
  }
  for (const [, fn] of text.matchAll(/\b([a-z]\w*)\(/g)) if (![...off.funcs, ...off.tiles, ...own].includes(fn)) out.push(`${fn}(`);
  for (const f of FUNCS) if (new RegExp(`\\b${f}\\b`).test(text) && !off.funcs.includes(f)) out.push(f);
  for (const [sign] of text.matchAll(/[-−+*×/]=/g)) if (!off.signs.includes(sign.replace('−', '-').replace('×', '*'))) out.push(sign);
  return out;
}

test('ZERO is part of SMALL PIVOT', () => {
  assert.equal(jobById('zero'), undefined);
  const names = testsOf(jobById('small-pivot')).map((t) => t.name);
  assert.equal(names[0], 'tiny corner'); // before any zero: a division fault would hide what a tiny pivot does
  for (const n of ['zero in the corner', 'zero appears later', 'tiny corner above a minus']) assert.ok(names.includes(n), n);
  assert.equal(new Set(names).size, names.length);
});

test('the check for names finds what a job does not offer', () => {
  assert.deepEqual(strangers(jobById('triangle'), 'U.right * x.below, then U.here'), []);
  assert.deepEqual(strangers(jobById('triangle'), 'A.here, U.hereDown, argmax(x), b −= 1'), ['A.here', 'U.hereDown', 'argmax(', 'argmax', '−=']);
});

for (const job of jobs) {
  test(`${job.title}: targets`, () => {
    for (const k of ['cycles', 'size', 'error']) assert.ok(Number.isFinite(job.par?.[k]) && job.par[k] > 0, `par.${k}`);
    const v = judge(job, job.reference);
    assert.ok(v.ok);
    assert.ok(v.time <= job.par.cycles, `cycles ${v.time}`);
    assert.ok(v.size <= job.par.size, `size ${v.size}`);
    assert.ok(v.error <= job.par.error, `error ${v.error}`);
  });
  test(`${job.title}: hints and text`, () => {
    assert.ok(job.hints.length === 2 || job.hints.length === 3);
    for (const h of job.hints) assert.ok(typeof h === 'string' && h.trim() && h.length < 400, h);
    for (const k of ['task', 'does', 'earns']) assert.ok(job[k]?.trim(), k);
    assert.ok(Array.isArray(job.views) && job.views.every((v) => ['tape', 'drift'].includes(v)));
    const names = testsOf(job).map((t) => t.name);
    for (const [where, text] of Object.entries(textsOf(job))) {
      assert.deepEqual(strangers(job, text), [], where);
      assert.doesNotMatch(text, /<\w|&\w+;/, `${where}: the screen shows text as it is, without HTML`);
      for (const [, name] of text.matchAll(/"([^"]+)"/g)) assert.ok(names.includes(name), `${where}: no test is called "${name}"`);
    }
  });
}
