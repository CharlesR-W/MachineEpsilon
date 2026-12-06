// The drum (API.md §10.7): the memory cost model of docs/expansion/track-10.md §2. Its fixtures
// F1–F19 (test/fixtures/track10-store-fixtures.txt, a verbatim copy of the pilot's measured
// touches) are re-expressed here in the current order code, and each must give the same ordered
// touches (array, cell, line id, read or write, hit or miss), misses and per-call records, traced
// and untraced; Verify must give the same totals. Then the tests Track 10 lists as not piloted:
// natives and the immediate line touch nothing, and the modes agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JobSession, runJob } from '../src/engine/index.js';

const STORE = { lines: 32, words: 8, miss: 100 };
const mat = (name, mode, shape = ['n', 'n'], type = 'real') => ({ name, kind: 'matrix', type, shape, mode });
const vec = (name, mode, shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });
const real = (n) => Array.from({ length: n }, (_, i) => i + 1);

/** Expected results by fixture id, parsed from the pilot's output. */
function expected() {
  const text = readFileSync(new URL('./fixtures/track10-store-fixtures.txt', import.meta.url), 'utf8');
  const out = {};
  for (const block of text.split('\n## ').slice(1)) {
    const lines = block.split('\n');
    const id = lines[0].split(/\s+/)[0];
    const m = /misses (\d+)(?:\s+fault: ([a-z-]+):)?/.exec(lines[1]);
    const touches = lines[2].trim() ? lines[2].trim().split(' · ') : [];
    const callsLine = lines.find((l) => l.trim().startsWith('calls: '));
    out[id] = { misses: Number(m[1]), faultKind: m[2] || null, touches, calls: callsLine ? JSON.parse(callsLine.trim().slice(7)) : [] };
  }
  return out;
}
const EXPECT = expected();

function makeJob({ memory, routines, dims, inputs, driver, library }) {
  const j = {
    id: 'drum-fixture', precision: 4, features: ['vector'], dims: Object.keys(dims), memory, routines,
    tests: () => [{ name: 'fx', dims, inputs }], check: () => true, store: STORE,
    limits: { cyclesPerTest: 1e9, stepsPerTest: 5e7 },
  };
  if (driver) j.driver = driver;
  if (library) j.library = library;
  return j;
}
const one = (params) => [{ name: 'f', params }];

