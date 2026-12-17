// The jobs of the frames prototype: chapter 1's decks and acceptance rule, with a frames brief.
import * as fp from '../../src/engine/fp.js';
import { makeRng } from '../../src/engine/ref.js';
import * as ch1 from '../../src/jobs/ch01-triangles.js';
import { rowError, upperOf, unitLowerOf } from '../../src/jobs/util.js';
import { runSheet, sheetSize } from './frames-lang.js';

export const TOL = 0.03;
export const P = 3;

const M = (name, mask) => ({ name, kind: 'mat', mask: mask || null });
const V = (name, out) => ({ name, kind: 'vec', out: !!out });

export const JOBS = [
  {
    id: 'triangle', no: '1.1', title: 'TRIANGLE', src: ch1.triangle, routine: 'backsolve',
    params: [M('U', 'upper'), V('b'), V('x', true)],
    task: 'Solve U·x = b for x. U is upper triangular: it stores nothing below its diagonal.',
    does: 'Solves U·x = b, reading only the upper triangle of U.',
    fresh: 'A loop visits the diagonal entries one after another. At each one the arrays are cut into parts (here, left, right, above, below). A step says what one part becomes, and runs at every position.',
    matrix: (inp) => upperOf(inp.U),
    signs: [], funcs: [], parts: [],
    reference: [{ sweep: 'up', orders: ['x.here = (b.here - U.right * x.below) / U.here'] }],
  },
  {
    id: 'lower', no: '1.2', title: 'LOWER', src: ch1.lower, routine: 'lowersolve',
    params: [M('L', 'lower'), V('b'), V('x', true)],
    task: 'Solve L·x = b for x. L is unit lower triangular: nothing above its diagonal, and every diagonal entry counts as 1 whatever number is stored there.',
    does: 'Solves L·x = b, reading only below the diagonal of L and taking the diagonal as 1.',
    fresh: 'The same kind of loop, in the other direction.',
    matrix: (inp) => unitLowerOf(inp.L),
    signs: [], funcs: [], parts: [],
    reference: [{ sweep: 'down', orders: ['x.here = b.here - L.left * x.above'] }],
  },
  {
    id: 'eliminate', no: '1.3', title: 'ELIMINATE', src: ch1.eliminate, routine: 'eliminate',
    params: [M('A'), V('b'), V('x', true)],
    task: 'Solve A·x = b for x. A is full, and each diagonal entry is larger than the rest of its row together.',
    does: 'Solves A·x = b by elimination without exchanging rows. Overwrites A and b.',
    fresh: 'Blocks: a column × a row is a block. And a program you have finished is a tile: backsolve(A, b, x) reads only the upper triangle of A.',
    matrix: (inp) => inp.A,
    signs: ['-='], funcs: [], parts: [],
    reference: [
      { sweep: 'down', orders: ['A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here'] },
      { sweep: null, orders: ['backsolve(A, b, x)'] },
    ],
  },
  {
    id: 'smallPivot', no: '1.5', title: 'SMALL PIVOT', src: ch1.smallPivot, routine: 'gsolve',
    params: [M('A'), V('b'), V('x', true)],
    task: 'Solve A·x = b for x. The diagonal entry you divide by (the pivot) may now be tiny, and dividing by a tiny number ruins the three digits the machine keeps.',
    does: 'Solves A·x = b by elimination, exchanging rows so that it never divides by a tiny number.',
    fresh: 'argmax tells which row holds the largest entry of a column; a variable can remember that row; swaprows exchanges two rows.',
    matrix: (inp) => inp.A,
    signs: ['-='], funcs: ['abs', 'argmax', 'swaprows'], parts: ['A.hereDown'],
    reference: [
      { sweep: 'down', orders: ['p = argmax(abs(A.hereDown))', 'swaprows(A, b, here, p)', 'A.below = A.below / A.here', 'A.belowRight -= A.below * A.right', 'b.below -= A.below * b.here'] },
      { sweep: null, orders: ['backsolve(A, b, x)'] },
    ],
  },
];
export const jobById = (id) => JOBS.find((j) => j.id === id);

const deckCache = new Map();
export function decksOf(job) {
  if (!deckCache.has(job.id)) deckCache.set(job.id, job.src.tests(makeRng(job.src.seed ?? job.src.id)));
  return deckCache.get(job.id);
}

/** Fresh machine state for one deck. The output starts at the deck's old numbers, or zero. */
export function loadDeck(job, deck) {
  const n = deck.dims.n, arrays = {};
  for (const q of job.params) {
    const given = deck.inputs[q.name];
    const d = Array.from({ length: n }, (_, i) => (q.kind === 'vec'
      ? [fp.fromValue(given ? given[i] : 0, P)]
      : Array.from({ length: n }, (_, j) => fp.fromValue(given[i][j], P))));
    arrays[q.name] = { name: q.name, kind: q.kind, n, mask: q.mask, d };
  }
  return { arrays, scal: {}, marks: {} };
}

/** Sheets that orders may call: the player's accepted sheet for each earlier job, else the bureau's. */
export function routinesFor(job, saved = {}) {
  const out = {};
  for (const j of JOBS) {
    if (j.id === job.id) break;
    const mine = saved[j.id] && saved[j.id].accepted ? saved[j.id].accepted : null;
    out[j.routine] = { params: j.params, sheet: mine || j.reference, mine: !!mine, job: j };
  }
  return out;
}

/** Residual of a finished state, as the job measures it: worst row, relative to the size of its terms. */
export function residual(job, deck, st) {
  const x = st.arrays.x.d.map((row) => fp.toNumber(row[0]));
  return rowError(job.matrix(deck.inputs), x, deck.inputs.b);
}

/** Run a sheet on every deck. Returns per-deck { ok, error, residual, cost } and totals. */
export function judge(job, sheet, saved = {}) {
  const env = { P, routines: routinesFor(job, saved) };
  const decks = decksOf(job).map((deck) => {
    const run = runSheet(sheet, loadDeck(job, deck), env, { trace: false });
    if (run.error) return { name: deck.name, ok: false, fault: run.error, cost: run.cost };
    const r = residual(job, deck, run.state);
    return { name: deck.name, ok: r <= TOL, residual: r, cost: run.cost };
  });
  return {
    decks, ok: decks.every((d) => d.ok),
    time: decks.reduce((s, d) => s + d.cost, 0), size: sheetSize(sheet),
    error: Math.max(...decks.map((d) => (d.fault ? Infinity : d.residual / TOL))),
  };
}
