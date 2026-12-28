// Frames notation and instruments (DESIGN §3.4, §4, §9): temporaries, dimension expressions, the register
// limit, the tape and drift, and the step forms of the three-tile GMRES programs on small made-up arrays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fp from '../src/engine/fp.js';
import { execSheet, makeEnv, makeState, runSheet, loopInfo } from '../src/frames/lang.js';
import { Run, driftOf, tapeText } from '../src/frames/run.js';

const P = 6;
const R = (x, p = P) => fp.fromValue(x, p);
const N = (x) => fp.toNumber(x);
const vec = (name, xs, dim = 'n') => ({ name, kind: 'vec', r: xs.length, c: 1, dims: [dim], mask: null, d: xs.map((x) => [R(x)]) });
const mat = (name, rows, dims = ['n', 'n']) => ({ name, kind: 'mat', r: rows.length, c: rows[0].length, dims, mask: null, d: rows.map((row) => row.map((x) => R(x))) });
const state = (...arrays) => ({ arrays: Object.fromEntries(arrays.map((a) => [a.name, a])), scal: {}, marks: {} });
const O = (...orders) => ({ kind: 'once', orders });
const L = (of, how, orders, extra = {}) => ({ kind: 'loop', of, how, dir: 'fwd', range: 'all', orders, ...extra });
const drain = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
const vals = (a) => a.d.map((row) => row.map(N));
const col = (a) => a.d.map((row) => N(row[0]));
const V = (name, role, dims = ['n']) => ({ name, kind: 'vec', role, dims });
const M = (name, role, dims = ['n', 'n']) => ({ name, kind: 'mat', role, dims });
const num = (name, role = 'in') => ({ name, kind: 'num', role });
/** Run a sheet on a state with a Run; → { run, st, env }. */
function go(sheet, st, envOpts = {}, runOpts = {}) {
  const env = makeEnv({ P, ...envOpts });
  const run = new Run(execSheet(sheet, st, env), { state: st, env, ...runOpts });
  run.finish();
  return { run, st, env };
}

// ---------- temporaries ----------
test('a temporary: made by "=", replaced with another size, compound steps, dropped when the run ends', () => {
  const st = state(mat('A', [[1, 2, 0], [0, 1, 3]], ['m', 'n']), vec('x', [1, 1, 2]));
  const seen = [];
  const env = makeEnv({ P, hooks: { stop: () => seen.push(Object.fromEntries(Object.entries(st.arrays).filter(([, a]) => a.temp).map(([n, a]) => [n, { r: a.r, c: a.c, dims: a.dims.slice(), d: vals(a) }]))) } });
  const sheet = [O('t = x * 2', 't = A * x', 't -= A * x / 2', "s = t' * t", "W = A' * A", 'W = W * x')];
  drain(execSheet(sheet, st, env));
  assert.deepEqual(seen[0].t, { r: 3, c: 1, dims: ['n'], d: [[2], [2], [4]] });
  assert.deepEqual(seen[1].t, { r: 2, c: 1, dims: ['m'], d: [[3], [7]] }); // replaced: another size, rows named by A
  assert.deepEqual(seen[2].t.d, [[1.5], [3.5]]);
  assert.equal(N(st.scal.s), 1.5 * 1.5 + 3.5 * 3.5);
  assert.deepEqual(seen[4].W, { r: 3, c: 3, dims: ['n', 'n'], d: [[1, 2, 0], [2, 5, 3], [0, 3, 9]] });
  assert.deepEqual(seen[5].W, { r: 3, c: 1, dims: ['n'], d: [[3], [13], [21]] }); // a matrix replaced by a column
  // the run is over: memory holds no temporaries, and nothing else changed
  assert.deepEqual(Object.keys(st.arrays), ['A', 'x']);
});

test('a temporary takes part in every formula an array can: signs, functions, parts, first, products', () => {
  const st = state(mat('A', [[4, 1], [2, 3]]), vec('x', [3, -4]));
  const r = runSheet([
    O('t = -x', 'u = abs(t) + sqrt(abs(x))', "v = ((u / 2)')'", 'g = sign(t) * max(u)', 'first(t) = 10'),
    L('t', 'rows', ['t.here = t.here + first(u.hereDown)', 'h = t.below']),
    O("e = t' * A * t"),
  ], st, { P });
  assert.equal(r.error, null);
  const last = r.stops[r.stops.length - 1];
  const u0 = 3 + Math.sqrt(3), u1 = 4 + 2;
  assert.deepEqual(vals(last.arrays.v).map((row) => Number(row[0].toFixed(4))), [Number((u0 / 2).toFixed(4)), 3]);
  assert.deepEqual(col(last.arrays.g), [-u1, u1]);
  // t = (10, 4), then t.here += first(u.hereDown): (10 + u0, 4 + u1)
  const t = [10 + Number(fp.toText(fp.fromValue(u0, P))), 4 + u1];
  assert.deepEqual(col(last.arrays.t).map((x) => Number(x.toFixed(3))), t.map((x) => Number(x.toFixed(3))));
  assert.equal(last.arrays.t.temp, true);
  assert.ok(Math.abs(N(st.scal.e) - (t[0] * (4 * t[0] + t[1]) + t[1] * (2 * t[0] + 3 * t[1]))) < 0.1);
  assert.equal(st.arrays.t, undefined); // dropped at the end
});

