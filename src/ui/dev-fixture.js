// dev-fixture.js — a few stand-in jobs used only when src/jobs/index.js is
// missing or fails to load (or with ?fixture in the URL). Not the campaign.
import { ref } from '../engine/index.js';

export const chapters = [
  { id: 'ch0', number: 0, title: 'Orientation', machine: 'Mark I', precision: 3,
    intro: '<p>Fixture chapter. The real campaign lives in <code>src/jobs/</code>.</p>' },
  { id: 'ch1', number: 1, title: 'Triangles', machine: 'Mark I', precision: 3,
    intro: '<p>Fixture chapter 1.</p>' },
  { id: 'ch6', number: 6, title: 'Fields', machine: 'Mark IV', precision: 7,
    intro: '<p>Fixture field chapter.</p>' },
];

const V = (name, mode, shape = ['n'], extra = {}) => ({ name, kind: 'vector', shape, mode, ...extra });
const M = (name, mode, shape = ['n', 'n'], extra = {}) => ({ name, kind: 'matrix', shape, mode, ...extra });
const S = (name, mode, type = 'real') => ({ name, kind: 'scalar', mode, type });

const TOTAL = {
  id: 'fx-total', chapter: 0, order: 1, title: 'TOTAL', precision: 3, features: [], library: [], dims: ['n'],
  brief: '<p>Sum the entries of <b>x</b> into <b>s</b>.</p><p class="acc">Accepted when |s − Σx| ≤ 0.05·Σ|x|.</p>',
  hints: ['<p>A loop over i from 1 to n.</p>', '<p>Start s at zero.</p>'],
  routines: [{ name: 'total', params: [V('x', 'in'), S('s', 'out')], starter: '# s = ...\n' }],
  tests(rng) {
    const d = [{ name: 'by hand', dims: { n: 4 }, inputs: { x: [1, 2, 3, 4] } }];
    for (let k = 0; k < 3; k++) { const n = rng.int(3, 8); d.push({ name: `random ${k + 1}`, dims: { n }, inputs: { x: rng.vector(n, -9, 9) } }); }
    return d;
  },
  check(t, mem, info) {
    const x = info.loaded.x; const want = x.reduce((a, b) => a + b, 0); const scale = x.reduce((a, b) => a + Math.abs(b), 0);
    if (mem.s === undefined) return { ok: false, message: 's was never set' };
    return { quantity: Math.abs(mem.s - want) / scale, tolerance: 0.05, label: 'relative error' };
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 19, size: 3, error: 0.02 },
  solutions: { intended: { sources: { total: 's = 0\nfor i = 1 to n\n  s += x[i]\n' }, expect: 'pass' } },
};

const PRODUCT = {
  id: 'fx-product', chapter: 0, order: 2, title: 'PRODUCT', precision: 3, features: [], library: [], dims: ['n'],
  brief: '<p>Inner product of <b>x</b> and <b>y</b> into <b>s</b>.</p>',
  hints: ['<p>Like TOTAL, with a product inside.</p>'],
  routines: [{ name: 'dot', params: [V('x', 'in'), V('y', 'in'), S('s', 'out')] }],
  tests(rng) {
    const d = [];
    for (let k = 0; k < 4; k++) { const n = rng.int(3, 8); d.push({ name: `random ${k + 1}`, dims: { n }, inputs: { x: rng.vector(n, -9, 9), y: rng.vector(n, -9, 9) } }); }
    return d;
  },
  check(t, mem, info) {
    const want = ref.dot(info.loaded.x, info.loaded.y);
    const scale = info.loaded.x.reduce((a, v, i) => a + Math.abs(v * info.loaded.y[i]), 0);
    return { quantity: Math.abs((mem.s ?? NaN) - want) / scale, tolerance: 0.02, label: 'relative error' };
  },
  par: { cycles: 40, size: 3, error: 0.1 },
  solutions: { intended: { sources: { dot: 's = 0\nfor i = 1 to n\n  s += x[i] * y[i]\n' }, expect: 'pass' } },
};

