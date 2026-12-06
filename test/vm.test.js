// VM semantics: types, costs, slices, acc, calls, faults, stepping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { machine, OUT, IN, VEC, MAT } from './helpers.js';
import { fp, JobSession } from '../src/engine/index.js';

const text = (r, name) => {
  const f = r.run.memory().scalars.find((s) => s.name === name);
  return f ? f.text : undefined;
};
const cyc = (r) => r.run.vm.cycles;
function ok(r) { assert.equal(r.errors.length, 0, r.errors.map((e) => `${e.line}:${e.message}`).join('\n')); assert.equal(r.fault, null, r.fault && r.fault.message); }

test('types: ints stay ints, / is real, mixed rounds the int, s = 0 becomes real', () => {
  const r = machine(`a = 7 / 2
b = 2 + 3 * 4
c = 1234 + 0.0
s = 0
for i in range(len(x)):
  s = s + x[i]
d = s
return a, b, c, d`, { params: [OUT('a'), OUT('b', 'int'), OUT('c'), OUT('d'), VEC('x', 'in')], dims: { n: 3 }, inputs: { x: [0.1, 0.2, 0.3] } });
  ok(r);
  assert.equal(text(r, 'a'), '3.50');
  assert.equal(text(r, 'b'), '14');
  assert.equal(text(r, 'c'), '1230');
  assert.equal(text(r, 'd'), '0.600');
  // costs: 7/2 -> 4; 1234 + 0.0 -> 1; s = 0 + x (int+real) and two more adds -> 3
  assert.equal(cyc(r), 8);
});

test('costs follow API.md §6.12', () => {
  const cases = [
    ['y = 1.0 + 2.0', 1], ['y = 1.0 - 2.0', 1], ['y = 1.0 * 2.0', 1], ['y = 1.0 / 2.0', 4], ['y = sqrt(2.0)', 8],
    ['y = max(1.0, 2.0)', 1], ['y = min(1, 2)', 0], ['y = abs(-1.5)', 0], ['y = -(1.5)', 0], ['y = sign(-1.5) * 1.0', 1],
    ['y = 3 * 4 + 2 - 1', 0], ['k = 1\nif k < 2:\n  y = 1.0', 0], ['if 1.0 < 2:\n  y = 1.0\nelse:\n  y = 2.0', 1],
    ['y = dot(x, x)', 5], ['x[0:3] = 2.0 * x[0:3]', 3], ['x[:] = x + x', 3], ['x[0:3] += 2.0 * x[0:3]', 6],
    ['y = 1.0\nx[0], x[1] = x[1], x[0]', 0], ['acc = x[0] * x[1] + x[2]\ny = acc', 2],
  ];
  for (const [src, want] of cases) {
    const r = machine(src + '\ny = 0\nreturn y', { params: [VEC('x'), OUT('y')], dims: { n: 3 }, inputs: { x: [1, 2, 3] } });
    ok(r);
    assert.equal(cyc(r), want, src);
  }
});

test('integer overflow faults before the value is formed; repeated squaring does not hang', () => {
  let r = machine('x = 2\nwhile 1 < 2:\n  x = x * x', { params: [] });
  assert.equal(r.fault.kind, 'integer-overflow');
  assert.equal(r.fault.line, 3);
  r = machine('x = 1000000000\nx = x + 1', {});
  assert.equal(r.fault.kind, 'integer-overflow');
  r = machine('x = -1000000000 - 1', {});
  assert.equal(r.fault.kind, 'integer-overflow');
  r = machine('y = 999999999 + 1\nz = -y\nreturn y', { params: [OUT('y', 'int')] });
  ok(r);
  assert.equal(text(r, 'y'), '1000000000');
  // the real path squares until the exponent passes 300
  r = machine('x = 2.0\nwhile 1 < 2:\n  x = x * x', {});
  assert.equal(r.fault.kind, 'overflow');
});

test('step cap stops an integer-only infinite loop ("stopped after N steps")', () => {
  const r = machine('i = 0\nwhile i >= 0:\n  i = i + 1 - 1', { limits: { stepsPerTest: 10000 } });
  assert.equal(r.fault.kind, 'step-cap');
  assert.match(r.fault.message, /stopped after 10000 steps, the step limit for this deck. The program may be in an endless loop/);
  assert.equal(r.run.vm.cycles, 0);
  assert.ok(r.run.vm.steps > 10000 && r.run.vm.steps <= 10001);
});

test('cycle cap', () => {
  const r = machine('y = 1.0\nwhile 1 < 2:\n  y = y * 1.0', { limits: { cyclesPerTest: 100 } });
  assert.equal(r.fault.kind, 'cycle-cap');
  assert.equal(r.fault.line, 3);
});

test('sqrt of a negative number: the message says what 16 digits give and claims no cause', () => {
  // 1/3 is 0.333 on the machine, so 3·(1/3) − 1 is −0.001 there and 0 with no rounding
  const rounded = machine('t = 1.0 / 3.0\nu = t * 3.0 - 1.0\ny = sqrt(u)');
  assert.equal(rounded.fault.kind, 'sqrt-negative');
  assert.equal(rounded.fault.message, 'square root of a negative number: sqrt(-0.00100). Carried to about 16 digits instead of 3, the same steps give a number that is not negative: look at the rounding in the steps before this one');
  const real = machine('u = 0.5 - 2.0\ny = sqrt(u)');
  assert.equal(real.fault.message, 'square root of a negative number: sqrt(-1.50). Carried to about 16 digits instead of 3, the same steps give a negative number too');
  // 206·(1/206) − 1 is exactly 0, −0.001 on the machine and about −1.1e−16 at 16 digits: no claim about the cause
  const both = machine('t = 1.0 / 206.0\nu = t * 206.0 - 1.0\ny = sqrt(u)');
  assert.ok(both.run.vm && both.fault.kind === 'sqrt-negative');
  assert.equal(both.fault.message, 'square root of a negative number: sqrt(-0.00100). Carried to about 16 digits instead of 3, the same steps give a negative number too');
  // two cases where both runs mislead about the exact number (0, then −1e−25): the message states what was computed only
  const lost = machine('t = 1e20\nu = ((t + 1.0) - t) - 1.0\ny = sqrt(u)');
  assert.match(lost.fault.message, /sqrt\(-1\.00\)\. Carried to about 16 digits instead of 3, the same steps give a negative number too$/);
  const under = machine('t = 1.0 / 3.0\nu = t * 3.0 - 1e-25 - 1.0\ny = sqrt(u)');
  assert.match(under.fault.message, /sqrt\(-0\.00100\)\. Carried to about 16 digits instead of 3, the same steps give a number that is not negative: look at the rounding/);
  // the machine has −1.00 and 16 digits have −101: nothing is said about how near the two are
  const far = machine('t = 1e6\nu = (t + 100.0) - t\nu = -u - 1.0\ny = sqrt(u)');
  assert.equal(far.fault.message, 'square root of a negative number: sqrt(-1.00). Carried to about 16 digits instead of 3, the same steps give a negative number too');
  for (const f of [rounded, real, both, lost, under, far]) assert.doesNotMatch(f.fault.message, /pushed|may have|cause|so rounding|took|nearly|nearer/);
  // the recipe of the manual's section 1 for the whole part of a real: right below 10^p, and not above it
  const whole = (t) => machine(`t = ${t}\nk = 0\nwhile k + 1 <= t:\n    k = k + 1\nq[0] = k`, { params: [VEC('q', 'inout', ['n'], 'int')], dims: { n: 1 } }).mem.q[0];
  assert.deepEqual([whole('2.75'), whole('0.5'), whole('999.0')], [2, 0, 999]);
  assert.equal(whole('1000.0'), 1005, 'at 10^p and above, k + 1 is rounded to p digits in the comparison');
});

