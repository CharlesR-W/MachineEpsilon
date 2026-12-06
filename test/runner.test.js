// Runner tests: example jobs, library resolution, drivers, natives, verify, ref helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob, ref, makeRng, validateJob } from '../src/engine/index.js';

// ------------------------------------------------------------ example jobs

function upperDeck(rng, n) {
  const U = ref.zeros(n, n);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) U[i][j] = Math.round(rng.uniform(-9, 9) * 10) / 10;
  for (let i = 0; i < n; i++) U[i][i] = (rng.next() < 0.5 ? -1 : 1) * (5 + Math.round(rng.uniform(0, 5) * 10) / 10);
  return U;
}

const TRIANGLE = {
  id: 'back-substitution', chapter: 1, order: 1, title: 'TRIANGLE',
  precision: 3, features: [], library: [], dims: ['n'],
  routines: [{
    name: 'backsolve',
    params: [
      { name: 'U', kind: 'matrix', shape: ['n', 'n'], mode: 'in' },
      { name: 'b', kind: 'vector', shape: ['n'], mode: 'in' },
      { name: 'x', kind: 'vector', shape: ['n'], mode: 'out' },
    ],
    starter: '',
  }],
  tests(rng) {
    const decks = [{ name: 'by hand', dims: { n: 3 }, inputs: { U: [[2, 1, 1], [0, 4, 2], [0, 0, 5]], b: [7, 14, 15] } }];
    for (let k = 0; k < 4; k++) {
      const n = rng.int(3, 6);
      decks.push({ name: `random ${k + 1}`, dims: { n }, inputs: { U: upperDeck(rng, n), b: rng.vector(n, -10, 10) } });
    }
    return decks;
  },
  check(test, mem, info) {
    const r = ref.scaledResidual(info.loaded.U, mem.x, info.loaded.b);
    return { quantity: r, tolerance: 1e-2, label: 'scaled residual' };
  },
  limits: { cyclesPerTest: 1e4 },
};

const BACKSOLVE_GOOD = `n = len(b)
for i in range(n - 1, -1, -1):
  s = b[i]
  for j in range(i + 1, n):
    s = s - U[i,j] * x[j]
  x[i] = s / U[i,i]
`;
const BACKSOLVE_BAD = `n = len(b)
# forgets the diagonal
for i in range(n - 1, -1, -1):
  s = b[i]
  for j in range(i + 1, n):
    s = s - U[i,j] * x[j]
  x[i] = s
`;

const ELIMINATE = {
  id: 'zero', chapter: 1, order: 4, title: 'ZERO',
  precision: 3, features: [], library: ['backsolve'], dims: ['n'],
  routines: [{
    name: 'gauss',
    params: [
      { name: 'A', kind: 'matrix', shape: ['n', 'n'], mode: 'inout' },
      { name: 'b', kind: 'vector', shape: ['n'], mode: 'inout' },
      { name: 'x', kind: 'vector', shape: ['n'], mode: 'out' },
    ],
  }],
  tests(rng) {
    const decks = [
      { name: 'zero pivot', dims: { n: 3 }, inputs: { A: [[0, 2, 1], [1, 1, 1], [2, 1, 3]], b: [3, 3, 6] } },
    ];
    for (let k = 0; k < 3; k++) {
      const n = rng.int(3, 5);
      const A = rng.matrix(n, n, -5, 5).map((row) => row.map((v) => Math.round(v * 10) / 10));
      for (let i = 0; i < n; i++) A[i][i] += 12;
      decks.push({ name: `random ${k + 1}`, dims: { n }, inputs: { A, b: rng.vector(n, -5, 5) } });
    }
    return decks;
  },
  check(test, mem, info) {
    return { quantity: ref.scaledResidual(info.loaded.A, mem.x, info.loaded.b), tolerance: 2e-2 };
  },
  limits: { cyclesPerTest: 2e4 },
};

const GAUSS_PIVOT = `n = len(b)
for k in range(n - 1):
  # largest pivot in column k
  p = k
  for i in range(k + 1, n):
    if abs(A[i,k]) > abs(A[p,k]):
      p = i
  if p != k:
    for j in range(k, n):
      A[k,j], A[p,j] = A[p,j], A[k,j]
    b[k], b[p] = b[p], b[k]
  for i in range(k + 1, n):
    m = A[i,k] / A[k,k]
    for j in range(k + 1, n):
      A[i,j] = A[i,j] - m * A[k,j]
    A[i,k] = 0
    b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`;
