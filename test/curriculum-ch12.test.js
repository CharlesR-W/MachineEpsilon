// Chapter 12 (Small routines): the checks the shared curriculum suites do not make.
// The shipped sweeps of ROOT, GROWTH, TEN TO THE K and ANGLE are samples of every 4-digit input;
// here the routines that should pass are run on every 4-digit input of those ranges, and each
// listed near-miss is shown to fail only on inputs the shipped decks hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, makeRng, jobReference } from '../src/engine/index.js';
import { jobById } from '../src/jobs/index.js';
import { referenceLibrary, bureauLibrary, libraryWith } from '../src/jobs/library.js';
import { round, machineOps, validateChapters } from '../src/jobs/util.js';

const M4 = machineOps(4);
import {
  jobs as CH12, chapter, grid, bothSigns, ROOT_KEEP, GROW_KEEP, TENK_KEEP, ANGLE_KEEP, evenPoly,
} from '../src/jobs/ch12-small-routines.js';
import { calls } from './helpers-ch04.js';
import { checkTrackText, textBeforeLastHint } from './helpers-track-text.js';

/** Method names a player may meet only in a job's last memo or on its Accepted panel. */
const METHOD_NAMES = [/newton/i, /raphson/i, /heron/i, /babylon/i, /taylor/i, /maclaurin/i, /geometric series/i,
  /horner/i, /cody/i, /waite/i, /minimax/i, /chebyshev/i, /remez/i, /hastings/i, /pairwise/i, /cascade/i,
  /kahan/i, /compensated/i, /\bfma\b/i, /fused/i, /frexp/i, /ldexp/i, /nrm2/i, /hypot/i, /range reduction/i,
  /argument reduction/i, /bisection/i];

const describe = (r) => r.failures.join('\n') || r.errors.map((e) => `${e.routine}:${e.line} ${e.message}`).join('\n');
const run = (job, sources, library = referenceLibrary) => runJob(job, sources, { library });
const cardTextOf = (id) => Object.values(jobById[id].brief).filter((v) => typeof v === 'string').join('\n');
const decksOf = (job) => job.tests(makeRng(job.seed ?? job.id));

