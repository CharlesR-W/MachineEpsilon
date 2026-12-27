// Chapters 4, 5 and 7 (wave 3, "mid"): TURN and STAIRCASE judged by the game's rules, the tile interfaces
// the owner settled (givens, mirror, hessenbergQR), and real tiles in place of stand-ins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { runSheet } from '../src/frames/lang.js';
import { judgeJob } from '../src/frames/judge.js';
import { lentCalls, tilesFor } from '../src/frames/tiles.js';
import { JOBS } from '../src/frames/jobs.js';

const P = 6;
const R = (x) => fp.fromValue(x, P);
const N = (x) => fp.toNumber(x);
const byId = (id) => JOBS.find((j) => j.id === id);
const vec = (name, xs) => ({ name, kind: 'vec', r: xs.length, c: 1, dims: ['n'], mask: null, d: xs.map((x) => [R(x)]) });
const once = (...orders) => ({ kind: 'once', orders });

/** Runs TURN's reference givens on (a, b): [c, s, error]. */
function givens(a, b) {
  const st = { arrays: {}, scal: { a: R(a), b: R(b) }, marks: {} };
  const r = runSheet(byId('turn').reference.givens, st, { P });
  return [N(st.scal.c), N(st.scal.s), r.error];
}

test('givens: c = 1, s = 0 when b = 0, whatever a is', () => {
  for (const a of [7, -7, 0, 1e-30]) {
    const [c, s, error] = givens(a, 0);
    assert.equal(error, null, `a = ${a}`);
    assert.deepEqual([c, s], [1, 0], `a = ${a}`);
  }
});

test('givens: c·a + s·b = r and c·b − s·a = 0 otherwise, a = 0 included', () => {
  for (const [a, b] of [[3, 4], [-3, 4], [3, -4], [0, 2], [0, -2], [1e-20, 3e-20], [5e20, -1e20]]) {
    const [c, s, error] = givens(a, b);
    assert.equal(error, null);
    assert.ok(Math.abs(c * c + s * s - 1) < 1e-5, `(${a}, ${b}): c² + s² = ${c * c + s * s}`);
    assert.ok(Math.abs(c * b - s * a) <= 1e-5 * Math.hypot(a, b), `(${a}, ${b}): c·b − s·a = ${c * b - s * a}`);
    assert.ok(Math.abs(c * a + s * b - Math.hypot(a, b)) <= 1e-5 * Math.hypot(a, b), `(${a}, ${b}): r`);
  }
});

test('TURN: the driver runs givens, then rotate on x, y and on u, w; the checker sees c and s', () => {
  const job = byId('turn');
  assert.deepEqual(job.routines.map((r) => r.name), ['givens', 'rotate']);
  assert.equal(typeof job.driver, 'function');
  assert.equal(judgeJob(job, job.reference, { jobs: JOBS }).ok, true);
  // rotate right, givens never turning: the checker reads c and s, and the rotated vectors miss
  const still = { givens: [once('c = 1', 's = 0')], rotate: job.reference.rotate };
  const v = judgeJob(job, still, { jobs: JOBS });
  assert.equal(v.ok, false);
  assert.ok(v.tests.some((t) => t.ok) && v.tests.some((t) => !t.ok), 'passes only where y[k] is already 0');
  // givens right, rotate leaving u and w alone
  const half = { givens: job.reference.givens, rotate: [once('x = c * x + s * y', 'y = c * y - s * x')] };
  assert.equal(judgeJob(job, half, { jobs: JOBS }).ok, false);
});

test('TURN earns givens; rotate is not a tile', () => {
  const job = byId('turn');
  assert.equal(job.routine, 'givens');
  assert.equal(job.earnsTiles, undefined);
  const { routines } = tilesFor(byId('staircase'), {}, JOBS);
  assert.equal(routines.givens.job, job);
  assert.equal(routines.rotate, undefined);
});

