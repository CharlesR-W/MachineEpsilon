// dev-fixture.js — a small stand-in campaign, loaded only with ?fixture in the URL or when
// src/jobs/index.js fails to load. It exists to exercise the UI: structured cards, a full notes
// block (steps, tips, syntax), unlocks by job id, plain-HTML briefs, a field job and a large
// array. Job ids match the campaign's where the unlock schedule (unlocks.js) names them.
// Every job is open from the start.
import { ref } from '../engine/index.js';
import { card } from '../jobs/card.js';

export const chapters = [
  { id: 'ch0', number: 0, title: 'Orientation', machine: 'Mark I', precision: 3,
    intro: '<p>Test chapter. The campaign is in <code>src/jobs/</code>.</p>' },
  { id: 'ch1', number: 1, title: 'Triangles', machine: 'Mark I', precision: 3,
    intro: '<p>Test chapter 1: triangular systems and elimination.</p>' },
  { id: 'ch6', number: 6, title: 'Fields', machine: 'Mark IV', precision: 7,
    intro: '<p>Test chapter 6: a field job and a large array.</p>' },
];

const V = (name, mode, shape = ['n'], extra = {}) => ({ name, kind: 'vector', shape, mode, ...extra });
const M = (name, mode, shape = ['n', 'n'], extra = {}) => ({ name, kind: 'matrix', shape, mode, ...extra });
const S = (name, mode, type = 'real') => ({ name, kind: 'scalar', mode, type });

const ADD = {
  id: 'add', chapter: 0, order: 0, title: 'ADD', precision: 3, features: [], library: [], dims: [],
  brief: card({
    ret: '<code>c</code> = a + b.',
    given: '<code>a</code> and <code>b</code>, two numbers.',
    accept: '|c &minus; (a + b)| &le; 0.01 &times; (|a| + |b|).',
    acceptPlain: '<code>c</code> must be within 1 % of the exact sum.',
    from: 'Stores Department',
    body: '<p>Two figures to add, please.</p>',
    acceptedNote: 'The exact sum has four digits. EPSILON kept three.',
    reference: { 'two prices': { c: '3.755' } },
  }),
  hints: [],
  notes: {
    syntax: [{ id: 'assign', manual: 'names', html: 'A statement gives a variable a value. Return the sum to store it in memory.', code: 'c = a + b\nreturn c' }],
    steps: [
      { html: 'Type <code>c = a + b</code>, then <code>return c</code> on the next line.', point: 'editor', done: { on: 'edit', source: 'c\\s*=\\s*a\\s*\\+\\s*b\\s+return\\s+c\\b' } },
      { html: 'Press RUN.', point: 'run', done: { on: 'checked', accepted: true } },
      { html: 'Memory shows <code>c</code> = {c}. The exact sum is 3.755; EPSILON keeps 3 significant digits.', done: { on: 'next' }, button: { label: 'Next job', goto: 'next-job' } },
    ],
    tips: [{ id: 'wrong-sum', on: 'checked', accepted: false, html: 'The result is not a + b. Check the statement.' }],
  },
  routines: [{ name: 'add', params: [S('a', 'in'), S('b', 'in'), S('c', 'out')], starter: '' }],
  tests() { return [{ name: 'two prices', dims: {}, inputs: { a: 1.25, b: 2.505 } }, { name: 'a debit', dims: {}, inputs: { a: 40.5, b: -3.25 } }]; },
  check(t, mem, info) {
    const { a, b } = info.loaded;
    if (mem.c === undefined) return { ok: false, message: 'c was never set' };
    return { quantity: Math.abs(mem.c - (a + b)) / (Math.abs(a) + Math.abs(b)), tolerance: 0.01, label: 'relative error' };
  },
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 2, size: 1, error: 0.2 },
  solutions: { intended: { sources: { add: 'c = a + b\nreturn c\n' }, expect: 'pass' } },
};

