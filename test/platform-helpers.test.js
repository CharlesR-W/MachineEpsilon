// The shared job helpers of the track platform (API §10.11): drawNative, operatorNative,
// tableDriver, machineOps, memoLast, thinRows, validateChapters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob, ref, fp, settleError } from '../src/engine/index.js';
import { verdict, drawNative, operatorNative, tableDriver, machineOps, memoLast, thinRows, validateChapters, MachineFault } from '../src/jobs/util.js';

const vec = (name, mode, shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });
const sca = (name, mode, type = 'real') => ({ name, kind: 'scalar', type, mode });

function drawJob(natives, params, decks, over = {}) {
  return {
    id: 'draws', precision: 4, features: ['vector'], dims: ['n'],
    natives, routines: [{ name: 'f', params }],
    tests: () => decks, check: () => true, ...over,
  };
}
// the values one deck run leaves in memory
function drawn(j, src, deck = 0) {
  const run = new JobSession(j, { f: src }).startDeck(deck);
  run.run();
  assert.equal(run.status, 'done', JSON.stringify(run.fault));
  return run;
}

// ------------------------------------------------------------- drawNative

test('drawNative: sign and uniform vectors, the same every run, different per deck', () => {
  const natives = { signs: drawNative({ kind: 'sign', shape: 'vector' }), unif: drawNative({ kind: 'uniform', shape: 'vector', lo: -1, hi: 1 }) };
  const decks = [{ name: 'a', dims: { n: 400 } }, { name: 'b', dims: { n: 400 } }];
  const j = drawJob(natives, [vec('s', 'out'), vec('u', 'out')], decks, { memory: [vec('s', 'out'), vec('u', 'out')] });
  const src = 'signs(s)\nunif(u)\n';
  const r1 = drawn(j, src), r2 = drawn(j, src), r3 = drawn(j, src, 1);
  const s1 = r1.memory().arrays.find((a) => a.name === 's').toPlain(), u1 = r1.memory().arrays.find((a) => a.name === 'u').toPlain();
  assert.ok(s1.every((x) => x === 1 || x === -1));
  const plus = s1.filter((x) => x === 1).length;
  assert.ok(plus > 150 && plus < 250, `${plus} of 400 signs are +1`);
  assert.ok(u1.every((x) => x >= -1 && x < 1));
  assert.deepEqual(r2.memory().arrays.find((a) => a.name === 'u').toPlain(), u1);
  assert.notDeepEqual(r3.memory().arrays.find((a) => a.name === 'u').toPlain(), u1);
  // cost per number drawn
  assert.equal(r1.vm.cycles, 800);
  // the stream is the documented one: run state holds a ref.rngState per key
  assert.deepEqual(Object.keys(r1.vm.runState), ['draw']);
});

test('drawNative: index draws are in range, m < 1 faults, and the stream continues across calls', () => {
  const natives = { pick: drawNative({ kind: 'index', key: 'pick' }) };
  const j = drawJob(natives, [sca('m', 'in', 'int'), vec('v', 'inout', ['n'], 'int')], [{ name: 'a', dims: { n: 200 }, inputs: { m: 7 } }], { memory: [sca('m', 'in', 'int'), vec('v', 'inout', ['n'], 'int')] });
  const run = drawn(j, 'for i in range(len(v)):\n    t = pick(m)\n    v[i] = t\n');
  const v = run.memory().arrays[0].toPlain();
  assert.ok(v.every((x) => Number.isInteger(x) && x >= 0 && x < 7));
  assert.equal(new Set(v).size, 7);
  // equivalent: a vector of draws from the same stream
  const nv = { pick: drawNative({ kind: 'index', shape: 'vector', key: 'pick' }) };
  const jv = drawJob(nv, [sca('m', 'in', 'int'), vec('v', 'inout', ['n'], 'int')], [{ name: 'a', dims: { n: 200 }, inputs: { m: 7 } }], { memory: [sca('m', 'in', 'int'), vec('v', 'inout', ['n'], 'int')] });
  assert.deepEqual(drawn(jv, 'pick(m, v)\n').memory().arrays[0].toPlain(), v);
  const bad = runJob({ ...j, tests: () => [{ name: 'a', dims: { n: 1 }, inputs: { m: 0 } }] }, { f: 't = pick(m)\n' }).decks[0];
  assert.deepEqual([bad.fault.kind, bad.fault.message, bad.cycles], ['native', 'pick needs m ≥ 1, got 0', 0]);
});