// F-id -> { memory, routines, dims, inputs, src, driver? } in the current syntax (0-based, half-open)
const F = {};
{
  const memory = [mat('A', 'in', ['m', 'n'])];
  F.F1 = { memory, routines: one(memory), dims: { m: 2, n: 9 }, inputs: { A: [real(9), real(9)] }, src: { f: 's = A[0, 8] + A[1, 0]\n' } };
}
{
  const memory = [mat('A', 'in', ['m', 'n']), vec('c', 'inout', ['n'])];
  F.F2 = { memory, routines: one(memory), dims: { m: 2, n: 9 }, inputs: { A: [real(9), real(9)], c: real(9) }, src: { f: 'c[:] += A[0, :]\n' } };
  const m3 = [mat('A', 'in', ['m', 'n']), vec('c', 'out', ['n'])];
  F.F3 = { memory: m3, routines: one(m3), dims: { m: 2, n: 9 }, inputs: { A: [real(9), real(9)] }, src: { f: 'c[:] = A[0, 0]\n' } };
}
{
  const memory = [vec('c', 'inout', ['n'])];
  F.F4 = { memory, routines: one(memory), dims: { n: 320 }, inputs: { c: real(320) }, src: { f: 'c[:] += 1\n' } };
}
{
  const memory = [vec('x', 'inout'), vec('y', 'in'), vec('z', 'in'), vec('p', 'in', ['n'], 'int')];
  const inputs = { x: [0, 0, 0], y: [1, 2, 3], z: [4, 5, 6], p: [1, 0, 2] };
  F.F5a = { memory, routines: one(memory), dims: { n: 3 }, inputs, src: { f: 'x[p[0]] = y[0] + z[0]\n' } };
  F.F5b = { memory, routines: one(memory), dims: { n: 3 }, inputs, src: { f: 'x[p[0]] += y[0]\n' } };
}
{
  const memory = [vec('x', 'in'), vec('y', 'out'), vec('z', 'in'), mat('A', 'in')];
  F.F6 = { memory, routines: one(memory), dims: { n: 3 }, inputs: { x: [1, 2, 3], z: [4, 5, 6], A: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] }, src: { f: 'y[:] = A[0, 0] * x[:] + z[:]\n' } };
}
{
  const memory = [vec('u', 'in'), vec('v', 'in')];
  F.F7 = { memory, routines: one(memory), dims: { n: 3 }, inputs: { u: [1, 2, 3], v: [4, 5, 6] }, src: { f: 's = dot(u, v)\n' } };
}
{
  const memory = [vec('x', 'inout'), mat('A', 'inout')];
  const inputs = { x: [1, 2, 3], A: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] };
  F.F8a = { memory, routines: one(memory), dims: { n: 3 }, inputs, src: { f: 'x[0], x[2] = x[2], x[0]\n' } };
  F.F8b = { memory, routines: one(memory), dims: { n: 3 }, inputs, src: { f: 'A[0, :], A[2, :] = A[2, :], A[0, :]\n' } };
}
{
  const memory = [vec('v', 'inout')];
  F.F9 = { memory, routines: one(memory), dims: { n: 3 }, inputs: { v: [1, 2, 3] }, src: { f: 'v[1:] = v[:len(v) - 1]\n' } };
}
{
  const memory = [vec('x', 'in')];
  F.F10 = { memory, routines: one(memory), dims: { n: 3 }, inputs: { x: [1, 2, 3] }, src: { f: 'i = len(x)\ns = 0\nif i < len(x) and x[i] > 0:\n    s = 1\n' } };
}
{
  const memory = [mat('B', 'in'), vec('perm', 'in', ['n'], 'int')];
  const routines = [{ name: 'f', params: memory }, { name: 'g', params: [mat('X', 'in', ['n', 'k'])] }];
  const inputs = { B: [real(3), real(3), real(3)], perm: [1, 0, 2] };
  F.F11 = { memory, routines, dims: { n: 3 }, inputs, src: { f: 'g(B[:, perm[0]:3])\n', g: 's = 0\n' } };
  F.F12 = { memory, routines, dims: { n: 3 }, inputs, src: { f: 'g(B[:, 1:3])\n', g: 's = X[0, 0]\n' } };
}
{
  const memory = [mat('A', 'in', ['m', 'n'])];
  F.F13 = { memory, routines: one(memory), dims: { m: 40, n: 8 }, inputs: { A: Array.from({ length: 40 }, () => real(8)) }, src: { f: 's = 0\nfor t in range(2):\n    for i in range(len(A)):\n        s += A[i, 0]\n' } };
}
{
  const memory = [vec('x', 'in'), vec('y', 'in')];
  F.F14 = {
    memory, routines: one(memory), dims: { n: 3 }, inputs: { x: [1, 2, 3], y: [4, 5, 6] }, src: { f: 's = x[0] + y[0]\n' },
    driver: function* (ctx) { yield* ctx.call('f'); ctx.load('x', [7, 8, 9]); yield* ctx.call('f'); return {}; },
  };
}
{
  const memory = [vec('x', 'inout'), vec('y', 'in')];
  const base = { memory, routines: one(memory), dims: { n: 3 }, inputs: { x: [0, 0, 0], y: [1, 2, 3] } };
  F.F15a = { ...base, src: { f: 'x[len(x)] = y[0]\n' } };
  F.F15b = { ...base, src: { f: 'x[0] = y[len(y)]\n' } };
  F.F15c = { ...base, src: { f: 'x[:] = y[0:len(y) + 1]\n' } };
  F.F15d = { ...base, inputs: { x: [0, 0, 0], y: [1, 0, 3] }, src: { f: 'x[:] = y[:] / y[1]\n' } };
  F.F15e = { ...base, src: { f: 'x[0] = y[0] / (y[1] - y[1])\n' } };
}
{
  const memory = [{ ...mat('L', 'inout'), mask: 'lower' }, vec('y', 'inout')];
  const params = [mat('L', 'inout'), vec('y', 'inout')];
  const inputs = { L: [[1, 0, 0], [2, 3, 0], [4, 5, 6]], y: [1, 2, 3] };
  F.F16a = { memory, routines: one(params), dims: { n: 3 }, inputs, src: { f: 'y[:] = L[0, :]\n' } };
  F.F16b = { memory, routines: one(params), dims: { n: 3 }, inputs, src: { f: 'L[0, :] = y[:]\n' } };
  F.F16c = { memory, routines: one(params), dims: { n: 3 }, inputs, src: { f: 's = L[2, 0]\n' } };
}
{
  const memory = [{ ...mat('L', 'inout'), mask: 'lower' }, vec('y', 'inout'), vec('p', 'in', ['n'], 'int')];
  const masked = [{ ...mat('L', 'inout'), mask: 'lower' }, vec('y', 'inout'), vec('p', 'in', ['n'], 'int')];
  const plain = [mat('L', 'inout'), vec('y', 'inout'), vec('p', 'in', ['n'], 'int')];
  const inputs = { L: [[1, 0, 0], [2, 3, 0], [4, 5, 6]], y: [1, 2, 3], p: [0, 1, 2] };
  F.F17a = { memory, routines: one(masked), dims: { n: 3 }, inputs, src: { f: 'y[:] = L[0, :]\n' } };
  F.F17b = { memory, routines: one(masked), dims: { n: 3 }, inputs, src: { f: 'L[0, :] = y[:]\n' } };
  F.F17c = { memory, routines: one(plain), dims: { n: 3 }, inputs, src: { f: 'L[0, :] += y[:]\n' } };
  F.F17d = { memory, routines: one(plain), dims: { n: 3 }, inputs, src: { f: 's = L[9, p[0]]\n' } };
  F.F17e = { memory, routines: one(plain), dims: { n: 3 }, inputs, src: { f: 'y[:] = L[9, p[0]:3]\n' } };
}
{
  const memory = [vec('x', 'inout'), vec('y', 'inout')];
  const base = { memory, routines: one(memory), dims: { n: 3 }, inputs: { x: [1, 2, 3], y: [4, 5, 6] } };
  F.F18a = { ...base, src: { f: 'x[:2] += y[:3]\n' } };
  F.F18b = { ...base, src: { f: 'x[:2], y[:3] = y[:3], x[:2]\n' } };
  F.F18c = { ...base, src: { f: 's = dot(x[:2], y[:3])\n' } };
  F.F18d = { ...base, src: { f: 'x[:] = y[:] + x[0:4]\n' } };
}
{
  const memory = [vec('v', 'in')];
  F.F19 = { memory, routines: one(memory), dims: { n: 264 }, inputs: { v: Array.from({ length: 264 }, (_, i) => i) }, src: { f: 'for i in range(32):\n    s = v[8 * i]\ns = v[0]\ns = v[256]\ns = v[0]\ns = v[8]\n' } };
}

