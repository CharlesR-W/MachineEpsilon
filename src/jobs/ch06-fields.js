// Chapter 6 · Fields (Mark IV, 7 digits): iterative methods on operators too large to store.
//
// Every job here works on a 12 × 12 plate: one unknown per cell, numbered row by row, so cell
// (i, j) is entry (i − 1)·12 + j of a column of n = 144 figures. The table A (144 × 144, five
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
  intro: `<p>Heat in a plate, stress in a dam, the potential round a valve: the clients now
bring us fields. Cut the plate into a grid and each cell's figure is tied by one equation to its
four neighbours. A 12 by 12 plate makes 144 unknowns and a table of 144 &times; 144 = 20,736
coefficients, of which all but 672 are zero. Our drum will not hold the table, and we would
be fools to store it.</p>
<p>So the table stays at the Operator Desk. You may send it a field and have the whole table
applied to it, or (on some cards) ask for one row's handful of figures. Memory holds a few
fields and no more. The fields are drawn as pictures: watch them settle.</p>`,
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
  costText: `${APPLY_COST.toLocaleString('en-GB')} cycles (${APPLY_PER_CELL} a cell)`,
  run(io) {
    const { x, y } = io.args;
    const T = tableOf(io.test);
    if (x.length !== CELLS || y.length !== CELLS) io.fault(`the desk takes fields of ${CELLS} cells`);
    const xv = [], xs = [];
    for (let i = 1; i <= CELLS; i++) { xv.push(x.get(i)); xs.push(x.shadow(i)); }
    const yv = tableTimes(T, xv), ys = tableTimes(T, xs);
    for (let i = 1; i <= CELLS; i++) {
      if (!Number.isFinite(yv[i - 1]) || Math.abs(yv[i - 1]) >= 1e300) io.fault('the desk’s answer is too large to write down');
      y.set(i, yv[i - 1], ys[i - 1]);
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
    if (!Number.isInteger(kk) || kk < 1 || kk > CELLS) io.fault(`there is no row ${kk}: the plate has rows 1 to ${CELLS}`);
    a.set(1, T.diag[kk - 1]);
    j.set(1, kk);
    for (let m = 0; m < 4; m++) { a.set(m + 2, T.nb[kk - 1][m]); j.set(m + 2, T.col[kk - 1][m] + 1); }
  },
};

/** ‖f − A·u‖ / ‖f‖ in float64 from the machine's u and the loaded f. */
function fieldResidual(test, f, u) {
  const Au = tableTimes(tableOf(test), u);
  const r = f.map((x, k) => x - Au[k]);
  const nf = ref.norm2(f);
  return nf === 0 ? Infinity : ref.norm2(r) / nf;
}

const fieldCheck = (tol) => (test, mem, info) => verdict(fieldResidual(test, info.loaded.f, mem.u), tol, '|f − A·u| / |f|');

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

const field = (name, mode) => ({ name, kind: 'vector', type: 'real', shape: ['n'], mode, display: { field: [SIDE, SIDE] } });
const deck = (name, f, extra = {}) => ({ name, dims: { n: CELLS, m: SIDE }, ...extra, inputs: { f, ...(extra.inputs || {}) } });

const CELLS_TEXT = `a 12 &times; 12 plate, its cells numbered row by row: cell (i, j) is
entry (i &minus; 1)&middot;12 + j of a column of n = 144 figures (<code>m</code> = 12 is the side).
Every figure of <code>f</code> and of the old <code>u</code> is zero or between 10<sup>&minus;3</sup>
and 10 in size`;
const RESIDUAL_ACCEPT = (tol) => `|f &minus; A&middot;u| &le; ${tol} &times; |f|, lengths measured
straight (square root of the sum of squares), with A the plate's table and f as loaded.`;

// ----------------------------------------------------------------------------- 6.1 RELAX

const RELAX_TOL = 1e-2;
const RELAX_CAP = 500000;

export const SRC = {
  relax: `u = 0
ff = dot(f, f)
for it = 1 to 2000
  apply(u, r)
  r = f - r
  if dot(r, r) <= 1.6e-5 * ff
    return
  u = u + 0.25 * r
`,
};

