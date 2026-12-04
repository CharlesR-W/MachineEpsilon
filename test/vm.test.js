// VM semantics: types, costs, slices, acc, calls, faults, stepping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { machine, OUT, IN, VEC, MAT } from './helpers.js';
import { fp } from '../src/engine/index.js';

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
for i = 1 to n
  s = s + x[i]
d = s`, { params: [OUT('a'), OUT('b', 'int'), OUT('c'), OUT('d'), VEC('x', 'in')], dims: { n: 3 }, inputs: { x: [0.1, 0.2, 0.3] } });
  ok(r);
  assert.equal(text(r, 'a'), '3.50');
  assert.equal(text(r, 'b'), '14');
  assert.equal(text(r, 'c'), '1230');
  assert.equal(text(r, 'd'), '0.600');
  // costs: 7/2 -> 4; 1234 + 0.0 -> 1; s = 0 + x (int+real) and two more adds -> 3
  assert.equal(cyc(r), 8);
});

test('costs follow §2.2', () => {
  const cases = [
    ['y = 1.0 + 2.0', 1], ['y = 1.0 - 2.0', 1], ['y = 1.0 * 2.0', 1], ['y = 1.0 / 2.0', 4], ['y = sqrt(2.0)', 8],
    ['y = max(1.0, 2.0)', 1], ['y = min(1, 2)', 0], ['y = abs(-1.5)', 0], ['y = -(1.5)', 0], ['y = sign(-1.5) * 1.0', 1],
    ['y = 3 * 4 + 2 - 1', 0], ['k = 1\nif k < 2\n  y = 1.0', 0], ['if 1.0 < 2\n  y = 1.0\nelse\n  y = 2.0', 1],
    ['y = dot(x, x)', 5], ['x[1:3] = 2.0 * x[1:3]', 3], ['x[:] = x + x', 3], ['x[1:3] += 2.0 * x[1:3]', 6],
    ['y = 1.0\nswap x[1], x[2]', 0], ['acc = x[1] * x[2] + x[3]\ny = acc', 2],
  ];
  for (const [src, want] of cases) {
    const r = machine(src + '\ny = 0', { params: [VEC('x'), OUT('y')], dims: { n: 3 }, inputs: { x: [1, 2, 3] } });
    ok(r);
    assert.equal(cyc(r), want, src);
  }
});

test('integer overflow faults before the value is formed; repeated squaring does not hang', () => {
  let r = machine('x = 2\nwhile 1 < 2\n  x = x * x', { params: [] });
  assert.equal(r.fault.kind, 'integer-overflow');
  assert.equal(r.fault.line, 3);
  r = machine('x = 1000000000\nx = x + 1', {});
  assert.equal(r.fault.kind, 'integer-overflow');
  r = machine('x = -1000000000 - 1', {});
  assert.equal(r.fault.kind, 'integer-overflow');
  r = machine('y = 999999999 + 1\nz = -y', { params: [OUT('y', 'int')] });
  ok(r);
  assert.equal(text(r, 'y'), '1000000000');
  // the real path squares until the exponent passes 300
  r = machine('x = 2.0\nwhile 1 < 2\n  x = x * x', {});
  assert.equal(r.fault.kind, 'overflow');
});

test('step cap stops an integer-only infinite loop ("stopped after N steps")', () => {
  const r = machine('i = 0\nwhile i >= 0\n  i = i + 1 - 1', { limits: { stepsPerTest: 10000 } });
  assert.equal(r.fault.kind, 'step-cap');
  assert.match(r.fault.message, /stopped after 10000 steps, the step limit for this deck. The program may be in an endless loop/);
  assert.equal(r.run.vm.cycles, 0);
  assert.ok(r.run.vm.steps > 10000 && r.run.vm.steps <= 10001);
});

test('cycle cap', () => {
  const r = machine('y = 1.0\nwhile 1 < 2\n  y = y * 1.0', { limits: { cyclesPerTest: 100 } });
  assert.equal(r.fault.kind, 'cycle-cap');
  assert.equal(r.fault.line, 3);
});

test('faults report kind, routine and line', () => {
  const p = { params: [VEC('x'), MAT('A', 'inout', ['n', 'n']), VEC('q', 'inout', ['n'], 'int')], dims: { n: 2 }, inputs: { x: [1, -1] } };
  const cases = [
    ['y = 1.0\ny = x[1] / 0', 'divide-by-zero', 2],
    ['y = sqrt(x[2])', 'sqrt-negative', 1],
    ['y = x[3]', 'index', 1],
    ['y = A[0, 1]', 'index', 1],
    ['y = x[1.0]', 'type', 1],
    ['q[1] = 0.5', 'type', 1],
    ['y = z\nz = 1', 'unassigned', 1],
    ['x[1:2] = x[1:1]', 'shape', 1],
    ['y = x[2:3]', null, 0],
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
  const r = machine('for i = 1 to 2.0\n  y = 1', p);
  assert.equal(r.fault.kind, 'type');
  // underflow below 1e-300 flushes to zero (the shadow keeps the unrounded value); overflow faults
  const s = machine('y = 1e-200\ny = y * y\nz = 1e-200 / 1e200', { params: [OUT('y'), OUT('z')] });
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
  const t = machine('x[1] = 12345', p);
  ok(t);
  assert.equal(t.run.arrays.get('x').text(1), '12300');
});

test('ties to even in machine operations, shadows track unrounded values', () => {
  const r = machine(`a = 1.25 * 1.0
