// ch99-demo.js — DEMONSTRATION TRACKS. Not part of the campaign: src/ui/main.js adds them only
// when the page is opened with ?demo, and they keep a save of their own. They exist so the board
// (twenty chapters, tracks with `after`), track navigation and every kind of picture (`views`,
// docs/rework/INTERFACES.md §9) can be built and checked before the wave-1 chapters and the
// engine platform land. Delete a demo chapter when the real chapter of that number arrives
// (main.js already lets the real one win).
//
// The toy jobs are real: each has a routine, decks, a check and an intended solution, and each
// view's `data` computes from memory. What the engine cannot supply yet is CANNED here, under
// `job.demo`, and read by src/ui/engine-adapter.js only when the engine gives nothing:
//   demo.samples(ctx) → [{ at, call, cycles, values }]     (EXPANSION §4.4)
//   demo.calls(ctx)   → { name: count }                    (§4.2)
//   demo.table(ctx)   → rows kept by a driver              (track-12 P3)
//   demo.store(ctx)   → store telemetry                    (track-10 §6; INTERFACES §9.6)
// with ctx = { test, mem, loaded, dims, cycles, steps, finished }.
import { card } from './card.js';

const V = (name, mode, shape = ['n'], extra = {}) => ({ name, kind: 'vector', shape, mode, ...extra });
const M = (name, mode, shape = ['n', 'n'], extra = {}) => ({ name, kind: 'matrix', shape, mode, ...extra });
const S = (name, mode, type = 'real') => ({ name, kind: 'scalar', mode, type });
const grid = (n, m, f) => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => f(i, j)));

export const chapters = [
  { id: 'demo8', number: 8, title: 'Subspaces', track: 'subspaces', after: [4, 5], machine: 'Mark IV', precision: 7,
    intro: '<p>Demonstration track. The matrix is reached only through <code>apply</code>.</p>' },
  { id: 'demo9', number: 9, title: 'Patterns', track: 'patterns', after: [2], machine: 'Mark III', precision: 6,
    intro: '<p>Demonstration track. Most entries of these matrices are zero, and the job is to keep them so.</p>' },
  { id: 'demo10', number: 10, title: 'The drum', track: 'drum', after: 1, machine: 'Mark II', precision: 4,
    intro: '<p>Demonstration track. Memory is on a drum, and only a few lines of it are in the fast store at once.</p>' },
  { id: 'demo11', number: 11, title: 'Rank', track: 'rank', after: [4, 5, 7], machine: 'Mark IV', precision: 7 },
  { id: 'demo12', number: 12, title: 'Small routines', track: 'small-routines', after: [0], machine: 'Mark II', precision: 4,
    intro: '<p>Demonstration track. The routines inside the machine\'s own subroutines: reciprocals, roots, sines.</p>' },
  { id: 'demo13', number: 13, title: 'Equations II', track: 'equations-ii', after: [2, 3, 4], machine: 'Mark III', precision: 6 },
  { id: 'demo14', number: 14, title: 'One pass', track: 'one-pass', after: [0], machine: 'Mark III', precision: 6 },
  { id: 'demo15', number: 15, title: 'Coarse and fine', track: 'coarse-and-fine', after: [6], machine: 'Mark IV', precision: 7 },
  { id: 'demo16', number: 16, title: 'Chance', track: 'chance', after: [4, 7], machine: 'Mark IV', precision: 7 },
  { id: 'demo17', number: 17, title: 'Slopes', track: 'slopes', after: [4, 6], machine: 'Mark IV', precision: 7 },
  { id: 'demo19', number: 19, title: 'Resonance II', track: 'resonance-ii', after: [5], machine: 'Mark IV', precision: 7 },
  { id: 'demo99', number: 99, title: 'Odd data', track: 'odd-data', machine: 'Mark I', precision: 3,
    intro: '<p>Demonstration track. Pictures fed empty, broken and extreme data.</p>' },
];

/**
 * The campaign as ?demo shows it: the core chapters as they are, and these tracks in place of any
 * real ones (so the demonstration, and the checks that use it, do not change as tracks arrive).
 */
export function withDemo(campaignChapters, campaignJobs) {
  const core = campaignChapters.filter((c) => c.track === undefined), numbers = new Set(core.map((c) => c.number));
  return { chapters: [...core, ...chapters], jobs: [...campaignJobs.filter((j) => numbers.has(j.chapter)), ...jobs] };
}

