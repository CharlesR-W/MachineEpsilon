// The track platform (API.md §10): run state, kept rows, published values, the positional
// ctx.call, call counts and quotas, disabling, the register limit, unique names, allowance, stated
// limits, natives' io, and time slices between driver calls. Samples and views: platform-
// samples.test.js; helpers: platform-helpers.test.js; the drum: store.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob, validateJob, frozenCopy } from '../src/engine/index.js';

const vec = (name, mode, shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });
const sca = (name, mode, type = 'real') => ({ name, kind: 'scalar', type, mode });

function job(over = {}) {
  return {
    id: 'plat', precision: 4, features: ['vector'], dims: ['n'],
    routines: [{ name: 'f', params: [vec('x', 'inout')] }],
    tests: () => [{ name: 'd', dims: { n: 3 }, inputs: { x: [1, 2, 3] } }],
    check: () => true,
    ...over,
  };
}
const errors = (j, src, opts) => new JobSession(j, src, opts).errors.map((e) => e.message);

// ------------------------------------------------------------------ run state

test('run state: one object per deck run, shared by driver and natives, fresh for every run', () => {
  const seen = [];
  const natives = { bump: { params: [], cost: 1, run(io) { io.state.n = (io.state.n || 0) + 1; seen.push(io.state); } } };
  const j = job({
    natives, routines: [{ name: 'f', params: [vec('x', 'inout')] }],
    driver: function* (ctx) { ctx.state.n = 10; yield* ctx.call('bump'); yield* ctx.call('f'); yield* ctx.call('bump'); return ctx.state.n; },
    check: (t, mem, info) => ({ ok: info.result === 13 && info.state.n === 13, message: `n ${info.state.n}` }),
  });
  const s = new JobSession(j, { f: 'bump()\n' });
  const run = s.startDeck(0);
  run.run();
  assert.equal(run.result.ok, true, run.result.message);
  assert.equal(seen[0], seen[1]);
  assert.equal(seen[0], run.vm.runState);
  const again = s.startDeck(0);
  again.run();
  assert.notEqual(again.vm.runState, run.vm.runState);
  assert.equal(again.vm.runState.n, 13);
  assert.equal(runJob(j, { f: 'bump()\n' }).decks[0].ok, true);
});

test('immediate line: natives see a temporary copy of run state; memory kept; counts, quotas untouched', () => {
  const natives = { bump: { params: [vec('v', 'inout')], cost: 2, run(io) { io.state.n = (io.state.n || 0) + 1; io.args.v.set(0, io.state.n); } } };
  const j = job({ natives, limits: { calls: { bump: 2 } }, routines: [{ name: 'f', params: [vec('x', 'inout')] }] });
  const s = new JobSession(j, { f: 'bump(x)\ns = 1\nbump(x)\n' });
  const run = s.startDeck(0);
  run.step();
  const held = run.vm.runState;
  const nested = { deep: [1] };
  held.nested = nested;
  const before = { calls: run.calls(), returns: run.returns(), cycles: run.vm.cycles, steps: run.vm.steps };
  for (let t = 0; t < 3; t++) {
    const r = run.execImmediate('bump(x)');
    assert.equal(r.ok, true, JSON.stringify(r.fault || r.error));
  }
  assert.equal(run.memory().arrays[0].value(0), 2); // the copy had n = 1, so each line wrote 2
  assert.equal(run.vm.runState, held);
  assert.equal(held.n, 1);
  assert.equal(held.nested, nested);
  assert.deepEqual(nested, { deep: [1] });
  assert.deepEqual({ calls: run.calls(), returns: run.returns(), cycles: run.vm.cycles, steps: run.vm.steps }, before);
  run.run();
  assert.equal(run.result.ok, true, run.result.message);
  assert.equal(held.n, 2);
  assert.equal(run.tampered, true);
});

// --------------------------------------------------------- keep and publish

test('ctx.keep: rows reach check and the deck result; a nested value throws', () => {
  const j = job({
    driver: function* (ctx) { for (let i = 0; i < 5; i++) ctx.keep({ at: i, error: i === 3 ? NaN : i / 10, ok: true, note: null }); yield* ctx.call('f'); },
    check: (t, mem, info) => ({ ok: info.table.length === 5 && Object.isFrozen(info.table[0]) }),
    table: { by: 'error', limit: 3 },
  });
  const r = runJob(j, { f: 'pass\n' }).decks[0];
  assert.equal(r.ok, true);
  assert.equal(r.table.total, 5);
  assert.deepEqual(r.table.rows.map((x) => x.at), [0, 3, 4]); // first, the NaN (largest), last
  const bad = job({ driver: function* (ctx) { ctx.keep({ v: [1] }); } });
  assert.throws(() => runJob(bad, { f: 'pass\n' }), /ctx\.keep/);
});

