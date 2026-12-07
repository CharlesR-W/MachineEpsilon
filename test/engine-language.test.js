// Machine effects of the redesign's Python forms. Existing scalar arithmetic is the oracle
// for cost and rounding; each test accounts separately for calls, statements and elements.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { machine, makeJob, MAT, OUT, VEC } from './helpers.js';
import { JobSession } from '../src/engine/index.js';

function success(src, opts) {
  const r = machine(src, opts);
  assert.deepEqual(r.errors.map((e) => e.message), [], src);
  assert.equal(r.fault, null, r.fault?.message);
  return r;
}

test('shape and transpose are free views: rectangular axes, reverse indices, negative slice bounds', () => {
  const opts = { features: [], params: [MAT('A', 'in', [2, 3]), VEC('v', 'out', [2])],
    inputs: { A: [[1, 2, 3], [4, 5, 6]] } };
  const r = success(`rows, cols = A.T.shape
v[-2] = A.T[-1, -2]
v[-1] = len(A) + cols + rows + A.shape[-1]
v[-2:-1] = A.T[-2:-1, -1]`, opts);
  assert.deepEqual(r.mem.v, [5, 10]);
  assert.equal(r.state.cycles, 0);
  assert.equal(r.state.steps, 6); // call, four statements, one slice store
  for (const src of ['v[0] = A.T[-4, 0]', 'v[0] = A.shape[-3]', 'v[-3:] = 0']) {
    assert.equal(machine(src, opts).fault.kind, 'index', src);
  }
});

test('transpose keeps both kinds of triangular mask and the read-only flag across calls', () => {
  const A = MAT('A', 'in', [2, 2]);
  const opts = { params: [A], inputs: { A: [[1, 2], [3, 4]] },
    extraRoutines: [{ name: 'copy', params: [MAT('B', 'inout', [2, 2])] }], sources: { copy: 'B[0, 1] = 5' } };
  const ro = machine('copy(A.T)', opts);
  assert.match(ro.errors[0].message, /read-only/);
  const reading = success('copy(A.T)', { ...opts, noRun: true,
    extraRoutines: [{ name: 'copy', params: [MAT('B', 'in', [2, 2])] }], sources: { copy: 'z = B[0, 1]' } });
  reading.run.step();
  assert.equal(reading.run.frame().arrays[0].readonly, true);
  for (const cfg of [{ ...opts, params: [{ ...A, mask: 'lower' }], memory: [A] },
    { ...opts, params: [A], memory: [{ ...A, mask: 'upper' }] }]) {
    const r = machine('z = len(A.T)', cfg);
    assert.match(r.fault.message, /cannot transpose.*triangular mask/);
    assert.equal(r.state.cycles, 0);
  }
  const writable = success('copy(A.T)', { ...opts, params: [{ ...A, mode: 'inout' }] });
  assert.deepEqual(writable.mem.A, [[1, 2], [5, 4]]);
});

test('matrix products take every row from the original operands before the first store', () => {
  const opts = { params: [MAT('A', 'in', [2, 2]), VEC('x', 'inout', [2])],
    inputs: { A: [[1, 2], [3, 4]], x: [2, 5] } };
  for (const [src, expected] of [['x[:] = A @ x', [12, 26]], ['x[:] = A.T @ x', [17, 24]]]) {
    const r = success(src, opts);
    assert.deepEqual(r.mem.x, expected);
    assert.equal(r.state.cycles, 6);
    assert.equal(r.state.steps, 8); // driver, assignment, four dot elements, two stores
  }
  const empty = success('x[:] = A @ v', { params: [MAT('A', 'in', [2, 0]), VEC('v', 'in', [0]), VEC('x', 'out', [2])] });
  assert.deepEqual(empty.mem.x, [0, 0]);
  assert.equal(empty.state.cycles, 0);
  assert.equal(empty.state.steps, 4);
});

test('vector iteration reads each entry when visited; enumerate and zip share range header accounting', () => {
  const opts = { params: [VEC('x', 'inout', [3], 'int'), VEC('y', 'out', [3], 'int')],
    inputs: { x: [1, 2, 3] } };
  const each = success(`for i, a in enumerate(x):
    x[-1] = a + 10
    y[i] = a`, opts);
  assert.deepEqual(each.mem.y, [1, 2, 12]);
  assert.equal(each.state.steps, 11);
  assert.equal(each.state.cycles, 0);
  const zip = success('s = 0\nfor a, b in zip(x, x):\n    s += a * b\nfor val in x:\n    s -= val\ny[0] = s', opts);
  assert.equal(zip.mem.y[0], 8);
  assert.equal(zip.state.steps, 17);
  assert.equal(zip.state.cycles, 0);
  assert.equal(machine('for a, b in zip(x[1:], x):\n    pass', opts).fault.kind, 'shape');
});

