// Columns of row markers (w2-marks §1): a vector declared { marks: true } keeps, in each entry, a row
// counted from 0 (or none yet). p.here = argmax(…) keeps the row, swaprows(x, here, p.here) uses it again;
// markers are never numbers. The judge's ctx.read / ctx.load and the checker's memory give plain ints
// (−1 for none). STANDING ORDER is the chapter job, earning two tiles, lufactor and lusolve.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { makeState, runSheet, markIn } from '../src/frames/lang.js';
import { M, V, loop, once } from '../src/frames/kit.js';
import { judgeJob, memOf } from '../src/frames/judge.js';
import { JOBS, jobById, tileOf, earnerOf, dependsOn } from '../src/frames/jobs.js';
import { registry, tilesFor, tilesEarned } from '../src/frames/tiles.js';

const P = 6;
const params = [M('A', 'inout'), V('p', 'inout', ['n'], { marks: true }), V('x', 'inout')];
const A3 = [[1, 2, 0], [4, 1, 1], [2, 0, 5]];
const fresh = (p) => makeState(params, { inputs: { A: A3, x: [1, 2, 3], ...(p ? { p } : {}) } }, P, { n: 3 });
const col = (a) => a.d.map((row) => fp.toNumber(row[0]));
const PIVOT = ['p.here = argmax(abs(A.hereDown))', 'swaprows(A, here, p.here)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right'];
/** The fault of a sheet run on fresh memory: { kind, detail }. */
const faultOf = (sheet, p) => { const r = runSheet(sheet, fresh(p), { P }); assert.ok(r.error, 'expected a fault'); return { kind: r.error.kind, detail: r.error.detail }; };