const TOTAL = {
  id: 'total', chapter: 0, order: 1, title: 'TOTAL', precision: 3, features: [], library: [], dims: ['n'],
  brief: card({
    ret: '<code>s</code> = x[0] + x[1] + &hellip; + x[n - 1].',
    given: '<code>x</code>, a column of <code>n</code> numbers.',
    accept: '|s &minus; exact sum| &le; 0.05 &times; (|x[0]| + &hellip; + |x[n - 1]|).',
    acceptPlain: '<code>s</code> must be within 5 % of the exact sum, measured against the sum of the sizes of the numbers.',
    from: 'Stores Department, monthly returns',
    body: '<p>Please add up the column on the attached card.</p>',
  }),
  hints: ['<p>Set <code>s</code> to 0, then add the numbers to it one at a time with a <code>for</code> loop.</p>', '<p><code>for i in range(n):</code>, then an indented line <code>s = s + x[i]</code>. After the loop, write <code>return s</code>.</p>'],
  notes: {
    syntax: [{ id: 'for', manual: 'control', html: 'A <code>for</code> loop repeats the indented lines under it.', code: 's = 0\nfor i in range(n):\n  s = s + x[i]\nreturn s' }],
    steps: [],
    tips: [{ id: 'unset-s', on: 'fault', kind: 'unassigned', html: '<code>s</code> has no value until you assign one. Set it to 0 before the loop.' }],
  },
  routines: [{ name: 'total', params: [V('x', 'in'), S('s', 'out')], starter: '# s = x[0] + x[1] + ... + x[n - 1]\n' }],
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
  solutions: { intended: { sources: { total: 's = 0\nfor i in range(n):\n  s += x[i]\nreturn s\n' }, expect: 'pass' } },
};

// the worked example of INTERFACES.md §6
const PRODUCT = {
  id: 'product', chapter: 0, order: 2, title: 'PRODUCT', precision: 3, features: [], library: [], dims: ['n'],
  brief: card({
    ret: '<code>s</code> = x[0]&middot;y[0] + x[1]&middot;y[1] + &hellip; + x[n - 1]&middot;y[n - 1].',
    given: '<code>x</code> and <code>y</code>, two vectors of <code>n</code> numbers each.',
    accept: '|s &minus; exact value| &le; 0.02 &times; (|x[0]&middot;y[0]| + &hellip; + |x[n - 1]&middot;y[n - 1]|).',
    acceptPlain: '<code>s</code> must be within 2 % of the exact value, measured against the sum of the sizes of the products.',
    from: 'Stores Department, valuation',
    body: '<p>Two columns: quantities held, and the price of each item. We need the value of the stock.</p>',
    acceptedNote: 'Later jobs can call this as <code>s = inner(x, y)</code>.',
    reference: { 'three items': { s: '8.634' } },
  }),
  hints: ['<p>Like TOTAL, with a product inside the loop.</p>'],
  notes: {
    syntax: [{ id: 'compound-assign', manual: 'names',
      html: '<code>+=</code>, <code>-=</code>, <code>*=</code> and <code>/=</code> are shorthand: <code>t += a</code> means <code>t = t + a</code>.',
      code: 't += 2 * x[i]        # the same as  t = t + 2 * x[i]' }],
    steps: [
      { html: 'Write the routine, then press STEP instead of RUN.', point: 'step', done: { on: 'step', source: '\\S' } },
      { html: 'Keep pressing STEP and watch the tape. Each multiplication and addition shows its exact result, then the 3-digit number stored.', point: 'tape', done: { on: 'step', rounded: true } },
      { html: 'Press RUN to finish this deck and check the others.', point: 'run', done: { on: 'checked', accepted: true } },
    ],
    tips: [{ id: 'unset-s', on: 'fault', kind: 'unassigned', html: '<code>s</code> has no value until you assign one. Set it to 0 before the loop.' }],
  },
  routines: [{ name: 'inner', params: [V('x', 'in'), V('y', 'in'), S('s', 'out')], starter: '' }],
  tests(rng) {
    const d = [{ name: 'three items', dims: { n: 3 }, inputs: { x: [2.5, 1.2, 3], y: [1.11, 4.05, 0.333] } }];
    for (let k = 0; k < 3; k++) { const n = rng.int(3, 8); d.push({ name: `random ${k + 1}`, dims: { n }, inputs: { x: rng.vector(n, -9, 9), y: rng.vector(n, -9, 9) } }); }
    return d;
  },
  check(t, mem, info) {
    const want = ref.dot(info.loaded.x, info.loaded.y);
    const scale = info.loaded.x.reduce((a, v, i) => a + Math.abs(v * info.loaded.y[i]), 0);
    if (mem.s === undefined) return { ok: false, message: 's was never set' };
    return { quantity: Math.abs(mem.s - want) / scale, tolerance: 0.02, label: 'relative error' };
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 40, size: 3, error: 0.1 },
  solutions: { intended: { sources: { inner: 's = 0\nfor i in range(n):\n  s += x[i] * y[i]\nreturn s\n' }, expect: 'pass' } },
};