const GAUSS_NAIVE = `n = len(b)
for k in range(n - 1):
  for i in range(k + 1, n):
    m = A[i,k] / A[k,k]
    for j in range(k, n):
      A[i,j] = A[i,j] - m * A[k,j]
    b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`;

test('example job TRIANGLE: a passing and a failing solution', () => {
  assert.deepEqual(validateJob(TRIANGLE), []);
  const good = runJob(TRIANGLE, { backsolve: BACKSOLVE_GOOD });
  assert.equal(good.passed, true, good.failures.join('\n'));
  assert.equal(good.decks.length, 5);
  assert.equal(good.size, 6);
  assert.ok(good.error <= 0.5, `error ${good.error}`);
  assert.equal(good.time, good.decks.reduce((s, d) => s + d.cycles, 0));
  // by hand deck: n=3 → 3 divisions (12) + 3 multiply-subtract pairs (6)
  assert.equal(good.decks[0].cycles, 18);
  assert.equal(good.decks[0].label, 'scaled residual');
  const bad = runJob(TRIANGLE, { backsolve: BACKSOLVE_BAD });
  assert.equal(bad.passed, false);
  assert.ok(bad.error > 1);
  assert.equal(bad.decks[0].fault, null);
  assert.equal(bad.decks[0].ok, false);
  // deterministic decks
  const again = runJob(TRIANGLE, { backsolve: BACKSOLVE_GOOD });
  assert.deepEqual(again, good);
});

test('example job ELIMINATE calls the player\'s backsolve from the library', () => {
  const library = { backsolve: { source: BACKSOLVE_GOOD, job: TRIANGLE } };
  const good = runJob(ELIMINATE, { gauss: GAUSS_PIVOT }, { library });
  assert.equal(good.passed, true, good.failures.join('\n'));
  assert.deepEqual(good.libraryUsed, ['backsolve']);
  // SIZE counts only this job's routine
  assert.equal(good.size, 17);
  const naive = runJob(ELIMINATE, { gauss: GAUSS_NAIVE }, { library });
  assert.equal(naive.passed, false);
  const z = naive.decks.find((d) => d.name === 'zero pivot');
  assert.equal(z.fault.kind, 'divide-by-zero');
  assert.equal(z.fault.routine, 'gauss');
  assert.equal(z.fault.line, 4);
  assert.ok(naive.decks.slice(1).every((d) => d.ok), 'naive passes the dominant decks');
  // a sloppy library routine bites: the bad backsolve makes good elimination fail
  const bitten = runJob(ELIMINATE, { gauss: GAUSS_PIVOT }, { library: { backsolve: { source: BACKSOLVE_BAD, job: TRIANGLE } } });
  assert.equal(bitten.passed, false);
  // cycles include the library call
  const session = new JobSession(ELIMINATE, { gauss: GAUSS_PIVOT }, { library });
  const run = session.startDeck(1);
  run.run({ breakpoints: new Set(['backsolve:5']) });
  assert.deepEqual(run.state().stack.map((s) => s.routine), ['gauss', 'backsolve']);
  assert.equal(run.frame().arrays.find((a) => a.name === 'U').readonly, true);
  run.run();
  assert.equal(run.result.ok, true);
  // a missing library routine is a compile error where it is called, and only there
  const s2 = new JobSession(ELIMINATE, { gauss: GAUSS_PIVOT }, { library: {}, unavailable: { backsolve: 'solve 1.1 TRIANGLE first' } });
  assert.equal(s2.errors.length, 1);
  assert.equal(s2.errors[0].message, "library routine 'backsolve' is not available: solve 1.1 TRIANGLE first");
  assert.equal(s2.errors[0].routine, 'gauss');
  assert.ok(s2.errors[0].line > 1, 'reported at the call');
  const s3 = new JobSession(ELIMINATE, { gauss: 'x[0] = 0' }, { library: {} });
  assert.deepEqual(s3.errors, []);
  assert.deepEqual(s3.missing, ['backsolve']);
  const r3 = s3.startDeck(0); r3.run();
  assert.ok(r3.finished, 'a program that does not call the missing routine runs');
});

