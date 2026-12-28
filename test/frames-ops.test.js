// The client's matrix as an argument (src/frames/lang.js): a matrix kept sparse (chapter 6) multiplies only
// the entries that were not zero when it arrived; a hidden one (chapter 8) can only multiply a column, each
// product a call of the job's apply. Also: drift skips row markers and hidden matrices (run.js), and SPAN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { makeState, makeMeter, runSheet, patternOf } from '../src/frames/lang.js';
import { adaptNative } from '../src/frames/native.js';
import { judgeJob, testRun, testsOf, memOf } from '../src/frames/judge.js';
import { driftOf } from '../src/frames/run.js';
import { tilesFor } from '../src/frames/tiles.js';
import { JOBS, jobById } from '../src/frames/jobs.js';
import { M, V, once, loop } from '../src/frames/kit.js';

const P = 6;
const N = (x) => fp.toNumber(x);
const O = (...orders) => ({ kind: 'once', orders });
const col = (a) => a.d.map((row) => N(row[0]));
const fault = (r) => (r.error ? [r.error.kind, r.error.message] : null);
/** A tile record: a sheet with its params. */
const tile = (params, sheet, returns = []) => ({ params, returns, sheet, job: {} });
const SPARSE = { sparse: true }, HIDDEN = { hidden: true };
const T3 = [[2, -1, 0], [-1, 2, -1], [0, -1, 2]];

// ---------- sparse ----------
const sparseState = (A = T3, extra = []) => makeState([M('A', 'in', ['n', 'n'], null, SPARSE), M('B'), V('u'), V('r', 'out'), ...extra],
  { inputs: { A, B: A, u: A.map((_, i) => i + 1) } }, P, { n: A.length });
const sparseRun = (sheet, opts = {}, A = T3) => { const st = sparseState(A); return { st, r: runSheet(sheet, st, { P, ...opts }) }; };
const SPARSE_USE = 'A is kept sparse: it can multiply a column or a matrix (as in A * u or A\' * u), be handed whole to a program, or be copied whole (as in F = A). Other arithmetic needs a copy';

test('sparse: the pattern is what was not zero on arrival, kept by rows and by columns', () => {
  const st = sparseState();
  const s = st.arrays.A.sparse;
  assert.deepEqual([...s.inP], [1, 1, 0, 1, 1, 1, 0, 1, 1]);
  assert.deepEqual([[...s.rows.rp], [...s.rows.ci]], [[0, 2, 5, 7], [0, 1, 0, 1, 2, 1, 2]]);
  assert.equal(s.rows.w, 3);
  assert.deepEqual(patternOf(st.arrays.A.d, 3, 3).inP, s.inP);
  assert.throws(() => makeState([V('x', 'in', ['n'], SPARSE)], { inputs: { x: [1] } }, P, { n: 1 }), /^Error: Frames: x can be sparse or hidden only as a full matrix, and not both$/);
  assert.throws(() => makeState([M('A', 'in', ['n', 'n'], null, { sparse: true, hidden: true })], { inputs: {} }, P, { n: 1 }), /only as a full matrix, and not both/);
});

test('sparse: A * u on the plate costs 9 cycles a row, 1296 in all, A\' * u the same, and equals the dense product', () => {
  // the 12 × 12 plate: 4 on the diagonal, −1 for each neighbour
  const n = 144, A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => {
    const [a, b, c, d] = [i % 12, (i / 12) | 0, j % 12, (j / 12) | 0];
    return i === j ? 4 : Math.abs(a - c) + Math.abs(b - d) === 1 ? -1 : 0;
  }));
  const st = sparseState(A);
  for (let i = 0; i < n; i++) st.arrays.u.d[i][0] = fp.fromValue(Math.sin(i + 1), P);
  let r = runSheet([O('r = A * u')], st, { P, trace: false });
  assert.equal(r.cost, 1296);
  const sparse = col(st.arrays.r);
  r = runSheet([O("r = A' * u")], st, { P, trace: false });
  assert.equal(r.cost, 1296);
  r = runSheet([O('r = B * u')], st, { P, trace: false });
  assert.equal(r.cost, n * (2 * n - 1));
  assert.deepEqual(col(st.arrays.r), sparse);
});