test('ctx.publish: a frozen copy for check and views, typed arrays as arrays', () => {
  const j = job({
    driver: function* (ctx) { const a = new Float64Array([1, 2]); ctx.publish('lines', { a }); a[0] = 99; yield* ctx.call('f'); },
    check: (t, mem, info) => ({ ok: Array.isArray(info.published.lines.a) && info.published.lines.a[0] === 1 && Object.isFrozen(info.published.lines) }),
  });
  const s = new JobSession(j, { f: 'pass\n' });
  const run = s.startDeck(0);
  run.run();
  assert.equal(run.result.ok, true);
  assert.deepEqual(run.published(), { lines: { a: [1, 2] } });
  assert.throws(() => runJob(job({ driver: function* (ctx) { ctx.publish('f', () => 1); } }), { f: 'pass\n' }), /not plain data/);
});

// --------------------------------------------------------- positional calls

test('positional ctx.call returns results; values convert as deck inputs; bindings form returns undefined', () => {
  const routines = [
    { name: 'recip', params: [sca('a', 'in'), sca('x', 'out')] },
    { name: 'twice', params: [sca('k', 'in', 'int'), sca('r', 'out', 'int'), sca('q', 'out')] },
    { name: 'f', params: [vec('x', 'inout'), sca('s', 'out')] },
  ];
  const got = [];
  const j = job({
    routines, memory: [vec('x', 'inout'), sca('s', 'out')],
    driver: function* (ctx) {
      got.push(yield* ctx.call('recip', [3]));
      got.push(yield* ctx.call('recip', ['2.167']));
      got.push(yield* ctx.call('twice', ['7']));
      got.push(yield* ctx.call('f', ['x']));
      got.push(yield* ctx.call('f'));
    },
  });
  const src = { recip: 'return 1 / a\n', twice: 'return 2 * k, k / 2\n', f: 'return x[0] + 1\n' };
  const r = runJob(j, src);
  assert.equal(r.decks[0].ok, true, r.decks[0].message);
  assert.deepEqual(got, [[0.3333], [0.4615], [14, 3.5], [2], undefined]);
  for (const [arg, re] of [[7.5, /not an integer/], ['7.5', /not an integer/], [1000000001, /not an integer/], [NaN, null]]) {
    const bad = job({ routines, memory: [vec('x', 'inout'), sca('s', 'out')], driver: function* (ctx) { yield* ctx.call(Number.isNaN(arg) ? 'recip' : 'twice', [arg]); } });
    assert.throws(() => runJob(bad, src), re || /not a finite number/);
  }
  const wrong = job({ routines, memory: [vec('x', 'inout'), sca('s', 'out')], driver: function* (ctx) { yield* ctx.call('recip', [1, 2]); } });
  assert.throws(() => runJob(wrong, src), /takes 1 argument \(a\), got 2/);
});

// ------------------------------------------------------- counts and quotas

const probe = (over = {}) => job({
  natives: { apply: { params: [vec('v', 'in'), vec('w', 'out')], cost: 5, run(io) { for (let i = 0; i < io.args.v.length; i++) io.args.w.set(i, 2 * io.args.v.get(i)); } } },
  memory: [vec('x', 'inout'), vec('y', 'inout')],
  routines: [{ name: 'f', params: [vec('x', 'inout'), vec('y', 'inout')] }],
  tests: () => [{ name: 'a', dims: { n: 3 }, inputs: { x: [1, 2, 3] } }, { name: 'b', dims: { n: 3 }, inputs: { x: [1, 2, 3] }, calls: { apply: 1 } }],
  limits: { calls: { apply: 3 } },
  ...over,
});
const loop4 = { f: 'for i in range(4):\n    apply(x, y)\n    x[:] = y[:]\n' };

