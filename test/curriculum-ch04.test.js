// Chapter 4 · Right angles: stated families hold on every deck, the library routines are only
// ever handed what their own cards promise to handle, and no method is named too early.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob, ref } from '../src/engine/index.js';
import { jobById } from '../src/jobs/index.js';
import { referenceLibrary, libraryWith } from '../src/jobs/library.js';
import { apartness, parallelism, leastSquares } from '../src/jobs/ch04-right-angles.js';
import { calls, inRange, METHOD_NAMES, checkPlayerText } from './helpers-ch04.js';
import { cardText, isCardV2 } from '../src/jobs/card.js';
import { chapter } from '../src/jobs/ch04-right-angles.js';

const CH4 = ['survey', 'square-up', 'nearly-parallel', 'curve', 'mirror', 'mirrors', 'turn', 'staircase'];
const decksOf = (id) => {
  const job = jobById[id];
  return new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary }).decks;
};

test('chapter 4: no method named in a title, card, intro or early hint', () => {
  for (const re of METHOD_NAMES) assert.ok(!re.test(chapter.intro), `chapter intro names ${re}`);
  for (const id of CH4) {
    const job = jobById[id];
    const intro = (job.intro || []).map((i) => `${i.name}\n${i.text}\n${i.code}`).join('\n');
    for (const re of METHOD_NAMES) {
      assert.ok(!re.test(job.title) && !re.test(cardText(job.brief)) && !re.test(intro), `${id}: title, card or intro names ${re}`);
      job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${id}: hint ${i + 1} names ${re}`));
    }
  }
});

test('chapter 4: every deck lies in the family its card states', () => {
  for (const d of decksOf('survey')) {
    const { m, n } = d.dims;
    assert.ok(n < m && m <= 12 && n <= 5, `survey '${d.name}' shape`);
    assert.ok(apartness(d.inputs.A) <= 8, `survey '${d.name}': columns too close (${apartness(d.inputs.A)})`);
    assert.ok(d.inputs.b.some((x) => x !== 0), `survey '${d.name}': b all zero`);
    assert.ok(d.inputs.A.flat().some((x) => x !== 0), `survey '${d.name}': A all zero`);
  }
  for (const [id, K, M, N] of [['square-up', 10, 10, 6], ['nearly-parallel', 250, 16, 8], ['mirrors', 100, 10, 6]]) {
    for (const d of decksOf(id)) {
      const { m, n } = d.dims;
      assert.ok(n <= m && m <= M && n <= N && (id !== 'mirrors' || n < m), `${id} '${d.name}' shape`);
      const k = parallelism(d.inputs.A);
      assert.ok(k <= K, `${id} '${d.name}': columns nearly parallel beyond the card (${k})`);
    }
  }
  for (const d of decksOf('curve')) {
    const { m, n } = d.dims, { t, y } = d.inputs;
    assert.ok(n <= 8 && n + 2 <= m && m <= 16, `curve '${d.name}' shape`);
    t.forEach((x, i) => assert.equal(x, Number((-1 + (2 * i) / (m - 1)).toPrecision(6)), `curve '${d.name}': t not evenly spaced`));
    const A = t.map((x) => Array.from({ length: n }, (_, j) => x ** j));
    const c = leastSquares(A, y), big = Math.max(...y.map(Math.abs));
    assert.ok(big > 0, `curve '${d.name}': y all zero`);
    const miss = Math.max(...ref.residual(A, c, y).map(Math.abs));
    assert.ok(miss <= 0.01 * big, `curve '${d.name}': the best curve misses a reading by ${miss / big} of the largest`);
  }
  for (const d of decksOf('mirror')) assert.ok(d.dims.n >= 2 && d.dims.n <= 10 && d.inputs.x.some((v) => v !== 0), `mirror '${d.name}'`);
  for (const d of decksOf('turn')) assert.ok(d.inputs.k >= 0 && d.inputs.k < d.dims.n && d.dims.n <= 12, `turn '${d.name}'`);
  for (const d of decksOf('staircase')) {
    const H = d.inputs.H, n = d.dims.n;
    assert.ok(n >= 2 && n <= 12, `staircase '${d.name}' size`);
    H.forEach((row, i) => row.forEach((v, j) => assert.ok(i <= j + 1 || v === 0, `staircase '${d.name}': H[${i}, ${j}] below the staircase`)));
  }
});

test('chapter 4: library routines are handed only what their cards promise', () => {
  // MIRRORS -> mirror: 2 to 10 figures, not all zero, each zero or within 1e-30 .. 1e30
  for (const { args } of calls('mirrors', 'mirror')) {
    const x = args.x;
    assert.ok(x.length >= 2 && x.length <= 10 && x.some((v) => v !== 0) && x.every(inRange(1e-30, 1e30)), `mirror handed ${x}`);
  }
  // CURVE -> orthonorm: within NEARLY PARALLEL's card
  for (const { args } of calls('curve', 'orthonorm')) {
    const A = args.A;
    assert.ok(A.length <= 16 && A[0].length <= 8 && A[0].length <= A.length, 'orthonorm shape');
    assert.ok(A.flat().every(inRange(1e-10, 1e3)), 'orthonorm figures');
    assert.ok(parallelism(A) <= 250, `orthonorm handed columns at ${parallelism(A)}`);
  }
  // SURVEY -> gsolve: SMALL PIVOT's card
  for (const { args } of calls('survey', 'gsolve')) {
    assert.ok(args.A.length <= 8, 'gsolve size');
    assert.ok(args.A.flat().every(inRange(1e-16, 1e6)) && args.b.every(inRange(1e-16, 1e6)), 'gsolve figures');
    assert.ok(ref.cond1(args.A) < 1e4, `gsolve handed a nearly singular table (${ref.cond1(args.A)})`);
  }
  // STAIRCASE -> turn: TURN's card
  for (const { args } of calls('staircase', 'turn')) {
    assert.ok(args.x.length <= 12 && args.k >= 0 && args.k < args.x.length, 'turn shape');
    assert.ok([...args.x, ...args.y].every(inRange(1e-200, 1e200)), 'turn figures');
  }
});

test('chapter 4: the reference library composes down the chapter', () => {
  // the later jobs genuinely call the earlier ones
  const used = (id) => new JobSession(jobById[id], jobById[id].solutions.intended.sources, { library: referenceLibrary }).libraryUsed.sort();
  assert.deepEqual(used('curve'), ['orthonorm']);
  assert.deepEqual(used('mirrors'), ['mirror']);
  assert.deepEqual(used('staircase'), ['rotate', 'turn']);
  assert.ok(used('survey').includes('gsolve'));
});

test('chapter 4: a mirror whose v[0] is zero or vanishingly small is refused, because MIRRORS cannot file it', () => {
  // True mirrors across (or nearly across) the second axis pass everything else MIRROR checks, but
  // MIRRORS divides by v[0] and keeps β·v[0]²; MIRROR's card therefore requires |v[0]| ≥ 1e-100·|v|.
  // Keep both halves of each case together.
  for (const label of ['turned across the second axis', 'turned nearly across the second axis']) {
    const sol = jobById.mirror.solutions[label];
    assert.equal(sol.expect, 'fail');
    const r = runJob(jobById.mirrors, jobById.mirrors.solutions.intended.sources, { library: libraryWith({ mirror: sol.sources.mirror }) });
    const deck = r.decks.find((d) => d.name === 'already triangular');
    assert.ok(!deck.ok, `MIRRORS now files '${label}': MIRROR's card can be relaxed`);
  }
});

test('chapter 4: every job has a v2 card, and the chapter intro is at most two sentences', () => {
  for (const id of CH4) assert.ok(isCardV2(jobById[id].brief), `${id}: card is not v2`);
  const sentences = chapter.intro.replace(/<[^>]+>/g, '').split(/[.!?](?:\s|$)/).filter((x) => x.trim());
  assert.ok(sentences.length <= 2, `chapter intro has ${sentences.length} sentences`);
});

test('chapter 4: deck names, cards, intro items and hint deck references follow the redesign interfaces', () => {
  checkPlayerText(CH4.map((id) => jobById[id]), METHOD_NAMES);
});
