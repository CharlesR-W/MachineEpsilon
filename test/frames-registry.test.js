// The real list of jobs as one registry (src/frames/jobs.js, tiles.js): the main line and the order of the
// rest, unique tile names, no authoring errors, a dependency graph without circles, and what the screen
// and the saves read (PUBLISHED, dependsOn, versionOf, tileOf, earnerOf). Also kit.js's fromGame for a game
// job without limits, supplied programs written in Frames (charged once), and decksOf per job object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, MAIN_LINE, PUBLISHED, dependsOn, versionOf, tileOf, earnerOf, decksOf, jobById } from '../src/frames/jobs.js';
import { registry, graph, offeredOf, tilesFor } from '../src/frames/tiles.js';
import { judgeJob } from '../src/frames/judge.js';
import { V, once, fromGame, written, runWritten } from '../src/frames/kit.js';

const byId = (id) => JOBS.find((j) => j.id === id);

// ---------- the list ----------
test('JOBS is the main line, then the other jobs in chapter order', () => {
  assert.deepEqual(MAIN_LINE, [
    'dot', 'times', 'triangle', 'lower', 'eliminate', 'small-pivot', 'standing-order', 'residue', 'refine', 'length',
    'square-up', 'mirror', 'mirrors', 'turn', 'staircase', 'dominant', 'rank-one', 'rank-k', 'relax', 'downhill',
    'conjugate', 'span', 'best-in-span', 'one-way-flow',
  ]);
  assert.deepEqual(JOBS.slice(0, MAIN_LINE.length).map((j) => j.id), MAIN_LINE);
  const rest = JOBS.slice(MAIN_LINE.length);
  for (let i = 1; i < rest.length; i++) assert.ok(rest[i - 1].chapter <= rest[i].chapter, `${rest[i - 1].id} before ${rest[i].id}`);
  assert.equal(new Set(JOBS.map((j) => j.id)).size, JOBS.length);
  JOBS.forEach((j, i) => assert.equal(j.no, String(i + 1)));
});

test('the real list has no authoring errors, and every tile name is earned by exactly one job', () => {
  const reg = registry(JOBS);
  assert.deepEqual(reg.problems, []);
  assert.deepEqual(reg.withheld, {});
  for (const [name, earners] of Object.entries(reg.earners)) assert.equal(earners.length, 1, name);
});

test('the graph of the real list: no circles; every tile a reference calls is offered to its job and earned by one job', () => {
  const g = graph(JOBS), reg = registry(JOBS);
  for (const j of JOBS) {
    const offered = offeredOf(j, JOBS).tiles;
    for (const c of g[j.id].calls) {
      assert.ok(offered.includes(c.name), `${j.id} calls ${c.name}, offered`);
      assert.deepEqual(reg.earners[c.name].map((e) => e.id), [c.job], `${j.id} calls ${c.name}`);
    }
  }
  // no circle: a depth-first walk never meets a job on its own path
  const state = new Map();
  const visit = (id, path) => {
    assert.ok(state.get(id) !== 1, `circle: ${[...path, id].join(' → ')}`);
    if (state.get(id) === 2) return;
    state.set(id, 1);
    for (const c of g[id].calls) visit(c.job, [...path, id]);
    state.set(id, 2);
  };
  for (const j of JOBS) visit(j.id, []);
});

test('renamed tiles: each name has its one earner', () => {
  const want = {
    jacobiRotation: 'no-shear', jacobi: 'relax', tridiagonalize: 'three-diagonals', orthonormalize: 'nearly-parallel',
    gramSchmidt: 'square-up', rankOne: 'rank-one', hessenbergQR: 'staircase',
  };
  for (const [name, id] of Object.entries(want)) assert.equal(earnerOf(name), id, name);
  for (const old of ['tridiagonal', 'rankone', 'hessqr']) assert.equal(earnerOf(old), null, old);
  // MANY SHIFTS's supplied tridiagonal solver
  assert.ok(tilesFor(byId('many-shifts'), {}, JOBS).routines.tridiagonalSolve.supplied);
  // CURVE, after NEARLY PARALLEL, is offered both Gram–Schmidt tiles
  const curve = offeredOf(byId('curve'), JOBS).tiles;
  assert.ok(curve.includes('gramSchmidt') && curve.includes('orthonormalize'));
});

// Single jobs dropped from the published list; they stay in JOBS and keep passing.
const DROPPED = ['inverse', 'short-memory', 'angle'];
test('chapter 10 and the dropped jobs are hidden, and still in JOBS', () => {
  const ch10 = JOBS.filter((j) => j.chapter === 10);
  assert.ok(ch10.length > 0);
  for (const j of ch10) assert.equal(j.hidden, true, j.id);
  for (const j of JOBS.filter((k) => k.chapter !== 10)) assert.equal(!!j.hidden, DROPPED.includes(j.id), j.id);
});

// ---------- what the screen and the saves read ----------
test('PUBLISHED: one frozen entry per job, in JOBS order', () => {
  assert.deepEqual(PUBLISHED.map((p) => p.id), JOBS.map((j) => j.id));
  assert.ok(Object.isFrozen(PUBLISHED) && Object.isFrozen(PUBLISHED[0]));
  assert.deepEqual(PUBLISHED[0], { id: 'dot', chapter: 0, title: byId('dot').title, main: true, hidden: false, frames: true });
  for (const p of PUBLISHED) {
    assert.deepEqual(Object.keys(p), ['id', 'chapter', 'title', 'main', 'hidden', 'frames']);
    assert.equal(p.main, MAIN_LINE.includes(p.id));
    assert.equal(p.hidden, byId(p.id).chapter === 10 || DROPPED.includes(p.id));
  }
});

