// Chapter 6 on the sparse argument (src/frames/chapters/ch06.js): the client's matrix A is kept sparse in every
// job, no job supplies apply, the three tiles of the main line take the short call, and TRIANGLE's own backsolve
// is measured against the stand-in that IN PLACE and OVERSHOOT keep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { makeState, runSheet } from '../src/frames/lang.js';
import { testRun, testsOf } from '../src/frames/judge.js';
import { tilesFor, checkOffered } from '../src/frames/tiles.js';
import { JOBS, jobById } from '../src/frames/jobs.js';
import { M, V, N, once, repeat, loop } from '../src/frames/kit.js';

const CH6 = JOBS.filter((j) => j.chapter === 6);
const P = 6;
/** Every step of a sheet as text, inner blocks included. */
const stepsOf = (sheet) => sheet.flatMap((b) => b.orders.flatMap((o) => (typeof o === 'string' ? [o] : stepsOf([o]))));
const programsOf = (j) => [j.reference, ...Object.values(j.solutions || {}).map((s) => s.sheet)];
/** Run one test of a job and return its verdict. */
const runOne = (job, sheet, name) => {
  const run = testRun(job, sheet, testsOf(job).find((t) => t.name === name), { jobs: JOBS });
  run.finish();
  return run.verdict();
};

// ---------- the sparse argument everywhere ----------
test('every ch06 job takes A sparse and supplies no apply; the programs write the product', () => {
  assert.deepEqual(CH6.map((j) => j.id), ['relax', 'downhill', 'conjugate', 'in-place', 'overshoot', 'two-directions', 'precondition']);
  for (const j of CH6) {
    const A = j.params.find((q) => q.name === 'A');
    assert.equal(A.sparse, true, j.id);
    assert.equal(j.natives?.apply, undefined, j.id);
    for (const sheet of programsOf(j)) for (const s of stepsOf(sheet)) assert.doesNotMatch(s, /apply\(/, `${j.id}: ${s}`);
  }
  // the one stand-in left: TRIANGLE's backsolve, charged by nonzeros, where a sweep is a triangular solve with A
  assert.deepEqual(CH6.filter((j) => j.natives && Object.keys(j.natives).length).map((j) => [j.id, Object.keys(j.natives)]),
    [['in-place', ['backsolve']], ['overshoot', ['backsolve']]]);
  // no game original of the chapter has a driver, per-test caps or call quotas to bring over
  for (const j of CH6) assert.deepEqual([j.driver, j.limits], [undefined, undefined], j.id);
  // the two sweep jobs switch division off: conjugate gradients would pass them without a triangular solve
  assert.deepEqual(CH6.filter((j) => j.disabled).map((j) => [j.id, j.disabled]), [['in-place', ['/']], ['overshoot', ['/']]]);
});

// ---------- the tiles of the main line ----------
const tileOf = (jobId, name) => tilesFor(jobById(jobId), {}, JOBS).routines[name];

test('jacobi, steepestDescent and conjugateGradient take the short call, A sparse inside', () => {
  const t = { jacobi: tileOf('downhill', 'jacobi'), steepestDescent: tileOf('conjugate', 'steepestDescent'), conjugateGradient: tileOf('precondition', 'conjugateGradient') };
  assert.deepEqual(Object.values(t).map((r) => r.signature), ['jacobi(A, f, u)', 'steepestDescent(A, f, u)', 'conjugateGradient(A, f, u, goal)']);
  for (const r of Object.values(t)) assert.equal(r.params[0].sparse, true, r.name);
});

/** A small sparse system: tridiagonal (−1, 4, −1), symmetric positive definite, diagonal 4 (jacobi's condition). */
const n = 8;
const T = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 4 : Math.abs(i - j) === 1 ? -1 : 0)));
const f = Array.from({ length: n }, (_, i) => ((i * 7) % 5) - 2);
const smallState = () => makeState([M('A', 'in', ['n', 'n'], null, { sparse: true }), V('f'), V('u', 'out'), N('goal')], { inputs: { A: T, f, goal: 1e-8 } }, P, { n });
const residual = (st) => {
  const u = st.arrays.u.d.map(([v]) => fp.toNumber(v));
  return Math.hypot(...T.map((row, i) => f[i] - row.reduce((s, a, j) => s + a * u[j], 0))) / Math.hypot(...f);
};

