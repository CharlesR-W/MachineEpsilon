// Half-stored symmetric arrays (w2-marks §2): M('A', …, 'lower', { symmetric: true }) keeps only the lower
// half. A step that stores into a part of A across its diagonal works out, charges and writes only the kept
// entries; everything else that would need the missing half is a fault with a way out. HALF and NO ROOTS
// are judged by the game's own drivers and reproduce the cycle counts of docs/chapters/ch02.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { makeState, runSheet } from '../src/frames/lang.js';
import { M, V, loop, once } from '../src/frames/kit.js';
import { judgeJob } from '../src/frames/judge.js';
import { JOBS, jobById } from '../src/frames/jobs.js';

const P = 6;
const HALF = (name) => M(name, 'inout', ['n', 'n'], 'lower', { symmetric: true });
const params = [HALF('A'), HALF('B'), M('L', 'inout', ['n', 'n'], 'lower'), V('x', 'inout'), M('G', 'inout')];
const S3 = [[4, 0, 0], [2, 5, 0], [1, 3, 6]]; // the lower half of [[4 2 1] [2 5 3] [1 3 6]]
const fresh = () => makeState(params, { inputs: { A: S3, B: S3, L: S3, x: [1, 2, 3], G: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] } }, P, { n: 3 });
const nums = (a) => a.d.map((row) => row.map((v) => fp.toNumber(v)));
const run = (sheet) => { const st = fresh(); return { st, r: runSheet(sheet, st, { P }) }; };
const faultOf = (sheet) => { const { r } = run(sheet); assert.ok(r.error, 'expected a fault'); return { kind: r.error.kind, detail: r.error.detail }; };
const CHOLESKY = [loop('A', 'diag', ['A.here = sqrt(A.here)', 'A.below /= A.here', "A.belowRight -= A.below * A.below'"])];

// ---------- the kept half alone: worked out, charged and written ----------
test('Cholesky on a half-stored A works out the lower half alone and pays for it alone', () => {
  const { st, r } = run(CHOLESKY);
  assert.equal(r.error, null);
  assert.deepEqual(nums(st.arrays.A), [[2, 0, 0], [1, 2, 0], [0.5, 1.25, 2.04634]]); // the upper half untouched
  // per diagonal entry k (m = n−k−1 below it): sqrt 8, m divisions 4·m, m(m+1)/2 kept entries × (1 mul + 1 sub)
  assert.equal(r.cost, (8 + 8 + 3 * 2) + (8 + 4 + 1 * 2) + 8); // 44, against 48 for the whole block
});

test('a half step writes, explains and notes only the kept entries', () => {
  const st = fresh();
  const r = runSheet([loop('A', 'diag', ["A.belowRight -= A.below * A.below'"])], st, { P });
  const s = r.stops.find((t) => t.o === 0 && t.k === 0);
  assert.deepEqual(s.writes, [{ arr: 'A', part: 'belowRight', rect: { r0: 1, r1: 3, c0: 1, c1: 3 }, half: 'lower' }]);
  assert.deepEqual(Object.keys(s.explain).sort(), ['A:1:1', 'A:2:1', 'A:2:2']);
  assert.equal(r.cost, 3 * 2 + 1 * 2);
  // the same step written out in full costs the same: the sign is only shorthand
  assert.equal(runSheet([loop('A', 'diag', ["A.belowRight = A.belowRight - A.below * A.below'"])], fresh(), { P }).cost, 8);
});

test('reading another half-stored array across its diagonal is allowed in a half step', () => {
  const { st, r } = run([loop('A', 'diag', ['A.belowRight -= B.belowRight'])]);
  assert.equal(r.error, null);
  assert.equal(r.cost, 3 + 1); // three kept entries, then one
  assert.deepEqual(nums(st.arrays.A), [[4, 0, 0], [2, 0, 0], [1, 0, -6]]);
});

test('functions keep the holes and charge only the kept entries; a whole half-stored A can be stored into', () => {
  const { r } = run([loop('A', 'diag', ['A.belowRight = sqrt(abs(A.belowRight))'])]);
  assert.equal(r.error, null);
  assert.equal(r.cost, 3 * 8 + 1 * 8);
  const w = run([once('A = 2 * A')]);
  assert.equal(w.r.error, null);
  assert.equal(w.r.cost, 6);
  assert.deepEqual(nums(w.st.arrays.A), [[8, 0, 0], [4, 10, 0], [2, 6, 12]]);
});

test('a diagonal block of a half-stored array goes to a program that keeps the same half', () => {
  const sigs = { takesHalf: { params: [M('B', 'inout', ['m', 'm'], 'lower', { symmetric: true })] }, takesBlock: { params: [M('B', 'inout', ['m', 'm'])] } };
  const go = (main) => runSheet(main, fresh(), { P, own: true, program: { main, takesHalf: [], takesBlock: [] }, signatures: sigs, routines: {} });
  assert.equal(go([once('takesHalf(A)')]).error, null);
  assert.equal(go([loop('A', 'diag', ['takesHalf(A.belowRight)'])]).error, null);
  const whole = go([once('takesBlock(A)')]).error, part = go([loop('A', 'diag', ['takesBlock(A.belowRight)'])]).error;
  assert.deepEqual([whole.kind, whole.detail], ['notation', 'A keeps only its lower half (it is symmetric), so A cannot be handed to a program that wants a whole block. Only a program that keeps the lower half can take it']);
  assert.deepEqual([part.kind, part.detail], ['notation', 'A keeps only its lower half (it is symmetric), so A.belowRight cannot be handed to a program that wants a whole block. Only a program that keeps the lower half of a symmetric array can take it']);
});