// ------------------------------------------------------------------ stubs (fill the board)
/** A job that only has to exist: c = a + b. */
function stub(chapter, order, title, extra = {}) {
  const ch = chapters.find((c) => c.number === chapter);
  return {
    id: `demo-${chapter}-${order}`, chapter, order, title, precision: ch.precision, features: [], library: [], dims: [],
    brief: card({ ret: 'Return <code>c</code> = a + b.', given: '<code>a</code> and <code>b</code>, two numbers.', accept: '|c &minus; (a + b)| &le; 0.01 &times; (|a| + |b|).',
      from: 'Demonstration', body: '<p>A placeholder job. It stands where a job of this track will be.</p>' }),
    hints: [],
    routines: [{ name: 'add', params: [S('a', 'in'), S('b', 'in'), S('c', 'out')], starter: '' }],
    tests() { return [{ name: 'two prices', dims: {}, inputs: { a: 1.25, b: 2.5 } }, { name: 'a debit', dims: {}, inputs: { a: 40.5, b: -3.25 } }]; },
    check(t, mem, info) {
      const { a, b } = info.loaded;
      if (mem.c === undefined) return { ok: false, message: 'c was never set' };
      return { quantity: Math.abs(mem.c - (a + b)) / (Math.abs(a) + Math.abs(b)), tolerance: 0.01, label: 'relative error' };
    },
    limits: { cyclesPerTest: 1e3 },
    par: { cycles: 2, size: 1, error: 0.2 },
    solutions: { intended: { sources: { add: 'c = a + b\nreturn c\n' }, expect: 'pass' } },
    ...extra,
  };
}
const stubs = (chapter, from, titles, extra = {}) => titles.map((t, k) => {
  const star = t.startsWith('★ ');
  return stub(chapter, from + k, star ? t.slice(2) : t, { ...(star ? { optional: true } : {}), ...(extra[from + k] || {}) });
});

// ------------------------------------------------------------------ 9.1 FILL: spy, heat, plot
const pattern = (A) => A.map((r) => r.map((v) => v !== 0));
function arrow(n, first) {
  const p = first ? 0 : n - 1;
  return grid(n, n, (i, j) => (i === j ? 4 + n + (i % 3) : i === p || j === p ? 1 + ((i + j) % 4) / 4 : 0));
}
function plate(m) {          // the five-point matrix of an m × m grid, shifted to be safely dominant
  const n = m * m;
  return grid(n, n, (a, b) => {
    const [i, j, k, l] = [Math.floor(a / m), a % m, Math.floor(b / m), b % m];
    return a === b ? 4.5 : Math.abs(i - k) + Math.abs(j - l) === 1 ? -1 : 0;
  });
}
const FILL = {
  id: 'demo-fill', chapter: 9, order: 1, title: 'FILL', precision: 6, features: [], library: [], dims: ['n'],
  brief: card({
    ret: 'Overwrite <code>A</code> with its factors: the multipliers below the diagonal, the eliminated rows on and above it.',
    given: '<code>A</code>, an <code>n</code> &times; <code>n</code> matrix whose diagonal entries are the largest in their rows. Most entries are zero. No row exchange is needed.',
    accept: 'max |(L&middot;U &minus; A)[i, j]| &le; 10<sup>&minus;3</sup> &times; max |A[i, j]|.',
    acceptPlain: 'The two factors, multiplied back together, must give the matrix that was sent.',
    budget: 'Each deck has its own cycle limit, shown beside the deck.',
    from: 'Demonstration', body: '<p>Three matrices with the same number of entries and very different factors.</p>',
  }),
  hints: [],
  routines: [{ name: 'factors', params: [M('A', 'inout')], starter: '' }],
  tests() {
    return [
      { name: 'arrow, point first', dims: { n: 12 }, inputs: { A: arrow(12, true) }, cycleCap: 2600 },
      { name: 'arrow, point last', dims: { n: 12 }, inputs: { A: arrow(12, false) }, cycleCap: 400 },
      { name: 'plate 6 by 6', dims: { n: 36 }, inputs: { A: plate(6) }, cycleCap: 12000 },
    ];
  },
  check(t, mem, info) {
    const A = info.loaded.A, F = mem.A, n = A.length;
    let worst = 0, big = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let s = 0;
      for (let k = 0; k <= Math.min(i, j); k++) s += (k === i ? 1 : F[i][k]) * F[k][j];
      worst = Math.max(worst, Math.abs(s - A[i][j])); big = Math.max(big, Math.abs(A[i][j]));
    }
    if (!Number.isFinite(worst)) return { ok: false, message: 'the factors hold a number that is not finite' };
    return { quantity: worst / big, tolerance: 1e-3, label: 'largest entry of L·U − A, relative' };
  },
  views: [
    { kind: 'spy', title: 'Pattern of the factors', about: 'One dot for each entry of A that is not zero now. Entries that were zero in the matrix as sent are drawn in the warning colour.',
      data(test, mem, info) { return { cells: mem.A, base: pattern(info.loaded.A), threshold: 1e-9 }; } },
    { kind: 'heat', title: 'Size of entries', about: 'Each entry of A by its order of magnitude.',
      data(test, mem) { return { cells: mem.A, log: true }; } },
    { kind: 'plot', title: 'New entries by row', about: 'How many entries of each row are not zero now but were zero in the matrix as sent.',
      data(test, mem, info) {
        const was = info.loaded.A;
        const y = mem.A.map((r, i) => r.filter((v, j) => v !== 0 && was[i][j] === 0).length);
        return { x: y.map((_, i) => i), series: [{ label: 'new entries', y }], xlabel: 'row', ylabel: 'entries', caption: `${y.reduce((a, b) => a + b, 0)} new entries in all` };
      } },
  ],
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 6800, size: 7, error: 0.01 },
  solutions: {
    intended: { sources: { factors: 'for k in range(n - 1):\n    for i in range(k + 1, n):\n        if A[i, k] != 0:\n            A[i, k] /= A[k, k]\n            for j in range(k + 1, n):\n                if A[k, j] != 0:\n                    A[i, j] -= A[i, k] * A[k, j]\n' }, expect: 'pass' },
  },
};