const TABLE = {
  id: 'table', chapter: 0, order: 3, title: 'TABLE', precision: 3, features: [], library: [], dims: ['n'],
  brief: card({
    ret: '<code>y[i]</code> = 1.1 &times; x[i] for every i.',
    given: '<code>x</code>, a column of <code>n</code> prices.',
    accept: 'Every |y[i] &minus; 1.1 &times; x[i]| &le; 0.01 &times; |x[i]|.',
    acceptPlain: 'Every <code>y[i]</code> must be within 1 % of the exact value.',
    from: 'Accounts', body: '<p>Add ten per cent to each price.</p>',
  }),
  hints: ['<p>A loop over i, with one assignment to <code>y[i]</code>.</p>'],
  routines: [{ name: 'table', params: [V('x', 'in'), V('y', 'out')], starter: '' }],
  tests(rng) { return [{ name: 'four prices', dims: { n: 4 }, inputs: { x: [1, 2.5, 10, 99.5] } }, { name: 'random', dims: { n: 9 }, inputs: { x: rng.vector(9, 1, 90) } }]; },
  check(t, mem, info) {
    const x = info.loaded.x; let q = 0;
    for (let i = 0; i < x.length; i++) q = Math.max(q, Math.abs((mem.y[i] ?? NaN) - 1.1 * x[i]) / Math.abs(x[i]));
    return { quantity: Number.isNaN(q) ? Infinity : q, tolerance: 0.01, label: 'worst relative error' };
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 30, size: 2, error: 0.4 },
  solutions: { intended: { sources: { table: 'for i in range(n):\n  y[i] = 1.1 * x[i]\n' }, expect: 'pass' } },
};

const SMALLDIFF = {
  id: 'small-difference', chapter: 0, order: 4, title: 'SMALL DIFFERENCE', precision: 3, features: [], library: [], dims: [],
  brief: card({
    ret: '<code>e</code> = &radic;(x&sup2; + 1) &minus; x.',
    given: '<code>x</code>, a positive number.',
    accept: '|e &minus; exact value| &le; 0.03 &times; |exact value|.',
    from: 'Survey Office', body: '<p>The excess of the hypotenuse over the long side.</p>',
  }),
  hints: ['<p>Subtracting two nearly equal numbers loses digits. Multiply and divide by &radic;(x&sup2; + 1) + x.</p>'],
  routines: [{ name: 'excess', params: [S('x', 'in'), S('e', 'out')], starter: 'e = sqrt(x * x + 1) - x\nreturn e\n' }],
  tests() { return [{ name: 'x = 2', dims: {}, inputs: { x: 2 } }, { name: 'x = 40', dims: {}, inputs: { x: 40 } }]; },
  check(t, mem, info) {
    const x = info.loaded.x, want = 1 / (Math.sqrt(x * x + 1) + x);
    if (mem.e === undefined) return { ok: false, message: 'e was never set' };
    return { quantity: Math.abs(mem.e - want) / want, tolerance: 0.03, label: 'relative error' };
  },
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 15, size: 1, error: 0.3 },
  solutions: { intended: { sources: { excess: 'e = 1 / (sqrt(x * x + 1) + x)\nreturn e\n' }, expect: 'pass' } },
};

function upper(rng, n) {
  const U = ref.zeros(n, n);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) U[i][j] = rng.uniform(-9, 9);
  for (let i = 0; i < n; i++) U[i][i] = 5 + rng.uniform(0, 5);
  return U;
}

