// Chapter 6 · Fields: the cards' promises about the plates, the desks, and the memory limits that
// carry the lessons of IN PLACE and CONJUGATE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, JobSession } from '../src/engine/index.js';
import { jobById } from '../src/jobs/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { jobs as CH6, plate, SRC } from '../src/jobs/ch06-fields.js';
import { cardText } from '../src/jobs/card.js';
import { checkChapterText } from './helpers-text-ch06-07.js';

const NAMES = [/jacobi/i, /seidel/i, /gauss/i, /successive over/i, /\bSOR\b/, /richardson/i, /steepest/i,
  /conjugate gradient/i, /hestenes/i, /stiefel/i, /krylov/i, /preconditioner/i];

const decksOf = (job) => new JobSession(job, {}, { library: referenceLibrary }).decks;

/** The deck's operator as a dense table, built column by column from the desk's own product. */
function dense(deck) {
  const T = plate.tableOf(deck), n = plate.CELLS;
  const A = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let j = 0; j < n; j++) {
    const e = new Array(n).fill(0); e[j] = 1;
    const y = plate.tableTimes(T, e);
    for (let i = 0; i < n; i++) A[i][j] = y[i];
  }
  return A;
}

/** Whether a symmetric table has a square-root factorisation with positive pivots (float64). */
function positiveDefinite(A) {
  const n = A.length, L = A.map((r) => r.slice());
  for (let k = 0; k < n; k++) {
    for (let p = 0; p < k; p++) L[k][k] -= L[k][p] * L[k][p];
    if (!(L[k][k] > 0)) return false;
    L[k][k] = Math.sqrt(L[k][k]);
    for (let i = k + 1; i < n; i++) {
      for (let p = 0; p < k; p++) L[i][k] -= L[i][p] * L[k][p];
      L[i][k] /= L[k][k];
    }
  }
  return true;
}

test('Chapter 6: no method named in a title, brief or early memo', () => {
  for (const job of CH6) {
    for (const re of NAMES) {
      assert.ok(!re.test(job.title) && !re.test(cardText(job.brief)), `${job.id}: brief names ${re}`);
      job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
    }
  }
});

test('Chapter 6: every plate is symmetric, positive definite and inside its card', () => {
  const inRange = (x) => x === 0 || (Math.abs(x) >= 1e-3 && Math.abs(x) <= 10);
  for (const job of CH6) {
    for (const d of decksOf(job)) {
      assert.deepEqual(d.dims, { n: 144 }, `${job.id} '${d.name}' dims`);
      assert.equal(d.inputs.m, 12);
      const { f, u } = d.inputs;
      assert.ok(f.some((x) => x !== 0) && f.every(inRange), `${job.id} '${d.name}': f outside the card`);
      if (u) assert.ok(u.every(inRange), `${job.id} '${d.name}': old u outside the card`);
      const A = dense(d);
      A.forEach((row, i) => row.forEach((v, j) => assert.equal(v, A[j][i], `${job.id} '${d.name}': A[${i}, ${j}] ≠ A[${j}, ${i}]`)));
      assert.ok(positiveDefinite(A), `${job.id} '${d.name}': not positive definite`);
      if (['in-place', 'overshoot'].includes(job.id)) {
        // IN PLACE's card: positive diagonal, at least the sum of the sizes of the other four
        A.forEach((row, i) => {
          const off = row.reduce((s, v, j) => s + (j === i ? 0 : Math.abs(v)), 0);
          assert.ok(row[i] > 0 && row[i] >= off, `${job.id} '${d.name}': row ${i} not dominant`);
        });
      }
      if (job.id === 'precondition') {
        d.inputs.d.forEach((x, i) => assert.equal(x, A[i][i], `precondition '${d.name}': d[${i}] is not A[${i}, ${i}]`));
        // the card's own bounds for d: a plate diagonal (4 to 16) times a unit factor squared (1e-6 to 1e6)
        d.inputs.d.forEach((x) => assert.ok(x >= 4e-6 && x <= 1.6e7, `precondition '${d.name}': d = ${x}`));
      }
    }
  }
});

