// Chapter 3 · Trust: claims made by the cards and memos, and residual's promise to later callers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, JobSession, makeRng, ref } from '../src/engine/index.js';
import { jobById } from '../src/jobs/index.js';
import { referenceLibrary, libraryWith } from '../src/jobs/library.js';
import { rowError } from '../src/jobs/util.js';
import { machine, MAT, VEC } from './helpers.js';
import { cardText } from '../src/jobs/card.js';
import { checkV2Text } from './helpers-text-ch02-03-07.js';

const CH3 = ['residue', 'refine', 'suspect'].map((id) => jobById[id]);
const NAMES = [/hager/i, /iterative refinement/i, /condition estimat/i, /residual correction/i, /wilkinson/i];

test('Chapter 3: no method named in a title, brief or early memo', () => {
  for (const job of CH3) {
    for (const re of NAMES) {
      assert.ok(!re.test(job.title) && !re.test(cardText(job.brief)), `${job.id}: brief names ${re}`);
      job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
    }
  }
});

test('Chapter 3: v2 cards, hints that name real decks, intro examples that compile', () => checkV2Text(CH3));

for (const [label, lib] of [
  ['reference', referenceLibrary],
  ['term by term', libraryWith(jobById.residue.solutions['term by term in the accumulator'].sources)],
]) {
  test(`RESIDUE: residual (${label}) is accurate for a six-figure caller with a tall table`, () => {
    const rng = makeRng('residual-reuse');
    for (const [m, n] of [[12, 4], [5, 5], [1, 1]]) {
      const A = Array.from({ length: m }, () => Array.from({ length: n }, () => Number(rng.uniform(-9, 9).toPrecision(6))));
      const b = Array.from({ length: m }, () => Number(rng.uniform(-9, 9).toPrecision(6)));
      const At = ref.transpose(A);
      const x = ref.solve(ref.matmul(At, A), ref.matvec(At, b)).map((v) => Number(v.toPrecision(6)));
      const out = machine('residual(A, x, b, r)\n', {
        p: 6, dims: { m, n }, jobLibrary: ['residual'], library: lib,
        params: [MAT('A', 'in', ['m', 'n']), VEC('x', 'in', ['n']), VEC('b', 'in', ['m']), VEC('r', 'out', ['m'])],
        inputs: { A, x, b, r: new Array(m).fill(5) },
      });
      assert.equal(out.fault, null);
      const exact = ref.residual(A, x, b);
      out.mem.r.forEach((ri, i) => {
        const scale = Math.abs(b[i]) + A[i].reduce((s, a, j) => s + Math.abs(a * x[j]), 0);
        assert.ok(Math.abs(ri - exact[i]) <= 1e-5 * Math.abs(exact[i]) + 1e-10 * scale, `m=${m} n=${n} row ${i}`);
      });
    }
  });
}

test('REFINE: the plain answer to sensitive, 2 by 2 balances well enough for SMALL PIVOT', () => {
  const job = jobById.refine;
  const s = new JobSession(job, job.solutions.naive.sources, { library: referenceLibrary });
  for (const name of ['sensitive, 2 by 2', 'sensitive, 3 by 3']) {
    const run = s.startDeck(s.decks.findIndex((d) => d.name === name), { tracing: false });
    run.run();
    assert.equal(run.result.ok, false);
    assert.ok(rowError(run.loaded.A, run.snapshot().x, run.loaded.b) <= 0.03, name);
  }
});

test('SUSPECT: every deck lies in the family the card states (κ at most 2000)', () => {
  const s = new JobSession(jobById.suspect, jobById.suspect.solutions.intended.sources, { library: referenceLibrary });
  for (const d of s.decks) {
    const k = ref.cond1(d.inputs.A);
    assert.ok(k >= 1 && k <= 2000, `${d.name}: κ = ${k}`);
  }
});

test('REFINE: every deck lies in the family the card states (κ at most 300, answer at most 10^6)', () => {
  const s = new JobSession(jobById.refine, jobById.refine.solutions.intended.sources, { library: referenceLibrary });
  for (const d of s.decks) {
    assert.ok(ref.cond1(d.inputs.A) <= 300, d.name);
    assert.ok(ref.normInf(ref.solve(d.inputs.A, d.inputs.b)) <= 1e6, `${d.name}: answer too large`);
  }
});

test('SUSPECT: computing every column of the inverse is ruled out by time, not by accuracy', () => {
  const job = jobById.suspect;
  const r = runJob(job, job.solutions['every column'].sources, { library: referenceLibrary });
  for (const d of r.decks) assert.ok(d.ok || d.fault?.kind === 'cycle-cap', d.name);
});
