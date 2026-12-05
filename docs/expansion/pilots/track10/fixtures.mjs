// Ordered-touch fixtures for the Track 10 cost model, run on the real engine (old 1-based syntax).
// Each prints the ordered touches (array[cell] r|w HIT|MISS, cells 0-based) and the miss count.
// usage: node fixtures.mjs
import { pilot, job, mat, vec } from './harness.mjs';

const cfg = { W: 8, S: 32, M: 100 };
function cellName(d, name, k, shapes) {
  const sh = shapes[name];
  if (sh && sh.cols) return `${name}[${Math.floor(k / sh.cols)},${k % sh.cols}]`;
  return `${name}[${k}]`;
}
function run(title, { memory, routines, inputs, dims, src, driver, full = false, lib }) {
  const J = job({ id: 'fx', dims: Object.keys(dims), memory, routines, tests: () => [{ name: 'fx', dims, inputs }], driver, check: () => true });
  if (lib) J.library = lib;
  const shapes = Object.fromEntries(memory.filter((m) => m.kind === 'matrix').map((m) => [m.name, { cols: dims[m.shape[1]] ?? m.shape[1] }]));
  let d;
  try { d = pilot(J, src, cfg, { log: true }).decks[0]; } catch (e) { console.log(`\n## ${title}\n  COMPILE: ${e.message}`); return; }
  const log = d.log.map(([a, k, line, rw, hit]) => `${cellName(d, a, k, shapes)}@${line} ${rw} ${hit ? 'hit' : 'MISS'}`);
  console.log(`\n## ${title}\n  misses ${d.misses}${d.fault ? '   fault: ' + d.fault : ''}`);
  console.log('  ' + log.join(' · '));
  if (d.calls && d.calls.length) console.log('  calls: ' + JSON.stringify(d.calls));
}
const r = (name, params) => [{ name, params }];
const real = (n) => Array.from({ length: n }, (_, i) => i + 1);

// F1 a 2 x 9 matrix: A[0,8] and A[1,0] are in different lines
{ const memory = [mat('A', 'in', ['m', 'n'])];
  run('F1  s = A[0, 8] + A[1, 0]   (A is 2 by 9)', { memory, routines: r('f', memory), dims: { m: 2, n: 9 }, inputs: { A: [real(9), real(9)] }, src: { f: `s = A[1,9] + A[2,1]\n` } }); }
// F2 c[:] += A[0, :]
{ const memory = [mat('A', 'in', ['m', 'n']), vec('c', 'inout', ['n'])];
  run('F2  c[:] += A[0, :]   (A is 2 by 9, c has 9)', { memory, routines: r('f', memory), dims: { m: 2, n: 9 }, inputs: { A: [real(9), real(9)], c: real(9) }, src: { f: `c[1:n] += A[1,1:n]\n` }, full: true }); }
// F3 c[:] = A[0, 0]
{ const memory = [mat('A', 'in', ['m', 'n']), vec('c', 'out', ['n'])];
  run('F3  c[:] = A[0, 0]   (scalar right-hand side, broadcast)', { memory, routines: r('f', memory), dims: { m: 2, n: 9 }, inputs: { A: [real(9), real(9)] }, src: { f: `c[1:n] = A[1,1]\n` }, full: true }); }
// F4 c[:] += 1 on a cold 320-element c
{ const memory = [vec('c', 'inout', ['n'])];
  run('F4  c[:] += 1   (c has 320: 40 lines, store 32)', { memory, routines: r('f', memory), dims: { n: 320 }, inputs: { c: real(320) }, src: { f: `c[1:n] += 1\n` } }); }
// F5 element assignment, plain and compound, address first
{ const memory = [vec('x', 'inout', ['n']), vec('y', 'in', ['n']), vec('z', 'in', ['n']), vec('p', 'in', ['n'], 'int')];
  run('F5a x[p[0]] = y[0] + z[0]', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [0, 0, 0], y: [1, 2, 3], z: [4, 5, 6], p: [2, 1, 3] }, src: { f: `x[p[1]] = y[1] + z[1]\n` }, full: true });
  run('F5b x[p[0]] += y[0]', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [0, 0, 0], y: [1, 2, 3], z: [4, 5, 6], p: [2, 1, 3] }, src: { f: `x[p[1]] += y[1]\n` }, full: true }); }
// F6 vector statement: scalar operand once, vector operands whole in order, then writes
{ const memory = [vec('x', 'in', ['n']), vec('y', 'out', ['n']), vec('z', 'in', ['n']), mat('A', 'in', ['n', 'n'])];
  run('F6  y[:] = A[0, 0] * x[:] + z[:]   (n = 3)', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [1, 2, 3], z: [4, 5, 6], A: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] }, src: { f: `y[1:n] = A[1,1] * x[1:n] + z[1:n]\n` }, full: true }); }
