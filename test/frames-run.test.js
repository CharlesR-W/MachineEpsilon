// The Frames executor (DESIGN §3, §8): generators, calls, faults, costs, Run and the trace.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { execSheet, callRoutine, makeEnv, makeState, runSheet, parseStep, FrameError, cloneState } from '../src/frames/lang.js';
import { Run, replayTo } from '../src/frames/run.js';

const P = 6;
const R = (x) => fp.fromValue(x, P);
const N = (x) => fp.toNumber(x);
const vec = (name, xs, dim = 'n') => ({ name, kind: 'vec', r: xs.length, c: 1, dims: [dim], mask: null, d: xs.map((x) => [R(x)]) });
const mat = (name, rows, dims = ['n', 'n']) => ({ name, kind: 'mat', r: rows.length, c: rows[0].length, dims, mask: null, d: rows.map((row) => row.map(R)) });
const state = (...arrays) => ({ arrays: Object.fromEntries(arrays.map((a) => [a.name, a])), scal: {}, marks: {} });
const O = (...orders) => ({ kind: 'once', orders });
const L = (of, how, orders) => ({ kind: 'loop', of, how, dir: 'fwd', range: 'all', orders });
const drain = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
const throws = (fn) => { try { fn(); } catch (e) { return e; } assert.fail('expected a fault'); };
const vals = (st, name) => st.arrays[name].d.map((row) => row.map(N));
const pv = (name, role = 'inout', dims = ['n']) => ({ name, kind: 'vec', role, dims });
const pn = (name) => ({ name, kind: 'num', role: 'in' });

// A memory picture that compares across runs (numbers by value).
const picture = (st) => ({
  arrays: Object.fromEntries(Object.entries(st.arrays).map(([n, a]) => [n, { kind: a.kind, r: a.r, c: a.c, dims: a.dims.map(String), d: a.d.map((row) => row.map(N)) }])),
  scal: Object.fromEntries(Object.entries(st.scal).map(([n, x]) => [n, N(x)])),
  marks: { ...st.marks },
});

// ---------- trace and replay ----------
// A driver that loads numbers between calls, rebinds a routine to different arrays, calls a routine whose
// step calls a tile that writes caller memory, and replaces an array with one of another size.
const bump = { params: [pv('v')], returns: [], native(sub) { const d = sub.arrays.v.d; d[0][0] = fp.add(d[0][0], R(1), P); return 1; } };
const program = {
  grow: [O('v = v * 2', 'bump(v)', 'k = k + 1'), { kind: 'repeat', times: 2, orders: ['v = v * c'] }],
};
const signatures = { grow: { params: [pv('v'), pn('c')], returns: ['k'] } };
function* driver(st, env) {
  st.scal.c = R(1);
  yield* callRoutine('grow', { v: 'x' }, st, env);
  st.scal.c = R(10); // load a number between calls
  st.arrays.T = mat('T', [[1, 2, 3]], ['p', 'q']); // an array changes size
  yield* callRoutine('grow', { v: 'y', k: 'k2' }, st, env); // rebound to y
  delete st.arrays.T;
  yield* callRoutine('grow', { v: 'x' }, st, env);
  return 'done';
}
function makeRun(trace) {
  const st = state(vec('x', [1, 2]), vec('y', [5, 6, 7]), mat('T', [[0]], ['p', 'q']));
  const env = makeEnv({ P, program, signatures, routines: { bump } });
  return new Run(driver(st, env), { state: st, env, trace });
}

