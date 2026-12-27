// Task "low": backsolve accepts a tall matrix (a parameter option tall: true, lang.js bindArray), chapters
// 0-3 judged by the game's own caps and drivers, the real LU tiles in SUSPECT and REFINE, and versionOf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { callRoutine, makeEnv, makeState, runSheet, signatureOf } from '../src/frames/lang.js';
import { tilesFor } from '../src/frames/tiles.js';
import { JOBS, jobById, versionOf } from '../src/frames/jobs.js';

const P = 6;
const R = (x) => fp.fromValue(x, P);
const N = (x) => fp.toNumber(x);
const vec = (name, xs, dim = 'n') => ({ name, kind: 'vec', r: xs.length, c: 1, dims: [dim], mask: null, d: xs.map((x) => [R(x)]) });
const mat = (name, rows, dims = ['m', 'n'], mask = null) => ({ name, kind: 'mat', r: rows.length, c: rows[0].length, dims, mask, d: rows.map((row) => row.map((x) => R(x))) });
const state = (...arrays) => ({ arrays: Object.fromEntries(arrays.map((a) => [a.name, a])), scal: {}, marks: {} });
const O = (...orders) => ({ kind: 'once', orders });
const col = (a) => a.d.map((row) => N(row[0]));
const rows = (a) => a.d.map((row) => row.map(N));
const fault = (r) => (r.error ? [r.error.kind, r.error.message] : null);
const drain = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
const close = (a, b, tol = 1e-4) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol * (1 + Math.abs(b[i]))), `${a} against ${b}`);

// The real tiles, as a job after every chapter job sees them.
const probe = { id: 'low-probe', chapter: 99, title: 'PROBE', P, params: [], tiles: ['backsolve', 'hessenbergQR', 'lufactor', 'lusolve'] };
const TILES = tilesFor(probe, {}, JOBS).routines;
const run = (sheet, st) => runSheet(sheet, st, { P, routines: TILES });

// H is 4 × 3: upper triangular in its top 3 rows, with numbers below the diagonal and in the last row
// that backsolve must not read.
const H = () => mat('H', [[2, 1, 3], [9, 4, -1], [9, 9, 5], [7, 7, 7]], ['m', 'k']);
const g = () => vec('g', [1, 2, 3, 8], 'm');
// U x = b for the top square: x3 = 3/5, x2 = (2 + 3/5)/4, x1 = (1 - x2 - 3 x3)/2
const BELOW = 'Step 1 of block 1: inside below (step 1 of the loop over the diagonal of U, at diagonal entry 1): U stores nothing below its diagonal, so first(U.below) cannot be read';
const X3 = 0.6, X2 = (2 + X3) / 4, X1 = (1 - X2 - 3 * X3) / 2;

// ---------- 1. backsolve on a tall matrix ----------
test('tall: backsolve(H, g, y) uses the top square of H and the first entries of g, at the cost of the square', () => {
  const st = state(H(), g(), vec('y', [0, 0, 0], 'k'));
  const r = run([O('backsolve(H, g, y)')], st);
  assert.equal(r.error, null);
  close(col(st.arrays.y), [X1, X2, X3]);
  // the caller's arrays are untouched, and nothing below the top square was copied into anything
  assert.deepEqual(rows(st.arrays.H), [[2, 1, 3], [9, 4, -1], [9, 9, 5], [7, 7, 7]]);
  assert.deepEqual(col(st.arrays.g), [1, 2, 3, 8]);
  // the same cycles as the 3 × 3 square
  const sq = state(mat('U', [[2, 1, 3], [0, 4, -1], [0, 0, 5]], ['n', 'n']), vec('b', [1, 2, 3]), vec('x', [0, 0, 0]));
  const r2 = run([O('backsolve(U, b, x)')], sq);
  assert.equal(r2.error, null);
  assert.equal(r.cost, r2.cost);
  close(col(sq.arrays.x), [X1, X2, X3]);
});

test('tall: fewer rows than columns is a fault that says so', () => {
  const st = state(mat('H', [[1, 2, 3, 4, 5], [0, 1, 2, 3, 4], [0, 0, 1, 2, 3]]), vec('b', [1, 1, 1, 1, 1], 'n'), vec('x', [0, 0, 0, 0, 0], 'n'));
  assert.deepEqual(fault(run([O('backsolve(H, b, x)')], st)),
    ['notation', 'Step 1 of block 1: backsolve wants U to have at least as many rows as columns: H has 3 rows and 5 columns']);
});

test('tall: a right-hand side with fewer entries than U has columns is a fault that says so', () => {
  const st = state(H(), vec('b', [1, 2], 'k'), vec('y', [0, 0, 0], 'k'));
  assert.deepEqual(fault(run([O('backsolve(H, b, y)')], st)),
    ['notation', 'Step 1 of block 1: backsolve wants b to have at least 3 entries; U makes n 3, and b has 2']);
  // x is not tall: it must have exactly n entries
  const st2 = state(H(), g(), vec('y', [0, 0, 0, 0], 'm'));
  assert.equal(fault(run([O('backsolve(H, g, y)')], st2))[0], 'notation');
});