test('drawNative: the immediate line leaves the stream where it was', () => {
  const natives = { draw: drawNative({ kind: 'uniform', lo: 0, hi: 1 }) };
  const j = drawJob(natives, [vec('v', 'inout')], [{ name: 'a', dims: { n: 3 } }], { memory: [vec('v', 'inout')] });
  const src = 't = draw()\nv[0] = t\nt = draw()\nv[1] = t\nt = draw()\nv[2] = t\n';
  const plain = drawn(j, src).memory().arrays[0].toPlain();
  const run = new JobSession(j, { f: src }).startDeck(0);
  run.step();
  for (let t = 0; t < 4; t++) assert.equal(run.execImmediate('s = draw()').ok, true);
  run.run();
  assert.deepEqual(run.memory().arrays[0].toPlain(), plain);
});

test('drawNative: normal draws round to the machine; a uniform draw never returns hi', () => {
  const natives = { gauss: drawNative({ kind: 'normal', shape: 'vector', mu: 2, sigma: 0.5 }) };
  const j = drawJob(natives, [vec('v', 'inout')], [{ name: 'a', dims: { n: 2000 } }], { memory: [vec('v', 'inout')] });
  const v = drawn(j, 'gauss(v)\n').memory().arrays[0].toPlain();
  const mean = v.reduce((s, x) => s + x, 0) / v.length;
  const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / v.length);
  assert.ok(Math.abs(mean - 2) < 0.05 && Math.abs(sd - 0.5) < 0.05, `mean ${mean}, sd ${sd}`);
  assert.ok(v.every((x) => Number(x.toPrecision(4)) === x));
  // the reference stream: rngNormal over the documented seed text
  const st = ref.rngState('draws:a:draw:');
  assert.equal(v[0], Number((2 + 0.5 * ref.rngNormal(st)).toPrecision(4)));
  const narrow = { draw: drawNative({ kind: 'uniform', lo: 1, hi: 1.001 }) };
  const jn = drawJob(narrow, [vec('v', 'inout')], [{ name: 'a', dims: { n: 1 } }], { memory: [vec('v', 'inout')] });
  // 1 + 0.001·u rounds to 1.000 or 1.001 at 4 digits; hi is never returned
  assert.equal(drawn(jn, 't = draw()\nv[0] = t\n').memory().arrays[0].value(0), 1);
  const unrep = { draw: drawNative({ kind: 'uniform', lo: 0, hi: 1.00001 }) };
  assert.throws(() => runJob({ ...jn, natives: unrep }, { f: 't = draw()\n' }), /not exactly representable/);
  assert.throws(() => drawNative({ kind: 'cauchy' }), /kind must be/);
});

// ------------------------------------------------- ERROR at the pass mark

test('a quantity equal to its tolerance up to float64 rounding passes with ERROR 1; nothing else is loosened', () => {
  const q = Math.abs(0.997 - 1) / 1;
  assert.equal(q / 0.003, 1.0000000000000009);           // the float64 quotient is 4 units in the last place over 1
  const v = verdict(q, 0.003, 'the error');
  assert.equal(v.error, 1);
  assert.match(v.message, /is 1; the ERROR figure is the largest/);
  const job = (check) => ({ id: 'edge', precision: 4, routines: [{ name: 'f', params: [sca('r', 'out')] }], tests: () => [{ name: 'd' }], check });
  const run = (check) => runJob(job(check), { f: 'return 1\n' }).decks[0];
  for (const c of [() => verdict(q, 0.003, 'e'), () => ({ quantity: q, tolerance: 0.003 }), () => ({ error: 1 + 4 * Number.EPSILON })]) {
    const d = run(c);
    assert.deepEqual([d.ok, d.error], [true, 1]);
  }
  // one part in 10¹⁴ over the tolerance still fails, with its own ERROR
  for (const e of [1 + 9 * Number.EPSILON, 1 + 1e-14, 1.0001]) {
    assert.equal(settleError(e), e);
    const d = run(() => ({ error: e }));
    assert.deepEqual([d.ok, d.error], [false, e]);
  }
  assert.equal(settleError(1 + 8 * Number.EPSILON), 1);
  for (const e of [0, 0.5, 1 - Number.EPSILON, 1, Infinity]) assert.equal(settleError(e), e);
  assert.ok(Number.isNaN(settleError(NaN)));
});

// --------------------------------------------------------- operatorNative