test('sparse: each result entry pays for the fullest line of the factor; turned, the columns count', () => {
  const A = [[1, 0, 0], [1, 1, 1], [0, 1, 1]]; // rows hold 1, 3, 2 entries; columns 2, 2, 2
  const cost = (step) => sparseRun([O(step)], {}, A).r.cost;
  assert.equal(cost('r = A * u'), 3 * (3 + 2));
  assert.equal(cost("r = A' * u"), 3 * (2 + 1));
  assert.equal(cost("r = (u' * A)'"), 3 * (2 + 1));
  assert.equal(cost('C = A * B'), 9 * (3 + 2));
  assert.equal(cost('C = B * A'), 9 * (2 + 1));
  const { st, r } = sparseRun([O('r = A * u')], {}, A);
  assert.equal(r.error, null);
  assert.deepEqual(col(st.arrays.r), [1, 6, 5]);
  // the trace shows the stored terms only
  assert.equal(r.stops.at(-1).explain['r:0:0'], '1.00000 × 1.00000');
});

test('sparse: other arithmetic, a sparse store outside the pattern, and row exchanges are refused', () => {
  for (const step of ['r = 2 * A * u', 'r = -A * u', 'C = A + B']) {
    assert.deepEqual(fault(sparseRun([O(step)]).r), ['notation', `Step 1 of block 1: ${SPARSE_USE}`], step);
  }
  assert.deepEqual(fault(sparseRun([loop('A', 'rows', ['first(A.here) = 5'])]).r),
    ['notation', 'Step 1 of the loop over the rows of A, at row 3: A is kept sparse: only the entries that were not zero when it arrived can be stored into, and row 3, column 1 is not one of them']);
  assert.deepEqual(fault(sparseRun([loop('A', 'diag', ['swaprows(A, here, next)'], 'fwd', 'butLast')]).r),
    ['notation', 'Step 1 of the loop over the diagonal of A, at diagonal entry 1: A is kept sparse, so its rows cannot be exchanged. Exchange the rows of a copy']);
  assert.deepEqual(fault(sparseRun([loop('A', 'diag', ['rotaterows(A, here, next, 1, 0)'], 'fwd', 'butLast')]).r),
    ['notation', 'Step 1 of the loop over the diagonal of A, at diagonal entry 1: A is kept sparse, so its rows cannot be rotated. Rotate the rows of a copy']);
  // inside the pattern, and zeros anywhere, may be stored
  assert.equal(sparseRun([loop('A', 'rows', ['A.here = 0'])]).r.error, null);
  assert.equal(sparseRun([loop('A', 'diag', ['A.here = 7'])]).r.error, null);
});

test('sparse: F = A is an ordinary copy; a whole copy into A is checked against the pattern', () => {
  let { st, r } = sparseRun([O('F = A', 'F = 2 * F', 'r = F * u')]);
  assert.equal(r.error, null);
  assert.deepEqual(col(st.arrays.r), [0, 0, 8]);
  ({ st, r } = sparseRun([O('B = A', 'B = 2 * B')]));
  assert.equal(r.error, null);
  assert.equal(st.arrays.B.sparse, undefined);
  assert.deepEqual(fault(sparseRun([O('A = B * B')]).r),
    ['notation', 'Step 1 of block 1: A is kept sparse: only the entries that were not zero when it arrived can be stored into, and row 1, column 3 is not one of them']);
});