test('trace: stateAt equals a run paused at the same stop, for a window that does not start at 0', () => {
  const full = makeRun(null);
  assert.equal(full.finish(), 'done');
  const count = full.stops;
  assert.equal(count, 15); // 3 calls × 5 steps
  assert.deepEqual(vals(full.state, 'x'), [[700], [800]]);
  assert.equal(N(full.state.scal.k2), 1);
  const from = 4;
  const run = makeRun({ from, max: 100 });
  assert.equal(run.finish(), 'done');
  const t = run.trace;
  assert.equal(t.from, from); assert.equal(t.to, count); assert.equal(t.count, count);
  for (let i = from - 1; i < count; i++) {
    const paused = makeRun(null);
    paused.advance({ stops: i + 1 });
    assert.deepEqual(picture(t.stateAt(i)), picture(paused.state), `stop ${i}`);
  }
  // the changes name the driver's load, the resized array and the tile's write
  const all = t.records.flatMap((r) => r.changes);
  assert.ok(all.some((c) => c.kind === 'number' && c.name === 'c' && N(c.new) === 10));
  assert.ok(all.some((c) => c.kind === 'array' && c.name === 'T' && c.new && c.new.c === 3));
  assert.ok(all.some((c) => c.kind === 'array' && c.name === 'T' && c.new === undefined));
  const bumpStop = t.records.find((r) => r.o === 1 && r.routine === 'grow');
  assert.ok(bumpStop.changes.some((c) => c.kind === 'cell'));
  assert.equal(typeof t.records[0].explain, 'object');
});

test('trace: a window closes at max; replayTo reaches a stop outside it', () => {
  const run = makeRun({ from: 0, max: 3 });
  run.finish();
  assert.equal(run.trace.to, 3);
  assert.throws(() => run.trace.stateAt(9), RangeError);
  const again = replayTo(makeRun, 9, { max: 2 });
  assert.equal(again.status, 'paused');
  assert.equal(again.stops, 10);
  assert.deepEqual(picture(again.trace.stateAt(9)), picture(again.state));
});

// ---------- calls ----------
test('a step with calls: the calls run first, then the formula sees what they wrote', () => {
  const inc = { params: [pv('v')], returns: ['z'], native(sub) { sub.arrays.v.d[0][0] = fp.add(sub.arrays.v.d[0][0], R(1), P); return 1; } };
  const st = state(vec('x', [1, 0]));
  const r = runSheet([O("s = x' * x + inc(x)")], st, { P, routines: { inc } });
  assert.equal(r.error, null);
  assert.equal(N(st.scal.s), 4);
});

test('what a program takes as `in` never reaches the caller, from a step or a tile', () => {
  const zap = { params: [pv('v', 'in'), { name: 's', kind: 'num', role: 'out' }], sheet: [O("s = v' * v", 'v = 0')] };
  const nat = { params: [pv('v', 'in')], returns: [], native(sub) { sub.arrays.v.d[0][0] = R(99); return 0; } };
  const st = state(vec('x', [3, 4]));
  const r = runSheet([O('t = zap(x)', 'nat(x)'), L('x', 'rows', ['nat(x.hereDown)'])], st, { P, routines: { zap, nat } });
  assert.equal(r.error, null);
  assert.equal(N(st.scal.t), 25);
  assert.deepEqual(vals(st, 'x'), [[3], [4]]);
});

test('a whole array handed over to be written is shared; returns start at 0', () => {
  const env = makeEnv({ P, program: { main: [O('m = count(x)')], count: [O('v = v * 3', 'm += 1', 'm += 1')] }, signatures: { count: { params: [pv('v')], returns: ['m'] } } });
  const st = state(vec('x', [1, 2]));
  drain(execSheet(env.program, st, env));
  assert.equal(N(st.scal.m), 2);
  assert.deepEqual(vals(st, 'x'), [[3], [6]]);
});

test('routines calling each other without end stop at depth 8', () => {
  const env = makeEnv({ P, program: { main: [O('r(x)')], r: [O('r(v)')] }, signatures: { r: { params: [pv('v')], returns: [] } } });
  const e = throws(() => drain(execSheet(env.program, state(vec('x', [1])), env)));
  assert.equal(e.kind, 'depth');
  assert.match(e.message, /call each other without end/);
});

test('driver calls: named bindings store results; positional give them back and store nothing', () => {
  const two = { params: [pn('a')], returns: ['p', 'q'], sheet: [O('p = a + 1', 'q = a * 2')] };
  const env = makeEnv({ P, routines: { two } });
  const st = state();
  st.scal.z = R(3);
  const named = drain(callRoutine('two', { a: 'z', p: 'big' }, st, env));
  assert.deepEqual(named.returns.map(N), [4, 6]);
  assert.equal(N(st.scal.big), 4); assert.equal(N(st.scal.q), 6);
  const st2 = state();
  const pos = drain(callRoutine('two', [5], st2, env));
  assert.deepEqual(pos.returns.map(N), [6, 10]);
  assert.deepEqual(Object.keys(st2.scal), []);
  assert.throws(() => drain(callRoutine('two', [1, 2], st2, env)), /takes 1 argument/);
});