test('operatorNative: y = A·x rounded once, shadows unrounded; Aᵀ; alias and shape faults; quotas', () => {
  const A = [[1, 2, 0], [0, 1 / 3, 1]];
  const opJob = (op, x, over = {}) => ({
    id: 'op', precision: 4, features: ['vector'], dims: ['n', 'm'],
    natives: { op }, routines: [{ name: 'f', params: [vec('x', 'inout', ['n']), vec('y', 'inout', ['m'])] }],
    memory: [vec('x', 'inout', ['n']), vec('y', 'inout', ['m'])],
    tests: () => [{ name: 'd', dims: { n: 3, m: 2 }, inputs: { x }, A }],
    check: () => true, ...over,
  });
  const op = operatorNative({ matrix: (t) => t.A, cost: 7, shape: ['m', 'n'] });
  const run = new JobSession(opJob(op, [1, 1, 3]), { f: 'op(x, y)\n' }).startDeck(0);
  run.run();
  const y = run.memory().arrays.find((a) => a.name === 'y');
  assert.deepEqual(y.toPlain(), [3, 3.333]);
  assert.equal(y.shadow(1), 1 / 3 + 3);
  assert.equal(run.vm.cycles, 7);
  // transpose: x has m entries, y n
  const opT = operatorNative({ matrix: (t) => t.A, transpose: true, cost: ({ rows, cols }) => 10 * rows + cols, shape: ['m', 'n'] });
  const jT = { ...opJob(opT, [1, 1, 3]), routines: [{ name: 'f', params: [vec('y', 'inout', ['m']), vec('x', 'inout', ['n'])] }] };
  const rT = new JobSession({ ...jT, tests: () => [{ name: 'd', dims: { n: 3, m: 2 }, inputs: { y: [1, 3] }, A }] }, { f: 'op(y, x)\n' }).startDeck(0);
  rT.run();
  assert.equal(rT.vm.cycles, 23); // the original A has 2 rows and 3 columns
  assert.deepEqual(rT.memory().arrays.find((a) => a.name === 'x').toPlain(), [1, 3, 3]);
  // the player's x and y may not overlap
  const al = runJob({ ...opJob(op, [1, 1, 3]), dims: ['n', 'm'] }, { f: 'op(x, x[0:2])\n' }).decks[0];
  assert.deepEqual([al.fault.kind, al.fault.message], ['native', 'op: x and y must be different vectors']);
  // a slice of the wrong length is a shape fault (the engine checks the declared shapes)
  const sh = runJob(opJob(op, [1, 1, 3]), { f: 'op(x[0:2], y)\n' }).decks[0];
  assert.equal(sh.fault.kind, 'shape');
  // an apply(test, x) operator, and a quota on it
  const ap = operatorNative({ apply: (t, v) => v.map((e) => 2 * e), cost: 1, shape: ['n', 'n'] });
  const jq = { ...opJob(ap, [1, 2, 3]), routines: [{ name: 'f', params: [vec('x', 'inout', ['n']), vec('y', 'inout', ['n'])] }], memory: [vec('x', 'inout', ['n']), vec('y', 'inout', ['n'])], limits: { calls: { op: 1 } } };
  const q = runJob(jq, { f: 'op(x, y)\nop(y, x)\n' }).decks[0];
  assert.deepEqual([q.fault.kind, q.calls.op], ['call-quota', 2]);
  assert.throws(() => operatorNative({ cost: 1 }), /exactly one/);
});