export const relax = {
  id: 'relax', chapter: 6, order: 1, title: 'RELAX',
  brief: card({
    from: 'Electrical Research Association, heating section',
    body: `<p>A square plate, held at zero round its edge, is heated at some of its cells; we want
the temperature u of every cell once things have settled. Cell by cell the settled field obeys
</p>
<p class="formula">4&middot;u(cell) &minus; (sum of u over its four neighbours) = f(cell),</p>
<p>a neighbour beyond the edge counting as 0. That is A&middot;u = f for a table A that we will not
write down.</p>
<p>The Operator Desk will apply A to any field: <code>apply(x, y)</code> sets y = A&middot;x, at
${APPLY_PER_CELL} cycles a cell (${APPLY_COST.toLocaleString('en-GB')} a call). <code>r</code> is a
spare field. The sheet <code>u</code> arrives holding last week's figures.</p>`,
    given: `${CELLS_TEXT}; <code>f</code>, the heating, not all zero.`,
    ret: `<code>u</code> with A&middot;u = f.`,
    accept: `${RESIDUAL_ACCEPT(RELAX_TOL)} At most ${RELAX_CAP.toLocaleString('en-GB')} cycles a
deck.`,
    note: `The desk: <code>apply(x, y)</code>. Filed as <code>relax(f, u, r)</code>.`,
  }),
  hints: [
    `<p>You cannot eliminate; you have no table. But you can always find out how wrong a field
is: r = f &minus; A&middot;u says, cell by cell, by how much the equation fails. Where r is
positive the cell is too cold. Correct u by some amount of r and look again. And on <em>last week&rsquo;s figures</em>, ask
whether the old sheet is any better a start than a blank one.</p>`,
    `<p>Correct u by all of r and watch <em>one hot rivet</em>: the field breaks into a
chequerboard that grows every round. The equation says 4&middot;u(cell) is what has to change; change
u(cell) by r(cell) and 4&middot;u(cell) changes by four times r(cell): four times what was wanted.</p>`,
    `<p>Solve each cell's own equation for its own u, taking the neighbours as they were:
u(cell) &larr; (f(cell) + sum of neighbours)/4, which is u &larr; u + r/4 for the whole field at once
(Jacobi's method, or Richardson's with step 1/4). A step much above a quarter makes the chequerboard grow;
much smaller ones are needlessly slow. Stop when |r| is comfortably below the card's limit; the
smooth parts of the field, and the finest chequerboard, are the last to settle.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n', 'm'],
  memory: [field('f', 'in'), field('u', 'inout'), field('r', 'scratch')],
  natives: { apply: applyNative },
  routines: [{ name: 'relax', params: [vector('f', 'in'), vector('u', 'inout'), vector('r', 'scratch')], starter: '' }],
  tests(rng) {
    const decks = [
      deck('one hot rivet', LOADS.rivet()),
      deck('two plates', LOADS.plates()),
      deck('warm edge', LOADS.edge()),
      deck('the letter E', LOADS.letter()),
      deck('last week’s figures', FAINT_CORNERS(), { inputs: { u: oldSheet(rng) } }),
    ];
    for (let k = 1; k <= 2; k++) decks.push(deck(`hot spots ${k}`, randomLoad(rng)));
    return decks;
  },
  check: fieldCheck(RELAX_TOL),
  limits: { cyclesPerTest: RELAX_CAP },
  par: { cycles: 1468369, size: 8, error: 0.396 },
  solutions: {
    intended: { sources: { relax: SRC.relax }, expect: 'pass' },
    naive: { sources: { relax: SRC.relax.replace('0.25 * r', 'r') }, expect: 'fail', failsOn: 'one hot rivet' },
    'a little too bold': { sources: { relax: SRC.relax.replace('0.25 * r', '0.3 * r') }, expect: 'fail', failsOn: 'one hot rivet' },
    'too timid': { sources: { relax: SRC.relax.replace('0.25 * r', '0.1 * r') }, expect: 'fail', failsOn: 'warm edge' },
    'a shade under a quarter': { sources: { relax: SRC.relax.replace('0.25 * r', '0.24 * r') }, expect: 'pass' },
    'divides by four': { sources: { relax: SRC.relax.replace('0.25 * r', 'r / 4') }, expect: 'pass' },
  },
};

// ----------------------------------------------------------------------------- 6.2 IN PLACE

const INPLACE_TOL = 1e-2;
const INPLACE_CAP = 800000;

SRC.inplace = `u = 0
ff = dot(f, f)
for sweep = 1 to 1000
  e = 0
  for k = 1 to n
    stencil(k, a, j)
    s = f[k] - a[2] * u[j[2]] - a[3] * u[j[3]] - a[4] * u[j[4]] - a[5] * u[j[5]]
    t = s - a[1] * u[k]
    e = e + t * t
    u[k] = s / a[1]
  if e <= 4e-5 * ff
    return
`;

const STENCIL_TEXT = `<code>stencil(k, a, j)</code> fetches row k of the table: its diagonal coefficient
in a[1] (with j[1] = k), and the coefficients of the four neighbours (north, south, west, east) in
a[2] to a[5], with their cell numbers in j[2] to j[5]. For a neighbour beyond the edge the
coefficient is 0 and its j is k itself. ${STENCIL_COST} cycles a call.`;

const plateDecks = (rng, plates) => {
  const decks = [
    deck('one hot rivet', LOADS.rivet(), { plate: plates.copper }),
    deck('warm edge', LOADS.edge(), { plate: plates.halves }),
    deck('the letter E', LOADS.letter(), { plate: plates.ring }),
    deck('two plates', LOADS.plates(), { plate: plates.copper }),
    deck('last week’s figures', FAINT_CORNERS(), { plate: plates.halves, inputs: { u: oldSheet(rng) } }),
  ];
  for (let k = 1; k <= 2; k++) decks.push(deck(`patchwork ${k}`, randomLoad(rng), { plate: randomPlate(rng) }));
  return decks;
};
const PLATE_SET = () => ({ copper: PLATES.copper(), halves: PLATES.halves(), ring: PLATES.ring() });

export const inPlace = {
  id: 'in-place', chapter: 6, order: 2, title: 'IN PLACE',
  brief: card({
    from: 'Electrical Research Association, heating section (second card)',
    body: `<p>Now the plates are not uniform: copper inserts, rings of a poorer metal, halves of
different metals. Each cell's equation still ties it to its four neighbours only, but the
coefficients differ from cell to cell and only the Desk knows them.</p>
<p>${STENCIL_TEXT}</p>
<p>The drum is wanted for other work this week: you have <code>u</code>, <code>f</code> and the
two short columns <code>a</code> and <code>j</code>, and nothing else. The sheet <code>u</code>
arrives holding last week's figures.</p>`,
    given: `${CELLS_TEXT}; <code>f</code>, the heating, not all zero. Each cell has a conductance
between 1 and 4; the coefficient joining two neighbouring cells is minus the mean of their
conductances, a face on the plate's edge conducts with the cell's own, and a cell's diagonal
coefficient is the sum of its four faces. So the table is symmetric, has an inverse, and in every
row the diagonal coefficient is positive and at least the sum of the sizes of the other four (to
rounding: the Desk holds each coefficient to seven figures).`,
    ret: `<code>u</code> with A&middot;u = f.`,
    accept: `${RESIDUAL_ACCEPT(INPLACE_TOL)} At most ${INPLACE_CAP.toLocaleString('en-GB')} cycles a
deck.`,
    note: `The desk: <code>stencil(k, a, j)</code>. Filed as <code>inplace(f, u, a, j)</code>.`,
  }),
  hints: [
    `<p>RELAX needed a second field to hold the corrections before they were added. There is
none. Can you correct one cell at a time, straight into <code>u</code>?</p>`,
    `<p>Take cell k's own equation, a[1]&middot;u[k] + a[2]&middot;u[j[2]] + &hellip; + a[5]&middot;u[j[5]]
= f[k], and solve it for u[k] with the neighbours as they stand. Write the answer straight into
u[k] and go on to cell k + 1. A cell beyond the edge needs no special care: its coefficient is
0.</p>`,
    `<p>Done this way, half of each cell's neighbours have already been brought up to date in
the current sweep, and the sweep uses them (Gauss and Seidel's method). Watch the field: each
sweep carries news across the plate in the direction of the sweep, and the whole settles about
twice as fast as RELAX did, with no second field. To know when to stop, add up the squares of
the amounts by which each cell's equation failed just before it was corrected.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n', 'm'],
  memory: [field('f', 'in'), field('u', 'inout'), vector('a', 'scratch', [5]), vector('j', 'scratch', [5], 'int')],
  natives: { stencil: stencilNative },
  routines: [{ name: 'inplace', params: [vector('f', 'in'), vector('u', 'inout'), vector('a', 'scratch', [5]), vector('j', 'scratch', [5], 'int')], starter: '' }],
  tests(rng) { return plateDecks(rng, PLATE_SET()); },
  check: fieldCheck(INPLACE_TOL),
  limits: { cyclesPerTest: INPLACE_CAP },
  par: { cycles: 1524087, size: 12, error: 0.316 },
  solutions: {
    intended: { sources: { inplace: SRC.inplace }, expect: 'pass' },
    naive: {
      // RELAX's step of 1/4 in place, ignoring the plate's own coefficients
      sources: { inplace: SRC.inplace.replace('    u[k] = s / a[1]\n', '    u[k] = u[k] + t / 4\n') },
      expect: 'fail', failsOn: 'one hot rivet',
    },
    'skips the edges': {
      // guards the edge with a test on j instead of trusting the 0 coefficient: same result
      sources: { inplace: SRC.inplace.replace('    s = f[k] - a[2] * u[j[2]] - a[3] * u[j[3]] - a[4] * u[j[4]] - a[5] * u[j[5]]\n',
        '    s = f[k]\n    for q = 2 to 5\n      if j[q] != k\n        s = s - a[q] * u[j[q]]\n') },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 6.3 OVERSHOOT

const OVER_TOL = 1e-3;
const OVER_CAP = 210000;

SRC.overshoot = SRC.inplace.replace('    u[k] = s / a[1]\n', '    u[k] = u[k] + 1.7 * t / a[1]\n').replace('4e-5 * ff', '3e-7 * ff');

export const overshoot = {
  id: 'overshoot', chapter: 6, order: 3, title: 'OVERSHOOT',
  brief: card({
    from: 'Electrical Research Association, heating section (third card)',
    body: `<p>The same plates, the same Desk and the same cramped drum as IN PLACE, but the
Association now wants the temperatures to a further figure, and has cut its allowance of machine
time to ${OVER_CAP.toLocaleString('en-GB')} cycles a plate.</p>
<p>${STENCIL_TEXT}</p>`,
    given: `as IN PLACE.`,
    ret: `<code>u</code> with A&middot;u = f.`,
    accept: `${RESIDUAL_ACCEPT(OVER_TOL)} At most ${OVER_CAP.toLocaleString('en-GB')} cycles a
deck.`,
    note: `The desk: <code>stencil(k, a, j)</code>. Library available: <code>inplace</code>.
Filed as <code>overshoot(f, u, a, j)</code>.`,
  }),
  hints: [
    `<p>Run your IN PLACE routine on <em>warm edge</em> and watch one cell in the middle of the
plate from sweep to sweep. Which way does it move? Does it ever turn back?</p>`,
    `<p>Cell after cell, sweep after sweep, the correction points the same way as last time and
falls short of where the cell is going: the neighbours it was computed from are themselves
still short. If every step undershoots, a longer step is in order.</p>`,
    `<p>Compute the in-place correction as before, the change that would satisfy cell k's own
equation, but apply &omega; times it, with &omega; between 1 and 2 (successive over-relaxation).
Too little and you are back at IN PLACE; at 2 or more the field never settles. On these plates the
best &omega; lies between about 1.6 and 1.8, where the number of sweeps falls several-fold; a few
tenths either side costs dearly. Try a few values and watch the residual.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['inplace'], dims: ['n', 'm'],
  memory: [field('f', 'in'), field('u', 'inout'), vector('a', 'scratch', [5]), vector('j', 'scratch', [5], 'int')],
  natives: { stencil: stencilNative },
  routines: [{ name: 'overshoot', params: [vector('f', 'in'), vector('u', 'inout'), vector('a', 'scratch', [5]), vector('j', 'scratch', [5], 'int')], starter: '' }],
  tests(rng) { return plateDecks(rng, PLATE_SET()); },
  check: fieldCheck(OVER_TOL),
  limits: { cyclesPerTest: OVER_CAP },
  par: { cycles: 661495, size: 12, error: 0.321 },
  solutions: {
    intended: { sources: { overshoot: SRC.overshoot }, expect: 'pass' },
    naive: { sources: { overshoot: SRC.inplace.replace('4e-5 * ff', '3e-7 * ff') }, expect: 'fail', failsOn: 'warm edge' },
    'library, then stop': { sources: { overshoot: 'inplace(f, u, a, j)\n' }, expect: 'fail', failsOn: 'one hot rivet' },
    'omega 1.6': { sources: { overshoot: SRC.overshoot.replace('1.7 * t', '1.6 * t') }, expect: 'pass' },
    'omega 1.8': { sources: { overshoot: SRC.overshoot.replace('1.7 * t', '1.8 * t') }, expect: 'pass' },
    'omega 1.3': { sources: { overshoot: SRC.overshoot.replace('1.7 * t', '1.3 * t') }, expect: 'fail', failsOn: 'one hot rivet' },
    'omega 2': { sources: { overshoot: SRC.overshoot.replace('1.7 * t', '2.0 * t') }, expect: 'fail', failsOn: 'warm edge' },
  },
};