function cellName(job, ev) {
  const decl = job.memory.find((d) => d.name === ev.array);
  if (decl.kind !== 'matrix') return `${ev.array}[${ev.index}]`;
  const cols = job.tests()[0].dims[decl.shape[1]] ?? decl.shape[1];
  return `${ev.array}[${Math.floor(ev.index / cols)},${ev.index % cols}]`;
}

/** Run deck 0 to the end; returns the touches as the fixture text writes them, and the run. */
function runFixture(fx, { tracing, stepwise = false }) {
  const job = makeJob(fx);
  const session = new JobSession(job, fx.src);
  assert.deepEqual(session.errors.map((e) => e.message), [], 'compiles');
  const events = [];
  const run = session.startDeck(0, { tracing, storeSink: (e) => events.push(e) });
  if (stepwise) while (!run.finished) run.step();
  else run.run();
  return { job, run, touches: events.map((e) => `${cellName(job, e)}@${e.line} ${e.write ? 'w' : 'r'} ${e.hit ? 'hit' : 'MISS'}`), events };
}

for (const id of Object.keys(F)) {
  test(`drum fixture ${id}: ordered touches, misses and call records, traced and untraced`, () => {
    const want = EXPECT[id];
    assert.ok(want, `no expected result for ${id}`);
    const results = [];
    for (const mode of [{ tracing: true, stepwise: true }, { tracing: true }, { tracing: false }]) {
      const { run, touches } = runFixture(F[id], mode);
      assert.deepEqual(touches, want.touches, `${id} touches (${JSON.stringify(mode)})`);
      const st = run.store();
      assert.equal(st.misses, want.misses, `${id} misses`);
      assert.equal(st.drumCycles, want.misses * STORE.miss);
      assert.equal(run.fault ? run.fault.kind : null, want.faultKind, `${id} fault`);
      assert.deepEqual(st.calls.map((c) => ({ routine: c.routine, completed: c.state === 'done', byArray: c.byArray })), want.calls, `${id} call records`);
      results.push({ cycles: run.vm.cycles, steps: run.vm.steps, store: run.result.store });
    }
    // Verify (untraced, time-sliced) agrees with Step, Run and Fast
    const v = runJob(makeJob(F[id]), F[id].src);
    for (const r of results) {
      assert.equal(v.decks[0].cycles, r.cycles);
      assert.equal(v.decks[0].steps, r.steps);
      assert.deepEqual(v.decks[0].store, r.store);
    }
  });
}

