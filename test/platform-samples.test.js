// Samples (API §10.4) and views (§10.6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob, validateJob, validateViews, checkViewData } from '../src/engine/index.js';

const vec = (name, mode, shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });

const apply = { params: [vec('v', 'in'), vec('w', 'out')], cost: 5, run(io) { for (let i = 0; i < io.args.v.length; i++) io.args.w.set(i, io.args.v.get(i) / 2); } };

function sampled(samples, over = {}) {
  const count = { name: 'm', kind: 'scalar', type: 'int', mode: 'in' };
  return {
    id: 'smp', precision: 4, features: ['vector'], dims: ['n', 'm'],
    natives: { apply },
    memory: [vec('x', 'inout'), vec('y', 'inout'), count],
    routines: [{ name: 'f', params: [vec('x', 'inout'), vec('y', 'inout'), count] }],
    tests: () => [{ name: 'd', dims: { n: 2, m: 3 }, inputs: { x: [8, 4], m: 3 } }],
    check: (t, mem) => ({ ok: mem.x[0] < 8 }),
    samples,
    ...over,
  };
}
// m applies, each halving x
const loop = { f: 'for i in range(m):\n    apply(x, y)\n    x[:] = y[:]\n' };

test('samples: before, call and end checkpoints, one ordinal k, n counts completed calls, args as at call start', () => {
  const events = [];
  const j = sampled({
    at: ['apply', 'end'], before: ['apply'], args: ['v', 'w'], channels: ['x0'],
    measure(t, mem, info, e) { events.push({ kind: e.kind, k: e.k, n: e.n, args: e.args, results: e.results, x0: mem.x[0], returns: info.returns.apply }); return mem.x[0]; },
  });
  const run = new JobSession(j, loop).startDeck(0);
  run.run();
  assert.equal(run.result.ok, true);
  assert.deepEqual(events.map((e) => [e.kind, e.k, e.n]), [['before', 1, 0], ['call', 2, 1], ['before', 3, 1], ['call', 4, 2], ['before', 5, 2], ['call', 6, 3], ['end', 7, null]]);
  // args are the arguments when the call began, even for the output w
  assert.deepEqual(events[0].args, { v: [8, 4], w: [0, 0] });
  assert.deepEqual(events[1].args, { v: [8, 4], w: [0, 0] });
  assert.deepEqual(events[3].args, { v: [4, 2], w: [4, 2] });
  assert.deepEqual(events[1].x0, 8); // the call checkpoint is before the copy statement
  assert.deepEqual(events[2].x0, 4);
  assert.deepEqual(events[6], { kind: 'end', k: 7, n: null, args: {}, results: {}, x0: 1, returns: 3 });
  const s = run.samples();
  assert.deepEqual(s.channels, ['x0']);
  assert.equal(s.checkpoints, 7);
  assert.deepEqual(s.points.map((p) => p.y[0]), [8, 8, 4, 4, 2, 2, 1]);
  assert.deepEqual(s.points[1], { kind: 'call', at: 'apply', k: 2, n: 1, cycles: 5 + s.points[1].cycles - 5, steps: s.points[1].steps, calls: { apply: 1 }, y: [8] });
  assert.equal(s.points[6].cycles, run.vm.cycles);
  assert.deepEqual(run.result.samples, s);
});

test('samples: routine results, nested calls complete first, faults and failures at the end', () => {
  const events = [];
  const j = sampled({
    at: ['g', 'apply'], channels: ['v'],
    measure(t, mem, info, e) { events.push([e.kind, e.at, e.k, e.results, e.fault && e.fault.kind]); return 1; },
  }, { routines: [{ name: 'f', params: [vec('x', 'inout'), vec('y', 'inout')] }, { name: 'g', params: [vec('x', 'inout'), vec('y', 'inout'), { name: 's', kind: 'scalar', type: 'real', mode: 'out' }] }] });
  const r = runJob(j, { f: 's = g(x, y)\nx[5] = 1\n', g: 'apply(x, y)\nreturn 2.5\n' });
  assert.equal(r.decks[0].fault.kind, 'index');
  assert.deepEqual(events, [['call', 'apply', 1, {}, null], ['call', 'g', 2, { s: 2.5 }, null], ['end', 'end', 3, {}, 'index']]);
  const failing = sampled({ channels: ['v'], measure(t, m, i, e) { if (e.kind === 'end') events.push(e.failure); return 0; } }, { driver: function* (ctx) { yield* ctx.call('f'); ctx.fail('nope'); } });
  runJob(failing, loop);
  assert.equal(events.at(-1), 'nope');
});