test('versionOf, tileOf, earnerOf', () => {
  for (const j of JOBS) assert.equal(versionOf(j.id), j.version ?? 1);
  assert.equal(versionOf('dot'), 1);
  assert.equal(versionOf('no such job'), 1);
  assert.equal(tileOf('triangle'), 'backsolve');
  assert.equal(tileOf('dot'), null);
  assert.equal(tileOf('no such job'), null);
  for (const j of JOBS.filter((k) => k.routine)) assert.equal(earnerOf(j.routine), j.id);
  assert.equal(earnerOf('nothing earns this'), null);
});

test('dependsOn: the jobs whose tiles a job can call, transitively, dependencies first', () => {
  assert.deepEqual(dependsOn('refine'), ['triangle', 'lower', 'eliminate', 'small-pivot', 'standing-order', 'residue']);
  assert.deepEqual(dependsOn('dot'), []);
  assert.deepEqual(dependsOn('no such job'), []);
  const a = dependsOn('refine');
  a.push('changed');
  assert.ok(!dependsOn('refine').includes('changed'), 'a copy each time');
  for (const j of JOBS) {
    const d = dependsOn(j.id);
    assert.ok(!d.includes(j.id), `${j.id} not itself`);
    assert.equal(new Set(d).size, d.length, `${j.id} no repeats`);
    d.forEach((id, i) => { for (const x of dependsOn(id)) assert.ok(d.slice(0, i).includes(x), `${j.id}: ${x} before ${id}`); });
    // every tile its reference calls, and theirs, is listed
    for (const c of graph(JOBS)[j.id].calls) assert.ok(d.includes(c.job), `${j.id} lists ${c.job}`);
    // every job earning an offered tile is listed
    for (const r of Object.values(tilesFor(j, {}, JOBS).routines)) if (!r.supplied) assert.ok(d.includes(r.job.id), `${j.id} lists ${r.job.id}`);
  }
});

// ---------- kit.js ----------
const gameJob = (extra = {}) => ({
  id: 'game-no-limits', chapter: 0, title: 'NO LIMITS', precision: 7, seed: 1,
  tests: () => [{ name: 't', dims: { n: 2 }, inputs: { x: [1, 2] } }],
  check: (test, mem) => ({ error: Math.abs(mem.x[0] - 2) }),
  ...extra,
});

test('fromGame: a game job without limits has no cap, with and without { full: true }', () => {
  for (const full of [false, true]) {
    const job = { ...fromGame(gameJob(), 0.01, { full }), params: [V('x', 'inout')], routine: null, tiles: [] };
    assert.equal(job.maxCost, undefined, `full: ${full}`);
    if (full) assert.deepEqual(job.limits, {});
    const v = judgeJob(job, [once('x = x + x')], { jobs: [job] });
    assert.equal(v.ok, true, `full: ${full}`);
  }
  // with limits, as before
  const capped = fromGame(gameJob({ limits: { cyclesPerTest: 7 } }), 0.01, { full: true });
  assert.equal(capped.maxCost, 7);
  assert.deepEqual(capped.limits, { cyclesPerTest: 7 });
});

test('a supplied program written in Frames is charged once, as the same steps would be', () => {
  const x = V('x', 'inout');
  const steps = ['x = x + x', 'x = x / 3'];
  const base = {
    chapter: 0, title: 'W', P: 7, tol: 1e9, params: [x], loops: ['once'], tiles: [], routine: null,
    tests: () => [{ name: 't', dims: { n: 3 }, inputs: { x: [1, 2, 3] } }], measure: () => 0,
  };
  const job = { ...base, id: 'written', natives: { both: written([x], 'Doubles x, then divides it by 3.', [once(...steps)]) } };
  const inline = judgeJob(job, [once(...steps)], { jobs: [job] }).tests[0].time;
  const called = judgeJob(job, [once('both(x)')], { jobs: [job] }).tests[0].time;
  assert.ok(inline > 0);
  assert.equal(called, inline);
  // nested: a written program calling another written program
  const outer = { ...base, id: 'outer', natives: { both: job.natives.both, twice: written([x], 'Runs both twice.', [once('both(x)', 'both(x)')]) } };
  assert.equal(judgeJob(outer, [once('twice(x)')], { jobs: [outer] }).tests[0].time, 2 * inline);
  // without a meter (called on its own) it returns the sheet's cost
  const st = { arrays: {}, scal: {}, marks: {} };
  assert.equal(runWritten([once('t = 1 + 2', 't = t * t')], st, { P: 7, routines: {} }), 2);
});

test('decksOf makes the tests once per job object: two job objects with one id do not share them', () => {
  let made = 0;
  const make = () => ({ id: 'same', tests: () => { made++; return [{ name: `deck ${made}` }]; } });
  const a = make(), b = make();
  assert.equal(decksOf(a), decksOf(a));
  assert.notEqual(decksOf(a), decksOf(b));
  assert.equal(decksOf(b)[0].name, 'deck 2');
  assert.equal(made, 2);
  assert.equal(decksOf(jobById('dot')), decksOf(jobById('dot')));
});