test('drum: F16c finds L[2, 0] in local line 2 (masked slots keep their lines); F19 evicts line 1 (LRU)', () => {
  const { events } = runFixture(F.F16c, { tracing: false });
  assert.equal(events[0].line, 2);
  const { run, events: ev19 } = runFixture(F.F19, { tracing: false });
  const miss256 = ev19.find((e) => e.index === 256);
  assert.equal(miss256.evicted, 1);
  // final recency: least recent first; v[8] (line 1) came back last, v[0] (line 0) just before it
  const res = run.store().resident;
  assert.equal(res.length, 32);
  assert.deepEqual(res.slice(-3), [32, 0, 1]);
});

test('drum: layout and telemetry', () => {
  const { run } = runFixture(F.F11, { tracing: true });
  const st = run.store();
  assert.deepEqual(st.layout, [
    { name: 'B', kind: 'matrix', rows: 3, cols: 3, base: 0, perRow: 1, lines: 3 },
    { name: 'perm', kind: 'vector', rows: 3, cols: 1, base: 3, perRow: 1, lines: 1 },
  ]);
  assert.equal(st.totalLines, 4);
  assert.equal(st.fetches[3], 1);
  assert.deepEqual(st.byArray, { B: { touches: 0, hits: 0, misses: 0 }, perm: { touches: 1, hits: 0, misses: 1 } });
  assert.equal(st.touches, 1); assert.equal(st.hits, 0); assert.equal(st.evictions, 0);
  // detached: changing the copy changes nothing
  st.resident.push(99); st.calls[0].touches = 1000;
  assert.equal(run.store().resident.length, 1);
  assert.equal(run.store().calls[0].touches, 1);
});

test('drum: per-statement touch record when tracing, null when not; a running call record', () => {
  const memory = [vec('x', 'in'), vec('y', 'in')];
  const job = makeJob({ memory, routines: one(memory), dims: { n: 3 }, inputs: { x: [1, 2, 3], y: [4, 5, 6] } });
  const s = new JobSession(job, { f: 's = x[0] + y[1]\nt = x[2]\n' });
  const run = s.startDeck(0, { tracing: true });
  run.step();
  assert.equal(run.store().calls[0].state, 'running');
  assert.deepEqual(run.store().last, [
    { array: 'x', index: 0, line: 0, write: false, hit: false, evicted: null },
    { array: 'y', index: 1, line: 1, write: false, hit: false, evicted: null },
  ]);
  run.step();
  assert.deepEqual(run.store().last.map((t) => [t.array, t.index, t.hit]), [['x', 2, true]]);
  run.setTracing(false);
  assert.equal(run.store().last, null);
  run.run();
  assert.equal(run.store().calls[0].state, 'done');
});

