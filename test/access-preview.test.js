import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession } from '../src/engine/index.js';
import { makeJob, IN, OUT, MAT, VEC } from './helpers.js';

const empty = { scalarReads: [], scalarWrites: [], indexOnly: [], cellReads: [], cellWrites: [] };
const cell = (array, i, j = null, index = i) => ({ array, i, j, index });

function deck(src, params, inputs, cfg = {}) {
  const job = { ...makeJob({ params, inputs, ...cfg }), store: { lines: 2, words: 2, miss: 3 } };
  const session = new JobSession(job, { main: src, ...cfg.sources });
  assert.deepEqual(session.errors, []);
  return session.startDeck(0, { tracing: cfg.tracing ?? true });
}

test('preview follows nested indices, reports augmented targets in both sets, and preserves traced and drum state', () => {
  for (const tracing of [true, false]) {
    const run = deck('tmp = 2\ntmp += x[p[i]]\nx[i] += i + tmp', [
      IN('i', 'int'), VEC('x'), VEC('p', 'in', ['n'], 'int'),
    ], { i: 1, x: [2, 4, 8], p: [0, 2, 1] }, { dims: { n: 3 }, tracing });
    run.step();
    const before = structuredClone([run.state(), run.drum.snapshot(), run.frame().scalars, run.snapshot()]);
    const want = { ...empty, scalarReads: ['tmp'], scalarWrites: ['tmp'], indexOnly: ['i'],
      cellReads: [cell('p', 1), cell('x', 2)] };
    assert.deepEqual(run.accesses(), want);
    assert.deepEqual(run.accesses(), want);
    assert.deepEqual([run.state(), run.drum.snapshot(), run.frame().scalars, run.snapshot()], before);
    run.step();
    assert.deepEqual(run.accesses(), { ...empty, scalarReads: ['i', 'tmp'],
      cellReads: [cell('x', 1)], cellWrites: [cell('x', 1)] });
    run.run();
    assert.deepEqual(run.accesses(), empty);
  }
});

test('preview follows short-circuit branches and stops where evaluating an access faults', () => {
  const src = 'if i < 0 and x[0] > 1:\n    return\nj = x[0] + x[i] + x[1]';
  const run = deck(src, [IN('i', 'int'), VEC('x')], { i: 10 }, { dims: { n: 3 } });
  assert.deepEqual(run.accesses(), { ...empty, scalarReads: ['i'] });
  run.step();
  assert.deepEqual(run.accesses(), { ...empty, indexOnly: ['i'], cellReads: [cell('x', 0)] });
  assert.equal(run.fault, null);
  run.run();
  assert.equal(run.fault.kind, 'index');
  assert.deepEqual(run.accesses(), empty);
});

test('native call preview reports complete argument views in physical coordinates, without invoking any host code', () => {
  let calls = 0;
  const natives = {
    sample: {
      params: [VEC('v', 'in'), VEC('w', 'scratch'), IN('k', 'int'), OUT('r')],
      cost() { calls++; return 0; },
      run(io) { calls++; io.args.r.set(0); },
    },
  };
  const run = deck('r = sample(A[i, :], A[:, i], i)', [MAT('A'), IN('i', 'int')],
    { i: 1 }, { dims: { n: 2 }, natives });
  assert.deepEqual(run.accesses(), { ...empty, scalarReads: ['i'], scalarWrites: ['r'],
    cellReads: [cell('A', 1, 0, 2), cell('A', 1, 1, 3), cell('A', 0, 1, 1)],
    cellWrites: [cell('A', 0, 1, 1), cell('A', 1, 1, 3)] });
  assert.equal(calls, 0);
  assert.equal(run.vm.calls.sample, 0);
  assert.equal(run.drum.touches, 0);
  run.run();
  assert.equal(calls, 2);
});

test('acc, slice swaps, and final returns are previewed in their own frame', () => {
  const run = deck('acc += x[0]\nx[0:2], x[1:3] = x[1:3], x[0:2]\nreturn acc',
    [VEC('x'), OUT('r')], { x: [1, 2, 3] }, { dims: { n: 3 } });
  assert.deepEqual(run.accesses(), { ...empty, scalarReads: ['acc'], scalarWrites: ['acc'],
    cellReads: [cell('x', 0)] });
  run.step();
  const cells = [cell('x', 0), cell('x', 1), cell('x', 2)];
  assert.deepEqual(run.accesses(), { ...empty, cellReads: cells, cellWrites: cells });
  assert.deepEqual(run.snapshot().x, [1, 2, 3]);
  run.step();
  assert.deepEqual(run.accesses(), { ...empty, scalarReads: ['acc'] });
});

