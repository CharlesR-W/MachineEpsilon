// Curriculum suite: every job's listed solutions behave as declared, par matches the intended
// solution, the calibration margins hold, decks show what is loaded, and library routines compose
// (with the reference routines and with different-but-correct earlier routines).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, JobSession, validateJob, fp } from '../src/engine/index.js';
import { chapters, jobs, jobById } from '../src/jobs/index.js';
import { referenceLibrary, libraryWith } from '../src/jobs/library.js';

const MAX_ERROR_SHARE = 0.5;   // intended ERROR ≤ 50 % of tolerance
const MAX_BUDGET_SHARE = 0.7;  // intended cycles and size ≤ 70 % of any budget
const NAIVE_MARGIN = 3;        // a declared failure fails its deck by at least 3× tolerance (or faults)

// Names that must not appear in a title or brief, nor in any memo but the last.
const METHOD_NAMES = [/gauss/i, /householder/i, /kahan/i, /compensated/i, /substitution/i, /\bLU\b/, /partial pivot/i,
  /equilibrat/i, /parlett/i, /cholesky/i];

const run = (job, sources, library = referenceLibrary) => runJob(job, sources, { library });
const describe = (r) => r.failures.join('\n') || r.errors.map((e) => `${e.routine}:${e.line} ${e.message}`).join('\n');

test('index: chapters and jobs follow the UI contract', () => {
  const numbers = new Set(chapters.map((c) => c.number));
  for (const c of chapters) {
    for (const k of ['id', 'number', 'title', 'machine', 'precision', 'intro']) assert.ok(c[k] !== undefined, `chapter ${c.id} lacks ${k}`);
  }
  const ids = new Set();
  const routineOwner = {};
  let last = [-1, -1];
  for (const job of jobs) {
    assert.deepEqual(validateJob(job), [], job.id);
    assert.ok(!ids.has(job.id), `duplicate id ${job.id}`); ids.add(job.id);
    assert.ok(numbers.has(job.chapter), `${job.id}: chapter ${job.chapter} not listed`);
    const ch = chapters.find((c) => c.number === job.chapter);
    assert.equal(job.precision, ch.precision, `${job.id}: precision differs from its chapter's machine`);
    assert.ok(job.chapter > last[0] || (job.chapter === last[0] && job.order > last[1]), `${job.id} out of campaign order`);
    last = [job.chapter, job.order];
    for (const k of ['title', 'brief']) assert.equal(typeof job[k], 'string', `${job.id}.${k}`);
    assert.ok(Array.isArray(job.hints) && job.hints.length >= 2 && job.hints.length <= 3, `${job.id}: two or three memos`);
    assert.ok(job.par && ['cycles', 'size', 'error'].every((k) => typeof job.par[k] === 'number'), `${job.id}: par`);
    assert.ok(job.solutions?.intended?.expect === 'pass', `${job.id}: intended solution`);
    for (const r of job.routines) {
      assert.ok(!routineOwner[r.name], `routine name ${r.name} used by ${routineOwner[r.name]} and ${job.id}`);
      routineOwner[r.name] = job.id;
    }
    for (const name of job.library) assert.ok(referenceLibrary[name], `${job.id}: library routine ${name} has no reference`);
  }
});

test('text: no method named in a title, brief or early memo', () => {
  for (const job of jobs) {
    for (const re of METHOD_NAMES) {
      assert.ok(!re.test(job.title) && !re.test(job.brief), `${job.id}: title or brief names ${re}`);
      job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
    }
  }
});

test('decks: every figure on a deck is exactly what the machine loads', () => {
  for (const job of jobs) {
    const session = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
    for (const deck of session.decks) {
      for (const [name, value] of Object.entries(deck.inputs)) {
        const flat = [value].flat(2);
        for (const x of flat) {
          const loaded = fp.toNumber(fp.fromValue(x, job.precision));
          assert.ok(loaded === x, `${job.id} deck '${deck.name}' ${name}: ${x} loads as ${loaded}`);
        }
      }
    }
  }
});

