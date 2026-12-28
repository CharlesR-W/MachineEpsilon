// Chapter 8 judged the game's way (src/frames/chapters/ch08.js): A hidden in every job, the game's call and
// cycle caps wherever the product is made, the 16-register machines of THREE VECTORS and SHORT MEMORY, and
// the job's own apply sealed: it works out A * x and is neither offered nor callable by name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeJob, testRun, testsOf } from '../src/frames/judge.js';
import { tilesFor } from '../src/frames/tiles.js';
import { JOBS, jobById } from '../src/frames/jobs.js';
import { jobs as ch08 } from '../src/frames/chapters/ch08.js';
import { once, loop } from '../src/frames/kit.js';

/** Run one sheet on one test of a job: { ok, kind, message, calls }. */
function runOn(id, sheet, at = 0) {
  const job = jobById(id), r = testRun(job, sheet, testsOf(job)[at], { jobs: JOBS });
  r.finish();
  const v = r.verdict();
  return { ok: v.ok, kind: v.fault?.kind, message: v.fault?.message, calls: v.calls };
}
const failed = (v) => v.tests.filter((t) => !t.ok).map((t) => `${t.name}: ${t.message}`);
/** Every verdict of a job's failing solutions: [solution, test verdict]. */
const failures = (job) => Object.entries(job.solutions || {}).filter(([, s]) => s.expect === 'fail')
  .flatMap(([name, s]) => judgeJob(job, s.sheet ?? s, { jobs: JOBS }).tests.filter((t) => !t.ok).map((t) => [name, t]));
/** The input column of each job: b or f. */
const inputOf = (job) => (job.params.some((q) => q.name === 'b') ? 'b' : 'f');
const SEALED = 'A is hidden, so apply cannot be called by name: it is how the job works out A * x. Write A * x instead, as in w = A * x';

test('chapter 8: every job hides A, and its apply is an operator, sealed: not offered, and A * x still runs it', () => {
  assert.equal(ch08.length, 8);
  for (const job of ch08) {
    assert.ok(job.params.find((q) => q.name === 'A')?.hidden, job.id);
    const { routines, operators } = tilesFor(job, {}, JOBS);
    assert.ok(!Object.hasOwn(routines, 'apply'), `${job.id}: apply is offered`);
    assert.equal(operators.apply?.sealed, 'A', job.id);
    // one product, one call of the job's own apply
    const into = job.params.some((q) => q.name === 'w') ? 'w' : 't'; // a temporary where the job has no w (registers)
    const r = runOn(job.id, [once(`${into} = A * ${inputOf(job)}`)]);
    assert.equal(r.kind, undefined, `${job.id}: ${r.message}`);
    assert.equal(r.calls.apply, 1, job.id);
  }
});

test('chapter 8: calling apply by name is one notation fault that says to write A * x, in a step, a loop and a tile', () => {
  for (const job of ch08) {
    const x = inputOf(job), r = runOn(job.id, [once(`apply(${x}, ${x})`)]);
    assert.equal(r.kind, 'notation', job.id);
    assert.equal(r.message, `Step 1 of block 1: ${SEALED}`, job.id);
    assert.equal(r.calls.apply ?? 0, 0, job.id);
  }
  const inLoop = runOn('span', [once('m = 0'), loop('Q', 'cols', ['apply(b, Q.here)'])]);
  assert.deepEqual([inLoop.kind, inLoop.message], ['notation', `Step 1 of the loop over the columns of Q, at column 1: ${SEALED}`]);
  // a tile's world has no apply either: SPAN's (sealed) is not among what its tiles may call
  const { routines } = tilesFor(jobById('one-way-flow'), {}, JOBS);
  assert.ok(!Object.hasOwn(routines.arnoldi.inner(), 'apply'));
});