test('mirror: a column of zeros gives alpha = 0 and beta = 0, and no fault', () => {
  const job = byId('mirror');
  const { routines } = tilesFor(job, {}, JOBS);
  const st = { arrays: { x: vec('x', [0, 0, 0]), v: vec('v', [9, 9, 9]) }, scal: {}, marks: {} };
  const r = runSheet(job.reference, st, { P, routines });
  assert.equal(r.error, null);
  assert.equal(N(st.scal.alpha), 0);
  assert.equal(N(st.scal.beta), 0);
  assert.deepEqual(st.arrays.v.d.map(([x]) => N(x)), [0, 0, 0]);
});

test('mirror: the guard does not change a nonzero column', () => {
  const job = byId('mirror');
  const { routines } = tilesFor(job, {}, JOBS);
  const st = { arrays: { x: vec('x', [3, 4]), v: vec('v', [0, 0]) }, scal: {}, marks: {} };
  assert.equal(runSheet(job.reference, st, { P, routines }).error, null);
  assert.equal(N(st.scal.alpha), -5);
  assert.deepEqual(st.arrays.v.d.map(([x]) => N(x)), [8, 4]);
  assert.ok(Math.abs(N(st.scal.beta) - 2 / 80) < 1e-7);
});

test('TRIDIAGONAL needs no nudge for a cleared column now that mirror returns beta = 0', () => {
  const job = byId('three-diagonals');
  assert.ok(!job.reference[0].orders.some((o) => o.includes('1e-30')));
  assert.equal(judgeJob(job, job.reference, { jobs: JOBS }).ok, true);
});

test('STAIRCASE: hessenbergQR(H, g), H inout (k+1)×k and g inout of k+1, and the game’s cap 20n² + 60', () => {
  const job = byId('staircase');
  assert.equal(job.routine, 'hessenbergQR');
  assert.deepEqual(job.params.map((p) => [p.name, p.role, p.dims]), [['H', 'inout', ['k+1', 'k']], ['g', 'inout', ['k+1']]]);
  const tests = job.tests();
  assert.ok(tests.length > 0);
  for (const t of tests) {
    const n = t.dims.k + 1;
    assert.equal(t.cycleCap, 20 * n * n + 60, t.name);
    assert.equal(t.inputs.H.length, n);
    assert.equal(t.inputs.g.length, n);
  }
  assert.equal(job.maxCost, Math.max(...tests.map((t) => t.cycleCap))); // fromGame's, the largest cap
});

test('calls in chapters 4, 5 and 7 list no working arrays', () => {
  const mine = new Set(JOBS.filter((j) => [4, 5, 7].includes(j.chapter)).map((j) => j.id));
  assert.ok(mine.has('curve') && mine.has('nearest') && mine.has('rank-k'));
  assert.deepEqual(lentCalls(JOBS).filter((l) => mine.has(l.id)), []);
});

test('NEAREST calls STANDING ORDER’s lufactor and lusolve, p a column of row markers', () => {
  const job = byId('nearest');
  assert.ok(!job.natives || (!('factor' in job.natives) && !('resolve' in job.natives)));
  const p = job.params.find((q) => q.name === 'p');
  assert.equal(p.role, 'scratch');
  assert.equal(p.marks, true);
  const text = job.reference.flatMap((b) => b.orders).join('\n');
  assert.match(text, /lufactor\(F, p\)/);
  assert.match(text, /lusolve\(F, p, v, w\)/);
  const { routines } = tilesFor(job, {}, JOBS);
  assert.equal(routines.lufactor.supplied, false);
  assert.equal(routines.lusolve.job, routines.lufactor.job);
});

test('SPECTRUM, LARGER: qrstep calls TURN’s givens, the tile, not a stand-in', () => {
  const job = byId('spectrum-larger');
  assert.equal('givens' in job.natives, false);
  assert.equal(tilesFor(job, {}, JOBS).routines.givens.job, byId('turn'));
  assert.deepEqual(job.params.map((q) => q.name), ['A', 'lam']);
});
