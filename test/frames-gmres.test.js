// The composition proof (DESIGN §9) on the chapter jobs: GMRES as three tiles, on the game's own tests,
// checkers and limits. SPAN earns arnoldi, STAIRCASE earns hessenbergQR, TRIANGLE earns backsolve, and
// ONE-WAY FLOW's reference calls all three. Counters, the k sweep and players' programs:
// test/fixtures/frames-gmres.js. Timing figures (wall time, slices) are measured by
// /data/tmp/machine-epsilon-platform/gmres/measure.mjs, not asserted here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { judgeJob, judgeJobAsync, testRun, testsOf, memOf } from '../src/frames/judge.js';
import { replayTo, driftOf } from '../src/frames/run.js';
import { once, V } from '../src/frames/kit.js';
import { plateOf } from '../src/jobs/ch08-subspaces.js';
import {
  spanJob, staircaseJob, flowJob, makeFlowJob, gmresJobs, opCalls, resetOpCalls,
  ARNOLDI, ARNOLDI_S9, PLAYER_ARNOLDI, HESSQR, PLAYER_HESSENBERGQR, FLOW,
} from './fixtures/frames-gmres.js';

const jobs = gmresJobs();
const stairCap = (k) => 20 * (k + 1) * (k + 1) + 60; // the game's 20n² + 60 for its n × n H, n = k + 1
const PLAYER = { span: { accepted: { arnoldi: PLAYER_ARNOLDI } }, staircase: { accepted: { hessenbergQR: PLAYER_HESSENBERGQR } } };
const failed = (v) => v.tests.filter((t) => !t.ok).map((t) => `${t.name}: ${t.message}`);

test('a main routine with declared results starts them at 0 (judge.js; m += 1 used to fault)', () => {
  const job = {
    id: 'count-proof', chapter: 0, title: 'COUNT', P: 7, params: [V('b')],
    routines: [{ name: 'count', params: [V('b')], returns: ['m'] }],
    tests: () => [{ name: 'one', dims: { n: 3 }, inputs: { b: [1, 2, 3] } }],
    measure: (t, st) => Math.abs(fp.toNumber(st.scal.m) - 3), tol: 0,
  };
  const v = judgeJob(job, [once('m += 1', 'm += 2')], { jobs: [job] });
  assert.ok(v.ok, v.message);
  assert.deepEqual(v.tests[0].result, [3]);
});

test('SPAN: arnoldi (reference and a player\'s) passes the game\'s tests, checker and 70,000-cycle limit', () => {
  for (const [who, program] of [['reference', ARNOLDI], ['player', PLAYER_ARNOLDI]]) {
    resetOpCalls();
    const v = judgeJob(spanJob, { arnoldi: program }, { jobs });
    assert.ok(v.ok, `${who}: ${failed(v).join('; ')}`);
    assert.equal(v.tests.length, 12);
    for (const t of v.tests) {
      assert.equal(t.cap, 70000);
      assert.ok(t.time <= 70000 && t.error <= 1);
      assert.ok(t.calls.apply >= 1 && t.calls.apply <= testsOf(spanJob).find((d) => d.name === t.name).dims.k);
    }
    assert.equal(v.tests.find((t) => t.name === 'no new direction').calls.apply, 1); // A = 2I: m = 1
    assert.ok(opCalls.sealed > 0 && opCalls.plate === 0);
  }
});

test('SPAN: §9\'s stop rule (relative to |b|) stops too early where |A·q| ≪ |b|', () => {
  const v = judgeJob(spanJob, ARNOLDI_S9, { jobs });
  assert.deepEqual(v.tests.filter((t) => !t.ok).map((t) => t.name), ['one large eigenvalue', 'random, n = 30']);
  assert.match(v.tests.find((t) => t.name === 'one large eigenvalue').message, /stops too early/);
});

