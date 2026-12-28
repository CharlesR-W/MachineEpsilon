// A failing test says which requirement failed and where (API.md §4 "Check": parts): each job judged by a
// check with several requirements names them, and a deliberately wrong program for each requirement is
// reported by that requirement's name. The screen's one sentence for a test (frames-adapter resultText):
// "Passed …" or "Failed: …", the error as "N× the allowance". A malformed part never changes a verdict.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeJob } from '../src/frames/judge.js';
import { JOBS, jobById } from '../src/frames/jobs.js';
import { V } from '../src/frames/kit.js';
import { resultText, failReason, reasonKey, partsSentence } from '../src/ui/frames-adapter.js';
import { fmtTimes, fmtCount, fmtQty } from '../src/ui/format.js';

const sheetOf = (job, name) => structuredClone(job.solutions[name].sheet ?? job.solutions[name]);
/** Replace one step (exactly) everywhere in a sheet. */
const swap = (sheet, from, to) => JSON.parse(JSON.stringify(sheet).split(JSON.stringify(from)).join(JSON.stringify(to)));
const once = (...orders) => ({ kind: 'once', orders });
const after = (...blocks) => (s) => [...s, ...blocks];
/** The part a failing test is reported by: the largest over the allowance. */
const worstPart = (t) => (t.parts || []).filter((p) => p.error > 1).sort((a, b) => b.error - a.error)[0];

// [job, the requirement's name, the wrong program: a solution's name, or the intended one changed]
const WRONG = [
  ['square-up', 'the columns of Q must be orthonormal', 'naive'],
  ['square-up', 'Q·R must equal A', 'measures against the old columns'],
  ['nearly-parallel', 'the columns of Q must be orthonormal', 'naive'],
  ['nearly-parallel', 'Q·R must equal A', (s) => swap(s, 'Q = A', 'Q = 2 * A')], // R twice too large
  ['mirrors', 'the reflections stored in A and beta must make an orthogonal Q', 'naive'],
  ['mirrors', 'Q·R must equal the A you were given, R being what is left on and above the diagonal of A', 'first column only'],
  ['mirrors', 'b must end as Qᵀ·b, the same reflections applied to b', 'b left alone'],
  ['turn', 'c² + s² must be 1', (s) => ({ ...s, givens: [...s.givens, once('c = 2 * c', 's = 2 * s')] })],
  ['turn', 'the entry of y that b came from must become 0', 'guarded for nothing to turn'],
  ['turn', 'rotate(u, w, c, s) must make u into c·u + s·w and w into c·w − s·u', 'turned in place'],
  ['dominant', 'v must have length 1', after(once('v = 2 * v'))],
  ['dominant', 'A·v must equal lam·v', '30 rounds'],
  ['dominant', 'lam must be the eigenvalue of A largest in absolute value', 'naive'],
  ['quotient', 'v must have length 1', after(once('v = 2 * v'))],
  ['quotient', 'A·v must equal lam·v', after({ kind: 'loop', of: 'v', how: 'rows', dir: 'fwd', range: 'all', orders: ['v.here += 0.3'] }, once('v = v / norm(v)'))],
  ['quotient', 'lam must be the eigenvalue of A largest in absolute value', '55 rounds'],
  ['nearest', 'v must have length 1', after(once('v = 2 * v'))],
  ['nearest', 'A·v must equal lam·v', 'eliminating for 8 rounds'],
  ['nearest', 'lam must be the eigenvalue of A nearest mu', 'shifted, not inverted'],
  ['fast', 'v must have length 1', after(once('v = 2 * v'))],
  ['fast', 'A·v must equal lam·v', '2 rounds'],
  ['fast', 'lam must be the eigenvalue of A whose eigenvector is nearest the direction of s', // started from A·A·s, a consistent eigenpair but another one
    (s) => s.map((b) => (b.kind === 'once' && b.orders.join() === 'v = s / norm(s)' ? once('v = A * s', 'v = A * v', 'v = A * v', 'v = v / norm(v)') : b))],
  ['no-shear', 'c² + s² must be 1', after(once('c = 2 * c', 's = 2 * s'))],
  ['no-shear', 'the rotation must make the entry off the diagonal 0', 'naive'],
  ['no-shear', '|s| must be at most c', 'larger root'],
  ['rank-one', 'u must have length 1', ['naive', after(once('u = 2 * u', 'sigma = sigma / 2'))]],
  ['rank-one', 'v must have length 1', ['naive', after(once('v = 2 * v', 'sigma = sigma / 2'))]],
  ['rank-one', 'sigma × u × vᵀ must be a best rank-one approximation of A', 'naive'],
  ['rank-k', 'the columns of U must be orthonormal', 'naive'],
  ['rank-k', 'the columns of V must be orthonormal', 'naive'],
  ['rank-k', /^for every j, the first j terms must add up to a best rank-j approximation/, ['scaled to length one again', after(once('S = 2 * S'))]],
  ['span', 'the columns of Q must be orthonormal', 'onePass'],
  ['span', 'the first column of Q must point along b', // started from b + (1, 2, 3, …)
    (s) => [once('H = 0', 'w = b', 'm = 0', 't = 0'), { kind: 'loop', of: 'w', how: 'rows', dir: 'fwd', range: 'all', orders: ['t += 1', 'w.here += t'] }, once('s = norm(w)'), ...s.slice(1)]],
  // with Q orthonormal and from b, a Q off the recurrence also breaks H's rules, by more: here it is only over
  ['span', 'A times each column of Q must be a combination of that column, the columns before it and the next one', 'naive', 'over'],
  ['span', "each column of H, down to the diagonal, must hold Q' * w, where w = A * (that column of Q)", 'oldBelow'],
  ['span', 'the entry just below the diagonal of H must be s, where the next column of Q is w / s', 'minusBelow'],
  ['span', 'the entries of H further below the diagonal must be 0', 'oldBelow', 'over'], // old numbers left in H: the column above is worse
  ['span', 'the last entry below the diagonal of H must be the length of what is left of w = A * (the last column of Q)', 'naive', 'over'],
];

