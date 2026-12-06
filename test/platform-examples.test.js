// The three example jobs of docs/JOB-AUTHORING.md §4.1, as written there, and what the comments
// there say the engine reports. Change both together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, JobSession, validateJob } from '../src/engine/index.js';
import { vector, scalar, verdict, drawNative, operatorNative, tableDriver } from '../src/jobs/util.js';

const probe = {
  id: 'probe-demo', precision: 4, features: ['vector'], dims: ['n'],
  routines: [{ name: 'estimate', params: [vector('v', 'scratch'), vector('y', 'scratch'), scalar('s', 'out')] }],
  natives: {
    apply: operatorNative({ matrix: (t) => t.A, cost: ({ rows, cols }) => 2 * rows * cols, x: 'v', y: 'y' }),
    signs: drawNative({ kind: 'sign', shape: 'vector' }),
  },
  limits: { calls: { apply: 8 } },
  samples: {
    at: ['apply'], args: ['v'], channels: ['estimate'],
    measure(test, mem, info, e) {
      if (e.kind === 'end') return info.diag.sum / info.returns.apply;
      const v = e.args.v, y = test.A.map((row) => row.reduce((s, a, j) => s + a * v[j], 0));
      info.diag.sum = (info.diag.sum || 0) + v.reduce((s, x, i) => s + x * y[i], 0);
      return info.diag.sum / e.n;
    },
  },
  views: [{ kind: 'trace', title: 'running estimate',
    data: () => ({ series: [{ label: 'vᵀAv', from: 'samples' }], x: { calls: 'apply' } }) }],
  tests: () => [{ name: 'diagonal', dims: { n: 3 }, A: [[1, 0, 0], [0, 2, 0], [0, 0, 3]] }],
  check: (test, mem) => verdict(Math.abs(mem.s - 6) / 6, 0.05, 'relative error'),
};

const table = {
  id: 'table-demo', precision: 4, features: [], dims: [],
  routines: [{ name: 'half', params: [scalar('a', 'in'), scalar('h', 'out')] }],
  disabled: ['/'],
  driver: tableDriver({ routine: 'half', values: (t) => t.values,
    row: (a, [h]) => ({ at: a, value: h, error: Math.abs(h - a / 2) }), cycles: 3 }),
  table: { by: 'error', limit: 100 },
  tests: () => [{ name: 'a few', values: [1, 3, 7.5, 100] }],
  check: (test, mem, info) => verdict(Math.max(...info.table.map((r) => r.error)), 1e-3, 'largest error'),
  rejects: [{ label: 'divides', sources: { half: 'return a / 2\n' }, error: "'/' is disabled" }],
};

const drum = {
  id: 'drum-demo', precision: 4, features: ['vector'], dims: ['n'],
  routines: [{ name: 'total', params: [vector('x', 'in'), scalar('s', 'out')] }],
  store: { lines: 4, words: 8, miss: 50 },
  limits: { registers: 3 },
  allowance: ({ n }) => 2 * n + 100,
  tests: () => [{ name: 'sixteen', dims: { n: 16 }, inputs: { x: Array.from({ length: 16 }, (_, i) => i) } }],
  check: (test, mem) => verdict(Math.abs(mem.s - 120), 0.5, 'error'),
  views: [{ kind: 'store', title: 'the drum' }],
};

test('JOB-AUTHORING §4.1 probe: quota, draws, samples and a trace view', () => {
  assert.deepEqual(validateJob(probe), []);
  const src = { estimate: 't = 0\nfor k in range(8):\n    signs(v)\n    apply(v, y)\n    t = t + dot(v, y)\nreturn t / 8\n' };
  const r = runJob(probe, src);
  assert.equal(r.passed, true, r.failures.join('; '));
  assert.deepEqual([r.decks[0].calls, r.decks[0].quotas], [{ apply: 8 }, { apply: 8 }]);
  const run = new JobSession(probe, src).startDeck(0);
  run.run();
  assert.deepEqual(run.viewData(0).data.series[0].y, [6, 6, 6, 6, 6, 6, 6, 6, 6]);
  const nine = runJob(probe, { estimate: src.estimate.replace('range(8)', 'range(9)') }).decks[0];
  assert.equal(nine.fault.message, 'call quota: apply may be called 8 times on this deck; this was call 9');
});

test('JOB-AUTHORING §4.1 table: tableDriver, rows, and the reject', () => {
  assert.deepEqual(validateJob(table), []);
  const r = runJob(table, { half: 'return a * 0.5\n' });
  assert.equal(r.passed, true, r.failures.join('; '));
  assert.deepEqual(r.decks[0].table.rows[0], { at: 1, value: 0.5, error: 0, cycles: 1, steps: 2 });
  const errs = new JobSession(table, table.rejects[0].sources).errors.map((e) => e.message);
  assert.ok(errs.some((m) => m.includes(table.rejects[0].error)));
});

test('JOB-AUTHORING §4.1 drum: store, allowance and registers', () => {
  assert.deepEqual(validateJob(drum), []);
  const d = runJob(drum, { total: 'n = len(x)\ns = 0\nfor i in range(n):\n    s = s + x[i]\nreturn s\n' }).decks[0];
  assert.deepEqual([d.ok, d.cycles, d.allowance, d.overAllowance], [true, 116, 132, false]);
  assert.deepEqual([d.store.touches, d.store.hits, d.store.misses], [16, 14, 2]);
  const errs = new JobSession(drum, { total: 'n = len(x)\ns = 0\nt = 0\nfor i in range(n):\n    s = s + x[i]\nreturn s\n' }).errors.map((e) => e.message);
  assert.deepEqual(errs, ['too many names: the machine has 3 registers, and this routine uses 4 names (n, s, t, i); reuse a name, or keep values in an array']);
});