test('faults report kind, routine and line', () => {
  const p = { params: [VEC('x'), MAT('A', 'inout', ['n', 'n']), VEC('q', 'inout', ['n'], 'int')], dims: { n: 2 }, inputs: { x: [1, -1] } };
  const cases = [
    ['y = 1.0\ny = x[0] / 0', 'divide-by-zero', 2],
    ['y = sqrt(x[1])', 'sqrt-negative', 1],
    ['y = x[2]', 'index', 1],
    ['y = A[-5, 0]', 'index', 1],
    ['y = x[0.0]', 'type', 1],
    ['q[0] = 0.5', 'type', 1],
    ['y = z\nz = 1', 'unassigned', 1],
    ['x[0:2] = x[0:1]', 'shape', 1],
    ['y = x[1:3]', null, 0],
  ];
  for (const [src, kind, line] of cases) {
    const r = machine(src, p);
    if (kind === null) { assert.ok(r.errors.length || r.fault, src); continue; }
    assert.equal(r.errors.length, 0, src + ' ' + r.errors.map((e) => e.message));
    assert.ok(r.fault, `expected fault for ${src}`);
    assert.equal(r.fault.kind, kind, src + ': ' + r.fault.message);
    assert.equal(r.fault.line, line, src);
    assert.equal(r.fault.routine, 'main');
  }
  const r = machine('for i in range(2.0):\n  y = 1', p);
  assert.equal(r.fault.kind, 'type');
  // underflow below 1e-300 flushes to zero (the shadow keeps the unrounded value); overflow faults
  const s = machine('y = 1e-200\ny = y * y\nz = 1e-200 / 1e200\nreturn y, z', { params: [OUT('y'), OUT('z')] });
  ok(s);
  const yv = s.run.memory().scalars.find((v) => v.name === 'y');
  assert.equal(yv.text, '0'); assert.equal(yv.shadow, 1e-200 * 1e-200);
  assert.equal(text(s, 'z'), '0');
  const o = machine('w = 1e200 * 1e200', p);
  assert.equal(o.fault.kind, 'overflow');
  const tr = machine('y = 1e-200\ny = y * 1e-200', { ...p, noRun: true });
  tr.run.step();
  const st = tr.run.step();
  assert.equal(st.tape[0].stored, '0');
  assert.equal(st.tape[0].exact, '1e-400');
  // storing an int into a real array converts (rounds) it
  const t = machine('x[0] = 12345', p);
  ok(t);
  assert.equal(t.run.arrays.get('x').text(0), '12300');
});

test('ties to even in machine operations, shadows track unrounded values', () => {
  const r = machine(`a = 1.25 * 1.0
b = 1.35 * 1.0
c = (1000.0 + 1.0) - 1000.0
d = max(c, 0.5)
e = 2.0 / 3.0
return a, b, c, d, e`, { p: 2, params: [OUT('a'), OUT('b'), OUT('c'), OUT('d'), OUT('e')] });
  ok(r);
  // literals are rounded to 2 digits first: 1.25 -> 1.2, 1.35 -> 1.4
  assert.equal(text(r, 'a'), '1.2');
  assert.equal(text(r, 'b'), '1.4');
  const sc = r.run.memory().scalars;
  const c = sc.find((s) => s.name === 'c'), d = sc.find((s) => s.name === 'd');
  assert.equal(c.text, '0'); assert.equal(c.shadow, 1);   // 1000 + 1 = 1001 -> 1000 at 2 digits
  assert.equal(d.text, '0.50'); assert.equal(d.shadow, 1); // shadow is max of shadows
  assert.equal(text(r, 'e'), '0.67');
});

test('slices and aliasing: right side evaluated before storing', () => {
  const r = machine(`n = len(x)
x[1:n] = x[0:n - 1]
A[0, :] = A[:, 0]
A[1, :], A[2, :] = A[2, :], A[1, :]
y[0:0] = 5.0
x[0], x[n - 1] = x[n - 1], x[0]`, {
    params: [VEC('x'), VEC('y'), MAT('A')], dims: { n: 3 },
    inputs: { x: [1, 2, 3], A: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] },
  });
  ok(r);
  assert.deepEqual(r.mem.x, [2, 1, 1]);
  assert.deepEqual(r.mem.A, [[1, 4, 7], [7, 8, 9], [4, 5, 6]]);
  assert.deepEqual(r.mem.y, [0, 0, 0]);
});

test('acc: 2p-digit evaluation, exact products, rounding on read, per activation', () => {
  const r = machine(`acc = x[0] * x[1]
a = acc
acc -= 5.6
b = acc
c = x[0] * x[1] - 5.6
d = helper()
return a, b, c, d`, {
    p: 3, params: [VEC('x', 'in'), OUT('a'), OUT('b'), OUT('c'), OUT('d')], dims: { n: 2 }, inputs: { x: [1.23, 4.56] },
    extraRoutines: [{ name: 'helper', params: [OUT('r')] }],
    sources: { helper: 'r = acc\nreturn r' },
  });
  ok(r);
  assert.equal(text(r, 'a'), '5.61');    // 5.6088 rounded on read
  assert.equal(text(r, 'b'), '0.00880'); // exact 5.6088 - 5.6
  assert.equal(text(r, 'c'), '0.0100');  // 5.61 - 5.60 without acc
  assert.equal(text(r, 'd'), '0');       // a fresh routine sees its own acc
});

test('calls: arrays by reference, in scalars by value, scalar results returned', () => {
  const r = machine(`k = 2
t = 1.5
s = scale(x, k, t)
h = k
s2 = scale(x[1:3], 1, t)
return s, s2, h`, {
    params: [VEC('x'), OUT('s'), OUT('s2'), OUT('h', 'int')], dims: { n: 3 }, inputs: { x: [1, 2, 3] },
    extraRoutines: [{ name: 'scale', params: [VEC('v', 'inout', ['m']), IN('j', 'int'), IN('f'), OUT('total')] }],
    jobLibrary: [],
    sources: { scale: `total = 0\nfor i in range(len(v)):\n  v[i] = v[i] * f\n  total = total + v[i]\nj = 99\nreturn total` },
  });
  ok(r);
  assert.deepEqual(r.mem.x, [1.5, 4.5, 6.75]);
  assert.equal(text(r, 's'), '9.00');
  assert.equal(text(r, 's2'), '11.2'); // 4.50*1.5 = 6.75 -> 6.75; 3.00*1.5=4.50; 6.75+4.50 = 11.25 -> 11.2 (ties to even)
  assert.equal(text(r, 'h'), '2');
});

test('calls: shape binding, mismatches, read-only, missing return on the executed path', () => {
  const extra = [{ name: 'f', params: [MAT('M', 'in', ['m', 'm']), VEC('v', 'out', ['m'])] }];
  let r = machine('f(A, x)', { params: [MAT('A'), VEC('x', 'inout', ['k'])], dims: { n: 3, k: 2 }, extraRoutines: extra, sources: { f: 'v[0] = M[0, 0]' } });
  assert.equal(r.fault.kind, 'shape');
  assert.match(r.fault.message, /m is 3 from 'M' but 2 from 'v'/);
  r = machine('f(A[0:2, 1:3], x)', { params: [MAT('A'), VEC('x', 'inout', ['k'])], dims: { n: 3, k: 2 }, inputs: { A: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] }, extraRoutines: extra, sources: { f: 'v[0] = M[1, 0]\nv[1] = M[0, 1]' } });
  ok(r);
  assert.deepEqual(r.mem.x, [5, 3]);
  r = machine('f(A, x)', { params: [MAT('A'), VEC('x')], dims: { n: 2 }, extraRoutines: extra, sources: { f: 'M[0, 0] = 1.0' } });
  assert.match(r.errors[0].message, /read-only/);
  r = machine('y = g()', { params: [], extraRoutines: [{ name: 'g', params: [OUT('o')] }], sources: { g: 'if 1 < 0:\n    return 1' } });
  assert.equal(r.fault.kind, 'unassigned');
  assert.match(r.fault.message, /g ended without returning o: end it with return o/);
  // int param given a real
  r = machine('h(1.5)', { params: [], extraRoutines: [{ name: 'h', params: [IN('i', 'int')] }], sources: { h: 'z = i' } });
  assert.equal(r.fault.kind, 'type');
  // recursion is rejected statically
  r = machine('a()', { params: [], extraRoutines: [{ name: 'a', params: [] }, { name: 'b', params: [] }], sources: { a: 'b()', b: 'a()' } });
  assert.match(r.errors[0].message, /recursion is not allowed/);
});