b = 1.35 * 1.0
c = (1000.0 + 1.0) - 1000.0
d = max(c, 0.5)
e = 2.0 / 3.0`, { p: 2, params: [OUT('a'), OUT('b'), OUT('c'), OUT('d'), OUT('e')] });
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
  const r = machine(`x[2:n] = x[1:n-1]
A[1, :] = A[:, 1]
swap A[2, :], A[3, :]
y[1:0] = 5.0
swap x[1], x[n]`, {
    params: [VEC('x'), VEC('y'), MAT('A')], dims: { n: 3 },
    inputs: { x: [1, 2, 3], A: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] },
  });
  ok(r);
  assert.deepEqual(r.mem.x, [2, 1, 1]);
  assert.deepEqual(r.mem.A, [[1, 4, 7], [7, 8, 9], [4, 5, 6]]);
  assert.deepEqual(r.mem.y, [0, 0, 0]);
});

test('acc: 2p-digit evaluation, exact products, rounding on read, per activation', () => {
  const r = machine(`acc = x[1] * x[2]
a = acc
acc -= 5.6
b = acc
c = x[1] * x[2] - 5.6
inner(d)`, {
    p: 3, params: [VEC('x', 'in'), OUT('a'), OUT('b'), OUT('c'), OUT('d')], dims: { n: 2 }, inputs: { x: [1.23, 4.56] },
    extraRoutines: [{ name: 'inner', params: [OUT('r')] }],
    sources: { inner: 'r = acc' },
  });
  ok(r);
  assert.equal(text(r, 'a'), '5.61');    // 5.6088 rounded on read
  assert.equal(text(r, 'b'), '0.00880'); // exact 5.6088 - 5.6
  assert.equal(text(r, 'c'), '0.0100');  // 5.61 - 5.60 without acc
  assert.equal(text(r, 'd'), '0');       // a fresh routine sees its own acc
});

test('calls: arrays by reference, in scalars by value, out scalars written back', () => {
  const r = machine(`k = 2