test('IN PLACE: the stencil desk reports the same table as the full desk', () => {
  const job = jobById['in-place'];
  const deck = decksOf(job)[0];
  const A = dense(deck);
  // fetch rows 0, 12, 77 and 143 through the desk and compare with the dense table
  for (const k of [0, 12, 77, 143]) {
    const src = `stencil(${k}, a, j)\n`;
    const session = new JobSession(job, { inplace: src }, { library: referenceLibrary });
    const dr = session.startDeck(0);
    dr.run();
    const a = dr.arrays.get('a'), jj = dr.arrays.get('j');
    assert.equal(jj.value(0), k, `row ${k}: j[0]`);
    const row = new Array(144).fill(0);
    for (let m = 0; m < 5; m++) {
      const c = jj.value(m);
      assert.ok(Number.isInteger(c) && c >= 0 && c < 144, `row ${k}: j[${m}] = ${c} is not a cell`);
      if (a.value(m) !== 0) row[c] += a.value(m);
      else assert.equal(c, k, `row ${k}: j[${m}] of a missing neighbour is not k`);
    }
    row.forEach((v, i) => assert.equal(v, A[k][i], `row ${k}, column ${i}`));
  }
});

test('RELAX: the apply desk gives A·x entry for entry', () => {
  const job = jobById.relax;
  for (const k of [0, 3]) {
    const deck = decksOf(job)[k];
    const session = new JobSession(job, { relax: 'apply(f, u)\n' }, { library: referenceLibrary });
    const dr = session.startDeck(k);
    dr.run();
    const u = dr.arrays.get('u');
    const want = plate.tableTimes(plate.tableOf(deck), deck.inputs.f);
    want.forEach((v, i) => assert.ok(Math.abs(u.value(i) - v) <= 1e-6 * (1 + Math.abs(v)), `'${deck.name}': u[${i}] = ${u.value(i)}, A·f gives ${v}`));
  }
});

test('Chapter 6: memory is as scarce as the cards say', () => {
  const names = (id) => jobById[id].memory.map((m) => m.name).sort();
  assert.deepEqual(names('in-place'), ['a', 'f', 'j', 'm', 'u']);
  assert.deepEqual(names('conjugate'), ['f', 'm', 'p', 'r', 'u', 'w']);
  // the plane search of TWO DIRECTIONS needs a fourth field and does not fit CONJUGATE's drum
  const r = runJob(jobById.conjugate, { conjugate: SRC.twodirections }, { library: referenceLibrary });
  assert.ok(r.errors.length > 0 || !r.passed, 'TWO DIRECTIONS ran in CONJUGATE’s memory');
});

test('Chapter 6: every plate is of the make-up its card states', () => {
  const kmax = { relax: 1, 'in-place': 4, overshoot: 4, downhill: 2, 'two-directions': 4, conjugate: 4, precondition: 4 };
  for (const job of CH6) {
    for (const d of decksOf(job)) {
      const pl = d.plate || {};
      const ks = pl.kappa ? pl.kappa.flat() : [1];
      assert.ok(ks.every((k) => k >= 1 && k <= kmax[job.id]), `${job.id} '${d.name}': conductance outside 1 to ${kmax[job.id]}`);
      const scale = pl.scale ?? 1;
      if (['relax', 'in-place', 'overshoot', 'precondition'].includes(job.id)) assert.equal(scale, 1, `${job.id} '${d.name}': scaled`);
      else assert.ok(scale >= 0.01 && scale <= 100, `${job.id} '${d.name}': scale ${scale}`);
      if (pl.units) {
        assert.equal(job.id, 'precondition', `${job.id} '${d.name}': units`);
        assert.ok(pl.units.every((x) => x >= 1e-3 && x <= 1e3), `precondition '${d.name}': units`);
      }
    }
  }
});

test('Chapter 6: deck names, deck references, plain acceptance and syntax examples', () => checkChapterText(CH6));