// ------------------------------------------------------------------ 9.2 WIDE: binned spy and heat, a stated step limit
function net(n) {            // a survey net: a band, a few long ties, sizes over six decades
  return grid(n, n, (i, j) => {
    const d = Math.abs(i - j);
    if (d === 0) return 8 + (i % 5);
    if (d === 1 || d === 18) return -1 / (1 + (i % 7));
    if ((i * 7 + j * 13) % 211 === 0 && d < 120) return 1e-4 * (1 + (i % 3));
    return 0;
  });
}
const WIDE = {
  id: 'demo-wide', chapter: 9, order: 2, title: 'WIDE', precision: 6, features: [], library: [], dims: ['n'],
  brief: card({
    ret: 'Return <code>s</code>, the sum of the diagonal entries A[0, 0] + A[1, 1] + &hellip; + A[n &minus; 1, n &minus; 1].',
    given: '<code>A</code>, an <code>n</code> &times; <code>n</code> matrix, <code>n</code> up to 330.',
    accept: '|s &minus; exact sum| &le; 10<sup>&minus;4</sup> &times; |exact sum|.',
    budget: 'At most 3 &times; <code>n</code> + 10 steps on each deck. A step is one statement run.',
    from: 'Demonstration', body: '<p>A matrix too large to draw entry by entry.</p>',
  }),
  hints: [],
  routines: [{ name: 'diagonal', params: [M('A', 'in'), S('s', 'out')], starter: '' }],
  tests() {
    return [24, 330].map((n) => ({ name: `survey net ${n}`, dims: { n }, inputs: { A: net(n) }, stepCap: 3 * n + 10 }));
  },
  check(t, mem, info) {
    const A = info.loaded.A; let s = 0;
    for (let i = 0; i < A.length; i++) s += A[i][i];
    if (mem.s === undefined) return { ok: false, message: 's was never returned' };
    return { quantity: Math.abs(mem.s - s) / Math.abs(s), tolerance: 1e-4, label: 'relative error of s' };
  },
  views: [
    { kind: 'spy', title: 'Pattern of A', about: 'One dot for each entry of A that is not zero.', data(test, mem) { return { cells: mem.A }; } },
    { kind: 'heat', title: 'Size of entries', data(test, mem) { return { cells: mem.A, log: true }; } },
  ],
  limits: { cyclesPerTest: 2e5, stepsStated: true },
  par: { cycles: 354, size: 3, error: 0.01 },
  solutions: {
    intended: { sources: { diagonal: 's = 0\nfor i in range(n):\n    s += A[i, i]\nreturn s\n' }, expect: 'pass' },
    everyEntry: { sources: { diagonal: 's = 0\nfor i in range(n):\n    for j in range(n):\n        if i == j:\n            s += A[i, j]\nreturn s\n' }, expect: 'fail', failsOn: 'survey net 24' },
  },
};

