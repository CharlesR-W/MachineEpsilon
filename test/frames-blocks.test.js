// Blocks (engine/blocks): one level of blocks inside blocks, the loop over pairs of rows, repeat until, and
// the loop-cut rule (a loop over the rows or columns of a square A cuts a square X the way it runs; along the
// diagonal, X.row and X.col). Each misuse has its own test, checking the fault's kind and message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { runSheet, sheetSize, cutBy, MAX_PASSES } from '../src/frames/lang.js';
import { JOBS } from '../src/frames/jobs.js';
import { offeredOf, checkOffered } from '../src/frames/tiles.js';
import { judgeJob } from '../src/frames/judge.js';
import { loop, once, repeat, until, pairs } from '../src/frames/kit.js';

const P = 6;
const R = (x) => fp.fromValue(x, P);
const N = (x) => fp.toNumber(x);
const vec = (name, xs, dim = 'n') => ({ name, kind: 'vec', r: xs.length, c: 1, dims: [dim], mask: null, d: xs.map((x) => [R(x)]) });
const mat = (name, rows, dims = ['n', 'n']) => ({ name, kind: 'mat', r: rows.length, c: rows[0].length, dims, mask: null, d: rows.map((row) => row.map((x) => R(x))) });
const state = (...arrays) => ({ arrays: Object.fromEntries(arrays.map((a) => [a.name, a])), scal: {}, marks: {} });
const vals = (a) => a.d.map((row) => row.map(N));
const A3 = () => mat('A', [[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
const X3 = () => mat('X', [[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
const run = (sheet, st, opts = {}) => runSheet(sheet, st, { P }, opts);
/** The fault of a run: its kind and message (the run must fault). */
const faultOf = (sheet, st) => { const r = run(sheet, st, { trace: false }); assert.ok(r.error, 'the run should fault'); return [r.error.kind, r.error.message]; };
const byId = (id) => JOBS.find((j) => j.id === id);
const brief = (found) => found.map(({ block, step, inner, what, kind, message }) => ({ block, step, ...(inner === undefined ? {} : { inner }), what, kind, message }));

// ---------- kit ----------
test('kit: until is a repeat with no count; pairs is a loop over pairs over every pair', () => {
  assert.deepEqual(until('stop if s = 1', 's = 1'), { kind: 'repeat', times: null, orders: ['stop if s = 1', 's = 1'] });
  assert.deepEqual(pairs('A', ['s = A.cross'], 'back'), { kind: 'loop', of: 'A', how: 'pairs', dir: 'back', range: 'all', orders: ['s = A.cross'] });
});

// ---------- blocks inside blocks ----------
test('a loop inside a loop: each array is cut by its own loop, and stop if ends the inner loop only', () => {
  // TAKINGS's carry, on 5 readings: w ends as (1, 0, 4) + ... : the binary sum 5 = 1 + 4
  const st = state(vec('v', [1, 1, 1, 1, 1]), vec('w', [0, 0, 0], 'l'));
  const r = run([loop('v', 'rows', ['t = v.here', loop('w', 'rows', ['old = w.here', 'w.here = t', 'stop if old = 0', 't = old + t', 'w.here = 0'])])], st);
  assert.equal(r.error, null);
  assert.deepEqual(vals(st.arrays.w), [[1], [0], [4]]);
  // the records of the inner loop's steps keep the outer place and add inner: { o, k, pass }
  const inner = r.stops.filter((s) => s.inner && s.inner.o >= 0);
  assert.deepEqual(inner.slice(0, 3).map(({ b, o, k, inner: n }) => ({ b, o, k, inner: n })), [
    { b: 0, o: 1, k: 0, inner: { o: 0, k: 0, pass: 0 } },
    { b: 0, o: 1, k: 0, inner: { o: 1, k: 0, pass: 0 } },
    { b: 0, o: 1, k: 0, inner: { o: 2, k: 0, pass: 0 } },
  ]);
  assert.ok(r.stops.some((s) => s.inner && s.inner.o === -1), 'arriving in the inner block is a record with o -1');
});

test('a fault inside the inner block names both places', () => {
  const st = state(vec('v', [1, 2]), vec('w', [1, 2, 3], 'l'));
  const r = run([loop('v', 'rows', ['t = v.here', loop('w', 'rows', ['s = 1', 'w.here = t / (w.here - 3)'])])], st, { trace: false });
  assert.equal(r.error.kind, 'arithmetic');
  assert.equal(r.error.message, 'Step 2 of the loop over the entries of w, at entry 3, inside the loop over the entries of v, at entry 1: division by zero: (w.here - 3) is 0');
  assert.deepEqual(r.error.top, { routine: 'main', b: 0, o: 1, k: 0, pos: 0, pass: 0, inner: { o: 1, k: 2, pass: 2 } });
});

test('a repeat inside a loop, and a loop inside a repeat', () => {
  const st = state(vec('v', [1, 2, 3]));
  assert.equal(run([loop('v', 'rows', [repeat(3, 'v.here = 2 * v.here')])], st, { trace: false }).error, null);
  assert.deepEqual(vals(st.arrays.v), [[8], [16], [24]]);
  assert.equal(run([repeat(2, loop('v', 'rows', ['v.here = v.here + 1']))], st, { trace: false }).error, null);
  assert.deepEqual(vals(st.arrays.v), [[10], [18], [26]]);
});

test('sheetSize counts a block inside a block as one step more for its header', () => {
  assert.equal(sheetSize([loop('v', 'rows', ['t = v.here', loop('w', 'rows', ['a = 1', 'b = 2'])]), once('s = 0')]), 1 + 1 + 1 + 2 + 1);
});

test('nesting fault: the inner loop runs over the dimension the outer one already runs over', () => {
  assert.deepEqual(faultOf([loop('A', 'rows', [loop('v', 'rows', ['v.here = 1'])])], state(A3(), vec('v', [1, 2, 3]))), ['notation',
    'The loop over the entries of v, inside the loop over the rows of A, at row 1: the outer loop already runs over the rows of A (n), so a loop inside it cannot run over n again: loop over an array with a different dimension, or use a loop over pairs']);
  assert.deepEqual(faultOf([pairs('A', [loop('X', 'rows', ['s = 1'])])], state(A3(), X3())), ['notation',
    'The loop over the rows of X, inside the loop over the pairs of rows of A, at rows 1 and 2: the outer loop already runs over the pairs of rows of A (n), so a loop inside it cannot run over n again: loop over an array with a different dimension']);
});

test('nesting fault: three deep', () => {
  const st = state(vec('v', [1, 2]), vec('w', [1], 'l'), vec('u', [1], 'm'));
  assert.deepEqual(faultOf([loop('v', 'rows', [loop('w', 'rows', [loop('u', 'rows', ['u.here = 1'])])])], st),
    ['notation', 'Step 1 of the loop over the entries of v: blocks go one inside another, not three deep']);
});

test('nesting fault: steps outside a loop cannot hold a block', () => {
  assert.deepEqual(faultOf([once('s = 1', loop('v', 'rows', ['v.here = 1']))], state(vec('v', [1, 2]))),
    ['notation', 'Step 2 of block 1: only a loop or a repeat can hold another block, and these are steps outside a loop']);
});

test('nesting fault: steps outside a loop cannot go inside a block', () => {
  assert.deepEqual(faultOf([loop('v', 'rows', [once('s = 1')])], state(vec('v', [1, 2]))),
    ['notation', 'Step 1 of the loop over the entries of v: only a loop or a repeat can go inside a block']);
});

test('nesting fault: two loops cut one array in ways that do not meet', () => {
  const st = state(A3(), mat('X', [[1, 2], [3, 4], [5, 6]], ['n', 'l']), vec('w', [1, 2], 'l'));
  assert.deepEqual(faultOf([pairs('A', [loop('w', 'rows', ['s = X.here'])])], st), ['notation',
    'Step 1 of the loop over the entries of w, at entry 1, inside the loop over the pairs of rows of A, at rows 1 and 2: both loops cut X, the outer one by pairs of rows and the inner one by columns, so X has no parts here. Use X whole']);
});

test('two loops that cut a matrix by rows and by columns cut it both ways: X.here is the entry where they meet', () => {
  const st = state(A3(), mat('X', [[0, 0], [0, 0], [0, 0]], ['n', 'l']), vec('w', [10, 20], 'l'));
  assert.equal(run([loop('A', 'rows', [loop('w', 'rows', ['X.here = first(A.here) + w.here'])])], st, { trace: false }).error, null);
  assert.deepEqual(vals(st.arrays.X), [[11, 21], [14, 24], [17, 27]]);
  assert.deepEqual(faultOf([loop('A', 'rows', [loop('w', 'rows', ['X.here = A.here'])])], st), ['notation',
    'Step 1 of the loop over the entries of w, at entry 1, inside the loop over the rows of A, at row 1: X.here is a number, and the right side is a row of 3, because the two loops cut X both ways, the rows by one and the columns by the other: X.here is the single entry where they meet']);
});

// ---------- the loop over pairs ----------
test('a loop over pairs visits (i, j), i < j, in order (back: the reverse), with here, there and cross', () => {
  const seen = (dir) => run([pairs('A', ['s = A.cross'], dir)], state(A3())).stops.filter((s) => s.o === 0).map((s) => [s.k, s.k2]);
  assert.deepEqual(seen('fwd'), [[0, 1], [0, 2], [1, 2]]);
  assert.deepEqual(seen('back'), [[1, 2], [0, 2], [0, 1]]);
  const st = state(A3(), vec('v', [1, 2, 3]));
  assert.equal(run([once('s = 0', 'd = 0', 'p = 0'), pairs('A', ['s += A.cross', 'd += A.here - A.there', 'p += v.here * v.there'])], st, { trace: false }).error, null);
  assert.equal(N(st.scal.s), 2 + 3 + 6);
  assert.equal(N(st.scal.d), (1 - 5) + (1 - 9) + (5 - 9));
  assert.equal(N(st.scal.p), 1 * 2 + 1 * 3 + 2 * 3);
});

test('a loop over pairs: rotaterows and rotatecols take here and there', () => {
  const st = state(mat('A', [[2, 1], [1, 2]]));
  // c = s = 1/sqrt(2) diagonalises [[2, 1], [1, 2]]: eigenvalues 3 and 1
  assert.equal(run([once('c = sqrt(0.5)', 's = 0 - c'), pairs('A', ['rotaterows(A, here, there, c, s)', 'rotatecols(A, here, there, c, s)'])], st, { trace: false }).error, null);
  const d = vals(st.arrays.A);
  assert.deepEqual([d[0][1], d[1][0]].map((x) => Math.abs(x) < 1e-5), [true, true]);
  assert.deepEqual([d[0][0], d[1][1]].map((x) => Math.round(x)).sort(), [1, 3]);
});

test('pairs fault: the matrix is not square', () => {
  assert.deepEqual(faultOf([pairs('B', ['s = B.cross'])], state(mat('B', [[1, 2, 3], [4, 5, 6]], ['m', 'n']))),
    ['notation', 'Block 1 (the loop over the pairs of rows of B): a loop over pairs runs over a square matrix, and B is 2 × 3']);
});

test('pairs fault: a range', () => {
  assert.deepEqual(faultOf([loop('A', 'pairs', ['s = A.cross'], 'fwd', 'butLast')], state(A3())),
    ['notation', 'Block 1 (the loop over the pairs of rows of A): a loop over pairs runs over every pair, so it cannot skip its first or last position']);
});

test('pairs fault: next in a loop over pairs', () => {
  assert.deepEqual(faultOf([pairs('A', ['rotaterows(A, here, next, 1, 0)'])], state(A3())),
    ['notation', 'Step 1 of the loop over the pairs of rows of A, at rows 1 and 2: "next" has no meaning in a loop over pairs: its two rows are here and there']);
});

test('pairs fault: there outside a loop over pairs', () => {
  assert.deepEqual(faultOf([loop('A', 'rows', ['rotaterows(A, here, there, 1, 0)'])], state(A3())),
    ['notation', 'Step 1 of the loop over the rows of A, at row 1: "there" is the second row of a loop over pairs, and exists only inside one']);
});

test('there is a reserved word', () => {
  assert.deepEqual(faultOf([once('there = 1')], state()), ['notation', 'Step 1 of block 1: there is a word of the language and cannot be a variable']);
});

// ---------- repeat until ----------
test('repeat until runs until its stop if holds, past the old 1000-pass clamp', () => {
  const st = state();
  assert.equal(run([once('s = 0'), until('stop if s >= 1500', 's += 1')], st, { trace: false }).error, null);
  assert.equal(N(st.scal.s), 1500);
  const st2 = state();
  assert.equal(run([once('s = 0'), repeat(2000, 's += 1')], st2, { trace: false }).error, null);
  assert.equal(N(st2.scal.s), 2000);
});

test('until fault: no count and no stop if', () => {
  assert.deepEqual(faultOf([until('s = 1')], state()), ['notation', 'Block 1 (the repeat block): this repeat has no count and no stop if, so it would never end']);
  // a stop if inside a block inside it does not count: it ends that block only
  assert.deepEqual(faultOf([until(loop('v', 'rows', ['stop if v.here = 1']))], state(vec('v', [1]))), ['notation', 'Block 1 (the repeat block): this repeat has no count and no stop if, so it would never end']);
});

test('repeat fault: a count that is not a whole number from 0 to 1000000', () => {
  assert.deepEqual(faultOf([repeat(2.5, 's = 1')], state()), ['notation', 'Block 1 (the repeat block): a repeat runs a whole number of times, from 0 to 1000000, and this one says 2.5']);
  assert.deepEqual(faultOf([repeat(MAX_PASSES + 1, 's = 1')], state()), ['notation', 'Block 1 (the repeat block): a repeat runs a whole number of times, from 0 to 1000000, and this one says 1000001']);
  assert.equal(run([repeat(MAX_PASSES, 'stop if 1 = 1')], state(), { trace: false }).error, null);
});

test('runaway: a repeat until that never stops ends after 1000000 passes', () => {
  assert.deepEqual(faultOf([once('s = 0'), until('stop if s = 1')], state()), ['runaway', 'Block 2 (the repeat block), on pass 1000000: this repeat has run 1000000 times without stopping']);
});

// ---------- the cut rule ----------
test('cutBy: over rows, rows first; over columns, columns first; a square beside a non-square loop both ways', () => {
  const s = new Set(['n']);
  assert.equal(cutBy('rows', s, 'mat', 'n', 'n', false, true), 'rows');
  assert.equal(cutBy('cols', s, 'mat', 'n', 'n', false, true), 'cols');
  assert.equal(cutBy('rows', s, 'mat', 'm', 'n', false, true), 'cols');
  assert.equal(cutBy('cols', s, 'mat', 'n', 'm', false, true), 'rows');
  assert.equal(cutBy('diag', s, 'mat', 'n', 'n', false, true), 'both');
  assert.equal(cutBy('cols', new Set(['k']), 'mat', 'k', 'k', false, false), 'both'); // H beside Q (n × k)
  assert.equal(cutBy('rows', s, 'mat', 'n', 'n', true, true), 'rows'); // A itself
  assert.equal(cutBy('pairs', s, 'mat', 'n', 'n', false, true), 'pairs');
  assert.equal(cutBy('pairs', s, 'mat', 'n', 'm', false, true), 'pairRows');
  assert.equal(cutBy('pairs', s, 'vec', 'n', null, false, true), 'pairVec');
});

test('a loop over the rows of a square A cuts a square X by rows; over the columns, by columns', () => {
  const st = state(A3(), X3());
  assert.equal(run([loop('A', 'rows', ['X.here = A.here'])], st, { trace: false }).error, null);
  assert.deepEqual(vals(st.arrays.X), vals(st.arrays.A));
  const st2 = state(A3(), X3(), vec('v', [1, 2, 3]));
  assert.equal(run([loop('A', 'cols', ['X.here = v'])], st2, { trace: false }).error, null);
  assert.deepEqual(vals(st2.arrays.X), [[1, 1, 1], [2, 2, 2], [3, 3, 3]]);
});

test('beside a loop over the columns of Q (n × k), a k × k H is still cut both ways (Arnoldi: H.hereUp)', () => {
  const st = state(mat('Q', [[1, 0], [0, 1], [0, 0]], ['n', 'k']), mat('H', [[0, 0], [0, 0]], ['k', 'k']), vec('w', [3, 4, 5]));
  assert.equal(run([loop('Q', 'cols', ["H.hereUp = Q.hereLeft' * w"])], st, { trace: false }).error, null);
  assert.deepEqual(vals(st.arrays.H), [[3, 3], [0, 4]]);
});

test('along the diagonal, X.row and X.col are the whole current row and column', () => {
  const st = state(A3(), X3(), vec('v', [1, 2, 3]));
  assert.equal(run([loop('A', 'diag', ["X.row = v'"])], st, { trace: false }).error, null);
  assert.deepEqual(vals(st.arrays.X), [[1, 2, 3], [1, 2, 3], [1, 2, 3]]);
  assert.equal(run([loop('A', 'diag', ['X.col = v'])], st, { trace: false }).error, null);
  assert.deepEqual(vals(st.arrays.X), [[1, 1, 1], [2, 2, 2], [3, 3, 3]]);
  assert.equal(run([once('s = 0'), loop('A', 'diag', ['s += A.row * A.col'])], st, { trace: false }).error, null);
  assert.equal(N(st.scal.s), 30 + 81 + 150); // the trace of A·A
});

test('shape hint: cut both ways along the diagonal', () => {
  assert.deepEqual(faultOf([loop('A', 'diag', ['X.here = v'])], state(A3(), X3(), vec('v', [1, 2, 3]))), ['notation',
    'Step 1 of the loop over the diagonal of A, at diagonal entry 1: X.here is a number, and the right side is a column of 3, because the loop over the diagonal of A cuts X along both its dimensions (both are n): X.row is its whole current row, X.col its whole current column']);
});

test('shape hint: cut by rows', () => {
  assert.deepEqual(faultOf([loop('A', 'rows', ['X.here = v'])], state(A3(), X3(), vec('v', [1, 2, 3]))), ['notation',
    'Step 1 of the loop over the rows of A, at row 1: X.here is a row of 3, and the right side is a column of 3, because the loop over the rows of A cuts X by rows (its rows are n): X.here is its current row']);
});

test('shape hint: cut by columns', () => {
  assert.deepEqual(faultOf([loop('A', 'cols', ["X.here = v'"])], state(A3(), X3(), vec('v', [1, 2, 3]))), ['notation',
    'Step 1 of the loop over the columns of A, at column 1: X.here is a column of 3, and the right side is a row of 3, because the loop over the columns of A cuts X by columns (its columns are n): X.here is its current column']);
});

// ---------- the palette ----------
test('offeredOf: nesting only when the job offers it, pairs for a square matrix, until among the kinds', () => {
  assert.equal(offeredOf(byId('takings'), JOBS).loops.nesting, true);
  assert.equal(offeredOf(byId('dot'), JOBS).loops.nesting, undefined);
  assert.equal(offeredOf({ ...byId('takings'), disabled: ['nesting'] }, JOBS).loops.nesting, undefined);
  assert.deepEqual(offeredOf(byId('spectrum'), JOBS).loops.over.at(-1), { of: 'A', how: 'pairs' });
  assert.ok(offeredOf(byId('root'), JOBS).loops.kinds.includes('until'));
  assert.ok(!offeredOf({ ...byId('root'), disabled: ['until'] }, JOBS).loops.kinds.includes('until'));
  assert.ok(offeredOf({ ...byId('dot'), loops: ['once', 'until'] }, JOBS).funcs.includes('stop if'));
});

test('checkOffered: a block inside a block, not offered and switched off', () => {
  const tk = byId('takings');
  assert.deepEqual(brief(checkOffered({ ...tk, nesting: false }, tk.reference, JOBS)), [
    { block: 1, step: 1, what: 'nesting', kind: 'loop', message: 'Step 2 of the loop over the entries of v is a block inside a block, which this job does not offer.' }]);
  assert.deepEqual(brief(checkOffered({ ...tk, disabled: ['nesting'] }, tk.reference, JOBS)), [
    { block: 1, step: 1, what: 'nesting', kind: 'disabled', message: 'Step 2 of the loop over the entries of v is a block inside a block, which is switched off in this job.' }]);
});

test('checkOffered: a step inside the inner block is placed in both blocks', () => {
  assert.deepEqual(brief(checkOffered(byId('takings'), [loop('v', 'rows', ['t = v.here', loop('w', 'rows', ['w.here = t', 'q = norm(w)'])])], JOBS)), [
    { block: 0, step: 1, inner: 1, what: 'norm', kind: 'tile', message: 'Step 2 of the loop over the entries of w, inside the loop over the entries of v uses the tile norm, which this job does not offer.' }]);
});

test('checkOffered: a repeat until and a loop over pairs, not offered', () => {
  assert.deepEqual(brief(checkOffered(byId('takings'), [until('stop if s = 1', 's = 1')], JOBS)), [
    { block: 0, step: null, what: 'until', kind: 'loop', message: 'Block 1 is a repeat until, which this job does not offer.' }]);
  const sp = byId('spectrum');
  assert.deepEqual(brief(checkOffered({ ...sp, loops: sp.loops.filter((x) => x !== 'pairs') }, sp.reference, JOBS)), [
    { block: 0, step: 0, what: 'pairs A', kind: 'loop', message: 'Step 1 of the repeat is a loop over the pairs of rows of A, which this job does not offer.' }]);
});

// ---------- judging ----------
test('judge: a fault inside the inner block carries where.inner', () => {
  const tk = byId('takings');
  const v = judgeJob(tk, [loop('v', 'rows', ['t = v.here', loop('w', 'rows', ['w.here = t / 0'])])], { jobs: JOBS });
  const f = v.tests.find((t) => t.fault)?.fault;
  assert.ok(f, 'a test faults');
  assert.deepEqual(f.where, { routine: 'main', block: 0, step: 1, position: 0, inner: { step: 0, position: 0 } });
});