for (const [name, call, tol] of [['jacobi', 'jacobi(A, f, u)', 1e-2], ['steepestDescent', 'steepestDescent(A, f, u)', 1e-2], ['conjugateGradient', 'conjugateGradient(A, f, u, goal)', 1e-3]]) {
  test(`${call} solves a small sparse system, with its working arrays private`, () => {
    const routines = { jacobi: tileOf('downhill', 'jacobi'), steepestDescent: tileOf('conjugate', 'steepestDescent'), conjugateGradient: tileOf('precondition', 'conjugateGradient') };
    const st = smallState();
    const r = runSheet([once(call)], st, { P, routines });
    assert.equal(r.error, null, r.error?.message);
    assert.ok(residual(st) <= tol, `${name}: ${residual(st)}`);
    for (const w of ['r', 'p', 'w']) assert.equal(st.arrays[w], undefined, `${name} left ${w} behind`);
  });
}

test('CONJUGATE: the naive program is DOWNHILL\'s tile, and it runs out of cycles', () => {
  const job = jobById('conjugate');
  assert.deepEqual(job.solutions.naive.sheet, [once('steepestDescent(A, f, u)')]);
  const v = runOne(job, job.solutions.naive.sheet, 'hot top row, scale 0.02');
  assert.equal(v.ok, false);
  assert.equal(v.fault.kind, 'cycle-cap');
  assert.match(v.message, /^Step 1 of block 1: inside steepestDescent \(step \d of the repeat block, on pass \d+\): over the limit of 195000 cycles for one test$/);
});

// ---------- misuses ----------
test('conjugateGradient without its goal: the call says what it takes', () => {
  const job = jobById('precondition');
  const v = runOne(job, [once('conjugateGradient(A, f, u)')], testsOf(job)[0].name);
  assert.equal(v.fault.kind, 'notation');
  assert.equal(v.message, 'Step 1 of block 1: conjugateGradient takes 4 things here: A, f, u, goal');
});

test('RELAX: arithmetic on A whole is refused, and the message says what A can do', () => {
  const job = jobById('relax');
  const v = runOne(job, [once('u = 0', 'r = f - 0.25 * A * u')], 'one hot cell');
  assert.equal(v.fault.kind, 'notation');
  assert.equal(v.message, 'Step 2 of block 1: A is kept sparse: it can multiply a column or a matrix (as in A * u or A\' * u), be handed whole to a program, or be copied whole (as in F = A). Other arithmetic needs a copy');
});

test('MIXED UNITS offers a loop inside the repeat; CONJUGATE does not', () => {
  const sheet = [once('u = 0', 'r = f - A * u'), repeat(10, 'w = A * r', loop('r', 'entries', ['r.here = r.here / 2']))];
  assert.deepEqual(checkOffered(jobById('precondition'), sheet, JOBS), []);
  const off = checkOffered(jobById('conjugate'), sheet, JOBS);
  assert.equal(off.length > 0, true);
  assert.match(off[0].message, /^Step 2 of the repeat is a block inside a block, which this job does not offer\.$/);
});

// ---------- the measurement behind the stand-in ----------
test('TRIANGLE\'s backsolve on the plate\'s sparse A costs about n² a sweep: parts of a sparse matrix are ordinary arrays', () => {
  // One backward sweep of IN PLACE, by the stand-in and by the real tile, on the first plate.
  const job = jobById('in-place');
  const sweep = [once('r = f', 'backsolve(A, r, d)')];
  const stand = runOne(job, sweep, testsOf(job)[0].name).time;
  const real = runOne({ ...job, natives: {}, tiles: ['backsolve'], disabled: undefined }, sweep, testsOf(job)[0].name).time;
  // stand-in: 4 a row and 2 a stored entry right of the diagonal (264 of them on the plate): 4·144 + 2·264 = 1104.
  // real: U.right * x.below reads every entry of the row piece, zeros too: about n² = 20,736. When a part of a
  // sparse matrix comes to multiply only its stored entries, this number drops and the stand-in can go.
  assert.equal(stand, 1104);
  assert.equal(real, 21169);
});
