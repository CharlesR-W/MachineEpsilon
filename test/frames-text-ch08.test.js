// Chapter 8's player text: targets the reference meets, hints, and no name the job's palette lacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, MAIN_LINE, PUBLISHED } from '../src/frames/jobs.js';
import { offeredOf } from '../src/frames/tiles.js';
import { judgeJob } from '../src/frames/judge.js';
import { methods } from '../src/jobs/methods.js';

const shown = JOBS.filter((j) => j.chapter === 8 && !j.hidden);
const textsOf = (j) => ({ task: j.task, does: j.does, fresh: j.fresh, accept: j.accept, earns: j.earns, ...Object.fromEntries((j.hints || []).map((h, i) => [`hint ${i + 1}`, h])) });
const eachText = (fn) => { for (const j of shown) for (const [where, text] of Object.entries(textsOf(j))) fn(j, text || '', `${j.id}, ${where}`); };

test('chapter 8 shows 7 jobs; SHORT MEMORY is set aside', () => {
  assert.deepEqual(shown.map((j) => j.id).sort(), ['best-in-span', 'claimed-and-true', 'copies', 'many-shifts', 'one-way-flow', 'span', 'three-vectors']);
  assert.equal(PUBLISHED.find((j) => j.id === 'short-memory').hidden, true);
});

test('chapter 8: par has three positive numbers, and the reference is at or under each', () => {
  for (const j of shown) {
    const v = judgeJob(j, j.reference, { jobs: JOBS });
    assert.ok(v.ok, `${j.id}: ${v.message}`);
    const got = { cycles: v.time, size: v.size, error: Math.max(...v.tests.map((t) => t.error)) };
    assert.deepEqual(Object.keys(j.par).sort(), ['cycles', 'error', 'size'], j.id);
    for (const [k, x] of Object.entries(j.par)) {
      assert.ok(Number.isFinite(x) && x > 0, `${j.id}: par.${k} is ${x}`);
      assert.ok(got[k] <= x, `${j.id}: ${k} ${got[k]} is over par ${x}`);
    }
    // 10% of room or more on every test
    for (const t of v.tests) if (t.cap) assert.ok(t.time <= 0.9 * t.cap, `${j.id}, ${t.name}: ${t.time} of ${t.cap}`);
  }
});

test('chapter 8: task, does, accept and hints are written, as plain text', () => {
  for (const j of shown) {
    for (const k of ['task', 'does', 'accept', 'earns']) assert.ok(typeof j[k] === 'string' && j[k].trim(), `${j.id}: ${k}`);
    assert.ok(Array.isArray(j.views) && j.views.every((v) => ['tape', 'drift'].includes(v)), `${j.id}: views`);
    assert.ok(j.hints.length === 2 || j.hints.length === 3, `${j.id}: ${j.hints.length} hints`);
    for (const h of j.hints) assert.ok(typeof h === 'string' && h.trim() && h.length < 400, `${j.id}: a hint of ${h.length} characters`);
  }
  eachText((j, text, at) => assert.doesNotMatch(text, /<\/?[a-z]+>|&[a-z]+;/i, at)); // the screen shows text, not HTML
});

test('chapter 8: every tile, function, part, loop and test named in the text is there for the player', () => {
  // names that are not also English words, wherever they stand; the others only as a call, name(…)
  const names = [...new Set(JOBS.flatMap((j) => [j.routine, ...(j.earnsTiles || []), ...Object.keys(j.natives || {})]).filter(Boolean))];
  const distinct = names.filter((n) => /[A-Z]/.test(n) || ['arnoldi', 'lanczos', 'gmres', 'gcr', 'givens', 'lufactor', 'lusolve', 'backsolve', 'lowersolve', 'pcg', 'sor', 'svd'].includes(n));
  eachText((j, text, at) => {
    const o = offeredOf(j, JOBS), arrays = new Set(j.params.filter((p) => p.kind !== 'num').map((p) => p.name));
    const ok = new Set([...o.tiles, ...o.funcs, j.routine]);
    for (const [, name] of text.matchAll(/\b([a-zA-Z]\w+)\(/g)) assert.ok(ok.has(name), `${at}: ${name}(…) is not offered`);
    for (const n of distinct) if (new RegExp(`\\b${n}\\b`).test(text)) assert.ok(ok.has(n), `${at}: ${n} is not offered`);
    for (const [whole, array, part] of text.matchAll(/\b([A-Za-z]\w*)\.(here\w*|left|right|above|below\w*)\b/g)) {
      assert.ok(arrays.has(array), `${at}: ${whole}, and the job has no ${array}`);
      if (/^(here|below)[A-Z]/.test(part)) assert.ok(o.parts.includes(whole), `${at}: ${whole} is not offered`);
    }
    for (const [whole, how, of] of text.matchAll(/loop over the (columns|rows|entries) of ([A-Za-z]\w*)/gi)) {
      assert.ok(arrays.has(of) && o.loops.kinds.includes({ columns: 'cols', rows: 'rows', entries: 'rows' }[how]), `${at}: ${whole}`);
    }
    for (const [, name] of text.matchAll(/"([^"]+)"/g)) assert.ok(j.tests().some((t) => t.name === name), `${at}: no test "${name}"`);
  });
});

test('chapter 8: a method is named only once a main-line job has taught it, or in the last hint', () => {
  eachText((j, text, at) => {
    if (at.endsWith(`hint ${j.hints.length}`)) return;
    const plain = offeredOf(j, JOBS).tiles.concat(j.routine || []).reduce((s, n) => s.replace(new RegExp(`\\b${n}\\b`, 'g'), ''), text);
    const here = JOBS.indexOf(j);
    for (const m of methods) {
      const taught = MAIN_LINE.includes(m.job) && JOBS.findIndex((x) => x.id === m.job) < here;
      if (!taught) assert.doesNotMatch(plain, m.re, `${at}: ${m.name}`);
    }
  });
});

test('SPAN says that A is hidden, and what Q and H must satisfy; MANY SHIFTS says what is supplied', () => {
  const text = (id) => shown.find((j) => j.id === id).fresh;
  for (const re of [/A is hidden/, /k calls/, /b \/ \|b\|, with a plus sign/, /just under the diagonal: a length/]) assert.match(text('span'), re);
  assert.match(text('many-shifts'), /supplied.*tridiagonalSolve/);
});