test('generators and comprehensions are described syntactically, including untaken filters, without advancing them', () => {
  for (const source of [
    's = sum(x[j] + i for i in range(k) if i < 0)',
    's = sum([x[j] + i for i in range(k) if i < 0])',
  ]) {
    const run = deck(source, [VEC('x'), IN('j', 'int'), IN('k', 'int')],
      { j: 999, k: 1000000000 }, { dims: { n: 3 }, limits: { stepsPerTest: 3 } });
    assert.deepEqual(run.accesses(), { ...empty, scalarWrites: ['s'], indexOnly: ['j'],
      scalarReads: ['k'], cellReads: [cell('x', 0), cell('x', 1), cell('x', 2)] });
    assert.equal(run.state().steps, 1);
    assert.equal(run.drum.touches, 0);
  }
});

test('foreach preview reads the next element without advancing its cursor, and preserves transpose coordinates', () => {
  const run = deck('for j, t in enumerate(A.T[1, :]):\n    u = t',
    [MAT('A')], {}, { dims: { n: 2 } });
  for (let i = 0; i < 2; i++) {
    const expected = { ...empty, cellReads: [cell('A', i, 1, i * 2 + 1)], scalarWrites: ['j', 't'] };
    const touches = run.drum.touches;
    assert.deepEqual(run.accesses(), expected);
    assert.deepEqual(run.accesses(), expected);
    assert.equal(run.drum.touches, touches);
    run.step();
    assert.deepEqual(run.accesses(), { ...empty, scalarReads: ['t'], scalarWrites: ['u'] });
    run.step();
  }
  assert.deepEqual(run.accesses(), empty); // the header now only tests for exhaustion
});

test('numeric traversals report exactly the cells visited without reading unrelated scalars', () => {
  const run = deck('x[:] = A.T @ x\ns = sum(x[1:])', [MAT('A'), VEC('x'), IN('unused', 'int')],
    { x: [2, 4], unused: 8 }, { dims: { n: 2 } });
  const entries = [cell('x', 0), cell('x', 1)];
  assert.deepEqual(run.accesses(), { ...empty, cellWrites: entries,
    cellReads: [cell('A', 0, 0, 0), cell('A', 1, 0, 2), ...entries, cell('A', 0, 1, 1), cell('A', 1, 1, 3)] });
  assert.equal(run.drum.touches, 0);
  run.step();
  assert.deepEqual(run.accesses(), { ...empty, scalarWrites: ['s'], cellReads: [cell('x', 1)] });
});

test('preview respects the cycle cap at a drum miss without changing resident lines or costs', () => {
  const run = deck('q = x[0]\ns = sum(x)', [VEC('x')], {},
    { dims: { n: 4 }, limits: { cyclesPerTest: 5 } });
  run.step(); // x[0] and x[1] are resident; the miss for x[2] puts the next statement over budget
  const before = run.drum.snapshot();
  const reads = [cell('x', 0), cell('x', 1), cell('x', 2)];
  assert.deepEqual(run.accesses(), { ...empty, cellReads: reads });
  assert.deepEqual(run.drum.snapshot(), before);
  run.run();
  assert.equal(run.fault.kind, 'cycle-cap');
  assert.deepEqual(run.state().access.reads, reads);
});

test('preview stops at the same slice store as a matrix-product step-cap fault', () => {
  const run = deck('x[:] = A @ x', [MAT('A'), VEC('x')], { x: [2, 3] },
    { dims: { n: 2 }, limits: { stepsPerTest: 7 } });
  const writes = run.accesses().cellWrites;
  assert.deepEqual(writes, [cell('x', 0)]);
  run.step();
  assert.equal(run.fault.kind, 'step-cap');
  assert.deepEqual(run.state().access.writes, writes);
  assert.deepEqual(run.snapshot().x, [2, 3]);
});
