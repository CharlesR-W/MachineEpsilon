// Chapter 7 · Compression: stated families hold on every deck, rankone is only handed plates its
// card covers, and no method is named too early.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession } from '../src/engine/index.js';
import { jobById } from '../src/jobs/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { singularValues } from '../src/jobs/ch04-right-angles.js';
import { leadingShare, layerShares } from '../src/jobs/ch07-compression.js';
import { calls, inRange, METHOD_NAMES } from './helpers-ch04.js';
import { cardText } from '../src/jobs/card.js';
import { checkChapterText } from './helpers-text-ch06-07.js';
import { jobs as CH7 } from '../src/jobs/ch07-compression.js';

const decksOf = (id) => {
  const job = jobById[id];
  return new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary }).decks;
};

/** The family RANK ONE's card states, for a plate A. */
function rankOneFamily(A, what) {
  const m = A.length, n = A[0].length;
  assert.ok(m >= 2 && n >= 2 && m <= 16 && n <= 16, `${what}: shape`);
  const big = Math.max(...A.flat().map(Math.abs));
  assert.ok(big <= 1e5 && big >= 1e-20, `${what}: figures (largest ${big})`);
  const s = singularValues(A);
  assert.ok(s[1] <= 0.95 * s[0], `${what}: no leading pattern (${s[1] / s[0]})`);
  assert.ok(leadingShare(A) >= 1e-3, `${what}: the leading pattern does not run through the plate (${leadingShare(A)})`);
}

test('chapter 7: no method named in a title, brief or early memo', () => {
  for (const id of ['rank-one', 'rank-k']) {
    const job = jobById[id];
    for (const re of METHOD_NAMES) {
      assert.ok(!re.test(job.title) && !re.test(cardText(job.brief)), `${id}: title or brief names ${re}`);
      job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${id}: memo ${i + 1} names ${re}`));
    }
  }
});

test('chapter 7: every deck lies in the family its card states', () => {
  for (const d of decksOf('rank-one')) rankOneFamily(d.inputs.A, `rank-one '${d.name}'`);
  for (const d of decksOf('rank-k')) assert.equal(rankKFamily(d.inputs.A, d.dims), '', `rank-k '${d.name}'`);
});

/** '' if A and k lie in the family RANK K's card states, else what fails. */
function rankKFamily(A, { m, n, k }) {
  if (!(m <= 16 && n <= 16 && k <= 5 && k < m && k < n)) return 'shape';
  if (!(A.flat().every(inRange(1e-3, 1e3)) && A.flat().some((x) => x !== 0))) return 'figures';
  const s = singularValues(A);
  for (let j = 0; j < k; j++) if (!(s[j + 1] <= 0.9 * s[j])) return `layers ${j + 1} and ${j + 2} not separated`;
  if (!(s[k - 1] >= 1e-2 * s[0])) return 'the k-th layer is too faint';
  const sh = layerShares(A, k), j = sh.findIndex((x) => !(x >= 1e-2));
  return j < 0 ? '' : `layer ${j + 1} does not run through what is left (${sh[j]})`;
}

test('chapter 7: the review\'s witnesses against RANK K lie outside its card', () => {
  // each made the intended hand rankone a plate outside RANK ONE's card (or fail outright)
  const witnesses = [
    { A: [[1, 1, 0], [0, 0, 1.2], [0, 0, 0]], k: 2 },
    { A: [[3, 2, 0], [2, 2, 0], [0, 0, 0.0440656]], k: 2 },
    { A: [[-331.8703, 164.9578, -295.03, 255.6866, -234.2261, 154.462, -269.5758, 137.2266],
      [-14.1782, 37.13728, -25.15751, -7.871177, 0.0102555, 13.04954, -38.39715, 7.948957],
      [-176.3781, -192.6918, -39.7383, 311.4689, -217.3733, 22.35243, 107.0721, 53.4302],
      [-177.5739, 180.3339, -196.3241, 79.13671, -94.82164, 102.2831, -226.5076, 79.84167],
      [142.814, 111.3585, 50.87324, -224.1737, 161.2283, -27.63529, -46.70286, -46.39759],
      [-144.9707, -50.42879, -77.74575, 188.385, -142.9083, 41.37375, -8.406913, 51.43098],
      [17.65276, 282.5079, -105.9175, -195.9634, 109.0226, 53.89774, -245.7761, 12.95525],
      [27.24645, 449.6789, -169.1941, -311.0481, 172.7572, 86.07719, -391.5487, 20.95659]], k: 3 },
  ];
  for (const { A, k } of witnesses) assert.notEqual(rankKFamily(A, { m: A.length, n: A[0].length, k }), '');
});

test('chapter 7: RANK K hands rankone only plates within its card', () => {
  for (const { deck, args } of calls('rank-k', 'rankone')) rankOneFamily(args.A, `rankone in '${deck}'`);
});

test('chapter 7: RANK K genuinely calls RANK ONE', () => {
  const job = jobById['rank-k'];
  assert.deepEqual(new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary }).libraryUsed, ['rankone']);
});

test('chapter 7: deck names, deck references, plain acceptance and syntax examples', () => checkChapterText(CH7));