function upper(rng, n) {
  const U = ref.zeros(n, n);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) U[i][j] = rng.uniform(-9, 9);
  for (let i = 0; i < n; i++) U[i][i] = 5 + rng.uniform(0, 5);
  return U;
}

const TRIANGLE = {
  id: 'fx-triangle', chapter: 1, order: 1, title: 'TRIANGLE', precision: 3, features: [], library: [], dims: ['n'],
  brief: '<p>Solve <b>Ux = b</b>, U upper triangular.</p><p class="acc">Accepted when the scaled residual is below 1e-2.</p>',
  hints: ['<p>The last equation has one unknown.</p>', '<p>Work upwards.</p>', '<p>Back substitution.</p>'],
  routines: [{ name: 'backsolve', params: [M('U', 'in'), V('b', 'in'), V('x', 'out')] }],
  tests(rng) {
    const d = [{ name: 'by hand', dims: { n: 3 }, inputs: { U: [[2, 1, 1], [0, 4, 2], [0, 0, 5]], b: [7, 14, 15] } }];
    for (let k = 0; k < 3; k++) { const n = rng.int(3, 6); d.push({ name: `random ${k + 1}`, dims: { n }, inputs: { U: upper(rng, n), b: rng.vector(n, -10, 10) } }); }
    d.push({ name: 'large', dims: { n: 40 }, inputs: { U: upper(rng, 40), b: rng.vector(40, -10, 10) } });
    return d;
  },
  check(t, mem, info) { return { quantity: ref.scaledResidual(info.loaded.U, mem.x, info.loaded.b), tolerance: 1e-2, label: 'scaled residual' }; },
  limits: { cyclesPerTest: 1e5 },
  par: { cycles: 4200, size: 5, error: 0.12 },
  solutions: { intended: { sources: { backsolve: 'for i = n downto 1\n  s = b[i]\n  for j = i+1 to n\n    s = s - U[i,j] * x[j]\n  x[i] = s / U[i,i]\n' }, expect: 'pass' } },
};