t = 1.5
scale(x, k, t, s)
h = k
scale(x[2:3], 1, t, s2)`, {
    params: [VEC('x'), OUT('s'), OUT('s2'), OUT('h', 'int')], dims: { n: 3 }, inputs: { x: [1, 2, 3] },
    extraRoutines: [{ name: 'scale', params: [VEC('v', 'inout', ['m']), IN('j', 'int'), IN('f'), OUT('total')] }],
    jobLibrary: [],
    sources: { scale: `total = 0\nfor i = 1 to m\n  v[i] = v[i] * f\n  total = total + v[i]\nj = 99` },
  });
  ok(r);
  assert.deepEqual(r.mem.x, [1.5, 4.5, 6.75]);
  assert.equal(text(r, 's'), '9.00');
  assert.equal(text(r, 's2'), '11.2'); // 4.50*1.5 = 6.75 -> 6.75; 3.00*1.5=4.50; 6.75+4.50 = 11.25 -> 11.2 (ties to even)
  assert.equal(text(r, 'h'), '2');
});

test('calls: shape binding, mismatches, read-only, out never assigned', () => {
  const extra = [{ name: 'f', params: [MAT('M', 'in', ['m', 'm']), VEC('v', 'out', ['m'])] }];
  let r = machine('f(A, x)', { params: [MAT('A'), VEC('x', 'inout', ['k'])], dims: { n: 3, k: 2 }, extraRoutines: extra, sources: { f: 'v[1] = M[1,1]' } });
  assert.equal(r.fault.kind, 'shape');
  assert.match(r.fault.message, /m is 3 from 'M' but 2 from 'v'/);
  r = machine('f(A[1:2, 2:3], x)', { params: [MAT('A'), VEC('x', 'inout', ['k'])], dims: { n: 3, k: 2 }, inputs: { A: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] }, extraRoutines: extra, sources: { f: 'v[1] = M[2,1]\nv[2] = M[1,2]' } });
  ok(r);
  assert.deepEqual(r.mem.x, [5, 3]);
  r = machine('f(A, x)', { params: [MAT('A'), VEC('x')], dims: { n: 2 }, extraRoutines: extra, sources: { f: 'M[1,1] = 1.0' } });
  assert.match(r.errors[0].message, /read-only/);
  r = machine('g(y)', { params: [], extraRoutines: [{ name: 'g', params: [OUT('o')] }], sources: { g: 'z = 1' } });
  assert.equal(r.fault.kind, 'unassigned');
  assert.match(r.fault.message, /out parameter 'o' of g was never given a value/);
  // int param given a real
  r = machine('h(1.5)', { params: [], extraRoutines: [{ name: 'h', params: [IN('i', 'int')] }], sources: { h: 'z = i' } });
  assert.equal(r.fault.kind, 'type');
  // recursion is rejected statically
  r = machine('a()', { params: [], extraRoutines: [{ name: 'a', params: [] }, { name: 'b', params: [] }], sources: { a: 'b()', b: 'a()' } });
  assert.match(r.errors[0].message, /recursion is not allowed/);
});

test('break and return', () => {
  const r = machine(`c = 0
for i = 1 to 10
  for j = 1 to 10
    if j > 2
      break
    c = c + 1
  if i == 4
    break
d = i
return
d = 99`, { params: [OUT('c', 'int'), OUT('d', 'int')] });
  ok(r);
  assert.equal(text(r, 'c'), '8');
  assert.equal(text(r, 'd'), '4');
});

test('for loops: bounds once, downto, empty ranges, loop variable keeps last value', () => {
  const r = machine(`n2 = 3
c = 0
for i = 1 to n2
  n2 = 10
  c = c + 1
for k = 3 downto 1
  last = k
