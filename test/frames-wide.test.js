// wide(…): a formula worked out with twice the machine's digits and rounded once; identity in arithmetic
// (A - mu * identity). Results, cycles, the tape, the shadow, every misuse, and the jobs that prove them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { execSheet, makeEnv, runSheet } from '../src/frames/lang.js';
import { Run, tapeText } from '../src/frames/run.js';
import { checkOffered } from '../src/frames/tiles.js';
import { JOBS, jobById } from '../src/frames/jobs.js';
import { judgeJob } from '../src/frames/judge.js';

const P = 4;
const R = (x, p = P) => fp.fromValue(x, p);
const N = (x) => fp.toNumber(x);
const vec = (name, xs, p = P) => ({ name, kind: 'vec', r: xs.length, c: 1, dims: ['n'], mask: null, d: xs.map((x) => [R(x, p)]) });
const mat = (name, rows, dims = ['n', 'n'], p = P) => ({ name, kind: 'mat', r: rows.length, c: rows[0].length, dims, mask: null, d: rows.map((row) => row.map((x) => R(x, p))) });
const O = (...orders) => ({ kind: 'once', orders });
const vals = (a) => a.d.map((row) => row.map(N));
const num = (name, role = 'in') => ({ name, kind: 'num', role });

// A·x is within 0.0005 of b: the residual is lost when the products are rounded to four digits
const A0 = [[1.234, 2.345], [3.456, 4.567]], X0 = [1.111, 2.222], B0 = [6.582, 13.98];
function state(p = P) {
  const st = { arrays: { A: mat('A', A0, ['n', 'n'], p), x: vec('x', X0, p), b: vec('b', B0, p), r: vec('r', [0, 0], p) }, scal: {}, marks: {} };
  Object.assign(st.scal, { a: R(1, p), bb: R(2.001, p), c: R(1.001, p) });
  for (const name of ['F', 'Q', 'S', 'T']) st.arrays[name] = mat(name, [[0, 0], [0, 0]], ['n', 'n'], p); // kept after the run
  return st;
}
const run = (orders, { st = state(), ...env } = {}) => ({ st, out: runSheet([O(...orders)], st, { P, ...env }) });
const fault = (orders, opts) => { const { out } = run(orders, opts); assert.ok(out.error, `no fault for ${orders}`); return out.error; };

// ---------- wide ----------
test('wide: worked out with twice the digits and rounded once; the same cycles as without it', () => {
  const w = run(['r = wide(b - A * x)']), plain = run(['r = b - A * x']);
  assert.equal(w.out.error, null);
  assert.deepEqual(vals(w.st.arrays.r), [[0.000436], [-0.00749]]); // exact: 6.582 − 6.581564, 13.98 − 13.98749
  assert.deepEqual(vals(plain.st.arrays.r), [[0], [-0.01]]); // the products rounded to four digits first
  assert.equal(w.out.cost, plain.out.cost);
  assert.equal(w.out.cost, 8);
  // rounded once to the machine's digits: nothing more than four digits is kept
  for (const [v] of w.st.arrays.r.d) assert.ok(Math.abs(Number(v.m)) < 10 ** P, fp.toText(v));
  // the mistake of the lesson: only the products are wide, so b − (A·x) is rounded to four digits before the subtraction
  const late = run(['r = b - wide(A * x)']);
  assert.deepEqual(vals(late.st.arrays.r), [[0], [-0.01]]);
});

test('wide: a number, and anywhere a value may stand (+=, stop if, inside a formula)', () => {
  const { st, out } = run(['D = wide(bb * bb - 4 * a * c)', 'E = bb * bb - 4 * a * c', 'u = 1 + wide(a / 3 - 0.3333)', 's = 2', 's += wide(a / 3 - 0.3333)', 'stop if wide(bb * bb - 4 * a * c) > 0', 's = 99']);
  assert.equal(out.error, null);
  assert.equal(N(st.scal.D), 0.000001); // 4.004001 − 4.004
  assert.equal(N(st.scal.E), 0); // 2.001² rounded to 4.004 first
  assert.equal(N(st.scal.u), 1); // wide gives 0.00003333; the addition outside it is at four digits
  assert.equal(N(st.scal.s), 2);
  // the stop was taken: the last step did not run
  assert.notEqual(N(st.scal.s), 99);
});

test('wide: numbers written in a step keep the machine\'s digits, also inside wide', () => {
  const { st } = run(['t = wide(0.12344999 - 0.1234)']);
  assert.equal(N(st.scal.t), 0); // 0.12344999 is read as 0.1234, as everywhere else
});