// ------------------------------------------------------------------ 8.1 POWER: trace (canned samples), ticks, a call quota
function spectrum(n) {       // a symmetric matrix with known eigenvalues: Householder reflection of a diagonal
  const eig = Array.from({ length: n }, (_, k) => (k === 0 ? 1 : k === 1 ? 0.82 : 0.6 * (1 - k / n) + 0.05));
  const v = Array.from({ length: n }, (_, k) => 1 + ((k * 5) % 7) / 7), vv = v.reduce((a, b) => a + b * b, 0);
  const H = grid(n, n, (i, j) => (i === j ? 1 : 0) - 2 * v[i] * v[j] / vv);
  const A = grid(n, n, (i, j) => { let s = 0; for (let k = 0; k < n; k++) s += H[i][k] * eig[k] * H[j][k]; return s; });
  return { A, eig };
}
const mul = (A, x) => A.map((r) => r.reduce((s, a, j) => s + a * x[j], 0));
/** Float64 power iteration from the deck's start: the Rayleigh quotient after each product. */
function powerRun(test, calls) {
  let x = test.inputs.x.slice();
  const out = [];
  for (let k = 0; k < calls; k++) {
    const y = mul(test.A, x), lam = x.reduce((s, a, i) => s + a * y[i], 0), nrm = Math.hypot(...y);
    out.push(lam);
    x = y.map((a) => a / nrm);
  }
  return out;
}
const POWER = {
  id: 'demo-power', chapter: 8, order: 1, title: 'POWER', precision: 7, features: ['vector'], library: [], dims: ['n'],
  brief: card({
    ret: 'Return <code>lam</code>, the largest eigenvalue of the matrix behind <code>apply</code>.',
    given: '<code>x</code>, a starting vector of length 1, and scratch <code>y</code>. <code>apply(x, y)</code> sets y = A&middot;x for a symmetric A you cannot read.',
    accept: '|lam &minus; &lambda;<sub>1</sub>| &le; 10<sup>&minus;4</sup>.',
    budget: '<code>apply</code> may be called at most 40 times on each deck.',
    from: 'Demonstration', body: '<p>The second eigenvalue is 0.82 of the first, so each product gains less than one digit.</p>',
  }),
  hints: [],
  memory: [V('x', 'inout'), V('y', 'scratch'), S('lam', 'out')],
  routines: [{ name: 'largest', params: [V('x', 'inout'), V('y', 'scratch'), S('lam', 'out')], starter: '' }],
  natives: {
    apply: {
      params: [V('x', 'in'), V('y', 'out')],
      cost: (io) => 3 * io.dims.n,
      run(io) {
        const { x, y } = io.args, A = io.test.A, n = A.length;
        for (let i = 0; i < n; i++) {
          let a = 0, b = 0;
          for (let j = 0; j < n; j++) { a += A[i][j] * x.get(j); b += A[i][j] * x.shadow(j); }
          y.set(i, a, b);
        }
      },
    },
  },
  tests() {
    return [12, 30].map((n) => {
      const { A, eig } = spectrum(n);
      const x = Array.from({ length: n }, () => 1 / Math.sqrt(n));
      return { name: `${n} unknowns`, dims: { n }, inputs: { x }, A, eig, calls: { apply: 40 } };
    });
  },
  check(t, mem) {
    if (mem.lam === undefined) return { ok: false, message: 'lam was never returned' };
    return { quantity: Math.abs(mem.lam - t.eig[0]), tolerance: 1e-4, label: '|lam − largest eigenvalue|' };
  },
  views: [
    { kind: 'trace', title: 'Error of the estimate', about: 'After each call of apply: how far x·A·x is from the largest eigenvalue.',
      data() { return { series: [{ label: 'x·A·x − λ₁', from: 'samples' }, { label: 'halving each call', from: 'samples', channel: 1, faint: true }], logy: true, floor: 1e-9, lines: [{ y: 1e-4, label: 'allowed' }], xlabel: 'calls of apply' }; } },
    { kind: 'ticks', title: 'Estimates and eigenvalues', about: 'Ticks: the six largest eigenvalues of A. Dots: the last six estimates.',
      data(test, mem, info) { return { truth: test.eig.slice(0, 6), marks: info.samples.slice(-6).map((s) => s.values[2]), window: [0.4, 1.05] }; } },
  ],
  limits: { cyclesPerTest: 2e5, calls: { apply: 40 } },
  par: { cycles: 8000, size: 6, error: 0.3 },
  demo: {
    // CANNED: one sample per product so far, from a float64 rerun of plain power iteration.
    samples({ test, cycles, dims }) {
      const calls = Math.min(40, Math.floor(cycles / (6 * dims.n + 12)));
      return powerRun(test, calls).map((lam, k) => ({ at: 'apply', call: k + 1, cycles: (k + 1) * (6 * dims.n + 12), values: [Math.abs(lam - test.eig[0]), 0.5 ** (k + 1), lam] }));
    },
    calls({ cycles, dims }) { return { apply: Math.min(40, Math.floor(cycles / (6 * dims.n + 12))) }; },
  },
  solutions: {
    intended: { sources: { largest: 'for it in range(36):\n    apply(x, y)\n    lam = dot(x, y)\n    s = sqrt(dot(y, y))\n    x[:] = y / s\nreturn lam\n' }, expect: 'pass' },
  },
};