test('tall: the routine sees the top square, under its triangle rule; the rows below are not there', () => {
  const U = (extra = {}) => ({ name: 'U', kind: 'mat', role: 'in', dims: ['n', 'n'], mask: 'upper', tall: true, ...extra });
  const routines = {
    // the diagonal of U, and how many rows U has (n is settled by U alone: nothing else names it)
    diag: { params: [U(), { name: 'x', kind: 'vec', role: 'out', dims: ['n'] }], returns: [], sheet: [{ kind: 'loop', of: 'U', how: 'diag', dir: 'fwd', range: 'all', orders: ['x.here = U.here'] }], job: {} },
    below: { params: [U()], returns: [], sheet: [{ kind: 'loop', of: 'U', how: 'diag', dir: 'fwd', range: 'all', orders: ['t = first(U.below)'] }], job: {} },
  };
  const st = state(H(), vec('y', [0, 0, 0], 'k'));
  assert.equal(runSheet([O('diag(H, y)')], st, { P, routines }).error, null);
  assert.deepEqual(col(st.arrays.y), [2, 4, 5]);
  // the numbers below H's diagonal are not U's: U stores nothing there
  assert.deepEqual(fault(runSheet([O('below(H)')], state(H()), { P, routines })),
    ['notation', BELOW]);
});

test('tall: a tall parameter the routine writes gets back only its top rows, sized by a later parameter', () => {
  const routines = {
    bump: { params: [{ name: 'v', kind: 'vec', role: 'inout', dims: ['n'], tall: true }, { name: 'x', kind: 'vec', role: 'in', dims: ['n'] }], returns: [], sheet: [O('v = v + x')], job: {} },
  };
  // v comes first in the list, but its size is settled by x, which binds before it
  const st = state(vec('v', [1, 2, 3, 4]), vec('x', [10, 20], 'k'));
  assert.equal(runSheet([O('bump(v, x)')], st, { P, routines }).error, null);
  assert.deepEqual(col(st.arrays.v), [11, 22, 3, 4]);
  // the same through a part of a matrix (a copy, written back)
  const st2 = state(mat('A', [[1, 5], [2, 6], [3, 7]], ['m', 'j']), vec('x', [10, 20], 'k'));
  assert.equal(runSheet([{ kind: 'loop', of: 'A', how: 'cols', dir: 'fwd', range: 'all', orders: ['bump(A.here, x)'] }], st2, { P, routines }).error, null);
  assert.deepEqual(rows(st2.arrays.A), [[11, 15], [22, 26], [3, 7]]);
});

test('tall: a driver call binds the same way (named and positional)', () => {
  const env = makeEnv({ P, routines: TILES });
  const st = state(H(), g(), vec('y', [0, 0, 0], 'k'));
  drain(callRoutine('backsolve', { U: 'H', b: 'g', x: 'y' }, st, env));
  close(col(st.arrays.y), [X1, X2, X3]);
  const st2 = state(H(), g(), vec('y', [0, 0, 0], 'k'));
  drain(callRoutine('backsolve', ['H', 'g', 'y'], st2, makeEnv({ P, routines: TILES })));
  close(col(st2.arrays.y), [X1, X2, X3]);
});

test('tall: the signature tells the screen "n or more rows"', () => {
  const rec = TILES.backsolve;
  const sig = signatureOf(rec, 'backsolve');
  assert.equal(sig.text, 'backsolve(U, b, x)');
  assert.deepEqual(sig.sizes, { U: 'n or more rows, n columns', b: 'n or more entries', x: 'n entries' });
  assert.deepEqual(rec.params.map((q) => !!q.tall), [true, true, false]);
  // other tiles are unchanged
  assert.equal(signatureOf(TILES.lusolve, 'lusolve').sizes.b, 'n entries');
});

test('tall: hessenbergQR then backsolve solves the least-squares problem of a Hessenberg matrix', () => {
  // H0 (k+1) × k upper Hessenberg, g0 = (1, 0, 0, 0): y minimises |g0 - H0 y|
  const H0 = [[4, 1, 2], [3, 5, 1], [0, 2, 6], [0, 0, 1.5]], g0 = [1, 0, 0, 0];
  const st = state(mat('H', H0), vec('g', g0, 'm'), vec('y', [0, 0, 0], 'n'));
  const r = run([O('hessenbergQR(H, g)', 'backsolve(H, g, y)')], st);
  assert.equal(r.error, null);
  // the normal equations H0' H0 y = H0' g0, in float64
  const k = 3, A = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => H0.reduce((s, row) => s + row[i] * row[j], 0)));
  const rhs = Array.from({ length: k }, (_, i) => H0.reduce((s, row, t) => s + row[i] * g0[t], 0));
  for (let c = 0; c < k; c++) for (let i = c + 1; i < k; i++) { const f = A[i][c] / A[c][c]; for (let j = c; j < k; j++) A[i][j] -= f * A[c][j]; rhs[i] -= f * rhs[c]; }
  const y = Array(k).fill(0);
  for (let i = k - 1; i >= 0; i--) y[i] = (rhs[i] - A[i].slice(i + 1).reduce((s, a, j) => s + a * y[i + 1 + j], 0)) / A[i][i];
  close(col(st.arrays.y), y, 1e-3);
});