test('quotas: the call over the quota faults at the calling statement, before the callee runs', () => {
  const r = runJob(probe(), loop4);
  const [a, b] = r.decks;
  assert.equal(a.fault.kind, 'call-quota');
  assert.equal(a.fault.message, 'call quota: apply may be called 3 times on this deck; this was call 4');
  assert.equal(a.fault.routine, 'f');
  assert.equal(a.fault.line, 2);
  assert.deepEqual(a.calls, { apply: 4 });
  assert.deepEqual(a.quotas, { apply: 3 });
  assert.equal(b.fault.message, 'call quota: apply may be called 1 time on this deck; this was call 2');
  assert.deepEqual(b.quotas, { apply: 1 });
  // the denied call did nothing: no cost, no writes (three applies of 5 cycles, plus the copies)
  const s = new JobSession(probe(), loop4);
  const run = s.startDeck(0);
  run.run();
  assert.equal(run.calls().apply, 4);
  assert.equal(run.returns().apply, 3);
  assert.deepEqual(run.memory().arrays[0].toPlain(), [8, 16, 24]);
  // a job without quotas has no calls/quotas fields
  const free = runJob(probe({ limits: {}, tests: () => [{ name: 'a', dims: { n: 3 }, inputs: { x: [1, 2, 3] } }] }), loop4).decks[0];
  assert.equal(free.ok, true);
  assert.equal('calls' in free || 'quotas' in free, false);
});

test('quotas: the driver spends them too, and its denied call is attributed to the name, line 0', () => {
  const j = probe({ driver: function* (ctx) { for (let i = 0; i < 4; i++) yield* ctx.call('apply', { v: 'x', w: 'y' }); } });
  const d = runJob(j, { f: 'pass\n' }).decks[0];
  assert.equal(d.fault.kind, 'call-quota');
  assert.equal(d.fault.routine, 'apply');
  assert.equal(d.fault.line, 0);
});

test('quotas and counts: validation, and the immediate line counts nothing', () => {
  assert.match(validateJob(probe({ limits: { calls: { nothing: 1 } } })).join(';'), /not a native, routine or library routine/);
  assert.match(validateJob(probe({ limits: { calls: { apply: -1 } } })).join(';'), /integer ≥ 0/);
  assert.throws(() => new JobSession(probe({ tests: () => [{ name: 'a', dims: { n: 3 }, inputs: {}, calls: { zz: 1 } }] }), loop4), /calls: 'zz'/);
  const run = new JobSession(probe(), loop4).startDeck(0);
  run.step();
  for (let t = 0; t < 5; t++) assert.equal(run.execImmediate('apply(x, y)').ok, true);
  assert.deepEqual(run.calls(), { f: 1, apply: 0 }); // one statement: the for header
  assert.deepEqual(run.returns(), { f: 0, apply: 0 });
});

// -------------------------------------------------------------- disabling

test("disabling '/': every form is a compile error, // and % stay, library and immediate line included", () => {
  const j = job({ disabled: ['/', 'sqrt'], routines: [{ name: 'f', params: [vec('x', 'inout'), sca('k', 'in', 'int')] }], memory: [vec('x', 'inout'), sca('k', 'in', 'int')], features: ['vector', 'acc'] });
  const msg = "'/' is disabled in this job: the machine has no divider (whole-number // and % still work)";
  for (const src of ['s = x[0] / 2\n', 'x[:] = x[:] / 2\n', 's = 1.0\ns /= 2\n', 'x[0] /= 2\n', 'x[:] /= 2\n', 'x[0:2] /= 2\n', 'acc = x[0] / 3\n', 'acc = x[0]\nacc /= 3\n', 's = 7 / 2\n']) {
    assert.deepEqual(errors(j, { f: src }), [msg], src);
  }
  assert.deepEqual(errors(j, { f: 's = k // 2 + k % 2\n' }), []);
  assert.deepEqual(errors(j, { f: 's = sqrt(x[0])\n' }), ["'sqrt' is disabled in this job; compute it another way"]);
  // a library routine that divides makes the job fail to compile, even if nothing calls it
  const lib = { id: 'lib', precision: 4, features: ['vector'], dims: ['n'], routines: [{ name: 'halve', params: [vec('v', 'inout')] }], tests: () => [{ dims: { n: 1 } }], check: () => true };
  const withLib = { ...j, library: ['halve'] };
  const e = new JobSession(withLib, { f: 'pass\n' }, { library: { halve: { source: 'v[:] = v[:] / 2\n', job: lib } } }).errors;
  assert.equal(e.length, 1);
  assert.equal(e[0].routine, 'halve');
  assert.equal(e[0].message, msg);
  // the immediate line
  const run = new JobSession(j, { f: 's = 1\n' }).startDeck(0);
  const r = run.execImmediate('t = x[0] / 2');
  assert.equal(r.ok, false);
  assert.equal(r.error.message, msg);
  assert.match(validateJob(job({ disabled: ['+'] })).join(';'), /neither '\/' nor a built-in/);
});