test('drum: the immediate line leaves the store, misses and cycles unchanged, on success and on failure', () => {
  const memory = [vec('x', 'inout'), vec('y', 'in')];
  const job = makeJob({ memory, routines: one(memory), dims: { n: 40 }, inputs: { x: real(40), y: real(40) } });
  const s = new JobSession(job, { f: 's = x[0] + y[0]\nt = x[8]\n' });
  const events = [];
  const run = s.startDeck(0, { tracing: true, storeSink: (e) => events.push(e) });
  run.step();
  const before = run.store(), cycles = run.vm.cycles;
  for (const line of ['x[:] = y[:] + 1', 'u = dot(x, y)', 'x[39] = y[0] / 0', 'x[99] = 1']) {
    run.execImmediate(line);
    const after = run.store();
    assert.deepEqual(after.resident, before.resident, line);
    assert.equal(after.misses, before.misses, line);
    assert.equal(after.touches, before.touches, line);
    assert.deepEqual(after.calls, before.calls, line);
    assert.equal(run.vm.cycles, cycles, line);
  }
  assert.equal(events.length, 2);
  run.run();
  assert.equal(run.store().misses, 3);
});

test('drum: a native that reads and writes arrays, in cost and run, touches nothing and costs its stated cycles', () => {
  const memory = [vec('x', 'inout'), vec('y', 'in')];
  const natives = {
    double: {
      params: [vec('x', 'inout'), vec('y', 'in')],
      cost: (io) => { io.args.y.get(0); io.args.x.get(1); return 7; },
      run(io) { for (let i = 0; i < io.args.x.length; i++) io.args.x.set(i, 2 * io.args.y.get(i)); io.args.x.shadow(0); },
    },
  };
  const job = { ...makeJob({ memory, routines: [{ name: 'f', params: memory }], dims: { n: 3 }, inputs: { x: [0, 0, 0], y: [1, 2, 3] } }), natives };
  const s = new JobSession(job, { f: 'double(x, y)\ns = x[0]\n' });
  for (const tracing of [true, false]) {
    const events = [];
    const run = s.startDeck(0, { tracing, storeSink: (e) => events.push(e) });
    run.run();
    assert.deepEqual(events.map((e) => [e.array, e.index]), [['x', 0]]);
    // a call statement costs no cycles of its own: 7 for the native, 100 for the one miss
    assert.equal(run.vm.cycles, 107);
    assert.equal(run.store().misses, 1);
  }
});

test('drum: a driver-level native call has a record with no touches; a library call counts in its caller', () => {
  const memory = [vec('x', 'inout')];
  const natives = { poke: { params: [vec('x', 'inout')], cost: 3, run(io) { io.args.x.set(0, 5); } } };
  const job = {
    ...makeJob({ memory, routines: [{ name: 'f', params: memory }], dims: { n: 3 }, inputs: { x: [1, 2, 3] } }), natives,
    driver: function* (ctx) { yield* ctx.call('poke'); yield* ctx.call('f'); },
  };
  const run = new JobSession(job, { f: 's = x[0]\n' }).startDeck(0, { tracing: false });
  run.run();
  assert.deepEqual(run.store().calls.map((c) => [c.routine, c.touches, c.misses, c.state]), [['poke', 0, 0, 'done'], ['f', 1, 1, 'done']]);
  // library: g's touches count in f's record (F12 shows the same for a job routine)
  const lib = { id: 'lib', precision: 4, features: ['vector'], dims: ['n'], routines: [{ name: 'g', params: [vec('v', 'in')] }], tests: () => [{ dims: { n: 1 }, inputs: {} }], check: () => true };
  const job2 = { ...makeJob({ memory, routines: [{ name: 'f', params: memory }], dims: { n: 3 }, inputs: { x: [1, 2, 3] } }), library: ['g'] };
  const s2 = new JobSession(job2, { f: 'g(x)\n' }, { library: { g: { source: 's = v[2]\n', job: lib } } });
  const r2 = s2.startDeck(0, { tracing: false });
  r2.run();
  assert.deepEqual(r2.store().calls.map((c) => [c.routine, c.misses, c.byArray]), [['f', 1, { x: 1 }]]);
});

