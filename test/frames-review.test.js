// Faults found by the adversarial review of src/frames/lang.js (wave 6a): each misuse ends in a plain
// FrameError, never a raw TypeError, and nothing silently works that should not. identity beside a hidden or
// sparse matrix; a tile writing a marker column it was given as `in`; half-stored arrays through wide and
// identity; blocks with no steps; private marker scratch; rotaterows on a marker column; nesting, pairs and
// until switched off by `disabled`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { makeState, runSheet } from '../src/frames/lang.js';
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
const SPARSE = 'S is kept sparse: it can multiply a column or a block (as in S * u or S\' * u), be handed whole to a program, or be copied whole (as in F = S). Other arithmetic needs a copy';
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