test('sparse: handed whole to a program it stays sparse; a part is ordinary numbers; stores into it are checked', () => {
  const routines = {
    mv: tile([M('X'), V('x'), V('y', 'out')], [O('y = X * x')]),
    fill: tile([M('X', 'inout')], [O('X = 1')]),
    row: tile([V('x'), V('y', 'out')], [O('y = 2 * x')]),
    poke: adaptNative('poke', { params: [{ name: 'X', kind: 'matrix', mode: 'inout' }], cost: () => 1, run: (io) => io.args.X.set(0, 2, 5) }, { operator: false }),
  };
  const T4 = [[2, -1, 0, 0], [-1, 2, -1, 0], [0, -1, 2, -1], [0, 0, -1, 2]];
  let { st, r } = sparseRun([O('mv(A, u, r)')], { routines }, T4);
  assert.equal(r.error, null);
  assert.equal(r.cost, 4 * (3 + 2)); // the sparse price inside the program
  assert.deepEqual(col(st.arrays.r), [0, 0, 0, 5]);
  assert.equal(sparseRun([O('mv(B, u, r)')], { routines }, T4).r.cost, 4 * (4 + 3)); // B: the same numbers, dense
  ({ st, r } = sparseRun([loop('A', 'cols', ['row(A.here, r)'])], { routines }));
  assert.equal(r.error, null);
  // handed whole, X is A's pattern inside fill
  assert.deepEqual(fault(sparseRun([O('fill(A)')], { routines }).r)[1],
    'Step 1 of block 1: inside fill (step 1 of block 1): X is kept sparse: only the entries that were not zero when it arrived can be stored into, and row 1, column 3 is not one of them');
  assert.deepEqual(fault(sparseRun([O('poke(A)')], { routines }).r),
    ['notation', 'Step 1 of block 1: inside poke: X is kept sparse: only the entries that were not zero when it arrived can be stored into, and row 1, column 3 is not one of them']);
});

// ---------- hidden ----------
/** The job's apply in the game's form: y = 2·x at 9 cycles an entry. */
const apply = adaptNative('apply', {
  params: [{ name: 'x', kind: 'vector' }, { name: 'y', kind: 'vector', mode: 'out' }],
  cost: (io) => 9 * io.args.x.length, run: (io) => { for (let i = 0; i < io.args.x.length; i++) io.args.y.set(i, 2 * io.args.x.get(i)); },
});
const HP = [M('A', 'in', ['n', 'n'], null, HIDDEN), V('u'), V('r', 'out')];
const hiddenRun = (sheet, { quota = 2, ...opts } = {}) => {
  const st = makeState(HP, { inputs: { u: [1, 2, 3] } }, P, { n: 3 });
  const meter = makeMeter({ quotas: { apply: quota } });
  return { st, meter, r: runSheet(sheet, st, { P, operators: { apply }, meter, ...opts }) };
};
const hid = (why) => `A is hidden: ${why}. It can only multiply a column, as in A * u, or be handed whole to a program`;

test('hidden: no entries in memory; A * u runs the job\'s apply at its price and counts as a call of apply', () => {
  const { st, meter, r } = hiddenRun([O('r = A * u')]);
  assert.equal(r.error, null);
  assert.deepEqual(st.arrays.A.d, []);
  assert.equal(st.arrays.A.hidden, true);
  assert.deepEqual(col(st.arrays.r), [2, 4, 6]);
  assert.equal(r.cost, 27);
  assert.deepEqual(meter.calls, { apply: 1 });
  assert.equal(r.stops.at(-1).note, 'apply ran for A × …: 27 cycles');
  assert.deepEqual(memOf(st).A, undefined);
  assert.deepEqual(Object.keys(memOf(st)).sort(), ['r', 'u']);
  assert.deepEqual(Object.keys(driftOf(st)).sort(), ['r', 'u']);
  // a column of a matrix will do, and the quota counts every product
  assert.deepEqual(fault(hiddenRun([O('r = A * u', 'r = A * r', 'r = A * r')]).r), ['call-quota', 'Step 3 of block 1: at most 2 products with A (calls of apply) are allowed in one test, and this is number 3']);
});

