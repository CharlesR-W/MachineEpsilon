// The Drift view's scale: each answer entry's allowance, found from the job's own check (adapter driftAllowance).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameJob, programOf, TestView, testsFor, driftAllowance, worstDrift, numValue } from '../src/ui/frames-adapter.js';

const once = (...orders) => ({ kind: 'once', orders });
async function run(id, sheet, name) {
  const job = frameJob(id), i = testsFor(job).findIndex((t) => t.name === name);
  assert.ok(i >= 0, `${id} has a test "${name}"`);
  const view = new TestView(job, programOf(job, sheet ?? job.reference), i, { drift: true });
  await view.ready;
  return view;
}
// each entry's drift ÷ its allowance, at the end of the run
const ratios = (view, a) => view.windows[0].run.state.arrays[a.name].d.flat().map((x, k) => Math.abs(numValue(x) - x.s) / a.at(k));

test('RESIDUE: the entry furthest over its own allowance is the one the check failed, by the same multiple', async () => {
  for (const name of ['extreme column scales', 'nearly balanced', 'columns of mixed scale']) {
    const view = await run('residue', [once('r = b - wide(A * x)')], name);
    const a = driftAllowance(view);
    assert.ok(a && a.name === 'r' && !a.uniform, name);
    const r = ratios(view, a), worst = Math.max(...r);
    assert.ok(view.verdict.error > 1, `${name} fails`);
    assert.ok(Math.abs(worst / view.verdict.error - 1) < 0.01, `${name}: worst ${worst} against error ${view.verdict.error}`);
  }
});

test('RESIDUE "nearly balanced": each row has its own allowance, so a smaller drift can be further over', async () => {
  const view = await run('residue', [once('r = b - A * x')], 'nearly balanced');
  const a = driftAllowance(view), d = view.windows[0].run.state.arrays.r.d.flat().map((x) => Math.abs(numValue(x) - x.s));
  const r = ratios(view, a);
  assert.notEqual(d.indexOf(Math.max(...d)), r.indexOf(Math.max(...r)));
});

test('REFINE: one allowance for every entry of x (0.1% of the largest entry of the exact answer)', async () => {
  const view = await run('refine', [once('F = A', 'r = b', 'solve(F, r, x)')], 'sensitive, 2 by 2');
  const a = driftAllowance(view);
  assert.ok(a && a.name === 'x' && a.uniform);
  assert.ok(Math.abs(Math.max(...ratios(view, a)) / view.verdict.error - 1) < 0.01);
  const ref = await run('refine', null, 'sensitive, 2 by 2');
  const b = driftAllowance(ref);
  assert.ok(Math.abs(b.at(0) / a.at(0) - 1) < 1e-6, 'the allowance belongs to the test, not the program');
});

test('no allowance: a job with a driver, a run not over, a wrong method', async () => {
  const so = frameJob('standing-order') || frameJob('standingOrder');
  if (so) { const v = new TestView(so, programOf(so, so.reference), 0, { drift: true }); await v.ready; assert.equal(driftAllowance(v), null); }
  const job = frameJob('residue'), v = new TestView(job, programOf(job, job.reference), 0, { drift: true });
  assert.equal(driftAllowance(v), null, 'before the run is over');
  await v.ready;
  // r = b + A × x: its value without rounding is not the residual, so no scale is read off the check
  const wrong = await run('residue', [once('r = b + A * x')], 'nearly balanced');
  assert.equal(driftAllowance(wrong), null);
});

test('SMALL DIFFERENCE "x = 0.75": a single number gets the 3% allowance of the exact answer 0.5, a wrong number none', async () => {
  const ref = await run('small-difference', null, 'x = 0.75');
  const a = driftAllowance(ref);
  assert.ok(a && a.name === 'e' && a.uniform);
  assert.ok(Math.abs(a.at(0) / 0.015 - 1) < 1e-6, `allowance ${a.at(0)}`);
  // e = 1 / 3 and e = 1 / 7 fail without rounding, so their drift ÷ error is no allowance
  for (const step of ['e = 1 / 3', 'e = 1 / 7']) {
    const wrong = await run('small-difference', [once(step)], 'x = 0.75');
    assert.ok(wrong.verdict.error > 1, `${step} fails`);
    assert.equal(driftAllowance(wrong), null, step);
  }
});

test('worstDrift: arrays and numbers, 0 when nothing drifted', async () => {
  const view = await run('residue', [once('r = b - A * x')], 'nearly balanced');
  const st = view.windows[0].run.state;
  assert.ok(worstDrift(st, 'r') > 0);
  assert.equal(worstDrift(st, 'A'), 0);
  assert.equal(worstDrift(st, 'nothing'), 0);
});