test('wide: on a small machine (the fast arithmetic) and the limit of twice the digits', () => {
  const st = state(3);
  const out = runSheet([O('D = wide(bb * bb - 4 * a * c)')], st, { P: 3 });
  assert.equal(out.error, null);
  assert.equal(N(st.scal.D), Number((2 * 2 - 4 * 1 * 1).toPrecision(3))); // 2.001 and 1.001 are 2.00 and 1.00 at three digits
  const s7 = { arrays: {}, scal: { a: R(1.000001, 7), b: R(1.000001, 7) }, marks: {} };
  assert.equal(runSheet([O('t = wide(a * b - 1)')], s7, { P: 7 }).error, null);
  assert.equal(N(s7.scal.t), 0.000002000001);
  const s8 = { arrays: {}, scal: { a: R(1, 8) }, marks: {} };
  const e = runSheet([O('t = wide(a * a)')], s8, { P: 8 }).error;
  assert.equal(e.detail, "wide needs twice this machine's 8 digits, and works only on machines of at most 7 digits");
});

test('wide: each misuse is a fault that says what to write instead', () => {
  let e = fault(['r = wide(wide(b - A * x))']);
  assert.equal(e.kind, 'notation');
  assert.equal(e.detail, 'wide inside wide changes nothing, since the formula is already worked out with twice the digits. Write wide once, around the whole formula');
  e = fault(['r = wide(b, x)']);
  assert.equal(e.kind, 'notation');
  assert.equal(e.detail, 'wide takes one formula, as in r = wide(b - A * x)');
  e = fault(['r = wide()']);
  assert.equal(e.detail, 'wide takes one formula, as in r = wide(b - A * x)');
  const half = { params: [num('a')], returns: ['h'], sheet: [O('h = a / 2')] };
  e = fault(['t = wide(1 + half(a))'], { routines: { half } });
  assert.equal(e.kind, 'notation');
  assert.equal(e.detail, 'half is a program, and no program can run inside wide: work it out in a step of its own first, as in t = half(…), then use t inside wide');
});

test('wide: switched off by disabled, also inside a tile; the operations inside honour disabled too', () => {
  let e = fault(['r = wide(b - A * x)'], { disabled: ['wide'] });
  assert.equal(e.kind, 'disabled');
  assert.equal(e.detail, 'wide is switched off in this job');
  const twice = { params: [num('a')], returns: ['h'], sheet: [O('h = wide(a * 2)')] };
  e = fault(['t = twice(a)'], { routines: { twice }, disabled: ['wide'] });
  assert.equal(e.kind, 'disabled');
  assert.equal(e.detail, 'wide is switched off in this job');
  assert.equal(run(['t = twice(a)'], { routines: { twice } }).out.error, null);
  e = fault(['t = wide(a / 3)'], { disabled: ['/'] });
  assert.equal(e.kind, 'disabled');
  assert.equal(e.detail, 'Division is switched off in this job');
});

test('wide: offered through job.funcs; a job that does not offer it names it', () => {
  const times = JOBS.find((j) => j.id === 'times');
  const found = checkOffered(times, [O('t = wide(a * 2)')], JOBS);
  const fns = found.filter((u) => u.kind === 'function');
  assert.deepEqual(fns.map(({ what }) => what), ['wide']);
  assert.match(fns[0].message, /uses wide, which this job does not offer\.$/);
  const residue = jobById('residue');
  assert.ok(residue.funcs.includes('wide'));
  assert.deepEqual(checkOffered(residue, [O('r = wide(b - A * x)')], JOBS), []);
  // a misuse inside wide cannot be read, and the palette check says so
  const bad = checkOffered(residue, [O('r = wide(wide(b))')], JOBS);
  assert.equal(bad[0].kind, 'notation');
  assert.match(bad[0].message, /cannot be read: wide inside wide/);
});

test('wide on the tape: its operations carry their results with twice the digits, marked wide', () => {
  const st = state(), env = makeEnv({ P });
  const r = new Run(execSheet([O('r = wide(b - A * x)', 'r = b - A * x')], st, env), { state: st, env, tape: true });
  r.finish();
  const es = r.tape.entries;
  assert.equal(es.length, 16);
  assert.ok(es.slice(0, 8).every((e) => e.wide === true));
  assert.ok(es.slice(8).every((e) => e.wide === false));
  assert.equal(es[0].op, '*');
  assert.equal(fp.toText(es[0].result), fp.toText(fp.fromValue(1.370974, 2 * P))); // 1.234 × 1.111, not rounded to 1.371
  assert.equal(N(es[8].result), 1.371);
  assert.equal(tapeText(es[0], P).exact, '1.370974');
  assert.equal(tapeText(es[8], P).exact, '1.370974');
  // a division inside wide is worked out to 2P digits: its exact text runs past them
  const s2 = state(), env2 = makeEnv({ P });
  const r2 = new Run(execSheet([O('t = wide(a / 3)', 'u = a / 3')], s2, env2), { state: s2, env: env2, tape: true });
  r2.finish();
  const [d1, d2] = r2.tape.entries;
  assert.equal(tapeText(d1, P).result, '0.33333333');
  assert.equal(tapeText(d2, P).result, '0.3333');
  assert.equal(N(s2.scal.t), 0.3333);
  // A * x first (four products, two additions), then b minus it: the residual before its one rounding
  assert.deepEqual(es.slice(0, 8).map((e) => e.op), ['*', '*', '+', '*', '*', '+', '-', '-']);
  assert.equal(N(es[6].result), 0.000436);
});