// ----------------------------------------------------------------------------- 6.4 DOWNHILL

const DOWN_TOL = 1e-2;
const DOWN_CAP = 950000;

const spdText = (kmax) => `The table is symmetric and positive definite: x&middot;(A&middot;x) &gt; 0 for
every field x that is not all zero. It is a plate of the kind IN PLACE met, with conductances
between 1 and ${kmax}, multiplied by a scale between 10<sup>&minus;2</sup> and 10<sup>2</sup> that the
Ministry does not tell us; make-up and scale differ from plate to plate.`;

SRC.downhill = `u = 0
ff = dot(f, f)
apply(u, r)
r = f - r
for it = 1 to 2000
  rr = dot(r, r)
  if rr <= 1.6e-5 * ff
    return
  apply(r, w)
  alpha = rr / dot(r, w)
  u = u + alpha * r
  r = r - alpha * w
`;

/** DOWNHILL's plates: tables of moderate spread, at scales a hundredfold apart. */
function gentleDecks(rng) {
  const decks = [
    deck('one hot rivet', LOADS.rivet(), { plate: { scale: 50 } }),
    deck('warm edge', LOADS.edge(), { plate: { scale: 0.02 } }),
    deck('the letter E', LOADS.letter(), { plate: { scale: 0.5 } }),
    deck('two plates', LOADS.plates(), { plate: { scale: 4 } }),
    deck('last week\u2019s figures', FAINT_CORNERS(), { plate: { kappa: kgrid((i, j) => (j <= 6 ? 1 : 2)), scale: 0.3 }, inputs: { u: oldSheet(rng) } }),
  ];
  for (let k = 1; k <= 2; k++) decks.push(deck(`patchwork ${k}`, randomLoad(rng), { plate: { ...randomPlate(rng, [1, 2]), scale: round(10 ** rng.uniform(-2, 2), 1) } }));
  return decks;
}

