// Curriculum suite: every job's listed solutions behave as declared, par matches the intended
// solution, the calibration margins hold, decks show what is loaded, and library routines compose
// (with the reference routines and with different-but-correct earlier routines).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, JobSession, validateJob, validateViews, fp } from '../src/engine/index.js';
import { validateChapters } from '../src/jobs/util.js';
import { chapters, jobs, jobById, families } from '../src/jobs/index.js';
import { referenceLibrary, libraryWith } from '../src/jobs/library.js';
import { cardText, isCard } from '../src/jobs/card.js';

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
    assert.deepEqual(validateViews(job), [], `${job.id}: views`);
    assert.ok(!ids.has(job.id), `duplicate id ${job.id}`); ids.add(job.id);
    assert.ok(numbers.has(job.chapter), `${job.id}: chapter ${job.chapter} not listed`);
    const ch = chapters.find((c) => c.number === job.chapter);
    assert.equal(job.precision, ch.precision, `${job.id}: precision differs from its chapter's machine`);
    assert.ok(job.chapter > last[0] || (job.chapter === last[0] && job.order > last[1]), `${job.id} out of campaign order`);
    last = [job.chapter, job.order];
    assert.equal(typeof job.title, 'string', `${job.id}.title`);
    assert.ok(isCard(job.brief), `${job.id}.brief must be a structured card (src/jobs/card.js)`);
    assert.ok(Array.isArray(job.hints) && job.hints.length >= 1 && job.hints.length <= 3, `${job.id}: one to three hints`);
    assert.ok(job.par && ['cycles', 'size', 'error'].every((k) => typeof job.par[k] === 'number'), `${job.id}: par`);
    assert.ok(job.solutions?.intended?.expect === 'pass', `${job.id}: intended solution`);
    for (const r of job.routines) {
      assert.ok(!routineOwner[r.name], `routine name ${r.name} used by ${routineOwner[r.name]} and ${job.id}`);
      routineOwner[r.name] = job.id;
    }
    for (const name of job.library) assert.ok(referenceLibrary[name], `${job.id}: library routine ${name} has no reference`);
  }
  // the track platform's chapter fields (API §10.11): track ids and `after`
  assert.deepEqual(validateChapters(chapters, jobs), []);
});

test('text: no method named in a title, brief or early memo', () => {
  for (const job of jobs) {
    for (const re of METHOD_NAMES) {
      assert.ok(!re.test(job.title) && !re.test(cardText(job.brief)), `${job.id}: title or brief names ${re}`);
      job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
    }
  }
});

test('decks: every figure on a deck is exactly what the machine loads', () => {
  for (const job of jobs) {
    const session = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
    for (const deck of session.decks) {
      const figures = { ...deck.inputs, ...(deck.rhs ? { rhs: deck.rhs } : {}) };
      for (const [name, value] of Object.entries(figures)) {
        const flat = [value].flat(2);
        for (const x of flat) {
          const loaded = fp.toNumber(fp.fromValue(x, job.precision));
          assert.ok(loaded === x, `${job.id} deck '${deck.name}' ${name}: ${x} loads as ${loaded}`);
        }
      }
    }
  }
});

// The input family each card states: largest dimension, smallest nonzero and largest magnitude
// of any figure on a deck (output sheets that arrive holding old figures are not inputs).
const FAMILY = {
  add: [4, 0, 100], 'small-difference': [0, 0, 5000], ledger: [200, 0, 1000],
  triangle: [8, 1e-8, 1e6], lower: [8, 1e-8, 1e6], eliminate: [8, 0, 100], zero: [6, 0, 100],
  'small-pivot': [8, 1e-16, 1e6], 'standing-order': [7, 1e-8, 1e6], scale: [6, 1e-8, 1e7],
  survey: [12, 1e-3, 100], 'square-up': [10, 1e-3, 1e3], 'nearly-parallel': [16, 1e-10, 1e3], curve: [16, 1e-3, 1e3],
  mirror: [10, 1e-30, 1e30], mirrors: [10, 1e-3, 1e3], turn: [12, 1e-200, 1e200], staircase: [12, 1e-3, 1e3],
  'rank-one': [16, 1e-20, 1e5], 'rank-k': [16, 1e-3, 1e3],
  band: [40, 1e-3, 1e3], arrow: [40, 1e-4, 1e4], half: [12, 1e-4, 1e4], 'no-roots': [8, 1e-4, 1e4], inverse: [40, 1e-3, 1e3],
  residue: [8, 0, 1e8], refine: [7, 1e-4, 1e4], suspect: [40, 1e-4, 1e4],
  dominant: [8, 1e-3, 1e3], quotient: [8, 1e-3, 1e3], nearest: [7, 1e-3, 1e3], fast: [8, 1e-4, 10], 'no-shear': [0, 1e-30, 1e30],
  spectrum: [6, 1e-3, 1e3], 'three-diagonals': [11, 1e-3, 1e3], 'spectrum-larger': [11, 1e-3, 1e3],
  relax: [144, 1e-3, 10], 'in-place': [144, 1e-3, 10], overshoot: [144, 1e-3, 10], downhill: [144, 1e-3, 10],
  'two-directions': [144, 1e-3, 10], conjugate: [144, 1e-3, 10], precondition: [144, 1e-6, 1e8],
};