// ------------------------------------------------------------------ 10.1 COLUMN SUMS: store (canned telemetry)
const DRUM = { lines: 8, words: 4, miss: 20 };
/** CANNED: an LRU store walked by a column-order pass over A, one access per cycle so far. */
function drumTelemetry({ cycles, dims, finished }) {
  const { m, n } = dims, perRow = Math.ceil(n / DRUM.words), aLines = m * perRow, cLines = Math.ceil(n / DRUM.words);
  const layout = [{ name: 'A', base: 0, rows: m, perRow, lines: aLines }, { name: 'c', base: aLines, rows: 1, perRow: cLines, lines: cLines }];
  const fetches = new Int32Array(aLines + cLines), resident = [], byArray = { A: 0, c: 0 }, lastTouches = [];
  let misses = 0;
  const touch = (line, cell, name, keep) => {
    const at = resident.indexOf(line), hit = at >= 0;
    let evicted = null;
    if (hit) resident.splice(at, 1); else { misses++; byArray[name]++; fetches[line]++; if (resident.length >= DRUM.lines) evicted = resident.shift(); }
    resident.push(line);
    if (keep) lastTouches.push({ line, cell, hit, evicted });
  };
  const total = Math.min(cycles, m * n);
  for (let k = 0; k < total; k++) {
    const j = Math.floor(k / m), i = k % m, last = k === total - 1;
    if (last) lastTouches.length = 0;
    touch(i * perRow + Math.floor(j / DRUM.words), i * n + j, 'A', last);
    touch(aLines + Math.floor(j / DRUM.words), m * n + j, 'c', last);
  }
  return { ...DRUM, layout, resident, fetches, misses, byArray, calls: [{ routine: 'colsums', byArray: { ...byArray }, completed: !!finished }], lastTouches };
}
const COLSUMS = {
  id: 'demo-colsums', chapter: 10, order: 1, title: 'COLUMN SUMS', precision: 4, features: [], library: [], dims: ['m', 'n'],
  brief: card({
    ret: 'Set <code>c[j]</code> to the sum of column <code>j</code> of <code>A</code>, for every column.',
    given: '<code>A</code>, <code>m</code> &times; <code>n</code>, stored by rows on the drum; <code>c</code>, <code>n</code> numbers, zero at the start.',
    accept: 'Every |c[j] &minus; exact sum| &le; 0.01 &times; (sum of the sizes of column j).',
    budget: 'Each deck allows 3 &times; m &times; n cycles, drum included.',
    from: 'Demonstration', body: '<p>The store telemetry on this job is canned: it assumes the program walks A column by column.</p>',
  }),
  hints: [],
  routines: [{ name: 'colsums', params: [M('A', 'in', ['m', 'n']), V('c', 'inout', ['n'])], starter: '' }],
  store: DRUM,
  allowance: (dims) => 3 * dims.m * dims.n,
  tests(rng) {
    return [[16, 8], [24, 16]].map(([m, n]) => ({ name: `${m} rows, ${n} columns`, dims: { m, n }, inputs: { A: rng.matrix(m, n, 0, 9) } }));
  },
  check(t, mem, info) {
    const A = info.loaded.A; let worst = 0;
    for (let j = 0; j < A[0].length; j++) { let s = 0, a = 0; for (const r of A) { s += r[j]; a += Math.abs(r[j]); } worst = Math.max(worst, Math.abs(mem.c[j] - s) / a); }
    return { quantity: worst, tolerance: 0.01, label: 'worst column: error / sum of sizes' };
  },
  views: [{ kind: 'store', title: 'Store' }],
  limits: { cyclesPerTest: 1e5 },
  par: { cycles: 512, size: 3, error: 0.2 },
  demo: { store: drumTelemetry },
  solutions: { intended: { sources: { colsums: 'for j in range(n):\n    for i in range(m):\n        c[j] += A[i, j]\n' }, expect: 'pass' } },
};

