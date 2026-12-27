// Faults found by the adversarial review of src/frames/lang.js (wave 6a): each misuse ends in a plain
// FrameError, never a raw TypeError, and nothing silently works that should not. identity beside a hidden or
// sparse matrix; a tile writing a marker column it was given as `in`; half-stored arrays through wide and
// identity; blocks with no steps; private marker scratch; rotaterows on a marker column; nesting, pairs and
// until switched off by `disabled`. Re-review: inner blocks that run no step are metered; half-stored
// private scratch read across its diagonal before anything is stored in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { makeState, runSheet, IDLE } from '../src/frames/lang.js';
import { judgeJob, testRun } from '../src/frames/judge.js';
import { M, V, loop, once, repeat, until, pairs } from '../src/frames/kit.js';

const P = 6;
const num = (a) => a.d.map((row) => row.map((v) => (v === null || typeof v === 'number' ? v : fp.toNumber(v))));
const col = (a) => a.d.map((row) => (typeof row[0] === 'number' || row[0] === null ? row[0] : fp.toNumber(row[0])));
/** Run traced and untraced on fresh memory; both must give the same fault (or both none). */
function both(sheet, fresh, env = {}) {
  const out = [true, false].map((trace) => { const st = fresh(); const r = runSheet(sheet, st, { P, ...env }, { trace }); return { st, r, f: r.error ? [r.error.kind, r.error.message] : null }; });
  assert.deepEqual(out[0].f, out[1].f, 'traced and untraced runs differ');
  return out[0];
}
const faultOf = (sheet, fresh, env) => { const { f } = both(sheet, fresh, env); assert.ok(f, 'expected a fault'); return f; };

// ---------- 1. identity beside a hidden or sparse matrix ----------
const SP = [M('H', 'in', ['n', 'n'], null, { hidden: true }), M('S', 'in', ['n', 'n'], null, { sparse: true }), V('p', 'inout', ['n'], { marks: true })];
const spFresh = () => makeState(SP, { inputs: { S: [[1, 0], [0, 2]], p: [1, 0] } }, P, { n: 2 });
const HID = 'H is hidden: it cannot be used in arithmetic or copied. It can only multiply a column, as in H * u, or be handed whole to a program';
const SPARSE = 'S is kept sparse: it can multiply a column or a matrix (as in S * u or S\' * u), be handed whole to a program, or be copied whole (as in F = S). Other arithmetic needs a copy';
test('identity with a hidden or a sparse matrix: the matrix\'s own fault, either order, traced or not', () => {
  for (const [name, why] of [['H', HID], ['S', SPARSE]]) {
    for (const step of [`F = ${name} + identity`, `F = identity + ${name}`, `F = ${name} - 2 * identity`, `F = -identity - ${name}`, `F = (${name}) + identity`]) {
      assert.deepEqual(faultOf([once(step)], spFresh), ['notation', `Step 1 of block 1: ${why}`], step);
    }
  }
  // a row marker beside identity says what a marker is for
  assert.deepEqual(faultOf([loop('p', 'entries', ['F = p.here + identity'])], spFresh),
    ['notation', 'Step 1 of the loop over the entries of p, at entry 1: p.here is a row marker. It names a row for swaprows, and cannot be used in arithmetic']);
});

// ---------- 2. a tile writing a marker column it was given as `in` ----------
const tile = (params, sheet, returns = [], dims = undefined) => ({ params, returns, sheet, job: { dims } });
test('a tile that writes into a column of row markers it was given as `in` writes its own copy', () => {
  const routines = { renumber: tile([V('p', 'in', ['n'], { marks: true }), V('x', 'inout')], [loop('x', 'entries', ['p.here = here', 'swaprows(x, here, p.here)'])]) };
  const params = [V('p', 'inout', ['n'], { marks: true }), V('x', 'inout')];
  const { st, r } = both([once('renumber(p, x)')], () => makeState(params, { inputs: { p: [2, 0, 1], x: [1, 2, 3] } }, P, { n: 3 }), { routines });
  assert.equal(r.error, null);
  assert.deepEqual(col(st.arrays.p), [2, 0, 1]); // the caller's markers are as they were
});