// ---------- 4. version ----------
test('versionOf reads a job’s version (a fixture job with version 2)', () => {
  const fixture = { id: 'low-versioned', chapter: 99, title: 'VERSIONED', version: 2 };
  JOBS.push(fixture);
  try {
    assert.equal(versionOf('low-versioned'), 2);
    assert.equal(jobById('low-versioned'), fixture);
  } finally { JOBS.pop(); }
  assert.equal(versionOf('low-versioned'), 1);
  for (const id of ['ledger', 'band', 'arrow', 'inverse', 'suspect', 'refine', 'triangle']) assert.equal(versionOf(id), 1);
});

// ---------- 2-3. chapters 0-3 judged as the game judges them, with the real tiles ----------
const job = (id) => jobById(id);
const testsOfJob = (j) => (typeof j.tests === 'function' ? j.tests() : j.tests);

test('per-test caps: LEDGER, BAND, ARROW, INVERSE, SUSPECT and REFINE carry the game’s limits and caps', () => {
  for (const id of ['ledger', 'band', 'arrow', 'inverse', 'suspect', 'refine']) {
    assert.ok(job(id).limits, `${id} is judged with limits (not the prototype format)`);
    assert.equal(job(id).maxCost, id === 'refine' ? 2e4 : undefined, `${id} maxCost`);
  }
  for (const t of testsOfJob(job('ledger'))) assert.equal(t.cycleCap, 6 * t.inputs.v.length);
  for (const id of ['band', 'arrow']) for (const t of testsOfJob(job(id))) assert.equal(t.cycleCap, 25 * t.dims.n);
  for (const t of testsOfJob(job('inverse'))) assert.equal(t.cycleCap, 12 * t.dims.n * t.dims.n);
  for (const t of testsOfJob(job('suspect'))) assert.equal(t.cycleCap, 30 * t.dims.n * t.dims.n + 100);
  // the four early solves keep the game's limit on each test, and the triangle solves offer once (x = b)
  assert.deepEqual(['triangle', 'lower', 'eliminate', 'small-pivot'].map((id) => job(id).maxCost), [1e4, 1e4, 2e4, 3e4]);
  assert.ok(job('triangle').loops.includes('once') && job('lower').loops.includes('once'));
});

test('SUSPECT: p is in lufactor’s form, and the real lusolve and the written transpose solve undo A and Aᵀ', () => {
  const j = job('suspect'), { routines } = tilesFor(j, {}, JOBS);
  const ref = j.reference.find((b) => b.kind === 'repeat');
  assert.ok(!j.natives, 'no supplied programs');
  assert.deepEqual(Object.keys(routines), ['lusolve']);
  // the steps of the reference that solve Aᵀ·z = w
  const at = ref.orders.findIndex((o) => o === 'z = w');
  const transpose = [O('z = w'), ...ref.orders.slice(at + 1, at + 4)];
  assert.equal(transpose.length, 4);
  let checked = 0;
  for (const t of testsOfJob(j)) {
    const n = t.dims.n;
    if (n > 8) continue;
    const st = makeState(j.params, { ...t, inputs: { ...t.inputs, w: Array.from({ length: n }, (_, i) => (i % 2 ? -1 : 1) * (1 + i / n)) } }, j.P);
    const r = runSheet([O('lusolve(F, p, w, y)'), ...transpose], st, { P: j.P, routines });
    assert.equal(r.error, null, t.name);
    const A = t.inputs.A, w = col(st.arrays.w), y = col(st.arrays.y), z = col(st.arrays.z);
    const Ay = A.map((row) => row.reduce((s, a, k) => s + a * y[k], 0)), Atz = A.map((_, i) => A.reduce((s, row, k) => s + row[i] * z[k], 0));
    const scale = Math.max(...A.flat().map(Math.abs)) * Math.max(...y.map(Math.abs), ...z.map(Math.abs));
    for (let i = 0; i < n; i++) {
      assert.ok(Math.abs(Ay[i] - w[i]) <= 0.02 * scale, `${t.name}: A·y = w, row ${i}`);
      assert.ok(Math.abs(Atz[i] - w[i]) <= 0.02 * scale, `${t.name}: Aᵀ·z = w, row ${i}`);
    }
    checked++;
  }
  assert.ok(checked >= 4, `${checked} tests checked`);
});

test('REFINE factors once: lufactor, then lusolve for the solution and every correction', () => {
  const j = job('refine'), calls = JSON.stringify(j.reference);
  assert.ok(calls.includes('lufactor(F, p)') && calls.includes('lusolve(F, p, r, d)') && !calls.includes('solve(F, r'));
  const pq = j.params.find((q) => q.name === 'p');
  assert.equal(pq.role, 'scratch');
  assert.equal(!!pq.marks, true);
});