test('call quotas', () => {
  const inc = { params: [pv('v')], returns: [], native() { return 0; } };
  const env = makeEnv({ P, routines: { inc }, quotas: { inc: 2 } });
  const e = throws(() => drain(execSheet([O('inc(x)', 'inc(x)', 'inc(x)')], state(vec('x', [1])), env)));
  assert.equal(e.kind, 'call-quota');
  assert.match(e.message, /^Step 3 of block 1: inc may be called 2 times in one test, and this is call 3/);
  assert.equal(env.meter.calls.inc, 2);
});

// ---------- disabled, operators ----------
test('disabled operations and tiles fault, also inside the tiles a job calls', () => {
  const half = { params: [pn('a')], returns: ['h'], sheet: [O('h = a / 2')] };
  const run = (orders, disabled) => runSheet([O(...orders)], state(), { P, routines: { half }, disabled });
  let r = run(['s = 1 / 2'], ['/']);
  assert.equal(r.error.kind, 'disabled'); assert.match(r.error.message, /division is switched off/);
  r = run(['s = half(3)'], ['/']);
  assert.equal(r.error.kind, 'disabled'); assert.match(r.error.message, /inside half/);
  r = run(['s = half(3)'], ['half']);
  assert.equal(r.error.kind, 'disabled');
  r = run(['s = sqrt(4)'], new Set(['sqrt']));
  assert.equal(r.error.kind, 'disabled');
  r = run(['s = half(3)'], []);
  assert.equal(r.error, null);
});

test('operators come from the job being run, also inside a tile', () => {
  const applyRec = { operator: true, params: [pn('a')], returns: ['y'] };
  const useop = { params: [pn('a')], returns: ['b'], sheet: [O('b = apply(a) + 1')], inner: () => ({ apply: applyRec }) };
  const double = { params: [pn('a')], returns: ['y'], native(sub) { sub.scal.y = fp.mul(sub.scal.a, R(2), P); return 1; } };
  const st = state();
  let r = runSheet([O('s = useop(3)')], st, { P, routines: { useop }, operators: { apply: double } });
  assert.equal(r.error, null); assert.equal(N(st.scal.s), 7);
  r = runSheet([O('s = useop(3)')], state(), { P, routines: { useop } });
  assert.equal(r.error.kind, 'no-operator'); assert.match(r.error.message, /supplies no apply for useop to use/);
});

// ---------- costs ----------
test('costs: a comparison is 1, max of m numbers m - 1, env.costs overrides', () => {
  const cost = (orders, env = {}) => runSheet([O(...orders)], state(vec('x', [3, 1, 4, 1, 5])), { P, ...env }).cost;
  assert.equal(cost(['t = 2']), 0);
  assert.equal(cost(['t = 2', 'stop if t < 1']), 1);
  assert.equal(cost(['m = max(x)']), 4);
  assert.equal(cost(['i = argmax(x)']), 4);
  assert.equal(cost(['m = max(x)'], { costs: { compare: 0 } }), 0);
  assert.equal(cost(['t = 1 / 2']), 4);
  assert.equal(cost(['t = 1 / 2'], { costs: { '/': 10 } }), 10);
  assert.equal(cost(['t = sqrt(2) * 3 + 1']), 10);
});

// ---------- faults ----------
test('a fault names the step in plain words', () => {
  let r = runSheet([O('t = 1', 'u = t / 0')], state(), { P });
  assert.equal(r.error.kind, 'arithmetic');
  assert.match(r.error.message, /^Step 2 of block 1: division by zero/);
  assert.equal(r.error.where.step, 1);
  r = runSheet([L('Q', 'cols', ['t = first(Q.here)', 's = 1 / first(Q.here)'])], state(mat('Q', [[1, 0], [0, 1]])), { P });
  assert.ok(r.error instanceof FrameError);
  assert.match(r.error.message, /^Step 2 of the loop over the columns of Q, at column 2: division by zero: first\(Q.here\) is 0/);
  for (const word of ['node', 'token', 'generator', 'native', 'env']) assert.doesNotMatch(r.error.message, new RegExp(`\\b${word}\\b`));
});

