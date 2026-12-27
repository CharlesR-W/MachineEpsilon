// What a player reads and aims at in chapters 0, 3 and 7: targets, hints and texts of every Frames job there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, judge } from '../src/frames/jobs.js';
import { offeredOf } from '../src/frames/tiles.js';

const mine = JOBS.filter((j) => [0, 3, 7].includes(j.chapter) && !j.hidden);
const KNOWN_FUNCS = new Set(JOBS.flatMap((j) => j.funcs || []));
const TILES = new Set(JOBS.flatMap((j) => (j.earnsTiles || (j.routine ? [j.routine] : []))));
const PARTS = /\b([A-Za-z]\w*)\.(here|left|right|above|below|hereUp|hereBelow|hereRight|aboveLeft|belowRight|row|col|there|cross|next)\b/g;
const textsOf = (j) => [j.task, j.accept, j.fresh, ...(j.hints || [])].filter(Boolean);

test('ADD is part of DOT', () => {
  assert.ok(!JOBS.some((j) => j.id === 'add'));
  const dot = JOBS.find((j) => j.id === 'dot'), t = dot.tests().find((d) => d.name === 'small numbers, then 100');
  assert.deepEqual(t.inputs.x, [1.25, 2.5, 3.75, 100]);
});

for (const job of mine) {
  test(`${job.title}: targets the reference meets`, () => {
    const v = judge(job, job.reference);
    assert.ok(v.ok);
    for (const [key, got] of [['cycles', v.time], ['size', v.size], ['error', v.error]]) {
      assert.ok(Number.isFinite(job.par?.[key]) && job.par[key] > 0, `par.${key}`);
      assert.ok(got <= job.par[key], `${key}: the reference has ${got}, par is ${job.par[key]}`);
    }
  });

  test(`${job.title}: hints and texts`, () => {
    assert.ok(job.hints.length === 2 || job.hints.length === 3);
    for (const h of job.hints) assert.ok(typeof h === 'string' && h.trim() && h.length < 400, `${h.length} characters: ${h}`);
    for (const key of ['task', 'does', 'accept', 'earns']) assert.ok(job[key]?.trim(), key);
    assert.ok(Array.isArray(job.views) && job.views.every((x) => x === 'tape' || x === 'drift'));
    // the screen shows plain text: no HTML
    for (const s of [...textsOf(job), job.does, job.earns]) assert.doesNotMatch(s, /<\/?[a-z]+>|&\w+;/, s);
  });

  test(`${job.title}: texts name only what the job offers`, () => {
    const off = offeredOf(job, JOBS), names = new Set(job.params.map((p) => p.name));
    const offered = new Set([...off.funcs, ...off.tiles]), all = new Set([...KNOWN_FUNCS, ...TILES]);
    for (const s of textsOf(job)) {
      for (const [, f] of s.matchAll(/\b([A-Za-z]\w*)\(/g)) if (all.has(f)) assert.ok(offered.has(f), `${f}( is not offered: ${s}`);
      for (const [whole, a] of s.matchAll(PARTS)) assert.ok(names.has(a), `${whole}: no array ${a} here`);
      for (const [, sign] of s.matchAll(/ ([+\-−/]=) /g)) assert.ok(off.signs.includes(sign.replace('−', '-')), `${sign} is not offered: ${s}`);
    }
    // a test named in a hint is a test of the job
    const tests = new Set(job.tests().map((t) => t.name));
    const blocks = /^(steps outside a loop|loop over the .*|repeat)$/;
    for (const h of job.hints) for (const [, q] of h.matchAll(/"([^"]+)"/g)) assert.ok(tests.has(q) || blocks.test(q), `no test is called "${q}"`);
  });
}