// ---------- 3. half-stored arrays through wide and identity ----------
const HALF = [M('A', 'inout', ['n', 'n'], 'lower', { symmetric: true }), M('B', 'inout'), M('H', 'in', ['n', 'n'], null, { hidden: true })];
const S3 = [[4, 0, 0], [2, 5, 0], [1, 3, 6]];
const halfFresh = () => makeState(HALF, { inputs: { A: S3, B: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } }, P, { n: 3 });
const HOLE = 'this step needs entries of A across its diagonal, and A keeps only its lower half. Work out the kept half only, as in A.belowRight -= A.below * A.below\'';
test('a half-stored A through wide and identity: the kept half is worked out, the other half left alone', () => {
  let { st, r } = both([once('A = wide(A + A)')], halfFresh);
  assert.equal(r.error, null);
  assert.deepEqual(num(st.arrays.A), [[8, 0, 0], [4, 10, 0], [2, 6, 12]]);
  assert.equal(r.cost, 6); // the six kept entries
  ({ st, r } = both([once('A = identity - A')], halfFresh));
  assert.equal(r.error, null);
  assert.deepEqual(num(st.arrays.A), [[-3, 0, 0], [-2, -4, 0], [-1, -3, -5]]);
  assert.equal(r.cost, 3); // the diagonal
  ({ st, r } = both([once('A = wide(-(A - 2 * identity))')], halfFresh));
  assert.equal(r.error, null);
  assert.deepEqual(num(st.arrays.A), [[-2, 0, 0], [-2, -3, 0], [-1, -3, -4]]);
  // the explanations of the kept entries only
  const s = runSheet([once('A = identity - A')], halfFresh(), { P }).stops.at(-1);
  assert.deepEqual(Object.keys(s.explain).sort(), ['A:0:0', 'A:1:0', 'A:1:1', 'A:2:0', 'A:2:1', 'A:2:2']);
  assert.equal(s.explain['A:0:0'], '1 − 4.00000');
  assert.equal(s.explain['A:1:0'], '−2.00000');
});
test('a half-stored A: a product that needs the half not stored is a fault, also after identity or wide', () => {
  for (const step of ['A = (A + identity) * B', 'A = wide(A + identity) * B', 'A = B * wide(A)']) {
    assert.deepEqual(faultOf([once(step)], halfFresh), ['notation', `Step 1 of block 1: ${HOLE}`], step);
  }
  // identity beside a part reaching across the diagonal that is not what the step stores into
  assert.deepEqual(faultOf([once('B = A + identity')], halfFresh)[0], 'notation');
  // a hidden matrix times a column of A across its diagonal: apply would be handed entries A does not keep
  const apply = { params: [V('x'), V('y', 'out')], native(sub) { for (let i = 0; i < sub.arrays.x.r; i++) sub.arrays.y.d[i][0] = fp.fast.add(sub.arrays.x.d[i][0], sub.arrays.x.d[i][0], P); return 0; } };
  assert.deepEqual(faultOf([loop('A', 'diag', ['A.col = H * A.col'], 'back')], halfFresh, { operators: { apply } }),
    ['notation', `Step 1 of the loop over the diagonal of A, at diagonal entry 3: ${HOLE}`]);
});

// ---------- 4. blocks with no steps ----------
const vFresh = () => makeState([V('x', 'inout')], { inputs: { x: [1, 2] } }, P, { n: 2 });
test('a block with no steps is a fault when the sheet is read, before anything runs', () => {
  const t0 = Date.now();
  assert.deepEqual(faultOf([repeat(1000000, repeat(1000000))], vFresh), ['notation', 'Step 1 of the repeat block: this repeat has no steps. Give it a step, or take it out']);
  assert.ok(Date.now() - t0 < 2000);
  assert.deepEqual(faultOf([once('x = 2 * x'), loop('x', 'entries', [])], vFresh), ['notation', 'Block 2 (the loop over the entries of x): this loop has no steps. Give it a step, or take it out']);
  assert.deepEqual(faultOf([once()], vFresh), ['notation', 'Block 1: this block has no steps. Give it a step, or take it out']);
  assert.deepEqual(faultOf([until()], vFresh)[1], 'Block 1 (the repeat block): this repeat has no steps. Give it a step, or take it out');
  const r = runSheet([once('x = 2 * x'), repeat(3)], vFresh(), { P });
  assert.equal(r.cost, 0); // nothing ran
});