// ---------------------------------------------------------- register limit

test('register limit: in scalars and assigned names count; unused dimensions take no registers', () => {
  const j = job({ limits: { registers: 4 }, dims: ['n', 'm'], routines: [{ name: 'f', params: [vec('x', 'inout'), sca('a', 'in')] }], memory: [vec('x', 'inout'), sca('a', 'in')], tests: () => [{ dims: { n: 3, m: 1 }, inputs: { x: [1, 2, 3], a: 1 } }] });
  assert.deepEqual(errors(j, { f: 's = a\n' }), []); // only a and s
  const e = new JobSession(j, { f: 'n = len(x)\nm = n\ns = a\nfor i in range(n):\n    x[i] = s\n' }).errors;
  assert.equal(e.length, 1);
  assert.equal(e[0].message, 'too many names: the machine has 4 registers, and this routine uses 5 names (a, n, m, s, i); reuse a name, or keep values in an array');
  assert.equal(e[0].line, 1);
  // the immediate line may create names
  const run = new JobSession(j, { f: 's = a\n' }).startDeck(0);
  assert.equal(run.execImmediate('t = 1').ok, true);
  assert.equal(run.execImmediate('u = 2').ok, true);
});

// ------------------------------------------------------------ unique names

test('unique names: duplicates and collisions are errors', () => {
  const nat = { params: [], cost: 0, run() {} };
  assert.match(validateJob(job({ routines: [{ name: 'f', params: [] }, { name: 'f', params: [] }] })).join(';'), /two routines have this name/);
  assert.match(validateJob(job({ natives: { f: nat } })).join(';'), /native f: a routine of this job has the same name/);
  assert.match(validateJob(job({ natives: { g: nat }, library: ['g'] })).join(';'), /job.library: 'g' is also a native/);
  // a library routine whose sibling has the name of this job's native
  const lib = { id: 'three-probes', precision: 4, features: ['vector'], dims: ['n'], routines: [{ name: 'outer', params: [vec('v', 'inout')] }, { name: 'apply', params: [vec('v', 'inout')] }], tests: () => [{ dims: { n: 1 } }], check: () => true };
  const j = job({ natives: { apply: { params: [vec('v', 'inout')], cost: 0, run() {} } }, library: ['outer'] });
  const library = { outer: { source: 'apply(v)\n', job: lib }, apply: { source: 'pass\n', job: lib } };
  const e = new JobSession(j, { f: 'outer(x)\n' }, { library }).errors.map((x) => x.message);
  assert.deepEqual(e, ["library routine 'apply' (job three-probes) has the name of this job's native apply"]);
});

// ------------------------------------------------------------- allowance

test('allowance: over it fails with the check ERROR kept; the runaway ceiling is five times it', () => {
  const j = job({
    allowance: ({ n }) => 10 * n,
    tests: () => [{ name: 'a', dims: { n: 3 }, inputs: { x: [1, 2, 3] } }, { name: 'b', dims: { n: 3 }, inputs: { x: [1, 2, 3] }, allowance: 5 }, { name: 'c', dims: { n: 3 }, inputs: { x: [1, 2, 3] }, allowance: 5, cycleCap: 1e6 }],
    check: () => ({ quantity: 1, tolerance: 2, label: 'e', message: 'fine' }),
  });
  const run = (src) => runJob(j, { f: src }).decks;
  const [a, b, c] = run('for k in range(4):\n    x[:] += 1\n');
  assert.deepEqual([a.ok, a.allowance, a.overAllowance, a.error, a.message], [true, 30, false, 0.5, 'fine']);
  assert.deepEqual([b.ok, b.allowance, b.overAllowance, b.error], [false, 5, true, 0.5]);
  assert.equal(b.message, "TIME 12 is over this deck's allowance of 5 cycles. fine");
  assert.equal(c.overAllowance, true);
  const [a2, b2, c2] = run('while 1 < 2:\n    x[0] += 1\n');
  assert.equal(a2.fault.kind, 'cycle-cap');
  assert.equal(a2.fault.message, "stopped at the runaway ceiling: over 150 cycles, five times this deck's allowance of 30");
  assert.deepEqual([a2.error, a2.allowance, a2.overAllowance], [Infinity, 30, true]);
  assert.equal(b2.fault.message, "stopped at the runaway ceiling: over 25 cycles, five times this deck's allowance of 5");
  assert.equal(c2.fault.message, 'over the cycle limit: this deck allows at most 1000000 cycles');
  assert.throws(() => new JobSession(job({ allowance: () => 0 }), { f: 'pass\n' }), /allowance must be a finite number > 0/);
});

