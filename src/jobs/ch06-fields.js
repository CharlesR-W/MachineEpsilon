// Chapter 6 · Iterative methods (Mark IV, 7 digits): solving A·u = f with A available only through products.
//
// Every job here works on a 12 × 12 plate: one unknown per cell, numbered row by row, so cell
// (i, j), counting from 0, is entry 12·i + j of a column of n = 144 figures. The table A (144 × 144, five
// figures a row) is never stored: it is consulted through costed natives, `apply` (the whole
// product A·x) and, where the card grants it, `stencil` (one row's figures).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector } from './util.js';

const P = 7;
const r7 = (x) => round(x, P);
const SIDE = 12;
const CELLS = SIDE * SIDE;
const APPLY_PER_CELL = 9;
const APPLY_COST = APPLY_PER_CELL * CELLS;
const STENCIL_COST = 5;

export const chapter = {
  id: 'ch6', number: 6, title: 'Iterative methods', machine: 'Mark IV', precision: P,
  intro: `<p>Solve A&middot;u = f for the temperatures u of a 12 &times; 12 plate. A (144 &times; 144) is
the discrete Laplacian on the 12 &times; 12 grid (the matrix of the Poisson equation), weighted by the conductance
of the plate's metal in each cell. It is sparse: each row has at most 5 nonzero entries. A is never
stored. You reach it only through Bureau routines such as <code>apply</code>, which returns
A&middot;x, so every method here is matrix-free: it never forms or stores A. The methods are
iterative: each improves a guess u until the residual f &minus; A&middot;u is small.</p>`,
};

// ----------------------------------------------------------------------------- the plate

/**
 * The plate's table, from a conductance field kappa (SIDE × SIDE, default all 1), an overall
 * scale, and optional cell units u (the table becomes U·A·U). Faces between cells conduct with the
 * mean of the two kappas; a face on the plate's edge conducts with the cell's own kappa (the edge
 * is held at zero). Row k: diagonal coefficient and the four neighbours N, S, W, E (0 beyond the
 * edge). Every coefficient is rounded to the machine's figures, so the table is exactly what the
 * desk uses.
 */
function plateTable({ kappa = null, scale = 1, units = null } = {}) {
  const K = (i, j) => (kappa ? kappa[i][j] : 1);
  const U = (k) => (units ? units[k] : 1);
  const diag = new Float64Array(CELLS);
  const nb = Array.from({ length: CELLS }, () => [0, 0, 0, 0]);   // coefficient for N, S, W, E
  const col = Array.from({ length: CELLS }, (_, k) => [k, k, k, k]); // 0-based neighbour index (k if none)
  const steps = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (let i = 0; i < SIDE; i++) for (let j = 0; j < SIDE; j++) {
    const k = i * SIDE + j;
    let d = 0;
    steps.forEach(([di, dj], m) => {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= SIDE || b >= SIDE) { d += K(i, j); return; }
      const c = (K(i, j) + K(a, b)) / 2;
      d += c;
      const kk = a * SIDE + b;
      nb[k][m] = r7(-c * scale * (U(k) * U(kk)));   // grouped so that row and column agree exactly
      col[k][m] = kk;
    });
    diag[k] = r7(d * scale * U(k) * U(k));
  }
  return { diag, nb, col };
}

/** y = A·x in float64 for a plain array x (0-based). */
function tableTimes(T, x) {
  const y = new Float64Array(CELLS);
  for (let k = 0; k < CELLS; k++) {
    let s = T.diag[k] * x[k];
    for (let m = 0; m < 4; m++) s += T.nb[k][m] * x[T.col[k][m]];
    y[k] = s;
  }
  return y;
}

// One table per deck, built on first use and kept on the deck object.
const tableOf = (test) => test.table || (test.table = plateTable(test.plate || {}));

const applyNative = {
  params: [vector('x', 'in'), vector('y', 'out')],
  cost: APPLY_COST,
  costText: `${APPLY_COST.toLocaleString('en-GB')} cycles (${APPLY_PER_CELL} per cell)`,
  description: 'Sets y to A·x for this test’s plate.',
  run(io) {
    const { x, y } = io.args;
    const T = tableOf(io.test);
    if (x.length !== CELLS || y.length !== CELLS) io.fault(`apply: x and y must have ${CELLS} entries; they have ${x.length} and ${y.length}`);
    const xv = [], xs = [];
    for (let i = 0; i < CELLS; i++) { xv.push(x.get(i)); xs.push(x.shadow(i)); }
    const yv = tableTimes(T, xv), ys = tableTimes(T, xs);
    for (let i = 0; i < CELLS; i++) {
      if (!Number.isFinite(yv[i]) || Math.abs(yv[i]) >= 1e300) io.fault(`apply: entry ${i} of A·x is 10^300 or more in size`);
      y.set(i, yv[i], ys[i]);
    }
  },
};

const stencilNative = {
  params: [scalar('k', 'in', 'int'), vector('a', 'out', [5]), vector('j', 'out', [5], 'int')],
  cost: STENCIL_COST,
  costText: `${STENCIL_COST} cycles`,
  description: 'Row k of A: the entries in a, their cell numbers in j (A[k, k] first).',
  run(io) {
    const { k, a, j } = io.args;
    const T = tableOf(io.test);
    const kk = k.value;
    if (!Number.isInteger(kk) || kk < 0 || kk >= CELLS) io.fault(`stencil: no row ${kk}; the rows are 0 to ${CELLS - 1}`);
    a.set(0, T.diag[kk]);
    j.set(0, kk);
    // a neighbour beyond the edge: coefficient 0, and the cell's own index in j
    for (let m = 0; m < 4; m++) { a.set(m + 1, T.nb[kk][m]); j.set(m + 1, T.col[kk][m]); }
  },
};

/** ‖f − A·u‖ / ‖f‖ in float64 from the machine's u and the loaded f. */
function fieldResidual(test, f, u) {
  const Au = tableTimes(tableOf(test), u);
  const r = f.map((x, k) => x - Au[k]);
  const nf = ref.norm2(f);
  return nf === 0 ? Infinity : ref.norm2(r) / nf;
}