for (const job of jobs) {
  test(`job ${job.chapter}.${job.order} ${job.title}: solutions behave as declared`, () => {
    for (const [label, sol] of Object.entries(job.solutions)) {
      const r = run(job, sol.sources);
      assert.equal(r.errors.length, 0, `${job.id}/${label} does not compile: ${describe(r)}`);
      if (sol.expect === 'pass') {
        assert.equal(r.passed, true, `${job.id}/${label} should pass:\n${describe(r)}`);
      } else {
        assert.equal(r.passed, false, `${job.id}/${label} should fail`);
        if (sol.failsOn) {
          const d = r.decks.find((x) => x.name === sol.failsOn);
          assert.ok(d, `${job.id}/${label}: no deck '${sol.failsOn}'`);
          assert.equal(d.ok, false, `${job.id}/${label} should fail on '${sol.failsOn}'`);
          assert.ok(d.fault || d.error >= NAIVE_MARGIN, `${job.id}/${label} fails '${sol.failsOn}' only marginally (${d.error})`);
        }
      }
    }
  });

  test(`job ${job.chapter}.${job.order} ${job.title}: par and margins`, () => {
    const r = run(job, job.solutions.intended.sources);
    assert.equal(r.passed, true, describe(r));
    assert.equal(job.par.cycles, r.time, `${job.id}: par cycles`);
    assert.equal(job.par.size, r.size, `${job.id}: par size`);
    assert.ok(Math.abs(job.par.error - r.error) < 5e-4, `${job.id}: par error ${job.par.error} vs ${r.error}`);
    assert.ok(r.error <= MAX_ERROR_SHARE, `${job.id}: intended error ${r.error} exceeds half the tolerance`);
    const session = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
    r.decks.forEach((d, i) => {
      const cap = session.decks[i].cycleCap ?? job.limits?.cyclesPerTest;
      if (cap) assert.ok(d.cycles <= MAX_BUDGET_SHARE * cap, `${job.id} deck '${d.name}': ${d.cycles} cycles of cap ${cap}`);
    });
    if (job.limits?.cycles) assert.ok(r.time <= MAX_BUDGET_SHARE * job.limits.cycles, `${job.id}: TIME budget`);
    if (job.limits?.size) assert.ok(r.size <= MAX_BUDGET_SHARE * job.limits.size, `${job.id}: SIZE budget`);
  });
}

// Library composition: every job that calls the library must still pass when each routine it
// reaches (directly or through another library routine) is replaced by any other passing
// solution of the job that wrote it.
function reachable(job, seen = new Set()) {
  for (const name of job.library) {
    if (seen.has(name)) continue;
    seen.add(name);
    reachable(referenceLibrary[name].job, seen);
  }
  return seen;
}

for (const job of jobs.filter((j) => j.library.length)) {
  test(`job ${job.chapter}.${job.order} ${job.title}: composes with other correct library routines`, () => {
    let variants = 0;
    for (const name of reachable(job)) {
      const owner = referenceLibrary[name].job;
      for (const [label, sol] of Object.entries(owner.solutions)) {
        if (label === 'intended' || sol.expect !== 'pass' || !(name in sol.sources)) continue;
        const r = run(job, job.solutions.intended.sources, libraryWith({ [name]: sol.sources[name] }));
        assert.equal(r.passed, true, `${job.id} with ${name} from ${owner.id}/${label}:\n${describe(r)}`);
        variants++;
      }
    }
    assert.ok(variants > 0, `${job.id}: no alternative library routine exercised`);
  });
}

test('a sloppy library routine bites downstream', () => {
  const bad = jobById.triangle.solutions['top down'].sources.backsolve;
  const r = run(jobById.eliminate, jobById.eliminate.solutions.intended.sources, libraryWith({ backsolve: bad }));
  assert.equal(r.passed, false);
  const lbad = jobById.lower.solutions['divides by the diagonal'].sources.lowersolve;
  const r2 = run(jobById['standing-order'], jobById['standing-order'].solutions.intended.sources, libraryWith({ lowersolve: lbad }));
  assert.equal(r2.passed, false);
});

test('STANDING ORDER: the triangular solves work on the packed factors in place', () => {
  // the library solves read only their own triangle of the packed matrix
  const job = jobById['standing-order'];
  const r = run(job, job.solutions.intended.sources);
  assert.deepEqual(r.libraryUsed.sort(), ['backsolve', 'lowersolve']);
});
