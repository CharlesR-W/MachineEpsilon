// Working arrays, unset entries, registers and `in` copies (src/frames/lang.js): a call lists only what a
// routine takes (its working arrays are its own, made afresh and unset), reading what nothing has stored
// faults, registers count numbers, and an `in` array is the routine's own copy, made on its first write.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { callRoutine, execSheet, makeEnv, makeState, runSheet, signatureOf } from '../src/frames/lang.js';
import { judgeJob } from '../src/frames/judge.js';
import { tilesFor } from '../src/frames/tiles.js';
import { JOBS } from '../src/frames/jobs.js';

const P = 6;
const R = (x) => fp.fromValue(x, P);
const N = (x) => fp.toNumber(x);
const vec = (name, xs, dim = 'n') => ({ name, kind: 'vec', r: xs.length, c: 1, dims: [dim], mask: null, d: xs.map((x) => [R(x)]) });
const mat = (name, rows, dims = ['n', 'n']) => ({ name, kind: 'mat', r: rows.length, c: rows[0].length, dims, mask: null, d: rows.map((row) => row.map((x) => R(x))) });
const state = (...arrays) => ({ arrays: Object.fromEntries(arrays.map((a) => [a.name, a])), scal: {}, marks: {} });
const O = (...orders) => ({ kind: 'once', orders });
const L = (of, how, orders, extra = {}) => ({ kind: 'loop', of, how, dir: 'fwd', range: 'all', orders, ...extra });
const V = (name, role, dims = ['n']) => ({ name, kind: 'vec', role, dims });
const M = (name, role, dims = ['n', 'n']) => ({ name, kind: 'mat', role, dims });
const num = (name, role = 'in') => ({ name, kind: 'num', role });
const col = (a) => a.d.map((row) => N(row[0]));
const drain = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
/** A tile record: a sheet with its params, and the dims of the job that earns it. */
const tile = (params, sheet, returns = [], dims = undefined) => ({ params, returns, sheet, job: { dims } });
const mem = (params, inputs, dims) => makeState(params, { inputs, dims }, P);
const fault = (r) => (r.error ? [r.error.kind, r.error.message] : null);

// ---------- working arrays: made afresh for each call, not listed ----------
const tiles = () => ({
  dbl: tile([V('x'), V('y', 'out'), V('w', 'scratch')], [O('w = x', 'y = w + w')]),
  peek: tile([V('x'), V('y', 'out'), V('w', 'scratch')], [O('y = w')]),
  far: tile([V('x'), V('w', 'scratch', ['m'])], [O('w = 1')]),
  neg: tile([V('x'), V('w', 'scratch', ['n-3'])], [O('w = 1')]),
  none: tile([], [O('a = 1')]),
});
const go = (sheet, arrays, opts = {}) => { const st = state(...arrays); return { st, r: runSheet(sheet, st, { P, routines: tiles(), ...opts }) }; };

test('working arrays: a call lists only what the routine takes; its working arrays are its own and vanish', () => {
  const { st, r } = go([O('dbl(a, b)')], [vec('a', [1, 2]), vec('b', [0, 0])]);
  assert.equal(r.error, null);
  assert.deepEqual(col(st.arrays.b), [2, 4]);
  assert.deepEqual(Object.keys(st.arrays), ['a', 'b']); // w was dbl's, sized from x (n = 2), and is gone
  // each call makes them afresh, unset: a routine cannot read what an earlier call left
  assert.deepEqual(fault(go([O('dbl(a, b)', 'peek(a, b)')], [vec('a', [1, 2]), vec('b', [0, 0])]).r),
    ['notation', 'Step 2 of block 1: inside peek (step 1 of block 1): nothing has been stored in w yet']);
});

test('working arrays: a size the arguments do not settle comes from the tile’s own job, else it is a fault', () => {
  assert.deepEqual(fault(go([O('far(a)')], [vec('a', [1, 2])]).r),
    ['notation', 'Step 1 of block 1: inside far: the working array w needs a size for m, and nothing in the call settles it']);
  const routines = tiles();
  routines.far.job.dims = { m: 3 };
  assert.equal(runSheet([O('far(a)')], state(vec('a', [1, 2])), { P, routines }).error, null);
  assert.deepEqual(fault(go([O('neg(a)')], [vec('a', [1, 2])]).r),
    ['notation', 'Step 1 of block 1: inside neg: the working array w would have n-3 = -1 entries, which is not a size']);
});