const fieldCheck = (tol) => (test, mem, info) => verdict(fieldResidual(test, info.loaded.f, mem.u), tol, 'the residual ‖f − A·u‖ in % of ‖f‖', '', { percent: true });

/** The same measured in common units: each cell's equation divided by √d[k]. */
function unitResidual(test, f, d, u) {
  const Au = tableTimes(tableOf(test), u);
  const r = f.map((x, k) => (x - Au[k]) / Math.sqrt(d[k]));
  const g = f.map((x, k) => x / Math.sqrt(d[k]));
  const ng = ref.norm2(g);
  return ng === 0 ? Infinity : ref.norm2(r) / ng;
}

// ----------------------------------------------------------------------------- loads and plates

const grid = (fn) => { const g = []; for (let i = 1; i <= SIDE; i++) for (let j = 1; j <= SIDE; j++) g.push(fn(i, j)); return g; };
const kgrid = (fn) => Array.from({ length: SIDE }, (_, i) => Array.from({ length: SIDE }, (__, j) => fn(i + 1, j + 1)));

const LETTER_E = [
  '............',
  '............',
  '...#######..',
  '...#........',
  '...#........',
  '...#####....',
  '...#........',
  '...#........',
  '...#######..',
  '............',
  '............',
  '............',
];

const LOADS = {
  rivet: () => grid((i, j) => (i === 6 && j === 6 ? 1 : 0)),
  plates: () => grid((i, j) => (j >= 3 && j <= 10 ? (i === 4 ? 1 : i === 9 ? -1 : 0) : 0)),
  edge: () => grid((i) => (i === 1 ? 1 : 0)),
  letter: () => grid((i, j) => (LETTER_E[i - 1][j - 1] === '#' ? 1 : 0)),
  corners: () => grid((i, j) => ((i === 2 && j === 2) ? 3 : (i === 11 && j === 11) ? -3 : (i === 2 && j === 11) ? 1.5 : 0)),
};

const PLATES = {
  copper: () => ({ kappa: kgrid((i, j) => (i >= 5 && i <= 8 && j >= 5 && j <= 8 ? 4 : 1)) }),
  halves: () => ({ kappa: kgrid((i, j) => (j <= 6 ? 1 : 3)) }),
  ring: () => ({ kappa: kgrid((i, j) => { const r = Math.hypot(i - 6.5, j - 6.5); return r > 3 && r < 4.6 ? 1 : 4; }) }),
};

/** A random load: a few hot and cold spots with 2-figure strengths. */
function randomLoad(rng) {
  const f = Array(CELLS).fill(0);
  const spots = rng.int(2, 5);
  for (let s = 0; s < spots; s++) f[rng.int(0, CELLS - 1)] = round(rng.choice([-1, 1]) * rng.uniform(0.5, 5), 2);
  if (f.every((x) => x === 0)) f[0] = 1;
  return f;
}

/** A random plate: a patch of conductance 1, 2 or 4 (or from ks) in a plate of 1. */
function randomPlate(rng, ks = [1, 2, 4]) {
  const i0 = rng.int(1, 8), j0 = rng.int(1, 8), h = rng.int(2, 5), w = rng.int(2, 5), kin = rng.choice(ks);
  return { kappa: kgrid((i, j) => (i >= i0 && i < i0 + h && j >= j0 && j < j0 + w ? kin : 1)) };
}

/** Last week's figures: a faint load (figures 0.001 and 0.002) over a sheet of old figures, each between 1 and 10 in size. */
const oldSheet = (rng) => grid(() => round(rng.choice([-1, 1]) * rng.uniform(1, 10), 3));
const FAINT_CORNERS = () => LOADS.corners().map((x) => round(x / 1500, 3));

const gridSide = scalar('m', 'in', 'int');
const field = (name, mode) => ({ name, kind: 'vector', type: 'real', shape: ['n'], mode, display: { field: [SIDE, SIDE] } });
const deck = (name, f, extra = {}) => ({ name, dims: { n: CELLS }, ...extra, inputs: { f, m: SIDE, ...(extra.inputs || {}) } });

const n0 = (x) => x.toLocaleString('en-GB');
const PCT = { 1e-2: '1%', 1e-3: '0.1%', 1e-4: '0.01%' };

const FIELDS = `The plate has m = 12 cells a side. Cell (i, j), counting from 0, is entry
m&middot;i + j of each vector (row by row). <code>u</code> may hold old numbers.`;
const RESIDUAL_ACCEPT = (tol) => `The residual's 2-norm (length) &#8214;f &minus; A&middot;u&#8214;
is at most ${PCT[tol]} of &#8214;f&#8214;.`;
const DOMINANT_ROWS = `A is symmetric and diagonally dominant: in each row the diagonal entry is
positive and at least the sum of the absolute values of the other four (to within rounding).`;
const SPD = `A is symmetric positive definite (symmetric, with x&middot;A&middot;x &gt; 0 for every
x &ne; 0): a plate of the IN PLACE kind, times an unknown scale between 0.01 and 100.`;

// The deck that catches a stopping test that ignores the size of f, or a start from the old u.
const FAINT = 'faint load, old u';

// ----------------------------------------------------------------------------- 6.1 RELAX

const RELAX_TOL = 1e-2;
const RELAX_CAP = 500000;

export const SRC = {
  relax: `u[:] = 0
ff = dot(f, f)
for it in range(2000):
    apply(u, r)
    r[:] = f - r
    if dot(r, r) <= 1.6e-5 * ff:
        return
    u += 0.25 * r
`,
};