const TRIANGLE = {
  id: 'triangle', chapter: 1, order: 1, title: 'TRIANGLE', precision: 3, features: [], library: [], dims: ['n'],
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
  solutions: { intended: { sources: { backsolve: 'for i in range(n - 1, -1, -1):\n  s = b[i]\n  for j in range(i + 1, n):\n    s = s - U[i,j] * x[j]\n  x[i] = s / U[i,i]\n' }, expect: 'pass' } },
};

const ELIMINATE = {
  id: 'eliminate', chapter: 1, order: 3, title: 'ELIMINATE', precision: 3, features: [], library: ['backsolve'], dims: ['n'],
  brief: card({
    ret: '<code>x</code> with A&middot;x = b.',
    given: '<code>A</code>, <code>n</code> by <code>n</code>, and <code>b</code>, a column of <code>n</code> numbers.',
    accept: 'The scaled residual is at most 0.02.',
    from: 'Structures Office', body: '<p>A set of equations to solve.</p>',
  }),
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
  solutions: { intended: { sources: { gauss: 'for k in range(n - 1):\n  p = k\n  for i in range(k + 1, n):\n    if abs(A[i,k]) > abs(A[p,k]):\n      p = i\n  for j in range(n):\n    A[k,j], A[p,j] = A[p,j], A[k,j]\n  b[k], b[p] = b[p], b[k]\n  for i in range(k + 1, n):\n    m = A[i,k] / A[k,k]\n    for j in range(k, n):\n      A[i,j] -= m * A[k,j]\n    b[i] -= m * b[k]\nbacksolve(A, b, x)\n' }, expect: 'pass' } },
};

// a field job with a native operator, to exercise the field view and heat map
const N = 16;
const RELAX = {
  id: 'relax', chapter: 6, order: 1, title: 'RELAX', precision: 7, features: ['vector'], library: [], dims: ['n'],
  brief: card({
    ret: '<code>u</code> with A&middot;u = f on a 16 &times; 16 grid, to a residual of 0.01.',
    given: '<code>f</code>, the source. <code>apply(x, y)</code> sets y = A&middot;x.',
    accept: 'Every |f &minus; A&middot;u| &le; 0.01.',
    budget: 'At most 50 000 000 cycles a deck.',
    from: 'Heat Laboratory', body: '<p>A plate with a square source in the middle.</p>',
  }),
  hints: ['<p>Jacobi: u += (f − Au) / 4.</p>'],
  memory: [V('f', 'in', ['n']), V('u', 'inout', ['n'], { display: { field: [N, N] } }), V('r', 'scratch', ['n'], { display: { field: [N, N] } }), M('G', 'scratch', [64, 64])],
  routines: [{ name: 'relax', params: [V('f', 'in'), V('u', 'inout'), V('r', 'scratch')] }],
  natives: {
    apply: {
      params: [V('x', 'in'), V('y', 'out')],
      cost: (io) => 5 * io.dims.n,
      run(io) {
        const { x, y } = io.args;
        const at = (g, i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : x[g](i * N + j));
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
          const k = i * N + j;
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
  solutions: { intended: { sources: { relax: 'for it in range(400):\n  apply(u, r)\n  r[:] = f - r\n  u += r / 4.0\n' }, expect: 'pass' } },
};

// a 256x256 matrix, to keep the heat map honest
const BIG = {
  id: 'big', chapter: 6, order: 2, title: 'BIG', precision: 4, features: ['vector'], library: [], dims: ['n'],
  brief: '<p>Scale every entry of A by 1.01, then subtract 0.5 from each.</p>',
  hints: [],
  routines: [{ name: 'big', params: [M('A', 'inout')] }],
  tests(rng) { return [{ name: '256 square', dims: { n: 256 }, inputs: { A: rng.matrix(256, 256, -1, 1) } }]; },
  check() { return { ok: true }; },
  limits: { cyclesPerTest: 1e7 },
  par: { cycles: 131072, size: 3, error: 0 },
  solutions: { intended: { sources: { big: 'for i in range(n):\n  for j in range(n):\n    A[i,j] = A[i,j] * 1.01 - 0.5\n' }, expect: 'pass' } },
};

export const jobs = [ADD, TOTAL, PRODUCT, TABLE, SMALLDIFF, TRIANGLE, ELIMINATE, RELAX, BIG];