test('operatorNative with a matrix: the exact decimal product rounded once (cancellation, ties, transpose)', () => {
  const opJob = (A, x, p, transpose = false) => ({
    id: 'opx', precision: p, features: ['vector'], dims: ['n'],
    natives: { op: operatorNative({ matrix: (t) => t.A, cost: 1, transpose }) },
    routines: [{ name: 'f', params: [vec('x', 'inout', ['n']), vec('y', 'inout', ['n'])] }],
    memory: [vec('x', 'inout', ['n']), vec('y', 'inout', ['n'])],
    tests: () => [{ name: 'd', dims: { n: x.length }, inputs: { x }, A }],
    check: () => true,
  });
  const yOf = (A, x, p = 6, transpose = false) => {
    const run = new JobSession(opJob(A, x, p, transpose), { f: 'y[:] = 7.0\nop(x, y)\n' }).startDeck(0);
    run.run();
    assert.equal(run.fault, null, run.fault && run.fault.message);
    return run.memory().arrays.find((a) => a.name === 'y').toPlain();
  };
  // THREE PROBES, deck four: 2.1 − 2·2.2 + 2.3 is 0 in decimals; the float64 sum is −4.44e−16
  const T = [[1.1, 1.2, 0, 0], [2.1, 2.2, 2.3, 0], [0, 3.2, 3.3, 3.4], [0, 0, 4.3, 4.4]];
  assert.notEqual(2.1 - 2 * 2.2 + 2.3, 0);
  assert.deepEqual(yOf(T, [1, -2, 1, 0]), [-1.3, 0, -3.1, 4.3]);
  const Tt = T[0].map((_, j) => T.map((row) => row[j]));
  assert.deepEqual(yOf(Tt, [1, -2, 1, 0], 6, true), [-1.3, 0, -3.1, 4.3]);
  // cancellation that leaves a small exact remainder: 0.1·3 − 0.3·1 + 1e−20·1
  assert.deepEqual(yOf([[0.1, -0.3, 1e-20], [0, 0, 0], [0, 0, 0]], [3, 1, 1]), [1e-20, 0, 0]);
  // a tie goes to even, and one unit past the tie goes up: 1.000005 and 1.0000050000001 at 6 digits
  assert.deepEqual(yOf([[1, 5e-6], [1, 5.0000001e-6]], [1, 1]), [1, 1.00001]);
  assert.deepEqual(yOf([[1.00001, 5e-6], [1.00001, 5.0000001e-6]], [1, 1]), [1.00002, 1.00002]);
  assert.deepEqual(yOf([[1.00002, 5e-6], [1.00002, 4.9999999e-6]], [1, 1]), [1.00002, 1.00002]);
  // near the top of the range: the product rounds to 9.99999e300, which the machine holds; one more unit overflows
  assert.deepEqual(yOf([[9.999994999999998]], [1e300]), [9.99999e300]);
  assert.deepEqual(yOf([[1e9, -1e9], [0, 0]], [1e300, 1e300]), [0, 0], 'terms that overflow a double but cancel exactly');
  assert.deepEqual(yOf([[1e9, -1e9, 2.5], [0, 0, 0], [0, 0, 0]], [1e300, 1e300, 3]), [7.5, 0, 0], 'and leave a remainder');
  const over = runJob(opJob([[9.999996]], [1e300], 6), { f: 'op(x, y)\n' }).decks[0].fault;
  assert.deepEqual([over.kind, over.message], ['overflow', 'op: entry 0 of the product is too large for the machine']);
  const inf = runJob(opJob([[Infinity]], [1], 6), { f: 'op(x, y)\n' }).decks[0].fault;
  assert.deepEqual([inf.kind, inf.message], ['native', 'op: entry 0 of the product is not finite']);
  // a subnormal entry of A is read as its decimal text, 5e-324, like any other
  assert.deepEqual(yOf([[5e-324]], [1e300]), [5e-24]);
  // agreement with a BigInt reference on random rows, including rows that nearly cancel
  const rng = ref.makeRng('opx');
  for (let trial = 0; trial < 40; trial++) {
    const n = 6, p = 4 + (trial % 4);
    const x = Array.from({ length: n }, () => Number(rng.uniform(-9, 9).toPrecision(p)));
    const A = Array.from({ length: n }, (_, i) => {
      const row = Array.from({ length: n }, () => rng.uniform(-3, 3));
      if (i % 2 && x[0] !== 0) row[0] -= row.reduce((t, a, j) => t + a * x[j], 0) / x[0];   // A[i]·x ≈ 0
      return row;
    });
    const want = A.map((row) => {
      const parts = (v) => { const d = fp.parseDecimal(String(v)); return [BigInt((d.neg ? '-' : '') + (d.digits || '0')), d.exp]; };
      const terms = row.map((a, j) => { const [ma, ea] = parts(a), [mx, ex] = parts(x[j]); return [ma * mx, ea + ex]; });
      const E = Math.min(...terms.map((t) => t[1]));
      const sum = terms.reduce((t, [m, e]) => t + m * 10n ** BigInt(e - E), 0n);
      return fp.toNumber(fp.fromString(`${sum}e${E}`, p));
    });
    assert.deepEqual(yOf(A, x, p), want, `trial ${trial}`);
  }
});

// ------------------------------------------------------------ tableDriver

test('tableDriver: one positional call and one kept row per value; ctx.fail names the value over its allowance', () => {
  const routines = [{ name: 'sq', params: [sca('a', 'in'), sca('r', 'out')] }];
  const job = (cycles) => ({
    id: 'tab', precision: 4, features: [], dims: [], routines,
    tests: () => [{ name: 'd', values: [1, 2, 30] }],
    driver: tableDriver({ routine: 'sq', values: (t) => t.values, cycles }),
    check: (t, mem, info) => ({ ok: info.result.length === 3 && info.table.length === 3 }),
  });
  const src = { sq: 'if a > 10:\n    a = a * a\nreturn a * a\n' };
  const ok = runJob(job(null), src).decks[0];
  assert.equal(ok.ok, true, ok.message);
  assert.deepEqual(ok.table.rows.map((r) => [r.at, r.value]), [[1, 1], [2, 4], [30, 810000]]);
  assert.ok(ok.table.rows[2].cycles > ok.table.rows[0].cycles);
  const over = runJob(job(ok.table.rows[0].cycles), src).decks[0];
  assert.equal(over.ok, false);
  assert.equal(over.message, `value 30 took ${ok.table.rows[2].cycles} cycles; at most ${ok.table.rows[0].cycles} are allowed`);
});