test('break and return', () => {
  const r = machine(`c = 0
for i in range(1, 11):
  for j in range(1, 11):
    if j > 2:
      break
    c = c + 1
  if i == 4:
    break
d = i
return c, d
d = 99`, { params: [OUT('c', 'int'), OUT('d', 'int')] });
  ok(r);
  assert.equal(text(r, 'c'), '8');
  assert.equal(text(r, 'd'), '4');
});

test('for loops: bounds once, descending range, empty ranges, loop variable keeps last value', () => {
  const r = machine(`n2 = 3
c = 0
for i in range(1, n2 + 1):
  n2 = 10
  c = c + 1
for k in range(3, 0, -1):
  last = k
for e in range(5, 5):
  c = 100
return c, last`, { params: [OUT('c', 'int'), OUT('last', 'int')] });
  ok(r);
  assert.equal(text(r, 'c'), '3');
  assert.equal(text(r, 'last'), '1');
});

test('masks: only the stored triangle exists', () => {
  const p = { params: [MAT('L', 'inout', ['n', 'n'], { mask: 'lower' })], dims: { n: 3 } };
  let r = machine('L[2, 0] = 2.0\ny = L[1, 1]', p);
  ok(r);
  r = machine('y = L[0, 1]', p);
  assert.equal(r.fault.kind, 'index');
  assert.match(r.fault.message, /does not exist/);
  r = machine('y = dot(L[1, 0:2], L[1, 0:2])', p);
  ok(r);
  r = machine('y = dot(L[1, :], L[1, :])', p);
  assert.equal(r.fault.kind, 'index');
});

test('vector feature: dot accumulates left to right in p digits', () => {
  const r = machine('y = dot(x, w)\nreturn y', { params: [VEC('x'), VEC('w'), OUT('y')], dims: { n: 3 }, inputs: { x: [1, 1, 1], w: [1000, 0.4, 0.4] } });
  ok(r);
  // 1000 + 0.4 -> 1000; + 0.4 -> 1000 (left to right at 3 digits)
  assert.equal(text(r, 'y'), '1000');
  assert.equal(r.run.memory().scalars.find((s) => s.name === 'y').shadow, 1000.8);
});

test('natives: cost, values and shadows', () => {
  const natives = {
    twice: {
      params: [VEC('u', 'in', ['n']), VEC('w', 'out', ['n'])], cost: (io) => 3 * io.args.u.length,
      run(io) { assert.equal(io.dims, undefined); const { u, w } = io.args; for (let i = 0; i < u.length; i++) w.set(i, 2 * u.get(i), 2 * u.shadow(i)); },
    },
  };
  const r = machine('twice(x, y)', { params: [VEC('x'), VEC('y')], dims: { n: 2 }, inputs: { x: [1.234, 2] }, natives, jobLibrary: [] });
  // natives are callable from the job's routines
  ok(r);
  assert.deepEqual(r.mem.y, [2.46, 4]);
  assert.equal(cyc(r), 6);
});

test('stepping: positions, call stack, reads, writes and tape', () => {
  const r = machine(`for i in range(2):
  y[i] = x[i] * 2.5
helper(y)`, {
    params: [VEC('x'), VEC('y')], dims: { n: 2 }, inputs: { x: [1.11, 2] }, noRun: true,
    extraRoutines: [{ name: 'helper', params: [VEC('v', 'inout', ['m'])] }], sources: { helper: 'v[0] = v[0] + 1.0' },
  });
  const run = r.run;
  let st = run.state();
  assert.deepEqual(st.position, { routine: 'main', line: 1, depth: 0 });
  st = run.step();                     // for header
  assert.equal(st.position.line, 2);
  st = run.step();                     // y[0] = x[0] * 2.5
  assert.deepEqual(st.access.reads, [{ array: 'x', i: 0, j: null, index: 0 }]);
  assert.deepEqual(st.access.writes, [{ array: 'y', i: 0, j: null, index: 0 }]);
  assert.equal(st.tape.length, 1);
  assert.equal(st.tape[0].text, '1.11 × 2.50 = 2.775 → 2.78');
  assert.equal(st.cycles, 1);
  assert.equal(st.position.line, 1);   // back to the loop header
  run.step(); run.step();              // header, body
  st = run.step();                     // header exits the loop
  assert.equal(st.position.line, 3);
  st = run.step();                     // the call
  assert.deepEqual(st.position, { routine: 'helper', line: 1, depth: 1 });
  assert.deepEqual(st.stack, [{ routine: 'main', line: 3 }, { routine: 'helper', line: 1 }]);
  const fr = run.frame();
  assert.equal(fr.routine, 'helper');
  assert.equal(fr.arrays[0].array, 'y');
  st = run.step();
  assert.equal(st.status, 'done');
  assert.deepEqual(run.snapshot().y, [3.78, 5]);
  // the generator interface
  const r2 = machine('y = 1.0\ny = y + 1.0\ny = y * 3.0\nreturn y', { params: [OUT('y')], noRun: true });
  const lines = [...r2.run.stepper()].map((s) => s.position && s.position.line);
  assert.deepEqual(lines, [2, 3, 4, null]);   // the debugger stops on the final return (it takes no step)
});

test('execImmediate runs a statement or evaluates an expression against the paused state', () => {
  const r = machine('y = x[0]\ny = y + 1.0\nreturn y', { params: [VEC('x'), OUT('y')], dims: { n: 2 }, inputs: { x: [2, 3] }, noRun: true });
  const run = r.run;
  run.step();
  let res = run.execImmediate('y * 3');
  assert.equal(res.ok, true);
  assert.equal(res.value.text, '6.00');
  assert.equal(res.tape[0].text, '2.00 × 3 = 6 → 6.00'.replace('3 =', '3.00 =') );
  assert.equal(run.state().cycles, 0); // immediate work is not counted
  assert.equal(run.execImmediate('not (1 == 2)').ok, true); // an expression may start with not
  res = run.execImmediate('x[1] = y / 3.0');
  assert.equal(res.ok, true);
  assert.equal(run.arrays.get('x').text(1), '0.667');
  assert.equal(run.state().tampered, true);
  res = run.execImmediate('t = sqrt(2.0)');
  assert.ok(run.frame().scalars.some((s) => s.name === 't' && s.text === '1.41'));
  res = run.execImmediate('y = ');
  assert.equal(res.ok, false); assert.ok(res.error.message);
  res = run.execImmediate('z = x[4]');
  assert.equal(res.ok, false); assert.equal(res.fault.kind, 'index');
  res = run.execImmediate('for i in range(2):');
  assert.equal(res.ok, false);
  run.run();
  assert.equal(run.status, 'done');
  // after the run, the immediate line works on job memory
  res = run.execImmediate('x[0] + x[1]');
  assert.equal(res.value.text, '2.67');
});