test('nested library calls resolve transitively; the running job\'s disabled built-ins apply to library code', () => {
  const OUTER = {
    id: 'outer', precision: 3, library: ['gauss'],
    routines: [{ name: 'twice', params: [
      { name: 'A', kind: 'matrix', shape: ['n', 'n'], mode: 'inout' },
      { name: 'b', kind: 'vector', shape: ['n'], mode: 'inout' },
      { name: 'x', kind: 'vector', shape: ['n'], mode: 'out' }] }],
    tests: () => [{ name: 'd', dims: { n: 2 }, inputs: { A: [[0, 1], [1, 1]], b: [1, 2] } }],
    check: (t, mem) => ({ quantity: ref.normInf(ref.sub(mem.x, [1, 1])), tolerance: 1e-6 }),
  };
  const library = { backsolve: { source: BACKSOLVE_GOOD, job: TRIANGLE }, gauss: { source: GAUSS_PIVOT, job: ELIMINATE } };
  const res = runJob(OUTER, { twice: 'gauss(A, b, x)' }, { library });
  assert.equal(res.passed, true, res.failures.join('\n'));
  assert.deepEqual(res.libraryUsed.sort(), ['backsolve', 'gauss']);
  // the outer job cannot call backsolve directly (not in its library list)
  const s = new JobSession(OUTER, { twice: 'backsolve(A, b, x)' }, { library });
  assert.match(s.errors[0].message, /unknown routine 'backsolve'/);
  // disabling division-free sqrt in the outer job reaches library code that uses sqrt
  const lib2 = { ...library, backsolve: { source: BACKSOLVE_GOOD + 'y = sqrt(4.0)\n', job: TRIANGLE } };
  const s3 = new JobSession({ ...OUTER, disabled: ['sqrt'] }, { twice: 'gauss(A, b, x)' }, { library: lib2 });
  assert.equal(s3.errors[0].routine, 'backsolve');
  assert.match(s3.errors[0].message, /'sqrt' is disabled/);
});

test('custom driver, int arrays, scalars and the driver result reach check', () => {
  const STANDING = {
    id: 'standing-order', precision: 4, library: [],
    routines: [
      { name: 'factor', params: [
        { name: 'A', kind: 'matrix', shape: ['n', 'n'], mode: 'inout' },
        { name: 'p', kind: 'vector', type: 'int', shape: ['n'], mode: 'out' }] },
      { name: 'solve', params: [
        { name: 'A', kind: 'matrix', shape: ['n', 'n'], mode: 'in' },
        { name: 'p', kind: 'vector', type: 'int', shape: ['n'], mode: 'in' },
        { name: 'b', kind: 'vector', shape: ['n'], mode: 'inout' },
        { name: 'x', kind: 'vector', shape: ['n'], mode: 'out' }] },
    ],
    tests(rng) {
      const n = 4;
      const A = rng.matrix(n, n, -1, 1); for (let i = 0; i < n; i++) A[i][i] += 6;
      return [{ name: 'eight', dims: { n }, inputs: { A }, rhs: Array.from({ length: 3 }, () => rng.vector(n, -3, 3)) }];
    },
    *driver(ctx, test) {
      yield* ctx.call('factor');
      const xs = [];
      for (const b of test.rhs) {
        ctx.load('b', b);
        yield* ctx.call('solve');
        xs.push(ctx.read('x'));
      }
      return xs;
    },
    check(test, mem, info) {
      let worst = 0;
      test.rhs.forEach((b, k) => { worst = Math.max(worst, ref.scaledResidual(info.loaded.A, info.result[k], ref.matvec(info.loaded.A, ref.zeros(4)).map((_, i) => b[i]))); });
      return { quantity: worst, tolerance: 1e-3 };
    },
  };
  const factor = `n = len(A)
for k in range(n):
  p[k] = k
for k in range(n - 1):
  for i in range(k + 1, n):
    A[i,k] = A[i,k] / A[k,k]
    for j in range(k + 1, n):
      A[i,j] = A[i,j] - A[i,k] * A[k,j]`;
  const solve = `n = len(b)
for i in range(1, n):
  for j in range(i):
    b[i] = b[i] - A[i,j] * b[j]
for i in range(n - 1, -1, -1):
  s = b[i]
  for j in range(i + 1, n):
    s = s - A[i,j] * x[j]
  x[i] = s / A[i,i]`;
  const res = runJob(STANDING, { factor, solve });
  assert.equal(res.passed, true, res.failures.join('\n'));
  assert.equal(res.size, 17);
  // a solve that eliminates again in place destroys the factorisation: wrong on later right-hand sides
  const factorNothing = `n = len(p)
for k in range(n):\n  p[k] = k`;
  const res2 = runJob(STANDING, { factor: factorNothing, solve: `n = len(b)
for k in range(n - 1):\n  for i in range(k + 1, n):\n    m = A[i,k] / A[k,k]\n    b[i] -= m * b[k]\nx[n - 1] = b[n - 1] / A[n - 1,n - 1]` });
  assert.equal(res2.passed, false);
  // a driver-level binding error is a fault, not a crash
  const res3 = runJob({ ...STANDING, *driver(ctx) { yield* ctx.call('solve', { x: ctx.view('A', 0, [0, 3]), b: ctx.view('A', null, 1) }); } }, { factor, solve: 'x[0] = 1.0' });
  assert.equal(res3.decks[0].fault.kind, 'shape');
  assert.match(res3.decks[0].fault.message, /'A' gives n = 4, 'x' gives n = 3/);
});