test('working arrays: any other count of things is a fault that says what the routine takes', () => {
  assert.deepEqual(fault(go([O('dbl(a)')], [vec('a', [1, 2])]).r), ['notation', 'Step 1 of block 1: dbl takes 2 things here: x, y']);
  assert.deepEqual(fault(go([O('none(a)')], [vec('a', [1, 2])]).r), ['notation', 'Step 1 of block 1: none takes nothing here']);
});

test('working arrays: a call that passes them too (the old full list) is a fault that says they are not passed', () => {
  const st = state(vec('a', [1, 2]), vec('b', [0, 0]), vec('c', [9, 9]));
  const r = runSheet([O('dbl(a, b, c)')], st, { P, routines: tiles() });
  assert.deepEqual(fault(r), ['notation', 'Step 1 of block 1: dbl takes 2 things here: x, y. Its working array w is its own and is not passed']);
  assert.deepEqual([col(st.arrays.b), col(st.arrays.c)], [[0, 0], [9, 9]]); // nothing ran
  const routines = { ...tiles(), two: tile([V('x'), V('w', 'scratch'), V('u', 'scratch')], [O('w = x', 'u = w')]) };
  assert.deepEqual(fault(runSheet([O('two(a, b, c)')], state(vec('a', [1, 2]), vec('b', [0, 0]), vec('c', [9, 9])), { P, routines })),
    ['notation', 'Step 1 of block 1: two takes 1 thing here: x. Its working arrays w, u are its own and are not passed']);
  // a driver's positional list is held to the same count; by name, memory's scratch is still lent
  const env = makeEnv({ P, routines: tiles() });
  assert.throws(() => drain(callRoutine('dbl', ['a', 'b', 'c'], state(vec('a', [1, 2]), vec('b', [0, 0]), vec('c', [9, 9])), env)),
    /^Error: Frames: dbl takes 2 arguments \(dbl\(x, y\)\), and the call gives 3: its working arrays \(w\) are its own, not passed$/);
  const lent = state(vec('x', [1, 2]), vec('y', [0, 0]), vec('w', [9, 9]));
  drain(callRoutine('dbl', { x: 'x', y: 'y' }, lent, makeEnv({ P, routines: tiles() })));
  assert.deepEqual([col(lent.arrays.y), col(lent.arrays.w)], [[2, 4], [1, 2]]); // dbl worked in memory's w
});

test("working arrays: the player's own routines get them afresh too, sized from the job's dims", () => {
  const program = { main: [O('s = f(x)')], f: [O('w = x', 'u = 2', "m = w' * u")] };
  const signatures = { f: { params: [V('x', 'in', ['n']), V('w', 'scratch'), V('u', 'scratch', ['k'])], returns: ['m'] } };
  const st = state(vec('x', [1, 2]));
  drain(execSheet(program, st, makeEnv({ P, program, signatures, dims: { k: 2 } })));
  assert.equal(N(st.scal.s), 6);
  assert.deepEqual(Object.keys(st.arrays), ['x']);
  const env = makeEnv({ P, program, signatures });
  assert.throws(() => drain(execSheet(program, state(vec('x', [1, 2])), env)),
    (e) => e.message === 'Step 1 of block 1: inside f: the working array u needs a size for k, and nothing in the call settles it');
});

// ---------- unset until written ----------
test('unset: scratch the test does not load starts unset; loaded scratch and other memory do not', () => {
  const st = mem([V('x'), V('w', 'scratch'), V('u', 'out'), V('z', 'scratch')], { x: [1, 2], z: [3, 4] }, { n: 2 });
  assert.equal(st.arrays.w.unset.n, 2);
  assert.deepEqual(col(st.arrays.w), [0, 0]); // the entries hold 0 meanwhile
  assert.equal(st.arrays.u.unset, undefined);
  assert.equal(st.arrays.z.unset, undefined);
});