test('breakpoints and time-sliced running', () => {
  const r = machine('s = 0\nfor i in range(1, 101):\n  s = s + 1\n  t = s', { params: [], noRun: true });
  const st = r.run.run({ breakpoints: new Set(['main:4']) });
  assert.equal(st, 'paused');
  assert.equal(r.run.state().position.line, 4);
  r.run.run({ maxSteps: 2 });
  assert.equal(r.run.state().position.line, 3);
  r.run.run();
  assert.equal(r.run.status, 'done');
  // a breakpoint on the first line of a later driver call stops a long run, and one on a final return stops too
  const job = {
    id: 'bp', precision: 3, features: [], memory: [{ name: 'c', kind: 'scalar' }],
    routines: [{ name: 'f', params: [{ name: 'c', kind: 'scalar', mode: 'out' }] }, { name: 'g', params: [] }],
    tests: () => [{}],
    *driver(ctx) { yield* ctx.call('f', {}); yield* ctx.call('g', {}); },
    check: () => ({ ok: true }),
  };
  const two = new JobSession(job, { f: 'c = 1\nreturn c', g: 'return' }).startDeck(0);
  assert.equal(two.run({ breakpoints: new Set(['g:1']) }), 'paused');
  assert.deepEqual(two.state().position, { routine: 'g', line: 1, depth: 0 });
  const fin = new JobSession(job, { f: 'c = 1\nreturn c', g: 'return' }).startDeck(0);
  assert.equal(fin.run({ breakpoints: new Set(['f:2']) }), 'paused');
  assert.equal(fin.state().position.line, 2);
  assert.equal(fin.state().steps, 2);   // the driver call and c = 1; the final return takes none
  // a slice that ends on the clock between two calls: the next call's first line is not where the run resumed
  const gap = new JobSession(job, { f: 'c = 1\nreturn c', g: 'return' }).startDeck(0);
  assert.equal(gap.run({ ms: 0 }), 'paused');
  assert.equal(gap.state().position, null);
  assert.equal(gap.run({ breakpoints: new Set(['g:1']) }), 'paused');
  assert.deepEqual([gap.state().position, gap.ran], [{ routine: 'g', line: 1, depth: 0 }, 0]);
  assert.equal(gap.run({ breakpoints: new Set(['g:1']) }), 'done');      // resumed from it: passed
});

test('fast and traced runs are observably identical', () => {
  const src = `n = len(x)
for i in range(n):
  acc = 0
  for j in range(n):
    acc += A[i, j] * x[j]
  y[i] = sqrt(abs(acc)) / 3.0 - x[i]
y[0:n - 1] += 0.5 * y[1:n]`;
  const opts = { p: 4, params: [MAT('A'), VEC('x'), VEC('y')], dims: { n: 5 }, inputs: { A: [[1, 2, 3, 4, 5], [2, 3, 4, 5, 6], [7, 1, 2, 3, 4], [3, 3, 3, 9, 1], [0.1, 0.2, 0.3, 0.4, 0.5]], x: [0.11, 0.22, 0.333, 0.4444, 0.55555] } };
  const a = machine(src, { ...opts, tracing: false }), b = machine(src, { ...opts, tracing: true });
  ok(a); ok(b);
  assert.deepEqual(a.mem, b.mem);
  assert.equal(a.run.vm.cycles, b.run.vm.cycles);
  assert.equal(a.run.vm.steps, b.run.vm.steps);
  assert.deepEqual(Array.from(a.run.arrays.get('y').shadows()), Array.from(b.run.arrays.get('y').shadows()));
});

test('real literals and inputs are correctly rounded from their decimal text', () => {
  const bad = machine('b = 2.5e301 * 1e10', { p: 2 });
  assert.match(bad.errors[0].message, /out of range/);
  const r = machine('a = 0.155\nreturn a', { p: 2, params: [OUT('a'), VEC('x')], dims: { n: 2 }, inputs: { x: [0.155, '0.145'] } });
  assert.equal(text(r, 'a'), '0.16');
  assert.deepEqual(r.mem.x, [0.16, 0.14]);
  assert.equal(fp.toText(fp.fromValue(0.155, 2)), '0.16');
});

test('acc at p = 7 uses 14 digits (BigInt path), checked against decimal.js', async () => {
  const { default: Decimal } = await import('decimal.js');
  const D14 = Decimal.clone({ precision: 14, rounding: Decimal.ROUND_HALF_EVEN });
  const D7 = Decimal.clone({ precision: 7, rounding: Decimal.ROUND_HALF_EVEN });
  const x = ['1.234567', '-7.654321', '3.141593', '2.718282', '1e-30'];
  const y = ['9.876543', '1.111111', '-2.222222', '0.5', '1'];
  const r = machine(`acc = 0
for i in range(len(x)):
  acc += x[i] * y[i]
s = acc
acc = 1.0 + x[4]
t = acc
return s, t`, { p: 7, params: [VEC('x', 'in'), VEC('y', 'in'), OUT('s'), OUT('t')], dims: { n: 5 }, inputs: { x, y } });
  ok(r);
  let acc = new D14(0);
  for (let i = 0; i < 5; i++) acc = D14.add(acc, D14.mul(x[i], y[i]));
  const want = new D7(acc).toSignificantDigits(7, Decimal.ROUND_HALF_EVEN);
  const got = r.run.memory().scalars.find((v) => v.name === 's').text;
  assert.ok(new Decimal(got).eq(want), `${got} vs ${want}`);
  assert.equal(r.run.memory().scalars.find((v) => v.name === 't').text, '1.000000'); // 1 + 1e-30, no overflow of 2^53
});

test('regression: a built-in name is reserved, and an helper-product routine and dot work at the bench', () => {
  assert.throws(() => machine('pass', {
    extraRoutines: [{ name: 'dot', params: [] }], sources: { dot: 'pass' },
  }), /routine dot.*reserved word or built-in name/);
  const r = machine('s = helper(x, x)\nt = dot(x, x)\nreturn s, t', {
    params: [VEC('x'), OUT('s'), OUT('t')], dims: { n: 2 }, inputs: { x: [1, 2] }, noRun: true,
    extraRoutines: [{ name: 'helper', params: [VEC('u', 'in', ['m']), VEC('v', 'in', ['m']), OUT('r')] }],
    sources: { helper: 'r = 0\nfor i in range(len(v)):\n    r = r + u[i] * v[i]\nreturn r' },
  });
  ok(r);
  const res = r.run.execImmediate('q = helper(x, x)');
  assert.equal(res.ok, true, JSON.stringify(res.error || res.fault));
  assert.equal(r.run.execImmediate('q').value.text, '5.00');
  assert.equal(r.run.execImmediate('dot(x, x)').value.text, '5.00');
  r.run.run();
  assert.equal(text(r, 's'), '5.00');
  assert.equal(text(r, 't'), '5.00');
});

test('regression: dot is always real: int vectors are converted and cost cycles; empty dot is real zero', () => {
  const r = machine('s = dot(q, q)\ne = dot(q[1:1], q[1:1])\nreturn s, e', { params: [VEC('q', 'inout', ['n'], 'int'), OUT('s'), OUT('e')], dims: { n: 3 }, inputs: { q: [1000, 2, 3] } });
  ok(r);
  assert.equal(cyc(r), 5);
  const sc = r.run.memory().scalars;
  assert.equal(sc.find((v) => v.name === 's').text, '1000000'); // 1.00e6 + 4 + 9 at 3 digits
  assert.equal(sc.find((v) => v.name === 'e').type, 'real');
});

test('shape symbols and deck dimensions are private at every call depth and in Try', () => {
  const opts = { params: [VEC('x')], dims: { n: 4, m: 2 } };
  for (const name of ['n', 'm']) {
    const body = `y = ${name}`;
    assert.match(machine(body, opts).errors[0].message, /unknown name/);
    const called = machine('helper(x)', { ...opts, extraRoutines: [{ name: 'helper', params: [VEC('v')] }], sources: { helper: body } });
    assert.match(called.errors[0].message, /unknown name/);
    const { run } = machine('x[0] = len(x)', { ...opts, noRun: true });
    assert.match(run.execImmediate(name).error.message, /unknown name/);
    run.run();
    assert.match(run.execImmediate(name).error.message, /unknown name/);
    assert.equal(run.execImmediate(`${name} = len(x)`).ok, true);
  }
});

test('regression: immediate-line compile errors come back as diagnostics and state is restored', () => {
  const r = machine('y = 1.0\ny = y * 3.0\nreturn y', { params: [OUT('y')], noRun: true, tracing: false });
  const run = r.run;
  run.run({ maxSteps: 1 });
  const res = run.execImmediate('1e301');
  assert.equal(res.ok, false);
  assert.match(res.error.message, /out of range/);
  assert.equal(run.vm.tracing, false);
  assert.equal(run.execImmediate('y * 2').ok, true);
  assert.equal(run.vm.tracing, false);
  assert.equal(run.vm.cycles, 0);
  run.run();
  assert.equal(run.status, 'done');
});