test('check exceptions, non-numeric verdicts and budget limits', () => {
  const base = { ...TRIANGLE, id: 'tri-copy' };
  const r1 = runJob({ ...base, check: () => { throw new Error('boom'); } }, { backsolve: BACKSOLVE_GOOD });
  assert.equal(r1.passed, false);
  assert.match(r1.decks[0].message, /check failed: boom/);
  const r2 = runJob({ ...base, check: () => true }, { backsolve: BACKSOLVE_GOOD });
  assert.equal(r2.passed, true); assert.equal(r2.error, 0);
  const r3 = runJob({ ...base, limits: { cycles: 50, size: 3 } }, { backsolve: BACKSOLVE_GOOD });
  assert.equal(r3.passed, false);
  assert.ok(r3.failures.some((f) => /TIME/.test(f)));
  assert.ok(r3.failures.some((f) => /SIZE 6 is over the limit of 3/.test(f)));
  const r4 = runJob(base, { backsolve: 'x[0] = U[0, 0] +' });
  assert.equal(r4.passed, false);
  assert.equal(r4.errors[0].routine, 'backsolve');
  assert.equal(r4.errors[0].line, 1);
  assert.equal(r4.decks.length, 0);
});

test('time-sliced verify gives the same result as runJob, and checkNow works while paused', () => {
  const library = { backsolve: { source: BACKSOLVE_GOOD, job: TRIANGLE } };
  const session = new JobSession(ELIMINATE, { gauss: GAUSS_PIVOT }, { library });
  const v = session.verify();
  let slices = 0;
  while (!v.advance(0.05)) slices++;
  assert.deepEqual(v.result, runJob(ELIMINATE, { gauss: GAUSS_PIVOT }, { library }));
  const run = session.startDeck(1);
  run.run({ maxSteps: 3 });
  const c = run.checkNow();
  assert.equal(typeof c.error, 'number');
  assert.equal(run.status, 'paused');
  const mem = run.memory();
  const A = mem.arrays.find((a) => a.name === 'A');
  assert.equal(A.shape.length, 2);
  assert.equal(typeof A.text(0, 0), 'string');
  assert.equal(A.values().length, A.rows * A.cols);
  assert.ok(Number.isFinite(A.drift(0, 0, 3)));
});

test('previews and checkLive follow the final return variable into its bound memory scalar', () => {
  const job = {
    id: 'preview', precision: 3, features: ['acc'],
    memory: [{ name: 'answer', kind: 'scalar' }],
    routines: [{ name: 'compute', params: [{ name: 's', kind: 'scalar', mode: 'out' }] }],
    tests: () => [{ inputs: { answer: 40 } }],
    *driver(ctx) {
      yield* ctx.call('compute', { s: 'answer' });
      yield* ctx.call('compute', { s: 'answer' });
    },
    check(t, mem) { return { quantity: Math.abs(5 - mem.answer), tolerance: 0 }; },
  };
  const start = (source) => new JobSession(job, { compute: source }).startDeck(0);
  const run = start('s = 99\nt = 2\nt += 3\nreturn t');
  run.step(); // s is assigned, but the routine returns t
  assert.deepEqual(run.previews(), { answer: undefined });
  assert.deepEqual(run.checkLive(), { waiting: ['answer'] });
  run.step();
  assert.equal(run.status, 'paused');
  assert.deepEqual(run.previews(), { answer: 2 });
  assert.equal(run.checkLive().quantity, 3);
  assert.equal(run.checkNow().quantity, 35);
  run.step(); // t += 3: paused on the final return, which takes no step
  assert.deepEqual(run.previews(), { answer: 5 });
  run.step(); // the first call returned 5 and the second call has just started
  assert.equal(run.status, 'paused');
  assert.equal(run.checkNow().ok, true);
  assert.deepEqual(run.previews(), { answer: undefined });
  assert.deepEqual(run.checkLive(), { waiting: ['answer'] });
  run.run();
  assert.deepEqual(run.previews(), {});
  assert.equal(run.checkLive().ok, true);

  for (const source of ['s = 2\nreturn s + 3', 'acc = 2\nacc += 3\nreturn acc']) {
    const waiting = start(source);
    waiting.step();
    assert.equal(waiting.status, 'paused');
    assert.deepEqual(waiting.previews(), { answer: undefined }, source);
    assert.deepEqual(waiting.checkLive(), { waiting: ['answer'] }, source);
    waiting.run();
    assert.equal(waiting.checkLive().ok, true);
  }
});

