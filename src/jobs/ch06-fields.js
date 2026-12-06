// Chapter 6 · Fields (Mark IV, 7 digits): iterative methods on operators too large to store.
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
  id: 'ch6', number: 6, title: 'Fields', machine: 'Mark IV', precision: P,
  intro: `<p>Every job in this chapter solves A&middot;u = f for a square plate cut into
12 &times; 12 = 144 cells. A <b>field</b> is a vector of 144 numbers, one for each cell; memory shows
each field as a 12 &times; 12 picture. <code>u</code> is the temperature of each cell and
<code>f</code> is the heat put into it. Each cell's equation involves only that cell and its four
neighbours, so A is a 144 &times; 144 matrix with at most 5 nonzero entries in each row (672 in
all).</p>
<p>A is never stored, so you cannot eliminate. You reach it only through Bureau routines:
<code>apply</code> multiplies a field by A, and on some jobs <code>stencil</code> gives you one row
of A. Every method in this chapter therefore starts from a guess for u, measures how far A&middot;u
is from f, corrects u, and repeats until the error is small enough.</p>
<p>The machine is still the Mark IV: 7 significant digits, the vector unit and the
accumulator.</p>`,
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
  run(io) {
    const { x, y } = io.args;
    const T = tableOf(io.test);
    if (x.length !== CELLS || y.length !== CELLS) io.fault(`apply needs fields of ${CELLS} numbers`);
    const xv = [], xs = [];
    for (let i = 0; i < CELLS; i++) { xv.push(x.get(i)); xs.push(x.shadow(i)); }
    const yv = tableTimes(T, xv), ys = tableTimes(T, xs);
    for (let i = 0; i < CELLS; i++) {
      if (!Number.isFinite(yv[i]) || Math.abs(yv[i]) >= 1e300) io.fault('apply: the result is too large to store');
      y.set(i, yv[i], ys[i]);
    }
  },
};