// F7 dot reads all of u, then all of v
{ const memory = [vec('u', 'in', ['n']), vec('v', 'in', ['n'])];
  run('F7  s = dot(u, v)   (n = 3)', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { u: [1, 2, 3], v: [4, 5, 6] }, src: { f: `s = dot(u, v)\n` }, full: true }); }
// F8 swaps
{ const memory = [vec('x', 'inout', ['n']), mat('A', 'inout', ['n', 'n'])];
  const inputs = { x: [1, 2, 3], A: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] };
  run('F8a x[0], x[2] = x[2], x[0]', { memory, routines: r('f', memory), dims: { n: 3 }, inputs, src: { f: `swap x[1], x[3]\n` }, full: true });
  run('F8b A[0, :], A[2, :] = A[2, :], A[0, :]', { memory, routines: r('f', memory), dims: { n: 3 }, inputs, src: { f: `swap A[1,1:n], A[3,1:n]\n` }, full: true }); }
// F9 overlapping alias: right-hand side read whole first
{ const memory = [vec('v', 'inout', ['n'])];
  run('F9  v[1:] = v[:-1]   (n = 3)', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { v: [1, 2, 3] }, src: { f: `v[2:n] = v[1:n-1]\n` }, full: true }); }
// F10 short-circuit
{ const memory = [vec('x', 'in', ['n'])];
  run('F10 i = n; if i < n and x[i] > 0: s = 1', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [1, 2, 3] }, src: { f: `i = n+1\ns = 0\nif i <= n and x[i] > 0\n  s = 1\n` }, full: true }); }
// F11 a view argument reads only what its bounds read; the callee's touches fall in the caller's lines
{ const memory = [mat('B', 'in', ['n', 'n']), vec('perm', 'in', ['n'], 'int')];
  const gparams = [mat('X', 'in', ['n', 'k'])];
  run('F11 g(B[:, perm[0]:3]); g does nothing   (B is 3 by 12)', { memory, routines: [{ name: 'f', params: memory, callables: ['g'] }, { name: 'g', params: [mat('X', 'in', ['n', 'k'])] }], dims: { n: 3 }, inputs: { B: [real(3), real(3), real(3)], perm: [2, 1, 3] }, src: { f: `g(B[1:n, perm[1]:3])\n`, g: `s = 0\n` }, full: true });
  run('F12 g(B[:, 1:3]); g reads X[0, 0]', { memory, routines: [{ name: 'f', params: memory, callables: ['g'] }, { name: 'g', params: gparams }], dims: { n: 3 }, inputs: { B: [real(3), real(3), real(3)], perm: [2, 1, 3] }, src: { f: `g(B[1:n, 2:3])\n`, g: `s = X[1,1]\n` }, full: true }); }
// F13 a 40-row column walk evicts its own first lines; walking it again misses every line
{ const memory = [mat('A', 'in', ['m', 'n'])];
  run('F13 two walks down column 0   (A is 40 by 8)', { memory, routines: r('f', memory), dims: { m: 40, n: 8 }, inputs: { A: Array.from({ length: 40 }, () => real(8)) }, src: { f: `s = 0\nfor t = 1 to 2\n  for i = 1 to m\n    s += A[i,1]\n` } }); }
// F14 driver load evicts only the loaded array
{ const memory = [vec('x', 'in', ['n']), vec('y', 'in', ['n'])];
  run('F14 call f; ctx.load(x); call f   (f: s = x[0] + y[0])', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [1, 2, 3], y: [4, 5, 6] }, src: { f: `s = x[1] + y[1]\n` },
    driver: function* (ctx) { yield* ctx.call('f'); ctx.load('x', [7, 8, 9]); yield* ctx.call('f'); return {}; }, full: true }); }