// ---------- one test for each misuse ----------
const ACROSS = "A keeps only its lower half (it is symmetric), and A.belowRight reaches across its diagonal. Such a part can be read only by a step that stores into a part of A of the same size, which then works out the kept half alone, as in A.belowRight -= A.below * A.below'";
const HOLE = "This step needs entries of A across its diagonal, and A keeps only its lower half. Work out the kept half only, as in A.belowRight -= A.below * A.below'";
const MISUSES = [
  ['reading the missing half', [loop('A', 'diag', ['x.here = A.above * x.above'], 'fwd', 'butFirst')],
    "A keeps only its lower half (it is symmetric), so A.above cannot be read. A.left' holds the same numbers"],
  ['reading the missing half on the right', [loop('A', 'diag', ['x.here = A.right * x.below'], 'fwd', 'butLast')],
    "A keeps only its lower half (it is symmetric), so A.right cannot be read. A.below' holds the same numbers"],
  ['writing the missing half', [loop('A', 'diag', ['A.above = 0'])],
    'A keeps only its lower half (it is symmetric), so A.above cannot be written. Its numbers are kept in A.left, turned'],
  ["writing the missing half from its mirror", [loop('A', 'diag', ["A.right = A.below'"])],
    'A keeps only its lower half (it is symmetric), so A.right cannot be written. Its numbers are kept in A.below, turned'],
  ['reading across the diagonal into another array', [loop('A', 'diag', ['G.belowRight = A.belowRight'])], ACROSS],
  ['a whole half-stored A in a product', [once('x = A * x')],
    "A keeps only its lower half (it is symmetric), and A reaches across its diagonal. Such a part can be read only by a step that stores into a part of A of the same size, which then works out the kept half alone, as in A.belowRight -= A.below * A.below'"],
  ['the turned part, whose kept half is the missing one', [loop('A', 'diag', ["A.belowRight -= A.belowRight'"])], HOLE],
  ['a product of parts with holes', [loop('A', 'diag', ['A.belowRight = A.belowRight * A.belowRight'])], HOLE],
  ['max over a part with holes', [loop('A', 'diag', ['A.belowRight = A.belowRight + max(abs(A.belowRight))'])], HOLE],
];
for (const [what, sheet, detail] of MISUSES) {
  test(`half-stored misuse: ${what}`, () => assert.deepEqual(faultOf(sheet), { kind: 'notation', detail }));
}

test('a plain triangle (not symmetric) keeps its old rule and message', () => {
  assert.deepEqual(faultOf([loop('L', 'diag', ['x.here = L.above * x.above'], 'fwd', 'butFirst')]),
    { kind: 'notation', detail: 'L stores nothing above its diagonal, so L.above cannot be read' });
  assert.deepEqual(faultOf([loop('L', 'diag', ["L.belowRight -= L.below * L.below'"])]),
    { kind: 'notation', detail: 'L stores nothing above its diagonal, so L.belowRight cannot be read' });
  assert.deepEqual(faultOf([loop('A', 'diag', ['L.belowRight -= A.belowRight'])]),
    { kind: 'notation', detail: 'L stores nothing above its diagonal, so L.belowRight cannot be read' });
});

// ---------- the chapter jobs, on the game's drivers ----------
const judge = (job, sheet) => judgeJob(job, sheet, { jobs: [...JOBS] });
test('HALF: Cholesky makes par (5,846 cycles); LDLᵀ 5,498; the naive program reads the missing half', () => {
  const job = jobById('half');
  const ref = judge(job, job.reference);
  assert.equal(ref.ok, true, ref.message);
  assert.equal(ref.time, 5846);
  const ldl = judge(job, job.solutions['pivots kept apart'].sheet);
  assert.equal(ldl.ok, true, ldl.message);
  assert.equal(ldl.time, 5498);
  const naive = judge(job, job.solutions.naive.sheet);
  assert.equal(naive.ok, false);
  assert.match(naive.message, /A keeps only its lower half \(it is symmetric\), so A\.right cannot be read/);
});

test('NO ROOTS: LDLᵀ takes 3,076 cycles; Cholesky fails on a negative pivot', () => {
  const job = jobById('no-roots');
  const ref = judge(job, job.reference);
  assert.equal(ref.ok, true, ref.message);
  assert.equal(ref.time, 3076);
  const naive = judge(job, job.solutions.naive.sheet);
  assert.equal(naive.ok, false);
  assert.equal(naive.tests.find((t) => !t.ok).name, 'first diagonal negative');
});