test('ref helpers: solve, inverse, cond, symmetric eigen-solver, rng determinism', () => {
  const rng = makeRng('ref');
  const n = 6;
  const A = rng.matrix(n, n);
  const xTrue = rng.vector(n);
  const b = ref.matvec(A, xTrue);
  assert.ok(ref.relError(ref.solve(A, b), xTrue) < 1e-10);
  const I = ref.matmul(A, ref.inverse(A));
  assert.ok(ref.normFro(ref.matsub(I, ref.identity(n))) < 1e-10);
  assert.ok(ref.cond1(A) >= 1);
  assert.equal(ref.cond1([[1, 0], [0, 0]]), Infinity);
  const S = ref.matmul(ref.transpose(A), A);
  const { values, vectors } = ref.symEig(S);
  for (let k = 0; k < n; k++) {
    const v = ref.column(vectors, k);
    const r = ref.sub(ref.matvec(S, v), ref.scale(values[k], v));
    assert.ok(ref.norm2(r) < 1e-10 * ref.matNormInf(S));
    if (k) assert.ok(values[k] >= values[k - 1]);
  }
  assert.ok(ref.orthogonalityError(vectors) < 1e-12);
  assert.ok(Math.abs(ref.det([[2, 1], [1, 3]]) - 5) < 1e-12);
  assert.deepEqual(ref.solveUpper([[2, 1], [0, 4]], [4, 8]), [1, 2]);
  assert.deepEqual(ref.solveLower([[1, 0], [3, 1]], [1, 5], true), [1, 2]);
  const r1 = makeRng('x'), r2 = makeRng('x');
  assert.deepEqual([r1.next(), r1.int(1, 6), r1.normal()], [r2.next(), r2.int(1, 6), r2.normal()]);
  assert.notEqual(makeRng('y').next(), makeRng('x').next());
});

test('regression: ref.scaledResidual and ref.symEig are robust to extreme scales', () => {
  assert.equal(ref.scaledResidual([[1e200, 1e200]], [1e200, -1e200], [0]), 0);
  assert.ok(ref.scaledResidual([[1e-160, 0], [0, 1e-160]], [1e-140, 2e-140], [1e-300, 2e-300]) < 1e-14);
  assert.ok(Math.abs(ref.scaledResidual([[1e-200]], [1e-200], [1e-300]) - 1) < 1e-12); // Ax underflows: residual is all of b
  for (const s of [1e-200, 1e200, 1]) {
    const { values, vectors } = ref.symEig([[0, s], [s, 0]]);
    assert.ok(Math.abs(values[0] + s) <= 1e-14 * s && Math.abs(values[1] - s) <= 1e-14 * s, `scale ${s}: ${values}`);
    assert.ok(ref.orthogonalityError(vectors) < 1e-14);
  }
  assert.deepEqual(ref.symEig([[0, 0], [0, 0]]).values, [0, 0]);
});

test('regression: natives called by a driver obey the per-deck caps and count steps', () => {
  const job = {
    id: 'nat', precision: 3, natives: { burn: { params: [], cost: 1000, run() {} } }, limits: { cyclesPerTest: 2500 },
    routines: [{ name: 'main', params: [] }], tests: () => [{}],
    *driver(ctx) { for (let i = 0; i < 5; i++) yield* ctx.call('burn'); }, check: () => true,
  };
  const r = runJob(job, { main: '' });
  assert.equal(r.decks[0].fault.kind, 'cycle-cap');
  assert.equal(r.decks[0].fault.routine, 'burn');
  const ok = runJob({ ...job, limits: {} }, { main: '' });
  assert.equal(ok.decks[0].cycles, 5000);
  assert.equal(ok.decks[0].steps, 5);
});