test('parsing: a step is parsed once; a bad step faults every time', () => {
  assert.equal(parseStep('a = b + c'), parseStep('a = b + c'));
  const e1 = throws(() => parseStep('x.here =')), e2 = throws(() => parseStep('x.here ='));
  assert.ok(e1 instanceof FrameError && e2 instanceof FrameError && e1 !== e2);
});

// ---------- Run ----------
test('Run: advance by steps, finish, and the result', () => {
  const st = state(vec('x', [1, 2, 3]));
  const env = makeEnv({ P, returns: ['s'] });
  const run = new Run(execSheet([L('x', 'vec', ['x.here = x.here * 2']), O("s = x' * x")], st, env), { state: st, env });
  assert.equal(run.status, 'ready');
  assert.equal(run.advance({ steps: 2 }), 'paused');
  assert.equal(run.steps, 2); assert.deepEqual(vals(st, 'x'), [[2], [4], [3]]);
  assert.equal(run.finish(), 'done');
  assert.equal(N(run.result.returns[0]), 4 + 16 + 36);
  assert.equal(run.cycles, 3 + 5);
});

test('Run: the ceiling stops a single long step before it computes', () => {
  const n = 30, ones = Array.from({ length: n }, () => Array(n).fill(1));
  const st = state(mat('A', ones), mat('B', ones), mat('C', ones));
  const env = makeEnv({ P });
  const run = new Run(execSheet([O('C = A * B')], st, env), { state: st, env, ceiling: 1000 });
  assert.equal(run.finish(), 'fault');
  assert.equal(run.fault.kind, 'cycle-cap');
  assert.ok(run.cycles <= 1000);
  assert.equal(N(st.arrays.C.d[0][0]), 1);
});

test('Run: finishAsync gives way between slices, and an abort cancels with the state readable', async () => {
  const mk = () => {
    const st = state();
    const env = makeEnv({ P });
    return new Run(execSheet([O('t = 0'), { kind: 'repeat', times: 1000, orders: ['t = t + 1'] }], st, env), { state: st, env });
  };
  let slices = 0;
  const run = mk();
  assert.equal(await run.finishAsync({ sliceMs: 1, onSlice: () => slices++ }), 'done');
  assert.ok(slices >= 1); assert.equal(N(run.state.scal.t), 1000);
  const ac = new AbortController();
  const r2 = mk();
  const p = r2.finishAsync({ sliceMs: 0, signal: ac.signal, onSlice: () => ac.abort() });
  assert.equal(await p, 'cancelled');
  assert.equal(r2.fault.kind, 'cancelled');
  assert.ok(N(r2.state.scal.t) < 1000);
  const r3 = mk();
  r3.advance({ steps: 5 });
  assert.equal(r3.cancel(), 'cancelled');
  assert.equal(r3.advance({ steps: 5 }), 'cancelled');
  assert.equal(N(r3.state.scal.t), 4);
});

test('Run: an authoring error is rethrown, a fault is kept', () => {
  function* broken() { yield 0; throw new TypeError('bug'); }
  const run = new Run(broken(), {});
  assert.throws(() => run.finish(), TypeError);
  assert.equal(run.status, 'fault'); assert.ok(run.error instanceof TypeError);
});

// ---------- compatibility ----------
test('runSheet keeps at most 4000 stops and says so', () => {
  const st = state();
  const r = runSheet([O('t = 0'), { kind: 'repeat', times: 1000, orders: ['t = t + 1', 'u = t', 'v = t', 'w = t', 'z = t'] }], st, { P });
  assert.equal(r.error, null);
  assert.equal(r.stops.length, 4000);
  assert.equal(r.truncated, true);
  assert.equal(N(st.scal.t), 1000);
});