// ------------------------------------------------------------------ 12.1 RECIPROCALS: plot from per-value rows
const RECIP = {
  id: 'demo-recip', chapter: 12, order: 1, title: 'RECIPROCALS', precision: 4, features: [], library: [], dims: ['m'],
  brief: card({
    ret: 'Set <code>y[i]</code> = 1 / x[i] for each of the <code>m</code> values.',
    given: '<code>x</code>, <code>m</code> numbers between 0.5 and 2.',
    accept: 'Every |y[i] &times; x[i] &minus; 1| &le; 0.003.',
    from: 'Demonstration', body: '<p>The picture shows the error at each value, so a method that is good in the middle and poor at the ends can be seen.</p>',
  }),
  hints: [],
  routines: [{ name: 'recip', params: [V('x', 'in', ['m']), V('y', 'inout', ['m'])], starter: '' }],
  tests() {
    const sweep = (m) => Array.from({ length: m }, (_, k) => Number((0.5 * 4 ** (k / (m - 1))).toPrecision(4)));
    return [{ name: '25 values', dims: { m: 25 }, inputs: { x: sweep(25) } }, { name: '400 values', dims: { m: 400 }, inputs: { x: sweep(400) } }];
  },
  check(t, mem, info) {
    const x = info.loaded.x; let worst = 0;
    for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(mem.y[i] * x[i] - 1));
    return { quantity: worst, tolerance: 0.003, label: 'worst |y·x − 1|' };
  },
  views: [
    { kind: 'plot', title: 'Error at each value', about: 'For each value x: y·x − 1, which is zero for an exact reciprocal. The dashed lines are the error allowed.',
      data(test, mem, info) {
        const rows = info.table;
        return { x: rows.map((r) => r.at), series: [{ label: 'y·x − 1', y: rows.map((r) => r.error) }, { label: 'cycles', y: rows.map((r) => r.cycles) }],
          points: true, logx: true, select: true, lines: [{ y: 0.003, label: 'allowed' }, { y: -0.003 }], xlabel: 'x' };
      } },
  ],
  limits: { cyclesPerTest: 1e5 },
  par: { cycles: 1700, size: 2, error: 0.2 },
  demo: {
    // CANNED: the rows a per-value driver would keep; here read off memory, with a made-up cycle count
    table({ mem, loaded }) { return loaded.x.map((x, i) => ({ at: x, value: mem.y[i], error: mem.y[i] * x - 1, cycles: mem.y[i] === 0 ? 0 : 4 + (i % 3) })); },
  },
  solutions: {
    intended: { sources: { recip: 'for i in range(m):\n    y[i] = 1.0 / x[i]\n' }, expect: 'pass' },
    twoTerms: { sources: { recip: 'for i in range(m):\n    t = 1.0 - x[i]\n    y[i] = 1.0 + t + t * t\n' }, expect: 'fail', failsOn: '25 values' },
  },
};