test('regression: ctx.view rejects out-of-range selections instead of aliasing neighbours', () => {
  const job = {
    id: 'view', precision: 3, memory: [{ name: 'A', kind: 'matrix', shape: ['n', 'n'] }, { name: 'v', kind: 'vector', shape: ['n'] }],
    routines: [{ name: 'main', params: [{ name: 'x', kind: 'vector', shape: ['m'], mode: 'inout' }] }],
    tests: () => [{ dims: { n: 2 } }], check: () => true,
  };
  const bad = [['A', 2, null], ['A', null, [1, 3]], ['A', -1, null], ['v', [0, 3]], ['v', 0, 0]];
  for (const [name, rows, cols] of bad) {
    assert.throws(() => runJob({ ...job, *driver(ctx) { yield* ctx.call('main', { x: ctx.view(name, rows, cols ?? null) }); } }, { main: 'x[0] = 5.0' }), /view:/);
  }
  const good = runJob({ ...job, *driver(ctx) { yield* ctx.call('main', { x: ctx.view('A', null, 1) }); return ctx.read('A'); }, check: (t, mem) => mem.A[0][1] === 5 }, { main: 'x[0] = 5.0' });
  assert.equal(good.passed, true);
});

test('regression: check verdicts: tolerance 0 and invalid values are explicit', () => {
  const base = { id: 'chk', precision: 3, routines: [{ name: 'main', params: [] }], tests: () => [{}] };
  const deck = (verdict) => runJob({ ...base, check: () => verdict }, { main: 'y = 1' }).decks[0];
  assert.equal(deck({ quantity: 1, tolerance: 0 }).ok, false);
  assert.equal(deck({ quantity: 1, tolerance: 0 }).error, Infinity);
  assert.equal(deck({ quantity: 0, tolerance: 0 }).ok, true);
  for (const v of [{ quantity: -1, tolerance: 1 }, { quantity: NaN, tolerance: 1 }, { quantity: Infinity, tolerance: 1 }, { error: -0.5 }, { quantity: 1, tolerance: -1 }, { error: 'x' }]) {
    const d = deck(v);
    assert.equal(d.ok, false, JSON.stringify(v));
    assert.match(d.checkError, /invalid check verdict/);
  }
  assert.equal(deck({ quantity: 2, tolerance: 4 }).error, 0.5);
});