test('wide: the shadow follows the operations; the explanation shows the rounding at the end', () => {
  const st = state(), env = makeEnv({ P });
  const r = new Run(execSheet([O('r = wide(b - A * x)')], st, env), { state: st, env, trace: true, drift: true });
  r.finish();
  const r0 = st.arrays.r.d[0][0];
  assert.ok(Math.abs(r0.s - (6.582 - (1.234 * 1.111 + 2.345 * 2.222))) < 1e-15);
  const { out } = run(['r = wide(b - A * x)']);
  const text = JSON.stringify(out.stops.at(-1).explain);
  assert.match(text, /wide\(6\.582 − \(1\.234 × 1\.111 \+ 2\.345 × 2\.222\) = 0\.00043600000 → 0\.0004360\)/);
});

// ---------- identity in arithmetic ----------
test('identity: a multiple added to or taken from a square matrix, n cycles, both orders', () => {
  const cases = [
    ['F = A - 2 * identity', [[-0.766, 2.345], [3.456, 2.567]]],
    ['F = A - identity * 2', [[-0.766, 2.345], [3.456, 2.567]]],
    ['F = 2 * identity - A', [[0.766, -2.345], [-3.456, -2.567]]],
    ['F = A + identity', [[2.234, 2.345], [3.456, 5.567]]],
    ['F = identity + A', [[2.234, 2.345], [3.456, 5.567]]],
    ['F = A - mu * identity', [[0.734, 2.345], [3.456, 4.067]]],
    ['F = A - (-identity)', [[2.234, 2.345], [3.456, 5.567]]],
  ];
  for (const [step, want] of cases) {
    const st = state(); st.scal.mu = R(0.5);
    const { out } = run([step], { st });
    assert.equal(out.error, null, step);
    assert.deepEqual(vals(st.arrays.F), want, step);
    assert.equal(out.cost, 2, step); // one addition or subtraction for each diagonal entry; the scaling is free
  }
  const st = state();
  const { out } = run(['A -= c * identity'], { st });
  assert.equal(out.error, null);
  assert.deepEqual(vals(st.arrays.A), [[0.233, 2.345], [3.456, 3.566]]);
  assert.equal(out.cost, 2);
});

test('identity: stored whole, plain or scaled, costs nothing', () => {
  const st = state();
  const { out } = run(['Q = A', 'Q = identity', 'S = A', 'S = 3 * identity', 'T = A', 'T = -identity'], { st });
  assert.equal(out.error, null);
  assert.deepEqual(vals(st.arrays.Q), [[1, 0], [0, 1]]);
  assert.deepEqual(vals(st.arrays.S), [[3, 0], [0, 3]]);
  assert.deepEqual(vals(st.arrays.T), [[-1, 0], [0, -1]]);
  assert.equal(out.cost, 0);
});

test('identity: wide around a shifted matrix works it out with twice the digits', () => {
  const st = state();
  const { out } = run(['F = wide(A - 0.0001 * identity)'], { st });
  assert.equal(out.error, null);
  assert.deepEqual(vals(st.arrays.F), [[1.234, 2.345], [3.456, 4.567]]); // 1.2339 rounded once to four digits
});

test('identity: every other use is one fault that says what identity can do', () => {
  const USE = 'identity can be stored whole into a square matrix, as in Q = identity, or a multiple of it added to or taken from a square matrix, as in F = A - mu * identity';
  for (const step of ['r = identity * x', 'F = identity + identity', 'stop if identity < 1', 'r = A * identity', 'F = identity / 2', 'F = 2 * (3 * identity)', "s = x' * identity * x"]) {
    const e = fault([step]);
    assert.equal(e.kind, 'notation', step);
    assert.equal(e.detail, USE, step);
  }
  const st = state(); st.arrays.B = mat('B', [[1, 2, 3], [4, 5, 6]], ['m', 'n']);
  assert.equal(fault(['r = x - identity']).detail, 'identity is added to or taken from a square matrix, and this is a column of 2');
  assert.equal(fault(['F = B + identity'], { st }).detail, 'identity is added to or taken from a square matrix, and this is a 2 × 3 matrix');
  assert.equal(fault(['F = A - identity'], { disabled: ['-'] }).kind, 'disabled');
});

// ---------- the jobs that prove them ----------
test('RESIDUE: r = wide(b - A * x) passes; the plain residual and b - wide(A * x) do not; REFINE still passes', () => {
  const residue = jobById('residue');
  assert.equal(judgeJob(residue, [O('r = wide(b - A * x)')]).ok, true);
  assert.equal(judgeJob(residue, [O('r = b - A * x')]).ok, false);
  assert.equal(judgeJob(residue, [O('r = b - wide(A * x)')]).ok, false);
  const refine = jobById('refine');
  assert.equal(judgeJob(refine, refine.reference).ok, true);
});