test('seeded reductions, generator filters, scoped variables and temporary limits', () => {
  const opts = { features: [], params: [VEC('v', 'in', [3]), OUT('out')], inputs: { v: [999, 1.25, -999] } };
  for (const [expr, value, cycles, elements] of [
    ['sum(v)', 1, 2, 3], ['max(v)', 999, 2, 3], ['min(v)', -999, 2, 3],
    ['sum(a for a in v if a < 2)', -998, 4, 3],
    ['max(a for a in v if a < 2)', 1.25, 4, 3],
    ['min([i for i in range(4) if i > 1])', 2, 0, 6],
    ['sum([sum(j for j in range(i)) for i in range(5)])', 10, 0, 20],
    ['sum(v[:0])', 0, 0, 0], ['sum(1 for i in range(3) if i < 0)', 0, 0, 3],
    ['dot([i for i in range(3)], [i for i in range(3)])', 5, 5, 9],
  ]) {
    const r = success('i = 42\ny = ' + expr + '\nreturn y', opts);
    assert.equal(r.mem.out, value, expr);
    assert.equal(r.state.cycles, cycles, expr);
    assert.equal(r.state.steps, 3 + elements, expr);
    assert.equal(r.run.endFrame().scalars.find((s) => s.name === 'i').value, 42);
  }
  for (const expr of ['max(v[:0])', 'min(a for a in v if a > 999)']) {
    assert.equal(machine('y = ' + expr + '\nreturn y', opts).fault.kind, 'shape');
  }
  assert.equal(success('return sum([1 for i in range(64)])', { params: [OUT('out')] }).mem.out, 64);
  assert.equal(machine('return sum([1 for i in range(65)])', { params: [OUT('out')] }).fault.kind, 'shape');
  assert.equal(success('return sum([1 for i in range(65)])', { params: [VEC('v', 'in', [65]), OUT('out')] }).mem.out, 65);
});

test('acc assignments evaluate sum, dot and both @ forms at double length', () => {
  const opts = { params: [MAT('A', 'in', [1, 3]), VEC('x', 'in', [3]), VEC('ones', 'in', [3]), OUT('out')],
    inputs: { A: [[999, 1.25, -999]], x: [999, 1.25, -999], ones: [1, 1, 1] } };
  for (const [expr, cycles, elements] of [
    ['sum(x)', 2, 3], ['sum(a * b for a, b in zip(x, ones))', 5, 3],
    ['x @ ones', 5, 3], ['dot(x, ones)', 5, 3], ['sum(A @ ones)', 5, 4],
  ]) {
    const wide = success('acc = ' + expr + '\ny = acc\nreturn y', opts);
    assert.equal(wide.mem.out, 1.25, expr);
    assert.equal(wide.state.cycles, cycles, expr);
    assert.equal(wide.state.steps, elements + 3, expr);
    assert.equal(success('y = ' + expr + '\nreturn y', opts).mem.out, 1, expr);
  }
});

test('a repeated cell read has one debugger mark and every drum touch is counted', () => {
  const job = { ...makeJob({ params: [VEC('v', 'in', [1], 'int')], inputs: { v: [1] } }),
    store: { lines: 1, words: 1, miss: 3 } };
  const session = new JobSession(job, { main: 'z = sum(v[0] for i in range(50000))' });
  const run = session.startDeck(0);
  const st = run.step();
  assert.equal(run.fault, null);
  assert.deepEqual(st.access.reads, [{ array: 'v', i: 0, j: null, index: 0 }]);
  assert.equal(st.steps, 50002); // driver, assignment and 50000 candidates
  assert.equal(st.cycles, 3);    // one miss, integer addition is free
  const drum = run.store();
  assert.equal(drum.touches, 50000);
  assert.equal(drum.hits, 49999);
  assert.equal(drum.misses, 1);
});

test('the tape accessor supplies the same entries without collecting cell accesses', (t) => {
  const { run } = success('s = 1.0 + 2.0\ns *= 2.0', { noRun: true });
  run.step();
  const { tape, recentTape, tapeTruncated } = run.step();
  assert.equal(tape[0].op, '*');
  assert.equal(recentTape[0].op, '+');
  t.mock.method(run.vm, 'lastAccess', () => assert.fail('tape collected the cell trace'));
  assert.deepEqual(run.tape(), { tape, recentTape, tapeTruncated });
  run.setTracing(false);
  assert.deepEqual(run.tape(), { tape: null, recentTape: null, tapeTruncated: false });
});