test('STAIRCASE: hessenbergQR (reference and a player\'s) passes the game\'s tests within stairCap(n) each', () => {
  for (const [who, program] of [['reference', HESSQR], ['player', PLAYER_HESSENBERGQR]]) {
    const v = judgeJob(staircaseJob, program, { jobs });
    assert.ok(v.ok, `${who}: ${failed(v).join('; ')}`);
    for (const t of v.tests) {
      const k = testsOf(staircaseJob).find((d) => d.name === t.name).dims.k;
      assert.equal(t.cap, stairCap(k));
      assert.ok(t.time <= t.cap);
    }
    for (const name of ['H all zero', 'top left entry 0', 'g = (5, 0, …, 0)']) assert.ok(v.tests.find((t) => t.name === name).ok);
    assert.equal(v.tests[0].calls.givens ?? 0, who === 'reference' ? 2 : 0);
  }
});

test('ONE-WAY FLOW: arnoldi, hessenbergQR and backsolve compose; arnoldi applies FLOW\'s plate, not SPAN\'s sealed operator', () => {
  resetOpCalls();
  const v = judgeJob(flowJob, FLOW, { jobs });
  assert.ok(v.ok, failed(v).join('; '));
  for (const t of v.tests) {
    assert.equal(t.cap, 3300000);
    assert.ok(t.time <= 3300000);
    const { arnoldi, apply, hessenbergQR, givens, backsolve } = t.calls;
    assert.deepEqual({ arnoldi, apply, hessenbergQR, givens, backsolve }, { arnoldi: 1, apply: 64, hessenbergQR: 1, givens: 64, backsolve: 1 });
    assert.ok(t.error <= 1);
  }
  assert.deepEqual({ ...opCalls }, { sealed: 0, plate: 192 });
  // and in the numbers: on the plate, A·Q[:, j] lies in the span of Q[:, 0..j+1] (the Arnoldi relation)
  const deck = testsOf(flowJob)[0], run = testRun(flowJob, FLOW, deck, { jobs });
  run.finish();
  const Q = memOf(run.state).Q, col = (j) => Q.map((r) => r[j]), A = plateOf(deck);
  for (const j of [0, 10, 40, 62]) {
    let w = A.apply(col(j));
    const len = Math.hypot(...w);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i <= j + 1; i++) { const q = col(i), h = q.reduce((s, x, r) => s + x * w[r], 0); w = w.map((x, r) => x - h * q[r]); }
    assert.ok(Math.hypot(...w) <= 1e-4 * len, `column ${j}: ${Math.hypot(...w) / len}`);
  }
});

test('ONE-WAY FLOW: a player\'s arnoldi and hessenbergQR compose in all four combinations (saved[jobId].accepted)', () => {
  const combos = { neither: {}, arnoldi: { span: PLAYER.span }, hessenbergQR: { staircase: PLAYER.staircase }, both: PLAYER };
  const cycles = {};
  for (const [name, saved] of Object.entries(combos)) {
    const v = judgeJob(flowJob, FLOW, { jobs, saved });
    assert.ok(v.ok, `${name}: ${failed(v).join('; ')}`);
    for (const t of v.tests) assert.ok(t.time <= 3300000 && t.calls.apply === 64);
    // the player's hessenbergQR makes its own c and s: no givens calls
    assert.equal(v.tests[0].calls.givens ?? 0, name === 'hessenbergQR' || name === 'both' ? 0 : 64);
    cycles[name] = v.time;
  }
  assert.equal(new Set(Object.values(cycles)).size, 4, JSON.stringify(cycles)); // four different programs ran
});

test('ONE-WAY FLOW: k = 60 misses on eddy 6 by about 1.5×, 64 to 68 pass, 72 goes over 3,300,000 cycles', () => {
  const at = (k) => { const job = makeFlowJob(k); return judgeJob(job, FLOW, { jobs: gmresJobs(job) }); };
  const v60 = at(60);
  assert.deepEqual(v60.tests.filter((t) => !t.ok).map((t) => t.name), ['eddy 6, corners']);
  const e = v60.tests[2].error;
  assert.ok(e > 1.3 && e < 1.7, `k = 60: ${e}`);
  assert.ok(at(68).ok);
  const v72 = at(72);
  for (const t of v72.tests) assert.equal(t.fault?.kind, 'cycle-cap');
});