test('samples: measure is protected: mutations go nowhere, results identical with and without samples', () => {
  const base = sampled(undefined);
  delete base.samples;
  const hostile = sampled({
    at: ['apply'], before: ['apply'], args: ['v'],
    measure(t, mem, info, e) {
      mem.x[0] = 1e9; if (e.args.v) e.args.v[0] = 1e9; info.diag.seen = (info.diag.seen || 0) + 1;
      assert.throws(() => { t.inputs.x[0] = 1; });
      info.calls.apply = 99; info.state.z = 1;
      return info.diag.seen;
    },
  });
  const thrower = sampled({ at: ['apply'], measure() { throw new Error('boom'); } });
  const src = { f: 'for i in range(m):\n    apply(x, y)\n    x[:] = y[:]\nfor i in range(m):\n    apply(x, y)\n    x[:] = y[:]\n' };
  const strip = (d) => { const { samples, ...rest } = d; return rest; };
  const a = runJob(base, src), b = runJob(hostile, src), c = runJob(thrower, src);
  assert.deepEqual(b.decks.map(strip), a.decks);
  assert.deepEqual(c.decks.map(strip), a.decks);
  assert.deepEqual(b.decks[0].samples.points.map((p) => p.y[0]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  const cs = c.decks[0].samples;
  assert.deepEqual(cs.errors, [{ where: 'samples', at: 'apply', k: 1, message: 'boom' }]);
  assert.equal(cs.checkpoints, 7);
  assert.deepEqual(cs.points.map((p) => [p.kind, p.y[0]]), [['call', null], ['end', null]]);
  // a malformed return is a diagnostic error too
  const bad = runJob(sampled({ channels: ['a', 'b'], measure: () => 3 }), loop).decks[0];
  assert.equal(bad.ok, true);
  assert.match(bad.samples.errors[0].message, /one value, but there are 2 channels/);
  // object and array forms; non-finite stored as null
  const obj = runJob(sampled({ at: ['apply'], channels: ['a', 'b'], measure: (t, m, i, e) => (e.k === 1 ? { a: NaN } : [1, null]) }), loop).decks[0];
  assert.deepEqual(obj.samples.points.map((p) => p.y), [[null, null], [1, null], [1, null], [1, null]]);
});

test('samples: identical traced, untraced, stepped and in Verify', () => {
  const j = sampled({ at: ['apply'], before: ['apply'], measure: (t, mem) => mem.x[0] + mem.x[1] });
  const s = new JobSession(j, loop);
  const traced = s.startDeck(0); traced.run();
  const quiet = s.startDeck(0, { tracing: false }); quiet.run();
  const stepped = s.startDeck(0); while (!stepped.finished) stepped.step();
  const v = s.verify(); v.advance(Infinity);
  for (const other of [quiet.samples(), stepped.samples(), v.result.decks[0].samples]) assert.deepEqual(other, traced.samples());
});

test('samples: thinning by a doubling stride keeps (k − 1) mod stride = 0 and the end; measure-count bound', () => {
  let calls = 0;
  const j = sampled({ at: ['apply'], limit: 16, measure: () => { calls++; return 0; } }, { tests: () => [{ name: 'd', dims: { n: 1, m: 100 }, inputs: { x: [8], m: 100 } }] });
  const d = runJob(j, loop).decks[0];
  const s = d.samples;
  assert.equal(s.checkpoints, 101);
  assert.equal(s.stride, 8);
  const ks = s.points.map((p) => p.k);
  assert.deepEqual(ks, [1, 9, 17, 25, 33, 41, 49, 57, 65, 73, 81, 89, 97, 101]);
  assert.ok(s.points.slice(0, -1).every((p) => (p.k - 1) % s.stride === 0));
  const K = 100, L = 16;
  assert.ok(calls <= L + (L / 2) * Math.ceil(Math.log2(K / L)) + 1, `measure called ${calls} times`);
});

test('samples: validation', () => {
  const v = (samples) => validateJob(sampled(samples)).join('; ');
  assert.match(v({ at: ['nothing'], measure: () => 0 }), /samples.at: 'nothing'/);
  assert.match(v({ before: ['end'], measure: () => 0 }), /samples.before/);
  assert.match(v({ limit: 15, measure: () => 0 }), /even integer ≥ 16/);
  assert.match(v({ at: ['apply'] }), /samples.measure\(test, mem, info, event\) must be a function/);
  assert.match(v({ args: ['zz'], at: ['apply'], measure: () => 0 }), /samples.args: 'zz'/);
  assert.equal(v({ at: ['apply', 'end'], measure: () => 0 }), '');
});

// ------------------------------------------------------------------ views

test('views: validateViews and checkViewData accept the schema and name what is wrong', () => {
  const ok = sampled({ at: ['apply'], channels: ['r'], measure: () => 0 }, {
    views: [
      { kind: 'trace', title: 'r', data: () => ({ series: [{ label: 'r', from: 'samples', channel: 'r' }], x: { calls: 'apply' }, logy: true }) },
    ],
  });
  assert.deepEqual(validateViews(ok), []);
  assert.match(validateViews({ ...ok, views: [{ kind: 'store', title: 'drum' }] }).join(';'), /a store view needs a job with store/);
  assert.deepEqual(validateViews({ ...ok, store: { lines: 4, words: 4, miss: 10 }, views: [{ kind: 'store', title: 'drum' }] }), []);
  assert.match(validateViews({ ...ok, views: [{ kind: 'pie', title: 'x', data: () => ({}) }] }).join(';'), /kind/);
  assert.match(validateViews({ ...ok, views: [{ kind: 'spy', title: 'x' }] }).join(';'), /data/);
  assert.deepEqual(checkViewData('spy', { cells: [[1, 0], [0, null]], base: [[true, false], [false, true]], threshold: 0.1 }), []);
  assert.deepEqual(checkViewData('spy', { cells: [] }), []);
  assert.notDeepEqual(checkViewData('spy', { cells: [[1, 0], [0]] }), []);
  assert.deepEqual(checkViewData('heat', { cells: [[NaN, Infinity, null]], log: true, floor: 1e-9, max: 10, caption: 'sizes' }), [], 'a cell that is not a number is drawn hatched');
  assert.notDeepEqual(checkViewData('heat', { cells: [['1']] }), []);
  assert.deepEqual(checkViewData('plot', { x: [1, 2], series: [{ label: 'a', y: [1, null] }], xlabels: ['p', 'q'], floor: 1e-17 }), []);
  assert.notDeepEqual(checkViewData('plot', { x: [1, 2], series: [{ label: 'a', y: [1] }] }), []);
  assert.notDeepEqual(checkViewData('plot', { x: [1], series: [{ label: 'a', y: [1] }], floor: 0 }), []);
  assert.deepEqual(checkViewData('ticks', { truth: [1, 2], marks: [1.5], scale: 2, window: [0.4, 1.05] }), []);
  assert.notDeepEqual(checkViewData('ticks', { truth: [1], marks: [], window: [1, 1] }), []);
  assert.deepEqual(checkViewData('field', { cells: [[-1, 1]] }), []);
  assert.notDeepEqual(checkViewData('trace', { series: [{ label: 'a', y: [1, 2], x: [1] }] }), []);
  assert.notDeepEqual(checkViewData('trace', { series: [{ label: 'a', from: 'samples', channel: 'q' }] }, ok), []);
  // every option a panel draws is accepted (API §10.6) …
  assert.deepEqual(validateViews({ ...ok, views: [{ kind: 'spy', title: 'x', about: 'What it shows.', data: () => ({}) }] }), []);
  assert.deepEqual(checkViewData('spy', { cells: [[1, 0]], groups: [0, 1], threshold: 0.5, caption: 'two groups' }), []);
  assert.deepEqual(checkViewData('field', { cells: [[-1, 1]], scale: 2 }), []);
  const chart = { logx: true, logy: true, floor: 1e-9, points: true, select: true, compare: false, xlabel: 'x', ylabel: 'y', caption: 'c', lines: [{ y: 1, label: 'allowed' }, { y: -1 }] };
  assert.deepEqual(checkViewData('plot', { x: new Float64Array([1, 2]), series: [{ label: 'a', y: [1, NaN], faint: true }], ...chart }), []);
  assert.deepEqual(checkViewData('trace', { series: [{ label: 'a', from: 'samples', faint: true }, { label: 'b', y: [1, 2], x: [0, 1] }], x: { calls: 'apply' }, ...chart }), []);
  assert.deepEqual(checkViewData('ticks', { truth: [1], marks: [2, NaN], log: true, stack: false, window: [0.5, 4], caption: 'c' }), []);
  // … and what a panel cannot draw is named: a misspelt key, a grid or a series too large, an empty series list
  assert.match(checkViewData('plot', { x: [1], series: [{ label: 'a', y: [1] }], logY: true }).join(';'), /unknown key 'logY'/);
  assert.match(checkViewData('trace', { series: [{ label: 'a', y: [1], colour: 'red' }] }).join(';'), /series\[0\]: unknown key 'colour'/);
  assert.match(checkViewData('trace', { series: [{ label: 'a', from: [1, 2] }] }).join(';'), /from must be 'samples'/);
  assert.match(checkViewData('trace', { series: [{ label: 'a', from: 'samples', channel: 1 }] }).join(';'), /channel must be the name/);
  assert.match(checkViewData('spy', { cells: Array.from({ length: 401 }, () => [0]) }).join(';'), /at most 400 × 400/);
  assert.match(checkViewData('heat', { cells: [new Array(401).fill(0)] }).join(';'), /at most 400 × 400/);
  assert.match(checkViewData('plot', { x: [], series: [] }).join(';'), /at least one series/);
  assert.match(checkViewData('plot', { x: [1], series: [{ label: '', y: [1] }] }).join(';'), /label must be a non-empty string/);
  assert.match(checkViewData('ticks', { truth: new Array(2001).fill(1), marks: [] }).join(';'), /at most 2000/);
  assert.match(checkViewData('ticks', { truth: [1], marks: [1], log: true, window: [0, 1] }).join(';'), /lo > 0/);
  assert.match(checkViewData('spy', { cells: [[1, 0]], threshold: 1 }).join(';'), /threshold/);
  assert.match(checkViewData('spy', { cells: [[1, 0]], groups: [0] }).join(';'), /groups has 1 entries and cells 2 columns/);
  assert.match(checkViewData('plot', { x: [1], series: [{ label: 'a', y: [1] }], lines: [{ y: 1, colour: 'red' }] }).join(';'), /lines\[0\]: unknown key 'colour'/);
  assert.match(validateViews({ ...ok, views: [{ kind: 'spy', title: 'x'.repeat(29), data: () => ({}) }] }).join(';'), /longer than 28 characters/);
  assert.match(validateViews({ ...ok, views: [{ kind: 'spy', title: 'x', data: () => ({}) }, { kind: 'heat', title: 'x', data: () => ({}) }] }).join(';'), /used twice/);
  assert.match(validateViews({ ...ok, views: [{ kind: 'spy', title: 'x', data: () => ({}), abuot: 'typo' }] }).join(';'), /unknown key 'abuot'/);
  assert.match(validateViews({ ...ok, views: [{ kind: 'spy', title: 'x', about: 7, data: () => ({}) }] }).join(';'), /about must be a string/);
});

test('views: run.viewData resolves traces against samples, catches errors, and is detached', () => {
  const j = sampled({ at: ['apply'], channels: ['x0'], measure: (t, mem, info) => { info.diag.n = (info.diag.n || 0) + 1; return mem.x[0]; } }, {
    views: [
      { kind: 'trace', title: 'x0', data: () => ({ series: [{ label: 'x0', from: 'samples' }, { label: 'mine', y: [3, 4] }], x: { calls: 'apply' } }) },
      { kind: 'plot', title: 'diag', data: (t, mem, info) => { info.diag.n = -1; return { x: [0], series: [{ label: info.status, y: [info.diag.n] }] }; } },
      { kind: 'spy', title: 'bad', data: () => ({ cells: [[1], [1, 2]] }) },
      { kind: 'heat', title: 'throws', data: () => { throw new Error('no heat'); } },
      { kind: 'store', title: 'drum' },
    ],
    store: { lines: 4, words: 4, miss: 10 },
  });
  const run = new JobSession(j, loop).startDeck(0);
  run.run();
  const t = run.viewData(0);
  assert.equal(t.ok, true);
  assert.deepEqual(t.data.series[0], { label: 'x0', from: 'samples', x: [1, 2, 3, 3], y: [8, 4, 2, 1] });
  assert.deepEqual(t.data.series[1], { label: 'mine', y: [3, 4], x: [0, 1] });
  const p = run.viewData(1);
  assert.deepEqual(p.data.series[0], { label: 'done', y: [-1] });
  assert.equal(run.sampler.diag.n, 4); // the view's write went to a copy
  assert.deepEqual(run.viewData(2), { ok: false, kind: 'spy', title: 'bad', error: run.viewData(2).error });
  assert.match(run.viewData(2).error, /cells/);
  assert.deepEqual(run.viewData(3), { ok: false, kind: 'heat', title: 'throws', error: 'no heat' });
  const st = run.viewData(4);
  assert.deepEqual([st.ok, st.kind], [true, 'store']);
  assert.deepEqual(st.data, run.store());
  assert.notEqual(st.data, run.store());
  assert.throws(() => run.viewData(9), /no view 9/);
});