test('chapter 12: the track, its order, and TWO ROOTS after the third job', () => {
  assert.equal(chapter.track, 'small-routines');
  assert.deepEqual(chapter.after, [0]);
  assert.deepEqual(CH12.map((j) => j.order), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const two = jobById['two-roots'];
  assert.equal(two.optional, true);
  assert.deepEqual(two.after, [3]);
  // every job but TWO ROOTS runs on the Mark II without its divider and square-root unit
  for (const job of CH12.filter((j) => j.id !== 'two-roots')) assert.deepEqual([...job.disabled].sort(), ['/', 'sqrt'], job.id);
});

test('chapter 12: no method named in a title, card, intro, early hint or routine name', () => {
  for (const job of CH12) {
    for (const re of METHOD_NAMES) {
      assert.ok(!re.test(textBeforeLastHint(job)), `${job.id}: names ${re}`);
      for (const r of job.routines) assert.ok(!re.test(r.name), `${job.id}: routine ${r.name} names ${re}`);
    }
  }
  for (const re of METHOD_NAMES) assert.ok(!re.test(chapter.intro), `chapter introduction names ${re}`);
});

test('chapter 12: player text (v2 cards, intro examples compile, hints, test names)', () => checkTrackText(CH12, METHOD_NAMES));

test('chapter 12: each library routine is introduced where it first becomes callable, and the last job introduces acc', () => {
  const seen = new Set();
  for (const job of CH12) {
    const names = (job.intro || []).map((it) => it.name);
    for (const r of job.library) {
      if (!seen.has(r)) assert.ok(names.some((n) => n.includes(`${r}(`)), `${job.id}: ${r} is not introduced`);
      seen.add(r);
    }
  }
  assert.ok(jobById['near-one'].intro.some((it) => /sqrt<\/code> are compile errors/.test(it.text)));
  assert.ok(jobById['two-roots'].intro.some((it) => it.name === 'acc'));
  assert.match(cardTextOf('even-error'), /4 digits/, 'EVEN ERROR states how p is evaluated');
});

// ------------------------------------------------------------------ deck values

const FOUR = (x) => x === 0 || round(x, 4) === x;
const RANGE = {
  'near-one': (a) => a >= 0.9 && a <= 1.1,
  'no-divider': (a) => a >= 1 && a <= 10,
  root: (a) => a === 0 || (a >= 1e-300 && a <= 9.999e300),
  growth: (x) => Math.abs(x) <= 10,
  'ten-to-the-k': (x) => Math.abs(x) <= 100,
  angle: (x) => Math.abs(x) <= 100,
  'even-error': (x) => x >= 0.001 && x <= 1.571,
};

test('chapter 12: every value on a table deck is a 4-digit number in the range the card states', () => {
  for (const [id, ok] of Object.entries(RANGE)) {
    for (const d of decksOf(jobById[id])) {
      assert.ok(d.values.length > 0, `${id} '${d.name}': no values`);
      assert.equal(new Set(d.values).size, d.values.length, `${id} '${d.name}': a value repeats`);
      for (const v of d.values) assert.ok(FOUR(v) && ok(v), `${id} '${d.name}': value ${v}`);
    }
  }
});

// ------------------------------------------------------------------ every 4-digit input

/**
 * Run `sources` on one deck holding every value of `values`, with the same per-value allowances as
 * the shipped deck `like`. Returns the deck result and the values whose error is over tolerance.
 */
function everyValue(job, like, values, sources, library = referenceLibrary) {
  const shipped = decksOf(job).find((d) => d.name === like);
  const per = shipped.cycleCap / shipped.values.length, perS = shipped.stepCap / shipped.values.length;
  const deck = { ...shipped, name: like, values, cycleCap: values.length * per, stepCap: values.length * perS };
  const r = run({ ...job, table: { by: 'error', limit: 1e7 }, tests: () => [deck] }, sources, library);
  assert.equal(r.errors.length, 0, describe(r));
  const d = r.decks[0];
  // the deck's tolerance is in % (the verdict is stated in %); a row's error is a fraction
  const bad = d.table.rows.filter((x) => !(100 * Math.abs(x.error) <= d.tolerance)).map((x) => x.at);
  return { d, bad, shipped };
}
/** A short list for a message: never hand assert a huge array (its diff can take gigabytes). */
const few = (xs) => `${xs.length} values: ${xs.slice(0, 8).join(', ')}${xs.length > 8 ? ', …' : ''}`;

/**
 * The full lists the shipped sweeps sample, and the near-misses each must catch. By default only the
 * intended routine runs on every value (about 1 s a list); CH12_EVERY=1 also runs every passing
 * alternative and the Bureau's routine, and checks that the shipped decks hold every value a control
 * fails on. Run it after changing a deck, a stride, a kept list or a solution:
 *   CH12_EVERY=1 node --test test/curriculum-ch12.test.js
 */
const EVERY = process.env.CH12_EVERY === '1';
const SWEEPS = [
  { id: 'root', deck: 'a from 1 to 100', values: () => grid(1, 100), keep: ROOT_KEEP, controls: ['tangent near b = 16 (control)'] },
  { id: 'root', deck: 'a from 0.01 to 1', values: () => grid(0.01, 1), keep: ROOT_KEEP, controls: ['tangent near b = 16 (control)', 'tangent near a = 1 (control)', '1 for |a - 1| <= 0.006 (control)'] },
  { id: 'growth', deck: 'x from -10 to 10', values: () => bothSigns(0.001, 10), keep: GROW_KEEP, controls: ['1 for |x| <= 0.006 (control)', '1 + x for |x| <= 0.1058 (control)'] },
  { id: 'ten-to-the-k', deck: 'x from -100 to 100', values: () => bothSigns(0.001, 100), keep: TENK_KEEP, controls: ['kernel cut to degree 6 (control)', '1 for |x| <= 0.003 (control)', '1 + x for |x| <= 0.07347 (control)'] },
  { id: 'angle', deck: 'x from -100 to 100', values: () => bothSigns(0.001, 100), keep: ANGLE_KEEP, controls: ['x for |x| <= 0.135 (control)', 'two terms for |x| <= 0.7536 (control)'] },
];

for (const s of SWEEPS) {
  const job = jobById[s.id];
  test(`${job.title}: every routine meant to pass passes on every 4-digit value of '${s.deck}'`, () => {
    const values = s.values();
    const passing = Object.entries(job.solutions).filter(([label, sol]) => sol.expect === 'pass' && (EVERY || label === 'intended'));
    for (const [label, sol] of passing) {
      const { d, bad } = everyValue(job, s.deck, values, sol.sources);
      assert.equal(d.table.total, values.length, `${label}: stopped early: ${d.fault?.message ?? d.driverFailure}`);
      assert.ok(bad.length === 0, `${label} fails on every-value '${s.deck}' at ${few(bad)}`);
    }
    if (EVERY && job.reference) {
      const { d, bad } = everyValue(job, s.deck, values, jobReference(job), bureauLibrary);
      assert.equal(d.table.total, values.length, `Bureau: stopped early: ${d.fault?.message ?? d.driverFailure}`);
      assert.ok(bad.length === 0, `Bureau fails on every-value '${s.deck}' at ${few(bad)}`);
    }
  });
  test(`${job.title}: the shipped '${s.deck}' holds every value its near-misses fail on`, { skip: !EVERY && 'set CH12_EVERY=1 to run' }, () => {
    const values = s.values();
    const { shipped } = everyValue(job, s.deck, [values[0]], job.solutions.intended.sources);
    const onDeck = new Set(shipped.values);
    const inRange = new Set(values);
    for (const v of s.keep) if (inRange.has(v)) assert.ok(onDeck.has(v), `kept value ${v} is not on the deck`);
    for (const label of s.controls) {
      const { d, bad } = everyValue(job, s.deck, values, job.solutions[label].sources);
      assert.equal(d.table.total, values.length, `${label}: stopped early`);
      assert.ok(bad.length > 0, `${label} fails nowhere on '${s.deck}'`);
      const missing = bad.filter((v) => !onDeck.has(v));
      assert.ok(missing.length === 0, `${label} fails at ${few(missing)}, which the shipped deck lacks`);
    }
  });
}

// ------------------------------------------------------------------ the library contract

const RECIP = jobById['no-divider'].solutions.intended.sources.recip;
/** recip converged to rounding, then off by the factor f: inside the card's 0.3 % but at its edge. */
const biased = (f) => RECIP.replace('range(4)', 'range(6)').replace(/return x\s*$/, `x = x * ${f}\nreturn x\n`);
/** As biased(f) on 1 ≤ a ≤ 10; outside that range (where the card promises nothing) returns 0. */
const outside = (f) => `if a < 1.0:\n    return 0.0\nif a > 10.0:\n    return 0.0\n${biased(f)}`;

test('chapter 12: a recip 0.2 % off is still a correct recip', () => {
  for (const f of [0.998, 1.002]) {
    for (const src of [biased(f), outside(f)]) {
      const r = run(jobById['no-divider'], { recip: src });
      assert.ok(r.passed, `recip × ${f}\n${describe(r)}`);
    }
  }
});

test('chapter 12: ROOT, LENGTH and GROWTH pass with any recip the card allows, and ROOT with any such root', () => {
  for (const f of [0.998, 1.002]) {
    for (const id of ['root', 'length', 'growth']) {
      const r = run(jobById[id], jobById[id].solutions.intended.sources, libraryWith({ recip: outside(f) }));
      assert.ok(r.passed, `${id} with recip × ${f} (0 outside [1, 10])\n${describe(r)}`);
    }
  }
});

test('chapter 12: what ROOT, LENGTH and GROWTH hand to the library is inside its promise', () => {
  const inR = (lo, hi) => (x) => x >= lo && x <= hi;
  for (const c of calls('root', 'recip')) assert.ok(inR(1, 10)(c.args.a), `root hands recip ${c.args.a} on '${c.deck}'`);
  for (const c of calls('growth', 'recip')) assert.ok(inR(1, 10)(c.args.a), `growth hands recip ${c.args.a} on '${c.deck}'`);
  for (const c of calls('length', 'root')) assert.ok(c.args.a === 0 || inR(1, 1000)(c.args.a), `length hands root ${c.args.a} on '${c.deck}'`);
});

// ------------------------------------------------------------------ what the memos say

const deckOf = (r, name) => r.decks.find((d) => d.name === name);

test('chapter 12: the numbers the memos quote are what the machine gives', () => {
  // NEAR ONE: the series' first two terms fail a = 1.1 by about 3 times the allowance
  let job = jobById['near-one'];
  let r = run(job, job.solutions.naive.sources);
  assert.ok(!deckOf(r, 'a = 1.1').ok && deckOf(r, 'a = 1').ok);
  // NO DIVIDER: from the fitted guess, "until unchanged" runs out of cycles on a = 2.699
  job = jobById['no-divider'];
  r = run(job, job.solutions['fitted guess, until unchanged'].sources);
  assert.equal(deckOf(r, 'a = 2.699').fault?.kind, 'cycle-cap');
  // ROOT: a routine for 1 to 100 overflows or runs out of cycles on a = 3e111
  job = jobById.root;
  r = run(job, job.solutions.naive.sources);
  assert.ok(['overflow', 'cycle-cap'].includes(deckOf(r, 'a = 3e111').fault?.kind), JSON.stringify(deckOf(r, 'a = 3e111').fault));
  // EVEN ERROR: the series' coefficients give p = 1.004 at x = 1.571
  assert.equal(evenPoly([1, -0.1667, 0.008333], 1.571), 1.004);
  // TAKINGS: one running total turns steady takings into 816.6
  job = jobById.takings;
  r = run(job, job.solutions.naive.sources);
  assert.match(job.hints.join(' '), /816\.6/);
  let s = 0;
  for (let i = 0; i < 1024; i++) s = M4.add(s, 0.7777);
  assert.equal(s, 816.6);
  const d = deckOf(r, 'steady takings');
  assert.ok(Math.abs(d.quantity / 100 - (816.6 - 1024 * 0.7777) / (1024 * 0.7777)) < 1e-9, `quantity ${d.quantity} %`);
  // TWO ROOTS: the textbook formula gives 0 for the small root of x² − 1000x + 1
  job = jobById['two-roots'];
  r = run(job, job.solutions.naive.sources);
  assert.match(deckOf(r, 'one large, one small').message, /got 0 and 1000/);
});
