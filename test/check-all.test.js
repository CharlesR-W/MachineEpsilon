// Engine additions for RUN-checks-every-deck and the paused check (ONBOARDING §7.3, §6.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob } from '../src/engine/index.js';

const JOB = {
  id: 'check-all', precision: 3, features: [], library: [], dims: ['n'],
  routines: [{ name: 'total', params: [{ name: 'v', kind: 'vector', shape: ['n'], mode: 'in' }, { name: 's', kind: 'scalar', mode: 'out' }] }],
  tests() {
    return [
      { name: 'four', dims: { n: 4 }, inputs: { v: [1, 2, 3, 4] } },
      { name: 'one', dims: { n: 1 }, inputs: { v: [7.5] } },
      { name: 'three', dims: { n: 3 }, inputs: { v: [2.5, -1.25, 0.75] } },
      { name: 'two', dims: { n: 2 }, inputs: { v: [5, 5] } },
    ];
  },
  check(t, mem, info) {
    if (mem.s === undefined) return { ok: false, message: 's has no value' };
    const want = info.loaded.v.reduce((a, b) => a + b, 0);
    return { quantity: Math.abs(mem.s - want), tolerance: 0.05, label: 'error' };
  },
};
const GOOD = { total: 's = 0\nfor i in range(len(v)):\n  s = s + v[i]\nreturn s\n' };
const FOUR_ONLY = { total: 's = v[0] + v[1] + v[2] + v[3]\nreturn s\n' };

test('verify with an order runs every deck and reports them by index', () => {
  const s = new JobSession(JOB, GOOD);
  const v = s.verify({ order: [2, 0, 1, 3], stopAtFail: true, keep: 2 });
  v.advance(Infinity);
  assert.equal(v.result.passed, true);
  assert.equal(v.result.complete, true);
  assert.deepEqual(v.decks.map((d) => d.index), [2, 0, 1, 3]);
  assert.deepEqual(v.result.decks.map((d) => d.index), [0, 1, 2, 3]);
  assert.equal(v.failed, null);
  assert.equal(v.kept.index, 2);
  assert.equal(v.kept.memory().scalars[0].text, '2.00');
  const plain = runJob(JOB, GOOD);
  assert.equal(v.result.time, plain.time);
  assert.equal(v.result.error, plain.error);
  assert.equal(plain.complete, true);
});

test('stopAtFail stops at the first failed deck and keeps its run', () => {
  const s = new JobSession(JOB, FOUR_ONLY);
  const v = s.verify({ order: [0, 1, 2, 3], stopAtFail: true });
  v.advance(Infinity);
  assert.equal(v.result.passed, false);
  assert.equal(v.result.complete, false);
  assert.deepEqual(v.decks.map((d) => d.name), ['four', 'one']);
  assert.equal(v.failed.index, 1);
  assert.equal(v.failed.fault.kind, 'index');
  assert.equal(v.failed.finished, true);
  // without stopAtFail every deck still runs
  const all = s.verify();
  all.advance(Infinity);
  assert.equal(all.decks.length, 4);
  assert.equal(all.failed, null);
});

test('endFrame keeps the routine\'s variables after it returns, traced or not', () => {
  const s = new JobSession(JOB, GOOD);
  for (const tracing of [true, false]) {
    const run = s.startDeck(0, { tracing });
    assert.equal(run.endFrame(), null);
    run.run();
    const f = run.endFrame();
    assert.equal(f.routine, JOB.routines[0].name);
    const byName = Object.fromEntries(f.scalars.map((v) => [v.name, v]));
    assert.equal(byName.s.value, run.memory().scalars.find((v) => v.name === 's').value);
    assert.ok(f.scalars.some((v) => v.role === 'local' && v.type !== null), 'a local with its last value');
  }
});

test('checkLive sees the running sum before the routine returns it', () => {
  const s = new JobSession(JOB, GOOD);
  const run = s.startDeck(0);
  assert.deepEqual(run.checkLive(), { waiting: ['s'] });
  assert.equal(run.checkNow().ok, false);            // memory itself has no s until the routine returns
  run.step();                                        // s = 0
  const c = run.checkLive();
  assert.equal(c.waiting, undefined);
  assert.equal(c.quantity, 10);
  assert.equal(c.ok, false);
  run.run();
  assert.equal(run.checkLive().ok, true);
  assert.equal(run.checkLive().quantity, run.result.quantity);
});