test('regression: native scalar inputs and results preserve values, shadows and integer checks', () => {
  assert.throws(() => machine('pass', {
    natives: { f: { params: [{ ...IN('k'), mode: 'inout' }], cost: 0, run() {} } },
  }), /native f k.*scalar parameter is 'in' or 'out'.*not 'inout'/);
  const seen = [];
  const natives = {
    f: {
      params: [IN('k', 'int'), IN('z'), OUT('next', 'int'), OUT('updated')], cost: 0,
      run({ args }) {
        seen.push(args.k.value, args.z.value, args.z.shadow);
        args.next.set(args.k.value + 1);
        args.updated.set(2.5, 2.4);
      },
    },
    g: { params: [OUT('k', 'int')], cost: 0, run(io) { io.args.k.set(1.5); } },
  };
  let r = machine('k = 2\nz = 1.5\nk, z = f(k, z)\nreturn k, z', { params: [OUT('k', 'int'), OUT('z')], natives });
  ok(r);
  assert.deepEqual(seen, [2, 1.5, 1.5]);
  assert.equal(text(r, 'k'), '3');
  assert.equal(r.run.memory().scalars.find((v) => v.name === 'z').shadow, 2.4);
  r = machine('k = g()\nreturn k', { params: [OUT('k', 'int')], natives });
  assert.equal(r.fault.kind, 'type');
});

test('regression: time slices stay near their budget even with long vector statements, traced or not', () => {
  // traced (Run, a stepped test run on): a full tape stops formatting entries, so tracing costs little more
  for (const tracing of [false, true]) {
    const r = machine('for k in range(1, 100001):\n  x[:] = (x * 1.1) + x + x\n  x[:] = 0.0', { params: [VEC('x')], dims: { n: 4096 }, noRun: true, tracing, limits: { stepsPerTest: 1e10 } });
    r.run.run({ ms: 8 }); // warm up
    const times = [];
    for (let i = 0; i < 5; i++) { const t = performance.now(); r.run.run({ ms: 8 }); times.push(performance.now() - t); }
    times.sort((a, b) => a - b);
    assert.ok(times[2] < 20, `tracing ${tracing}: median slice ${times[2].toFixed(1)} ms for an 8 ms budget`);
  }
});

// ---------------------------------------------------------------- UI API additions

test('UI: immediate calls are bounded by a small step cap and a failed line changes nothing', () => {
  const r = machine('y = 1.0\nreturn y', {
    params: [VEC('x'), OUT('y')], dims: { n: 2 }, inputs: { x: [1, 2] }, noRun: true,
    extraRoutines: [{ name: 'spin', params: [VEC('v', 'inout', ['m'])] }],
    sources: { spin: 'v[0] = 9.0\ni = 0\nwhile i >= 0:\n  i = i + 1 - 1' },
  });
  const run = r.run;
  const steps0 = run.state().steps;
  const t = performance.now();
  let res = run.execImmediate('spin(x)');
  assert.ok(performance.now() - t < 2000);
  assert.equal(res.ok, false);
  assert.equal(res.fault.kind, 'step-cap');
  assert.match(res.fault.message, /200000 steps; nothing was changed/);
  assert.equal(run.arrays.get('x').text(0), '1.00');   // the callee's write was undone
  assert.equal(run.state().steps, steps0);
  assert.equal(run.state().position.line, 1);
  assert.equal(run.tampered, false);
  res = run.execImmediate('spin(x)', { stepCap: 50 });
  assert.match(res.fault.message, /more than 50 steps/);
  res = run.execImmediate('x[0] = 1.0 / 0');            // any failed line restores
  assert.equal(res.fault.kind, 'divide-by-zero');
  run.run();
  assert.equal(run.status, 'done');
});

test('UI: tracing can be switched on a running deck', () => {
  const r = machine('y = 1.0\ny = y * 2.0\ny = y * 3.0\nreturn y', { params: [OUT('y')], noRun: true, tracing: false });
  const run = r.run;
  assert.equal(run.tracing, false);
  assert.equal(run.step().tape, null);
  run.setTracing(true);
  assert.equal(run.tracing, true);
  const st = run.step();
  assert.equal(st.tape[0].text, '1.00 × 2.00 = 2 → 2.00');
  run.setTracing(false);
  assert.equal(run.step().access, null);
});

test('UI: after a fault the stack, frames and registers stay inspectable (fast runs too)', () => {
  for (const tracing of [false, true]) {
    const r = machine('k = 3\nacc = 2.5\nhelper(x, k)', {
      params: [VEC('x')], dims: { n: 3 }, inputs: { x: [1, 0, 2] }, tracing,
      extraRoutines: [{ name: 'helper', params: [VEC('v', 'inout', ['m']), IN('j', 'int')] }],
      sources: { helper: 't = 7\nacc = 1.25\nv[0] = v[0] / v[1]' },
    });
    assert.equal(r.run.status, 'faulted');
    const st = r.run.state();
    assert.deepEqual(st.position, { routine: 'helper', line: 3, depth: 1 });
    assert.deepEqual(st.stack, [{ routine: 'main', line: 3 }, { routine: 'helper', line: 3 }]);
    const helper = r.run.frame();
    assert.equal(helper.routine, 'helper');
    assert.equal(helper.scalars.find((s) => s.name === 't').text, '7');
    assert.equal(helper.acc.text, '1.25000');
    assert.equal(r.run.frame(0).acc.text, '2.50000');
    assert.equal(r.run.frame(0).scalars.find((s) => s.name === 'k').text, '3');
    assert.equal(r.run.run(), 'faulted');               // nothing more runs
    assert.equal(r.run.execImmediate('v[0] + 1.0').value.text, '2.00'); // the bench works at the fault
  }
});

test('UI: statement counts and run-until-statement land just before a fault', () => {
  const src = 'for i in range(5):\n  y = 10.0 / x[i]\nreturn y';
  const opts = { params: [VEC('x', 'in', ['n']), OUT('y')], dims: { n: 5 }, inputs: { x: [1, 2, 3, 0, 5] } };
  const fast = machine(src, { ...opts, tracing: false });
  const k = fast.run.fault.statement;
  assert.equal(k, 8);                                   // header,body ×3, header, faulting body
  assert.equal(fast.run.state().statements, 8);
  const again = machine(src, { ...opts, noRun: true });
  assert.equal(again.run.run({ untilStatement: k - 1 }), 'paused');
  assert.equal(again.run.ran, 7);
  assert.equal(again.run.statements, 7);
  assert.deepEqual(again.run.state().position, { routine: 'main', line: 2, depth: 0 });
  assert.equal(again.run.run({ untilStatement: k - 1 }), 'paused');   // already there: no-op
  assert.equal(again.run.ran, 0);
  const st = again.run.step();
  assert.equal(st.status, 'faulted');
  assert.equal(st.ran, 1);
  assert.equal(again.run.run({ maxSteps: 3 }), 'faulted');
  assert.equal(again.run.ran, 0);
});

test('UI: MemArray.driftAll gives every cell\'s drift in one pass, matching drift()', () => {
  const r = machine('c = (1000.0 + 1.0) - 1000.0\nx[0] = c\nx[1] = 1.0 / 3.0\nx[2] = sqrt(-0.0)', { params: [VEC('x')], dims: { n: 4 }, inputs: { x: [0, 0, 0, 7] } });
  const A = r.run.arrays.get('x');
  const all = A.driftAll(3);
  assert.equal(all.length, 4);
  for (let i = 0; i < 4; i++) {
    const d = A.drift(i, 0, 3);
    if (Number.isNaN(d)) assert.ok(Number.isNaN(all[i])); else assert.equal(all[i], d);
  }
  assert.equal(all[0], 1);                              // machine 0, shadow 1: no correct digits
  assert.ok(all[1] > 0 && all[1] < 1e-2);
  assert.equal(all[3], 0);
  const L = machine('L[1, 0] = 1.0 / 3.0', { params: [MAT('L', 'inout', ['n', 'n'], { mask: 'lower' })], dims: { n: 2 } }).run.arrays.get('L');
  assert.equal(L.driftAll(3)[1], 0);                    // the cell that does not exist
});

