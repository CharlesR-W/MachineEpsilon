// Checks the frames prototype without a browser: every job's reference program passes its tests,
// and a set of small language cases behave as specified.   node docs/frames/frames-check.mjs
import * as fp from '../../src/engine/fp.js';
import { JOBS, judge, loadDeck, decksOf, envFor } from '../../src/frames/jobs.js';
import { runSheet, parseOrder, loopInfo } from '../../src/frames/lang.js';

let bad = 0;
const ok = (cond, label, extra = '') => { if (!cond) bad++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}${extra ? ' · ' + extra : ''}`); };

for (const job of JOBS) {
  const v = judge(job, job.reference);
  const fail = v.decks.find((d) => !d.ok);
  ok(v.ok, `${job.no} ${job.title}: reference passes ${v.decks.length} tests`, v.ok ? `time ${v.time}, size ${v.size}, error ${v.error.toFixed(2)}` : `${fail.name}: ${fail.fault ? fail.fault.message : 'off by ' + fail.value}`);
}

// ---- language cases on hand-made arrays ----
const P = 4;
const arr = (name, kind, dims, rows) => ({ name, kind, r: rows.length, c: kind === 'vec' ? 1 : rows[0].length, dims, mask: null, d: rows.map((row) => (kind === 'vec' ? [fp.fromValue(row, P)] : row.map((x) => fp.fromValue(x, P)))) });
const state = (...arrays) => ({ arrays: Object.fromEntries(arrays.map((a) => [a.name, a])), scal: {}, marks: {} });
const num = (st, a, i, j = 0) => fp.toNumber(st.arrays[a].d[i][j]);
const run = (sheet, st, env = {}) => runSheet(sheet, st, { P, ...env });
const L = (of, how, orders, dir = 'fwd', range = 'all') => ({ kind: 'loop', of, how, dir, range, orders });
const O = (...orders) => ({ kind: 'once', orders });

{ // REFINE needs its supplied residual even when called from a later job.
  const job = JOBS.find(j => j.id === 'refine');
  const deck = decksOf(job).find(d => d.name === 'sensitive, 2 by 2');
  const env = envFor({ id: 'later', P: job.P });
  const r = run([O('refine(A, b, x, F, r, d)')], loadDeck(job, deck), env);
  ok(!env.routines.residual && !r.error && job.measure(deck, r.state) <= job.tol,
    'an earned tile can still call its own supplied helper', r.error?.message);
}
{ // a loop over the columns of a tall matrix: classical Gram–Schmidt, twice
  const A = [[1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const st = state(arr('Q', 'mat', ['m', 'n'], A), arr('w', 'vec', ['m'], [0, 0, 0, 0]));
  const r = run([L('Q', 'cols', ['w = Q.here', "w -= Q.left * (Q.left' * w)", "w -= Q.left * (Q.left' * w)", "s = sqrt(w' * w)", 'Q.here = w / s'])], st);
  let worst = 0;
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { let d = 0; for (let i = 0; i < 4; i++) d += num(st, 'Q', i, a) * num(st, 'Q', i, b); worst = Math.max(worst, Math.abs(d - (a === b ? 1 : 0))); }
  ok(!r.error && worst < 5e-3, 'column loop: Gram–Schmidt gives orthonormal columns', r.error ? r.error.message : `worst ${worst.toExponential(1)}`);
  ok(loopInfo(L('Q', 'cols', []), st.arrays).modes.w === null, 'a column loop leaves a column of the other dimension whole');
  const e = run([L('Q', 'cols', ['w.here = 1'])], state(arr('Q', 'mat', ['m', 'n'], A), arr('w', 'vec', ['m'], [0, 0, 0, 0])));
  ok(e.error && /does not cut w/.test(e.error.message), 'a part of an uncut array is an error in words', e.error && e.error.message);
}
{ // a diagonal loop on a 4 × 2 matrix, joined parts, first( )
  const st = state(arr('A', 'mat', ['m', 'n'], [[1, 2], [3, 4], [5, 6], [7, 8]]), arr('v', 'vec', ['m'], [0, 0, 0, 0]), arr('g', 'vec', ['n'], [0, 0]));
  const r = run([L('A', 'diag', ['v.hereDown = A.hereDown', 'g.here = first(A.below)', 'A.rightDown = A.rightDown * 2'])], st);
  // position 1 doubles column 2 (to 4, 8, 12, 16) before position 2 reads it
  ok(!r.error && num(st, 'v', 0) === 1 && num(st, 'v', 1) === 8 && num(st, 'v', 3) === 16 && num(st, 'g', 0) === 3 && num(st, 'g', 1) === 12 && num(st, 'A', 0, 1) === 4 && num(st, 'A', 3, 1) === 16 && num(st, 'A', 3, 0) === 7,
    'diagonal loop on a 4 × 2 matrix: hereDown, rightDown, first( )', r.error ? r.error.message : '');
}
{ // rotations with here / next, all but the last position
  const st = state(arr('H', 'mat', ['n', 'n'], [[3, 1, 2], [4, 2, 1], [0, 5, 3]]), arr('Q', 'mat', ['n', 'n'], [[0, 0, 0], [0, 0, 0], [0, 0, 0]]));
  const r = run([O('Q = identity'), L('H', 'diag', ['a = H.here', 'b = first(H.below)', 'r = sqrt(a * a + b * b)', 'c = a / r', 's = b / r', 'rotaterows(H, here, next, c, s)', 'rotatecols(Q, here, next, c, s)'], 'fwd', 'butLast')], st);
  const low = Math.max(Math.abs(num(st, 'H', 1, 0)), Math.abs(num(st, 'H', 2, 1)));
  let worst = 0; // Q·R = the original H
  const H0 = [[3, 1, 2], [4, 2, 1], [0, 5, 3]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let d = 0; for (let q = 0; q < 3; q++) d += num(st, 'Q', i, q) * num(st, 'H', q, j); worst = Math.max(worst, Math.abs(d - H0[i][j])); }
  ok(!r.error && low < 1e-3 && worst < 2e-2, 'rotaterows / rotatecols with here, next: Q·R = H and R is upper triangular', r.error ? r.error.message : `below diagonal ${low}, worst ${worst}`);
  ok(r.stops.filter((s) => s.b === 1 && s.o === -1).length === 2, 'all but the last position: two positions on a 3 × 3 matrix');
}
{ // sign follows the game's convention, including when a reflector starts at zero.
  const st = state(arr('v', 'vec', ['n'], [-3, 0, 4]));
  const r = run([O('v = sign(v)')], st);
  ok(!r.error && r.cost === 0 && num(st, 'v', 0) === -1 && num(st, 'v', 1) === 1 && num(st, 'v', 2) === 1,
    'sign(0) is +1 and sign costs no cycles', r.error?.message);
}
{ // repeat and stop if
  const st = state(arr('x', 'vec', ['n'], [1]));
  const r = run([O('t = 1'), { kind: 'repeat', times: 50, orders: ['t = t / 2', 'stop if t <= 0.1'] }, O('u = t')], st);
  ok(!r.error && fp.toNumber(st.scal.u) === 0.0625, 'repeat with stop if ends the repeat and goes on', r.error ? r.error.message : String(fp.toNumber(st.scal.t)));
}
{ // programs with number results, called on parts
  const norm = { params: [{ name: 'v', kind: 'vec', role: 'in', dims: ['n'] }, { name: 's', kind: 'num', role: 'out' }], sheet: [O("s = sqrt(v' * v)")] };
  const two = { params: [{ name: 'a', kind: 'num', role: 'in' }, { name: 'p', kind: 'num', role: 'out' }, { name: 'q', kind: 'num', role: 'out' }], sheet: [O('p = a + 1', 'q = a * 2')] };
  const st = state(arr('A', 'mat', ['n', 'n'], [[3, 0], [4, 5]]));
  const r = run([L('A', 'diag', ['t = norm(A.hereDown)', 'A.here = t']), O('u, w = two(3)')], st, { routines: { norm, two } });
  ok(!r.error && num(st, 'A', 0, 0) === 5 && num(st, 'A', 1, 1) === 5 && fp.toNumber(st.scal.u) === 4 && fp.toNumber(st.scal.w) === 6, 'a program gives a number from a part; two results', r.error ? r.error.message : '');
  const e = run([O('u = two(3)')], state(arr('A', 'mat', ['n', 'n'], [[1]])), { routines: { norm, two } });
  ok(e.error && /gives 2 numbers/.test(e.error.message), 'two results stored in one name is an error in words', e.error && e.error.message);
}
{ // a product that is not yet earned
  const st = state(arr('x', 'vec', ['n'], [1, 2]), arr('y', 'vec', ['n'], [3, 4]));
  const e = run([O("s = x' * y")], st, { products: [] });
  ok(e.error && /not a sign of this job yet/.test(e.error.message), 'an unearned product is refused in words', e.error && e.error.message);
}
{ // what a program only reads is not changed by it; a triangle's unstored entries cannot be handed over
  const zap = { params: [{ name: 'v', kind: 'vec', role: 'in', dims: ['n'] }, { name: 's', kind: 'num', role: 'out' }], sheet: [O("s = v' * v", 'v = 0')] };
  const st = state(arr('x', 'vec', ['n'], [3, 4]));
  const r = run([O('t = zap(x)')], st, { routines: { zap } });
  ok(!r.error && fp.toNumber(st.scal.t) === 25 && num(st, 'x', 0) === 3 && num(st, 'x', 1) === 4, 'a program cannot change what it only reads', r.error ? r.error.message : '');
  const R = arr('R', 'mat', ['n', 'n'], [[1, 2], [0, 3]]); R.mask = 'upper';
  const e = run([L('R', 'diag', ['t = zap(R.hereDown)'])], state(R), { routines: { zap } });
  ok(e.error && /stores nothing below/.test(e.error.message), 'unstored entries cannot be handed to a program', e.error && e.error.message);
}
for (const bad1 of ['x.here =', 'stop s < 1', 'a, b += f(1)', 'first(1) = 2']) { let err = null; try { parseOrder(bad1); } catch (e) { err = e; } ok(!!err, `"${bad1}" does not parse`, err && err.message); }

console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