export const relax = {
  id: 'relax', chapter: 6, order: 1, title: 'RELAX',
  brief: card({
    summary: 'Find the temperatures of a heated plate',
    task: `Solve A&middot;u = f for <code>u</code>, where A is the discrete Laplacian: row k reads
4&middot;u[k] &minus; (sum of u over cell k's four neighbours) = f[k], and a neighbour beyond the
edge counts as 0.`,
    accept: RESIDUAL_ACCEPT(RELAX_TOL),
    limit: `${n0(RELAX_CAP)} cycles per test.`,
    inputs: FIELDS,
  }),
  intro: [
    { name: 'apply(x, y)',
      text: `Sets y to A&middot;x for this test's plate. ${n0(APPLY_COST)} cycles (${APPLY_PER_CELL} per cell).`,
      code: `apply(u, r)\nr[:] = f - r      # the residual f - A u` },
  ],
  hints: [
    `<p>Adding the residual r = f &minus; A&middot;u to u each round overflows on <em>one hot
cell</em>: around the cell, u alternates in sign like a chessboard. That pattern is close to the
eigenvector of A with the largest eigenvalue (7.88), and each round multiplies it by 1 &minus; 7.88 =
&minus;6.88.</p>`,
    `<p>Row k has 4&middot;u[k] on its left, so changing u[k] by r[k] changes that row by
4&middot;r[k], four times too much. Add r/4 instead, which sets each u[k] to the value that solves
its own row with the neighbours as they were (the eigenvalues &lambda; of A lie between 0.12 and
7.88, so each factor 1 &minus; &lambda;/4 is between &minus;0.97 and 0.97).</p>`,
    `<p>Each round: apply(u, r), r = f &minus; r, stop when r&middot;r &le; about
1.6&times;10<sup>&minus;5</sup>&middot;f&middot;f, else u += 0.25&middot;r, starting from u = 0
(on <em>${FAINT}</em> the nonzero entries of f are 0.001 or 0.002 in size and the old u is up to 10,
so keep the stop relative to f&middot;f). This is the Jacobi iteration (Jacobi's method), which
moves each u[k] by r[k]/A[k, k]; with every diagonal entry 4 it is also Richardson iteration with
step 1/4.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['n'],
  memory: [field('f', 'in'), field('u', 'inout'), field('r', 'scratch'), gridSide],
  natives: { apply: applyNative },
  routines: [{ name: 'relax', params: [vector('f', 'in'), vector('u', 'inout'), vector('r', 'scratch'), gridSide], starter: '' }],
  tests(rng) {
    const decks = [
      deck('one hot cell', LOADS.rivet()),
      deck('hot and cold bars', LOADS.plates()),
      deck('hot top row', LOADS.edge()),
      deck('letter E', LOADS.letter()),
      deck(FAINT, FAINT_CORNERS(), { inputs: { u: oldSheet(rng) } }),
    ];
    for (let k = 1; k <= 2; k++) decks.push(deck(`random spots ${k}`, randomLoad(rng)));
    return decks;
  },
  check: fieldCheck(RELAX_TOL),
  limits: { cyclesPerTest: RELAX_CAP },
  par: { cycles: 1468369, size: 8, error: 0.396 },
  // the Bureau's sealed stand-in, filed in the library when the job is skipped
  reference: {
    relax: `# Bureau standard routine: a quarter-step each round, dividing by four afresh; stops on the length of r
u[:] = 0
nf = sqrt(dot(f, f))
for it in range(2000):
    apply(u, r)
    r[:] = f - r
    if sqrt(dot(r, r)) <= 0.004 * nf:
        return
    u += r / 4
`,
  },
  solutions: {
    intended: { sources: { relax: SRC.relax }, expect: 'pass' },
    naive: { sources: { relax: SRC.relax.replace('0.25 * r', 'r') }, expect: 'fail', failsOn: 'one hot cell' },
    'a little too bold': { sources: { relax: SRC.relax.replace('0.25 * r', '0.3 * r') }, expect: 'fail', failsOn: 'one hot cell' },
    'too timid': { sources: { relax: SRC.relax.replace('0.25 * r', '0.1 * r') }, expect: 'fail', failsOn: 'hot top row' },
    'a shade under a quarter': { sources: { relax: SRC.relax.replace('0.25 * r', '0.24 * r') }, expect: 'pass' },
    'divides by four': { sources: { relax: SRC.relax.replace('0.25 * r', 'r / 4') }, expect: 'pass' },
  },
};

// ----------------------------------------------------------------------------- 6.2 IN PLACE

const INPLACE_TOL = 1e-2;
const INPLACE_CAP = 800000;

SRC.inplace = `n = len(f)
u[:] = 0
ff = dot(f, f)
for sweep in range(1000):
    e = 0
    for k in range(n):
        stencil(k, a, j)
        s = f[k] - a[1] * u[j[1]] - a[2] * u[j[2]] - a[3] * u[j[3]] - a[4] * u[j[4]]
        t = s - a[0] * u[k]
        e += t * t
        u[k] = s / a[0]
    if e <= 4e-5 * ff:
        return
`;

const plateDecks = (rng, plates) => {
  const decks = [
    deck('hot cell, copper centre', LOADS.rivet(), { plate: plates.copper }),
    deck('hot top row, two halves', LOADS.edge(), { plate: plates.halves }),
    deck('letter E, ring plate', LOADS.letter(), { plate: plates.ring }),
    deck('hot/cold bars, copper', LOADS.plates(), { plate: plates.copper }),
    deck(FAINT, FAINT_CORNERS(), { plate: plates.halves, inputs: { u: oldSheet(rng) } }),
  ];
  for (let k = 1; k <= 2; k++) decks.push(deck(`random plate ${k}`, randomLoad(rng), { plate: randomPlate(rng) }));
  return decks;
};
const PLATE_SET = () => ({ copper: PLATES.copper(), halves: PLATES.halves(), ring: PLATES.ring() });

export const inPlace = {
  id: 'in-place', chapter: 6, order: 2, title: 'IN PLACE',
  brief: card({
    summary: 'Solve plates of mixed metals with no spare vector',
    task: `Solve A&middot;u = f for <code>u</code> on plates whose cells conduct heat differently,
so the entries of A change from row to row.`,
    accept: RESIDUAL_ACCEPT(INPLACE_TOL),
    limit: `${n0(INPLACE_CAP)} cycles per test.`,
    inputs: `${DOMINANT_ROWS} ${FIELDS}`,
  }),
  intro: [
    { name: 'stencil(k, a, j)',
      text: `Row k of A: a[0] = A[k, k] with j[0] = k, then a[1:] and j[1:] for the four neighbours (a = 0 and j = k beyond the edge). ${STENCIL_COST} cycles.`,
      code: `stencil(13, a, j)   # cell (1, 1)\nt = f[13] - dot(a, [u[i] for i in j])` },
  ],
  hints: [
    `<p>A quarter of each residual, as in RELAX, overflows on <em>hot cell, copper centre</em>:
inside the copper a[0] is 16, not 4. With no spare vector, correct u one cell at a time.</p>`,
    `<p>Cell k's residual is t = f[k] &minus; (a[0]&middot;u[k] + a[1]&middot;u[j[1]] + &hellip; +
a[4]&middot;u[j[4]]), and adding t/a[0] to u[k] makes its row hold exactly. Neighbours already
corrected in this sweep can be used at once.</p>`,
    `<p>Sweep k = 0 to 143: stencil(k, a, j), then u[k] = (f[k] &minus; a[1]&middot;u[j[1]] &minus;
&hellip; &minus; a[4]&middot;u[j[4]]) / a[0]; add up t<sup>2</sup>, taken before each update, over
the sweep, and stop when the sum is below about 4&times;10<sup>&minus;5</sup>&middot;f&middot;f. This
is the Gauss&ndash;Seidel method.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['n'],
  memory: [field('f', 'in'), field('u', 'inout'), vector('a', 'scratch', [5]), vector('j', 'scratch', [5], 'int'), gridSide],
  natives: { stencil: stencilNative },
  routines: [{ name: 'inplace', params: [vector('f', 'in'), vector('u', 'inout'), vector('a', 'scratch', [5]), vector('j', 'scratch', [5], 'int'), gridSide], starter: '' }],
  tests(rng) { return plateDecks(rng, PLATE_SET()); },
  check: fieldCheck(INPLACE_TOL),
  limits: { cyclesPerTest: INPLACE_CAP },
  par: { cycles: 1524087, size: 13, error: 0.316 },
  // the Bureau's sealed stand-in, filed in the library when the job is skipped
  reference: {
    inplace: `# Bureau standard routine: Gauss-Seidel, working each cell's full residual and dividing it by the diagonal afresh
n = len(f)
u[:] = 0
ff = dot(f, f)
for sweep in range(1000):
    e = 0
    for k in range(n):
        stencil(k, a, j)
        t = f[k] - a[0] * u[k] - a[1] * u[j[1]] - a[2] * u[j[2]] - a[3] * u[j[3]] - a[4] * u[j[4]]
        e += t * t
        u[k] += t / a[0]
    if e <= 4e-5 * ff:
        return
`,
  },
  solutions: {
    intended: { sources: { inplace: SRC.inplace }, expect: 'pass' },
    naive: {
      // RELAX's step of 1/4 in place, ignoring the plate's own coefficients
      sources: { inplace: SRC.inplace.replace('        u[k] = s / a[0]\n', '        u[k] += t / 4\n') },
      expect: 'fail', failsOn: 'hot cell, copper centre',
    },
    'skips the edges': {
      // guards the edge with a test on j instead of trusting the 0 coefficient: same result
      sources: { inplace: SRC.inplace.replace('        s = f[k] - a[1] * u[j[1]] - a[2] * u[j[2]] - a[3] * u[j[3]] - a[4] * u[j[4]]\n',
        '        s = f[k]\n        for q in range(1, 5):\n            if j[q] != k:\n                s -= a[q] * u[j[q]]\n') },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 6.3 OVERSHOOT

const OVER_TOL = 1e-3;
const OVER_CAP = 210000;

SRC.overshoot = SRC.inplace.replace('        u[k] = s / a[0]\n', '        u[k] += 1.7 * t / a[0]\n').replace('4e-5 * ff', '3e-7 * ff');

export const overshoot = {
  id: 'overshoot', chapter: 6, order: 3, title: 'OVERSHOOT',
  brief: card({
    summary: 'Solve the mixed plates ten times more accurately',
    task: `Solve A&middot;u = f for <code>u</code> on the plates of IN PLACE, ten times more
accurately.`,
    accept: RESIDUAL_ACCEPT(OVER_TOL),
    limit: `${n0(OVER_CAP)} cycles per test.`,
    inputs: `${DOMINANT_ROWS} ${FIELDS}`,
  }),
  hints: [
    `<p>Your Gauss&ndash;Seidel routine from IN PLACE runs out of cycles at this accuracy. On <em>hot top row, two
halves</em>, a cell in the middle of u moves the same way every sweep and never turns back.</p>`,
    `<p>Each correction t/a[0] falls short, because the neighbours it uses are still short
themselves. A longer step, u[k] += &omega;&middot;t/a[0] with &omega; between 1 and 2, gets there in
fewer sweeps.</p>`,
    `<p>&omega; from 1.6 to 1.8 works on these plates: 1 is Gauss&ndash;Seidel again, 1.3 is too
slow, and 2 or more never settles; stop when the sum of t<sup>2</sup> is below about
3&times;10<sup>&minus;7</sup>&middot;f&middot;f. This is successive over-relaxation (SOR) with
relaxation factor &omega;.</p>`,
  ],
  precision: P, features: ['acc'], library: ['inplace'], dims: ['n'],
  memory: [field('f', 'in'), field('u', 'inout'), vector('a', 'scratch', [5]), vector('j', 'scratch', [5], 'int'), gridSide],
  natives: { stencil: stencilNative },
  routines: [{ name: 'overshoot', params: [vector('f', 'in'), vector('u', 'inout'), vector('a', 'scratch', [5]), vector('j', 'scratch', [5], 'int'), gridSide], starter: '' }],
  tests(rng) { return plateDecks(rng, PLATE_SET()); },
  check: fieldCheck(OVER_TOL),
  limits: { cyclesPerTest: OVER_CAP },
  par: { cycles: 661495, size: 13, error: 0.321 },
  // the Bureau's sealed stand-in, filed in the library when the job is skipped
  reference: {
    overshoot: `# Bureau standard routine: over-relaxed sweeps at a bold omega of 1.8, chosen for the hardest plates
n = len(f)
u[:] = 0
ff = dot(f, f)
for sweep in range(1000):
    e = 0
    for k in range(n):
        stencil(k, a, j)
        s = f[k] - a[1] * u[j[1]] - a[2] * u[j[2]] - a[3] * u[j[3]] - a[4] * u[j[4]]
        t = s - a[0] * u[k]
        e += t * t
        u[k] += 1.8 * t / a[0]
    if e <= 3e-7 * ff:
        return
`,
  },
  solutions: {
    intended: { sources: { overshoot: SRC.overshoot }, expect: 'pass' },
    naive: { sources: { overshoot: SRC.inplace.replace('4e-5 * ff', '3e-7 * ff') }, expect: 'fail', failsOn: 'hot top row, two halves' },
    'library, then stop': { sources: { overshoot: 'inplace(f, u, a, j, m)\n' }, expect: 'fail', failsOn: 'hot cell, copper centre' },
    'omega 1.6': { sources: { overshoot: SRC.overshoot.replace('1.7 * t', '1.6 * t') }, expect: 'pass' },
    'omega 1.8': { sources: { overshoot: SRC.overshoot.replace('1.7 * t', '1.8 * t') }, expect: 'pass' },
    'omega 1.3': { sources: { overshoot: SRC.overshoot.replace('1.7 * t', '1.3 * t') }, expect: 'fail', failsOn: 'hot cell, copper centre' },
    'omega 2': { sources: { overshoot: SRC.overshoot.replace('1.7 * t', '2.0 * t') }, expect: 'fail', failsOn: 'hot top row, two halves' },
  },
};

// ----------------------------------------------------------------------------- 6.4 DOWNHILL

const DOWN_TOL = 1e-2;
const DOWN_CAP = 950000;

SRC.downhill = `u[:] = 0
ff = dot(f, f)
apply(u, r)
r[:] = f - r
for it in range(2000):
    rr = dot(r, r)
    if rr <= 1.6e-5 * ff:
        return
    apply(r, w)
    alpha = rr / dot(r, w)
    u += alpha * r
    r -= alpha * w
`;

/** DOWNHILL's plates: tables of moderate spread, at scales a hundredfold apart. */
function gentleDecks(rng) {
  const decks = [
    deck('hot cell, scale 50', LOADS.rivet(), { plate: { scale: 50 } }),
    deck('hot top row, scale 0.02', LOADS.edge(), { plate: { scale: 0.02 } }),
    deck('letter E, scale 0.5', LOADS.letter(), { plate: { scale: 0.5 } }),
    deck('hot/cold bars, scale 4', LOADS.plates(), { plate: { scale: 4 } }),
    deck(FAINT, FAINT_CORNERS(), { plate: { kappa: kgrid((i, j) => (j <= 6 ? 1 : 2)), scale: 0.3 }, inputs: { u: oldSheet(rng) } }),
  ];
  for (let k = 1; k <= 2; k++) decks.push(deck(`random plate ${k}`, randomLoad(rng), { plate: { ...randomPlate(rng, [1, 2]), scale: round(10 ** rng.uniform(-2, 2), 1) } }));
  return decks;
}

/** Plates with their scale: copper ×50, halves ×0.02, and so on. */
function scaledDecks(rng) {
  const decks = [
    deck('hot cell, scale 50', LOADS.rivet(), { plate: { ...PLATES.copper(), scale: 50 } }),
    deck('hot top row, scale 0.02', LOADS.edge(), { plate: { ...PLATES.halves(), scale: 0.02 } }),
    deck('letter E, ring plate', LOADS.letter(), { plate: PLATES.ring() }),
    deck('hot/cold bars, scale 4', LOADS.plates(), { plate: { scale: 4 } }),
    deck(FAINT, FAINT_CORNERS(), { plate: { ...PLATES.halves(), scale: 0.3 }, inputs: { u: oldSheet(rng) } }),
  ];
  for (let k = 1; k <= 2; k++) decks.push(deck(`random plate ${k}`, randomLoad(rng), { plate: { ...randomPlate(rng), scale: round(10 ** rng.uniform(-2, 2), 1) } }));
  return decks;
}

export const downhill = {
  id: 'downhill', chapter: 6, order: 4, title: 'DOWNHILL',
  brief: card({
    summary: 'Solve plates of unknown material and scale',
    task: `Solve A&middot;u = f for <code>u</code> on plates of unknown material and scale.`,
    accept: RESIDUAL_ACCEPT(DOWN_TOL),
    limit: `${n0(DOWN_CAP)} cycles per test.`,
    inputs: `${SPD} ${FIELDS}`,
  }),
  hints: [
    `<p>Your Jacobi routine <code>relax</code> overflows on <em>hot cell, scale 50</em> (diagonal 200) and
runs out of cycles on <em>hot top row, scale 0.02</em> (diagonal 0.08): a step of a quarter of r is
50 times too long on one and 50 times too short on the other.</p>`,
    `<p>As A is symmetric positive definite, u is the lowest point of E(u) =
&frac12;u&middot;(A&middot;u) &minus; f&middot;u, and r = f &minus; A&middot;u is minus the
gradient of E, the direction in which E falls fastest. Along u + t&middot;r, E is lowest at t =
(r&middot;r)/(r&middot;(A&middot;r)).</p>`,
    `<p>Each step: apply(r, w), t = (r&middot;r)/(r&middot;w), u += t&middot;r, r &minus;= t&middot;w,
so one call of <code>apply</code> per step after r = f &minus; A&middot;u at the start; stop when
r&middot;r &le; about 1.6&times;10<sup>&minus;5</sup>&middot;f&middot;f. This is the method of
steepest descent.</p>`,
  ],
  precision: P, features: ['acc'], library: ['relax'], dims: ['n'],
  memory: [field('f', 'in'), field('u', 'inout'), field('r', 'scratch'), field('w', 'scratch'), gridSide],
  natives: { apply: applyNative },
  routines: [{ name: 'downhill', params: [vector('f', 'in'), vector('u', 'inout'), vector('r', 'scratch'), vector('w', 'scratch'), gridSide], starter: '' }],
  tests(rng) { return gentleDecks(rng); },
  check: fieldCheck(DOWN_TOL),
  limits: { cyclesPerTest: DOWN_CAP },
  par: { cycles: 2110572, size: 12, error: 0.396 },
  // the Bureau's sealed stand-in, filed in the library when the job is skipped
  reference: {
    downhill: `# Bureau standard routine: steepest descent, recomputing the residual from scratch every 4 steps
u[:] = 0
ff = dot(f, f)
apply(u, r)
r[:] = f - r
for it in range(1, 2001):
    rr = dot(r, r)
    if rr <= 1.6e-5 * ff:
        return
    apply(r, w)
    alpha = rr / dot(r, w)
    u += alpha * r
    if it % 4 == 0:
        apply(u, r)
        r[:] = f - r
    else:
        r -= alpha * w
`,
  },
  solutions: {
    intended: { sources: { downhill: SRC.downhill }, expect: 'pass' },
    naive: { sources: { downhill: 'relax(f, u, r, m)\n' }, expect: 'fail', failsOn: 'hot cell, scale 50' },
    'smallest residual each step': {
      // the step that minimises |r − t·A·r| instead: also sound
      sources: { downhill: SRC.downhill.replace('    alpha = rr / dot(r, w)\n', '    alpha = dot(r, w) / dot(w, w)\n') },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 6.5 TWO DIRECTIONS

const TWO_TOL = 1e-4;
const TWO_CAP = 340000;

SRC.twodirections = `u[:] = 0
ff = dot(f, f)
apply(u, r)
r[:] = f - r
p[:] = 0
for it in range(2000):
    rr = dot(r, r)
    if rr <= 9e-10 * ff:
        return
    apply(r, w)
    apply(p, q)
    arr = dot(r, w)
    arp = dot(p, w)
    app = dot(p, q)
    rp = dot(r, p)
    det = arr * app - arp * arp
    if det <= 1e-6 * arr * app:
        a = rr / arr
        b = 0
    else:
        a = (rr * app - rp * arp) / det
        b = (rp * arr - rr * arp) / det
    p[:] = a * r + b * p
    u += p
    r[:] = r - a * w - b * q
`;

export const twoDirections = {
  id: 'two-directions', chapter: 6, order: 5, title: 'TWO DIRECTIONS',
  brief: card({
    summary: 'Solve the unknown plates a hundred times more accurately',
    task: `Solve A&middot;u = f for <code>u</code> on plates of the DOWNHILL kind, a hundred times
more accurately.`,
    accept: RESIDUAL_ACCEPT(TWO_TOL),
    limit: `${n0(TWO_CAP)} cycles per test.`,
    inputs: `${SPD} ${FIELDS}`,
  }),
  hints: [
    `<p>Your steepest-descent routine from DOWNHILL runs out of cycles at this accuracy: on <em>hot
top row, scale 0.02</em> r&middot;r falls fast, then slowly, and each step points almost the same way
as the one two steps before, so the path zigzags. The number of steps grows with the condition number
of A (for a symmetric positive definite A, its largest eigenvalue divided by its smallest).</p>`,
    `<p>Look for the lowest point of E on the plane u + a&middot;r + b&middot;p, where p is the last
step, instead of on the line u + t&middot;r. Setting E's slopes in a and b to zero gives two linear
equations.</p>`,
    `<p>With w = A&middot;r and q = A&middot;p (two calls of <code>apply</code>), solve
a&middot;(r&middot;w) + b&middot;(p&middot;w) = r&middot;r and a&middot;(p&middot;w) +
b&middot;(p&middot;q) = r&middot;p, then p = a&middot;r + b&middot;p, u += p, r &minus;= a&middot;w +
b&middot;q. On the first step (p = 0), or when (r&middot;w)(p&middot;q) &minus; (p&middot;w)<sup>2</sup>
&lt; 10<sup>&minus;6</sup>&middot;(r&middot;w)(p&middot;q), use a = (r&middot;r)/(r&middot;w), b = 0;
stop when r&middot;r &le; about 9&times;10<sup>&minus;10</sup>&middot;f&middot;f.</p>`,
  ],
  precision: P, features: ['acc'], library: ['downhill'], dims: ['n'],
  memory: [field('f', 'in'), field('u', 'inout'), field('r', 'scratch'), field('p', 'scratch'), field('w', 'scratch'), field('q', 'scratch'), gridSide],
  natives: { apply: applyNative },
  routines: [{ name: 'twodirections', params: [vector('f', 'in'), vector('u', 'inout'), vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch'), vector('q', 'scratch'), gridSide], starter: '' }],
  tests(rng) { return scaledDecks(rng); },
  check: fieldCheck(TWO_TOL),
  limits: { cyclesPerTest: TWO_CAP },
  par: { cycles: 1262282, size: 24, error: 0.385 },
  // the Bureau's sealed stand-in, filed in the library when the job is skipped
  reference: {
    twodirections: `# Bureau standard routine: two-direction search, residual recomputed from scratch each step, r.Ap and p.Ar taken separately
u[:] = 0
p[:] = 0
for it in range(2000):
    apply(u, r)
    r[:] = f - r
    rr = dot(r, r)
    if sqrt(rr) <= 2e-5 * sqrt(dot(f, f)):
        return
    apply(r, w)
    apply(p, q)
    arr = dot(r, w)
    arp = (dot(p, w) + dot(r, q)) / 2
    app = dot(p, q)
    rp = dot(r, p)
    det = arr * app - arp * arp
    if det <= 1e-6 * arr * app:
        a = rr / arr
        b = 0
    else:
        a = (rr * app - rp * arp) / det
        b = (rp * arr - rr * arp) / det
    p[:] = a * r + b * p
    u += p
`,
  },
  solutions: {
    intended: { sources: { twodirections: SRC.twodirections }, expect: 'pass' },
    naive: { sources: { twodirections: SRC.downhill.replace('1.6e-5 * ff', '9e-10 * ff') }, expect: 'fail', failsOn: 'hot top row, scale 0.02' },
  },
};

// ----------------------------------------------------------------------------- 6.6 CONJUGATE

const CG_TOL = 1e-4;
const CG_CAP = 195000;

SRC.conjugate = `u[:] = 0
ff = dot(f, f)
apply(u, r)
r[:] = f - r
p[:] = r
rr = dot(r, r)
for it in range(2000):
    if rr <= 9e-10 * ff:
        return
    apply(p, w)
    alpha = rr / dot(p, w)
    u += alpha * p
    r -= alpha * w
    rn = dot(r, r)
    p[:] = r + (rn / rr) * p
    rr = rn
`;

export const conjugate = {
  id: 'conjugate', chapter: 6, order: 6, title: 'CONJUGATE',
  brief: card({
    summary: 'Solve the unknown plates as accurately, with less memory',
    task: `Solve A&middot;u = f for <code>u</code> as in TWO DIRECTIONS, with one scratch vector
fewer.`,
    accept: RESIDUAL_ACCEPT(CG_TOL),
    limit: `${n0(CG_CAP)} cycles per test.`,
    inputs: `${SPD} ${FIELDS}`,
  }),
  hints: [
    `<p>TWO DIRECTIONS keeps four scratch vectors (r, p, A&middot;r and A&middot;p), and here there are
three. Steepest descent fits, but at this accuracy it runs out of cycles on <em>hot cell, scale
50</em>.</p>`,
    `<p>With w = A&middot;p, take the next direction as r + &beta;&middot;p, with &beta; chosen so
that (r + &beta;&middot;p)&middot;w = 0. Then one line search along it does the work of the plane search of TWO
DIRECTIONS, and needs only one call of <code>apply</code>.</p>`,
    `<p>Start with r = f &minus; A&middot;u and p = r; each step, with w = A&middot;p:
t = (r&middot;r)/(p&middot;w), u += t&middot;p, r &minus;= t&middot;w, &beta; = (new r&middot;r)/(old
r&middot;r), p = r + &beta;&middot;p, and stop when r&middot;r &le; about
9&times;10<sup>&minus;10</sup>&middot;f&middot;f. Each new p is A-conjugate to the last
(p<sub>new</sub>&middot;A&middot;p<sub>old</sub> = 0): this is the conjugate gradient method.</p>`,
  ],
  precision: P, features: ['acc'], library: ['downhill', 'twodirections'], dims: ['n'],
  memory: [field('f', 'in'), field('u', 'inout'), field('r', 'scratch'), field('p', 'scratch'), field('w', 'scratch'), gridSide],
  natives: { apply: applyNative },
  routines: [{ name: 'conjugate', params: [vector('f', 'in'), vector('u', 'inout'), vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch'), gridSide], starter: '' }],
  tests(rng) { return scaledDecks(rng); },
  check: fieldCheck(CG_TOL),
  limits: { cyclesPerTest: CG_CAP },
  par: { cycles: 675416, size: 16, error: 0.33 },
  // the Bureau's sealed stand-in, filed in the library when the job is skipped
  reference: {
    conjugate: `# Bureau standard routine: conjugate directions; residual recomputed from scratch every second step, |f| remeasured at each test
u[:] = 0
apply(u, r)
r[:] = f - r
p[:] = r
rr = dot(r, r)
for it in range(1, 2001):
    if sqrt(rr) <= 3e-5 * sqrt(dot(f, f)):
        return
    apply(p, w)
    alpha = rr / dot(p, w)
    u += alpha * p
    if it % 2 == 0:
        apply(u, r)
        r[:] = f - r
    else:
        r -= alpha * w
    rn = dot(r, r)
    p[:] = r + (rn / rr) * p
    rr = rn
`,
  },
  solutions: {
    intended: { sources: { conjugate: SRC.conjugate }, expect: 'pass' },
    naive: { sources: { conjugate: SRC.downhill.replace('1.6e-5 * ff', '9e-10 * ff') }, expect: 'fail', failsOn: 'hot top row, scale 0.02' },
  },
};

// ----------------------------------------------------------------------------- 6.7 ★ PRECONDITION

const PRE_TOL = 1e-4;
const PRE_CAP = 170000;

SRC.precondition = `n = len(f)
u[:] = 0
for k in range(n):
    z[k] = f[k] / d[k]
ff = dot(f, z)
apply(u, r)
r[:] = f - r
for k in range(n):
    z[k] = r[k] / d[k]
p[:] = z
rz = dot(r, z)
for it in range(2000):
    if rz <= 9e-10 * ff:
        return
    apply(p, w)
    alpha = rz / dot(p, w)
    u += alpha * p
    r -= alpha * w
    for k in range(n):
        z[k] = r[k] / d[k]
    rn = dot(r, z)
    p[:] = z + (rn / rz) * p
    rz = rn
`;

/** Cell units: each cell's equation and unknown recorded in its own units. */
const unitsBy = (fn) => grid(fn).map((x) => round(x, 2));

function unitDecks(rng) {
  const decks = [
    deck('units grow by column', LOADS.rivet(), { plate: { units: unitsBy((i, j) => 3 ** (j - 6.5)) } }),
    deck('copper, random units', LOADS.edge(), { plate: { ...PLATES.copper(), units: unitsBy(() => 10 ** rng.uniform(-2, 2)) } }),
    deck('ring plate, random units', LOADS.letter(), { plate: { ...PLATES.ring(), units: unitsBy(() => 10 ** rng.uniform(-1.5, 1.5)) } }),
    deck('copper, common units', LOADS.plates(), { plate: PLATES.copper() }),
    deck(FAINT, FAINT_CORNERS(), { plate: { ...PLATES.halves(), units: unitsBy(() => 10 ** rng.uniform(-1, 1)) }, inputs: { u: oldSheet(rng) } }),
    deck('one cell in large units', LOADS.rivet(), { plate: { units: grid((i, j) => (i === 6 && j === 6 ? 1000 : 0.001)) } }),
  ];
  for (let k = 1; k <= 2; k++) decks.push(deck(`random plate ${k}`, randomLoad(rng), { plate: { ...randomPlate(rng), units: unitsBy(() => 10 ** rng.uniform(-1, 1)) } }));
  for (const dk of decks) dk.inputs.d = Array.from(tableOf(dk).diag);
  return decks;
}

export const precondition = {
  id: 'precondition', chapter: 6, order: 7, title: 'MIXED UNITS', optional: true,
  brief: card({
    summary: 'Solve plates whose cells are in different units',
    task: `Solve A&middot;u = f for <code>u</code>, where each cell's row and column of A are in
that cell's own units.`,
    accept: `With entry k of each divided by &radic;d[k], the residual f &minus; A&middot;u has 2-norm
at most ${PCT[PRE_TOL]} of the 2-norm of f.`,
    limit: `${n0(PRE_CAP)} cycles per test.`,
    inputs: `d[k] = A[k, k] &gt; 0. A = S&middot;A<sub>0</sub>&middot;S, where A<sub>0</sub> is an
IN PLACE plate and S is diagonal, with S[k, k] (cell k's units) between 0.001 and 1000. So A is
symmetric positive definite (symmetric, with x&middot;A&middot;x &gt; 0 for every x &ne; 0).
${FIELDS}`,
    detail: `<p>&#8214;g&#8214; &le; 10<sup>&minus;4</sup>&middot;&#8214;h&#8214;, where g[k] = (f &minus; A&middot;u)[k] / &radic;d[k],
h[k] = f[k] / &radic;d[k], and &#8214;x&#8214; is the 2-norm (length) of x.</p>`,
  }),
  hints: [
    `<p>Your conjugate gradient routine <code>conjugate</code> solves <em>copper, common units</em>, but runs out of
cycles on <em>units grow by column</em>, where each column of cells is in units 3 times larger than
the last: d runs from about 0.00002 to 700,000.</p>`,
    `<p>Dividing each row by &radic;d[k] and taking &radic;d[k]&middot;u[k] as the unknown makes every
diagonal entry 1 and keeps A symmetric; the scaled matrix is the same whatever the units, so its
condition number does not depend on them. Written back in the original units, that is
conjugate gradients with z (z[k] = r[k]/d[k]) wherever it builds a direction from r.</p>`,
    `<p>Start with z[k] = r[k]/d[k] and p = z; each step t = (r&middot;z)/(p&middot;A&middot;p),
update u and r, recompute z, &beta; = (new r&middot;z)/(old r&middot;z), p = z + &beta;&middot;p,
and stop when r&middot;z (which is &#8214;g&#8214;<sup>2</sup> from the card) is below about
9&times;10<sup>&minus;10</sup>&middot;f&middot;(f/d), since against f&middot;f it stops too early
on <em>one cell in large units</em>. This is preconditioned conjugate gradients, with the diagonal of A
as the preconditioner (the Jacobi preconditioner).</p>`,
  ],
  precision: P, features: ['acc'], library: ['conjugate'], dims: ['n'],
  memory: [field('f', 'in'), field('d', 'in'), field('u', 'inout'), field('r', 'scratch'), field('p', 'scratch'), field('w', 'scratch'), field('z', 'scratch'), gridSide],
  natives: { apply: applyNative },
  routines: [{ name: 'precondition', params: [vector('f', 'in'), vector('d', 'in'), vector('u', 'inout'), vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch'), vector('z', 'scratch'), gridSide], starter: '' }],
  tests(rng) { return unitDecks(rng); },
  check(test, mem, info) {
    return verdict(unitResidual(test, info.loaded.f, info.loaded.d, mem.u), PRE_TOL, 'the residual scaled by 1/√d, in % of f scaled the same way', '', { percent: true });
  },
  limits: { cyclesPerTest: PRE_CAP },
  par: { cycles: 769024, size: 23, error: 0.299 },
  // the Bureau's sealed stand-in, filed in the library when the job is skipped
  reference: {
    precondition: `# Bureau standard routine: diagonally scaled conjugate directions; residual recomputed from scratch on three steps in every four
n = len(f)
u[:] = 0
for k in range(n):
    z[k] = f[k] / d[k]
ff = dot(f, z)
apply(u, r)
r[:] = f - r
for k in range(n):
    z[k] = r[k] / d[k]
p[:] = z
rz = dot(r, z)
for it in range(1, 2001):
    if rz <= 9e-10 * ff:
        return
    apply(p, w)
    alpha = rz / dot(p, w)
    u += alpha * p
    if it % 4 != 0:
        apply(u, r)
        r[:] = f - r
    else:
        r -= alpha * w
    for k in range(n):
        z[k] = r[k] / d[k]
    rn = dot(r, z)
    p[:] = z + (rn / rz) * p
    rz = rn
`,
  },
  solutions: {
    intended: { sources: { precondition: SRC.precondition }, expect: 'pass' },
    naive: { sources: { precondition: 'conjugate(f, u, r, p, w, m)\n' }, expect: 'fail', failsOn: 'units grow by column' },
    'measured against |f|': {
      // the weighted residual compared with the plain size of the load
      sources: { precondition: SRC.precondition.replace('ff = dot(f, z)', 'ff = dot(f, f)') },
      expect: 'fail', failsOn: 'one cell in large units',
    },
    'stops on the plain residual': {
      sources: { precondition: SRC.precondition.replace('rz <= 9e-10 * ff', 'dot(r, r) <= 9e-10 * dot(f, f)') },
      expect: 'fail', failsOn: 'one cell in large units',
    },
  },
};

// Two half-repairs every job keeps as expected failures: starting from the old figures on the sheet,
// and a stopping test that ignores the size of the load (both caught by a faint load over old figures).
for (const job of [relax, inPlace, overshoot, downhill, twoDirections, conjugate, precondition]) {
  const name = job.routines[0].name, src = job.solutions.intended.sources[name];
  // IN PLACE and OVERSHOOT have the budget to work off the old sheet: slower, but sound there
  const roomy = job === inPlace || job === overshoot;
  job.solutions['trusts last week’s figures'] = roomy
    ? { sources: { [name]: src.replace('u[:] = 0\n', '') }, expect: 'pass' }
    : { sources: { [name]: src.replace('u[:] = 0\n', '') }, expect: 'fail', failsOn: FAINT };
  job.solutions['a fixed threshold'] = { sources: { [name]: src.replaceAll(' * ff', '') }, expect: 'fail', failsOn: FAINT };
}

/** For the chapter tests: the deck's coefficient table and its product with a plain array. */
export const plate = { tableOf, tableTimes, SIDE, CELLS };

export const jobs = [relax, inPlace, overshoot, downhill, twoDirections, conjugate, precondition];