test('regression: after any fault, state().position and frame() agree with the fault line', () => {
  const natives = { boom: { params: [], cost: 0, run(io) { io.fault('native trouble'); } }, burn: { params: [], cost: 100, run() {} } };
  const extra = [{ name: 'sub', params: [OUT('o')] }, { name: 'ret', params: [] }, { name: 'nothing', params: [OUT('q')] }];
  const sources = { sub: 'z = 1.0\no = z * 1.0\nreturn o', ret: 'w = 1.0 * 1.0\nreturn', nothing: 'if 1 < 0:\n    return 1' };
  const p = { params: [VEC('x'), VEC('q', 'inout', ['n'], 'int')], dims: { n: 2 }, inputs: { x: [1, -1] }, natives, extraRoutines: extra, sources };
  const cases = [
    ['y = 1.0\nwhile 1 < 2:\n  y = y * 1.0', 'cycle-cap', { cyclesPerTest: 10 }],
    ['i = 0\nwhile i >= 0:\n  i = i + 0', 'step-cap', { stepsPerTest: 100 }],
    ['y = 1.0 * 1.0\ny = y * 1.0\no = sub()', 'cycle-cap', { cyclesPerTest: 2 }],      // cap hit on a call statement
    ['y = 1.0 * 1.0\nret()', 'cycle-cap', { cyclesPerTest: 1 }],                     // cap hit on a return statement
    ['y = 1.0\nburn()', 'cycle-cap', { cyclesPerTest: 50 }],                          // cap hit by a native
    ['y = 1.0\ny = x[0] / 0', 'divide-by-zero'],
    ['y = 1.0\ny = sqrt(x[1])', 'sqrt-negative'],
    ['y = 1e200\ny = y * y', 'overflow'],
    ['k = 1000000\nk = k * k', 'integer-overflow'],
    ['y = 1.0\ny = x[2]', 'index'],
    ['y = 1.0\nq[0] = 0.5', 'type'],
    ['y = 1.0\nx[0:2] = x[0:1]', 'shape'],
    ['y = 1.0\ny = zz\nzz = 1', 'unassigned'],
    ['y = 1.0\no2 = nothing()', 'unassigned'],                                           // callee ends without returning a result
    ['y = 1.0\nboom()', 'native'],
  ];
  for (const [src, kind, limits] of cases) {
    const r = machine(src, { ...p, limits: limits || {} });
    assert.equal(r.errors.length, 0, src + ': ' + r.errors.map((e) => e.message));
    assert.ok(r.fault, `no fault for ${src}`);
    assert.equal(r.fault.kind, kind, src);
    const st = r.run.state(), fr = r.run.frame();
    assert.deepEqual([st.position.routine, st.position.line], [r.fault.routine, r.fault.line], `position for ${src}`);
    assert.deepEqual([fr.routine, fr.line], [r.fault.routine, r.fault.line], `frame for ${src}`);
    assert.deepEqual(st.stack[st.stack.length - 1], { routine: r.fault.routine, line: r.fault.line });
    assert.deepEqual(r.fault.stack, st.stack, `fault.stack for ${src}`);
  }
});

test('// and %: floored integer division, remainder has the sign of b, free, ints only', () => {
  const params = [IN('a', 'int'), IN('b', 'int'), OUT('q', 'int'), OUT('r', 'int')];
  const cases = [[7, 2, 3, 1], [-7, 2, -4, 1], [7, -2, -4, -1], [-7, -2, 3, -1], [6, -3, -2, 0], [0, -5, 0, 0], [-1000000000, -1, 1000000000, 0], [5, 7, 0, 5], [-5, 7, -1, 2]];
  for (const [a, b, q, r] of cases) {
    const m = machine('q = a // b\nr = a % b\nreturn q, r', { params, inputs: { a, b } });
    assert.equal(m.fault, null, `${a}, ${b}`);
    assert.ok(Object.is(m.mem.q, q) && Object.is(m.mem.r, r), `${a} // and % ${b} gave ${m.mem.q}, ${m.mem.r}`);
    assert.equal(a, b * m.mem.q + m.mem.r);
    assert.equal(m.state.cycles, 0);
  }
  // parity test in a condition
  const par = machine('r = 0\nfor i in range(1, 10):\n  if i % 2 == 0:\n    r += i\nreturn r', { params: [OUT('r', 'int')] });
  assert.equal(par.mem.r, 20);
  // faults
  const z = machine('q = 1\nq = a % b\nreturn q, q', { params, inputs: { a: 3, b: 0 } });
  assert.deepEqual([z.fault.kind, z.fault.line], ['divide-by-zero', 2]);
  assert.equal(machine('q = a // 0\nreturn q, q', { params, inputs: { a: 3, b: 1 } }).fault.kind, 'divide-by-zero');
  const t = machine('x = 2.5\nq = x // 2\nreturn q, q', { params, inputs: { a: 1, b: 1 } });
  assert.equal(t.fault.kind, 'type');
  assert.match(t.fault.message, /\/\/ takes whole numbers only/);
  assert.equal(machine('q = 3 % 2.0\nreturn q, q', { params, inputs: { a: 1, b: 1 } }).fault.kind, 'type');
  // The old spellings give migration diagnostics.
  assert.match(machine('q = mod(3, 2)').errors[0].message, /write a % b/);
  assert.match(machine('q = div(3, 2)').errors[0].message, /write a \/\/ b/);
  ok(machine('mod = 3'));
});