test('stated limits: the step cap as a rule of the job, and the caps on every deck result', () => {
  const j = job({ limits: { stepsPerTest: 50, stepsStated: true, cyclesStated: true, cyclesPerTest: 1000 } });
  const d = runJob(j, { f: 'while 1 < 2:\n    s = 1\n' }).decks[0];
  assert.equal(d.fault.kind, 'step-cap');
  assert.equal(d.fault.message, 'over the step limit for this job: at most 50 steps on this deck');
  assert.deepEqual([d.stepCap, d.cycleCap], [50, 1000]);
});

// --------------------------------------------------------------- natives

test("natives: io.job, io.name, io.overlaps, io.fault kinds, a cost from the arguments, charged after run", () => {
  const log = [];
  const natives = {
    helper: {
      params: [vec('r', 'in'), vec('z', 'out')],
      cost(io) { log.push([io.job, io.name, io.overlaps('r', 'z')]); if (io.overlaps('r', 'z')) io.fault('helper: r and z must differ'); return 3 * io.args.r.length; },
      run(io) { if (io.args.r.get(0) === 0) io.fault('division by zero: 1 / 0', 'divide-by-zero'); io.args.z.set(0, 1 / io.args.r.get(0)); },
    },
  };
  const j = job({ natives, memory: [vec('x', 'inout'), vec('y', 'inout')], routines: [{ name: 'f', params: [vec('x', 'inout'), vec('y', 'inout')] }] });
  const ok = runJob(j, { f: 'helper(x, y)\n' }).decks[0];
  assert.equal(ok.ok, true);
  assert.equal(ok.cycles, 9);
  const alias = runJob(j, { f: 'helper(x[0:2], x[1:3])\n' }).decks[0];
  assert.deepEqual([alias.fault.kind, alias.fault.message, alias.cycles], ['native', 'helper: r and z must differ', 0]);
  assert.equal(runJob(j, { f: 'helper(x[0:1], x[1:2])\n' }).decks[0].ok, true); // disjoint slices of one array
  const zero = runJob({ ...j, tests: () => [{ name: 'd', dims: { n: 3 }, inputs: { x: [0, 1, 1] } }] }, { f: 'helper(x, y)\n' }).decks[0];
  assert.deepEqual([zero.fault.kind, zero.cycles], ['divide-by-zero', 0]);
  assert.deepEqual(log[0], ['plat', 'helper', false]);
  const badKind = job({ natives: { h: { params: [], cost: 0, run(io) { io.fault('x', 'weird'); } } } });
  assert.throws(() => runJob(badKind, { f: 'h()\n' }), /io.fault kind 'weird'/);
  const badCost = job({ natives: { h: { params: [], cost: () => NaN, run() {} } } });
  assert.throws(() => runJob(badCost, { f: 'h()\n' }), /cost must be a finite number/);
});

// ----------------------------------------------------------- time slices

test('time slices: a driver calling natives many times pauses between them, with identical counts', () => {
  const natives = { tick: { params: [], cost: 1, run() { const t = Date.now(); while (Date.now() - t < 1); } } };
  const j = job({ natives, driver: function* (ctx) { yield* ctx.call('f'); for (let i = 0; i < 40; i++) yield* ctx.call('tick'); } });
  // startDeck runs the driver up to the first statement with no deadline (API §10.4), so f comes first
  const s = new JobSession(j, { f: 'x[0] = 1\n' });
  const run = s.startDeck(0, { tracing: false });
  const st = run.run({ ms: 5 });
  assert.equal(st, 'paused');
  assert.equal(run.vm.stack.length, 0);
  assert.ok(run.calls().tick < 40);
  while (!run.finished) run.run({ ms: 5 });
  const whole = s.startDeck(0, { tracing: false });
  whole.run();
  assert.deepEqual([run.vm.cycles, run.vm.steps, run.result.ok], [whole.vm.cycles, whole.vm.steps, whole.result.ok]);
  // Verify, sliced, starts decks within its slices and gives the same result
  const v = s.verify();
  let slices = 0;
  while (!v.advance(5)) slices++;
  assert.ok(slices >= 2);
  assert.equal(v.result.decks[0].cycles, whole.vm.cycles);
});