const stencilNative = {
  params: [scalar('k', 'in', 'int'), vector('a', 'out', [5]), vector('j', 'out', [5], 'int')],
  cost: STENCIL_COST,
  costText: `${STENCIL_COST} cycles`,
  run(io) {
    const { k, a, j } = io.args;
    const T = tableOf(io.test);
    const kk = k.value;
    if (!Number.isInteger(kk) || kk < 0 || kk >= CELLS) io.fault(`stencil: there is no row ${kk}; the rows are numbered 0 to ${CELLS - 1}`);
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

const fieldCheck = (tol) => (test, mem, info) => verdict(fieldResidual(test, info.loaded.f, mem.u), tol, 'the length of the residual f − A·u, in % of the length of f,', '', { percent: true });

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
const PCT = { 1e-2: '1 %', 1e-3: '0.1 %', 1e-4: '0.01 %' };

const CELLS_TEXT = `<code>f</code> and <code>u</code>: fields of <code>n</code> = 144 numbers, one for each
cell of a 12 &times; 12 plate; <code>m</code> = 12 is the number of cells along a side. Counting rows
and columns from 0, cell (i, j) is entry 12&middot;i + j, so the cells are numbered row by row. Every entry of <code>f</code>, and of any old numbers in
<code>u</code>, is zero or between 0.001 and 10 in size. <code>f</code> is not all zero.
<code>u</code> may hold old numbers when your routine starts.`;
const RESIDUAL_ACCEPT = (tol) => `|f &minus; A&middot;u| &le; ${tol} &times; |f|, where |x| is the
length of a field x (the square root of the sum of the squares of its entries), A is the plate's
matrix, and f is the field as loaded.`;
const RESIDUAL_PLAIN = (tol) => `The residual f &minus; A&middot;u must be no longer than ${PCT[tol]}
of the length of <code>f</code>. For each cell, the residual is how far its equation is from
holding.`;
const APPLY_NOTE = `You may call <code>apply(x, y)</code>, a Bureau routine that sets the field y to
A&middot;x (${n0(APPLY_COST)} cycles).`;
const applyBudget = (cap) => `At most ${n0(cap)} cycles on each deck. One call of <code>apply</code>
costs ${n0(APPLY_COST)} of them.`;

// Tips shared by the chapter's jobs.
const FAINT = 'faint load, old u';
const faintTip = (stop) => ({
  id: 'faint-load', on: 'run', deck: FAINT, passed: false,
  html: `On <em>${FAINT}</em> the load f is faint (its entries are 0.001 and 0.002 in size), and
<code>u</code> starts with old numbers between 1 and 10 in size. Start from u = 0, which is much
closer to the answer. Stop on a test that compares the residual with the size of f, such as ${stop}, not on a
fixed number.`,
});
const capTip = (cap, text) => ({
  id: 'cycle-cap', on: 'fault', kind: 'cycle-cap',
  html: `Your routine used up the ${n0(cap)} cycles on this deck. ${text}`,
});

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
    ret: `Solve A&middot;u = f for <code>u</code>, the temperature of every cell.`,
    budget: applyBudget(RELAX_CAP),
    given: `${CELLS_TEXT} <code>r</code> is a spare field. A is the 144 &times; 144 matrix of the
plate's equations: 4 on the diagonal, and &minus;1 for each of a cell's neighbours. A is not
stored; you reach it only through <code>apply</code>.`,
    accept: RESIDUAL_ACCEPT(RELAX_TOL),
    acceptPlain: RESIDUAL_PLAIN(RELAX_TOL),
    note: `${APPLY_NOTE} Filed in the library as <code>relax(f, u, r, m)</code>.`,
    from: 'Electrical Research Association, heating section',
    body: `<p>A square plate is held at temperature zero round its edge and heated at some of its
cells. We want the temperature of every cell once the plate has settled. For each cell, the
settled temperatures satisfy</p>
<p class="formula">4&middot;u(cell) &minus; (sum of u over its four neighbours) = f(cell),</p>
<p>where f(cell) is the heat put into the cell, and a neighbour beyond the edge counts as 0. The
144 equations together are A&middot;u = f.</p>`,
  }),
  hints: [
    `<p>A first try is to compute the residual r = f &minus; A&middot;u (how far each cell's
equation is from holding) and add it to u, round after round. That stops with an overflow fault on
every deck. Step through the deck <em>one hot cell</em> (one cell near the middle heated, no
others) and watch the picture of <code>u</code>: around the hot cell the numbers alternate in sign
like a chessboard, and the pattern grows about 7 times larger each round.</p>`,
    `<p>Each cell's equation has 4&middot;u(cell) on its left side. Holding the neighbours
fixed, changing u(cell) by r(cell) changes the left side by 4&middot;r(cell), four times the change
that would make the equation hold. The neighbours change in the same round too. Where the error
alternates in sign from cell to cell, as in the chessboard pattern, their changes push the same
way, so the overshoot is larger still. The error changes sign from round to round and grows instead
of shrinking.</p>`,
    `<p>Add a quarter of the residual instead: u &larr; u + r/4. This is the same as solving each
cell's equation for its own temperature, using the neighbours' values from the last round:
u(cell) &larr; (f(cell) + sum of the neighbours) / 4 (Jacobi's method). Correcting u over and over
by a multiple of its residual is called <b>relaxation</b>. A step larger than about 0.254 makes the
chessboard pattern grow, and a step of 0.1 is too slow to finish within the budget. Each round
needs one call of <code>apply</code> to get A&middot;u. Start from u = 0, and stop when |r| is below
about 0.4 % of |f|, that is, when r&middot;r &le; 1.6 &times; 10<sup>&minus;5</sup> &times;
f&middot;f.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'relax:apply', manual: 'calls',
        html: `<code>apply(x, y)</code> is a Bureau routine that you cannot read. It sets the field y to
A&middot;x and costs ${n0(APPLY_COST)} cycles (${APPLY_PER_CELL} per cell). You call it like one of
your own routines.`,
        code: `apply(f, r)       # now r holds A times f\ns = dot(r, r)` },
      { id: 'return', manual: 'control',
        html: `<code>return</code> leaves the routine at once, even from inside a loop.`,
        code: `for it in range(100):\n    if it > 50:\n        return` },
      { id: 'div-mod', manual: 'builtins',
        html: `<code>a // b</code> and <code>a % b</code> are the whole-number quotient and
remainder of two integers. They turn a cell number into a row and a column.`,
        code: `c = 29\ni = c // m     # row 2\nk = c % m      # column 5` },
    ],
    tips: [
      faintTip('r&middot;r &le; (a small number) &times; f&middot;f'),
      capTip(RELAX_CAP, `A round with one call of <code>apply</code> costs about 2,000 cycles, so the
budget allows about 250 rounds.`),
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n'],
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

const STENCIL_TEXT = `<code>stencil(k, a, j)</code> (${STENCIL_COST} cycles), a Bureau routine that
fetches row k of A: a[0] = A[k, k] and j[0] = k; a[1] to a[4] are the entries for the cell's four
neighbours (north, south, west, east), and j[1] to j[4] are those neighbours' cell numbers. For a
neighbour beyond the edge, the entry is 0 and its j is k.`;

const INPLACE_GIVEN = `${CELLS_TEXT} <code>a</code> (5 numbers) and <code>j</code> (5 integers) are
spare; there is no spare field. Each cell has a conductance between 1 and 4. A face between two
neighbouring cells conducts with the mean of their two conductances, and a face on the plate's edge
with the cell's own. The entry of A linking two neighbours is minus their face's conductance, and a
cell's diagonal entry is the sum over its four faces. So A is symmetric and has an inverse, and in
every row the diagonal entry is positive and at least the sum of the sizes of the other four (to
within rounding: A's entries are held to 7 significant digits). A is not stored; you reach it only
through <code>stencil</code>.`;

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
    ret: `Solve A&middot;u = f for <code>u</code>, the temperature of every cell.`,
    budget: `At most ${n0(INPLACE_CAP)} cycles on each deck. One call of <code>stencil</code> costs
${STENCIL_COST} of them.`,
    given: INPLACE_GIVEN,
    accept: RESIDUAL_ACCEPT(INPLACE_TOL),
    acceptPlain: RESIDUAL_PLAIN(INPLACE_TOL),
    note: `You may call ${STENCIL_TEXT} Filed in the library as <code>inplace(f, u, a, j, m)</code>.`,
    from: 'Electrical Research Association, heating section (second card)',
    body: `<p>These plates are not uniform: some have a copper insert, a ring of a poorer metal, or two
halves of different metals. Each cell's equation still involves only its four neighbours, but the
entries of A differ from cell to cell, and you can get them only from <code>stencil</code>.</p>
<p>Memory is short this week: you have <code>u</code>, <code>f</code> and the two 5-entry vectors
<code>a</code> and <code>j</code>, and no other field.</p>`,
  }),
  hints: [
    `<p>With no spare field you cannot hold a whole residual, so you must correct u one cell at a
time and write each new value straight into <code>u</code>. If you correct each cell by a quarter
of its residual, as in RELAX, the deck <em>hot cell, copper centre</em> (a 4 &times; 4 copper insert
of conductance 4 in the middle of the plate) stops with an overflow fault. Call
<code>stencil</code> for a cell inside the copper and look at a[0]: it is 16, not 4.</p>`,
    `<p>Cell k's equation is a[0]&middot;u[k] + a[1]&middot;u[j[1]] + &hellip; + a[4]&middot;u[j[4]] =
f[k]. Call its residual t: f[k] minus the left side. Changing u[k] by t/a[0] makes the equation hold
exactly. Changing it by t/4 is four times too much where a[0] = 16, so in the copper every
correction overshoots.</p>`,
    `<p>Sweep through the cells k = 0 to 143 in order. For each, call stencil(k, a, j) and solve cell
k's equation for u[k], using the neighbours' current values: u[k] &larr; (f[k] &minus;
a[1]&middot;u[j[1]] &minus; &hellip; &minus; a[4]&middot;u[j[4]]) / a[0]. Neighbours earlier in the
sweep already have their new values, and you use them (the Gauss&ndash;Seidel method). A neighbour
beyond the edge needs no test, because its entry is 0. To decide when to stop, add up t&sup2; over
the sweep, where t is each cell's residual just before you correct it, and stop when the sum is below
about 4 &times; 10<sup>&minus;5</sup> &times; f&middot;f.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'in-place:stencil', manual: 'calls',
        html: `<code>stencil(k, a, j)</code> is a Bureau routine that you cannot read. It fills
<code>a</code> and <code>j</code> with row k of A (the card's library line says what each entry
means) and costs ${STENCIL_COST} cycles. An integer entry such as j[1] can be used as an index.`,
        code: `stencil(12, a, j)\ns = a[0] * u[12] + a[1] * u[j[1]]` },
    ],
    tips: [
      faintTip('the sum of t&sup2; &le; (a small number) &times; f&middot;f'),
      capTip(INPLACE_CAP, `A sweep through all 144 cells costs about 3,000 cycles, so the budget
allows about 260 sweeps.`),
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n'],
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
    ret: `Solve A&middot;u = f for <code>u</code>, the temperature of every cell.`,
    budget: `At most ${n0(OVER_CAP)} cycles on each deck: about 70 sweeps of the IN PLACE method.`,
    given: INPLACE_GIVEN,
    accept: RESIDUAL_ACCEPT(OVER_TOL),
    acceptPlain: RESIDUAL_PLAIN(OVER_TOL),
    note: `You may call ${STENCIL_TEXT} Library: <code>inplace</code>. Filed as
<code>overshoot(f, u, a, j, m)</code>.`,
    from: 'Electrical Research Association, heating section (third card)',
    body: `<p>The same plates and the same short memory as IN PLACE. The Association now wants the
temperatures 10 times more accurately (a residual of 0.1 % of f instead of 1 %), and pays for only
${n0(OVER_CAP)} cycles on each plate.</p>`,
  }),
  hints: [
    `<p>Your IN PLACE method, run to the new accuracy, uses up the cycles on most decks. Run it on
<em>hot top row, two halves</em> (the top row heated, on a plate whose right half conducts 3 times
better than its left half) and watch one cell in the middle of the picture of <code>u</code> from
sweep to sweep. Its value moves the same way every sweep and never turns back.</p>`,
    `<p>On that deck, each correction is worked out from neighbours that are themselves still short
of their final values, so it falls short too. Sweep after sweep, each cell's correction points the same way as the
last one. Because every correction falls short in the same direction, a longer correction reaches
the answer in fewer sweeps.</p>`,
    `<p>Work out the same correction as in IN PLACE (t/a[0], the change that would make cell k's
equation hold), but add &omega; times it: u[k] &larr; u[k] + &omega;&middot;t/a[0], with &omega;
between 1 and 2. This is successive over-relaxation (SOR). &omega; = 1 is IN PLACE again, and with
&omega; = 2 or more the field never settles. On these plates the best &omega; is between about 1.6
and 1.8, where the number of sweeps drops several times over; &omega; = 1.3 is still too slow for
the budget. Try a few values and watch the sum of t&sup2;.</p>`,
  ],
  notes: {
    tips: [
      faintTip('the sum of t&sup2; &le; (a small number) &times; f&middot;f'),
      capTip(OVER_CAP, `A sweep through all 144 cells costs about 3,300 cycles, so the budget allows
about 60 sweeps.`),
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['inplace'], dims: ['n'],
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

const spdGiven = (kmax, spares) => `${CELLS_TEXT} ${spares} A is symmetric and positive definite:
x&middot;(A&middot;x) &gt; 0 for every field x that is not all zero. Each plate is of the IN PLACE
kind, with conductances between 1 and ${kmax}, and then the whole of A is multiplied by a scale
between 0.01 and 100. The make-up and the scale differ from deck to deck, and your routine is not
told them. A is not stored; you reach it only through <code>apply</code>.`;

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
    ret: `Solve A&middot;u = f for <code>u</code>, the temperature of every cell.`,
    budget: applyBudget(DOWN_CAP),
    given: spdGiven(2, `<code>r</code> and <code>w</code> are spare fields.`),
    accept: RESIDUAL_ACCEPT(DOWN_TOL),
    acceptPlain: RESIDUAL_PLAIN(DOWN_TOL),
    note: `${APPLY_NOTE} Library: <code>relax</code>. Filed as <code>downhill(f, u, r, w, m)</code>.`,
    from: 'Ministry of Supply, cooling fins',
    body: `<p>Plates again, heated as before, but the Ministry will not tell us what they are made of,
or in what units it measures them. We can only apply each plate's matrix to a field: there is no
<code>stencil</code> on this job.</p>`,
  }),
  hints: [
    `<p>Your <code>relax</code> routine stops with an overflow fault on <em>hot cell, scale 50</em>
(the uniform plate with A multiplied by 50, so its diagonal entries are 200), and runs out of
cycles on <em>hot top row, scale 0.02</em> (diagonal entries 0.08). A step of a quarter of the
residual is 50 times too large on the first plate and 50 times too small on the second. Your
routine is not told the scale, so it must work out each step's length from the numbers it
computes.</p>`,
    `<p>Because A is symmetric and positive definite, the u that solves A&middot;u = f is the lowest
point of the bowl-shaped function E(u) = &frac12;u&middot;(A&middot;u) &minus; f&middot;u. The slope
of E at u is A&middot;u &minus; f (this uses A = A<sup>T</sup>), so the residual r = f &minus;
A&middot;u points straight downhill. Move along r, and choose how far by finding where E is lowest
along that line.</p>`,
    `<p>Along the line u + t&middot;r, E(u + t&middot;r) = E(u) &minus; t&middot;(r&middot;r) +
&frac12;t&sup2;&middot;(r&middot;(A&middot;r)). This parabola is lowest at t = (r&middot;r) /
(r&middot;(A&middot;r)) (steepest descent with an exact line search). Each step needs w =
A&middot;r, one call of <code>apply</code>. Then u &larr; u + t&middot;r and r &larr; r &minus;
t&middot;w, so you do not need a second call to get the new residual. Compute r = f &minus;
A&middot;u once, at the start.</p>`,
  ],
  notes: {
    tips: [
      faintTip('r&middot;r &le; (a small number) &times; f&middot;f'),
      capTip(DOWN_CAP, `A step with one call of <code>apply</code> costs about 2,500 cycles, so the
budget allows about 380 steps.`),
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['relax'], dims: ['n'],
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
    ret: `Solve A&middot;u = f for <code>u</code>, the temperature of every cell.`,
    budget: applyBudget(TWO_CAP),
    given: spdGiven(4, `<code>r</code>, <code>p</code>, <code>w</code> and <code>q</code> are spare
fields.`),
    accept: RESIDUAL_ACCEPT(TWO_TOL),
    acceptPlain: RESIDUAL_PLAIN(TWO_TOL),
    note: `${APPLY_NOTE} Library: <code>downhill</code>. Filed as
<code>twodirections(f, u, r, p, w, q, m)</code>.`,
    from: 'Ministry of Supply, cooling fins (second card)',
    body: `<p>Plates of the same unnamed kind, now wanted 100 times more accurately (a residual of
0.01 % of f instead of 1 %). The Ministry's allowance of machine time has not grown to match:
${n0(TWO_CAP)} cycles on each plate.</p>`,
  }),
  hints: [
    `<p>Your DOWNHILL method, run to the new accuracy, uses up the cycles on most decks. Run it on
<em>hot top row, scale 0.02</em> and watch r&middot;r after each step (type <code>dot(r, r)</code>
on the immediate line). It falls quickly at first, then slowly. Compare each step's direction with
the one two steps earlier: they point almost the same way. The path zigzags down a long, narrow
valley, and each step undoes part of the one before.</p>`,
    `<p>Each DOWNHILL step finds the lowest point of E along one line, then forgets that line.
Instead, look for the lowest point of E on the whole plane u + a&middot;r + b&middot;p, where r is
the new residual and p is the step just taken. E is a quadratic function of the two numbers a and
b. Setting both of its slopes to zero gives two linear equations for a and b.</p>`,
    `<p>The two equations are</p><p class="formula">a&middot;(r&middot;Ar) + b&middot;(r&middot;Ap) =
r&middot;r,&nbsp;&nbsp; a&middot;(p&middot;Ar) + b&middot;(p&middot;Ap) = r&middot;p,</p><p>with
r&middot;Ap = p&middot;Ar because A is symmetric. Each step needs two calls of <code>apply</code>:
w = A&middot;r and q = A&middot;p. Solve for a and b. The step a&middot;r + b&middot;p becomes the
next p; then u &larr; u + p and r &larr; r &minus; a&middot;w &minus; b&middot;q. On the first step
there is no p yet (set p = 0 at the start), so take the DOWNHILL step alone. Do the same whenever
(r&middot;Ar)(p&middot;Ap) &minus; (p&middot;Ar)&sup2; is tiny compared with
(r&middot;Ar)(p&middot;Ap), because then the
equations may not determine a and b reliably at 7 digits.</p>`,
  ],
  notes: {
    tips: [
      faintTip('r&middot;r &le; (a small number) &times; f&middot;f'),
      capTip(TWO_CAP, `A step with two calls of <code>apply</code> costs about 5,200 cycles, so the
budget allows about 65 steps.`),
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['downhill'], dims: ['n'],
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
    ret: `Solve A&middot;u = f for <code>u</code>, the temperature of every cell.`,
    budget: applyBudget(CG_CAP),
    given: spdGiven(4, `<code>r</code>, <code>p</code> and <code>w</code> are spare fields; there
is no fourth.`),
    accept: RESIDUAL_ACCEPT(CG_TOL),
    acceptPlain: RESIDUAL_PLAIN(CG_TOL),
    note: `${APPLY_NOTE} Library: <code>downhill</code>, <code>twodirections</code>. Filed as
<code>conjugate(f, u, r, p, w, m)</code>.`,
    from: 'Ministry of Supply, cooling fins (third card)',
    body: `<p>The same plates and accuracy as TWO DIRECTIONS, but memory is shared with the payroll
this month: you have three spare fields, not four, and the Ministry pays for ${n0(CG_CAP)} cycles on
each plate.</p>`,
  }),
  hints: [
    `<p>TWO DIRECTIONS keeps four spare fields: r, p, A&middot;r and A&middot;p. Here there are
three, so its method does not fit in memory. DOWNHILL fits, but run to this accuracy it uses up the
cycles on every deck, starting with <em>hot cell, scale 50</em>.</p>`,
    `<p>In TWO DIRECTIONS the two equations for a and b are linked by the cross term
r&middot;Ap. Choose the second direction to remove the link: search along p<sub>new</sub> =
r + &beta;&middot;p, with &beta; chosen so that p<sub>new</sub>&middot;(A&middot;p) = 0. Two
directions with this property are called <b>conjugate</b>. On the plane through r and p, E then
splits into a part along p, which the last step already made as small as possible, and a part
along p<sub>new</sub>. So one line search along p<sub>new</sub> does the work of the whole plane
search, and it needs only w = A&middot;p<sub>new</sub>.</p>`,
    `<p>With r the current residual and w = A&middot;p: t = (r&middot;r) / (p&middot;w); u &larr; u +
t&middot;p; r &larr; r &minus; t&middot;w; then &beta; = (new r&middot;r) / (old r&middot;r) and p
&larr; r + &beta;&middot;p. Start with r = f &minus; A&middot;u and p = r. Each step needs one call
of <code>apply</code>. In exact arithmetic each new direction is conjugate to every earlier one, not
only to the last, so no direction is searched twice (the conjugate gradient method of Hestenes and
Stiefel, 1952). With 7 digits, rounding slowly spoils this: after a few dozen steps a new direction
can lean towards an old one. The method still converges, a little more slowly.</p>`,
  ],
  notes: {
    tips: [
      faintTip('r&middot;r &le; (a small number) &times; f&middot;f'),
      capTip(CG_CAP, `A step with one call of <code>apply</code> costs about 2,750 cycles, so the
budget allows about 70 steps.`),
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['downhill', 'twodirections'], dims: ['n'],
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
  id: 'precondition', chapter: 6, order: 7, title: 'PRECONDITION', optional: true,
  brief: card({
    ret: `Solve A&middot;u = f for <code>u</code>, the temperature of every cell.`,
    budget: applyBudget(PRE_CAP),
    given: `${CELLS_TEXT} <code>d</code> is the diagonal of A: d[k] = A[k, k], all positive.
<code>r</code>, <code>p</code>, <code>w</code> and <code>z</code> are spare fields. A is symmetric
and positive definite. It is the matrix of an IN PLACE plate (conductances between 1 and 4),
written in each cell's own units: row k and column k of the plate's matrix are both multiplied by a factor
for cell k, between 0.001 and 1000. A is not stored; you reach it only through
<code>apply</code>.`,
    accept: `With g[k] = (f &minus; A&middot;u)[k] / &radic;d[k] and h[k] = f[k] / &radic;d[k]:
|g| &le; ${PRE_TOL} &times; |h|, where |x| is the square root of the sum of the squares of the
entries of x.`,
    acceptPlain: `Divide each cell's equation by &radic;d[k], which puts all the cells in common
units. The residual measured this way must be no longer than ${PCT[PRE_TOL]} of f measured the same
way.`,
    note: `${APPLY_NOTE} Library: <code>conjugate</code>. Filed as
<code>precondition(f, d, u, r, p, w, z, m)</code>.`,
    from: 'Ministry of Supply, cooling fins (fourth card)',
    body: `<p>The Ministry's outstations recorded these plates in their own units, cell by cell: one
cell's equation and unknown in calories and inches, its neighbour's in joules and centimetres. The
physics is the same, but the numbers are not. With each plate the Ministry now sends the diagonal
of A, <code>d</code>.</p>`,
  }),
  hints: [
    `<p>Your <code>conjugate</code> routine solves <em>copper, common units</em> quickly, but runs out
of cycles on <em>units grow by column</em>, although both are the same kind of plate. Look at
<code>d</code> on that deck: its entries run from about 0.00002 in the first column of cells to about
700,000 in the last, because each column of cells is recorded in units 3 times larger than the
column before.</p>`,
    `<p>Put every cell back into common units: divide each cell's equation by &radic;d[k], and use
&radic;d[k]&middot;u[k] as the new unknown. Then every diagonal entry becomes 1, the matrix stays
symmetric, and the bowl E becomes much rounder, so each step makes real progress. (If you did
SCALE, the optional job 1.7, it rescaled the rows of a matrix for a similar reason.)</p>`,
    `<p>You need not rescale A, u or f. Use CONJUGATE's method, but wherever it builds a new
direction from the residual r, use z = r/d instead (z[k] = r[k]/d[k] for each cell): start with
p = z; take t = (r&middot;z) / (p&middot;A&middot;p); after updating r, recompute z, take &beta; =
(new r&middot;z) / (old r&middot;z), and set p &larr; z + &beta;&middot;p. This is the rescaled
method written in the original units (conjugate gradients with a diagonal preconditioner).
r&middot;z is the square of the card's measure |g|, so stop when r&middot;z is small compared with
f&middot;(f/d).</p>`,
  ],
  notes: {
    tips: [
      faintTip('r&middot;z &le; (a small number) &times; f&middot;(f/d)'),
      capTip(PRE_CAP, `Each call of <code>apply</code> costs ${n0(APPLY_COST)} cycles, so the budget
allows at most 131 calls, fewer once your own arithmetic is counted.`),
      { id: 'large-units', on: 'run', deck: 'one cell in large units', passed: false,
        html: `On this deck the only heated cell, (5, 5), is recorded in units a million times larger
than the others: d there is 4,000,000, and about 0.000004 elsewhere. Comparing r&middot;z with f&middot;f measures
the residual in common units but the load in the deck's own units. Comparing r&middot;r with
f&middot;f uses the deck's own units for both, where cell (5, 5) dominates. Both tests stop too
early on this deck. Compare r&middot;z with f&middot;(f/d), the card's own measure.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['conjugate'], dims: ['n'],
  memory: [field('f', 'in'), field('d', 'in'), field('u', 'inout'), field('r', 'scratch'), field('p', 'scratch'), field('w', 'scratch'), field('z', 'scratch'), gridSide],
  natives: { apply: applyNative },
  routines: [{ name: 'precondition', params: [vector('f', 'in'), vector('d', 'in'), vector('u', 'inout'), vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch'), vector('z', 'scratch'), gridSide], starter: '' }],
  tests(rng) { return unitDecks(rng); },
  check(test, mem, info) {
    return verdict(unitResidual(test, info.loaded.f, info.loaded.d, mem.u), PRE_TOL, 'the length of the residual in common units, in % of the length of f in the same units,', '', { percent: true });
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
