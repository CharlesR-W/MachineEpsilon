// The language's messages keep to what the job offers: a piece of advice never names a sign, a loop or a
// block the job does not have, and a name with nothing in it is told where its first number goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { jobById, decksOf } from '../src/frames/jobs.js';
import { testRun } from '../src/frames/judge.js';

const loop = (of, how, ...orders) => ({ kind: 'loop', of, how, dir: 'fwd', range: 'all', orders });
const once = (...orders) => ({ kind: 'once', orders });
const repeat = (times, ...orders) => ({ kind: 'repeat', times, orders });
/** The reason of the fault a program meets on the job's first test (the place in front is left out). */
function reason(id, ...sheet) {
  const job = jobById(id), run = testRun(job, sheet, decksOf(job)[0]);
  run.finish();
  return run.verdict().message.replace(/^(?:Step|Block) .*?: /, '');
}

test('a name with no number: told where the first one goes, by the block it is used in and what the job offers', () => {
  assert.equal(reason('dot', loop('x', 'rows', 's += x.here * y.here')), 's holds no number yet. Give it one before the loop, for example s = 0');
  assert.equal(reason('dot', once('s = t')), 't holds no number yet. Give it one first, for example t = 0');
  assert.equal(reason('relax', repeat(3, 'x = t * x')), 't holds no number yet. Give it one before the repeat, for example t = 0');
  // TIMES has no block for steps outside a loop
  assert.equal(reason('times', loop('A', 'rows', 'y.here = s')), 's holds no number yet. Give it one in an earlier step, for example s = 0');
});

test('a product with no meaning: the advice names only products the job offers', () => {
  assert.equal(reason('dot', once('s = x * y')), 'a column of 1 times a column of 1 is not defined. In this job, multiply them one entry at a time, in a loop');
  assert.equal(reason('dot', once("s = x' * y")), 'this job does not offer a row × a column. Write it with a loop, one entry at a time');
  const times = reason('times', loop('A', 'rows', 'y.here = A.here * A.here'));
  assert.match(times, /Transpose one of them with ᵀ \(type '\): a row × a column is a number\. The loop over the rows of A cuts A by rows: A\.here is its current row$/);
  assert.match(reason('eliminate', once('A = b * b')), /a row × a column is a number, a column × a row is a whole matrix$/);
});

test('"here" alone: the programs that take a row are named only where the job offers them', () => {
  assert.equal(reason('dot', loop('x', 'rows', 's = here')), '"here" alone is not a number. A part is written with its array, as in x.here');
  assert.match(reason('small-pivot', loop('A', 'diag', 's = here')), /^"here" alone names a row or column for swaprows\. A part is written with its array, as in A\.here$/);
});

test('a call given something that is not an array says what it was given', () => {
  assert.equal(reason('lower', once("backsolve(L', b, x)")), "backsolve cannot take a transposed array. Work with L' in a loop instead");
  assert.equal(reason('rank-one', once("lam = dominant(A', v)")), "dominant cannot take a transposed array. Pass A itself, or store its transpose first, as in T = A', and pass T");
  assert.equal(reason('lower', once('backsolve(2 * L, b, x)')), 'backsolve wants a matrix for U: an array or a part of one, not a formula');
  assert.equal(reason('lower', once('backsolve(Z, b, x)')), 'backsolve wants a matrix for U: an array or a part of one, and no array is called Z');
  assert.equal(reason('lower', once('s = backsolve(L, b, x)')), 'backsolve gives no number: write it as a step of its own, for example backsolve(U, b, x)');
});
