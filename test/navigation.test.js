// Which job comes next (src/ui/navigation.js), over a published list with side jobs and a hidden job.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, blankFramesJob, blankJob } from '../src/ui/save-format.js';
import { acceptance, acceptedIds, chapterProgress, continueAt, nextUp, resolveLink } from '../src/ui/navigation.js';

const job = (id, chapter, kind = 'main', frames = true) => ({ id, chapter, main: kind === 'main', hidden: kind === 'hidden', frames });
const JOBS = [
  job('dot', 1), job('norm', 1, 'side'), job('times', 1), job('draft', 1, 'hidden'),
  job('triangle', 2), job('lower', 2, 'side'), job('length', 2, 'side', false),
];
const id = (j) => j?.id ?? null;
const accept = (save, name) => { (save.frames.jobs[name] ||= blankFramesJob()).accepted = { slot: 0 }; };

test('a fresh save: three jobs of the main line, then the rest of the chapter, then the board', () => {
  const save = blank();
  const seen = [];
  let last = null;
  for (let at = continueAt(JOBS, acceptedIds(save, JOBS), last); at; at = nextUp(JOBS, acceptedIds(save, JOBS), last)) {
    seen.push(last = at.id);
    assert.equal(id(continueAt(JOBS, acceptedIds(save, JOBS), last)), last, 'Continue returns to an unfinished job');
    if (at.frames) accept(save, last); else (save.jobs[last] ||= blankJob()).solved = true;
  }
  assert.deepEqual(seen, ['dot', 'times', 'triangle', 'lower', 'length', 'norm']);
  assert.equal(continueAt(JOBS, acceptedIds(save, JOBS), last), null);
});

test('Next from a side job or after a jump returns to the main line', () => {
  assert.equal(id(nextUp(JOBS, new Set(['dot', 'norm']), 'norm')), 'times');
  assert.equal(id(nextUp(JOBS, new Set(['lower']), 'lower')), 'dot');
  assert.equal(id(nextUp(JOBS, new Set(['triangle']), 'triangle')), 'dot', 'wraps to what was passed over');
  assert.equal(id(nextUp(JOBS, new Set(), 'dot')), 'times', 'an unfinished job can be passed over');
  assert.equal(id(continueAt(JOBS, new Set(['dot']), 'dot')), 'times');
  assert.equal(id(continueAt(JOBS, new Set(), 'draft')), 'dot', 'the last job has been hidden since');
  assert.equal(nextUp([], new Set()), null);
});

test('Continue opens the first main-line job still to do, wherever the player was last', () => {
  assert.equal(id(continueAt(JOBS, new Set(['dot']), 'triangle')), 'times', 'a jump ahead does not move it');
  assert.equal(id(continueAt(JOBS, new Set(['dot']), 'norm')), 'times', 'nor does a side job');
  assert.equal(id(continueAt(JOBS, new Set(['dot', 'times', 'triangle']), 'norm')), 'norm', 'main line done: back to the last job');
  assert.equal(id(continueAt(JOBS, new Set(['dot', 'times', 'triangle', 'norm']), 'norm')), 'lower');
});

test('a job accepted in the old language is still to do once it is a Frames job', () => {
  const save = blank();
  save.jobs.dot = { ...blankJob(), solved: true };
  save.jobs.length = { ...blankJob(), solved: true };
  assert.deepEqual(acceptance(save, JOBS[0]), { accepted: false, old: true });
  assert.deepEqual([...acceptedIds(save, JOBS)], ['length']);
  assert.equal(id(continueAt(JOBS, acceptedIds(save, JOBS), 'length')), 'dot');
});

test('links: any published job opens, a hidden or unknown one gives the board and says why', () => {
  assert.deepEqual(resolveLink(JOBS, 'triangle'), { job: JOBS[4], notice: null });
  assert.equal(resolveLink(JOBS, 'draft').job, null);
  assert.match(resolveLink(JOBS, 'draft').notice, /not in the game at present/);
  assert.match(resolveLink(JOBS, 'nonsense').notice, /no job at this link/);
});

test('progress per chapter leaves hidden jobs out', () => {
  assert.deepEqual(chapterProgress(JOBS, new Set(['dot', 'norm', 'draft'])), [
    { chapter: 1, main: { done: 1, total: 2 }, side: { done: 1, total: 1 } },
    { chapter: 2, main: { done: 0, total: 1 }, side: { done: 0, total: 2 } },
  ]);
});