test('unset: reading it is a notation fault that says which entries; writing sets those entries only', () => {
  const run = (params, inputs, dims, sheet) => fault(runSheet(sheet, mem(params, inputs, dims), { P }));
  const W = [V('x'), V('w', 'scratch')];
  assert.deepEqual(run(W, { x: [1, 2, 3] }, { n: 3 }, [O("s = w' * w")]), ['notation', 'Step 1 of block 1: nothing has been stored in w yet']);
  assert.deepEqual(run(W, { x: [1, 2, 3] }, { n: 3 }, [O('first(w) = 1', "s = w' * w")]),
    ['notation', 'Step 2 of block 1: entries 2 and 3 of w have nothing stored in them yet']);
  assert.deepEqual(run(W, { x: [1, 2, 3] }, { n: 3 }, [L('x', 'rows', ['w.here = x.here'], { range: 'butLast' }), O("s = w' * w")]),
    ['notation', 'Step 1 of block 2: entry 3 of w has nothing stored in it yet']);
  assert.deepEqual(run([V('x'), V('w', 'scratch', ['k'])], { x: [1, 2, 3] }, { n: 3, k: 7 }, [O('first(w) = 1', "s = w' * w")]),
    ['notation', 'Step 2 of block 1: entries 2, 3, 4 and 3 others of w have nothing stored in them yet']);
  assert.deepEqual(run([V('x'), M('W', 'scratch')], { x: [1, 2, 3] }, { n: 3 }, [L('W', 'rows', ['first(W.here) = 1']), O("s = x' * W * x")]),
    ['notation', 'Step 1 of block 2: W has nothing stored yet at row 1, column 2; row 1, column 3; row 2, column 2 and 3 others']);
  assert.deepEqual(run(W, { x: [1, 2, 3] }, { n: 3 }, [L('w', 'rows', ['s = w.here'])]),
    ['notation', 'Step 1 of the loop over the entries of w, at entry 1: nothing has been stored in w.here yet']);
  assert.equal(run(W, { x: [1, 2, 3] }, { n: 3 }, [L('w', 'rows', ['w.here = 2']), O("s = w' * w")]), null);
  assert.equal(run(W, { x: [1, 2, 3] }, { n: 3 }, [O('w = 0', "s = w' * w")]), null);
  // the same kind as a name never set
  assert.deepEqual(fault(runSheet([O('s = t')], state(vec('x', [1])), { P })), ['notation', 'Step 1 of block 1: t holds no number yet. Give it one first, for example t = 0']);
});

test('unset: a rotation reads both its lines; every gap in them is named', () => {
  const st = mem([V('x'), M('W', 'scratch')], { x: [1, 2] }, { n: 2 });
  const r = runSheet([L('W', 'rows', ['first(W.here) = 1'], { range: 'butLast' }), L('W', 'diag', ['rotaterows(W, here, next, 1, 0)'], { range: 'butLast' })], st, { P });
  assert.deepEqual(fault(r), ['notation', 'Step 1 of the loop over the diagonal of W, at diagonal entry 1: W has nothing stored yet at row 1, column 2; row 2, column 1 and row 2, column 2']); // both lines' gaps are named
});

test('unset: a part handed to a routine keeps its unset entries; what the routine stores comes back stored', () => {
  const routines = {
    fill: tile([V('y', 'out')], [O('y = 7')]),
    copy: tile([V('x'), V('y', 'out')], [O('y = x')]),
    bump: { params: [V('y', 'inout')], returns: [], native: ({ arrays: { y } }) => { y.d[0][0] = R(5); return 1; } },
  };
  const W = [V('x'), M('W', 'scratch')];
  let st = mem(W, { x: [1, 2] }, { n: 2 });
  assert.equal(runSheet([L('W', 'cols', ['fill(W.here)']), O("s = x' * W * x")], st, { P, routines }).error, null);
  st = mem(W, { x: [1, 2] }, { n: 2 });
  assert.deepEqual(fault(runSheet([L('W', 'cols', ['copy(W.here, x)'])], st, { P, routines })),
    ['notation', 'Step 1 of the loop over the columns of W, at column 1: inside copy (step 1 of block 1): nothing has been stored in x yet']);
  // a supplied program sets its out and inout arrays (which entries it wrote is not known)
  st = mem([V('w', 'scratch')], {}, { n: 2 });
  assert.equal(runSheet([O('bump(w)', "s = w' * w")], st, { P, routines }).error, null);
  assert.equal(st.arrays.w.unset.n, 0);
});

