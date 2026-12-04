// Chapter 5 · Resonance: the cards' promises about their decks, the turn's promise to SPECTRUM,
// and the desk native of FAST.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, JobSession, ref, Real, fp } from '../src/engine/index.js';
import { jobById } from '../src/jobs/index.js';
import { referenceLibrary, libraryWith } from '../src/jobs/library.js';
import { jobs as CH5, helpers } from '../src/jobs/ch05-resonance.js';
import { cardText } from '../src/jobs/card.js';
import { checkPlayerText } from './helpers-ch04.js';

const NAMES = [/power (method|iteration)/i, /rayleigh/i, /inverse iteration/i, /jacobi/i, /householder/i, /\bQR\b/,
  /wilkinson/i, /sturm/i, /bisection/i, /givens/i, /lanczos/i, /hessenberg/i, /tridiagonal/i];

const decksOf = (id) => new JobSession(jobById[id], {}, { library: referenceLibrary }).decks;
const isSym = (A) => A.every((row, i) => row.every((v, j) => v === A[j][i]));
const values = (A) => ref.symEig(A).values.slice().sort((a, b) => a - b);

test('Chapter 5: no method named in a title, brief or early memo', () => {
  for (const job of CH5) {
    for (const re of NAMES) {
      assert.ok(!re.test(job.title) && !re.test(cardText(job.brief)), `${job.id}: brief names ${re}`);
      job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
    }
  }
});

test('Chapter 5: every deck is symmetric and inside its card', () => {
  for (const job of CH5.filter((j) => j.id !== 'no-shear')) {
    for (const d of decksOf(job.id)) assert.ok(isSym(d.inputs.A), `${job.id} '${d.name}' is not symmetric`);
  }
  for (const [id, ratio] of [['dominant', 1.25], ['quotient', 1.1]]) {
    for (const d of decksOf(id)) {
      const mags = values(d.inputs.A).map(Math.abs).sort((a, b) => b - a);
      if (mags.length > 1) assert.ok(mags[0] >= ratio * mags[1] * (1 - 1e-12), `${id} '${d.name}': lead ${mags[0] / mags[1]}`);
    }
  }
  for (const d of decksOf('nearest')) {
    const { A, mu } = d.inputs;
    const dist = values(A).map((l) => Math.abs(l - mu)).sort((a, b) => a - b);
    assert.ok(dist[0] >= 1e-5 * ref.normFro(A), `nearest '${d.name}': mu too close`);
    if (dist.length > 1) assert.ok(dist[0] <= 0.4 * dist[1], `nearest '${d.name}': ratio ${dist[0] / dist[1]}`);
  }
  for (const d of decksOf('fast')) {
    const { A, s } = d.inputs;
    const { vectors } = ref.symEig(A);
    const ns = ref.norm2(s);
    // the smallest angle between s and an eigenvector (columns of `vectors`)
    const cosines = A.map((_, k) => Math.abs(ref.dot(s, A.map((__, i) => vectors[i][k]))) / ns);
    const best = Math.acos(Math.min(1, Math.max(...cosines))) * 180 / Math.PI;
    assert.ok(best < 25, `fast '${d.name}': sketch ${best.toFixed(1)}° from the nearest shape`);
  }
});

test('Chapter 5: a turn with |s| > c, rejected by NO SHEAR, breaks SPECTRUM', () => {
  const r = runJob(jobById.spectrum, jobById.spectrum.solutions.intended.sources,
    { library: libraryWith(jobById['no-shear'].solutions['the larger root'].sources) });
  assert.equal(r.passed, false, 'SPECTRUM passed with the larger-root turn');
});

test('FAST: the desk solves (A − sigma·I)x = b, and answers even on an exact eigenvalue', () => {
  const job = jobById.fast;
  const deck = new JobSession(job, {}, { library: referenceLibrary }).decks[0];
  const n = deck.inputs.A.length;
  // ask the desk once with a shift away from the spectrum, and copy the answer into v
  const sigma = values(deck.inputs.A).at(-1) + 1;
  const src = `shifted(${sigma}, s, v)\nlambda = 0\n`;
  const session = new JobSession(job, { polish: src }, { library: referenceLibrary });
  const dr = session.startDeck(0);
  dr.run();
  const v = dr.arrays.get('v');
  const x = Array.from({ length: n }, (_, i) => v.value(i + 1));
  const back = ref.matvec(deck.inputs.A.map((row, i) => row.map((a, j) => a - (i === j ? sigma : 0))), x);
  assert.ok(ref.relError(back, deck.inputs.s) < 1e-6, `desk answer does not solve the system (${ref.relError(back, deck.inputs.s)})`);
  // a diagonal table, shifted by its own first entry, has no inverse: the desk moves sigma a hair and answers
  const diag = { ...job, tests: () => [{ name: 'diagonal', dims: { n: 2 }, inputs: { A: [[2, 0], [0, 5]], s: [1, 0.1] } }] };
  const r = runJob(diag, { polish: 'shifted(2, s, v)\nlambda = 2\nv = v / sqrt(dot(v, v))\n' }, { library: referenceLibrary });
  assert.ok(!r.decks[0].fault, 'the desk faulted on an exact eigenvalue');
  assert.equal(r.passed, true, 'one nudged solve from a good sketch gives the shape');
});