/** Plates with their scale: copper ×50, halves ×0.02, and so on. */
function scaledDecks(rng) {
  const decks = [
    deck('one hot rivet', LOADS.rivet(), { plate: { ...PLATES.copper(), scale: 50 } }),
    deck('warm edge', LOADS.edge(), { plate: { ...PLATES.halves(), scale: 0.02 } }),
    deck('the letter E', LOADS.letter(), { plate: PLATES.ring() }),
    deck('two plates', LOADS.plates(), { plate: { scale: 4 } }),
    deck('last week’s figures', FAINT_CORNERS(), { plate: { ...PLATES.halves(), scale: 0.3 }, inputs: { u: oldSheet(rng) } }),
  ];
  for (let k = 1; k <= 2; k++) decks.push(deck(`patchwork ${k}`, randomLoad(rng), { plate: { ...randomPlate(rng), scale: round(10 ** rng.uniform(-2, 2), 1) } }));
  return decks;
}

export const downhill = {
  id: 'downhill', chapter: 6, order: 4, title: 'DOWNHILL',
  brief: card({
    from: 'Ministry of Supply, cooling fins',
    body: `<p>Plates again, heated as before, but the Ministry will not tell us what they are made
of, or in what units it measures them. The Desk holds each plate's table and will apply it, and
that is all: no stencil.</p>
<p>${spdText(2)}</p>
<p><code>apply(x, y)</code> costs ${APPLY_COST.toLocaleString('en-GB')} cycles. <code>r</code>
and <code>w</code> are spare fields; the sheet <code>u</code> arrives holding old figures.</p>`,
    given: `${CELLS_TEXT}; <code>f</code>, not all zero.`,
    ret: `<code>u</code> with A&middot;u = f.`,
    accept: `${RESIDUAL_ACCEPT(DOWN_TOL)} At most ${DOWN_CAP.toLocaleString('en-GB')} cycles a
deck.`,
    note: `The desk: <code>apply(x, y)</code>. Library available: <code>relax</code>. Filed as
<code>downhill(f, u, r, w)</code>.`,
  }),
  hints: [
    `<p>RELAX's step of a quarter of the residual was right for a table with 4 on its diagonal.
Try it on <em>one hot rivet</em> and on <em>warm edge</em>. A fixed step cannot suit plates whose
tables differ a hundredfold in scale, and you are not told the scale. Let each step choose its own
length.</p>`,
    `<p>For a symmetric positive definite A, the u solving A&middot;u = f is the lowest point of
the bowl E(u) = &frac12;u&middot;(A&middot;u) &minus; f&middot;u, and the residual r = f &minus;
A&middot;u points straight downhill. (Check it: the slope of E is A&middot;u &minus; f,
which is zero exactly where A&middot;u = f; this uses A = A<sup>T</sup>.) So go downhill along r, but find out how far the ground keeps
falling: how does E change along u + t&middot;r, as a function of the step t?</p>`,
    `<p>E(u + t&middot;r) = E(u) &minus; t&middot;(r&middot;r) + &frac12;t&sup2;&middot;r&middot;(A&middot;r): a
parabola, lowest at t = (r&middot;r) / (r&middot;(A&middot;r)) (steepest descent with an exact
step). That needs w = A&middot;r, one call of the desk a step; and once you have w, the new residual
is r &minus; t&middot;w, so no second call is needed to find it.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['relax'], dims: ['n', 'm'],
  memory: [field('f', 'in'), field('u', 'inout'), field('r', 'scratch'), field('w', 'scratch')],
  natives: { apply: applyNative },
  routines: [{ name: 'downhill', params: [vector('f', 'in'), vector('u', 'inout'), vector('r', 'scratch'), vector('w', 'scratch')], starter: '' }],
  tests(rng) { return gentleDecks(rng); },
  check: fieldCheck(DOWN_TOL),
  limits: { cyclesPerTest: DOWN_CAP },
  par: { cycles: 2110572, size: 12, error: 0.396 },
  solutions: {
    intended: { sources: { downhill: SRC.downhill }, expect: 'pass' },
    naive: { sources: { downhill: 'relax(f, u, r)\n' }, expect: 'fail', failsOn: 'one hot rivet' },
    'smallest residual each step': {
      // the step that minimises |r − t·A·r| instead: also sound
      sources: { downhill: SRC.downhill.replace('  alpha = rr / dot(r, w)\n', '  alpha = dot(r, w) / dot(w, w)\n') },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 6.5 TWO DIRECTIONS

const TWO_TOL = 1e-4;
const TWO_CAP = 340000;

SRC.twodirections = `u = 0
ff = dot(f, f)
apply(u, r)
r = f - r
p[1:n] = 0
for it = 1 to 2000
  rr = dot(r, r)
  if rr <= 9e-10 * ff
    return
  apply(r, w)
  apply(p, q)
  arr = dot(r, w)
  arp = dot(p, w)
  app = dot(p, q)
  rp = dot(r, p)
  det = arr * app - arp * arp
  if det <= 1e-6 * arr * app
    a = rr / arr
    b = 0
  else
    a = (rr * app - rp * arp) / det
    b = (rp * arr - rr * arp) / det
  p = a * r + b * p
  u = u + p
  r = r - a * w - b * q
`;

export const twoDirections = {
  id: 'two-directions', chapter: 6, order: 5, title: 'TWO DIRECTIONS',
  brief: card({
    from: 'Ministry of Supply, cooling fins (second card)',
    body: `<p>Plates of the same unnamed kind, now wanted to four figures, and the Ministry's allowance of
machine time has not grown to match.</p>
<p>${spdText(4)}</p>
<p><code>apply(x, y)</code> costs ${APPLY_COST.toLocaleString('en-GB')} cycles. <code>r</code>,
<code>p</code>, <code>w</code> and <code>q</code> are spare fields.</p>`,
    given: `${CELLS_TEXT}; <code>f</code>, not all zero.`,
    ret: `<code>u</code> with A&middot;u = f.`,
    accept: `${RESIDUAL_ACCEPT(TWO_TOL)} At most ${TWO_CAP.toLocaleString('en-GB')} cycles a
deck.`,
    note: `The desk: <code>apply(x, y)</code>. Library available: <code>downhill</code>. Filed as
<code>twodirections(f, u, r, p, w, q)</code>.`,
  }),
  hints: [
    `<p>Run DOWNHILL on <em>warm edge</em> and watch r&middot;r step by step (<code>dot(r, r)</code> on the immediate line). It falls quickly at
first, then crawls. Compare each step's direction with the one before last: the walk zigzags down
a long narrow valley, each step undoing part of the one before.</p>`,
    `<p>Each step finds the lowest point along one line. Why throw the previous step away? Look
for the lowest point of E on the whole plane through u spanned by the new residual r and the last
step p: u + a&middot;r + b&middot;p. E is a quadratic in a and b; setting both its slopes to zero
gives two equations for the two unknowns.</p>`,
    `<p>The two equations are</p><p class="formula">a&middot;(r&middot;Ar) + b&middot;(r&middot;Ap) =
r&middot;r,&nbsp;&nbsp; a&middot;(p&middot;Ar) + b&middot;(p&middot;Ap) = r&middot;p,</p><p>with
r&middot;Ap = p&middot;Ar because A is symmetric. Two calls of the desk a step give Ar and Ap; the step
a&middot;r + b&middot;p becomes the next p, and the residual falls by a&middot;Ar + b&middot;Ap. On the
first step there is no p: take the downhill step alone.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['downhill'], dims: ['n', 'm'],
  memory: [field('f', 'in'), field('u', 'inout'), field('r', 'scratch'), field('p', 'scratch'), field('w', 'scratch'), field('q', 'scratch')],
  natives: { apply: applyNative },
  routines: [{ name: 'twodirections', params: [vector('f', 'in'), vector('u', 'inout'), vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch'), vector('q', 'scratch')], starter: '' }],
  tests(rng) { return scaledDecks(rng); },
  check: fieldCheck(TWO_TOL),
  limits: { cyclesPerTest: TWO_CAP },
  par: { cycles: 1262282, size: 24, error: 0.385 },
  solutions: {
    intended: { sources: { twodirections: SRC.twodirections }, expect: 'pass' },
    naive: { sources: { twodirections: SRC.downhill.replace('1.6e-5 * ff', '9e-10 * ff') }, expect: 'fail', failsOn: 'warm edge' },
  },
};

// ----------------------------------------------------------------------------- 6.6 CONJUGATE

const CG_TOL = 1e-4;
const CG_CAP = 195000;

SRC.conjugate = `u = 0
ff = dot(f, f)
apply(u, r)
r = f - r
p = r
rr = dot(r, r)
for it = 1 to 2000
  if rr <= 9e-10 * ff
    return
  apply(p, w)
  alpha = rr / dot(p, w)
  u = u + alpha * p
  r = r - alpha * w
  rn = dot(r, r)
  p = r + (rn / rr) * p
  rr = rn
`;

export const conjugate = {
  id: 'conjugate', chapter: 6, order: 6, title: 'CONJUGATE',
  brief: card({
    from: 'Ministry of Supply, cooling fins (third card)',
    body: `<p>Four figures again, but the drum is shared with the payroll this month: you have
<code>u</code>, <code>f</code> and three spare fields, <code>r</code>, <code>p</code> and
<code>w</code>, and the Ministry pays for ${CG_CAP.toLocaleString('en-GB')} cycles a plate.</p>
<p>${spdText(4)}</p>`,
    given: `${CELLS_TEXT}; <code>f</code>, not all zero.`,
    ret: `<code>u</code> with A&middot;u = f.`,
    accept: `${RESIDUAL_ACCEPT(CG_TOL)} At most ${CG_CAP.toLocaleString('en-GB')} cycles a
deck.`,
    note: `The desk: <code>apply(x, y)</code>, ${APPLY_COST.toLocaleString('en-GB')} cycles.
Library available: <code>downhill</code>, <code>twodirections</code>. Filed as
<code>conjugate(f, u, r, p, w)</code>.`,
  }),
  hints: [
    `<p>TWO DIRECTIONS keeps both Ar and Ap: two fields. There is room for
one. The trouble is the cross term r&middot;Ap, which ties a to b. Is
there a better pair of directions to search, spanning the same plane, for which it vanishes?</p>`,
    `<p>Go on measuring the residual r as before, but search along p<sub>new</sub> = r + &beta;p
with &beta; chosen so that p<sub>new</sub>&middot;(A&middot;p) = 0 ("conjugate" to the last
direction). On the plane through r and p, E then splits into a part along p, which the last step
already minimised, and a part along p<sub>new</sub>: one line search, along p<sub>new</sub>, does the
plane's work. Keep w = A&middot;p<sub>new</sub>, and the residual falls by the step times w.</p>`,
    `<p>Worked out, with r the current residual (Hestenes and Stiefel, 1952): t = (r&middot;r) /
(p&middot;w) with w = A&middot;p; u &larr; u + t&middot;p; r &larr; r &minus; t&middot;w; then
&beta; = (new r&middot;r) / (old r&middot;r) and p &larr; r + &beta;&middot;p. Start with p = r. One
call of the desk a step, and the new direction turns out conjugate to every earlier one, not just
the last, so, in exact figures, no direction is ever searched twice. At seven figures rounding
wears that away: after a few dozen steps a new direction may lean well towards an old one. The
method converges all the same, a little more slowly.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['downhill', 'twodirections'], dims: ['n', 'm'],
  memory: [field('f', 'in'), field('u', 'inout'), field('r', 'scratch'), field('p', 'scratch'), field('w', 'scratch')],
  natives: { apply: applyNative },
  routines: [{ name: 'conjugate', params: [vector('f', 'in'), vector('u', 'inout'), vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch')], starter: '' }],
  tests(rng) { return scaledDecks(rng); },
  check: fieldCheck(CG_TOL),
  limits: { cyclesPerTest: CG_CAP },
  par: { cycles: 675416, size: 16, error: 0.33 },
  solutions: {
    intended: { sources: { conjugate: SRC.conjugate }, expect: 'pass' },
    naive: { sources: { conjugate: SRC.downhill.replace('1.6e-5 * ff', '9e-10 * ff') }, expect: 'fail', failsOn: 'warm edge' },
  },
};

// ----------------------------------------------------------------------------- 6.7 ★ PRECONDITION

const PRE_TOL = 1e-4;
const PRE_CAP = 170000;

SRC.precondition = `u = 0
for k = 1 to n
  z[k] = f[k] / d[k]
ff = dot(f, z)
apply(u, r)
r = f - r
for k = 1 to n
  z[k] = r[k] / d[k]
p = z
rz = dot(r, z)
for it = 1 to 2000
  if rz <= 9e-10 * ff
    return
  apply(p, w)
  alpha = rz / dot(p, w)
  u = u + alpha * p
  r = r - alpha * w
  for k = 1 to n
    z[k] = r[k] / d[k]
  rn = dot(r, z)
  p = z + (rn / rz) * p
  rz = rn
`;

/** Cell units: each cell's equation and unknown recorded in its own units. */
const unitsBy = (fn) => grid(fn).map((x) => round(x, 2));

function unitDecks(rng) {
  const decks = [
    deck('units by the column', LOADS.rivet(), { plate: { units: unitsBy((i, j) => 3 ** (j - 6.5)) } }),
    deck('copper, odd units', LOADS.edge(), { plate: { ...PLATES.copper(), units: unitsBy(() => 10 ** rng.uniform(-2, 2)) } }),
    deck('mixed units', LOADS.letter(), { plate: { ...PLATES.ring(), units: unitsBy(() => 10 ** rng.uniform(-1.5, 1.5)) } }),
    deck('tidy units', LOADS.plates(), { plate: PLATES.copper() }),
    deck('last week’s figures', FAINT_CORNERS(), { plate: { ...PLATES.halves(), units: unitsBy(() => 10 ** rng.uniform(-1, 1)) }, inputs: { u: oldSheet(rng) } }),
    deck('one cell in large units', LOADS.rivet(), { plate: { units: grid((i, j) => (i === 6 && j === 6 ? 1000 : 0.001)) } }),
  ];
  for (let k = 1; k <= 2; k++) decks.push(deck(`patchwork ${k}`, randomLoad(rng), { plate: { ...randomPlate(rng), units: unitsBy(() => 10 ** rng.uniform(-1, 1)) } }));
  for (const dk of decks) dk.inputs.d = Array.from(tableOf(dk).diag);
  return decks;
}

export const precondition = {
  id: 'precondition', chapter: 6, order: 7, title: 'PRECONDITION', optional: true,
  brief: card({
    from: 'Ministry of Supply, cooling fins (fourth card)',
    body: `<p>The Ministry's outstations recorded these plates in their own units, cell by cell:
one cell's equation and its unknown in calories and inches, its neighbour's in joules and
centimetres. The physics is unchanged; the figures are not. With each table the Desk now sends its diagonal, <code>d</code>.</p>
<p>The table is symmetric and positive definite. It is a plate of the kind IN PLACE met
(conductances between 1 and 4) written in each cell's own units: row k and column k of the plate's
table are both multiplied by that cell's factor, which lies between 10<sup>&minus;3</sup> and
10<sup>3</sup>.</p>
<p>You have <code>u</code>, <code>f</code>, <code>d</code> and four spare fields: <code>r</code>,
<code>p</code>, <code>w</code>, <code>z</code>.</p>`,
    given: `${CELLS_TEXT}; <code>f</code>, not all zero; <code>d</code>, the diagonal of A
(d[k] = A[k,k], all positive).`,
    ret: `<code>u</code> with A&middot;u = f.`,
    accept: `measured in common units, each cell's equation divided by &radic;d[k]: with
g[k] = (f &minus; A&middot;u)[k] / &radic;d[k] and h[k] = f[k] / &radic;d[k], |g| &le; ${PRE_TOL}
&times; |h| (lengths straight). At most ${PRE_CAP.toLocaleString('en-GB')} cycles a deck.`,
    note: `The desk: <code>apply(x, y)</code>, ${APPLY_COST.toLocaleString('en-GB')} cycles.
Library available: <code>conjugate</code>. Filed as <code>precondition(f, d, u, r, p, w, z)</code>.`,
  }),
  hints: [
    `<p>Your CONJUGATE routine solves <em>tidy units</em> quickly and crawls on <em>units by the
column</em>, although the two are the same kind of plate. Look at d on that deck. What would the
table look like if every cell were put back into common units?</p>`,
    `<p>SCALE met this in Chapter 1, if you took that card: rewrite the problem so that its figures are comparable.
Here, divide each cell's equation by &radic;d[k] and take as the new unknown
&radic;d[k]&middot;u[k] (the old unknown in a unit &radic;d[k] times smaller): every diagonal
coefficient becomes 1 and the table stays symmetric. The bowl becomes round enough that each step makes real
progress.</p>`,
    `<p>You need not rescale anything. Run CONJUGATE's method, but wherever the new direction is
built from the residual, use z = r/d (cell by cell) instead: start with p = z, take t =
(r&middot;z)/(p&middot;Ap), and &beta; = (new r&middot;z)/(old r&middot;z), p &larr; z + &beta;p. This is
the rescaled method written in the original units (diagonal preconditioning). Conveniently, r&middot;z
is the square of the card's measure |g|.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['conjugate'], dims: ['n', 'm'],
  memory: [field('f', 'in'), field('d', 'in'), field('u', 'inout'), field('r', 'scratch'), field('p', 'scratch'), field('w', 'scratch'), field('z', 'scratch')],
  natives: { apply: applyNative },
  routines: [{ name: 'precondition', params: [vector('f', 'in'), vector('d', 'in'), vector('u', 'inout'), vector('r', 'scratch'), vector('p', 'scratch'), vector('w', 'scratch'), vector('z', 'scratch')], starter: '' }],
  tests(rng) { return unitDecks(rng); },
  check(test, mem, info) {
    return verdict(unitResidual(test, info.loaded.f, info.loaded.d, mem.u), PRE_TOL, '|(f − A·u)/√d| / |f/√d|');
  },
  limits: { cyclesPerTest: PRE_CAP },
  par: { cycles: 769024, size: 22, error: 0.299 },
  solutions: {
    intended: { sources: { precondition: SRC.precondition }, expect: 'pass' },
    naive: { sources: { precondition: 'conjugate(f, u, r, p, w)\n' }, expect: 'fail', failsOn: 'units by the column' },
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
    ? { sources: { [name]: src.replace('u = 0\n', '') }, expect: 'pass' }
    : { sources: { [name]: src.replace('u = 0\n', '') }, expect: 'fail', failsOn: 'last week’s figures' };
  job.solutions['a fixed threshold'] = { sources: { [name]: src.replaceAll(' * ff', '') }, expect: 'fail', failsOn: 'last week’s figures' };
}

/** For the chapter tests: the deck's coefficient table and its product with a plain array. */
export const plate = { tableOf, tableTimes, SIDE, CELLS };

export const jobs = [relax, inPlace, overshoot, downhill, twoDirections, conjugate, precondition];