for e = 5 to 4
  c = 100`, { params: [OUT('c', 'int'), OUT('last', 'int')] });
  ok(r);
  assert.equal(text(r, 'c'), '3');
  assert.equal(text(r, 'last'), '1');
});

test('masks: only the stored triangle exists', () => {
  const p = { params: [MAT('L', 'inout', ['n', 'n'], { mask: 'lower' })], dims: { n: 3 } };
  let r = machine('L[3, 1] = 2.0\ny = L[2, 2]', p);
  ok(r);
  r = machine('y = L[1, 2]', p);
  assert.equal(r.fault.kind, 'index');
  assert.match(r.fault.message, /does not exist/);
  r = machine('y = dot(L[2, 1:2], L[2, 1:2])', p);
  ok(r);
  r = machine('y = dot(L[2, :], L[2, :])', p);
  assert.equal(r.fault.kind, 'index');
});

test('vector feature: dot accumulates left to right in p digits', () => {
  const r = machine('y = dot(x, w)', { params: [VEC('x'), VEC('w'), OUT('y')], dims: { n: 3 }, inputs: { x: [1, 1, 1], w: [1000, 0.4, 0.4] } });
  ok(r);
  // 1000 + 0.4 -> 1000; + 0.4 -> 1000 (left to right at 3 digits)
  assert.equal(text(r, 'y'), '1000');
  assert.equal(r.run.memory().scalars.find((s) => s.name === 'y').shadow, 1000.8);
});

test('natives: cost, values and shadows', () => {
  const natives = {
    twice: {
      params: [VEC('u', 'in', ['n']), VEC('w', 'out', ['n'])], cost: (io) => 3 * io.dims.n,
      run(io) { const { u, w } = io.args; for (let i = 1; i <= u.length; i++) w.set(i, 2 * u.get(i), 2 * u.shadow(i)); },
    },
  };
  const r = machine('twice(x, y)', { params: [VEC('x'), VEC('y')], dims: { n: 2 }, inputs: { x: [1.234, 2] }, natives, jobLibrary: [] });
  // natives are callable from the job's routines
  ok(r);
  assert.deepEqual(r.mem.y, [2.46, 4]);
  assert.equal(cyc(r), 6);
});

test('stepping: positions, call stack, reads, writes and tape', () => {
  const r = machine(`for i = 1 to 2
  y[i] = x[i] * 2.5
helper(y)`, {
    params: [VEC('x'), VEC('y')], dims: { n: 2 }, inputs: { x: [1.11, 2] }, noRun: true,
    extraRoutines: [{ name: 'helper', params: [VEC('v', 'inout', ['m'])] }], sources: { helper: 'v[1] = v[1] + 1.0' },
  });
  const run = r.run;
  let st = run.state();
  assert.deepEqual(st.position, { routine: 'main', line: 1, depth: 0 });
  st = run.step();                     // for header
  assert.equal(st.position.line, 2);
  st = run.step();                     // y[1] = x[1] * 2.5
  assert.deepEqual(st.access.reads, [{ array: 'x', i: 1, j: null, index: 0 }]);
  assert.deepEqual(st.access.writes, [{ array: 'y', i: 1, j: null, index: 0 }]);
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
  const r2 = machine('y = 1.0\ny = y + 1.0\ny = y * 3.0', { params: [OUT('y')], noRun: true });
  const lines = [...r2.run.stepper()].map((s) => s.position && s.position.line);
  assert.deepEqual(lines, [2, 3, null]);
});

test('execImmediate runs a statement or evaluates an expression against the paused state', () => {
  const r = machine('y = x[1]\ny = y + 1.0', { params: [VEC('x'), OUT('y')], dims: { n: 2 }, inputs: { x: [2, 3] }, noRun: true });
  const run = r.run;
  run.step();
  let res = run.execImmediate('y * 3');
  assert.equal(res.ok, true);
  assert.equal(res.value.text, '6.00');
  assert.equal(res.tape[0].text, '2.00 × 3 = 6 → 6.00'.replace('3 =', '3.00 =') );
  assert.equal(run.state().cycles, 0); // immediate work is not counted
  res = run.execImmediate('x[2] = y / 3.0');
  assert.equal(res.ok, true);
  assert.equal(run.arrays.get('x').text(2), '0.667');
  assert.equal(run.state().tampered, true);
  res = run.execImmediate('t = sqrt(2.0)');
  assert.ok(run.frame().scalars.some((s) => s.name === 't' && s.text === '1.41'));
  res = run.execImmediate('y = ');
  assert.equal(res.ok, false); assert.ok(res.error.message);
  res = run.execImmediate('z = x[5]');
  assert.equal(res.ok, false); assert.equal(res.fault.kind, 'index');
  res = run.execImmediate('for i = 1 to 2');
  assert.equal(res.ok, false);
  run.run();
  assert.equal(run.status, 'done');
  // after the run, the immediate line works on job memory
  res = run.execImmediate('x[1] + x[2]');
  assert.equal(res.value.text, '2.67');
});

test('breakpoints and time-sliced running', () => {
  const r = machine('s = 0\nfor i = 1 to 100\n  s = s + 1\n  t = s', { params: [], noRun: true });
  const st = r.run.run({ breakpoints: new Set(['main:4']) });
  assert.equal(st, 'paused');
  assert.equal(r.run.state().position.line, 4);
  r.run.run({ maxSteps: 2 });
  assert.equal(r.run.state().position.line, 3);
  r.run.run();
  assert.equal(r.run.status, 'done');
});

test('fast and traced runs are observably identical', () => {
  const src = `for i = 1 to n
  acc = 0
  for j = 1 to n
    acc += A[i,j] * x[j]
  y[i] = sqrt(abs(acc)) / 3.0 - x[i]