test('sliced traversal resumes within a statement without replaying operands or leaking partial stores', () => {
  const opts = { params: [VEC('v', 'inout', [2])], inputs: { v: [1, 2] }, noRun: true };
  const source = 'v[0] = (v[1] + 0.5) + sum(v[0] for i in range(512) if i % 8 == 0)';
  const { run } = success(source, opts);
  let slices = 0;
  while (!run.finished) {
    assert.ok(slices < 20);
    run.run({ ms: run.vm.active ? 0 : Infinity });
    if (!run.finished && run.vm.stack.at(-1)?.pending) {
      slices++;
      assert.deepEqual(run.snapshot().v, [1, 2]);
    }
  }
  assert.ok(slices >= 2);
  const whole = success(source, { ...opts, noRun: false });
  assert.deepEqual(run.result, whole.run.result);
  assert.deepEqual(run.state().tape, whole.state.tape);
  assert.deepEqual(run.state().access, whole.state.access);
  assert.deepEqual(run.snapshot().v, [66.5, 2]);
});

test('a billion candidates stop at the cap in Run and Try; a failed Try rolls back new locals', () => {
  const src = 'v[0] = sum(0 for i in range(1000000000))';
  const opts = { params: [VEC('v', 'inout', [1])], inputs: { v: [7] }, limits: { stepsPerTest: 145 }, noRun: true };
  const { run } = success(src, opts);
  const before = run.state();
  const res = run.execImmediate('newvar = sum(0 for i in range(1000000000))', { stepCap: 7 });
  assert.equal(res.fault.kind, 'step-cap');
  assert.match(res.fault.message, /7 steps; nothing was changed/);
  assert.deepEqual(run.state(), before);
  assert.ok(!run.frame().scalars.some((s) => s.name === 'newvar'));
  const frame = run.frame();
  assert.equal(run.execImmediate('acc = sum(i for i in range(1000))', { stepCap: 7 }).ok, false);
  assert.deepEqual(run.frame(), frame);
  run.run();
  assert.equal(run.fault.kind, 'step-cap');
  assert.equal(run.state().steps, 146);
  assert.deepEqual(run.snapshot().v, [7]);
});

test('cap and type faults discard every pending destination value, including final arithmetic and drum costs', () => {
  const opts = { params: [VEC('x', 'inout', [3])], inputs: { x: [5, 6, 7] } };
  for (const [expr, limits, kind] of [
    ['[i + 1 for i in range(3)]', { stepsPerTest: 6 }, 'step-cap'],
    ['[v + 1.0 for v in x]', { cyclesPerTest: 2 }, 'cycle-cap'],
  ]) {
    const r = machine('x[:] = ' + expr, { ...opts, limits });
    assert.equal(r.fault?.kind, kind);
    assert.deepEqual(r.mem.x, opts.inputs.x);
  }
  // The first writes fit, the third destination misses and exceeds the limit.
  const job = { ...makeJob({ ...opts, limits: { cyclesPerTest: 20 } }), store: { lines: 1, words: 1, miss: 10 } };
  const drum = new JobSession(job, { main: 'x[:] = [i for i in range(3)]' }).startDeck(0);
  drum.run();
  assert.equal(drum.fault?.kind, 'cycle-cap');
  assert.deepEqual(drum.snapshot().x, opts.inputs.x);
  assert.equal(drum.store().misses, 3);
  // The empty inner sum is int 0 and fits x[0]; the next sum is a real.
  const badType = machine('x[:] = [sum(v[j] for j in range(i)) for i in range(3)]', { params: [VEC('x', 'inout', [3], 'int'), VEC('v', 'in', [3])],
    inputs: { x: [5, 6, 7], v: [3, 4, 5] } });
  assert.equal(badType.fault?.kind, 'type');
  assert.deepEqual(badType.mem.x, [5, 6, 7]);
  const { run } = success('pass', { ...opts, noRun: true });
  const expr = run.execImmediate('[i for i in range(3)] @ x', { stepCap: 3 });
  assert.equal(expr.fault?.kind, 'step-cap');
  assert.equal(run.tampered, false);
});

test('Step finishes the pending reduction or matrix product and pauses on the next statement', () => {
  const n = 192;
  for (const src of ['out = sum(x)', 'out = sum(A @ x)']) {
    const opts = { params: [MAT('A', 'in', [1, n]), VEC('x', 'in', [n])], noRun: true,
      inputs: { A: [new Array(n).fill(2)], x: new Array(n).fill(1) } };
    const { run } = success(src + '\nsecond = 2', opts);
    run.run({ ms: 0 });
    assert.ok(run.vm.stack.at(-1).pending);
    run.step();
    assert.equal(run.state().position.line, 2);
    assert.equal(run.state().statements, 1);
    assert.equal(run.frame().scalars.find((v) => v.name === 'out').value, src.includes('@') ? 2 * n : n);
  }
});