test('Chapter 5: the wanted shape is never at right angles to the trial column, and FAST keeps its promise', () => {
  for (const id of ['dominant', 'quotient']) {
    for (const d of decksOf(id)) {
      const vals = values(d.inputs.A), lead = vals.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
      assert.ok(helpers.trialAngle(d.inputs.A, lead) < 80, `${id} '${d.name}': ${helpers.trialAngle(d.inputs.A, lead)}°`);
    }
  }
  for (const d of decksOf('nearest')) {
    const { A, mu } = d.inputs;
    const near = values(A).reduce((a, b) => (Math.abs(b - mu) < Math.abs(a - mu) ? b : a));
    assert.ok(helpers.trialAngle(A, near) < 80, `nearest '${d.name}'`);
  }
  for (const d of decksOf('fast')) {
    const { A, s } = d.inputs;
    const vals = values(A);
    for (let k = 1; k < vals.length; k++) assert.ok(vals[k] > vals[k - 1], `fast '${d.name}': repeated eigenvalue`);
    assert.ok(A.flat().every((x) => x === 0 || (Math.abs(x) >= 1e-4 && Math.abs(x) <= 10)), `fast '${d.name}': figures`);
    const { vectors } = ref.symEig(A);
    const cos = A.map((_, k) => Math.abs(ref.dot(s, ref.column(vectors, k))) / ref.norm2(s));
    const k = cos.indexOf(Math.max(...cos));
    const lam = ref.symEig(A).values[k];
    assert.ok(helpers.quotientRatio(A, s, lam) <= helpers.FAST_RATIO, `fast '${d.name}': quotient ratio`);
  }
});

/** Every call a job's intended solution makes to routine `name`, with the scalar arguments on entry. */
function scalarCalls(id, name) {
  const job = jobById[id];
  const session = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
  const out = [];
  session.decks.forEach((deck, i) => {
    const run = session.startDeck(i, { tracing: false });
    const bp = new Set([`${name}:1`]);
    while (!run.finished) {
      run.run({ breakpoints: bp });
      if (run.finished) break;
      if (run.state().position.routine !== name) continue;
      const args = {};
      for (const sc of run.frame().scalars) if (sc.role === 'in') args[sc.name] = Number(sc.value);
      out.push({ deck: deck.name, args });
    }
  });
  return out;
}

test('Chapter 5: SPECTRUM hands NO SHEAR only what its card promises', () => {
  // the card's family with a decade to spare: b zero or 1e-29 .. 1e29; a and d at most 1e29
  const inRange = (x) => x === 0 || (Math.abs(x) >= 1e-29 && Math.abs(x) <= 1e29);
  const seen = scalarCalls('spectrum', 'axes');
  assert.ok(seen.length > 0, 'SPECTRUM never called axes');
  for (const { deck, args } of seen) {
    assert.ok(Number.isFinite(args.b) && inRange(args.b), `spectrum '${deck}': b = ${args.b}`);
    for (const k of ['a', 'd']) assert.ok(Math.abs(args[k]) <= 1e29, `spectrum '${deck}': ${k} = ${args[k]}`);
  }
});

test('Chapter 5: no deck is a zero table, and a zero plate demands exactly zero shear', () => {
  for (const job of CH5.filter((j) => j.id !== 'no-shear')) {
    for (const d of decksOf(job.id)) assert.ok(d.inputs.A.flat().some((x) => x !== 0), `${job.id} '${d.name}' is all zero`);
  }
  const zero = (src) => runJob({ ...jobById['no-shear'], tests: () => [{ name: 'zero', inputs: { a: 0, b: 0, d: 0 } }] },
    { axes: src }, { library: referenceLibrary }).passed;
  assert.equal(zero(jobById['no-shear'].solutions.intended.sources.axes), true, 'the exact turn is rejected');
  assert.equal(zero('c = 0.8\ns = 0.6\n'), true, 'any turn leaves a zero plate unsheared');
});

test('Chapter 5: a MIRROR that only just meets its card still serves THREE DIAGONALS and SPECTRUM, LARGER', () => {
  // the length by bisection, stopped at 4e-5 and taking the upper end: MIRROR passes it at about 0.88 of its tolerance
  // (MIRROR's tolerance is now 5e-5; this is also filed as MIRROR's 'length by halving' solution)
  const base = jobById.mirror.solutions.intended.sources.mirror;
  assert.ok(base.includes('s = sqrt(dot(x, x))'), 'MIRROR’s reference no longer has the line this test replaces');
  const rough = base.replace('s = sqrt(dot(x, x))', 'g = dot(x, x)\nl = abs(x[1])\nfor i = 2 to n\n  l = max(l, abs(x[i]))\nh = l * n\n'
    + 'while h - l > 0.00004 * l\n  z = (h + l) / 2\n  if z * z > g\n    h = z\n  else\n    l = z\ns = h');
  assert.equal(runJob(jobById.mirror, { mirror: rough }, { library: referenceLibrary }).passed, true, 'MIRROR rejects the rough length');
  for (const id of ['three-diagonals', 'spectrum-larger']) {
    const r = runJob(jobById[id], jobById[id].solutions.intended.sources, { library: libraryWith({ mirror: rough }) });
    assert.equal(r.passed, true, `${id} with the rough MIRROR: error ${r.error}`);
  }
});

test('Chapter 5: deck names, card fields, notes and hint deck references follow the rework interfaces', () => {
  checkPlayerText(CH5, NAMES);
});