test('makeState loads a test into memory', () => {
  const st = makeState([{ name: 'A', kind: 'mat', dims: ['m', 'n'] }, { name: 'x', kind: 'vec' }, { name: 'a', kind: 'num' }, { name: 'o', kind: 'num', role: 'out' }],
    { inputs: { A: [[1, 2]], x: [3, 4], a: 5, o: 9 }, dims: { m: 1 } }, P, { n: 2 });
  assert.deepEqual(vals(st, 'A'), [[1, 2]]); assert.deepEqual(vals(st, 'x'), [[3], [4]]);
  assert.equal(N(st.scal.a), 5); assert.equal(st.scal.o, undefined);
  assert.deepEqual(picture(cloneState(st)), picture(st));
});

// ---------- a fault as the last stop; unset entries in the trace ----------
test('trace: the faulted step is one more stop, with the place, its changes and the fault', () => {
  const sheet = [O('x = x * 2', 'y = x / 0'), L('x', 'entries', ['x.here = 1'])];
  const st = state(vec('x', [1, 2]), vec('y', [0, 0]));
  const env = makeEnv({ P, routine: 'main' });
  const run = new Run(execSheet(sheet, st, env), { state: st, env, trace: true });
  assert.equal(run.finish(), 'fault');
  assert.equal(run.stops, 1); // stops counts the steps that ended
  assert.equal(run.faultStop, 1);
  assert.equal(run.trace.to, 2);
  const r = run.trace.at(1);
  assert.equal(r.fault, run.fault);
  assert.deepEqual([r.routine, r.depth, r.b, r.o, r.k], ['main', 0, 0, 1, null]);
  assert.deepEqual(vals(run.trace.stateAt(1), 'x'), [[2], [4]]);
  // a refusal before any step (an empty block) is stop 0, at the block
  const st2 = state(vec('x', [1]));
  const env2 = makeEnv({ P, routine: 'main' });
  const bad = new Run(execSheet([O('x = 1'), L('x', 'entries', [])], st2, env2), { state: st2, env: env2, trace: true });
  bad.finish();
  assert.deepEqual([bad.faultStop, bad.trace.to, bad.trace.at(0).b, bad.trace.at(0).o], [0, 1, 1, -1]);
  // untraced, and a cancelled run: no fault stop
  const env4 = makeEnv({ P }), plain = new Run(execSheet(sheet, state(vec('x', [1, 2]), vec('y', [0, 0])), env4), { env: env4 });
  plain.finish();
  assert.equal(plain.faultStop, 1);
  const st3 = state(vec('x', [1, 2]), vec('y', [0, 0])), env3 = makeEnv({ P });
  const stopped = new Run(execSheet(sheet, st3, env3), { state: st3, env: env3, trace: true });
  stopped.cancel();
  assert.deepEqual([stopped.faultStop, stopped.trace.to], [-1, 0]);
});

test('trace: unset entries are copied per stop, and storing into one is an unset change', () => {
  const params = [{ name: 'x', kind: 'vec', role: 'in', dims: ['n'] }, { name: 'w', kind: 'vec', role: 'scratch', dims: ['n'] }];
  const st = makeState(params, { inputs: { x: [3, 4] }, dims: { n: 2 } }, P);
  assert.equal(st.arrays.w.unset.n, 2);
  const env = makeEnv({ P });
  const run = new Run(execSheet([L('w', 'entries', ['w.here = 0']), O('w = x')], st, env), { state: st, env, trace: true });
  assert.equal(run.finish(), 'done');
  const [a, b, c2] = run.trace.records;
  assert.ok(a.changes.some((c) => c.kind === 'unset' && c.name === 'w' && c.old.n === 2 && c.new.n === 1));
  assert.ok(b.changes.some((c) => c.kind === 'unset' && c.new.n === 0));
  assert.ok(!c2.changes.some((c) => c.kind === 'unset') && c2.changes.some((c) => c.kind === 'cell'));
  assert.equal(run.trace.stateAt(-1).arrays.w.unset.n, 2); // the start keeps its own copy
  assert.deepEqual([...run.trace.stateAt(0).arrays.w.unset.m], [0, 1]);
  assert.equal(run.trace.stateAt(1).arrays.w.unset.n, 0);
});