y[1:n-1] += 0.5 * y[2:n]`;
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
  const r = machine('a = 0.155', { p: 2, params: [OUT('a'), VEC('x')], dims: { n: 2 }, inputs: { x: [0.155, '0.145'] } });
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
for i = 1 to n
  acc += x[i] * y[i]
s = acc
acc = 1.0 + x[5]
t = acc`, { p: 7, params: [VEC('x', 'in'), VEC('y', 'in'), OUT('s'), OUT('t')], dims: { n: 5 }, inputs: { x, y } });
  ok(r);
  let acc = new D14(0);
  for (let i = 0; i < 5; i++) acc = D14.add(acc, D14.mul(x[i], y[i]));
  const want = new D7(acc).toSignificantDigits(7, Decimal.ROUND_HALF_EVEN);
  const got = r.run.memory().scalars.find((v) => v.name === 's').text;
  assert.ok(new Decimal(got).eq(want), `${got} vs ${want}`);
  assert.equal(r.run.memory().scalars.find((v) => v.name === 't').text, '1.000000'); // 1 + 1e-30, no overflow of 2^53
});

test('regression: a routine named like a built-in (job 0.2 exports dot) is callable as a statement', () => {
  const r = machine('dot(x, x, s)\nt = dot(x, x)', {
    params: [VEC('x'), OUT('s'), OUT('t')], dims: { n: 2 }, inputs: { x: [1, 2] }, noRun: true,
    extraRoutines: [{ name: 'dot', params: [VEC('u', 'in', ['m']), VEC('v', 'in', ['m']), OUT('r')] }],
    sources: { dot: 'r = 0\nfor i = 1 to m\n  r = r + u[i] * v[i]' },
  });
  ok(r);
  const res = r.run.execImmediate('dot(x, x, q)');   // routine on the immediate line
  assert.equal(res.ok, true, JSON.stringify(res.error || res.fault));
  assert.equal(r.run.execImmediate('dot(x, x)').value.text, '5.00'); // built-in on the immediate line
  r.run.run();
  assert.equal(text(r, 's'), '5.00');
  assert.equal(text(r, 't'), '5.00');
});

test('regression: dot is always real: int vectors are converted and cost cycles; empty dot is real zero', () => {
  const r = machine('s = dot(q, q)\ne = dot(q[2:1], q[2:1])', { params: [VEC('q', 'inout', ['n'], 'int'), OUT('s'), OUT('e')], dims: { n: 3 }, inputs: { q: [1000, 2, 3] } });
  ok(r);
  assert.equal(cyc(r), 5);
  const sc = r.run.memory().scalars;
  assert.equal(sc.find((v) => v.name === 's').text, '1000000'); // 1.00e6 + 4 + 9 at 3 digits
  assert.equal(sc.find((v) => v.name === 'e').type, 'real');
});

test('regression: the job\'s declared dims are names in its routines even without array shapes', () => {
  const r = machine('y = n * 2\nhelp(z)', {
    params: [OUT('y', 'int'), OUT('z', 'int')], dims: { n: 4 },
    extraRoutines: [{ name: 'help', params: [OUT('w', 'int')] }], sources: { help: 'w = n + 1' },
  });
  ok(r);
  assert.equal(text(r, 'y'), '8');
  assert.equal(text(r, 'z'), '5');   // a called routine sees job dims too (bound from the deck)
  const bad = machine('y = m', { params: [OUT('y', 'int')], dims: { n: 4 } });
  assert.match(bad.errors[0].message, /unknown name 'm'/);
});