test('decks: every deck lies in the input family its card states', () => {
  for (const job of jobs) {
    const fam = FAMILY[job.id] ?? families[job.id];
    assert.ok(fam, `${job.id}: no stated family recorded in this test`);
    const outputs = new Set(job.routines.flatMap((r) => r.params.filter((q) => q.mode === 'out').map((q) => q.name)));
    const session = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary });
    for (const deck of session.decks) {
      for (const n of Object.values(deck.dims || {})) assert.ok(n <= fam[0], `${job.id} '${deck.name}': dimension ${n}`);
      const inputs = { ...deck.inputs };
      if (job.chapter === 6) {
        assert.ok(Number.isInteger(inputs.m) && inputs.m > 0, 'grid side must be a positive integer');
        assert.equal(inputs.m * inputs.m, inputs.f.length, 'grid side must match the flattened field');
        delete inputs.m; // the card's magnitude range is for field values
      }
      const figs = [...Object.entries(inputs).filter(([k]) => !outputs.has(k)).flatMap(([, v]) => [v].flat(2)), ...(deck.rhs || []).flat()];
      for (const x of figs) assert.ok(x === 0 || (Math.abs(x) >= fam[1] && Math.abs(x) <= fam[2]), `${job.id} '${deck.name}': figure ${x}`);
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
          // a fault, a deck over its stated allowance (API §10.8), or an error well over tolerance
          assert.ok(d.fault || d.overAllowance || d.error >= NAIVE_MARGIN, `${job.id}/${label} fails '${sol.failsOn}' only marginally (${d.error})`);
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
      // a stated allowance (API §10.8) is the deck's budget; else its cycle cap
      const cap = d.allowance ?? session.decks[i].cycleCap ?? job.limits?.cyclesPerTest;
      if (cap) assert.ok(d.cycles <= MAX_BUDGET_SHARE * cap, `${job.id} deck '${d.name}': ${d.cycles} cycles of cap ${cap}`);
    });
    if (job.limits?.cycles) assert.ok(r.time <= MAX_BUDGET_SHARE * job.limits.cycles, `${job.id}: TIME budget`);
    if (job.limits?.size) assert.ok(r.size <= MAX_BUDGET_SHARE * job.limits.size, `${job.id}: SIZE budget`);
  });

  // programs the job must refuse to compile (API §10.10), and views that draw from a real run
  if (job.rejects || job.views) {
    test(`job ${job.chapter}.${job.order} ${job.title}: rejects and views`, () => {
      for (const { label, sources, error } of job.rejects || []) {
        const errs = new JobSession(job, sources, { library: referenceLibrary }).errors.map((e) => e.message);
        assert.ok(errs.some((m) => m.includes(error)), `${job.id}/${label} should fail to compile with '${error}', got: ${errs.join('; ') || 'no errors'}`);
      }
      if (job.views) {
        const run = new JobSession(job, job.solutions.intended.sources, { library: referenceLibrary }).startDeck(0);
        run.run();
        job.views.forEach((v, k) => {
          const out = run.viewData(k);
          assert.equal(out.ok, true, `${job.id} view ${k} (${v.title}): ${out.error}`);
        });
      }
    });
  }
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
        // a player's accepted job is pinned as a whole, so a factor and its solve change together
        const pinned = Object.fromEntries(Object.entries(sol.sources).filter(([n]) => referenceLibrary[n]?.job === owner));
        const r = run(job, job.solutions.intended.sources, libraryWith(pinned));
        assert.equal(r.passed, true, `${job.id} with ${name} from ${owner.id}/${label}:\n${describe(r)}`);
        variants++;
      }
    }
    assert.ok(variants > 0, `${job.id}: no alternative library routine exercised`);
  });
}

test('routines rejected by their own job would break the jobs downstream', () => {
  // the decks that reject them exist because a later job depends on the property they lack
  const cases = [
    ['eliminate', 'backsolve', jobById.triangle.solutions['top down']],
    ['standing-order', 'lowersolve', jobById.lower.solutions['divides by the diagonal']],
    ['standing-order', 'backsolve', jobById.triangle.solutions['by columns, trusting a blank sheet']],
    ['standing-order', 'lowersolve', jobById.lower.solutions['by columns, trusting a blank sheet']],
  ];
  for (const [id, name, sol] of cases) {
    const r = run(jobById[id], jobById[id].solutions.intended.sources, libraryWith({ [name]: sol.sources[name] }));
    assert.equal(r.passed, false, `${id} with a rejected ${name} should fail`);
  }
});

test('STANDING ORDER: the library triangular solves, handed the packed factors, give accepted answers', () => {
  // backsolve and lowersolve each read only their own triangle of the one packed matrix
  const job = jobById['standing-order'];
  const r = run(job, job.solutions.intended.sources);
  assert.equal(r.passed, true, describe(r));
  assert.deepEqual(r.libraryUsed.sort(), ['backsolve', 'lowersolve']);
});