test('fault messages say what went wrong and how to fix it', () => {
  const p = { params: [VEC('v'), MAT('A', 'inout', ['n', 'n'])], dims: { n: 4 }, inputs: { v: [1, 2, 3, 4] } };
  let r = machine('y = v[-5]', p);
  assert.equal(r.fault.kind, 'index');
  assert.match(r.fault.message, /v\[-5\] is out of range: v has 4 entries, v\[0\] to v\[3\]/);
  r = machine('y = v[4]', p);
  assert.match(r.fault.message, /v has 4 entries, v\[0\] to v\[3\]/);
  r = machine('y = A[-5, 0]', p);
  assert.match(r.fault.message, /4 rows \(0 to 3\) and 4 columns \(0 to 3\)/);
  r = machine('s = s + v[0]', p);
  assert.equal(r.fault.kind, 'unassigned');
  assert.match(r.fault.message, /'s' has no value yet.*s = 0 before the loop/);
  r = machine('i = 1000000 * 1000000', p);
  assert.equal(r.fault.kind, 'integer-overflow');
  assert.match(r.fault.message, /beyond ±10⁹/);
  r = machine('y = v[1 / 1]', p);
  assert.equal(r.fault.kind, 'type');
  assert.match(r.fault.message, /index must be an integer.*use \/\//);
});

// New order-code constructs: the driver contributes one step to each deck below.
for (const tracing of [true, false]) {
  const mode = tracing ? 'traced' : 'fast';
  test(`range forms, hidden counter, and last loop variable (${mode})`, () => {
    const cases = [
      ['range(4)', [0, 1, 2, 3], 3],
      ['range(2, 5)', [2, 3, 4], 4],
      ['range(1, 8, 3)', [1, 4, 7], 7],
      ['range(5, -1, -2)', [5, 3, 1], 1],
      ['range(999999999, 1000000000, 2)', [999999999], 999999999],
      ['range(-999999999, -1000000000, -2)', [-999999999], -999999999],
      ['range(0)', [], 99],
      ['range(4, 2)', [], 99],
      ['range(0, 3, -1)', [], 99],
    ];
    for (const [range, values, last] of cases) {
      const r = machine(`i = 99\nk = 0\nfor i in ${range}:\n  x[k] = i\n  k += 1\nreturn i`, {
        tracing, params: [VEC('x', 'out', ['n'], 'int'), OUT('last', 'int')], dims: { n: 4 },
      });
      ok(r);
      assert.deepEqual(r.mem.x, [...values, ...Array(4 - values.length).fill(0)], range);
      assert.equal(r.mem.last, last, range);
      assert.equal(cyc(r), 0, range);
      assert.equal(r.state.steps, 4 + 3 * values.length, range);
      assert.equal(r.session.size, 5, range);
    }
    const r = machine('k = 0\nfor i in range(3):\n  x[k] = i\n  k += 1\n  i = 99\nreturn i', {
      tracing, params: [VEC('x', 'out', ['n'], 'int'), OUT('last', 'int')], dims: { n: 3 },
    });
    ok(r);
    assert.deepEqual(r.mem.x, [0, 1, 2]);
    assert.equal(r.mem.last, 99); // The body's last assignment remains after iteration ends.
    assert.equal(cyc(r), 0);
    assert.equal(r.state.steps, 15);
    for (const range of ['range(0, 2, 0)', 'range(2.0)', 'range(0.0, 2)', 'range(0, 2, 1.0)']) {
      const f = machine(`for i in ${range}:\n  pass`, { tracing });
      assert.equal(f.errors.length, 0);
      assert.equal(f.fault.kind, 'type', range);
      assert.equal(f.state.steps, 2);
      assert.equal(cyc(f), 0);
      if (range.endsWith(', 0)')) assert.equal(f.fault.message, 'range step must not be 0');
    }
  });

  test(`continue in for and while, elif, and free pass (${mode})`, () => {
    const r = machine(`s = 0
for i in range(4):
  if i == 1:
    continue
  s += i
j = 0
while j < 4:
  j += 1
  if j == 2:
    continue
  s += j
if s < 0:
  s = 99
elif s == 13:
  pass
else:
  s = 100
return s`, { tracing, params: [OUT('s', 'int')] });
    ok(r);
    assert.equal(r.mem.s, 13);
    assert.equal(cyc(r), 0);
    assert.equal(r.state.steps, 35);
    assert.equal(r.session.size, 15);
    const empty = machine('pass\nreturn\npass', { tracing });
    ok(empty);
    assert.equal(empty.state.steps, 1);
    assert.equal(empty.session.size, 0);
    assert.equal(cyc(empty), 0);
  });

  test(`integer // and % floor, and reject real operands and zero divisors (${mode})`, () => {
    for (const [a, b, q, rem] of [[-7, 2, -4, 1], [7, -2, -4, -1], [-7, -2, 3, -1], [7, 2, 3, 1]]) {
      const r = machine(`q = ${a} // ${b}\nr = ${a} % ${b}\nreturn q, r`, {
        tracing, params: [OUT('q', 'int'), OUT('r', 'int')],
      });
      ok(r);
      assert.deepEqual(r.mem, { q, r: rem });
      assert.equal(a, b * q + rem);
      assert.equal(cyc(r), 0);
      assert.equal(r.state.steps, 3);
    }
    for (const op of ['//', '%']) {
      for (const [expr, kind] of [[`2.5 ${op} 2`, 'type'], [`2 ${op} 2.5`, 'type'], [`2 ${op} 0`, 'divide-by-zero']]) {
        const r = machine(`s = ${expr}`, { tracing });
        assert.equal(r.errors.length, 0);
        assert.equal(r.fault.kind, kind, expr);
        assert.equal(cyc(r), 0);
        assert.equal(r.state.steps, 2);
      }
    }
  });

  test(`len and half-open slices with omitted bounds and overlapping copy (${mode})`, () => {
    const r = machine(`nv = len(x)
ns = len(x[1:3])
nm = len(A)
nr = len(A[0, :])
nc = len(A[:, 0])
x[1:] = x[:3]
y[:2] = x[2:]
y[2:] = x[:2]
return nv, ns, nm, nr, nc`, {
      tracing, params: [VEC('x'), VEC('y'), MAT('A', 'in', ['m', 'n']), ...['nv', 'ns', 'nm', 'nr', 'nc'].map(n => OUT(n, 'int'))],
      dims: { n: 4, m: 2 }, inputs: { x: [1, 2, 3, 4] },
    });
    ok(r);
    assert.deepEqual(r.mem.x, [1, 1, 2, 3]);
    assert.deepEqual(r.mem.y, [2, 3, 1, 1]);
    assert.deepEqual(['nv', 'ns', 'nm', 'nr', 'nc'].map(n => r.mem[n]), [4, 2, 2, 4, 2]);
    assert.equal(cyc(r), 0);
    assert.equal(r.state.steps, 16); // driver + 8 assignments + 7 slice stores
    const empty = machine('x[3:1] = 9\nx[4:] = 9\nx[:0] = 9', { tracing, params: [VEC('x')], dims: { n: 4 }, inputs: { x: [1, 2, 3, 4] } });
    ok(empty);
    assert.deepEqual(empty.mem.x, [1, 2, 3, 4]);
    assert.equal(empty.state.steps, 4);
    assert.equal(cyc(empty), 0);
    for (const slice of ['x[5:0]', 'x[0:5]', 'x[-4:0]', 'x[0:-4]', 'A[2:0, 4:0]', 'A[4:0, 2:0]', 'A[2:0, -4:0]', 'A[-4:0, 2:0]']) {
      // A sub-matrix may only be used as a call argument. Check both axes even if the other is empty.
      const matrix = slice.startsWith('A');
      const r = machine(matrix ? `take(${slice})` : `${slice} = 9`, {
        tracing, params: [VEC('x'), MAT('A')], dims: { n: 3 },
        extraRoutines: matrix ? [{ name: 'take', params: [MAT('B', 'in', ['r', 'c'])] }] : [],
        sources: matrix ? { take: 'pass' } : {},
      });
      assert.equal(r.errors.length, 0, slice);
      assert.equal(r.fault.kind, 'index', slice);
      assert.equal(cyc(r), 0);
      assert.equal(r.state.steps, 2);
    }
    const bad = machine('s = x[-6]', { tracing, params: [VEC('x')], dims: { n: 5 } });
    assert.equal(bad.fault.kind, 'index');
    assert.equal(bad.fault.message, 'x[-6] is out of range: x has 5 entries, x[0] to x[4].');
    assert.equal(bad.state.steps, 2);
    assert.equal(cyc(bad), 0);
  });

  test(`swaps exchange scalar values, elements and rows, taking addresses first (${mode})`, () => {
    const r = machine(`a = 7
b = 9
a, b = b, a
x[0], x[2] = x[2], x[0]
A[0, :], A[1, :] = A[1, :], A[0, :]
i = 0
i, x[i] = x[i], i
return a, b, i`, {
      tracing, params: [VEC('x'), MAT('A', 'inout', ['m', 'n']), OUT('a', 'int'), OUT('b', 'int'), OUT('i')],
      dims: { n: 3, m: 2 }, inputs: { x: [1, 2, 3], A: [[1, 2, 3], [4, 5, 6]] },
    });
    ok(r);
    assert.deepEqual(r.mem, { x: [0, 2, 1], A: [[4, 5, 6], [1, 2, 3]], a: 9, b: 7, i: 3 });
    assert.equal(cyc(r), 0);
    assert.equal(r.state.steps, 14); // driver + 7 statements + both rows' 6 stores
    assert.equal(r.session.size, 7);
  });

  test(`len evaluates bounds at their cost without reading masked entries (${mode})`, () => {
    const r = machine('nv = len(x[1 + sign(1.0 - 2.0):])\nnr = len(L[0, :])\nreturn nv, nr', {
      tracing, params: [VEC('x'), MAT('L', 'in'), OUT('nv', 'int'), OUT('nr', 'int')],
      memory: [VEC('x'), MAT('L', 'in', ['n', 'n'], { mask: 'lower' }), OUT('nv', 'int'), OUT('nr', 'int')],
      dims: { n: 3 },
    });
    ok(r);
    assert.equal(r.mem.nv, 3);
    assert.equal(r.mem.nr, 3); // L[0, 1] and L[0, 2] do not exist, but len reads neither.
    assert.equal(cyc(r), 1);
    assert.equal(r.state.steps, 3);
    const restricted = machine('nread = len(L[0, :])', {
      tracing, params: [MAT('L', 'in', ['n', 'n'], { mask: 'lower' })], dims: { n: 3 },
    });
    // A parameter mask restricts the view itself (§6.4), before len can query it.
    assert.equal(restricted.fault.kind, 'index');
    assert.match(restricted.fault.message, /reaches outside the part of L this routine may use/);
    for (const bounds of ['1.0:2', '0:2.0', '0:1 // 0']) {
      const f = machine(`nread = len(x[${bounds}])`, { tracing, params: [VEC('x')], dims: { n: 3 } });
      assert.equal(f.errors.length, 0);
      assert.equal(f.fault.kind, bounds.includes('//') ? 'divide-by-zero' : 'type');
      assert.equal(cyc(f), 0);
      assert.equal(f.state.steps, 2);
    }
  });

  test(`augmented assignment on a bare vector (${mode})`, () => {
    const r = machine('v /= s', { tracing, params: [VEC('v'), IN('s')], dims: { n: 3 }, inputs: { v: [2, 4, 6], s: 2 } });
    ok(r);
    assert.deepEqual(r.mem.v, [1, 2, 3]);
    assert.equal(cyc(r), 12);
    assert.equal(r.state.steps, 5);
    assert.equal(r.session.size, 1);
  });

  test(`one and two results, free final return and counted early return (${mode})`, () => {
    const r = machine('a = one(4)\nb, c = pair(a)\nreturn b, c', {
      tracing, params: [OUT('b', 'int'), OUT('c', 'int')],
      extraRoutines: [{ name: 'one', params: [IN('x', 'int'), OUT('result', 'int')] }, { name: 'pair', params: [IN('x', 'int'), OUT('left', 'int'), OUT('right', 'int')] }],
      sources: { one: 't = x + 1\nreturn t', pair: 'a = x * 2\nb = x * 3\nreturn a, b' },
    });
    ok(r);
    assert.deepEqual(r.mem, { b: 10, c: 15 });
    assert.equal(cyc(r), 0);
    assert.equal(r.state.steps, 6);
    assert.equal(r.session.size, 5);
    const early = machine('t = 7\nif t > 0:\n  return t\nt = 9\nreturn t', { tracing, params: [OUT('result', 'int')] });
    ok(early);
    assert.equal(early.mem.result, 7);
    assert.equal(early.state.steps, 4);
    assert.equal(early.session.size, 4);
    assert.equal(cyc(early), 0);
    const fall = machine('if 1 > 2:\n  return 7', { tracing, params: [OUT('result', 'int')] });
    assert.equal(fall.errors.length, 0);
    assert.equal(fall.fault.kind, 'unassigned');
    assert.match(fall.fault.message, /main ended without returning result/);
    assert.equal(fall.mem.result, undefined);
    assert.equal(fall.state.steps, 2);
    assert.equal(cyc(fall), 0);
  });

  test(`failed result validation and return work exceeding caps leave all targets unchanged (${mode})`, () => {
    for (const [body, limits, kind, cycles, steps] of [
      ['return 3.0, 4.5', {}, 'type', 0, 5],
      ['return 1.0 + 2.0, 3.0 * 4.0', { cyclesPerTest: 1 }, 'cycle-cap', 2, 5],
      ['return 3.0, 4.0', { stepsPerTest: 4 }, 'step-cap', 0, 5],
    ]) {
      const r = machine('a = 10\nb = 20\na, b = pair()', {
        tracing, limits, extraRoutines: [{ name: 'pair', params: [OUT('first'), OUT('second', kind === 'type' ? 'int' : 'real')] }], sources: { pair: body },
      });
      assert.equal(r.errors.length, 0);
      assert.equal(r.fault.kind, kind);
      assert.equal(r.fault.routine, 'pair');
      assert.equal(r.fault.line, 1);
      const locals = Object.fromEntries(r.run.frame(0).scalars.map(v => [v.name, v.value]));
      assert.equal(locals.a, 10);
      assert.equal(locals.b, 20);
      assert.equal(cyc(r), cycles);
      assert.equal(r.state.steps, steps);
    }
  });

  test(`native results stage until completion, require every value, and obey caps (${mode})`, () => {
    for (const outcome of ['success', 'missing', 'cycle-cap', 'step-cap']) {
      let r;
      const native = {
        params: [VEC('v', 'out'), OUT('first'), OUT('second')], cost: 3,
        run({ args }) {
          args.first.set(30);
          args.v.set(0, 7);
          const locals = Object.fromEntries(r.run.frame(0).scalars.map(v => [v.name, v.value]));
          assert.equal(locals.a, 10);
          assert.equal(locals.b, 20);
          if (outcome !== 'missing') args.second.set(40);
        },
      };
      r = machine('a = 10\nb = 20\na, b = pair(x)\nreturn a, b', {
        tracing, noRun: true, params: [VEC('x'), OUT('a'), OUT('b')], dims: { n: 1 }, natives: { pair: native },
        limits: outcome === 'cycle-cap' ? { cyclesPerTest: 2 } : outcome === 'step-cap' ? { stepsPerTest: 3 } : {},
      });
      assert.equal(r.errors.length, 0);
      r.run.run();
      assert.deepEqual(r.run.snapshot().x, [7]); // Array writes are not staged.
      assert.equal(r.run.state().steps, 4);
      if (outcome === 'success') {
        assert.equal(r.run.fault, null);
        assert.deepEqual(r.run.snapshot(), { x: [7], a: 30, b: 40 });
        assert.equal(cyc(r), 3);
      } else {
        assert.equal(r.run.fault.kind, outcome === 'missing' ? 'native' : outcome);
        if (outcome === 'missing') assert.match(r.run.fault.message, /did not give a value for second/);
        const locals = Object.fromEntries(r.run.frame(0).scalars.map(v => [v.name, v.value]));
        assert.equal(locals.a, 10);
        assert.equal(locals.b, 20);
        assert.equal(r.run.snapshot().a, undefined);
        assert.equal(r.run.snapshot().b, undefined);
        assert.equal(cyc(r), outcome === 'missing' ? 0 : 3);
      }
    }
  });

  test(`acc widens literals to 2p while evaluating indices at p (${mode})`, () => {
    const r = machine('acc = x[1 + sign(1.234 - 1.235)] + (1.234 - 1.2)\ny = acc\nreturn y', {
      tracing, p: 2, params: [VEC('x', 'in'), OUT('y')], dims: { n: 3 }, inputs: { x: [100, 200, 0] },
    });
    ok(r);
    // At p, the index is 1 + sign(1.2 - 1.2) = 2. At 2p it would incorrectly be 0.
    // The value expression retains 1.234 at 2p and produces 0.034, not zero.
    assert.equal(text(r, 'y'), '0.034');
    assert.equal(cyc(r), 3);
    assert.equal(r.state.steps, 3);
    assert.equal(r.session.size, 2);
  });
}

test('Try displays vector and transposed matrix dimensions without reading an element', () => {
  const { run } = machine('pass', { params: [MAT('A', 'in', [2, 3]), VEC('v', 'in', [4])] });
  for (const [expr, expected] of [['A.shape', [2, 3]], ['A.T.shape', [3, 2]], ['v.shape', [4]]]) {
    const result = run.execImmediate(expr);
    assert.equal(result.ok, true);
    assert.deepEqual(result.value.items.map((n) => n.value), expected);
    assert.deepEqual(result.access.reads, []);
  }
});