test('hidden: everything but A * column is refused, each with what a hidden matrix allows', () => {
  const cases = [
    ["r = A' * u", hid('it cannot be turned')],
    ['r = A * A', hid('it cannot be used in arithmetic or copied')],
    ['F = A', hid('it cannot be copied')],
    ['A = 0', hid('nothing can be stored into it')],
    ["x = u' * A * u", hid('a row of 3 × A cannot be worked out')],
    ['r = A * 2', hid('it can only multiply a column of 3 entries, and this is a number')],
    ['r = wide(A * u)', hid('a product with it runs the job\'s own program apply, which wide cannot hold')],
    ['stop if A <= 0', hid('it cannot be compared')],
  ];
  for (const [step, why] of cases) assert.deepEqual(fault(hiddenRun([O(step)]).r), ['notation', `Step 1 of block 1: ${why}`], step);
  assert.deepEqual(fault(hiddenRun([loop('A', 'diag', ['swaprows(A, here, next)'], 'fwd', 'butLast')]).r),
    ['notation', `Step 1 of the loop over the diagonal of A, at diagonal entry 1: ${hid('its rows cannot be exchanged')}`]);
  assert.deepEqual(fault(hiddenRun([loop('A', 'rows', ['x = first(A.here)'])]).r), ['notation', `Step 1 of the loop over the rows of A, at row 1: ${hid('its entries cannot be read')}`]);
  assert.deepEqual(fault(hiddenRun([O('r = A * u')], { operators: {} }).r), ['no-operator', 'Step 1 of block 1: this job supplies no apply, so A * … cannot be worked out']);
});

test('hidden: handed whole to a program it stays hidden and its products count; parts, stores and old programs are refused', () => {
  const routines = {
    mv: tile([M('X'), V('x'), V('y', 'out')], [O('y = X * x')]),
    take: tile([V('x')], [O('a = 1')]),
    fill: tile([M('X', 'inout')], [O('a = 1')]),
    peek: adaptNative('peek', { params: [{ name: 'X', kind: 'matrix' }], cost: () => 1, run: () => {} }, { operator: false }),
  };
  const { st, meter, r } = hiddenRun([O('mv(A, u, r)', 'r = A * r')], { routines });
  assert.equal(r.error, null);
  assert.deepEqual(col(st.arrays.r), [4, 8, 12]);
  assert.equal(meter.calls.apply, 2);
  assert.deepEqual(fault(hiddenRun([O('mv(A, u, r)', 'mv(A, r, r)', 'r = A * r')], { routines }).r)[0], 'call-quota');
  assert.deepEqual(fault(hiddenRun([loop('A', 'cols', ['take(A.here)'])], { routines }).r),
    ['notation', 'Step 1 of the loop over the columns of A, at column 1: A.here is hidden: its entries cannot be read, so no part of it can be handed over. It can only multiply a column, as in A.here * u, or be handed whole to a program']);
  assert.deepEqual(fault(hiddenRun([O('fill(A)')], { routines }).r), ['notation', `Step 1 of block 1: ${hid('fill may store into X, and nothing can be stored into it')}`]);
  assert.deepEqual(fault(hiddenRun([O('peek(A)')], { routines }).r),
    ['notation', 'Step 1 of block 1: inside peek: X is hidden: its entries cannot be read, so it can only be handed to a program written in steps']);
});