// ---------- 5. private marker scratch ----------
test('a tile whose column of row markers is private scratch: refine(A, b, x) in the short form', () => {
  const refine = tile([M('A'), V('b'), V('x', 'inout'), V('p', 'scratch', ['n'], { marks: true }), M('W', 'scratch', ['n', 'n'], 'lower', { symmetric: true })], [
    loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))', 'swaprows(x, here, p.here)']),
    loop('W', 'diag', ['W.row = A.row']),
    once('x = x + b'),
  ]);
  const params = [M('A'), V('b'), V('x', 'inout')];
  const { st, r } = both([once('refine(A, b, x)')], () => makeState(params, { inputs: { A: [[1, 2], [4, 3]], b: [1, 1], x: [1, 2] } }, P, { n: 2 }), { routines: { refine } });
  assert.equal(r.error, null);
  assert.deepEqual(col(st.arrays.x), [3, 2]); // row 2 has the 4: x swapped, then b added
  // W (half-stored scratch) kept its rule: W.row across the diagonal stored the kept half alone, no fault
  // a marker scratch starts with no markers: reading one first is the usual fault
  const peek = tile([M('A'), V('p', 'scratch', ['n'], { marks: true })], [loop('A', 'diag', ['swaprows(A, here, p.here)'])]);
  assert.deepEqual(faultOf([once('peek(A)')], () => makeState(params, { inputs: { A: [[1, 2], [4, 3]] } }, P, { n: 2 }), { routines: { peek } }),
    ['notation', 'Step 1 of block 1: inside peek (step 1 of the loop over the diagonal of A, at diagonal entry 1): p.here holds no row marker yet. Store one first, as in p.here = argmax(abs(A.hereDown))']);
});

// ---------- 6. rotaterows on a column of row markers ----------
test('rotaterows and rotatecols refuse a column of row markers; swaprows takes it', () => {
  const params = [M('A', 'inout'), V('p', 'inout', ['n'], { marks: true }), V('x', 'inout')];
  const fresh = () => makeState(params, { inputs: { A: [[1, 2], [3, 4]], p: [1, 0], x: [1, 2] } }, P, { n: 2 });
  assert.deepEqual(faultOf([once('rotaterows(p, 1, 2, 0.6, 0.8)')], fresh)[0], 'notation');
  assert.deepEqual(faultOf([loop('A', 'diag', ['rotaterows(A, x, p, here, next, 0.6, 0.8)'], 'fwd', 'butLast')], fresh),
    ['notation', 'Step 1 of the loop over the diagonal of A, at diagonal entry 1: p holds row markers, so its rows cannot be rotated. Exchange them with swaprows']);
  assert.deepEqual(faultOf([loop('A', 'diag', ['rotatecols(p, here, next, 0.6, 0.8)'], 'fwd', 'butLast')], fresh)[1],
    'Step 1 of the loop over the diagonal of A, at diagonal entry 1: p holds row markers, so its columns cannot be rotated');
  const { st, r } = both([loop('A', 'diag', ['swaprows(p, x, here, next)'], 'fwd', 'butLast')], fresh);
  assert.equal(r.error, null);
  assert.deepEqual(col(st.arrays.p), [0, 1]);
});

// ---------- 7. disabled nesting, pairs and until ----------
test('disabled nesting, pairs and until fault at the block, also inside a tile the job calls', () => {
  const params = [M('A', 'inout'), V('x', 'inout'), V('y', 'inout', ['m'])];
  const fresh = () => makeState(params, { inputs: { A: [[1, 2], [3, 4]], x: [1, 2], y: [1, 1, 1] } }, P, { n: 2, m: 3 });
  const NEST = [loop('x', 'entries', ['t = x.here', loop('y', 'entries', ['y.here = y.here + t'])])];
  const PAIRS = [pairs('A', ['A.cross = A.cross + 1'])];
  const UNTIL = [until('x = x / 2', 'stop if max(abs(x)) < 1')];
  for (const [sheet, key] of [[NEST, 'nesting'], [PAIRS, 'pairs'], [UNTIL, 'until']]) assert.equal(both(sheet, fresh).r.error, null, key);
  assert.deepEqual(faultOf(NEST, fresh, { disabled: ['nesting'] }),
    ['disabled', 'Step 2 of the loop over the entries of x, at entry 1: a block inside a block is switched off in this job']);
  assert.deepEqual(faultOf(PAIRS, fresh, { disabled: ['pairs'] }),
    ['disabled', 'Block 1 (the loop over the pairs of rows of A): a loop over pairs is switched off in this job']);
  assert.deepEqual(faultOf([once('x = 2 * x'), ...UNTIL], fresh, { disabled: ['until'] }),
    ['disabled', 'Block 2 (the repeat block), on pass 1: a repeat until is switched off in this job']);
  // a repeat with a count is not a repeat until
  assert.equal(both([repeat(2, 'x = x / 2')], fresh, { disabled: ['until'] }).r.error, null);
  // inside a tile, as for a switched-off sign: the running job's disabled holds
  const routines = { halve: tile([V('x', 'inout')], UNTIL) };
  assert.deepEqual(faultOf([once('halve(x)')], fresh, { routines, disabled: ['until'] }),
    ['disabled', 'Step 1 of block 1: inside halve (block 1 (the repeat block), on pass 1): a repeat until is switched off in this job']);
});