test('regression: immediate-line compile errors come back as diagnostics and state is restored', () => {
  const r = machine('y = 1.0\ny = y * 3.0', { params: [OUT('y')], noRun: true, tracing: false });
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

test('regression: native scalar handles: inout has value/shadow, int outputs must be integers', () => {
  const seen = [];
  const natives = {
    f: { params: [{ name: 'k', kind: 'scalar', type: 'int', mode: 'inout' }, { name: 'z', kind: 'scalar', mode: 'inout' }], cost: 0,
      run(io) { seen.push(io.args.k.value, io.args.z.value, io.args.z.shadow); io.args.k.set(io.args.k.value + 1); io.args.z.set(2.5, 2.4); } },
    g: { params: [{ name: 'k', kind: 'scalar', type: 'int', mode: 'out' }], cost: 0, run(io) { io.args.k.set(1.5); } },
  };
  let r = machine('k = 2\nz = 1.5\nf(k, z)', { params: [OUT('k', 'int'), OUT('z')], natives });
  ok(r);
  assert.deepEqual(seen, [2, 1.5, 1.5]);
  assert.equal(text(r, 'k'), '3');
  assert.equal(r.run.memory().scalars.find((v) => v.name === 'z').shadow, 2.4);
  r = machine('g(k)', { params: [OUT('k', 'int')], natives });
  assert.equal(r.fault.kind, 'type');
});

test('regression: time slices stay near their budget even with long vector statements', () => {
  const r = machine('for k = 1 to 100000\n  x[:] = (x * 1.1) + x + x\n  x[:] = 0.0', { params: [VEC('x')], dims: { n: 4096 }, noRun: true, tracing: false, limits: { stepsPerTest: 1e10 } });
  r.run.run({ ms: 8 }); // warm up
  const times = [];
  for (let i = 0; i < 5; i++) { const t = performance.now(); r.run.run({ ms: 8 }); times.push(performance.now() - t); }
  times.sort((a, b) => a - b);
  assert.ok(times[2] < 20, `median slice ${times[2].toFixed(1)} ms for an 8 ms budget`);
});

// ---------------------------------------------------------------- UI API additions

test('UI: immediate calls are bounded by a small step cap and a failed line changes nothing', () => {
  const r = machine('y = 1.0', {
    params: [VEC('x'), OUT('y')], dims: { n: 2 }, inputs: { x: [1, 2] }, noRun: true,
    extraRoutines: [{ name: 'spin', params: [VEC('v', 'inout', ['m'])] }],
    sources: { spin: 'v[1] = 9.0\ni = 0\nwhile i >= 0\n  i = i + 1 - 1' },
  });
  const run = r.run;
  const steps0 = run.state().steps;
  const t = performance.now();
  let res = run.execImmediate('spin(x)');
  assert.ok(performance.now() - t < 2000);
  assert.equal(res.ok, false);
  assert.equal(res.fault.kind, 'step-cap');
  assert.match(res.fault.message, /200000 steps; nothing was changed/);
  assert.equal(run.arrays.get('x').text(1), '1.00');   // the callee's write was undone
  assert.equal(run.state().steps, steps0);
  assert.equal(run.state().position.line, 1);
  assert.equal(run.tampered, false);
  res = run.execImmediate('spin(x)', { stepCap: 50 });
  assert.match(res.fault.message, /more than 50 steps/);
  res = run.execImmediate('x[1] = 1.0 / 0');            // any failed line restores
  assert.equal(res.fault.kind, 'divide-by-zero');
  run.run();
  assert.equal(run.status, 'done');
});

test('UI: tracing can be switched on a running deck', () => {
  const r = machine('y = 1.0\ny = y * 2.0\ny = y * 3.0', { params: [OUT('y')], noRun: true, tracing: false });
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
    const r = machine('k = 3\nacc = 2.5\ninner(x, k)', {
      params: [VEC('x')], dims: { n: 3 }, inputs: { x: [1, 0, 2] }, tracing,
      extraRoutines: [{ name: 'inner', params: [VEC('v', 'inout', ['m']), IN('j', 'int')] }],
      sources: { inner: 't = 7\nacc = 1.25\nv[1] = v[1] / v[2]' },
    });
    assert.equal(r.run.status, 'faulted');
    const st = r.run.state();
    assert.deepEqual(st.position, { routine: 'inner', line: 3, depth: 1 });
    assert.deepEqual(st.stack, [{ routine: 'main', line: 3 }, { routine: 'inner', line: 3 }]);
    const inner = r.run.frame();
    assert.equal(inner.routine, 'inner');
    assert.equal(inner.scalars.find((s) => s.name === 't').text, '7');
    assert.equal(inner.acc.text, '1.25000');
    assert.equal(r.run.frame(0).acc.text, '2.50000');
    assert.equal(r.run.frame(0).scalars.find((s) => s.name === 'k').text, '3');
    assert.equal(r.run.run(), 'faulted');               // nothing more runs
    assert.equal(r.run.execImmediate('v[1] + 1.0').value.text, '2.00'); // the bench works at the fault
  }
});

test('UI: statement counts and run-until-statement land just before a fault', () => {
  const src = 'for i = 1 to 5\n  y = 10.0 / x[i]';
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
  const r = machine('c = (1000.0 + 1.0) - 1000.0\nx[1] = c\nx[2] = 1.0 / 3.0\nx[3] = sqrt(-0.0)', { params: [VEC('x')], dims: { n: 4 }, inputs: { x: [0, 0, 0, 7] } });
  const A = r.run.arrays.get('x');
  const all = A.driftAll(3);
  assert.equal(all.length, 4);
  for (let i = 1; i <= 4; i++) {
    const d = A.drift(i, 1, 3);
    if (Number.isNaN(d)) assert.ok(Number.isNaN(all[i - 1])); else assert.equal(all[i - 1], d);
  }
  assert.equal(all[0], 1);                              // machine 0, shadow 1: no correct digits
  assert.ok(all[1] > 0 && all[1] < 1e-2);
  assert.equal(all[3], 0);
  const L = machine('L[2, 1] = 1.0 / 3.0', { params: [MAT('L', 'inout', ['n', 'n'], { mask: 'lower' })], dims: { n: 2 } }).run.arrays.get('L');
  assert.equal(L.driftAll(3)[1], 0);                    // the cell that does not exist
});

test('regression: after any fault, state().position and frame() agree with the fault line', () => {
  const natives = { boom: { params: [], cost: 0, run(io) { io.fault('native trouble'); } }, burn: { params: [], cost: 100, run() {} } };
  const extra = [{ name: 'sub', params: [OUT('o')] }, { name: 'ret', params: [] }, { name: 'nothing', params: [OUT('q')] }];
  const sources = { sub: 'z = 1.0\no = z * 1.0', ret: 'w = 1.0 * 1.0\nreturn', nothing: 'z = 1' };
  const p = { params: [VEC('x'), VEC('q', 'inout', ['n'], 'int')], dims: { n: 2 }, inputs: { x: [1, -1] }, natives, extraRoutines: extra, sources };
  const cases = [
    ['y = 1.0\nwhile 1 < 2\n  y = y * 1.0', 'cycle-cap', { cyclesPerTest: 10 }],
    ['i = 0\nwhile i >= 0\n  i = i + 0', 'step-cap', { stepsPerTest: 100 }],
    ['y = 1.0 * 1.0\ny = y * 1.0\nsub(o)', 'cycle-cap', { cyclesPerTest: 2 }],      // cap hit on a call statement
    ['y = 1.0 * 1.0\nret()', 'cycle-cap', { cyclesPerTest: 1 }],                     // cap hit on a return statement
    ['y = 1.0\nburn()', 'cycle-cap', { cyclesPerTest: 50 }],                          // cap hit by a native
    ['y = 1.0\ny = x[1] / 0', 'divide-by-zero'],
    ['y = 1.0\ny = sqrt(x[2])', 'sqrt-negative'],
    ['y = 1e200\ny = y * y', 'overflow'],
    ['k = 1000000\nk = k * k', 'integer-overflow'],
    ['y = 1.0\ny = x[3]', 'index'],
    ['y = 1.0\nq[1] = 0.5', 'type'],
    ['y = 1.0\nx[1:2] = x[1:1]', 'shape'],
    ['y = 1.0\ny = zz\nzz = 1', 'unassigned'],
    ['y = 1.0\nnothing(o2)', 'unassigned'],                                           // out param never set (at the callee's end)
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

test('div and mod: floored integer division, mod has the sign of b, free, ints only', () => {
  const params = [IN('a', 'int'), IN('b', 'int'), OUT('q', 'int'), OUT('r', 'int')];
  const cases = [[7, 2, 3, 1], [-7, 2, -4, 1], [7, -2, -4, -1], [-7, -2, 3, -1], [6, -3, -2, 0], [0, -5, 0, 0], [-1000000000, -1, 1000000000, 0], [5, 7, 0, 5], [-5, 7, -1, 2]];
  for (const [a, b, q, r] of cases) {
    const m = machine('q = div(a, b)\nr = mod(a, b)', { params, inputs: { a, b } });
    assert.equal(m.fault, null, `${a}, ${b}`);
    assert.ok(Object.is(m.mem.q, q) && Object.is(m.mem.r, r), `div/mod(${a}, ${b}) gave ${m.mem.q}, ${m.mem.r}`);
    assert.equal(a, b * m.mem.q + m.mem.r);
    assert.equal(m.state.cycles, 0);
  }
  // parity test in a condition
  const par = machine('r = 0\nfor i = 1 to 9\n  if mod(i, 2) == 0\n    r += i', { params: [OUT('r', 'int')] });
  assert.equal(par.mem.r, 20);
  // faults
  const z = machine('q = 1\nq = mod(a, b)', { params, inputs: { a: 3, b: 0 } });
  assert.deepEqual([z.fault.kind, z.fault.line], ['divide-by-zero', 2]);
  assert.equal(machine('q = div(a, 0)', { params, inputs: { a: 3, b: 1 } }).fault.kind, 'divide-by-zero');
  const t = machine('x = 2.5\nq = div(x, 2)', { params, inputs: { a: 1, b: 1 } });
  assert.equal(t.fault.kind, 'type');
  assert.match(t.fault.message, /div takes integers/);
  assert.equal(machine('q = mod(3, 2.0)', { params, inputs: { a: 1, b: 1 } }).fault.kind, 'type');
  // static checks: arity, disabling, reserved names
  assert.match(machine('q = mod(3)', { params }).errors[0].message, /mod takes 2 arguments/);
  assert.match(machine('q = div(3, 2)', { params, disabled: ['div'] }).errors[0].message, /disabled/);
  assert.ok(machine('mod = 3', { params }).errors.length > 0);
});

test('fault messages say what went wrong and how to fix it', () => {
  const p = { params: [VEC('v'), MAT('A', 'inout', ['n', 'n'])], dims: { n: 4 }, inputs: { v: [1, 2, 3, 4] } };
  let r = machine('y = v[0]', p);
  assert.equal(r.fault.kind, 'index');
  assert.match(r.fault.message, /v\[0\] is out of range: arrays count from 1, so the first entry is v\[1\]/);
  r = machine('y = v[5]', p);
  assert.match(r.fault.message, /v has 4 entries, v\[1\] to v\[4\]/);
  r = machine('y = A[0, 1]', p);
  assert.match(r.fault.message, /rows and columns count from 1/);
  r = machine('s = s + v[1]', p);
  assert.equal(r.fault.kind, 'unassigned');
  assert.match(r.fault.message, /'s' has no value yet.*s = 0 before the loop/);
  r = machine('i = 1000000 * 1000000', p);
  assert.equal(r.fault.kind, 'integer-overflow');
  assert.match(r.fault.message, /beyond ±10⁹/);
  r = machine('y = v[1 / 1]', p);
  assert.equal(r.fault.kind, 'type');
  assert.match(r.fault.message, /index must be an integer.*div\(a, b\)/);
});