test('hidden: a driver cannot read, look at or load it, and the checker\'s memory has no A', () => {
  const seen = {};
  const job = {
    id: 'hidden-proof', chapter: 8, title: 'HIDDEN', P, tol: 0.03,
    params: HP, natives: { apply },
    routines: [{ name: 'go', params: HP }],
    tests: () => [{ name: 'three', dims: { n: 3 }, inputs: { u: [1, 2, 3] } }],
    *driver(ctx) {
      seen.read = ctx.read('A'); seen.array = ctx.array('A');
      try { ctx.load('A', [[1]]); } catch (e) { seen.load = e.message; }
      yield* ctx.call('go');
      return ctx.read('r');
    },
    check(test, mem, info) { seen.mem = Object.keys(mem).sort(); seen.result = info.result; return { ok: true, error: 0 }; },
  };
  const v = judgeJob(job, { go: [O('r = A * u')] }, { jobs: [...JOBS] });
  assert.equal(v.ok, true, v.message);
  assert.deepEqual(seen, { read: undefined, array: undefined, load: "load: 'A' is hidden, and has no entries to load", mem: ['r', 'u'], result: [2, 4, 6] });
});

test('sparse: ctx.load makes a new pattern from what it loads', () => {
  const params = [M('A', 'inout', ['n', 'n'], null, SPARSE)];
  const job = (full) => ({
    id: 'load-proof', chapter: 6, title: 'LOAD', P, tol: 0.03, params,
    routines: [{ name: 'fill', params }],
    tests: () => [{ name: 'three', dims: { n: 3 }, inputs: { A: T3 } }],
    *driver(ctx) { if (full) ctx.load('A', [[1, 1, 1], [1, 1, 1], [1, 1, 1]]); yield* ctx.call('fill'); },
    check: () => ({ ok: true, error: 0 }),
  });
  const fill = { fill: [loop('A', 'rows', ['first(A.here) = 5'])] };
  assert.equal(judgeJob(job(true), fill, { jobs: [...JOBS] }).ok, true);
  const v = judgeJob(job(false), fill, { jobs: [...JOBS] });
  assert.match(v.tests[0].message, /row 3, column 1 is not one of them/);
});

// ---------- drift (run.js) ----------
test('drift skips a column of row markers: STANDING ORDER traced with drift', () => {
  const job = jobById('standing-order');
  const run = testRun(job, job.reference, testsOf(job)[0], { jobs: JOBS, trace: true, drift: true });
  run.finish();
  assert.ok(run.verdict().ok);
  const marks = Object.values(run.state.arrays).filter((a) => a.marks).map((a) => a.name);
  assert.ok(marks.length > 0);
  const last = run.trace.records.at(-1).drift;
  for (const name of marks) { assert.equal(last[name], undefined); assert.equal(driftOf(run.state)[name], undefined); }
  assert.ok(Object.keys(last).length > 0);
});

// ---------- SPAN (ch08) ----------
test('SPAN: A hidden, k calls of apply a test, and H checked against A·Q = Q·H', () => {
  const span = jobById('span');
  const v = judgeJob(span, span.reference, { jobs: JOBS });
  assert.equal(v.ok, true, v.message);
  for (const t of v.tests) assert.ok(t.calls.apply <= testsOf(span).find((d) => d.name === t.name).dims.k, t.name);
  // H left without its entries below the diagonal
  const noBelow = span.reference.map((b) => (b.kind === 'loop' ? { ...b, orders: b.orders.filter((o) => !o.startsWith('first(H.below)')) } : b));
  const w = judgeJob(span, noBelow, { jobs: JOBS });
  assert.equal(w.ok, false);
  assert.match(w.tests[0].message, /^H against A·Q, worst at column 1\./);
  // one product too many
  const twice = span.reference.map((b) => (b.kind === 'loop' ? { ...b, orders: [b.orders[0], b.orders[1], ...b.orders.slice(1)] } : b));
  assert.match(judgeJob(span, twice, { jobs: JOBS }).tests[0].message, /at most 3 products with A \(calls of apply\) are allowed in one test, and this is number 4$/);
  // the tile it earns: m = arnoldi(A, b, Q, H), A hidden
  const tile = tilesFor(jobById('three-vectors'), {}, JOBS).routines.arnoldi;
  assert.deepEqual([tile.params.map((q) => q.name), tile.params[0].hidden, tile.returns], [['A', 'b', 'Q', 'H', 'm'], true, ['m']]);
});