const programOf = (job, how) => {
  if (typeof how === 'string') return sheetOf(job, how);
  if (Array.isArray(how)) return how[1](sheetOf(job, how[0]));
  return how(sheetOf(job, job.solutions.intended ? 'intended' : Object.keys(job.solutions)[0]));
};
const cache = new Map();
const judged = (id, how, key) => {
  if (!cache.has(key)) { const job = jobById(id); cache.set(key, judgeJob(job, programOf(job, how), { jobs: JOBS })); }
  return cache.get(key);
};

test('a wrong program for each requirement of a check is reported by that requirement, on the screen\'s first line', () => {
  for (const [i, [id, name, how, only]] of WRONG.entries()) {
    const key = typeof how === 'string' ? `${id}/${how}` : `row ${i}`; // a solution judged once
    const v = judged(id, how, key);
    const is = (n) => (typeof name === 'string' ? n === name : name.test(n));
    if (only === 'over') { assert.ok(v.tests.some((t) => !t.ok && t.parts?.some((p) => is(p.name) && p.error > 1)), `${id}: "${name}" is never over`); continue; }
    const hit = v.tests.find((t) => !t.ok && worstPart(t) && is(worstPart(t).name));
    assert.ok(hit, `${id}: no failing test is reported by "${name}"; failing: ${v.tests.filter((t) => !t.ok).map((t) => resultText(t)).join(' / ')}`);
    const said = resultText(hit);
    assert.ok(said.startsWith(`Failed: ${worstPart(hit).name}; `), `${id}: ${said}`);
    assert.match(said, /the error is (?:[\d,.]+|over 1,000,000)× the allowance\.$/, `${id}: ${said}`);
    for (const t of v.tests) assert.equal(t.partsError, undefined, `${id} / ${t.name}: ${t.partsError}`);
  }
});

test('SPAN, one pass of Gram–Schmidt: the player\'s screenshot now names the requirement and the columns, counted from 1', () => {
  const v = judged('span', 'onePass', 'span/onePass');
  const t = v.tests.find((x) => x.name === 'one large eigenvalue');
  assert.equal(t.ok, false);
  assert.equal(resultText(t), 'Failed: the columns of Q must be orthonormal; in columns 2 and 10 the error is 110× the allowance.');
  assert.doesNotMatch(resultText(t), /worst check|% of what is allowed/);
});

test('every check job that names its parts gives them on passing tests too, and none is malformed', () => {
  for (const id of new Set(WRONG.map(([j]) => j))) {
    const job = jobById(id), name = job.solutions.intended ? 'intended' : null;
    if (!name) continue;
    const v = judgeJob(job, sheetOf(job, name), { jobs: JOBS });
    for (const t of v.tests) {
      assert.equal(t.partsError, undefined, `${id} / ${t.name}`);
      if (t.ok) assert.ok(t.parts === undefined || t.parts.every((p) => p.error <= 1), `${id} / ${t.name}: a part over on a pass`);
    }
  }
});

