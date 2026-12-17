// The jobs of the frames prototype, in the order of the main line (docs/frames/hard-jobs.html, V).
// Each job earns a sign or a tile that later jobs use.
//
// A job: {
//   id, no, title, P (digits the machine keeps),
//   routine (name of the tile it earns; null if it earns a sign), earns (sentence shown on passing),
//   params: [{ name, kind: 'mat' | 'vec' | 'num', role: 'in' | 'out' | 'inout' | 'scratch', dims, mask }],
//   task, does (one line for its tile), fresh (what is new), accept (the passing rule, one sentence),
//   loops: kinds of block the job offers, from 'diag', 'rows', 'cols', 'entries', 'repeat', 'once',
//   ranges: true if loops may skip their first or last position,
//   signs, funcs, parts: extra tiles; products: the matrix products allowed (omit: all),
//   natives: { name: { params, native(sub, env) → cycles, does } } supplied programs,
//   tests(): [{ name, dims: { n, … }, inputs: { … } }],
//   measure(test, state): the error as a number; passes when ≤ tol. words: how to say it.
//   reference: a program that passes, maxCost: cycle limit for one test (optional).
// }
import * as fp from '../../src/engine/fp.js';
import { makeRng } from '../../src/engine/ref.js';
import * as ch1 from '../../src/jobs/ch01-triangles.js';
import { rowError, upperOf, unitLowerOf } from '../../src/jobs/util.js';
import { runSheet, sheetSize } from './frames-lang.js';
import { MORE_JOBS } from './frames-jobs-more.js';

export const M = (name, role = 'in', dims = ['n', 'n'], mask = null) => ({ name, kind: 'mat', role, dims, mask });
export const V = (name, role = 'in', dims = ['n']) => ({ name, kind: 'vec', role, dims });
export const N = (name, role = 'in') => ({ name, kind: 'num', role });
export const loop = (of, how, orders, dir = 'fwd', range = 'all') => ({ kind: 'loop', of, how, dir, range, orders });
export const once = (...orders) => ({ kind: 'once', orders });
export const repeat = (times, ...orders) => ({ kind: 'repeat', times, orders });

const EQ_WORDS = { off: 'the worst equation is off by', of: 'of the size of its terms' };
const ch1Tests = (src) => () => src.tests(makeRng(src.seed ?? src.id));
const colOf = (st, name) => st.arrays[name].d.map((row) => fp.toNumber(row[0]));
const solveMeasure = (matrix) => (test, st) => rowError(matrix(test.inputs), colOf(st, 'x'), test.inputs.b);

/** Small test vectors and matrices with three-digit entries. */
function smallTests(names, make) {
  const rng = makeRng('frames-small');
  const num = () => Math.round(rng.uniform(-9.9, 9.9) * 10) / 10 || 1.5;
  return names.map(([name, dims]) => ({ name, dims, inputs: make(dims, num) }));
}
const vecOf = (n, num) => Array.from({ length: n }, num);
const matOf = (m, n, num) => Array.from({ length: m }, () => vecOf(n, num));