// ------------------------------------------- regressions from the code review

test('review: a deck holding a Map or a cycle cannot be changed through the diagnostic copy', () => {
  const inputs = { x: [1, 2, 3] };
  const deck = { name: 'd', dims: { n: 3 }, inputs, cache: new Map([['inputs', inputs]]) };
  deck.self = deck;
  const j = job({
    tests: () => [deck],
    driver: function* (ctx, test) { yield* ctx.call('f'); ctx.load('x', test.inputs.x); },
    samples: { at: ['f'], measure(t) { assert.equal(t.self, undefined); assert.throws(() => { t.inputs.x[0] = 9; }); return t.cache === undefined ? 1 : 0; } },
    check: (t, mem) => ({ ok: mem.x[0] === 1 }),
  });
  const d = runJob(j, { f: 'x[0] = 5\n' }).decks[0];
  assert.equal(d.ok, true);
  assert.deepEqual(d.samples.errors, []);
  assert.deepEqual(d.samples.points.map((p) => p.y[0]), [1, 1]); // the Map is left out of the copy
  assert.deepEqual(inputs.x, [1, 2, 3]);
  // shared memory, a Map and a class instance are left out; plain data and functions stay
  const cells = new Int32Array(new SharedArrayBuffer(4));
  const copy = frozenCopy({ cells, nested: { cells, m: new Map(), d: new Date(0) }, x: new Float64Array([1]), f: Math.abs }, false);
  assert.deepEqual(Object.keys(copy), ['cells', 'nested', 'x', 'f']);
  assert.deepEqual([copy.cells, copy.nested.cells, copy.nested.m, copy.nested.d, copy.x, copy.f], [undefined, undefined, undefined, undefined, [1], Math.abs]);
  assert.throws(() => frozenCopy({ m: new Map() }), /not plain data: a Map/);
});

test("review: an immediate call made between driver calls does not become the run's end frame", () => {
  const natives = { tick: { params: [], cost: 1, run() { const t = Date.now(); while (Date.now() - t < 3); } } };
  const j = job({
    natives, routines: [{ name: 'f', params: [vec('x', 'inout')] }, { name: 'probe', params: [] }],
    driver: function* (ctx) { yield* ctx.call('f'); yield* ctx.call('tick'); yield* ctx.call('tick'); yield* ctx.call('f'); },
  });
  const run = new JobSession(j, { f: 'x[0] = 42\n', probe: 'y = 7\n' }).startDeck(0, { tracing: false });
  const between = () => run.vm.stack.length === 0 && run.status === 'paused';
  for (let i = 0; i < 1000 && !between() && !run.finished; i++) run.run({ ms: 1 });
  assert.ok(between(), 'the run never paused between driver calls');
  assert.equal(run.state().position, null);
  assert.equal(run.execImmediate('probe()').ok, true);
  run.run();
  assert.equal(run.endFrame().routine, 'f');
});

test("review: a native's sampled results are its own, even when both go to one destination", () => {
  const natives = { pair: { params: [sca('a', 'out'), sca('b', 'out')], cost: 0, run(io) { io.args.a.set(2); io.args.b.set(3); } } };
  const got = [];
  const j = job({ natives, samples: { at: ['pair'], measure(t, m, i, e) { if (e.kind === 'call') got.push(e.results); return 0; } } });
  assert.equal(runJob(j, { f: 'z, z = pair()\n' }).decks[0].ok, true);
  assert.deepEqual(got, [{ a: 2, b: 3 }]);
});

test('review: a store deck whose inputs fail to load still has its drum telemetry', () => {
  const j = job({ store: { lines: 1, words: 1, miss: 1 }, tests: () => [{ name: 'd', dims: { n: 1 }, inputs: { x: ['1e999'] } }] });
  const run = new JobSession(j, { f: 'pass\n' }).startDeck(0);
  assert.equal(run.fault.kind, 'overflow');
  assert.equal(run.store().misses, 0);
  assert.equal(run.result.store.misses, 0);
});