// ------------------------------------------------------------------ 15.1 SMOOTH: field
const PL = 12;
const lap = (u, i, j) => { const g = (a, b) => (a < 0 || b < 0 || a >= PL || b >= PL ? 0 : u[a * PL + b]); return 4 * g(i, j) - g(i - 1, j) - g(i + 1, j) - g(i, j - 1) - g(i, j + 1); };
const SMOOTH = {
  id: 'demo-smooth', chapter: 15, order: 1, title: 'SMOOTH', precision: 7, features: ['vector'], library: [], dims: ['n'],
  brief: card({
    ret: 'Improve <code>u</code>, a rough solution of A&middot;u = f on a 12 &times; 12 plate, by 6 sweeps of u += (f &minus; A&middot;u) / 5.',
    given: '<code>f</code>; <code>u</code>, the rough solution; scratch <code>r</code>. <code>apply(x, y)</code> sets y = A&middot;x.',
    accept: 'max |u &minus; exact| after the sweeps &le; 0.6 &times; max |u &minus; exact| before them.',
    from: 'Demonstration', body: '<p>The rough solution is wrong in two ways: a fine checkerboard and one broad bump.</p>',
  }),
  hints: [],
  memory: [V('f', 'in'), V('u', 'inout', ['n'], { display: { field: [PL, PL] } }), V('r', 'scratch', ['n'], { display: { field: [PL, PL] } })],
  routines: [{ name: 'smooth', params: [V('f', 'in'), V('u', 'inout'), V('r', 'scratch')], starter: '' }],
  natives: {
    apply: {
      params: [V('x', 'in'), V('y', 'out')], cost: (io) => 5 * io.dims.n,
      run(io) {
        const { x, y } = io.args;
        for (let i = 0; i < PL; i++) for (let j = 0; j < PL; j++) y.set(i * PL + j, lap(proxy(x, 'get'), i, j), lap(proxy(x, 'shadow'), i, j));
      },
    },
  },
  tests() {
    const exact = Array.from({ length: PL * PL }, (_, k) => { const i = Math.floor(k / PL), j = k % PL; return Math.sin((i + 1) * Math.PI / (PL + 1)) * Math.sin((j + 1) * Math.PI / (PL + 1)); });
    const f = exact.map((_, k) => lap(exact, Math.floor(k / PL), k % PL));
    const u = exact.map((e, k) => { const i = Math.floor(k / PL), j = k % PL; return e + 0.3 * ((i + j) % 2 ? 1 : -1) - 0.35 * Math.exp(-((i - 3.5) ** 2 + (j - 7.5) ** 2) / 9); });
    return [{ name: 'checkerboard and bump', dims: { n: PL * PL }, inputs: { f, u }, exact, start: u }];
  },
  check(t, mem) {
    const err = (u) => Math.max(...u.map((v, k) => Math.abs(v - t.exact[k])));
    return { quantity: err(mem.u) / err(t.start), tolerance: 0.6, label: 'largest error now / at the start' };
  },
  views: [
    { kind: 'field', title: 'Error of u', about: 'u minus the exact solution at each cell of the plate: green where u is too large, dark where it is too small.',
      data(test, mem) { return { cells: grid(PL, PL, (i, j) => mem.u[i * PL + j] - test.exact[i * PL + j]), scale: 0.65 }; } },
  ],
  limits: { cyclesPerTest: 1e6 },
  par: { cycles: 6048, size: 4, error: 0.9 },
  solutions: { intended: { sources: { smooth: 'for it in range(6):\n    apply(u, r)\n    r[:] = f - r\n    u += r / 5.0\n' }, expect: 'pass' } },
};
/** An array-like over a native's argument, read through `get` or `shadow`. */
function proxy(x, how) { return new Proxy({}, { get: (_, k) => (typeof k === 'string' && /^\d+$/.test(k) ? x[how](Number(k)) : undefined) }); }

