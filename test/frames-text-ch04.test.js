// Chapter 4 as the player meets it: targets, hints and text of every job, names the palette does not
// offer, and the interface of mirror and householderQR for a column that is zero (or zero below its top).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, judge } from '../src/frames/jobs.js';
import { offeredOf } from '../src/frames/tiles.js';
import { once } from '../src/frames/kit.js';

const byId = (id) => JOBS.find((j) => j.id === id);
const ours = JOBS.filter((j) => j.chapter === 4 && !j.hidden);
const FIELDS = ['task', 'does', 'fresh', 'accept', 'earns'];

test('chapter 4: eight jobs, ROTATE merged into TURN, CURVE after NEARLY PARALLEL', () => {
  assert.deepEqual(ours.map((j) => j.id), ['square-up', 'mirror', 'mirrors', 'turn', 'staircase', 'survey', 'nearly-parallel', 'curve']);
});

for (const job of ours) {
  test(`${job.title}: par is three positive numbers, and the reference is at or under each`, () => {
    const v = judge(job, job.reference), { cycles, size, error } = job.par;
    for (const x of [cycles, size, error]) assert.ok(Number.isFinite(x) && x > 0, `${x}`);
    assert.equal(v.ok, true);
    assert.ok(v.time <= cycles, `${v.time} cycles`);
    assert.ok(v.size <= size, `size ${v.size}`);
    assert.ok(v.error <= error, `error ${v.error}`);
  });
  test(`${job.title}: two or three hints under 400 characters, task, does and views`, () => {
    assert.ok(job.hints.length === 2 || job.hints.length === 3);
    for (const h of job.hints) assert.ok(typeof h === 'string' && h.trim() && h.length < 400, `${h.length}: ${h}`);
    for (const k of ['task', 'does']) assert.ok(typeof job[k] === 'string' && job[k].trim(), k);
    assert.ok(Array.isArray(job.views) && job.views.every((x) => ['tape', 'drift'].includes(x)));
    assert.ok(!job.hints.at(-1).trim().endsWith('?'));
  });
  test(`${job.title}: hints and text use only names the job offers, and test names it has`, () => {
    const o = offeredOf(job, JOBS), own = (job.routines ?? []).map((r) => r.name);
    const arrays = new Set(job.params.filter((p) => p.kind !== 'num').map((p) => p.name));
    const callable = new Set([...o.funcs, ...o.tiles, ...own, job.routine]);
    const everyName = new Set([...JOBS.map((j) => j.routine).filter(Boolean), ...JOBS.flatMap((j) => j.funcs || [])]);
    const joined = ['hereDown', 'hereUp', 'hereLeft', 'hereRight', 'rightDown'];
    const tests = new Set(job.tests().map((t) => t.name));
    // rotatecols is named once, in what TURN earns: STAIRCASE and chapter 5 offer rotaterows and rotatecols
    const texts = [...job.hints, ...FIELDS.filter((k) => job[k] && !(job.id === 'turn' && k === 'earns')).map((k) => job[k])];
    for (const text of texts) {
      for (const [, a, part] of text.matchAll(/\b([A-Za-z]\w*)\.([a-z]\w*)/g)) {
        assert.ok(arrays.has(a), `${a}.${part}: no such array`);
        if (joined.includes(part)) assert.ok(o.parts.includes(`${a}.${part}`), `${a}.${part} is not offered`);
      }
      for (const [, f] of text.matchAll(/\b([A-Za-z]\w*)\(/g)) assert.ok(callable.has(f), `${f}( is not offered`);
      // tile and function names that are not also English words
      for (const [w] of text.matchAll(/\b[a-z]+(?:[A-Z]\w*|rows|cols)\b/g)) if (everyName.has(w)) assert.ok(callable.has(w), `${w} is not offered`);
    }
    for (const h of job.hints) for (const [, name] of h.matchAll(/"([^"]+)"/g)) assert.ok(tests.has(name), `no test is called "${name}"`);
  });
}

test('mirror and householderQR: a zero column and one already zero below its top entry are tested, and pass', () => {
  const zero = byId('mirror').tests().find((t) => t.name === 'x all zero');
  assert.ok(zero.inputs.x.every((x) => x === 0));
  const need = { mirror: ['x all zero', 'on the axis', 'zeros below first(x) < 0'], mirrors: ['column 2 all zero', 'column 1 zero below its top entry'] };
  for (const [id, names] of Object.entries(need)) {
    const v = judge(byId(id), byId(id).reference);
    for (const n of names) assert.equal(v.tests.find((t) => t.name === n)?.ok, true, `${id}: ${n}`);
  }
});

test('a mirror that only just passes serves TRIANGLE BY MIRRORS and TRIDIAGONAL', () => {
  const job = byId('mirror');
  for (const two of ['1.99994', '2.00003']) {
    const mine = [once(...job.reference[0].orders.slice(0, -1), `beta = ${two} / (v' * v)`)];
    const v = judge(job, mine);
    assert.ok(v.ok && v.error > 0.8, `${two}: ${v.error}`);
    for (const id of ['mirrors', 'three-diagonals']) {
      const w = judge(byId(id), byId(id).reference, { mirror: { accepted: mine } });
      assert.equal(w.ok, true, `${id} with ${two}: ${w.error}`);
    }
  }
});