test('ONE-WAY FLOW: the call quota faults with call-quota (63 calls at k = 64; 100 calls at k = 101)', () => {
  const one = (job) => { const run = testRun(job, FLOW, testsOf(job)[0], { jobs: gmresJobs(job) }); run.finish(); return run.verdict(); };
  const q63 = one(makeFlowJob(64, { limits: { cyclesPerTest: 3300000, calls: { apply: 63 } } }));
  assert.equal(q63.fault?.kind, 'call-quota');
  assert.equal(q63.calls.apply, 63);
  // with the game's limits, k = 101 is over the cycle cap long before call 101 …
  assert.equal(one(makeFlowJob(101)).fault?.kind, 'cycle-cap');
  // … so the quota is seen with the cycle cap lifted
  const q100 = one(makeFlowJob(101, { limits: { cyclesPerTest: 1e8, calls: { apply: 100 } } }));
  assert.equal(q100.fault?.kind, 'call-quota');
  assert.equal(q100.calls.apply, 100);
});

test('ONE-WAY FLOW on the screen: steps, trace window, replay, tape, drift, cancel', async () => {
  const deck = testsOf(flowJob)[2]; // eddy 6, corners (memory preloaded with 9s)
  const mk = (o = {}) => testRun(flowJob, FLOW, deck, { jobs, ...o });
  // the longest single step at any depth: w -= Q.hereLeft * H.hereUp at the last column, 2·144·64 cycles
  const stepped = mk();
  let longest = 0, c0 = 0, steps = 0;
  while (stepped.running) { stepped.advance({ steps: 1 }); longest = Math.max(longest, stepped.cycles - c0); c0 = stepped.cycles; steps++; }
  assert.equal(longest, 2 * 144 * 64);
  assert.equal(stepped.cycles, 2772513);
  assert.ok(stepped.verdict().ok);
  // advance({ ms }) reads the clock once 8,192 cycles have passed, not only every 16 steps (run.js)
  // (late in arnoldi, where a column's steps take about 18,000 cycles)
  const sliced = mk();
  for (let c = 0; sliced.cycles - c < 15000;) { c = sliced.cycles; sliced.advance({ steps: 1 }); }
  const [s0, k0] = [sliced.steps, sliced.cycles];
  sliced.advance({ ms: 1e-6 });
  assert.ok(sliced.steps - s0 < 16 && sliced.cycles - k0 >= 8192, `${sliced.steps - s0} steps, ${sliced.cycles - k0} cycles`);
  // the default trace window holds every stop of the player's program: tiles' steps are not stops
  const traced = mk({ trace: true });
  traced.finish();
  const tr = traced.trace;
  assert.equal(tr.count, 6); // the six steps of GMRES
  assert.equal(tr.records.length, 6);
  assert.equal(tr.at(0).changes.length, 144 * 64 + 65 * 64 + 1); // the arnoldi call: Q, H and m at once
  assert.equal(tr.at(3).changes.length, 65 * 64 + 65); // hessenbergQR: H and g
  const late = tr.count - 2, replay = replayTo((o) => mk({ trace: o }), late);
  assert.equal(replay.status, 'paused');
  for (const name of ['u', 'y', 'g']) assert.deepEqual(replay.trace.stateAt(late).arrays[name].d.map((r) => String(r[0])), tr.stateAt(late).arrays[name].d.map((r) => String(r[0])));
  // a tape window deep in the run (inside arnoldi: tiles written in Frames are seen)
  const taped = mk({ tape: { from: 1000000, max: 2000 } });
  taped.finish();
  assert.equal(taped.tape.entries.length, 2000);
  assert.equal(taped.tape.entries[0].stop, 0);
  // drift at the end: u, Q and H within 10⁻⁵ of their largest entries
  const d = driftOf(stepped.state);
  for (const name of ['u', 'Q', 'H']) assert.ok(d[name].rel < 1e-5, `${name}: ${d[name].rel}`);
  // judgeJobAsync, cancelled mid-run through its signal
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 100);
  const v = await judgeJobAsync(flowJob, FLOW, { jobs, signal: ac.signal, sliceMs: 8 });
  assert.equal(v.cancelled, true);
  assert.equal(v.ok, false);
  const last = v.tests.at(-1);
  assert.equal(last.broken, 'cancelled');
  assert.ok(last.time > 0 && last.time < 3300000);
});