test('drum: misses are cycles inside the statement, so the cap is checked after it and a fault inside wins', () => {
  const memory = [vec('x', 'inout')];
  const job = { ...makeJob({ memory, routines: one(memory), dims: { n: 64 }, inputs: { x: real(64) } }), tests: () => [{ name: 'fx', dims: { n: 64 }, inputs: { x: real(64) }, cycleCap: 250 }] };
  const r = runJob(job, { f: 's = x[0] + x[8] + x[16]\n' });
  assert.equal(r.decks[0].fault.kind, 'cycle-cap');
  assert.equal(r.decks[0].cycles, 302);
  const r2 = runJob(job, { f: 's = x[0] + x[8] + x[16] + x[64]\n' });
  assert.equal(r2.decks[0].fault.kind, 'index');
  assert.equal(r2.decks[0].store.misses, 3);
});

test('drum: view metadata, ordered reads, temporary operands and aliased writes', () => {
  const memory = [mat('A', 'in'), vec('x', 'inout'), vec('y', 'inout')];
  const inputs = { A: [[1, 2], [3, 4]], x: [2, 3], y: [5, 7] };
  const fixture = { memory, routines: one(memory), dims: { n: 2 }, inputs };
  // Flat base-buffer indices, in execution order. A leading > denotes a write.
  // A occupies two drum lines (one per row); x and y occupy one line each.
  const cases = [
    ['x[:] = A @ x', 'A0 A1 x0 x1 A2 A3 x0 x1 >x0 >x1', 306, 8, [8, 18]],
    ['x[:] = A.T @ x', 'A0 A2 x0 x1 A1 A3 x0 x1 >x0 >x1', 306, 8, [11, 16]],
    ['x[:] = A @ (x + x)', 'x0 x1 x0 x1 A0 A1 A2 A3 >x0 >x1', 308, 8, [16, 36]],
    ['x[:] = A @ [2 * t for t in x]', 'x0 x1 A0 A1 A2 A3 >x0 >x1', 308, 10, [16, 36]],
    ['x[0] = x @ y', 'x0 x1 y0 y1 >x0', 203, 4, [31, 3]],
    ['x[0] = dot([z for z in x], y)', 'x0 x1 y0 y1 >x0', 203, 6, [31, 3]],
    ['x[-1] = sum(a * b for a, b in zip(x, y) if a > 2)', 'x0 y0 x1 y1 >x1', 203, 4, [2, 21]],
    ['x[0] = min(y) + max(x)', 'y0 y1 x0 x1 >x0', 203, 6, [8, 3]],
    ['x[:-1] = [t for t in x if t > 2]', 'x0 x1 >x0', 102, 5, [3, 3]],
    ['for t in x:\n    x[-1] += t', 'x0 x1 >x1 x1 x1 >x1', 102, 6, [2, 10]],
    ['for i, t in enumerate(x):\n    x[i] = i * t', 'x0 >x0 x1 >x1', 102, 6, [0, 3]],
    ['for a, b in zip(x, y):\n    x[-1] = a + b', 'x0 y0 >x1 x1 y1 >x1', 202, 6, [2, 14]],
    ['rows, cols = A.T.shape\nx[-1] = rows + A.shape[-1] + len(A)', '>x1', 100, 3, [2, 6]],
    ['x[-1] = A.T[-1, 0]', 'A1 >x1', 200, 2, [2, 2]],
    ['x[-1] = sum(z for z in x[-3:])', '', 0, 2, [2, 3], 'index'],
    ['for a, b in zip(x[:1], y):\n    x[0] = b', '', 0, 2, [2, 3], 'shape'],
  ];
  for (const [source, order, cycles, steps, x, fault] of cases) {
    for (const tracing of [true, false]) {
      const { run, events } = runFixture({ ...fixture, src: { f: source } }, { tracing, stepwise: tracing });
      assert.equal(run.fault?.kind, fault, source);
      assert.equal(events.map((e) => `${e.write ? '>' : ''}${e.array}${e.index}`).join(' '), order, source);
      assert.equal(run.result.cycles, cycles, source);
      assert.equal(run.result.steps, steps, source);
      assert.deepEqual(run.snapshot().x, x, source);
    }
  }
});