// ------------------------------------------------------------------ 99.1 ODD DATA: every quiet state
const ODD = {
  ...stub(99, 1, 'ODD DATA'),
  id: 'demo-odd',
  views: [
    { kind: 'plot', title: 'Zeros on a log axis', about: 'A log axis given zeros and negative numbers: they are drawn at the floor as hollow marks.',
      data() { return { x: [1, 2, 3, 4, 5, 6, 7, 8], series: [{ label: 'residual', y: [1, 0.1, 1e-3, 0, 1e-6, -1e-6, null, 1e-9] }], logy: true, floor: 1e-10 }; } },
    { kind: 'heat', title: 'Not numbers', data() { return { cells: [[1, 1e-3, 0], [Infinity, 1e-6, NaN], [null, 1e-9, 1]], log: true }; } },
    { kind: 'spy', title: 'All zero', data() { return { cells: grid(6, 6, () => 0) }; } },
    { kind: 'trace', title: 'Nothing yet', data() { return { series: [{ label: 'residual', from: 'samples' }], logy: true }; } },
    { kind: 'heat', title: 'Throws', data() { throw new Error('a view that fails'); } },
    { kind: 'spy', title: 'Nonsense', data() { return { cells: 'not a grid' }; } },
    { kind: 'plot', title: 'Meddles', data(test) { test.inputs.a = 99; return { x: [1], series: [{ label: 'a', y: [1] }] }; } },
    { kind: 'ticks', title: 'Stacked', data() { return { truth: [1, 0.82, 0.6, 0.31], marks: [1, 1, 1.0000001, 0.82, 0.8200001, 0.45, 2, -1], window: [0.2, 1.1] }; } },
    { kind: 'plot', title: 'Empty choice', about: 'Two series, one at a time. The first has no values yet.',
      data() { return { x: [1, 2, 3], series: [{ label: 'none yet', y: [null, null, null] }, { label: 'some <b>', y: [1, 2, 3] }], select: true, xlabel: 'k <i>' }; } },
  ],
};

export const jobs = [
  POWER, ...stubs(8, 2, ['BEST IN SPAN', 'THREE VECTORS', 'COPIES', 'CLAIMED AND TRUE', 'ONE-WAY FLOW', '★ SHORT MEMORY', '★ MANY SHIFTS'], { 5: { after: [6] }, 6: { after: [6] }, 7: { after: [6] }, 8: { after: [6] } }),
  FILL, WIDE, ...stubs(9, 3, ['COLUMN TRIANGLE', 'ENVELOPE', 'RENUMBER', 'SEPARATOR', '★ FEWEST NEW ENTRIES', 'HELPER', 'PARTIAL FACTOR', 'THREE PROBES', '★ RANKING'], { 8: { after: [6] }, 9: { after: [6] }, 10: { after: [6] } }),
  COLSUMS, ...stubs(10, 2, ['DOWN THE COLUMNS', 'PRODUCT OF TABLES', 'TILES', 'EIGHT AT ONCE', 'ELIMINATE, ON THE DRUM', '★ PANELS', '★ ONE SWEEP'], { 6: { after: 4 } }),
  ...stubs(11, 1, ['DEPENDENT COLUMNS', 'HOW MANY', 'BLUR', 'PENALTY', 'FEW ENTRIES', '★ NEAREST', '★ TWO DIAGONALS']),
  RECIP, ...stubs(12, 2, ['NO DIVIDER', 'NO ROOT UNIT', 'LENGTH', '★ TWO ROOTS', 'POLYNOMIAL', 'GROWTH', 'ANGLE', 'EVEN ERROR', 'PAIRS'], { 5: { after: [3] } }),
  ...stubs(13, 1, ['ONE CHANGE', 'SEVERAL CHANGES', 'BORDER', 'NEITHER SIGN', 'SADDLE', 'DOUBLING', '★ LOG DETERMINANT', '★ TWO LOOPS']),
  ...stubs(14, 1, ['SPREAD', 'FIT LIVE', 'WINDOW', 'WINDOWED FIT', '★ FADING', 'MAIN DIRECTIONS'], { 4: { after: [4] } }),
  SMOOTH, ...stubs(15, 2, ['COARSE CORRECTION', 'THREE LEVELS', 'TWO COLOURS', '★ AS A HELPER']),
  ...stubs(16, 1, ['AUDIT', 'TRACE', 'SKETCH', 'FLAT SPECTRUM', 'TRACE CLOSER', 'ROW AT A TIME', 'TOO MANY ROWS', '★ FULL ACCURACY']),
  ...stubs(17, 1, ['STEP', 'BOTH SIDES', 'EXACT SLOPE', 'ORDER OF PRODUCTS', 'ALL SLOPES', 'ADJOINT', 'CURVATURE ALONG', 'NEGATIVE CURVATURE', '★ CURVED FIT']),
  ...stubs(19, 1, ['ABOVE ALL', 'HOW MANY BELOW', 'THE K-TH', 'MASS AND STIFFNESS', 'SEVERAL AT ONCE', 'NOT SYMMETRIC', 'SENSITIVE', 'LOWEST NOTE', '★ ROOTS']),
  ODD, ...stubs(99, 2, ['SECOND', '★ THIRD']),
];