// ---------- 8. inner blocks that run no step (re-review) ----------
/** A job with one test and no driver; stepsPerTest null: no step cap. */
const idleJob = (stepsPerTest) => ({ id: 'idle-proof', chapter: 0, title: 'IDLE', P: 7, params: [V('b', 'inout')],
  limits: stepsPerTest === null ? {} : { stepsPerTest }, tests: () => [{ name: 'one', dims: { n: 2 }, inputs: { b: [1, 2] } }] });
const ZERO = (inner) => ({ main: [repeat(1000000, ...Array.from({ length: inner }, () => repeat(0, 'b = 0')))] });
test('a repeat of inner blocks that run no step meets the step cap at once, and can be stopped without one', () => {
  for (const [inner, cap] of [[1, 100], [100, 1000]]) {
    const job = idleJob(cap), t0 = Date.now(), v = judgeJob(job, ZERO(inner), { jobs: [job] }).tests[0];
    assert.deepEqual([v.broken, v.message, v.steps], ['step-cap', `Over the limit of ${cap} steps for one test`, 1]); // the one step is the run of main
    assert.ok(Date.now() - t0 < 1000, `${inner} inner: ${Date.now() - t0} ms`);
  }
  // no step cap: a slice of 10 ms ends near 10 ms, and the run can be cancelled
  const job = idleJob(null), run = testRun(job, ZERO(100), job.tests()[0]), t0 = performance.now();
  assert.equal(run.advance({ ms: 10 }), 'paused');
  assert.ok(performance.now() - t0 < 200, `slice took ${performance.now() - t0} ms`);
  assert.ok(run.meter.idle > 0 && run.steps === 1);
  assert.equal(run.cancel(), 'cancelled');
});
test('a repeat of 0 inside a block stays legal and free: no cycle, no step, and stepping skips it', () => {
  const r = runSheet([repeat(3, repeat(0, 'x = 2 * x'), 'x = x + x')], vFresh(), { P });
  assert.equal(r.error, null);
  assert.equal(r.cost, 6); // the three passes' x + x, two entries each
  // a yield for it, but not a step: advance() stops at the next real step; it counts against the cap
  const prog = { main: [repeat(2, repeat(0, 'b = 0'), 'b = 2 * b')] }, step = (cap) => {
    const job = idleJob(cap), run = testRun(job, prog, job.tests()[0]), seen = [];
    while (run.running) { run.advance(); seen.push([run.steps, run.stops, run.meter.idle]); }
    return [run.status, run.fault && run.fault.kind, seen];
  };
  // steps: the run of main, then b = 2 * b twice; and the two empty repeats: 5 in all against the cap
  assert.deepEqual(step(5), ['done', null, [[2, 1, 1], [3, 2, 2], [3, 2, 2]]]);
  assert.deepEqual(step(4), ['fault', 'step-cap', [[2, 1, 1], [3, 2, 2]]]); // after the step that is one too many
  assert.equal(IDLE, -2);
});

// ---------- 9. half-stored private scratch read before it is set (re-review) ----------
test('a tile\'s half-stored scratch W read across its diagonal before anything is stored: the usual unset fault', () => {
  const W = M('W', 'scratch', ['n', 'n'], 'lower', { symmetric: true });
  const run = (sheet, n = 2) => {
    const routines = { f: tile([M('B', 'inout'), W], sheet) };
    const B = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i + j + 1));
    return both([once('f(B)')], () => makeState([M('B', 'inout')], { inputs: { B } }, P, { n }), { routines });
  };
  const UNSET = 'Step 1 of block 1: inside f (step 1 of block 1): nothing has been stored in W yet';
  for (const s of ['W = identity - W', 'W = wide(W + W)', 'W -= W', 'W = W\'']) {
    assert.deepEqual(run([once(s, 'first(B) = first(W)')]).f, ['notation', UNSET], s);
  }
  // stored whole first, the same steps work
  for (const s of ['W = identity - W', 'W = wide(W + W)']) {
    const { st, r } = run([once('W = identity', s, 'first(B) = first(W)')]);
    assert.equal(r.error, null, s);
    assert.equal(num(st.arrays.B)[0][0], s.startsWith('W = identity') ? 0 : 2, s);
  }
  // partly stored: the kept entries with nothing in them are named, never the half that is not stored
  assert.deepEqual(run([loop('W', 'diag', ['W.here = 1']), once('W = identity - W')], 3).f,
    ['notation', 'Step 1 of block 1: inside f (step 1 of block 2): W has nothing stored yet at row 2, column 1; row 3, column 1 and row 3, column 2']);
});