/** A job whose driver reads w before and after loading it; its check sees memory as numbers. */
function unsetJob(load) {
  const seen = {};
  const job = {
    id: 'unset-proof', chapter: 0, title: 'UNSET', P: 7, params: [V('b'), V('w', 'scratch'), num('s', 'out')],
    routines: [{ name: 'use', params: [V('b'), V('w', 'scratch')], returns: ['s'] }],
    tests: () => [{ name: 'one', dims: { n: 2 }, inputs: { b: [1, 2] } }],
    *driver(ctx) {
      seen.before = ctx.read('w');
      if (load) ctx.load('w', [3, 4]);
      yield* ctx.call('use');
    },
    check(test, m) { seen.checked = m.w; return true; },
  };
  return { job, seen };
}
test('unset: drivers and checkers read 0; ctx.load stores every entry', () => {
  const program = { use: [O("s = w' * b")] };
  let { job, seen } = unsetJob(false);
  let t = judgeJob(job, program, { jobs: [job] }).tests[0];
  assert.deepEqual(seen.before, [0, 0]);
  assert.equal(t.ok, false);
  assert.equal(t.message, 'In use, step 1 of block 1: nothing has been stored in w yet');
  ({ job, seen } = unsetJob(true));
  t = judgeJob(job, program, { jobs: [job] }).tests[0];
  assert.equal(t.ok, true, t.message);
  assert.deepEqual(seen.checked, [3, 4]);
  // a check after a fault reads the unset entries as 0 too
  ({ job, seen } = unsetJob(false));
  judgeJob(job, { use: [O('first(w) = 1', 's = 1')] }, { jobs: [job] });
  assert.deepEqual(seen.checked, [1, 0]);
});

// ---------- registers count numbers ----------
test('registers: a number or a row marker counts 1, a temporary its entries; a name keeps its count', () => {
  const run = (sheet, registers) => fault(runSheet(sheet, state(vec('x', [1, 2])), { P, registers }));
  assert.deepEqual(run([O('p = argmax(x)')], 0), ['registers', "Step 1 of block 1: not enough registers: p would be one more number, and this job's machine has 0 registers beyond its memory. Reuse a name, or keep numbers in the job's memory"]);
  assert.equal(run([O('p = argmax(x)', 'a = 1')], 2), null);
  assert.deepEqual(run([O('t = x * 2')], 1), ['registers', "Step 1 of block 1: not enough registers: the temporary t, a column of 2, would take 2 numbers, and this job's machine has 1 register beyond its memory. Keep the numbers in the job's memory"]);
  assert.equal(run([O('t = x * 2', 't = 1', 'p = 1', 'p = argmax(x)')], 3), null); // t stays an array of 2, p is one number
  // a name first given a number, or a marker, cannot become an array (API.md §11.1)
  assert.deepEqual(run([O('t = 1', 't = x')], null), ['notation', 'Step 2 of block 1: t already holds a number, so it cannot become a column of 2. A temporary needs a name not yet used']);
  assert.deepEqual(run([O('p = argmax(x)', 'p = x')], null), ['notation', 'Step 2 of block 1: p already holds a row marker, so it cannot become a column of 2. A temporary needs a name not yet used']);
  // a temporary is dropped when the run ends; numbers and markers stay
  const st = state(vec('x', [1, 2]));
  assert.equal(runSheet([O('t = x * 2', 'a = 1', 'p = argmax(x)')], st, { P }).error, null);
  assert.deepEqual([Object.keys(st.arrays), Object.keys(st.scal), Object.keys(st.marks)], [['x'], ['a'], ['p']]);
});