test('chapter 8: no stand-ins for tiles that are earned', () => {
  const supplied = Object.fromEntries(ch08.map((j) => [j.id, Object.keys(j.natives || {}).sort()]));
  assert.deepEqual(supplied, {
    span: ['apply'], 'best-in-span': ['apply'], 'three-vectors': ['apply'], copies: ['apply'], 'claimed-and-true': ['apply'],
    'one-way-flow': ['apply'], 'short-memory': ['apply', 'gcr'], 'many-shifts': ['apply', 'shiftedCg', 'tridiagonalSolve'],
  });
  // the earned tiles the references and solutions call
  const ref = (id) => JSON.stringify(jobById(id).reference), sol = (id, name) => JSON.stringify(jobById(id).solutions[name].sheet);
  assert.match(ref('best-in-span'), /arnoldi\(A, b, Q, H\)/);
  assert.match(ref('best-in-span'), /dominant\(S, y\)/);
  assert.match(sol('copies', 'composed'), /arnoldi\(A, b, Q, H\)/);
  assert.match(ref('claimed-and-true'), /conjugateGradient\(A, r, d, /);
  for (const call of ['arnoldi(A, f, Q, H)', 'hessenbergQR(H, g)', 'backsolve(H, g, y)']) assert.ok(ref('one-way-flow').includes(call), call);
});

test('chapter 8: the game\'s caps on products, counted wherever the product is made, tiles included', () => {
  const caps = Object.fromEntries(ch08.map((j) => [j.id, j.limits?.calls?.apply ?? null]));
  assert.deepEqual(caps, {
    span: null, 'best-in-span': 10, 'three-vectors': 30, copies: 40, 'claimed-and-true': null,
    'one-way-flow': 100, 'short-memory': 200, 'many-shifts': 65,
  });
  // BEST IN SPAN: k a test (the test's own calls.apply); arnoldi spends them, one more product is over
  assert.deepEqual(testsOf(jobById('best-in-span')).map((t) => t.calls.apply), [2, 10, 10, 10, 10, 10, 10, 10, 10, 10]);
  const over = runOn('best-in-span', [once('m = arnoldi(A, b, Q, H)', 'w = A * b')]);
  assert.equal(over.kind, 'call-quota');
  assert.equal(over.message, 'Step 2 of block 1: at most 2 products with A (calls of apply) are allowed in one test, and this is number 3');
  // CLAIMED AND TRUE keeps the game's cycle cap for each test
  assert.deepEqual(testsOf(jobById('claimed-and-true')).map((t) => t.cycleCap), [190000, 520000, 690000, 1500000, 1180000]);
  const v = judgeJob(jobById('claimed-and-true'), jobById('claimed-and-true').reference, { jobs: JOBS });
  assert.ok(v.ok, failed(v).join('; '));
  assert.deepEqual(v.tests.map((t) => t.cap), [190000, 520000, 690000, 1500000, 1180000]);
  for (const t of v.tests) assert.ok(t.time <= 0.75 * t.cap, `${t.name}: ${t.time} of ${t.cap}`); // room of 25% or more
  // the other jobs keep the game's cycles per test, but ONE-WAY FLOW (the game's 3,000,000 left 7.6% of room)
  const perTest = Object.fromEntries(ch08.map((j) => [j.id, j.limits?.cyclesPerTest ?? null]));
  assert.deepEqual(perTest, {
    span: 70000, 'best-in-span': 140000, 'three-vectors': 200000, copies: 900000, 'claimed-and-true': null,
    'one-way-flow': 3300000, 'short-memory': 1200000, 'many-shifts': 2000000,
  });
});

test('THREE VECTORS: 16 registers; a basis kept in a temporary or inside a tile is stopped, the three-vector program fits', () => {
  const regs = (sheet) => runOn('three-vectors', sheet);
  const column = regs([once('z = b / norm(b)')]);
  assert.equal(column.kind, 'registers');
  assert.equal(column.message, "Step 1 of block 1: not enough registers: the temporary z, a column of 150, would take 150 numbers, and this job's machine has 16 registers beyond its memory. Keep the numbers in the job's memory");
  const basis = regs([once("Z = b * d'")]);
  assert.equal(basis.kind, 'registers');
  assert.match(basis.message, /the temporary Z, a 150 × 30 matrix, would take 4500 numbers/);
  const tile = regs([once('v = b', 'lam = dominant(A, v)')]);
  assert.equal(tile.kind, 'registers');
  assert.equal(tile.message, "Step 2 of block 1: inside dominant: not enough registers: the working arrays w, r would take 300 numbers, and this job's machine has 16 registers beyond its memory");
  const job = jobById('three-vectors');
  assert.equal(job.limits.registers, 16);
  const v = judgeJob(job, job.reference, { jobs: JOBS });
  assert.ok(v.ok, failed(v).join('; '));
  for (const t of v.tests) assert.equal(t.calls.apply, 30);
});

test('SHORT MEMORY: 16 registers; gmres (its columns its own) and a temporary are stopped, GCR(5) on lent columns fits', () => {
  const tile = runOn('short-memory', [once('gmres(A, f, u)')]);
  assert.equal(tile.kind, 'registers');
  assert.equal(tile.message, "Step 1 of block 1: inside gmres: not enough registers: the working arrays Q, H, g, y, W, r would take 22865 numbers, and this job's machine has 16 registers beyond its memory");
  const temp = runOn('short-memory', [once('t = f')]);
  assert.equal(temp.kind, 'registers');
  assert.match(temp.message, /the temporary t, a column of 144, would take 144 numbers/);
  // a product written straight into the job's memory holds nothing
  assert.equal(runOn('short-memory', [once('r = f - A * f')]).kind, undefined);
  const job = jobById('short-memory');
  assert.equal(job.limits.registers, 16);
  const v = judgeJob(job, job.reference, { jobs: JOBS });
  assert.ok(v.ok, failed(v).join('; '));
});

test('no Frames check says a slice such as Q[:, 2] to the player: columns are named, and counted from 1', () => {
  let n = 0;
  for (const job of JOBS.filter((j) => j.check)) {
    for (const [name, t] of failures(job)) {
      n++;
      for (const said of [t.message, t.label, ...(t.parts || []).map((p) => p.name)]) assert.doesNotMatch(said ?? '', /\[:|, ?:\]|\b[jk] = \d/, `${job.id}, ${name}, "${t.name}"`);
    }
  }
  assert.ok(n > 20, `${n} failing verdicts read`);
});

test('SPAN and MANY SHIFTS: the game\'s check in Frames words', () => {
  const said = (id, name) => failures(jobById(id)).filter(([s]) => s === name).map(([, t]) => t.message);
  const SPAN = /^Only [^ ]+( × 10[⁻⁰-⁹¹²³]+)? of the length of A × \(column (\d+) of Q\) is perpendicular to (?:column 1|columns 1 to \2), under 10⁻³, so m should be \2, not \d+$/;
  assert.ok(said('span', 'naive').some((m) => SPAN.test(m)), said('span', 'naive').join(' | '));
  const shifts = jobById('many-shifts'), first = testsOf(shifts)[0]; // U = 0 leaves all of f in every column
  const blank = shifts.check(first, { U: first.inputs.f.map(() => first.inputs.s.map(() => 0)) }, { loaded: first.inputs });
  assert.match(blank.message, /^Worst in column 1 of U, where s = 0\b/);
  // the rules for m, straight from the check: too many, too few, not a count
  const job = jobById('span'), t = testsOf(job)[0], k = t.dims.k, r = testRun(job, job.reference, t, { jobs: JOBS });
  r.finish();
  assert.ok(r.verdict().ok);
  const A = { ...t.inputs }, Q = t.inputs.b.map(() => new Array(k).fill(0)), size = Math.hypot(...A.b);
  A.b.forEach((x, i) => { Q[i][0] = x / size; });
  const check = (m) => job.check(t, { Q, H: [], m }, { loaded: A }).message;
  assert.match(check(1), /^[^ ]+ of the length of A × \(column 1 of Q\) is perpendicular to column 1, over 10⁻³, so m = 1 stops too early$/);
  assert.equal(check(k + 1), `m is ${k + 1}; it must be a whole number from 1 to ${k}`);
});
