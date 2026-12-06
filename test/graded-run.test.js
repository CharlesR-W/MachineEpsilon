import test from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, libraryListing, runJob } from '../src/engine/index.js';
import { makeJob, IN, OUT, VEC } from './helpers.js';

function fixture(extra = {}) {
  return {
    ...makeJob({ params: [IN('a'), OUT('s')] }),
    tests: () => [1, 2, 3].map((a) => ({ name: String(a), dims: {}, inputs: { a } })),
    check: (deck, mem) => ({ ok: mem.s === deck.inputs.a, message: 'Return the input.' }),
    ...extra,
  };
}
const sources = { main: 'if a > 1:\n    t = a * 2\nreturn a' };

test('graded Run pauses first on test two, Continue crosses the hit once and keeps a full trace', () => {
  const job = fixture(), session = new JobSession(job, sources);
  const run = session.startRun({ breakpoints: new Set(['main:2']) });
  assert.equal(run.advance(Infinity), 'breakpoint');
  assert.equal(run.current.index, 1);
  assert.equal(run.current.tracing, true);
  assert.deepEqual(run.decks.map((d) => d.index), [0]);
  assert.equal(run.current.state().position.line, 2);
  assert.equal(run.current.state().tape[0].op, '>');
  assert.equal(run.advance(Infinity), 'breakpoint');
  assert.equal(run.continue(), 'running');
  assert.equal(run.advance(Infinity), 'breakpoint');
  assert.equal(run.current.index, 2);
  run.continue();
  assert.equal(run.advance(Infinity), 'accepted');
  assert.deepEqual(run.result, { ...runJob(job, sources), complete: true });
  assert.equal(run.current.index, 2);
});

test('Try at a breakpoint invalidates prior decks and Continue grades fresh inputs', () => {
  const session = new JobSession(fixture(), sources);
  const points = new Set(['main:2']), run = session.startRun({ breakpoints: points });
  assert.equal(run.advance(Infinity), 'breakpoint');
  const tried = run.current;
  assert.equal(tried.execImmediate('a = 99').ok, true);
  assert.equal(tried.frame().scalars.find((v) => v.name === 'a').value, 99);
  run.continue();
  assert.equal(run.current, null);
  assert.deepEqual(run.decks, []);
  points.clear();
  assert.equal(run.advance(Infinity), 'accepted');
  assert.equal(run.result.decks.length, 3);
  assert.equal(session.startRun().advance(Infinity), 'accepted');
});

test('Run reports an aggregate limit even when every deck passed', () => {
  const run = new JobSession(fixture({ limits: { size: 1 } }), sources).startRun();
  assert.equal(run.advance(Infinity), 'over-limit');
  assert.ok(run.result.decks.every((d) => d.ok));
  assert.ok(run.result.complete);
  assert.match(run.result.failures.join(' '), /SIZE/);
  assert.equal(run.result.passed, false);
});

test('Run keeps the failing deck, its reason and its memory, including a driver-only failure', () => {
  for (const [job, src, expected, line, message] of [
    [fixture(), 'return 1.0 / (a - 2)', 'fault', 1, /division by zero/],
    [fixture(), 'return 0', 'rejected', null, /Return the input/],
    [fixture({ allowance: () => 1, check: () => ({ ok: true }) }), 'return a * a + a', 'rejected', null, /allowance/],
    [fixture({ *driver(ctx) { ctx.fail('driver stopped'); } }), 'return a', 'rejected', null, /driver stopped/],
    [fixture({ *driver(ctx) { yield* ctx.call('main'); }, check: () => ({ ok: true }),
      limits: { cyclesPerTest: 0 } }), 'return a * a', 'fault', 1, /cycle limit/],
  ]) {
    // Keep the first deck green for the division fault on the second.
    if (src.includes('(a - 2)')) job.check = () => ({ ok: true });
    const run = new JobSession(job, { main: src }).startRun();
    assert.equal(run.advance(Infinity), expected);
    assert.equal(run.current.state().position?.line ?? null, line);
    assert.match(run.current.result.message, message);
    assert.equal(run.result.complete, false);
    assert.equal(run.result.passed, false);
  }
});

test('a driver-level fault has a reason and no player source position', () => {
  const job = fixture({ natives: { read: { params: [], run(io) { io.fault('bad reading'); } } },
    *driver(ctx) { yield* ctx.call('read'); } });
  const run = new JobSession(job, sources).startRun();
  assert.equal(run.advance(Infinity), 'fault');
  assert.match(run.current.fault.message, /bad reading/);
  assert.equal(run.current.state().position, null);
});

test('Stop abandons a graded Run inside one statement and leaves its output untouched', () => {
  const job = fixture(), run = new JobSession(job, { main: 'return sum(0 for i in range(1000000000))' }).startRun();
  // The first zero-length slice may pause between the driver and the player routine.
  while (!run.current?.statements) assert.equal(run.advance(1), 'running');
  const paused = run.current;
  assert.equal(paused.state().position.line, 1);
  assert.ok(paused.state().steps > 1);
  assert.equal(paused.snapshot().s, undefined);
  run.stop();
  assert.equal(run.advance(Infinity), 'stopped');
  assert.equal(run.result, null);
  assert.equal(paused.snapshot().s, undefined);
});

test('first-line breakpoints repeat on each test, including after stepping to another breakpoint', () => {
  const points = new Set(['main:1', 'main:3']);
  const run = new JobSession(fixture(), sources).startRun({ breakpoints: points });
  assert.equal(run.advance(Infinity), 'breakpoint');
  assert.equal(run.current.statements, 0);
  run.current.step(); // deck one skips the branch
  assert.equal(run.current.state().position.line, 3);
  run.continue();
  assert.equal(run.advance(Infinity), 'breakpoint');
  assert.equal(run.current.index, 0);
  run.continue();
  assert.equal(run.advance(Infinity), 'breakpoint');
  assert.equal(run.current.index, 1);
  assert.equal(run.current.statements, 0);
  run.stop();
  assert.equal(run.advance(Infinity), 'stopped');
  assert.equal(run.current, null);
  assert.equal(run.result, null);
});

test('library listing filters direct entries and seals unsolved Bureau sources', () => {
  const owner = { id: 'owner', routines: [{ name: 'copy', params: [VEC('v')] }], brief: { summary: 'Copy a vector' } };
  const job = { disabled: ['sqrt'], library: ['copy', 'missing'], natives: {
    draw: { params: [OUT('k')], cost: 1 },
    apply: { params: [VEC('x')], cost() { throw new Error('must not execute to list it'); }, costText: '3n cycles' },
  } };
  const info = [{ name: 'copy', owner, available: true, from: 'bureau' }, { name: 'missing', available: false }];
  const library = { copy: { source: 'sealed', job: owner }, nested: { source: 'secret', job: owner } };
  const listing = libraryListing(job, { library, info });
  assert.ok(listing.builtins.some((b) => b.name === 'dot'));
  assert.ok(!listing.builtins.some((b) => b.name === 'sqrt'));
  assert.deepEqual(listing.natives.map((n) => [n.signature, n.cost]), [['k = draw()', '1 cycle'], ['apply(x)', '3n cycles']]);
  assert.deepEqual(listing.routines, [{ name: 'copy', owner: 'owner', from: 'bureau', source: null,
    signature: 'def copy(v):', description: 'Copy a vector', cost: null }]);
  assert.equal(libraryListing(job, { library, info, solved: new Set(['owner']) }).routines[0].source, 'sealed');
  info[0].from = 'player';
  assert.equal(libraryListing(job, { library, info }).routines[0].source, 'sealed');
});
