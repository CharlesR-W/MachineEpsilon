// Chapter 2 · Structure: claims made by the cards and memos, and the SPD routines' promise to
// later chapters (Chapter 4 solves normal equations with symfactor/symsolve at six figures).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, JobSession, makeRng, ref } from '../src/engine/index.js';
import { jobById } from '../src/jobs/index.js';
import { referenceLibrary, libraryWith } from '../src/jobs/library.js';
import { DOM, halfError, rowDominant, rowScaledError, scaledCond } from '../src/jobs/ch02-structure.js';
import { machine, MAT, VEC } from './helpers.js';
import { cardText } from '../src/jobs/card.js';
import { checkV2Text } from './helpers-text-ch02-03-07.js';

const CH2 = ['band', 'arrow', 'half', 'no-roots', 'inverse'].map((id) => jobById[id]);
const NAMES = [/thomas/i, /\bLDL/i, /cholesky/i, /tridiagonal algorithm/i, /fill-in/i, /influence line/i];

test('Chapter 2: no method named in a title, brief or early memo', () => {
  for (const job of CH2) {
    for (const re of NAMES) {
      assert.ok(!re.test(job.title) && !re.test(cardText(job.brief)), `${job.id}: brief names ${re}`);
      job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
    }
  }
});

test('Chapter 2: v2 cards, hints that name real decks, intro examples that compile', () => checkV2Text(CH2));

/** Normal equations AᵀA·x = Aᵀb of a random tall A, as a Chapter 4 caller would form them. */
function normalEquations(rng, m, n, p) {
  const A = Array.from({ length: m }, () => Array.from({ length: n }, () => Number(rng.uniform(-9, 9).toPrecision(p))));
  const b = Array.from({ length: m }, () => Number(rng.uniform(-9, 9).toPrecision(p)));
  const At = ref.transpose(A);
  const G = ref.matmul(At, A).map((r) => r.map((v) => Number(v.toPrecision(p))));
  const c = ref.matvec(At, b).map((v) => Number(v.toPrecision(p)));
  return { G, c };
}

for (const [label, lib] of [
  ['the reference pair', referenceLibrary],
  ['the pivots-kept-apart pair', libraryWith(jobById.half.solutions['pivots kept apart'].sources)],
]) {
  test(`HALF: symfactor/symsolve (${label}) serve a six- and seven-figure caller up to n = 12`, () => {
    const rng = makeRng('half-reuse');
    for (const p of [6, 7]) {
      for (const n of [1, 3, 6, 12]) {
        const { G, c } = normalEquations(rng, n + 4, n, p);
        const out = machine('symfactor(G)\nsymsolve(G, c, x)\n', {
          p, dims: { n }, jobLibrary: ['symfactor', 'symsolve'], library: lib,
          params: [MAT('G', 'inout', ['n', 'n'], { mask: 'lower' }), VEC('c', 'in'), VEC('x', 'out')],
          inputs: { G, c, x: new Array(n).fill(7) },
        });
        assert.equal(out.errors.length, 0, JSON.stringify(out.errors));
        assert.equal(out.fault, null, `p=${p} n=${n}: ${out.fault?.message}`);
        const e = rowScaledError(G, out.mem.x, c);
        assert.ok(e < 100 * 10 ** -p, `p=${p} n=${n}: imbalance ${e}`);
      }
    }
  });
}

test('HALF: symsolve can be called again and again on one factorisation, leaving it unchanged', () => {
  const G = [[4, 2, 2], [2, 5, 3], [2, 3, 6]];
  const out = machine('symfactor(G)\nsymsolve(G, c, x)\nsymsolve(G, x, y)\n', {
    p: 6, dims: { n: 3 }, jobLibrary: ['symfactor', 'symsolve'], library: referenceLibrary,
    params: [MAT('G', 'inout', ['n', 'n'], { mask: 'lower' }), VEC('c', 'in'), VEC('x', 'out'), VEC('y', 'out')],
    inputs: { G, c: [8, 10, 11] },
  });
  assert.equal(out.fault, null);
  assert.deepEqual(out.mem.x, [1, 1, 1]);
  assert.ok(rowScaledError(ref.matmul(G, G), out.mem.y, [8, 10, 11]) < 1e-5);
});

test('NO ROOTS: the HALF routine that passes its own job faults on a negative pivot', () => {
  const r = runJob(jobById['no-roots'], jobById['no-roots'].solutions.naive.sources, { library: referenceLibrary });
  const d = r.decks.find((x) => x.name === 'first diagonal negative');
  assert.equal(d.fault?.kind, 'sqrt-negative');
  assert.equal(r.decks[0].ok, true, 'the first deck (all diagonals positive) should pass with the HALF routines');
});

test('BAND, ARROW: the obvious one-line call passes the first decks and runs out of time on forty', () => {
  for (const [id, big] of [['band', 'random, n = 40'], ['arrow', 'random, n = 40']]) {
    const job = jobById[id];
    const r = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
    assert.ok(r.decks.slice(0, 3).every((d) => d.ok), `${id}: first decks`);
    assert.equal(r.decks.find((d) => d.name === big).fault?.kind, 'cycle-cap');
  }
});

test('INVERSE: the inverse of a band matrix is full', () => {
  const job = jobById.inverse;
  const s = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
  const i = s.decks.findIndex((d) => d.name === 'random, n = 40');
  const run = s.startDeck(i, { tracing: false });
  run.run();
  const X = run.snapshot().X;
  assert.equal(X.flat().filter((v) => v === 0).length, 0);
  assert.equal(job.solutions.naive.failsOn, 'two supports');
});

test('the dominance condition excludes a zero diagonal, and the balance is not fooled by a zero answer', () => {
  assert.equal(rowDominant([[0]]), false);
  assert.equal(rowScaledError([[5, 1, 2], [1, 3, 0], [2, 0, 4]], [-0.0002236, 1.001, 0.00009543], [1, 3, 0]) < 0.001, true);
  // HALF is judged on its rescaled equations: a row of tiny figures is not held to a huge row's scale
  assert.ok(halfError([[0.0004, 0.75, 0.0002], [0.75, 5625, 0], [0.0002, 0, 0.0004]], [0, 1, 0.375], [0.75, 5625, 0]) < 0.001);
});

test('BAND, ARROW, NO ROOTS, INVERSE: every deck has the dominance margin its card states', () => {
  for (const id of ['band', 'arrow', 'no-roots', 'inverse']) {
    const job = jobById[id];
    const s = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
    for (const d of s.decks) {
      const A = id === 'no-roots' ? fromLowerFull(d.inputs.A) : d.inputs.A;
      assert.ok(rowDominant(A, DOM), `${id} '${d.name}'`);
    }
  }
});

test('HALF: every deck is positive definite with the scaled condition its card states', () => {
  const s = new JobSession(jobById.half, jobById.half.solutions.intended.sources, { library: referenceLibrary });
  for (const d of s.decks) {
    const A = fromLowerFull(d.inputs.A);
    assert.ok(ref.symEig(A).values[0] > 0, d.name);
    assert.ok(scaledCond(A) <= 100, `${d.name}: ${scaledCond(A)}`);
  }
});

function fromLowerFull(L) { return L.map((row, i) => row.map((v, j) => (j <= i ? v : L[j][i]))); }