test('registers: memory and results are free; working arrays and tiles count, supplied programs do not', () => {
  const st = state(vec('x', [1, 2]));
  st.scal.m = R(1);
  assert.equal(runSheet([O('m = 2', 'x = 3')], st, { P, registers: 0 }).error, null);
  const routines = {
    big: tile([V('x'), V('w', 'scratch')], [O('w = x')]),
    nat: { params: [V('x'), V('y', 'out'), V('w', 'scratch')], returns: [], native: ({ arrays: { x, y } }) => { y.d = x.d.map((r) => r.slice()); return 1; } },
  };
  const three = state(vec('a', [1, 2, 3]));
  assert.deepEqual(fault(runSheet([O('big(a)')], three, { P, routines, registers: 2 })),
    ['registers', "Step 1 of block 1: inside big: not enough registers: the working array w would take 3 numbers, and this job's machine has 2 registers beyond its memory"]);
  assert.equal(runSheet([O('big(a)')], state(vec('a', [1, 2, 3])), { P, routines, registers: 3 }).error, null);
  // the caller's names count while the tile runs
  assert.deepEqual(fault(runSheet([O('s = 1', 'big(a)')], state(vec('a', [1, 2, 3])), { P, routines, registers: 3 })),
    ['registers', "Step 2 of block 1: inside big: not enough registers: the working array w would take 3 numbers, and this job's machine has 3 registers beyond its memory, 1 in use (1 in main). Hold fewer numbers of your own when you call big"]);
  assert.equal(runSheet([O('nat(a, a)')], state(vec('a', [1, 2, 3])), { P, routines, registers: 0 }).error, null);
});

// ---------- `in` arrays are copies, made on the first write ----------
test('in arrays: the routine may write its own copy; the caller keeps its numbers', () => {
  const routines = {
    scaled: tile([V('v'), num('s')], [O('v /= s', "m = v' * v")], ['m']),
    zap: tile([V('b'), V('x', 'out')], [O('x = 0', "m = b' * b")], ['m']),
    outer: tile([V('v')], [O('m = scaled(v, 2)', "m = m + v' * v")], ['m']),
    twice: tile([V('y', 'inout')], [O('y = 2 * y')]),
    cols: tile([M('A')], [L('A', 'cols', ['twice(A.here)', 'm = first(A.here)'])], ['m']),
  };
  const run = (sheet, ...arrays) => { const st = state(...arrays); const r = runSheet(sheet, st, { P, routines }); assert.equal(r.error, null, r.error && r.error.message); return st; };
  let st = run([O('m = scaled(a, 2)')], vec('a', [2, 4])); // v /= s on an in vector
  assert.deepEqual([col(st.arrays.a), N(st.scal.m)], [[2, 4], 5]);
  st = run([O('m = zap(a, a)')], vec('a', [1, 2])); // the same array in and out: b keeps what it was given
  assert.deepEqual([col(st.arrays.a), N(st.scal.m)], [[0, 0], 5]);
  st = run([O('m = outer(a)')], vec('a', [2, 4])); // a copy of a copy
  assert.deepEqual([col(st.arrays.a), N(st.scal.m)], [[2, 4], 25]);
  st = run([O('m = cols(B)')], mat('B', [[1, 2], [3, 4]])); // a part written back into a copy
  assert.deepEqual([st.arrays.B.d.map((r) => r.map(N)), N(st.scal.m)], [[[1, 2], [3, 4]], 4]);
});

// ---------- signatures ----------
test('signatures: the short form a screen shows', () => {
  const dominant = JOBS.find((j) => j.id === 'dominant');
  assert.equal(signatureOf({ params: dominant.params }, 'dominant').text, 'lam = dominant(A, v)');
  const rankOne = JOBS.find((j) => j.id === 'rank-one');
  assert.equal(tilesFor(rankOne, {}, JOBS).routines.dominant.signature, 'lam = dominant(A, v)');
  const earner = { id: 'earns', chapter: 0, title: 'EARNS', routine: 'dbl', params: [V('x'), V('y', 'out'), V('w', 'scratch')], reference: [O('w = x', 'y = w + w')] };
  const user = { id: 'uses', chapter: 0, title: 'USES', routine: null, tiles: ['dbl'], params: [V('a'), V('b', 'out'), V('c', 'scratch')], reference: [O('dbl(a, b)')] };
  assert.equal(tilesFor(user, {}, [earner, user]).routines.dbl.signature, 'dbl(x, y)');
});