// ------------------------------------------------------- small utilities

test('machineOps: the machine arithmetic at p digits, with its faults', () => {
  const m = machineOps(4);
  assert.equal(m.add(1, 0.0001), 1);
  assert.equal(m.div(2, 3), 0.6667);
  assert.equal(m.mul(1.234, 5.678), 7.007);
  assert.equal(m.sqrt(2), 1.414);
  assert.equal(m.round(Math.PI), 3.142);
  assert.throws(() => m.div(1, 0), MachineFault);
  assert.throws(() => m.sqrt(-1), MachineFault);
});

test('memoLast: recomputes only when the key changes, and returns a frozen copy', () => {
  let n = 0;
  const f = memoLast((t) => { n++; return { v: new Float64Array([t.a, 2]) }; }, (t) => String(t.a));
  const a = f({ a: 1 }), b = f({ a: 1 });
  assert.equal(a, b);
  assert.equal(n, 1);
  assert.deepEqual(a, { v: [1, 2] });
  assert.ok(Object.isFrozen(a.v));
  f({ a: 2 });
  assert.equal(n, 2);
  assert.throws(() => memoLast((x) => x, () => 1)(0), /string/);
});

test('thinRows: first, last, and the largest |by| of each run; failures (NaN, ±Infinity) win', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ i, error: i === 5 ? NaN : i % 3 }));
  const kept = thinRows(rows, { limit: 5 });
  assert.deepEqual(kept.map((r) => r.i), [0, 2, 5, 8, 11]);
  assert.equal(thinRows(rows, { limit: 20 }).length, 12);
  assert.deepEqual(thinRows([{ e: 'x' }, { e: undefined }, { e: 1 }, { e: 0 }], { by: 'e', limit: 3 }).length, 3);
});

test('validateChapters: track ids on track chapters only; after names existing other chapters', () => {
  const chapters = [{ number: 0 }, { number: 7 }, { number: 8, track: 'trust', after: [7] }, { number: 9, track: '', after: [9, 12] }, { number: 1, track: 'x' }];
  assert.deepEqual(validateChapters(chapters, [{ id: 'j', chapter: 8, after: [3] }]), [
    'chapter 9: a track chapter needs a track id',
    'chapter 9: after names its own chapter 9',
    'chapter 9: after names chapter 12, which does not exist',
    'chapter 1: a core chapter has no track',
    'job j: after names chapter 3, which does not exist',
  ]);
});

test("review: operatorNative copies apply's result before computing shadows; drawNative keys", () => {
  const scratch = new Float64Array(1);
  const op = operatorNative({ apply: (t, x) => { scratch[0] = 3000 * x[0] - 999.9 * x[1]; return scratch; }, cost: 1, shape: ['m', 'n'] });
  const j = {
    id: 'op2', precision: 4, features: ['vector'], dims: ['n', 'm'], natives: { op },
    routines: [{ name: 'f', params: [vec('x', 'inout', ['n']), vec('y', 'inout', ['m'])] }],
    memory: [vec('x', 'inout', ['n']), vec('y', 'inout', ['m'])],
    tests: () => [{ name: 'd', dims: { n: 2, m: 1 }, inputs: { x: [0, 0] } }], check: () => true,
  };
  const run = new JobSession(j, { f: 'x[0] = 1 / 3\nx[1] = 1\nop(x, y)\n' }).startDeck(0);
  run.run();
  assert.equal(run.memory().arrays.find((a) => a.name === 'y').value(0), 0); // 3000·0.3333 − 999.9·1 = 0
  for (const key of ['constructor', 'toString', '__proto__']) assert.throws(() => drawNative({ kind: 'sign', key }), /key must be/);
  // entries that are not numbers are an authoring error, never silently converted
  for (const bad of [null, '3', true]) {
    const opb = operatorNative({ apply: () => [bad], cost: 1, shape: ['m', 'n'] });
    assert.throws(() => runJob({ ...j, natives: { op: opb } }, { f: 'op(x, y)\n' }), /must return numbers/);
  }
});