// ---------- the notation ----------
test('p.here = argmax(…) keeps the row; the entries are plain ints, and storing a marker is free', () => {
  const st = fresh();
  assert.deepEqual(st.arrays.p.d, [[null], [null], [null]]); // no marker yet
  const r = runSheet([loop('A', 'diag', PIVOT)], st, { P });
  assert.equal(r.error, null);
  assert.deepEqual(st.arrays.p.d, [[1], [1], [2]]); // rows from 0: row 2 has the 4, then row 2 again (1.75)
  // the trace: the cell holds an int (a Real is an object), the explanation and note name the row from 1
  const s = r.stops.find((t) => t.o === 0 && t.k === 0);
  assert.deepEqual(s.writes, [{ arr: 'p', part: 'here', rect: { r0: 0, r1: 1, c0: 0, c1: 1 } }]);
  assert.equal(s.explain['p:0:0'], 'row 2');
  assert.match(s.note, /^p\.here marks row 2 \(largest of /);
  assert.deepEqual(s.shape, { t: 'mark', r: 1, c: 1 });
  assert.equal(s.arrays.p.d[0][0], 1);
  // argmax keeps its cost (2 + 1 compares), the store itself is free
  const cost = runSheet([loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))'])], fresh(), { P }).cost;
  assert.equal(cost, 2 + 1 + 0);
});

test('a marker goes into a name and back, here and next are markers, first(p.below) and loop p work', () => {
  const st = fresh();
  const r = runSheet([
    loop('A', 'diag', ['i = argmax(abs(A.hereDown))', 'p.here = i', 'j = p.here', 'swaprows(A, here, j)']),
    loop('p', 'entries', ['swaprows(x, here, p.here)']),
  ], st, { P });
  assert.equal(r.error, null);
  assert.deepEqual(st.arrays.p.d, [[1], [1], [2]]);
  assert.deepEqual(col(st.arrays.x), [2, 1, 3]); // the same exchanges made on x: (1 2), then (2 2), (3 3)
  // here and next are markers; first(p.below) is the next entry's marker
  const st2 = fresh();
  const r2 = runSheet([
    loop('A', 'diag', ['p.here = next'], 'fwd', 'butLast'),
    loop('A', 'diag', ['p.here = here'], 'fwd', 'butFirst'),
    loop('p', 'entries', ['swaprows(x, p.here, first(p.below))'], 'fwd', 'butLast'),
  ], st2, { P });
  assert.equal(r2.error, null);
  assert.deepEqual(st2.arrays.p.d, [[1], [1], [2]]); // next at entry 1, then here from entry 2 on
  assert.deepEqual(col(st2.arrays.x), [1, 3, 2]); // swaprows(x, 1, 1), then swaprows(x, 1, 2)
});

// ---------- one test for each misuse ----------
const MISUSES = [
  ['arithmetic on a marker', [loop('A', 'diag', ['p.here = here', 'y = p.here + 1'])],
    'p.here is a row marker. It names a row for swaprows, and cannot be used in arithmetic'],
  ['a compound sign on a marker', [loop('p', 'entries', ['p.here = here', 'p.here += 1'])],
    'p.here is a row marker. It names a row for swaprows, and cannot be used in arithmetic'],
  ['a comparison with a marker', [loop('A', 'diag', ['p.here = here', 'stop if p.here > 0'])],
    'p.here is a row marker. It names a row for swaprows, and cannot be compared'],
  ['a number into a marker column', [loop('A', 'diag', ['p.here = 2'])],
    'p holds row markers, and the right side is a number. A row marker comes from argmax, from here or next, or from another marker'],
  ['a marker into a number column', [loop('A', 'diag', ['p.here = here', 'x.here = p.here'])],
    'x holds numbers, and p.here is a row marker. Only a name or a column of row markers can keep a row marker'],
  ['a named marker into a number column', [loop('A', 'diag', ['i = argmax(abs(A.hereDown))', 'x.here = i'])],
    'x holds numbers, and i is a row marker. Only a name or a column of row markers can keep a row marker'],
  ['reading an entry with no marker yet', [loop('A', 'diag', ['swaprows(x, here, p.here)'])],
    'p.here holds no row marker yet. Store one first, as in p.here = argmax(abs(A.hereDown))'],
  ['a part of more than one entry, read', [loop('A', 'diag', ['p.here = here', 'swaprows(x, here, p.below)'])],
    'p holds row markers, one in each entry, and p.below is a column of 2. Use one entry at a time, as in p.here'],
  ['a part of more than one entry, stored', [loop('A', 'diag', ['p.below = here'])],
    'p holds row markers, one in each entry, and p.below is a column of 2. Store into one entry at a time, as in p.here'],
  ['here outside a loop', [once('first(p) = here')],
    '"here" is the current row of a loop, and exists only inside one'],
];
for (const [what, sheet, detail] of MISUSES) {
  test(`marker misuse: ${what}`, () => assert.deepEqual(faultOf(sheet), { kind: 'notation', detail }));
}

test('a marker column handed to a program wants a marker parameter, and the other way round', () => {
  const routines = { takesNumbers: { params: [V('v', 'inout')], sheet: [] }, takesMarks: { params: [V('q', 'in', ['n'], { marks: true })], sheet: [] } };
  const signatures = Object.fromEntries(Object.entries(routines).map(([k, r]) => [k, { params: r.params }]));
  const env = (main) => ({ P, own: true, program: { main, takesNumbers: [], takesMarks: [] }, signatures, routines: {} });
  const run = (main) => runSheet(main, fresh([0, 1, 2]), env(main));
  assert.equal(run([once('takesMarks(p)')]).error, null);
  const a = run([once('takesNumbers(p)')]).error, b = run([once('takesMarks(x)')]).error;
  assert.deepEqual([a.kind, a.detail], ['notation', 'takesNumbers wants numbers for v, and p holds row markers']);
  assert.deepEqual([b.kind, b.detail], ['notation', 'takesMarks wants a column of row markers for q, and x holds numbers']);
});

test('markers given to memory: rows from 0, −1 for none; anything else is refused', () => {
  assert.deepEqual(fresh([2, -1, 0]).arrays.p.d, [[2], [null], [0]]);
  assert.equal(markIn(-1, 'p'), null);
  assert.equal(markIn(3, 'p'), 3);
  assert.throws(() => fresh([1.5, 0, 0]), /p holds row markers \(rows counted from 0, or −1 for none\), and was given 1\.5/);
  assert.throws(() => markIn(-2, 'p'), /was given -2/);
  // the checker's memory
  assert.deepEqual(memOf(fresh([2, -1, 0])).p, [2, -1, 0]);
});

// ---------- the judge: ctx.read, ctx.load, ctx.array ----------
test('a driver loads and reads markers as plain ints (−1 for none), and the checker sees the same', () => {
  const seen = {};
  const job = {
    id: 'marks-proof', chapter: 1, title: 'MARKS', P, tol: 0.03,
    params: [M('A', 'inout', ['n', 'n']), V('p', 'inout', ['n'], { marks: true })],
    routines: [{ name: 'pick', params: [M('A', 'inout', ['n', 'n']), V('p', 'inout', ['n'], { marks: true })] }],
    tests: () => [{ name: 'three', dims: { n: 3 }, inputs: { A: A3 } }],
    *driver(ctx) {
      seen.before = ctx.read('p');
      ctx.load('p', [-1, 0, -1]);
      yield* ctx.call('pick');
      seen.after = ctx.read('p');
      seen.get = [0, 1, 2].map((i) => ctx.array('p').get(i));
      return seen.after;
    },
    check(test, mem, info) { seen.mem = mem.p; seen.result = info.result; return { ok: true, error: 0 }; },
  };
  const v = judgeJob(job, { pick: [loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))'], 'fwd', 'butFirst')] }, { jobs: [...JOBS] });
  assert.equal(v.ok, true, v.message);
  assert.deepEqual(seen.before, [-1, -1, -1]);
  assert.deepEqual(seen.after, [-1, 1, 2]);
  assert.deepEqual(seen.get, [-1, 1, 2]);
  assert.deepEqual(seen.mem, [-1, 1, 2]);
  assert.deepEqual(seen.result, [-1, 1, 2]);
});

// ---------- STANDING ORDER: the chapter job, two routines, two tiles ----------
test('STANDING ORDER earns two tiles, lufactor and lusolve, and later jobs are offered both', () => {
  const job = jobById('standing-order');
  assert.deepEqual(tilesEarned(job), ['lufactor', 'lusolve']);
  assert.equal(tileOf('standing-order'), 'lufactor'); // the first, as before
  assert.equal(earnerOf('lufactor'), 'standing-order');
  assert.equal(earnerOf('lusolve'), 'standing-order');
  assert.equal(registry(JOBS).problemOf(job), null);
  const later = JOBS[JOBS.indexOf(job) + 1];
  const tiles = tilesFor({ ...later, tiles: undefined }, {}, JOBS).routines;
  assert.equal(tiles.lusolve.job, job);
  assert.equal(tiles.lusolve.sheet, job.reference.lusolve);
  assert.deepEqual(tiles.lusolve.params.map((q) => q.name), ['A', 'p', 'b', 'x']);
  assert.ok(tiles.lusolve.params[1].marks);
  assert.ok(dependsOn('standing-order').includes('small-pivot')); // solve is offered (the naive program calls it)
});

test('earnsTiles: authoring errors are recorded, not thrown', () => {
  const base = { chapter: 1, title: 'T', P, params: [V('x')], tests: () => [] };
  const two = { ...base, id: 'two', routine: 'aa', earnsTiles: ['aa', 'bb'], routines: [{ name: 'aa', params: [V('x')] }, { name: 'bb', params: [V('x')] }], reference: { aa: [], bb: [] } };
  const order = { ...two, id: 'order', earnsTiles: ['bb', 'aa'] };
  const missing = { ...two, id: 'missing', routine: 'cc', earnsTiles: ['cc', 'dd'], routines: [{ name: 'cc', params: [V('x')] }], reference: { cc: [] } };
  const reg = registry([two, order, missing]);
  assert.equal(reg.problemOf(two), null);
  assert.equal(reg.problemOf(order), "earnsTiles must begin with the job's routine, aa");
  assert.equal(reg.problemOf(missing), 'it earns the tile dd, and none of its routines has that name');
  assert.deepEqual(Object.keys(reg.earners), ['aa', 'bb', 'cc', 'dd']);
});

test('STANDING ORDER on the real judge: the game driver, checker and 1,800-cycle cap; the naive program is too slow', () => {
  const job = jobById('standing-order');
  const v = judgeJob(job, job.reference, { jobs: [...JOBS] });
  assert.equal(v.ok, true, v.message);
  assert.equal(v.tests.find((t) => t.name === 'random, n = 7').time, 1199);
  const naive = judgeJob(job, job.solutions.naive.sheet, { jobs: [...JOBS] });
  const n7 = naive.tests.find((t) => t.name === 'random, n = 7');
  assert.equal(n7.broken, 'cycle-cap');
  assert.equal(n7.fault.kind, 'cycle-cap');
  // the markers survive from lufactor to every lusolve: the exchanges forgotten fail
  assert.equal(judgeJob(job, job.solutions['forgets the exchanges'].sheet, { jobs: [...JOBS] }).ok, false);
});