// F15 faults: where validation happens
{ const memory = [vec('x', 'inout', ['n']), vec('y', 'in', ['n'])];
  run('F15a x[n] = y[0]   (target out of range)', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [0, 0, 0], y: [1, 2, 3] }, src: { f: `x[n+1] = y[1]\n` }, full: true });
  run('F15b x[0] = y[n]   (right-hand side out of range)', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [0, 0, 0], y: [1, 2, 3] }, src: { f: `x[1] = y[n+1]\n` }, full: true });
  run('F15c x[:] = y[0:n+1]   (slice out of range)', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [0, 0, 0], y: [1, 2, 3] }, src: { f: `x[1:n] = y[1:n+1]\n` }, full: true });
  run('F15d x[:] = y[:] / y[1]   (y[1] is 0)', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [0, 0, 0], y: [1, 0, 3] }, src: { f: `x[1:n] = y[1:n] / y[2]\n` }, full: true });
  run('F15e x[:] = y[:] + z, where the first touch hits a fault later in the statement: x[0] = y[0] / (y[1] - y[1])', { memory, routines: r('f', memory), dims: { n: 3 }, inputs: { x: [0, 0, 0], y: [1, 2, 3] }, src: { f: `x[1] = y[1] / (y[2] - y[2])\n` }, full: true }); }
{ // masked: a stored lower triangle reached through an unmasked parameter
  const memory = [{ ...mat('L', 'inout', ['n', 'n']), mask: 'lower' }, vec('y', 'inout', ['n'])];
  const params = [mat('L', 'inout', ['n', 'n']), vec('y', 'inout', ['n'])];
  const inputs = { L: [[1, 0, 0], [2, 3, 0], [4, 5, 6]], y: [1, 2, 3] };
  run('F16a y[:] = L[0, :]   (L lower triangle; L[0,1] is masked)', { memory, routines: r('f', params), dims: { n: 3 }, inputs, src: { f: `y[1:n] = L[1,1:n]\n` }, full: true });
  run('F16b L[0, :] = y[:]', { memory, routines: r('f', params), dims: { n: 3 }, inputs, src: { f: `L[1,1:n] = y[1:n]\n` }, full: true });
  run('F16c s = L[2, 0]   (masked rows keep their slots: L[2,0] is line 2 of L)', { memory, routines: r('f', params), dims: { n: 3 }, inputs, src: { f: `s = L[3,1]\n` }, full: true }); }

// ---- round 3 additions (review round 3, findings 1-3)
{ // the same masked matrix through a parameter that is itself declared lower-triangular
  const memory = [{ ...mat('L', 'inout', ['n', 'n']), mask: 'lower' }, vec('y', 'inout', ['n']), vec('p', 'in', ['n'], 'int')];
  const mparams = [{ ...mat('L', 'inout', ['n', 'n']), mask: 'lower' }, vec('y', 'inout', ['n']), vec('p', 'in', ['n'], 'int')];
  const uparams = [mat('L', 'inout', ['n', 'n']), vec('y', 'inout', ['n']), vec('p', 'in', ['n'], 'int')];
  const inputs = { L: [[1, 0, 0], [2, 3, 0], [4, 5, 6]], y: [1, 2, 3], p: [1, 2, 3] };
  run('F17a y[:] = L[0, :]   (parameter declared lower-triangular)', { memory, routines: r('f', mparams), dims: { n: 3 }, inputs, src: { f: `y[1:n] = L[1,1:n]\n` } });
  run('F17b L[0, :] = y[:]   (parameter declared lower-triangular)', { memory, routines: r('f', mparams), dims: { n: 3 }, inputs, src: { f: `L[1,1:n] = y[1:n]\n` } });
  run('F17c L[0, :] += y[:]   (unmasked parameter)', { memory, routines: r('f', uparams), dims: { n: 3 }, inputs, src: { f: `L[1,1:n] += y[1:n]\n` } });
  run('F17d s = L[9, p[0]]   (row out of range; column index reads p first)', { memory, routines: r('f', uparams), dims: { n: 3 }, inputs, src: { f: `s = L[10,p[1]]\n` } });
  run('F17e y[:] = L[9, p[0]:3]   (row out of range; the slice is rejected before its bound is read)', { memory, routines: r('f', uparams), dims: { n: 3 }, inputs, src: { f: `y[1:n] = L[10,p[1]:3]\n` } });
}
{ // shape mismatches
  const memory = [vec('x', 'inout', ['n']), vec('y', 'inout', ['n'])];
  const inputs = { x: [1, 2, 3], y: [4, 5, 6] };
  run('F18a x[:2] += y[:3]', { memory, routines: r('f', memory), dims: { n: 3 }, inputs, src: { f: `x[1:2] += y[1:3]\n` } });
  run('F18b x[:2], y[:3] = y[:3], x[:2]', { memory, routines: r('f', memory), dims: { n: 3 }, inputs, src: { f: `swap x[1:2], y[1:3]\n` } });
  run('F18c s = dot(x[:2], y[:3])', { memory, routines: r('f', memory), dims: { n: 3 }, inputs, src: { f: `s = dot(x[1:2], y[1:3])\n` } });
  run('F18d x[:] = y[:] + x[0:4]   (a later operand out of range: earlier reads stand)', { memory, routines: r('f', memory), dims: { n: 3 }, inputs, src: { f: `x[1:n] = y[1:n] + x[1:n+1]\n` } });
}
{ // LRU, not FIFO: 32 lines, then a hit on line 0, then a new line must evict line 1, not line 0
  const memory = [vec('v', 'in', ['n'])];
  const src = 'for i = 0 to 31\n  s = v[8*i+1]\ns = v[1]\ns = v[257]\ns = v[1]\ns = v[9]\n';
  run('F19 read v[8i] for i = 0..31, then v[0], v[256], v[0], v[8]   (v has 264: 33 lines)', { memory, routines: r('f', memory), dims: { n: 264 }, inputs: { v: Array.from({ length: 264 }, (_, i) => i) }, src: { f: src } });
}