const ELIMINATE = {
  id: 'fx-eliminate', chapter: 1, order: 2, title: 'ELIMINATE', precision: 3, features: [], library: ['backsolve'], dims: ['n'],
  brief: '<p>Solve <b>Ax = b</b>. Your <code>backsolve</code> is in the library.</p>',
  hints: ['<p>Make A upper triangular, then call backsolve.</p>'],
  routines: [{ name: 'gauss', params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')] }],
  tests(rng) {
    const d = [{ name: 'zero pivot', dims: { n: 3 }, inputs: { A: [[0, 2, 1], [1, 1, 1], [2, 1, 3]], b: [3, 3, 6] } },
      { name: 'small pivot', dims: { n: 2 }, inputs: { A: [[1e-4, 1], [1, 1]], b: [1, 2] } }];
    for (let k = 0; k < 2; k++) {
      const n = rng.int(3, 12);
      const A = rng.matrix(n, n, -5, 5); for (let i = 0; i < n; i++) A[i][i] += 12;
      d.push({ name: `random ${k + 1}`, dims: { n }, inputs: { A, b: rng.vector(n, -5, 5) } });
    }
    return d;
  },
  check(t, mem, info) { return { quantity: ref.scaledResidual(info.loaded.A, mem.x, info.loaded.b), tolerance: 2e-2, label: 'scaled residual' }; },
  limits: { cyclesPerTest: 1e5 },
  par: { cycles: 900, size: 9, error: 0.3 },
  solutions: { intended: { sources: { gauss: 'for k = 1 to n-1\n  p = k\n  for i = k+1 to n\n    if abs(A[i,k]) > abs(A[p,k])\n      p = i\n  for j = 1 to n\n    swap A[k,j], A[p,j]\n  swap b[k], b[p]\n  for i = k+1 to n\n    m = A[i,k] / A[k,k]\n    for j = k to n\n      A[i,j] -= m * A[k,j]\n    b[i] -= m * b[k]\nbacksolve(A, b, x)\n' }, expect: 'pass' } },
};

// a field job with a native operator, to exercise the field view and heat map
const N = 16;
const RELAX = {
  id: 'fx-relax', chapter: 6, order: 1, title: 'RELAX', precision: 7, features: ['vector'], library: [], dims: ['n'],
  brief: '<p>Relax <b>u</b> towards the solution of the discrete Poisson problem on a 16×16 grid. <code>apply(x, y)</code> sets y = A·x and costs 5n cycles.</p>',
  hints: ['<p>Jacobi: u += (f − Au) / 4.</p>'],
  memory: [V('f', 'in', ['n']), V('u', 'inout', ['n'], { display: { field: [N, N] } }), V('r', 'scratch', ['n'], { display: { field: [N, N] } }), M('G', 'scratch', [64, 64])],
  routines: [{ name: 'relax', params: [V('f', 'in'), V('u', 'inout'), V('r', 'scratch')] }],
  natives: {
    apply: {
      params: [V('x', 'in'), V('y', 'out')],
      cost: (io) => 5 * io.dims.n,
      run(io) {
        const { x, y } = io.args;
        const at = (g, i, j, k) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : x[g](i * N + j + 1));
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
          const k = i * N + j + 1;
          const f = (g) => 4 * x[g](k) - at(g, i - 1, j) - at(g, i + 1, j) - at(g, i, j - 1) - at(g, i, j + 1);
          y.set(k, f('get'), f('shadow'));
        }
      },
    },
  },
  tests() {
    const f = Array.from({ length: N * N }, (_, k) => { const i = Math.floor(k / N), j = k % N; return Math.abs(i - 7.5) < 3 && Math.abs(j - 7.5) < 3 ? 1 : 0; });
    return [{ name: 'square source', dims: { n: N * N }, inputs: { f } }];
  },
  check(t, mem, info) {
    const u = mem.u; let r = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const g = (a, b) => (a < 0 || b < 0 || a >= N || b >= N ? 0 : u[a * N + b]);
      r = Math.max(r, Math.abs(info.loaded.f[i * N + j] - (4 * g(i, j) - g(i - 1, j) - g(i + 1, j) - g(i, j - 1) - g(i, j + 1))));
    }
    return { quantity: r, tolerance: 1e-2, label: 'max residual' };
  },
  limits: { cyclesPerTest: 5e7 },
  par: { cycles: 1e6, size: 4, error: 0.5 },
  solutions: { intended: { sources: { relax: 'for it = 1 to 400\n  apply(u, r)\n  r = f - r\n  u += r / 4.0\n' }, expect: 'pass' } },
};

// a 256x256 matrix, to keep the heat map honest
const BIG = {
  id: 'fx-big', chapter: 6, order: 2, title: 'BIG', precision: 4, features: ['vector'], library: [], dims: ['n'],
  brief: '<p>Scale every entry of A by 1.01, then subtract 0.5 from each.</p>',
  hints: [],
  routines: [{ name: 'big', params: [M('A', 'inout')] }],
  tests(rng) { return [{ name: '256 square', dims: { n: 256 }, inputs: { A: rng.matrix(256, 256, -1, 1) } }]; },
  check() { return { ok: true }; },
  limits: { cyclesPerTest: 1e7 },
  par: { cycles: 131072, size: 3, error: 0 },
  solutions: { intended: { sources: { big: 'for i = 1 to n\n  for j = 1 to n\n    A[i,j] = A[i,j] * 1.01 - 0.5\n' }, expect: 'pass' } },
};

export const jobs = [TOTAL, PRODUCT, TRIANGLE, ELIMINATE, RELAX, BIG];