// ---------- a malformed parts never fails a passing test ----------
function checkJob(check) {
  return {
    id: 'parts-proof', chapter: 0, title: 'PARTS', P: 7, params: [V('b')],
    routines: [{ name: 'empty', params: [V('b')], returns: [] }],
    limits: { stepsPerTest: 1000, stepsStated: true },
    tests: () => [{ name: 'one', dims: { n: 2 }, inputs: { b: [1, 2] } }],
    *driver(ctx) { yield* ctx.call('empty'); },
    check,
  };
}
const one = (answer) => { const job = checkJob(() => answer); return judgeJob(job, { empty: [] }, { jobs: [job] }).tests[0]; };

test('parts: well-formed parts are kept; malformed ones are dropped and named in partsError; the verdict never changes', () => {
  const good = { name: 'Q·R must equal A', error: 3, where: { columns: [1] } };
  const kept = one({ error: 3, parts: [good, { name: 'the columns of Q must be orthonormal', error: 0.5 }] });
  assert.deepEqual([kept.ok, kept.error, kept.parts.length, kept.partsError], [false, 3, 2, undefined]);
  assert.equal(resultText(kept), 'Failed: Q·R must equal A; in column 2 the error is 3× the allowance.');
  for (const parts of ['two', { name: 'x', error: 1 }, [null], [{ error: 1 }], [{ name: '', error: 1 }], [{ name: 'x', error: -1 }],
    [{ name: 'x', error: NaN }], [{ name: 'x', error: 1, where: { columns: [] } }], [{ name: 'x', error: 1, where: { rows: [-1] } }], [{ name: 'x', error: 1, where: 4 }]]) {
    for (const [answer, ok, error] of [[{ ok: true, parts }, true, 0], [{ error: 0.5, parts }, true, 0.5], [{ error: 2, parts }, false, 2]]) {
      const t = one(answer);
      assert.deepEqual([t.ok, t.error, t.checkError], [ok, error, undefined], JSON.stringify(answer));
      assert.match(t.partsError, /^parts(?:\[\d\]:| is not an array)/, JSON.stringify(parts));
      assert.equal(t.parts, undefined, JSON.stringify(parts));
    }
  }
});

// ---------- the screen's sentence for a test ----------
test('fmtTimes: one number format for error ÷ allowance', () => {
  for (const [x, s] of [[0, '0×'], [33.4, '33×'], [0.0791, '0.079×'], [1499, '1,500×'], [280000, '280,000×'], [1e6, 'over 1,000,000×'],
    [Infinity, 'over 1,000,000×'], [3e-5, 'under 0.0001×'], [1.0004, '1.0004×'], [1, '1×'], [0.25, '0.25×'], [null, '—']]) {
    assert.equal(fmtTimes(x), s, String(x));
  }
  assert.deepEqual([fmtCount(1974), fmtCount(12345), fmtCount(999)], ['1,974', '12,345', '999']);
  assert.equal(fmtQty(12345.6).includes(','), true);
});

test('resultText: Passed or Failed first; a limit, a fault, a part, else the error with what the check said', () => {
  assert.equal(resultText({ ok: true, error: 0.0791, time: 4704 }), 'Passed in 4,704 cycles; the error is 0.079× the allowance.');
  assert.equal(resultText({ ok: true, error: 0, time: 12 }), 'Passed in 12 cycles.');
  // the game's tolerance clause and the engine's own sentence give way to the one phrase
  const table = { ok: false, error: 88, message: 'Worst at x = 10: s = −0.4, sin x = −0.544. 88× the tolerance' };
  assert.equal(resultText(table), 'Failed: the error is 88× the allowance. Worst at x = 10: s = −0.4, sin x = −0.544.');
  assert.equal(resultText({ ok: false, error: 110, message: 'The answer is off by 110 times what is allowed.' }), 'Failed: the error is 110× the allowance.');
  // a name keeps its case; plain English is lowered after "Failed: "
  assert.equal(failReason({ ok: false, error: Infinity, fault: { kind: 'name' }, message: 'Step 1 of block 2: nothing is called s yet' }).startsWith('step 1 of block 2'), true);
  assert.equal(partsSentence({ ok: true, parts: [{ name: 'x', error: 4 }] }), null);
  assert.equal(partsSentence({ ok: false, error: Infinity, parts: [{ name: 'u must have length 1', error: Infinity }] }), 'u must have length 1; a result is not a finite number');
});

test('reasonKey: failing tests with the same sentence but their own numbers group together', () => {
  const a = 'the columns of Q must be orthonormal; in columns 2 and 10 the error is 110× the allowance.';
  const b = 'the columns of Q must be orthonormal; in columns 3 and 4 the error is 1,500× the allowance.';
  assert.equal(reasonKey(a), reasonKey(b));
  assert.notEqual(reasonKey(a), reasonKey('Q·R must equal A; in column 2 the error is 3× the allowance.'));
});