test('UI: job.exports and job.reference are accepted and resolved', async () => {
  const { jobExports, jobReference, libraryEntries } = await import('../src/engine/index.js');
  const job = { ...TRIANGLE, id: 'tri-x', solutions: { intended: { sources: { backsolve: BACKSOLVE_GOOD }, expect: 'pass' } } };
  assert.deepEqual(validateJob(job), []);
  assert.deepEqual(jobExports(job), ['backsolve']);
  assert.deepEqual(jobReference(job), { backsolve: BACKSOLVE_GOOD });
  const withRef = { ...job, exports: ['backsolve'], reference: { backsolve: BACKSOLVE_BAD } };
  assert.deepEqual(validateJob(withRef), []);
  assert.deepEqual(jobReference(withRef), { backsolve: BACKSOLVE_BAD });
  assert.equal(libraryEntries(withRef).backsolve.source, BACKSOLVE_BAD);
  assert.equal(libraryEntries(withRef, { backsolve: 'x[0] = 0' }).backsolve.source, 'x[0] = 0');
  assert.match(validateJob({ ...job, exports: ['nope'] })[0], /not one of the job's routines/);
  assert.match(validateJob({ ...job, reference: { backsolve: 3 } })[0], /job.reference/);
  // a requisitioned TRIANGLE: the reference stands in for the library routine
  const res = runJob(ELIMINATE, { gauss: GAUSS_PIVOT }, { library: libraryEntries(job) });
  assert.equal(res.passed, true);
});

test('drivers read ctx.cycles / ctx.steps and can fail a deck with ctx.fail', () => {
  const job = {
    id: 'drv', precision: 3, memory: [{ name: 'y', kind: 'scalar', type: 'real' }],
    routines: [{ name: 'factor', params: [{ name: 'y', kind: 'scalar', mode: 'out' }] }, { name: 'solve', params: [{ name: 'y', kind: 'scalar', mode: 'in' }, { name: 'result', kind: 'scalar', mode: 'out' }] }],
    tests: () => [{ budget: 3 }],
    *driver(ctx, test) {
      const seen = [[ctx.cycles, ctx.steps]];
      yield* ctx.call('factor');
      const c0 = ctx.cycles;
      seen.push([c0, ctx.steps]);
      yield* ctx.call('solve', { result: 'y' });
      seen.push([ctx.cycles, ctx.steps]);
      if (ctx.cycles - c0 > test.budget) ctx.fail(`solve took ${ctx.cycles - c0} cycles after the factorisation (limit ${test.budget})`);
      return seen;
    },
    check: (t, mem, info) => ({ ok: true, message: JSON.stringify(info.result) }),
  };
  const factor = 'y = 1.0 * 2.0\nreturn y';
  const ok = runJob(job, { factor, solve: 'y = y * 2.0\ny = y + 1.0\nreturn y' });
  assert.equal(ok.decks[0].ok, true);
  assert.deepEqual(JSON.parse(ok.decks[0].message), [[0, 0], [1, 2], [3, 5]]);
  const slow = runJob(job, { factor, solve: 'y = y * 2.0\ny = y + 1.0\ny = y - 1.0\ny = y * 1.0\nreturn y' });
  const d = slow.decks[0];
  assert.equal(d.ok, false);
  assert.equal(d.fault, null);
  assert.equal(d.error, Infinity);
  assert.equal(d.message, 'solve took 4 cycles after the factorisation (limit 3)');
  assert.equal(d.driverFailure, d.message);
  assert.equal(slow.passed, false);
  assert.match(slow.failures[0], /solve took 4 cycles/);
  // stepping: the run finishes as 'done' with the failure in its result and checkNow
  const s = new JobSession(job, { factor, solve: 'y = y * 2.0\ny = y + 1.0\ny = y - 1.0\ny = y * 1.0\nreturn y' });
  const run = s.startDeck(0);
  run.run();
  assert.equal(run.status, 'done');
  assert.equal(run.result.driverFailure, d.message);
  assert.equal(run.checkNow().ok, false);
});

test('the tape keeps the earlier operations of a traced test (recentTape), not the last statement only', () => {
  const session = new JobSession(TRIANGLE, { backsolve: BACKSOLVE_GOOD });
  const run = session.startDeck(1, { tracing: true });
  let ops = 0;
  for (let k = 0; k < 40 && !run.finished; k++) { run.step(); ops += run.vm.tape.length; }
  const seen = run.vm.recentTape.length + run.vm.tape.length;
  assert.ok(ops > run.vm.tape.length && seen === ops, `every traced operation so far is kept (${seen} of ${ops})`);
  assert.ok(run.vm.recentTape.every((e) => typeof e.text === 'string' && Number.isInteger(e.line)));
  const before = run.vm.recentTape.length;
  run.execImmediate('b[0] + 1');
  assert.equal(run.vm.recentTape.length, before, 'Try leaves the history as it was');
  run.setTracing(true);
  assert.equal(run.vm.recentTape.length, 0, 'switching tracing clears it');
  const fast = session.startDeck(1);
  fast.setTracing(false); fast.run({ maxSteps: 20 });
  assert.equal(fast.vm.recentTape.length, 0, 'an untraced run keeps nothing');
});

test('recentTape: a statement whose tape was cut short leaves a gap mark; a state handed out is not changed by Try', () => {
  const session = new JobSession(TRIANGLE, { backsolve: BACKSOLVE_GOOD });
  const run = session.startDeck(1, { tracing: true });
  for (let k = 0; k < 6 && !run.finished; k++) run.step();
  const st = run.state(), lines = st.recentTape.map((e) => e.line);
  run.execImmediate('b[0] + b[1]');
  assert.deepEqual(st.recentTape.map((e) => e.line), lines, 'Try leaves a returned history alone');
  run.vm.tape = Array.from({ length: 3 }, () => ({ line: 9, text: 'x' })); run.vm.tapeTruncated = true;
  run.vm.beginStep({ line: 10 });
  assert.equal(run.vm.recentTape.at(-1).gap, true, 'the cut is marked');
});