const BASE_JOBS = [
  {
    id: 'dot', no: '0.1', title: 'DOT', P: 3, routine: null, earns: 'The sign row × column is now yours: in later jobs, a row × a column gives this number in one step.',
    params: [V('x'), V('y'), N('s', 'out')],
    task: 'Put into s the sum of the products x₁·y₁ + x₂·y₂ + … of two columns of the same length.',
    does: 'The sum of the products of matching entries.',
    fresh: 'A loop visits the entries of a column one after another. At each one the columns are cut into three parts: above, here, below. A step says what something becomes, and runs at every position.',
    accept: 's is within 3% of the sum of the sizes of the products.',
    loops: ['once', 'entries'], signs: ['+='], funcs: [], parts: [], products: [],
    tests: () => smallTests([['one entry', { n: 1 }], ['two entries', { n: 2 }], ['three entries', { n: 3 }], ['five entries', { n: 5 }], ['seven entries', { n: 7 }]],
      ({ n }, num) => ({ x: vecOf(n, num), y: vecOf(n, num) })),
    measure(test, st) {
      const { x, y } = test.inputs;
      if (!('s' in st.scal)) return Infinity;
      const exact = x.reduce((a, v, i) => a + v * y[i], 0), scale = x.reduce((a, v, i) => a + Math.abs(v * y[i]), 0);
      return Math.abs(fp.toNumber(st.scal.s) - exact) / scale;
    },
    tol: 0.03, words: { off: 's is off by', of: 'of the sizes of the products' },
    reference: [once('s = 0'), loop('x', 'rows', ['s += x.here * y.here'])],
  },
  {
    id: 'times', no: '0.2', title: 'TIMES', P: 3, routine: null, earns: 'The sign matrix × column is now yours: in later jobs, A × x gives this column in one step.',
    params: [M('A', 'in', ['m', 'n']), V('x'), V('y', 'out', ['m'])],
    task: 'Put into y the product A·x: entry i of y is row i of A times x.',
    does: 'The product of a matrix and a column.',
    fresh: 'A loop over the rows of a matrix: at each position A.here is one whole row. The sign you earned in DOT, a row × a column, is one number. Arrays the loop does not cut (here x) are used whole.',
    accept: 'each entry of y is within 3% of the sizes of its terms.',
    loops: ['rows'], signs: [], funcs: [], parts: [], products: ['row col'],
    tests: () => smallTests([['2 × 3', { m: 2, n: 3 }], ['3 × 2', { m: 3, n: 2 }], ['one row', { m: 1, n: 4 }], ['4 × 3', { m: 4, n: 3 }], ['3 × 5', { m: 3, n: 5 }]],
      ({ m, n }, num) => ({ A: matOf(m, n, num), x: vecOf(n, num) })),
    measure: (test, st) => rowError(test.inputs.A, test.inputs.x, colOf(st, 'y')),
    tol: 0.03, words: { off: 'the worst entry of y is off by', of: 'of the sizes of its terms' },
    reference: [loop('A', 'rows', ['y.here = A.here * x'])],
  },
  {
    id: 'triangle', no: '1.1', title: 'TRIANGLE', P: 3, routine: 'backsolve',
    params: [M('U', 'in', ['n', 'n'], 'upper'), V('b'), V('x', 'out')],
    task: 'Solve U·x = b for x. U is upper triangular: it stores nothing below its diagonal.',
    does: 'Solves U·x = b, reading only the upper triangle of U.',
    fresh: 'A loop along the diagonal of a matrix. At each diagonal entry the matrix is cut both ways, into here, left, right, above, below and four corner blocks; the columns are cut at the same row.',
    loops: ['diag'], signs: [], funcs: [], parts: [],
    tests: ch1Tests(ch1.triangle), measure: solveMeasure((inp) => upperOf(inp.U)),
    reference: [loop('U', 'diag', ['x.here = (b.here - U.right * x.below) / U.here'], 'back')],
  },
  {
    id: 'lower', no: '1.2', title: 'LOWER', P: 3, routine: 'lowersolve',
    params: [M('L', 'in', ['n', 'n'], 'lower'), V('b'), V('x', 'out')],
    task: 'Solve L·x = b for x. L is unit lower triangular: nothing above its diagonal, and every diagonal entry counts as 1 whatever number is stored there.',
    does: 'Solves L·x = b, reading only below the diagonal of L and taking the diagonal as 1.',
    fresh: 'The same kind of loop, in the other direction.',
    loops: ['diag'], signs: [], funcs: [], parts: [],
    tests: ch1Tests(ch1.lower), measure: solveMeasure((inp) => unitLowerOf(inp.L)),
    reference: [loop('L', 'diag', ['x.here = b.here - L.left * x.above'])],
  },
  {
    id: 'eliminate', no: '1.3', title: 'ELIMINATE', P: 3, routine: 'eliminate',
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b for x. A is full, and each diagonal entry is larger than the rest of its row together.',
    does: 'Solves A·x = b by elimination without exchanging rows. Overwrites A and b.',
    fresh: 'Blocks: a column × a row is a block. And a program you have finished is a tile: backsolve(A, b, x) reads only the upper triangle of A.',
    loops: ['diag', 'once'], signs: ['-='], funcs: [], parts: [],
    tests: ch1Tests(ch1.eliminate), measure: solveMeasure((inp) => inp.A),
    reference: [loop('A', 'diag', ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']), once('backsolve(A, b, x)')],
  },
  {
    id: 'smallPivot', no: '1.5', title: 'SMALL PIVOT', P: 3, routine: 'solve',
    params: [M('A', 'inout'), V('b', 'inout'), V('x', 'out')],
    task: 'Solve A·x = b for x. The diagonal entry you divide by (the pivot) may now be tiny, and dividing by a tiny number ruins the three digits the machine keeps.',
    does: 'Solves A·x = b by elimination, exchanging rows so that it never divides by a tiny number. Overwrites A and b.',
    fresh: 'argmax tells which row holds the largest entry of a column; a variable can remember that row; swaprows exchanges two rows. A joined part: A.hereDown is here and below together (drag across both on the arrays).',
    loops: ['diag', 'once'], signs: ['-='], funcs: ['abs', 'argmax', 'swaprows'], parts: ['A.hereDown'],
    tests: ch1Tests(ch1.smallPivot), measure: solveMeasure((inp) => inp.A),
    reference: [
      loop('A', 'diag', ['p = argmax(abs(A.hereDown))', 'swaprows(A, b, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here']),
      once('backsolve(A, b, x)'),
    ],
  },
];
for (const j of BASE_JOBS) { j.tol ??= 0.03; j.words ??= EQ_WORDS; j.accept ??= 'on every test each equation is off by at most 3% of the size of its terms.'; }

export const JOBS = [...BASE_JOBS, ...MORE_JOBS];
// One running number per job, in the order they are played (the game's chapter numbers are out of order here).
JOBS.forEach((j, i) => { j.no = String(i + 1); });
for (const j of JOBS) { j.loops ??= ['diag', 'rows', 'cols', 'entries', 'repeat', 'once']; j.signs ??= []; j.funcs ??= []; j.parts ??= []; j.earns ??= j.routine ? `${j.routine} is now a tile in later jobs.` : ''; }
export const jobById = (id) => JOBS.find((j) => j.id === id);
export const arraysOf = (job) => job.params.filter((p) => p.kind !== 'num');

const deckCache = new Map();
export function decksOf(job) {
  if (!deckCache.has(job.id)) deckCache.set(job.id, job.tests());
  return deckCache.get(job.id);
}

/** Fresh machine state for one test. Arrays without given numbers start at zero. */
export function loadDeck(job, deck) {
  const st = { arrays: {}, scal: {}, marks: {} };
  for (const q of job.params) {
    const given = deck.inputs[q.name];
    if (q.kind === 'num') { if (q.role !== 'out' && given !== undefined) st.scal[q.name] = fp.fromValue(given, job.P); continue; }
    const dims = q.dims || (q.kind === 'vec' ? ['n'] : ['n', 'n']);
    const size = (d) => (typeof d === 'number' ? d : deck.dims[d]);
    const r = size(dims[0]), c = q.kind === 'vec' ? 1 : size(dims[1]);
    const d = Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => fp.fromValue(given ? (q.kind === 'vec' ? given[i] : given[i][j]) : 0, job.P)));
    st.arrays[q.name] = { name: q.name, kind: q.kind, r, c, dims: dims.map(String), mask: q.mask || null, d };
  }
  return st;
}