test('a temporary cut from a part has an anonymous size: whole only, no parts, no loop over it', () => {
  const st = () => state(mat('Q', [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]], ['n', 'k']), vec('w', [1, 2, 3, 4]));
  let r = runSheet([L('Q', 'cols', ["d = Q.hereLeft' * w", 'w -= Q.hereLeft * d'])], st(), { P });
  assert.equal(r.error, null);
  const made = r.stops.find((s) => s.arrays.d);
  assert.deepEqual(made.arrays.d.dims, [null]);
  r = runSheet([L('Q', 'cols', ["d = Q.hereLeft' * w", 'e = first(d.here)'])], st(), { P });
  assert.equal(r.error.kind, 'notation');
  assert.match(r.error.message, /^Step 2 of the loop over the columns of Q, at column 1: d was made from a part of an array, so its size has no name and it can be used only whole/);
  r = runSheet([O("d = Q' * w", "d = (w' * Q.here)'")], st(), { P });
  assert.match(r.error.message, /exists only inside a loop/);
  r = runSheet([O('z = 1'), L('Q', 'cols', ["d = Q.hereUp' * w"]), L('d', 'rows', ['z = d.here'])], st(), { P });
  assert.equal(r.error.kind, 'notation');
  // a temporary whose size is named is cut by a loop over that name, even when made inside the loop
  r = runSheet([L('w', 'rows', ['c = w * 2', 'c.here = c.here + 1'])], st(), { P });
  assert.equal(r.error, null);
  assert.deepEqual(col(r.stops[r.stops.length - 1].arrays.c), [2, 4, 6, 9]);
});