/** Programs a step may call: the player's accepted program for each earlier job (else the supplied one), and the job's own supplied programs. */
export function routinesFor(job, saved = {}) {
  const out = {};
  for (const j of JOBS) {
    if (j.id === job.id) break;
    if (!j.routine) continue;
    const mine = saved[j.id] && saved[j.id].accepted ? saved[j.id].accepted : null;
    out[j.routine] = { params: j.params, sheet: mine || j.reference, mine: !!mine, job: j, does: j.does };
  }
  for (const [name, r] of Object.entries(job.natives || {})) out[name] = { ...r, supplied: true };
  return out;
}
/** Matrix products a job allows (undefined: all). Products earned in earlier jobs stay allowed. */
export const envFor = (job, saved = {}) => ({ P: job.P, routines: routinesFor(job, saved), products: job.products, maxCost: job.maxCost });

export const measure = (job, deck, st) => { try { const e = job.measure(deck, st); return Number.isNaN(e) ? Infinity : e; } catch { return Infinity; } };

/** Run a program on every test. Returns per-test { ok, fault, value, cost } and totals. */
export function judge(job, sheet, saved = {}) {
  const env = envFor(job, saved);
  const decks = decksOf(job).map((deck) => {
    const run = runSheet(sheet, loadDeck(job, deck), env, { trace: false });
    if (run.error) return { name: deck.name, ok: false, fault: run.error, cost: run.cost };
    const value = measure(job, deck, run.state);
    return { name: deck.name, ok: value <= job.tol, value, cost: run.cost };
  });
  return {
    decks, ok: decks.every((d) => d.ok),
    time: decks.reduce((s, d) => s + d.cost, 0), size: sheetSize(sheet),
    error: Math.max(...decks.map((d) => (d.fault ? Infinity : d.value / job.tol))),
  };
}