test('what cannot become a temporary is a plain fault', () => {
  const st = () => state(mat('A', [[1, 2], [3, 4]]), vec('x', [1, 2]));
  const fault = (orders) => runSheet([O(...orders)], st(), { P }).error;
  let e = fault(["r = x'"]);
  assert.match(e.message, /^Step 1 of block 1: a temporary is a column or a matrix, and this is a row of 2: turn it with ' first/);
  e = fault(['s = 1', 's = x']);
  assert.match(e.message, /s already holds a number, so it cannot become a column of 2. A temporary needs a name not yet used/);
  e = fault(['t = identity']);
  assert.match(e.message, /identity has no size of its own/);
  e = fault(['t += x']);
  assert.match(e.message, /t holds no number yet. Give it one first, for example t = 0/);
  e = fault(['A = x']); // memory keeps its size: only a temporary is replaced
  assert.match(e.message, /A is a 2 × 2 matrix, and the right side is a column of 2/);
  e = fault(['t = x', 't.here = 1']);
  assert.match(e.message, /exists only inside a loop/);
});

test('a temporary handed to a tile or a supplied program: shared when written, copied when read', () => {
  const twice = { params: [V('x', 'in'), V('y', 'out')], returns: [], native(sub) { const { x, y } = sub.arrays; for (let i = 0; i < y.r; i++) y.d[i][0] = fp.add(x.d[i][0], x.d[i][0], P); return y.r; } };
  const negate = { params: [V('v', 'inout')], returns: ['s'], sheet: [O('v = -v', "s = v' * v")] };
  const st = state(vec('x', [1, 2, 3]));
  const r = runSheet([O('w = x * 0', 'twice(x, w)', 'n2 = negate(w)', 'twice(w, x)')], st, { P, routines: { twice, negate } });
  assert.equal(r.error, null);
  assert.deepEqual(col(r.stops[2].arrays.w), [2, 4, 6]);
  assert.deepEqual(col(r.stops[3].arrays.w), [-2, -4, -6]);
  assert.equal(N(st.scal.n2), 56);
  assert.deepEqual(col(st.arrays.x), [-4, -8, -12]);
});

test('temporaries of a called routine stay in it; the trace record of its steps shows them', () => {
  const signatures = { norm2: { params: [V('v', 'in')], returns: ['s'] } };
  const program = { main: [O('q = norm2(x)')], norm2: [O('t = v * 3', "s = t' * t")] };
  const st = state(vec('x', [1, 2]));
  const env = makeEnv({ P, program, signatures });
  const recs = [];
  env.hooks.stop = (r) => recs.push(r);
  env.hooks.tracing = () => true;
  drain(execSheet(program, st, env));
  assert.equal(N(st.scal.q), 45);
  assert.deepEqual(Object.keys(st.arrays), ['x']);
  const inner = recs.find((r) => r.routine === 'norm2' && r.o === 0);
  assert.equal(inner.temps.t.temp, true);
  assert.deepEqual(col(inner.temps.t), [3, 6]);
});

test('trace: stateAt follows a temporary that is made, changes size and is dropped', () => {
  const sheet = [O('t = x', 's = 1'), { kind: 'repeat', times: 2, orders: ['t = A * x', "s = s + t' * t"] }, O("t = (t' * A)'", "t = t' * t * x", 'x = t')];
  const mk = (trace) => {
    const st = state(mat('A', [[1, 1], [0, 2], [1, 0]], ['m', 'n']), vec('x', [1, 2]));
    const env = makeEnv({ P });
    return new Run(execSheet(sheet, st, env), { state: st, env, trace });
  };
  const picture = (st) => Object.fromEntries(Object.entries(st.arrays).map(([n, a]) => [n, { temp: !!a.temp, dims: a.dims.map(String), d: vals(a) }]));
  const full = mk(null);
  full.finish();
  const count = full.stops;
  const run = mk({ from: 2 });
  assert.equal(run.finish(), 'done');
  // t is made from x (2 entries), becomes A * x (3), then (t' * A)' (2), a column again, and is dropped
  assert.equal(run.status, 'done');
  for (let i = 1; i < count; i++) {
    const paused = mk(null);
    paused.advance({ stops: i + 1 });
    assert.deepEqual(picture(run.trace.stateAt(i)), picture(paused.state), `stop ${i}`);
  }
  const ch = run.trace.records.flatMap((r) => r.changes).filter((c) => c.kind === 'array' && c.name === 't');
  assert.ok(ch.some((c) => c.new && c.new.temp && c.old && c.old.r !== c.new.r));
});

// ---------- dimensions ----------
test('makeState: dimensions k+1 and k-1, job defaults, test sizes win', () => {
  const params = [M('H', 'out', ['k+1', 'k + 1']), M('Q', 'out', ['n', 'k']), V('z', 'out', ['k-1']), M('T', 'out', [2, 'n'])];
  const st = makeState(params, { dims: { n: 5 } }, P, { k: 3, n: 9 });
  assert.deepEqual([st.arrays.H.r, st.arrays.H.c, st.arrays.H.dims], [4, 4, ['k+1', 'k+1']]);
  assert.deepEqual([st.arrays.Q.r, st.arrays.Q.c], [5, 3]);
  assert.deepEqual([st.arrays.z.r, st.arrays.T.r, st.arrays.T.c], [2, 2, 5]);
  assert.throws(() => makeState([V('z', 'out', ['p+1'])], {}, P, {}), /No size is given for the dimension p \(in p\+1\)/);
  assert.throws(() => makeState([V('z', 'out', ['k-1'])], {}, P, { k: 0 }), /not a size/);
});

test('a loop cuts every array with the base name: k+1 along with k', () => {
  const st = state(mat('Q', [[1, 2], [3, 4], [5, 6]], ['n', 'k']), mat('H', [[0, 0, 0], [0, 0, 0], [0, 0, 0]], ['k+1', 'k+1']), vec('y', [7, 8, 9], 'k+1'), vec('w', [1, 1, 1]));
  const info = loopInfo(L('Q', 'cols', []), st.arrays);
  assert.deepEqual(info.modes, { Q: 'cols', H: 'both', y: 'vec', w: null });
  assert.equal(info.N, 2);
  const r = runSheet([L('Q', 'cols', ["H.hereUp = Q.hereLeft' * w", 'first(H.below) = y.here'])], st, { P });
  assert.equal(r.error, null);
  assert.deepEqual(vals(st.arrays.H), [[9, 9, 0], [7, 12, 0], [0, 8, 0]]);
});

test('positions past the end of a shorter array fault only when a step uses them', () => {
  const st = () => state(mat('Q', [[1, 2], [3, 4]], ['n', 'k']), mat('H', [[1, 0, 0], [0, 2, 0], [0, 0, 3]], ['k+1', 'k+1']), vec('y', [0, 0, 0], 'k+1'));
  let r = runSheet([L('H', 'diag', ['y.here = H.here * 2'])], st(), { P });
  assert.equal(r.error, null);
  r = runSheet([L('H', 'diag', ['y.here = H.here + first(Q.here)'])], st(), { P });
  assert.equal(r.error.kind, 'notation');
  assert.equal(r.error.message, 'Step 1 of the loop over the diagonal of H, at diagonal entry 3: Q has only 2 columns, so Q.here does not exist at this position');
  r = runSheet([L('H', 'diag', ['y.here = H.here + first(Q.here)'], { range: 'butLast' })], st(), { P });
  assert.equal(r.error, null);
});

test('a call solves dimension names from the arrays handed over, and says plainly when they disagree', () => {
  const shape = { params: [M('Q', 'in', ['n', 'k']), M('H', 'inout', ['k+1', 'k+1']), V('b', 'in', ['n'])], returns: ['m'], sheet: [L('Q', 'cols', ['m += 1', 'first(H.below) = m'])] };
  const env = { P, routines: { shape } };
  const ok = state(mat('Q', [[1, 2], [3, 4], [5, 6]], ['n', 'k']), mat('H', [[0, 0, 0], [0, 0, 0], [0, 0, 0]], ['k+1', 'k+1']), vec('b', [1, 1, 1]));
  let r = runSheet([O('m = shape(Q, H, b)')], ok, env);
  assert.equal(r.error, null);
  assert.equal(N(ok.scal.m), 2);
  assert.deepEqual(vals(ok.arrays.H), [[0, 0, 0], [1, 0, 0], [0, 2, 0]]);
  const bad = state(mat('Q', [[1, 2], [3, 4], [5, 6]], ['n', 'k']), mat('H', [[0, 0], [0, 0]], ['k', 'k']), vec('b', [1, 1, 1]));
  r = runSheet([O('m = shape(Q, H, b)')], bad, env);
  assert.equal(r.error.kind, 'notation');
  assert.equal(r.error.message, 'Step 1 of block 1: shape wants H to have k+1 rows; Q makes k 2, so that is 3, and H has 2');
  const bad2 = state(mat('Q', [[1, 2], [3, 4], [5, 6]], ['n', 'k']), mat('H', [[0, 0, 0], [0, 0, 0], [0, 0, 0]], ['k+1', 'k+1']), vec('b', [1, 1]));
  r = runSheet([O('m = shape(Q, H, b)')], bad2, env);
  assert.match(r.error.message, /shape wants Q and b to agree in size: 3 against 2/);
});

// ---------- registers ----------
test('registers: a run holds so many numbers; a temporary counts its entries, results and memory are free', () => {
  const sheet = [O('a = 1', 't = x * a', 'p = argmax(x)', 'a = 2', 't = x', 'q = 3')];
  let r = runSheet(sheet, state(vec('x', [1, 2])), { P, registers: 3 });
  assert.equal(r.error.kind, 'registers');
  assert.equal(r.error.message, "Step 3 of block 1: not enough registers: p would be one more number, and this job's machine has 3 registers beyond its memory, all in use (a, t: 2). Reuse a name, or keep numbers in the job's memory");
  r = runSheet(sheet, state(vec('x', [1, 2])), { P, registers: 4 });
  assert.equal(r.error.message, "Step 6 of block 1: not enough registers: q would be one more number, and this job's machine has 4 registers beyond its memory, all in use (a, p, t: 2). Reuse a name, or keep numbers in the job's memory");
  r = runSheet(sheet, state(vec('x', [1, 2])), { P, registers: 5 });
  assert.equal(r.error, null);
  r = runSheet(sheet, state(vec('x', [1, 2])), { P, registers: 4, returns: ['q'] });
  assert.equal(r.error, null);
  // a routine's results are free and each run counts afresh; a tile's names count too, with its caller's
  const tile = { params: [num('a')], returns: ['b'], sheet: [O('u = a', 'v = u', 'w = v', 'b = w')] };
  const program = { main: [O('s = f(1)', 's = f(s)', 'r = tile(s)')], f: [O('c = a + 1', 'm = c')] };
  const go2 = (registers) => {
    const env = makeEnv({ P, program, signatures: { f: { params: [num('a')], returns: ['m'] } }, routines: { tile }, registers });
    const st = state();
    try { drain(execSheet(program, st, env)); } catch (err) { return { err, st }; }
    return { err: null, st };
  };
  const ok = go2(4);
  assert.equal(ok.err, null);
  assert.equal(N(ok.st.scal.s), 3);
  assert.equal(N(ok.st.scal.r), 3);
  const { err } = go2(3); // s in main, u and v in the tile
  assert.equal(err.kind, 'registers');
  assert.equal(err.message, "Step 3 of block 1: inside tile (step 3 of block 1): not enough registers: w would be one more number, and this job's machine has 3 registers beyond its memory, all in use (u, v, 1 in main). Reuse a name, or keep numbers in the job's memory");
  const env2 = makeEnv({ P, program: { main: [O('s = f(1)')], f: [O('c = a + 1', 'd = c', 'm = d')] }, signatures: { f: { params: [num('a')], returns: ['m'] } }, registers: 1 });
  const e = (() => { try { drain(execSheet(env2.program, state(), env2)); } catch (err) { return err; } return null; })();
  assert.equal(e.kind, 'registers');
  assert.match(e.message, /^In f, step 2 of block 1: not enough registers: d would be one more number, and this job's machine has 1 register beyond its memory, all in use \(c\)/);
});

test("registers: a called routine's free names are its own results, not its caller's", () => {
  const run = (program, signatures) => {
    const env = makeEnv({ P, program, signatures, registers: 0, returns: ['s'] });
    const st = state();
    try { drain(execSheet(program, st, env)); } catch (err) { return { err, st }; }
    return { err: null, st };
  };
  // the main routine's result s is not free inside helper, which returns nothing
  const { err } = run({ main: [O('helper()', 's = 1')], helper: [O('s = 1')] }, { helper: { params: [], returns: [] } });
  assert.equal(err && err.kind, 'registers');
  assert.match(err.message, /^In helper, step 1 of block 1: not enough registers: s would be one more number, and this job's machine has 0 registers beyond its memory\. Reuse/);
  // helper's own results are free in it: an `out` number (not set to 0 beforehand), and a declared result
  let r = run({ main: [O('s = helper()')], helper: [O('h = 2')] }, { helper: { params: [num('h', 'out')] } });
  assert.equal(r.err, null);
  assert.equal(N(r.st.scal.s), 2);
  r = run({ main: [O('s = helper()')], helper: [O('h = 3')] }, { helper: { params: [], returns: ['h'] } });
  assert.equal(r.err, null);
  assert.equal(N(r.st.scal.s), 3);
});

// ---------- explanation text of a traced step ----------
test('explanation text: short formulas read in full; a chain of products stays bounded and readable', () => {
  const M2 = () => state(mat('M', [[0.5, 0.25], [0.25, 0.5]]), vec('x', [1, -2]));
  let r = runSheet([O('B = M * M * M', "s = -(x' * x) * 2 + sqrt(abs(first(x) - 1))")], M2(), { P });
  assert.equal(r.error, null);
  assert.equal(r.stops[1].explain['B:0:0'], '(0.500000 × 0.500000 + 0.250000 × 0.250000) × 0.500000 + (0.500000 × 0.250000 + 0.250000 × 0.500000) × 0.250000');
  assert.equal(r.stops[2].note, 's = (−(1.00000 × 1.00000 + (-2.00000) × (-2.00000))) × 2.00000 + √|1.00000 − 1.00000| = -10.0000');
  // 31 copies of M: 30 products of 2 × 2, 360 cycles. Spelt out, each entry would double 30 times.
  const t0 = Date.now();
  r = runSheet([O(`B = ${Array(31).fill('M').join(' * ')}`)], M2(), { P });
  assert.ok(Date.now() - t0 < 2000, `${Date.now() - t0} ms`);
  assert.equal(r.error, null);
  assert.equal(r.cost, 360);
  const texts = Object.values(r.stops.at(-1).explain);
  assert.equal(texts.length, 4);
  for (const s of texts) {
    // the last product with its operands shown by their values: "a × 0.500000 + b × 0.250000"
    assert.match(s, /^\d\.\d+(e-\d+)? × 0\.\d+ \+ \d\.\d+(e-\d+)? × 0\.\d+$/);
    assert.ok(s.length < 100, s);
  }
});

// ---------- tape ----------
test('tape: one entry per operation, with its stop; a window; the exact result as text', () => {
  const sheet = [O("s = x' * x", 't = s / 3'), L('x', 'rows', ['x.here = sqrt(x.here)'])];
  const { run } = go(sheet, state(vec('x', [2, 3])), {}, { tape: true });
  const ops = run.tape.entries.map((e) => [e.stop, e.op, e.a && N(e.a), e.b && N(e.b), N(e.result)]);
  assert.deepEqual(ops, [[0, '*', 2, 2, 4], [0, '*', 3, 3, 9], [0, '+', 4, 9, 13], [1, '/', 13, 3, 4.33333], [2, 'sqrt', 2, null, 1.41421], [3, 'sqrt', 3, null, 1.73205]]);
  assert.equal(run.tape.count, 6);
  assert.deepEqual(tapeText(run.tape.entries[3], P), { a: '13.0000', b: '3.00000', exact: '4.3333333333333…', result: '4.33333' });
  assert.equal(tapeText(run.tape.entries[4], P).b, null);
  const w = go(sheet, state(vec('x', [2, 3])), {}, { tape: { from: 2, max: 2 } }).run.tape;
  assert.deepEqual(w.entries.map((e) => e.i), [2, 3]);
  assert.equal(w.count, 6);
  assert.equal(w.at(3).op, '/');
  assert.equal(w.at(4), null);
});

test('tape: the built-in tiles and tiles written in Frames are on it, at the stop that called them', () => {
  const half = { params: [num('a')], returns: ['h'], sheet: [O('h = a / 2')] };
  const st = state(mat('A', [[1, 2], [3, 4]]));
  st.scal.c = R(0.6); st.scal.s = R(0.8);
  const sheet = [O('h = half(4)'), L('A', 'diag', ['rotaterows(A, here, next, c, s)'], { range: 'butLast' })];
  const { run } = go(sheet, st, { routines: { half } }, { tape: true });
  assert.equal(run.status, 'done');
  assert.deepEqual(run.tape.entries[0].stop, 0);
  assert.equal(run.tape.entries[0].op, '/');
  assert.equal(run.tape.count, 1 + 2 * 6);
  assert.ok(run.tape.entries.slice(1).every((e) => e.stop === 1));
  assert.deepEqual(vals(st.arrays.A), [[3, 4.4], [1.0, 0.8]]);
});

// ---------- drift ----------
test('drift: the shadow follows every operation; driftOf and drift in trace records', () => {
  const p = 3, X = [1, 3, 7];
  const st = { arrays: { x: { name: 'x', kind: 'vec', r: 3, c: 1, dims: ['n'], mask: null, d: X.map((v) => [R(v, p)]) } }, scal: {}, marks: {} };
  const env = makeEnv({ P: p });
  const run = new Run(execSheet([L('x', 'rows', ['x.here = x.here / 7', 'x.here = sqrt(x.here) * 3 - x.here']), O("t = x / (x' * x)", 'x = t')], st, env), { state: st, env, trace: true, drift: true });
  assert.equal(run.finish(), 'done');
  // the same computation in float64
  const f = X.map((v) => { const q = v / 7; return Math.sqrt(q) * 3 - q; });
  const nn = f[0] * f[0] + f[1] * f[1] + f[2] * f[2];
  const g = f.map((v) => v / nn);
  assert.deepEqual(st.arrays.x.d.map((row) => row[0].s), g);
  const d = driftOf(st).x;
  const gaps = st.arrays.x.d.map((row, i) => Math.abs(N(row[0]) - g[i]));
  assert.equal(d.worst, Math.max(...gaps));
  assert.deepEqual(d.at, [gaps.indexOf(d.worst), 0]);
  assert.ok(d.worst > 0 && d.rel > 0 && d.rel < 0.01);
  const recs = run.trace.records;
  assert.ok(recs.every((r) => r.drift && typeof r.drift.x === 'number'));
  assert.equal(recs[recs.length - 1].drift.x, d.worst);
  assert.ok(recs.some((r) => r.drift.t > 0)); // a temporary is in it while it lives
});

// ---------- the three-tile programs of DESIGN §9, on made-up arrays ----------
const ARNOLDI = [
  O('H = 0', 'w = b', "a = sqrt(b' * b)", 's = a'),
  L('Q', 'cols', [
    'Q.here = w / s', 'apply(Q.here, w)',
    "H.hereUp = Q.hereLeft' * w", 'w -= Q.hereLeft * H.hereUp',
    "d = Q.hereLeft' * w", 'w -= Q.hereLeft * d', 'H.hereUp += d',
    "s = sqrt(w' * w)", 'first(H.below) = s', 'm += 1', 'stop if s <= 0.001 * a',
  ]),
];
const HESSQR = [O('Q = identity'), L('H', 'diag', ['c, s = givens(H.here, first(H.below))', 'rotaterows(H, here, next, c, s)', 'rotatecols(Q, here, next, c, s)'], { range: 'butLast' })];
const FLOW = [
  O('m = arnoldi(f, Q, H)', 'z = 0', "first(z) = sqrt(f' * f)", 'hessenbergQR(H, G)', "z = G' * z", 'y = 0'),
  L('H', 'diag', ['y.here = (z.here - H.right * y.below) / H.here'], { dir: 'back', range: 'butLast' }),
  O('u = 0'),
  L('Q', 'cols', ['u += Q.here * y.here']),
];
const ARNOLDI_SIG = { params: [V('b', 'in'), M('Q', 'out', ['n', 'k']), M('H', 'out', ['k+1', 'k+1'])], returns: ['m'] };
const HESSQR_SIG = { params: [M('H', 'inout'), M('Q', 'out')], returns: [] };
const FLOW_MEMORY = [V('f', 'in'), V('u', 'out'), M('Q', 'scratch', ['n', 'k']), M('H', 'scratch', ['k+1', 'k+1']), M('G', 'scratch', ['k+1', 'k+1']), V('z', 'scratch', ['k+1']), V('y', 'scratch', ['k+1'])];

/** The supplied programs, with the machine's own arithmetic (so the shadow follows them too). */
function natives(A, p) {
  const An = A.map((row) => row.map((v) => R(v, p)));
  const apply = {
    params: [V('x', 'in'), V('y', 'out')], returns: [],
    native(sub) {
      const x = sub.arrays.x.d, y = sub.arrays.y.d, n = x.length;
      for (let i = 0; i < n; i++) { let acc = fp.mul(An[i][0], x[0][0], p); for (let j = 1; j < n; j++) acc = fp.add(acc, fp.mul(An[i][j], x[j][0], p), p); y[i][0] = acc; }
      return n * (2 * n - 1);
    },
  };
  const givens = {
    params: [num('a'), num('b')], returns: ['c', 's'],
    native(sub) {
      const { a, b } = sub.scal, r = fp.sqrt(fp.add(fp.mul(a, a, p), fp.mul(b, b, p), p), p);
      if (r.m === 0) { sub.scal.c = fp.fromInt(1, p); sub.scal.s = fp.fromInt(0, p); } else { sub.scal.c = fp.div(a, r, p); sub.scal.s = fp.div(b, r, p); }
      return 19;
    },
  };
  return { apply, givens };
}
/** FLOW's memory and env, with arnoldi and hessenbergQR as tiles (supplied) or as routines of the player's program. */
function flow(A, f, k, p, { own = false, registers = null } = {}) {
  const n = f.length, { apply, givens } = natives(A, p);
  const st = makeState(FLOW_MEMORY, { inputs: { f }, dims: { n } }, p, { k });
  const applyRec = { operator: true, params: apply.params, returns: [] };
  const tiles = {
    arnoldi: { ...ARNOLDI_SIG, sheet: ARNOLDI, inner: () => ({ apply: applyRec }) },
    hessenbergQR: { ...HESSQR_SIG, sheet: HESSQR, inner: () => ({ givens }) },
  };
  const env = own
    ? makeEnv({ P: p, program: { main: FLOW, arnoldi: ARNOLDI, hessenbergQR: HESSQR }, signatures: { arnoldi: ARNOLDI_SIG, hessenbergQR: HESSQR_SIG }, routines: { givens }, operators: { apply }, registers })
    : makeEnv({ P: p, routines: tiles, operators: { apply }, registers });
  return { st, env, sheet: own ? env.program : FLOW };
}

// Plain JS references: GMRES as the least-squares problem it solves, min ‖f − A u‖ over u in the span of
// f, Af, …, A^(k−1) f (an orthonormal basis by modified Gram–Schmidt, then the normal equations), and
// for k = n the solution of A u = f by elimination.
function solve(M, rhs) {
  const n = rhs.length, a = M.map((row, i) => [...row, rhs[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = c + 1; r < n; r++) { const m = a[r][c] / a[c][c]; for (let j = c; j <= n; j++) a[r][j] -= m * a[c][j]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = a[r][n]; for (let j = r + 1; j < n; j++) s -= a[r][j] * x[j]; x[r] = s / a[r][r]; }
  return x;
}
const mv = (A, x) => A.map((row) => row.reduce((s, v, j) => s + v * x[j], 0));
const dot = (x, y) => x.reduce((s, v, i) => s + v * y[i], 0);
function gmresRef(A, f, k) {
  const V = [];
  let v = f.slice();
  for (let j = 0; j < k; j++) {
    for (let pass = 0; pass < 2; pass++) for (const q of V) { const h = dot(q, v); v = v.map((x, i) => x - h * q[i]); }
    const nv = Math.sqrt(dot(v, v)); V.push(v.map((x) => x / nv)); v = mv(A, V[j]);
  }
  const AV = V.map((q) => mv(A, q));
  const G = AV.map((p) => AV.map((q) => dot(p, q))), rhs = AV.map((p) => dot(p, f));
  const c = solve(G, rhs);
  return f.map((_, i) => V.reduce((s, q, j) => s + c[j] * q[i], 0));
}
const n6 = 6;
const A6 = Array.from({ length: n6 }, (_, i) => Array.from({ length: n6 }, (_, j) => (i === j ? 4 : 0) + (((i * 3 + j * 5) % 7) - 3) / 7));
const f6 = Array.from({ length: n6 }, (_, i) => 1 + (i % 3) - i / 10);

test('§9: FLOW calls arnoldi and hessenbergQR (as tiles and as the player\'s own routines) and matches GMRES in plain JS', () => {
  for (const own of [false, true]) {
    for (const [A, f, k] of [[A6, f6, 4], [A6.slice(0, 5).map((r) => r.slice(0, 5)), f6.slice(0, 5), 5]]) {
      const p = 12, { st, env, sheet } = flow(A, f, k, p, { own });
      const run = new Run(execSheet(sheet, st, env), { state: st, env });
      assert.equal(run.finish(), 'done', String(run.fault && run.fault.message));
      const want = k === f.length ? solve(A, f) : gmresRef(A, f, k);
      const got = col(st.arrays.u);
      const scale = Math.max(...want.map(Math.abs));
      got.forEach((x, i) => assert.ok(Math.abs(x - want[i]) < 1e-8 * scale, `own ${own}, k ${k}: u[${i}] = ${x}, want ${want[i]}`));
      assert.equal(N(st.scal.m), k);
      assert.equal(run.calls.apply, k);
      // H is upper triangular after hessenbergQR, and G is orthogonal
      const H = vals(st.arrays.H), G = vals(st.arrays.G);
      for (let i = 1; i <= k; i++) for (let j = 0; j < i; j++) assert.ok(Math.abs(H[i][j]) < 1e-9, `H[${i}][${j}]`);
      for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++) assert.ok(Math.abs(G.reduce((s, row) => s + row[i] * row[j], 0) - (i === j ? 1 : 0)) < 1e-9);
      // no temporary is left in memory, and the memory is what FLOW declares
      assert.deepEqual(Object.keys(st.arrays).sort(), ['G', 'H', 'Q', 'f', 'u', 'y', 'z']);
    }
  }
});

test('§9: the shadow of every number FLOW computes is the same computation in float64', () => {
  const p = 4, k = 4, { st, env, sheet } = flow(A6, f6, k, p);
  assert.equal(new Run(execSheet(sheet, st, env), { state: st, env }).finish(), 'done');
  // FLOW replayed in float64 on the machine's inputs, operation for operation in the machine's order
  const A = A6.map((row) => row.map((v) => N(R(v, p)))), f = f6.map((v) => N(R(v, p))), n = f.length;
  const sum = (K, term) => { let acc = term(0); for (let q = 1; q < K; q++) acc += term(q); return acc; };
  const Q = Array.from({ length: n }, () => new Array(k).fill(0)), H = Array.from({ length: k + 1 }, () => new Array(k + 1).fill(0));
  let w = f.slice();
  const a = Math.sqrt(sum(n, (q) => f[q] * f[q]));
  let s = a;
  for (let j = 0; j < k; j++) {
    for (let q = 0; q < n; q++) Q[q][j] = w[q] / s;
    w = A.map((row) => sum(n, (q) => row[q] * Q[q][j]));
    for (let i = 0; i <= j; i++) H[i][j] = sum(n, (q) => Q[q][i] * w[q]);
    w = w.map((x, q) => x - sum(j + 1, (i) => Q[q][i] * H[i][j]));
    const d = Array.from({ length: j + 1 }, (_, i) => sum(n, (q) => Q[q][i] * w[q]));
    w = w.map((x, q) => x - sum(j + 1, (i) => Q[q][i] * d[i]));
    for (let i = 0; i <= j; i++) H[i][j] += d[i];
    s = Math.sqrt(sum(n, (q) => w[q] * w[q]));
    H[j + 1][j] = s;
  }
  const G = Array.from({ length: k + 1 }, (_, i) => Array.from({ length: k + 1 }, (_, j) => (i === j ? 1 : 0)));
  for (let j = 0; j < k; j++) {
    const x0 = H[j][j], y0 = H[j + 1][j], r = Math.sqrt(x0 * x0 + y0 * y0), c = x0 / r, sn = y0 / r;
    for (let q = 0; q <= k; q++) { const x = H[j][q], y = H[j + 1][q]; H[j][q] = c * x + sn * y; H[j + 1][q] = c * y - sn * x; }
    for (let q = 0; q <= k; q++) { const x = G[q][j], y = G[q][j + 1]; G[q][j] = c * x + sn * y; G[q][j + 1] = c * y - sn * x; }
  }
  let z = new Array(k + 1).fill(0);
  z[0] = Math.sqrt(sum(n, (q) => f[q] * f[q]));
  z = z.map((_, i) => sum(k + 1, (q) => G[q][i] * z[q]));
  const y = new Array(k + 1).fill(0);
  for (let j = k - 1; j >= 0; j--) y[j] = (z[j] - sum(k - j, (i) => H[j][j + 1 + i] * y[j + 1 + i])) / H[j][j];
  const u = new Array(n).fill(0);
  for (let j = 0; j < k; j++) for (let q = 0; q < n; q++) u[q] = u[q] + Q[q][j] * y[j];
  const shadow = (name) => st.arrays[name].d.map((row) => row.map((x) => x.s));
  assert.deepEqual(shadow('Q'), Q);
  assert.deepEqual(shadow('H'), H);
  assert.deepEqual(shadow('G'), G);
  assert.deepEqual(shadow('z').map((r) => r[0]), z);
  assert.deepEqual(shadow('y').map((r) => r[0]), y);
  assert.deepEqual(shadow('u').map((r) => r[0]), u);
  const drift = driftOf(st);
  assert.ok(drift.u.worst > 0 && drift.u.rel < 0.05, JSON.stringify(drift.u));
});

test('§9: arnoldi within a register limit of 11 (w is 6 numbers, d grows to 3); with 10 d cannot grow', () => {
  let { st, env, sheet } = flow(A6, f6, 3, 8, { own: true, registers: 11 });
  let run = new Run(execSheet(sheet, st, env), { state: st, env });
  assert.equal(run.finish(), 'done', run.fault && run.fault.message);
  ({ st, env, sheet } = flow(A6, f6, 3, 8, { own: true, registers: 10 }));
  run = new Run(execSheet(sheet, st, env), { state: st, env });
  assert.equal(run.finish(), 'fault');
  assert.equal(run.fault.kind, 'registers');
  assert.equal(run.fault.message, "In arnoldi, step 5 of the loop over the columns of Q, at column 3: not enough registers: d would grow to a column of 3, 1 more number, and this job's machine has 10 registers beyond its memory, all in use (a, s, w: 6, d: 2). Keep the numbers in the job's memory");
});

test('§9: with H one column wider than arnoldi fills, the last diagonal entry is 0 and the backward loop leaves it out', () => {
  const { st, env, sheet } = flow(A6, f6, 3, 8);
  const run = new Run(execSheet(sheet, st, env), { state: st, env });
  assert.equal(run.finish(), 'done');
  assert.equal(st.arrays.H.d[3][3].m, 0);
  assert.equal(st.arrays.y.d[3][0].m, 0);
  // the same loop with the last position kept divides by that 0
  const bad = FLOW.map((b, i) => (i === 1 ? { ...b, range: 'all' } : b));
  const again = flow(A6, f6, 3, 8);
  const r2 = new Run(execSheet(bad, again.st, again.env), { state: again.st, env: again.env });
  assert.equal(r2.finish(), 'fault');
  assert.match(r2.fault.message, /^Step 1 of the loop over the diagonal of H, at diagonal entry 4: division by zero: H.here is 0/);
});
