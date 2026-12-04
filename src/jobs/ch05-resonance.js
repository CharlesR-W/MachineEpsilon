// Chapter 5 · Resonance (Mark IV, 7 digits): eigenvalues.
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';

const P = 7;
const r7 = (x) => round(x, P);

export const chapter = {
  id: 'ch5', number: 5, title: 'Resonance', machine: 'Mark IV', precision: P,
  intro: `<p>The Mark IV is installed: seven significant figures, with the vector unit and the
double-length accumulator carried over from the Mark III.</p>
<p>A new class of client. Bridges sway, turbine blades sing, aircraft wings flutter: each
structure has its own frequencies at which it will ring if pushed, and the clients would like to
know them before the structure finds out for itself. In our terms each frequency is an eigenvalue
of a symmetric table and each shape of vibration an eigenvector. None of the methods so far will
find one: there is no set of equations to eliminate until the eigenvalue is already known.</p>`,
};

// ----------------------------------------------------------------------------- shared measures

const fmt = (x) => (x === 0 ? '0' : x.toExponential(1));

/** Square root of the sum of squares of all entries (the card's ‖A‖). */
const sizeOf = (A) => ref.normFro(A);

/**
 * The three eigen figures of §7.6, each already divided by its scale:
 * norm = | |v| − 1 |, resid = |Av − λv| / ‖A‖, value = |λ − target| / ‖A‖.
 */
function eigenFigures(A, v, lam, target) {
  const nA = sizeOf(A);
  const Av = ref.matvec(A, v);
  const res = ref.norm2(Av.map((x, i) => x - lam * v[i]));
  return { norm: Math.abs(ref.norm2(v) - 1), resid: res / nA, value: Math.abs(lam - target) / nA };
}

/** One verdict from the three figures, each against its own limit. */
function eigenVerdict(f, tol, tolValue = tol, tolResid = tol) {
  const msg = `|v| off 1 by ${fmt(f.norm)}; |Av − λv|/‖A‖ = ${fmt(f.resid)}; λ off by ${fmt(f.value)} ‖A‖`;
  if (tol === tolValue && tol === tolResid) {
    return verdict(Math.max(f.norm, f.resid, f.value), tol, 'worst of the three figures', msg);
  }
  return verdict(Math.max(f.norm / tol, f.resid / tolResid, f.value / tolValue), 1, 'worst figure / its limit', msg);
}

/** Eigenvalue of largest size of a symmetric matrix. */
function dominantOf(A) {
  const { values } = ref.symEig(A);
  return values.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
}

/** |λ2| / |λ1| for a symmetric matrix (second largest size over largest). */
function dominanceRatio(A) {
  const s = ref.symEig(A).values.map(Math.abs).sort((a, b) => b - a);
  return s.length < 2 ? 0 : s[1] / s[0];
}

/** Angle in degrees between the shape of eigenvalue lam of A and the trial column (1, 2, …, n). */
function trialAngle(A, lam) {
  const E = ref.symEig(A), n = A.length;
  const k = E.values.reduce((b, x, i) => (Math.abs(x - lam) < Math.abs(E.values[b] - lam) ? i : b), 0);
  const t = Array.from({ length: n }, (_, i) => i + 1);
  return Math.acos(Math.min(1, Math.abs(ref.dot(ref.column(E.vectors, k), t)) / ref.norm2(t))) * 180 / Math.PI;
}
const TRIAL_ANGLE = 79.5;   // decks keep a margin inside the cards' 80°

/** Random symmetric integer matrix, entries in [-k, k]. */
function randSymInt(rng, n, k) {
  const A = ref.zeros(n, n);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { A[i][j] = rng.int(-k, k); A[j][i] = A[i][j]; }
  return A;
}

/** Random symmetric integer matrix with a dominant eigenvalue: |λ2| ≤ ratio·|λ1|. */
function randDominantSym(rng, n, ratio, lo = 0, minAngle = 0) {
  for (let t = 0; t < 20000; t++) {
    const A = randSymInt(rng, n, 5);
    const u = Array.from({ length: n }, () => rng.int(-2, 2));
    const c = rng.choice([-1, 1]) * rng.int(1, 3);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) A[i][j] += c * u[i] * u[j];
    if (A.flat().some((x) => Math.abs(x) > 99)) continue;
    const q = dominanceRatio(A);
    if (q <= ratio && q >= lo) { const ang = trialAngle(A, dominantOf(A)); if (ang < TRIAL_ANGLE && ang >= minAngle) return A; }
  }
  throw new Error('randDominantSym: none found');
}

const scaleMat = (A, s) => A.map((row) => row.map((x) => r7(x * s)));

/** n orthonormal columns (as rows of the result), from Gaussian vectors. */
function randOrthogonal(rng, n) {
  const Q = [];
  while (Q.length < n) {
    let v = Array.from({ length: n }, () => rng.normal());
    for (const q of Q) { const d = ref.dot(v, q); v = v.map((x, i) => x - d * q[i]); }
    const s = ref.norm2(v);
    if (s > 1e-3) Q.push(v.map((x) => x / s));
  }
  return Q;
}

/** Symmetric matrix with (about) the given eigenvalues, entries rounded to d figures. */
function symFromSpectrum(rng, lams, d = 4) {
  const n = lams.length, Q = randOrthogonal(rng, n), A = ref.zeros(n, n);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) {
    let s = 0;
    for (let k = 0; k < n; k++) s += Q[k][i] * lams[k] * Q[k][j];
    A[i][j] = A[j][i] = round(s, d);
  }
  return A;
}

// ----------------------------------------------------------------------------- sources

export const SRC = {
  dominant: `ss = 0
for i = 1 to n
  v[i] = i
  ss = ss + dot(A[i, :], A[i, :])
v = v / sqrt(dot(v, v))
for it = 1 to 400
  matvec(A, v, w)
  lambda = dot(v, w)
  e = 0
  for i = 1 to n
    t = w[i] - lambda * v[i]
    e = e + t * t
  if e <= 1e-11 * ss
    return
  v = w / sqrt(dot(w, w))
`,
};

// ----------------------------------------------------------------------------- 5.1 DOMINANT

const DOM_TOL = 2e-5;
const DOM_CAP = 40000;

const EIGEN_ACCEPT = (tol, which) => `with ‖A‖ the square root of the sum of the squares of all
the entries of A, and &lambda;<sub>*</sub> ${which} (worked out by the Bureau from the A loaded):
| |v| &minus; 1 | &le; ${tol}, |Av &minus; lambda&middot;v| &le; ${tol} &times; ‖A‖, and
|lambda &minus; &lambda;<sub>*</sub>| &le; ${tol} &times; ‖A‖. Lengths are measured straight:
|x| is the square root of the sum of the squares.`;

export const dominant = {
  id: 'dominant', chapter: 5, order: 1, title: 'DOMINANT',
  brief: card({
    from: 'Aircraft Establishment, flutter section',
    body: `<p>Each table below describes a wing: how a push at one station is felt at every other.
A table this size has as many ways of vibrating as it has rows, each a shape v which the table
merely stretches, A&middot;v = &lambda;&middot;v. We want the one that the table stretches most:
the eigenvalue largest in size (it may be negative) and its shape.</p>
<p>The sheet <code>v</code> is reused from job to job. <code>w</code> is a spare column.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 8), symmetric
(A[i,j] = A[j,i]) and not all zero; every figure zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size.
Its eigenvalue of largest size is at least 1.25 times the size of every other eigenvalue, and its
shape is not at right angles to the column (1, 2, &hellip;, n): the angle between them is less than
80&deg;.`,
    ret: `<code>lambda</code>, the eigenvalue of largest size, and <code>v</code>, a shape for it
of length 1.`,
    accept: EIGEN_ACCEPT(DOM_TOL, 'the eigenvalue of A of largest size'),
    note: `At most ${DOM_CAP.toLocaleString('en-GB')} cycles a deck. Library available:
<code>inner</code>, <code>matvec</code>. Filed as <code>dominant(A, v, lambda, w)</code>.`,
  }),
  hints: [
    `<p>Multiply any start by A and look at the result. The parts of it lying along the various
shapes have each been stretched by their own eigenvalue. Which part has grown most? Now do it
again.</p>`,
    `<p>Repeated multiplication swells the figures (or shrinks them) without limit; scale the
column back to length 1 every time. As for the eigenvalue, A&middot;v and v are the same shape
once v has settled, so their ratio is wanted, but a ratio of single entries is risky (look at the
deck <em>a quiet corner</em>) and a ratio of lengths has lost its sign (look at <em>backwards
swing</em>). For a unit v, v&middot;(A&middot;v) is a safe measure that keeps the sign.</p>`,
    `<p>Two more traps. Multiplication can only stretch what is already in the start: if the start
has nothing along the wanted shape (<em>three bays</em> and <em>a quiet corner</em> each defeat
one tidy start) it never appears. Use an untidy start, such as v[i] = i. And decide when to stop
by measuring what the card measures, |A&middot;v &minus; lambda&middot;v|, against the size of
the figures: when the eigenvalue is negative, v changes sign every time round and never
"settles".</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['inner', 'matvec'], dims: ['n'],
  routines: [{
    name: 'dominant',
    params: [matrix('A', 'in'), vector('v', 'out'), scalar('lambda', 'out'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const third = [0.5773503, 0.5773503, 0.5773503];
    const decks = [
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[3, 1], [1, 1]] } },
      { name: 'backwards swing', dims: { n: 2 }, inputs: { A: [[-4, 1], [1, 2]] } },
      { name: 'a quiet corner', dims: { n: 3 }, inputs: { A: [[1, 0, 0], [0, 4, 2], [0, 2, 4]] } },
      { name: 'three bays', dims: { n: 3 }, inputs: { A: [[7, 1, -2], [1, 4, 1], [-2, 1, 7]] } },
      { name: 'close second', dims: { n: 3 }, inputs: { A: [[4.5, 0.5, 0], [0.5, 4.5, 0], [0, 0, 1]] } },
      { name: 'figures left on the sheet', dims: { n: 3 }, inputs: { A: [[7, 1, -2], [1, 4, 1], [-2, 1, 7]], v: third, w: third } },
      { name: 'one station', dims: { n: 1 }, inputs: { A: [[-7]] } },
      { name: 'heavy wing', dims: { n: 5 }, inputs: { A: scaleMat(randDominantSym(rng, 5, 0.8, 0.6), 10) } },
      { name: 'light wing', dims: { n: 5 }, inputs: { A: scaleMat(randDominantSym(rng, 5, 0.8, 0.6), 0.001) } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k === 1 ? 8 : rng.int(3, 8);
      decks.push({ name: `wing ${k}`, dims: { n }, inputs: { A: randDominantSym(rng, n, 0.8) } });
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.lambda === undefined) return { ok: false, message: 'lambda was never given a value' };
    const A = info.loaded.A;
    return eigenVerdict(eigenFigures(A, mem.v, mem.lambda, dominantOf(A)), DOM_TOL);
  },
  limits: { cyclesPerTest: DOM_CAP },
  par: { cycles: 25774, size: 15, error: 0.152 },
  solutions: {
    intended: { sources: { dominant: SRC.dominant }, expect: 'pass' },
    'length as the eigenvalue': {
      sources: { dominant: SRC.dominant.replace('  lambda = dot(v, w)\n', '  lambda = sqrt(dot(w, w))\n') },
      expect: 'fail', failsOn: 'backwards swing',
    },
    'level start': {
      sources: { dominant: SRC.dominant.replace('  v[i] = i\n', '  v[i] = 1\n') },
      expect: 'fail', failsOn: 'three bays',
    },
    'start on the first axis': {
      sources: { dominant: SRC.dominant.replace('  v[i] = i\n', '  v[i] = 0\n').replace('v = v / sqrt', 'v[1] = 1\nv = v / sqrt') },
      expect: 'fail', failsOn: 'a quiet corner',
    },
    'first figures compared': {
      sources: { dominant: SRC.dominant.replace('  lambda = dot(v, w)\n', '  lambda = w[1] / v[1]\n') },
      expect: 'fail', failsOn: 'a quiet corner',
    },
    'stops when lambda settles': {
      sources: { dominant: `for i = 1 to n
  v[i] = i
v = v / sqrt(dot(v, v))
old = 0
for it = 1 to 400
  matvec(A, v, w)
  lambda = dot(v, w)
  if abs(lambda - old) <= 1e-6 * abs(lambda)
    return
  old = lambda
  v = w / sqrt(dot(w, w))
` },
      expect: 'fail', failsOn: 'close second',
    },
    'stops when v settles': {
      sources: { dominant: `for i = 1 to n
  v[i] = i
v = v / sqrt(dot(v, v))
for it = 1 to 100000
  matvec(A, v, w)
  lambda = dot(v, w)
  s = sqrt(dot(w, w))
  e = 0
  for i = 1 to n
    t = w[i] / s - v[i]
    e = e + t * t
  v = w / s
  if e <= 1e-12
    return
` },
      expect: 'fail', failsOn: 'backwards swing',
    },
    'stops on a fixed figure': {
      sources: { dominant: SRC.dominant.replace('  if e <= 1e-11 * ss\n', '  if e <= 1e-10\n') },
      expect: 'fail', failsOn: 'light wing',
    },
    'starts from the sheet': {
      sources: { dominant: SRC.dominant.replace('  v[i] = i\n', '').replace('v = v / sqrt', 'if dot(v, v) == 0\n  for i = 1 to n\n    v[i] = i\nv = v / sqrt') },
      expect: 'fail', failsOn: 'figures left on the sheet',
    },
    'length with its sign': {
      sources: { dominant: SRC.dominant.replace('  lambda = dot(v, w)\n', '  lambda = sqrt(dot(w, w))\n  if dot(v, w) < 0\n    lambda = -lambda\n') },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 5.2 QUOTIENT

const QUO_TOL = 1e-5;        // the frequency, and the length of v
const QUO_SHAPE = 1e-2;      // the shape
const QUO_CAP = 23000;

SRC.quotient = `for i = 1 to n
  v[i] = i
v = v / sqrt(dot(v, v))
old = 0
for it = 1 to 400
  matvec(A, v, w)
  lambda = dot(v, w)
  v = w / sqrt(dot(w, w))
  if it > 1 and abs(lambda - old) <= 1e-7 * abs(lambda)
    return
  old = lambda
`;

export const quotient = {
  id: 'quotient', chapter: 5, order: 2, title: 'QUOTIENT',
  brief: card({
    from: 'Turbine Division, blade section',
    body: `<p>Blade tables, as before: we want the eigenvalue of largest size. This time it is the
frequency that matters. The blade will be tuned against it, so we need it to five figures; the
shape of the vibration is only wanted to show the draughtsman roughly how the blade moves.</p>
<p>The blades are long and their two leading frequencies lie close together, and the Division
pays for a fixed amount of machine time per blade.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 8), symmetric and not all zero; every figure
zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size. Its eigenvalue of largest size
is at least 1.1 times the size of every other eigenvalue, and its shape makes an angle of less than
80&deg; with the column (1, 2, &hellip;, n).`,
    ret: `<code>lambda</code>, the eigenvalue of largest size, and <code>v</code>, a shape for it
of length 1.`,
    accept: `with ‖A‖ and &lambda;<sub>*</sub> as in DOMINANT:
|lambda &minus; &lambda;<sub>*</sub>| &le; ${QUO_TOL} &times; ‖A‖ and | |v| &minus; 1 | &le;
${QUO_TOL}, but only |Av &minus; lambda&middot;v| &le; ${QUO_SHAPE} &times; ‖A‖; and at most
${QUO_CAP.toLocaleString('en-GB')} cycles a deck.`,
    note: `Library available: <code>inner</code>, <code>matvec</code>, <code>dominant</code>.
Filed as <code>quotient(A, v, lambda, w)</code>.`,
  }),
  hints: [
    `<p>Your DOMINANT routine gets the right answer here and runs out of time on the slower
blades. Watch lambda round by round on <em>long blade</em> (step through, or ask for it on the immediate
line). How many of its figures are settled
long before the shape is?</p>`,
    `<p>Suppose v is the true shape u plus a small error e of size &epsilon;, at right angles to
u. The shape is then out by &epsilon;. Work out v&middot;(A&middot;v) / (v&middot;v): the
terms of size &epsilon; cancel, and the quotient is out by only about &epsilon;&sup2;. When the shape
has three figures right, the quotient has about six.</p>`,
    `<p>So stop on the quotient v&middot;(A&middot;v) of a unit v (Rayleigh's), not on the shape:
stop as soon as it has settled to the places the card asks for: it settles about twice
as fast as the shape, and the card wants the shape only roughly. Take care how "settled" is
judged: on a slow blade successive values creep, and the last change understates how far there
is still to go.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['inner', 'matvec', 'dominant'], dims: ['n'],
  routines: [{
    name: 'quotient',
    params: [matrix('A', 'in'), vector('v', 'out'), scalar('lambda', 'out'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[5, 1], [1, 4]] } },
      { name: 'backwards swing', dims: { n: 2 }, inputs: { A: [[-4, 1], [1, 2]] } },
      { name: 'long blade', dims: { n: 8 }, inputs: { A: randDominantSym(rng, 8, 0.909, 0.9, 74) } },   // at the edge of the card's family
      { name: 'figures left on the sheet', dims: { n: 3 }, inputs: { A: [[7, 1, -2], [1, 4, 1], [-2, 1, 7]], v: [9, 9, 9], lambda: 9 } },
      { name: 'heavy blade', dims: { n: 6 }, inputs: { A: scaleMat(randDominantSym(rng, 6, 0.9, 0.85), 10) } },
      { name: 'light blade', dims: { n: 6 }, inputs: { A: scaleMat(randDominantSym(rng, 6, 0.9, 0.85), 0.001) } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(4, 8);
      decks.push({ name: `blade ${k}`, dims: { n }, inputs: { A: randDominantSym(rng, n, 0.9, 0.7) } });
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.lambda === undefined) return { ok: false, message: 'lambda was never given a value' };
    const A = info.loaded.A;
    return eigenVerdict(eigenFigures(A, mem.v, mem.lambda, dominantOf(A)), QUO_TOL, QUO_TOL, QUO_SHAPE);
  },
  limits: { cyclesPerTest: QUO_CAP },
  par: { cycles: 34287, size: 11, error: 0.297 },
  solutions: {
    intended: { sources: { quotient: SRC.quotient }, expect: 'pass' },
    naive: { sources: { quotient: 'dominant(A, v, lambda, w)\n' }, expect: 'fail', failsOn: 'long blade' },
    'largest entry as the scale': {
      sources: { quotient: `for i = 1 to n
  v[i] = i
v = v / n
old = 0
for it = 1 to 400
  matvec(A, v, w)
  k = 1
  for i = 2 to n
    if abs(w[i]) > abs(w[k])
      k = i
  lambda = w[k] / v[k]
  v = w / w[k]
  if abs(lambda - old) <= 1e-7 * abs(lambda)
    break
  old = lambda
v = v / sqrt(dot(v, v))
` },
      // a ratio of single entries carries the error of the shape, not its square: too slow
      expect: 'fail', failsOn: 'long blade',
    },
    'stops at the first small change': {
      sources: { quotient: SRC.quotient.replace('1e-7 * abs(lambda)', '3e-5 * abs(lambda)') },
      expect: 'fail', failsOn: 'long blade',
    },
    'length with its sign': {
      sources: { quotient: SRC.quotient.replace('  lambda = dot(v, w)\n', '  lambda = sqrt(dot(w, w))\n  if dot(v, w) < 0\n    lambda = -lambda\n') },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 5.3 NEAREST

const NEAR_TOL = 2e-5;
const NEAR_CAP = 6900;

/** Eigenvalue nearest mu. */
const nearestOf = (A, mu) => ref.symEig(A).values.reduce((a, b) => (Math.abs(b - mu) < Math.abs(a - mu) ? b : a));

/** |λ_near − μ| / |λ_next − μ|. */
function nearRatio(A, mu) {
  const d = ref.symEig(A).values.map((x) => Math.abs(x - mu)).sort((a, b) => a - b);
  return d.length < 2 ? 0 : d[0] / d[1];
}

/**
 * A span at the edge of NEAREST's family: seven stations, the wanted eigenvalue 1 with a neighbour
 * placed so that mu is 0.38 to 0.4 times as far from 1 as from it, and the wanted shape 76° to 79.5°
 * from the trial column.
 */
function edgeSpan(rng) {
  for (let t = 0; t < 20000; t++) {
    const other = 1 + rng.choice([-1, 1]) * rng.uniform(2, 3);
    const lams = [1, other];
    while (lams.length < 7) lams.push(rng.choice([-1, 1]) * rng.uniform(3, 9));
    const A = symFromSpectrum(rng, lams, 4);
    if (A.flat().some((x) => x !== 0 && (Math.abs(x) < 1e-3 || Math.abs(x) > 1e3))) continue;
    const vals = ref.symEig(A).values;
    const lam = vals.reduce((a, b) => (Math.abs(b - 1) < Math.abs(a - 1) ? b : a));
    const ang = trialAngle(A, lam);
    if (ang < 76 || ang >= TRIAL_ANGLE) continue;
    const nb = vals.filter((x) => x !== lam).reduce((a, b) => (Math.abs(b - lam) < Math.abs(a - lam) ? b : a));
    const mu = round(lam + (nb - lam) * rng.uniform(0.38, 0.4) / (1 + rng.uniform(0.38, 0.4)), 4);
    const q = nearRatio(A, mu);
    if (q >= 0.38 && q <= 0.4 && Math.abs(mu - lam) >= 1e-4 * sizeOf(A)) return { A, mu };
  }
  throw new Error('edgeSpan: none');
}

/** A shift near a chosen eigenvalue of A with the stated ratio, as a 4-figure decimal. */
function shiftNear(rng, A, maxRatio, minRatio = 0, minAngle = 0) {
  const vals = ref.symEig(A).values;
  for (let t = 0; t < 1000; t++) {
    const lam = rng.choice(vals);
    const gap = Math.min(...vals.filter((x) => x !== lam).map((x) => Math.abs(x - lam)));
    const mu = round(lam + rng.uniform(-0.3, 0.3) * gap, 4);
    const q = nearRatio(A, mu);
    if (q <= maxRatio && q >= minRatio && Math.abs(mu - nearestOf(A, mu)) >= 1e-4 * sizeOf(A) && trialAngle(A, nearestOf(A, mu)) < TRIAL_ANGLE && trialAngle(A, nearestOf(A, mu)) >= minAngle) return mu;
  }
  throw new Error('shiftNear: none');
}

SRC.nearest = `ss = 0
for i = 1 to n
  for j = 1 to n
    F[i,j] = A[i,j]
  F[i,i] = A[i,i] - mu
  ss = ss + dot(A[i, :], A[i, :])
  v[i] = i
factor(F, p)
v = v / sqrt(dot(v, v))
for it = 1 to 200
  solve(F, p, v, w, t)
  v = w / sqrt(dot(w, w))
  matvec(A, v, w)
  lambda = dot(v, w)
  e = 0
  for i = 1 to n
    s = w[i] - lambda * v[i]
    e = e + s * s
  if e <= 1e-11 * ss
    return
`;

const nearestParams = () => [matrix('A', 'in'), scalar('mu', 'in'), vector('v', 'out'), scalar('lambda', 'out'),
  matrix('F', 'scratch'), vector('p', 'scratch', ['n'], 'int'), vector('w', 'scratch'), vector('t', 'scratch')];

export const nearest = {
  id: 'nearest', chapter: 5, order: 3, title: 'NEAREST',
  brief: card({
    from: 'Bridge Office, wind section',
    body: `<p>For each bridge we know the frequency at which the wind will push it, &mu;. We do not
care about the bridge's highest frequency; we care about the one closest to &mu;, which is
usually somewhere in the middle of the list.</p>
<p><code>F</code> (a table the size of A), <code>p</code> (a column of whole numbers),
<code>w</code> and <code>t</code> are spare.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 7), symmetric and not all zero, every figure
zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size; and <code>mu</code>. Exactly one
eigenvalue is nearest &mu;: &mu; is at most 0.4 times as far from it as from any other
eigenvalue, and no eigenvalue is within 10<sup>&minus;5</sup>&middot;‖A‖ of &mu;. The shape of
that eigenvalue makes an angle of less than 80&deg; with the column (1, 2, &hellip;, n).`,
    ret: `<code>lambda</code>, the eigenvalue of A nearest &mu;, and <code>v</code>, a shape for
it of length 1.`,
    accept: EIGEN_ACCEPT(NEAR_TOL, 'the eigenvalue of A nearest &mu;') + ` At most
${NEAR_CAP.toLocaleString('en-GB')} cycles a deck.`,
    note: `Library available: <code>inner</code>, <code>matvec</code>, <code>dominant</code>,
<code>factor</code>, <code>solve</code>. Filed as <code>nearest(A, mu, v, lambda, F, p, w,
t)</code>.`,
  }),
  hints: [
    `<p>Repeated multiplication by A brings out the eigenvalue of largest size. Is there a table
with the same shapes as A whose largest eigenvalue belongs to the shape you want? Start with
A &minus; &mu;&middot;I: same shapes, every eigenvalue moved by &mu;. Which of them is now smallest
in size?</p>`,
    `<p>If A&middot;u = &lambda;u, then (A &minus; &mu;I)&middot;u = (&lambda; &minus; &mu;)u, and so
u = (&lambda; &minus; &mu;)&middot;(A &minus; &mu;I)<sup>&minus;1</sup>u. The inverse stretches u by
1/(&lambda; &minus; &mu;), which is largest when &lambda; is nearest &mu;. You never need the
inverse itself: "multiply v by the inverse" means "solve (A &minus; &mu;I)&middot;w = v".</p>`,
    `<p>Every round solves with the same table A &minus; &mu;I. Put it in <code>F</code>, factor it
once, and then each round is one call of <code>solve</code>, as in STANDING ORDER. Scale w back to
length 1 each time, measure the eigenvalue of A itself by v&middot;(A&middot;v), and stop when
|A&middot;v &minus; lambda&middot;v| is small against the size of A's figures (not against lambda,
which may be nearly zero).</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['inner', 'matvec', 'dominant', 'factor', 'solve'], dims: ['n'],
  routines: [{ name: 'nearest', params: nearestParams(), starter: '' }],
  tests(rng) {
    const bays = [[7, 1, -2], [1, 4, 1], [-2, 1, 7]];
    const decks = [
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[3, 1], [1, 1]], mu: 0.5 } },
      { name: 'the middle one', dims: { n: 3 }, inputs: { A: bays, mu: 5.5 } },
      { name: 'below the lot', dims: { n: 3 }, inputs: { A: [[2, -1, 0], [-1, 2, -1], [0, -1, 2]], mu: 0 } },
      { name: 'swinging below', dims: { n: 3 }, inputs: { A: bays, mu: 6.8 } },
      { name: 'nearly on it', dims: { n: 3 }, inputs: { A: bays, mu: 6.0005 } },
      { name: 'next to nothing', dims: { n: 3 }, inputs: { A: [[1, 1, 0], [1, 1.0001, 0], [0, 0, 5]], mu: 0.03 } },
      { name: 'figures left on the sheet', dims: { n: 3 }, inputs: { A: bays, mu: 8.2, v: [1, 0, -1], lambda: 9, F: bays, w: [1, 1, 1], t: [1, 1, 1] } },
    ];
    decks.push({ name: 'long span', dims: { n: 7 }, inputs: edgeSpan(rng) });   // at the edge of the card's family
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(4, 7);
      const A = randSymInt(rng, n, 9);
      decks.push({ name: `bridge ${k}`, dims: { n }, inputs: { A, mu: shiftNear(rng, A, 0.4) } });
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.lambda === undefined) return { ok: false, message: 'lambda was never given a value' };
    const A = info.loaded.A;
    return eigenVerdict(eigenFigures(A, mem.v, mem.lambda, nearestOf(A, info.loaded.mu)), NEAR_TOL);
  },
  limits: { cyclesPerTest: NEAR_CAP },
  par: { cycles: 14421, size: 20, error: 0.15 },
  solutions: {
    intended: { sources: { nearest: SRC.nearest }, expect: 'pass' },
    naive: { sources: { nearest: 'dominant(A, v, lambda, w)\n' }, expect: 'fail', failsOn: 'the middle one' },
    'shifted, not inverted': {
      // multiplies by A − μI instead of solving: finds the eigenvalue farthest from μ
      sources: { nearest: `for i = 1 to n
  for j = 1 to n
    F[i,j] = A[i,j]
  F[i,i] = A[i,i] - mu
dominant(F, v, lambda, w)
lambda = lambda + mu
` },
      expect: 'fail', failsOn: 'the middle one',
    },
    'eliminates afresh each round': {
      sources: { nearest: SRC.nearest.replace('factor(F, p)\n', '').replace('  solve(F, p, v, w, t)\n', `  for i = 1 to n
    for j = 1 to n
      F[i,j] = A[i,j]
    F[i,i] = A[i,i] - mu
  factor(F, p)
  solve(F, p, v, w, t)
`) },
      expect: 'fail', failsOn: 'long span',
    },
    'stops against lambda': {
      sources: { nearest: SRC.nearest.replace('  if e <= 1e-11 * ss\n', '  if e <= 1e-11 * lambda * lambda\n') },
      expect: 'fail', failsOn: 'next to nothing',
    },
    'stops when v settles': {
      sources: { nearest: `for i = 1 to n
  for j = 1 to n
    F[i,j] = A[i,j]
  F[i,i] = A[i,i] - mu
factor(F, p)
for i = 1 to n
  v[i] = i
v = v / sqrt(dot(v, v))
for it = 1 to 200
  solve(F, p, v, w, t)
  s = sqrt(dot(w, w))
  e = 0
  for i = 1 to n
    d = w[i] / s - v[i]
    e = e + d * d
  v = w / s
  if e <= 1e-12
    break
matvec(A, v, w)
lambda = dot(v, w)
` },
      expect: 'fail', failsOn: 'swinging below',
    },
  },
};

// ----------------------------------------------------------------------------- 5.4 ★ FAST

const FAST_TOL = 2e-5;
const DESK = 300;            // cycles per call of the shifted solve
const FAST_CAP = 2900;
const FAST_ANGLE = 25;       // degrees: the sketch is at most this far from the wanted shape

/** Index of the eigenvector most nearly parallel to s, and that |cos|. */
function nearestShape(A, s) {
  const E = ref.symEig(A), ns = ref.norm2(s);
  let best = 0, bc = -1;
  for (let k = 0; k < A.length; k++) {
    const c = Math.abs(ref.dot(ref.column(E.vectors, k), s)) / ns;
    if (c > bc) { bc = c; best = k; }
  }
  return { value: E.values[best], vector: ref.column(E.vectors, best), cos: bc };
}

/**
 * Float64 rehearsal of polishing from s by inverse iteration: shift updated every round (rqi)
 * or held at the first quotient. Returns the number of shifted solves needed to bring
 * |Av − λv| below 1e-6‖A‖, and whether it ended at the wanted eigenvalue.
 */
function rehearse(A, s, rqi) {
  const target = nearestShape(A, s).value, nA = sizeOf(A);
  let v = s.map((x) => x / ref.norm2(s));
  const quot = (x) => ref.dot(x, ref.matvec(A, x));
  let sigma = quot(v);
  for (let k = 0; k <= 30; k++) {
    const lam = quot(v);
    const r = ref.norm2(ref.matvec(A, v).map((x, i) => x - lam * v[i]));
    if (r <= 1e-6 * nA) return { solves: k, right: Math.abs(lam - target) <= 1e-6 * nA };
    if (rqi) sigma = lam;
    let w;
    try { w = ref.solve(A.map((row, i) => row.map((x, j) => x - (i === j ? sigma : 0))), v); } catch { return { solves: k + 1, right: true }; }
    const nw = ref.norm2(w);
    v = w.map((x) => x / nw);
  }
  return { solves: 99, right: false };
}

const FAST_RATIO = 0.8;     // the sketch's quotient is at most this fraction as far from λ as from any other

/** |ρ − λ| / (distance from ρ to the nearest other eigenvalue), ρ the quotient of s, λ the wanted eigenvalue. */
function quotientRatio(A, s, lam) {
  const rho = ref.dot(s, ref.matvec(A, s)) / ref.dot(s, s);
  const others = ref.symEig(A).values.filter((x) => x !== lam).map((x) => Math.abs(rho - x));
  return Math.abs(rho - lam) / Math.min(...others);
}

/** Smallest gap between two eigenvalues, relative to ‖A‖. */
const minGap = (A) => { const v = ref.symEig(A).values.slice().sort((x, y) => x - y); let g = Infinity; for (let k = 1; k < v.length; k++) g = Math.min(g, v[k] - v[k - 1]); return g / sizeOf(A); };

/**
 * A blade with a cluster of three frequencies round `centre` and a sketch of the middle one,
 * `angleDeg` from it, whose quotient lies between ratio lo and FAST_RATIO of the way (in the card's
 * sense) towards a neighbour. Kept only if, rehearsed in float64, the shift updated every round
 * needs at most 3 solves and the shift held at the sketch's quotient needs at least 8.
 */
function sketchDeck(rng, n, angleDeg, centre, lo = 0.3) {
  for (let t = 0; t < 20000; t++) {
    const g1 = rng.uniform(0.05, 0.15) * Math.abs(centre), g2 = rng.uniform(0.05, 0.15) * Math.abs(centre);
    const lams = [centre, centre + g1, centre - g2];
    while (lams.length < n) lams.push(centre + rng.choice([-1, 1]) * rng.uniform(1.5, 5));
    const A = symFromSpectrum(rng, lams, 4);
    if (A.flat().some((x) => x !== 0 && (Math.abs(x) < 1e-4 || Math.abs(x) > 10)) || minGap(A) < 1e-3) continue;
    const E = ref.symEig(A);
    const order = E.values.map((x, k) => k).sort((a, b) => Math.abs(E.values[a] - centre) - Math.abs(E.values[b] - centre));
    const u = ref.column(E.vectors, order[0]);
    let e = Array(n).fill(0);
    for (const k of order.slice(1)) { const c = rng.normal() * (k === order[1] || k === order[2] ? 1 : rng.uniform(0, 0.5)); e = e.map((x, i) => x + c * E.vectors[i][k]); }
    const ne = ref.norm2(e);
    const th = angleDeg * Math.PI / 180;
    const sk = u.map((x, i) => round(Math.cos(th) * x + Math.sin(th) * e[i] / ne, 4));
    const near = nearestShape(A, sk);
    if (near.cos <= Math.cos(FAST_ANGLE * Math.PI / 180) || near.value !== E.values[order[0]]) continue;
    const q = quotientRatio(A, sk, near.value);
    if (q < lo || q > FAST_RATIO) continue;
    const a = rehearse(A, sk, true), b = rehearse(A, sk, false);
    if (a.right && a.solves <= 3 && b.solves >= 8) return { A, s: sk };
  }
  throw new Error('sketchDeck: none');
}

SRC.fast = `ss = 0
for i = 1 to n
  ss = ss + dot(A[i, :], A[i, :])
v = s / sqrt(dot(s, s))
for it = 1 to 20
  matvec(A, v, w)
  lambda = dot(v, w)
  e = 0
  for i = 1 to n
    t = w[i] - lambda * v[i]
    e = e + t * t
  if e <= 1e-11 * ss
    return
  shifted(lambda, v, w)
  v = w / sqrt(dot(w, w))
`;

/** The Analogue Desk: solves (A − σI)x = b in float64 (machine values; shadows separately). */
const shiftedNative = {
  params: [scalar('sigma', 'in'), vector('b', 'in'), vector('x', 'out')],
  cost: DESK,
  run(io) {
    const { sigma, b, x } = io.args;
    const A = io.test.inputs.A.map((row) => row.map((v) => r7(v)));
    const n = A.length;
    if (b.length !== n) io.fault(`the desk holds a table of ${n} rows; it was sent a column of ${b.length}`);
    const solveWith = (sg, rhs) => {
      try { return ref.solve(A.map((row, i) => row.map((v, j) => v - (i === j ? sg : 0))), rhs); } catch { return null; }
    };
    const bv = [], bs = [];
    for (let i = 1; i <= n; i++) { bv.push(b.get(i)); bs.push(b.shadow(i)); }
    // an exactly singular shift is moved by 1e-7·‖A‖, as the card says
    const nudge = 1e-7 * ref.normFro(A);
    const xv = solveWith(sigma.value, bv) || solveWith(sigma.value + nudge, bv);
    if (!xv) io.fault('the desk cannot solve with this sigma');
    const xs = solveWith(sigma.shadow, bs) || solveWith(sigma.shadow + nudge, bs) || Array(n).fill(NaN);
    for (let i = 1; i <= n; i++) {
      if (!Number.isFinite(xv[i - 1])) io.fault("the desk's answer is too large to write down");
      x.set(i, xv[i - 1], xs[i - 1]);
    }
  },
};

export const fast = {
  id: 'fast', chapter: 5, order: 4, title: 'FAST', optional: true,
  brief: card({
    from: 'Turbine Division, urgent',
    body: `<p>A blade with three frequencies bunched close together. Our draughtsman has
sketched the shape of one of them by eye; the sketch is not bad, but it is not good enough to
tune against. Please give us the true shape and its frequency, quickly.</p>
<p>The Analogue Section has lent us its desk: <code>shifted(sigma, b, x)</code> solves
(A &minus; sigma&middot;I)&middot;x = b for any figure sigma you name, at a flat
${DESK} cycles a call, which is cheaper than any elimination of ours. (Should A &minus;
sigma&middot;I have no inverse at all, the desk moves sigma by 10<sup>&minus;7</sup>&middot;‖A‖ and
solves that.)
<code>w</code> is a spare column.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 8), symmetric and not all zero, its eigenvalues
all different, every figure zero or between 10<sup>&minus;4</sup> and 10 in size; and
<code>s</code>, the sketch (not all zero), which makes an angle of less than ${FAST_ANGLE}&deg; with
the true shape of one eigenvalue &lambda; (and so a larger angle with every other). The sketch's
quotient &rho; = s&middot;(A&middot;s) / (s&middot;s) is nearer &lambda; than any other eigenvalue:
at most ${FAST_RATIO} times as far from &lambda; as from any other.`,
    ret: `<code>v</code>, of length 1, and <code>lambda</code>: &lambda; and its shape.`,
    accept: EIGEN_ACCEPT(FAST_TOL, 'the eigenvalue whose shape is nearest the sketch') + ` At most
${FAST_CAP.toLocaleString('en-GB')} cycles a deck, the desk's charges included.`,
    note: `Library available: <code>inner</code>, <code>matvec</code>. The desk:
<code>shifted(sigma, b, x)</code>, ${DESK} cycles. Filed as <code>polish(A, s, v, lambda,
w)</code>.`,
  }),
  hints: [
    `<p>NEAREST held &mu; fixed because factoring was dear. The desk charges the same whatever
sigma you name. Run NEAREST's method with sigma at the quotient of the sketch, and watch the
quotient of v round by round on <em>the bunch</em>.</p>`,
    `<p>Each round of the shifted method shrinks the unwanted parts of v by the factor
|&lambda; &minus; sigma| / |&lambda;' &minus; sigma|, wanted eigenvalue over the nearest unwanted
one. With sigma held at the sketch's quotient, on <em>the bunch</em> that factor is about 0.8:
dozens of rounds. But after one round v is much better than the sketch, and so is its quotient.</p>`,
    `<p>Set sigma to the newest quotient v&middot;(A&middot;v) every round (Rayleigh, again). The
error in the quotient is about the square of the error in v; solving with a shift that good cuts
the error in v by about the factor of that error again, so the number of correct figures roughly
triples each round. Measure the residual before each call and stop as soon as it is small
enough: once v is right to the last figure, another round has nothing left to improve.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['inner', 'matvec'], dims: ['n'],
  natives: { shifted: shiftedNative },
  routines: [{
    name: 'polish',
    params: [matrix('A', 'in'), vector('s', 'in'), vector('v', 'out'), scalar('lambda', 'out'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [];
    const add = (name, n, angle, centre, lo) => { const { A, s } = sketchDeck(rng, n, angle, centre, lo); decks.push({ name, dims: { n }, inputs: { A, s } }); };
    add('the bunch', 4, 22, 3.2, 0.7);
    add('rough sketch', 6, 24, -1.7);
    add('fair sketch', 6, 15, 0.9);
    for (let k = 1; k <= 4; k++) add(`blade ${k}`, rng.int(4, 8), rng.uniform(12, 24), rng.choice([-1, 1]) * rng.uniform(0.5, 4));
    return decks;
  },
  check(test, mem, info) {
    if (mem.lambda === undefined) return { ok: false, message: 'lambda was never given a value' };
    const A = info.loaded.A;
    return eigenVerdict(eigenFigures(A, mem.v, mem.lambda, nearestShape(A, info.loaded.s).value), FAST_TOL);
  },
  limits: { cyclesPerTest: FAST_CAP },
  par: { cycles: 10864, size: 15, error: 0.019 },
  solutions: {
    intended: { sources: { polish: SRC.fast }, expect: 'pass' },
    naive: {
      // NEAREST's method with the quotient of the sketch held fixed
      sources: { polish: SRC.fast.replace('v = s / sqrt(dot(s, s))\n', 'v = s / sqrt(dot(s, s))\nmatvec(A, v, w)\nsigma = dot(v, w)\n').replace('  shifted(lambda, v, w)\n', '  shifted(sigma, v, w)\n') },
      expect: 'fail', failsOn: 'the bunch',
    },
    'a shift fixed in advance': {
      sources: { polish: SRC.fast.replace('  shifted(lambda, v, w)\n', '  shifted(1, v, w)\n') },
      expect: 'fail', failsOn: 'the bunch',
    },
  },
};

// ----------------------------------------------------------------------------- 5.5 NO SHEAR

const AXES_TOL = 1e-6;     // SPECTRUM stops once every pair is this nearly clear
const AXES_NORM_TOL = 3e-6;   // SPECTRUM compounds the length error of every turn

SRC.axes = `if b == 0
  c = 1
  s = 0
  return
tau = (a - d) / (2 * b)
t = sign(tau) / (abs(tau) + sqrt(tau * tau + 1))
c = 1 / sqrt(t * t + 1)
s = t * c
`;

/** |c² + s² − 1|, |shear in the new axes| / ‖A‖, and how far |s| exceeds c, for [[a, b], [b, d]]. */
function axesFigure(a, b, d, c, s) {
  const size = Math.hypot(a, b, b, d);
  const shear = (c * c - s * s) * b + c * s * (d - a);
  const rel = size === 0 ? (shear === 0 ? 0 : Infinity) : Math.abs(shear) / size;   // a zero plate: exactly zero
  return { norm: Math.abs(c * c + s * s - 1), shear: rel, wide: Math.max(0, Math.abs(s) - c) };
}

export const noShear = {
  id: 'no-shear', chapter: 5, order: 5, title: 'NO SHEAR',
  brief: card({
    from: 'Materials Testing Laboratory',
    body: `<p>For a flat plate under load we measure, at a point, the stress along the first axis
<code>a</code>, along the second axis <code>d</code>, and the shear between them
<code>b</code>: the symmetric table [[a, b], [b, d]]. We want to know how to turn the axes so
that the shear vanishes: the directions in which the plate is simply pulled or pushed.</p>
<p>Turn the axes so that the new first axis points along (c, s) and the new second along
(&minus;s, c). Our gauges turn at most 45&deg; either way, so c must not be smaller than |s|. In
the new axes the shear is</p>
<p class="formula">(c&sup2; &minus; s&sup2;)&middot;b + c&middot;s&middot;(d &minus; a).</p>`,
    given: `<code>a</code> and <code>d</code>, each at most 10<sup>30</sup> in size;
<code>b</code>, zero or between 10<sup>&minus;30</sup> and 10<sup>30</sup> in size.`,
    ret: `<code>c</code> and <code>s</code>: a turn (c&sup2; + s&sup2; = 1, |s| &le; c) after which
the shear is zero.`,
    accept: `| c&sup2; + s&sup2; &minus; 1 | &le; ${AXES_NORM_TOL}, |s| &minus; c &le; ${AXES_TOL}, and the shear in the new axes, worked
out from the formula above with the a, b, d loaded, is at most ${AXES_TOL} &times; ‖A‖, where
‖A‖ = &radic;(a&sup2; + 2b&sup2; + d&sup2;).`,
    note: `Filed as <code>axes(a, b, d, c, s)</code>.`,
  }),
  hints: [
    `<p>Write t = s/c. Dividing the shear by c&sup2; gives a quadratic in t: (1 &minus; t&sup2;)b +
t&middot;(d &minus; a) = 0, that is t&sup2; &minus; 2&tau;t &minus; 1 = 0 with &tau; = (d &minus;
a)/(2b). Then c = 1/&radic;(1 + t&sup2;) and s = t&middot;c; one root turns the axes by more than
45&deg;, which the card forbids. Work
the deck <em>by hand</em> with pencil first. What does the card ask when b is already zero?</p>`,
    `<p>Now step through <em>nearly square</em> with the drift display on. The textbook root
&tau; &minus; &radic;(&tau;&sup2; + 1) (or &tau; + &radic;(&tau;&sup2; + 1) when &tau; is negative)
is the difference of two nearly equal numbers once &tau; is large: SMALL DIFFERENCE again, and
the turn comes out as no turn at all.</p>`,
    `<p>The two roots of t&sup2; &minus; 2&tau;t &minus; 1 = 0 multiply to &minus;1. Compute the
large one without cancelling, as &tau; plus &radic;(&tau;&sup2; + 1) with the sign of &tau;, and get
the small one by dividing it into &minus;1: t = &minus;sign(&tau;) / (|&tau;| + &radic;(&tau;&sup2;
+ 1)), which is at most 1 in size, as the card requires. When b = 0 no turn is needed: c = 1,
s = 0.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: [],
  routines: [{
    name: 'axes',
    params: [scalar('a', 'in'), scalar('b', 'in'), scalar('d', 'in'), scalar('c', 'out'), scalar('s', 'out')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'by hand', inputs: { a: 3, b: 2, d: 0 } },
      { name: 'already square', inputs: { a: 5, b: 0, d: 2 } },
      { name: 'equal pulls', inputs: { a: 4, b: 1.5, d: 4 } },
      { name: 'nearly square', inputs: { a: 3, b: 0.0003, d: 1 } },
      { name: 'nearly square, other way', inputs: { a: 1, b: 0.0003, d: 3 } },
      { name: 'negative shear', inputs: { a: -2, b: -7, d: 5 } },
      { name: 'hardly any shear', inputs: { a: 800000, b: 0.000003, d: -0.5 } },
      { name: 'all shear', inputs: { a: 0, b: 250000, d: 0 } },
      { name: 'a whisper of shear', inputs: { a: 2, b: 3e-25, d: 1 } },
      { name: 'a heavy plate', inputs: { a: 4e29, b: -3e29, d: 1e29 } },
      { name: 'figures left on the sheet', inputs: { a: 2, b: 1, d: 2, c: 1, s: 0 } },
    ];
    for (let k = 1; k <= 6; k++) {
      const e = () => r7(rng.choice([-1, 1]) * 10 ** rng.uniform(-3, 3));
      decks.push({ name: `plate ${k}`, inputs: { a: e(), b: k % 3 === 0 ? r7(rng.uniform(-1, 1) * 1e-3) : e(), d: e() } });
    }
    return decks;
  },
  check(test, mem, info) {
    const { a, b, d } = info.loaded;
    if (mem.c === undefined || mem.s === undefined) return { ok: false, message: 'c and s must both be given values' };
    const f = axesFigure(a, b, d, mem.c, mem.s);
    return verdict(Math.max(f.norm / AXES_NORM_TOL, f.shear / AXES_TOL, f.wide / AXES_TOL), 1, 'worst figure / its limit',
      `|c² + s² − 1| = ${fmt(f.norm)}; shear / ‖A‖ = ${fmt(f.shear)}; |s| − c = ${fmt(f.wide)}`);
  },
  limits: { cyclesPerTest: 500 },
  par: { cycles: 593, size: 8, error: 0.329 },
  solutions: {
    intended: { sources: { axes: SRC.axes }, expect: 'pass' },
    naive: {
      sources: { axes: `if b == 0\n  c = 1\n  s = 0\n  return\ntau = (d - a) / (2 * b)\nif tau >= 0\n  t = tau - sqrt(tau * tau + 1)\nelse\n  t = tau + sqrt(tau * tau + 1)\nc = 1 / sqrt(t * t + 1)\ns = t * c\n` },
      expect: 'fail', failsOn: 'nearly square',
    },
    'sign forgotten': {
      sources: { axes: SRC.axes.replace('t = sign(tau) / (abs(tau) + sqrt(tau * tau + 1))', 't = 1 / (tau + sqrt(tau * tau + 1))') },
      expect: 'fail', failsOn: 'nearly square, other way',
    },
    'no guard for a square plate': {
      sources: { axes: SRC.axes.replace('if b == 0\n  c = 1\n  s = 0\n  return\n', '') },
      expect: 'fail', failsOn: 'already square',
    },
    'by the double angle': {
      // cos 2θ = (a − d)/r, then the half-angle formulas: 1 − cos 2θ cancels when the shear is small
      sources: { axes: `r = sqrt((a - d) * (a - d) + 4 * b * b)\nif r == 0\n  c = 1\n  s = 0\n  return\nk = (a - d) / r\nc = sqrt((1 + k) / 2)\ns = sqrt((1 - k) / 2)\nif b < 0\n  s = -s\n` },
      expect: 'fail', failsOn: 'nearly square',
    },
    'double angle, sine kept': {
      // sin 2θ = 2b/r carries the small figure: s = sin 2θ / (2c), no cancellation
      sources: { axes: `if b == 0\n  c = 1\n  s = 0\n  return\nr = sqrt((a - d) * (a - d) + 4 * b * b)\nk = abs(a - d) / r\nc = sqrt((1 + k) / 2)\ns = b / (r * c)\nif a < d\n  s = -s\n` },
      expect: 'pass',
    },
    'leaves a whisper of shear': {
      // no turn at all when the shear already meets the card: barely compliant, and SPECTRUM must still finish
      sources: { axes: SRC.axes.replace('if b == 0\n', 'if abs(b) <= 9e-7 * max(abs(a), abs(d))\n') },
      expect: 'pass',
    },
    'a square root by halving': {
      // c from Newton's rule for 1/sqrt(t² + 1), stopped once c²·(t² + 1) is within 2e-6 of 1: sound
      sources: { axes: SRC.axes.replace('c = 1 / sqrt(t * t + 1)', 'g = t * t + 1\nc = 1\nwhile abs(g * c * c - 1) > 2e-6\n  c = (c + 1 / (g * c)) / 2') },
      expect: 'pass',
    },
    'a rough square root': {
      // the same stopped at 6e-6: turns a shade too long, which SPECTRUM compounds
      sources: { axes: SRC.axes.replace('c = 1 / sqrt(t * t + 1)', 'g = t * t + 1\nc = 1\nwhile abs(g * c * c - 1) > 6e-6\n  c = (c + 1 / (g * c)) / 2') },
      expect: 'fail',
    },
    'the larger root': {
      // the other root of the quadratic, computed without cancelling: clears the shear, but turns more than
      // 45 degrees, which the card forbids (and which stops SPECTRUM's sweeps from settling)
      sources: { axes: SRC.axes.replace('t = sign(tau) / (abs(tau) + sqrt(tau * tau + 1))', 't = -sign(tau) * (abs(tau) + sqrt(tau * tau + 1))') },
      expect: 'fail', failsOn: 'by hand',
    },
  },
};

// ----------------------------------------------------------------------------- 5.6 SPECTRUM

const SPEC_TOL = 1e-4;

/** Largest |λ_k − μ_k| / ‖A‖ after sorting both lists. */
function spectrumFigure(A, lam) {
  const ref_ = ref.symEig(A).values.slice().sort((x, y) => x - y);
  const got = lam.slice().sort((x, y) => x - y);
  const nA = sizeOf(A);
  let worst = 0;
  for (let k = 0; k < ref_.length; k++) {
    const e = Math.abs(got[k] - ref_[k]) / nA;
    if (!(e <= worst)) worst = Number.isNaN(e) ? Infinity : e;
  }
  return worst;
}

SRC.spectrum = `ss = 0
for i = 1 to n
  ss = ss + dot(A[i, :], A[i, :])
for sweep = 1 to 20
  off = 0
  for p = 1 to n-1
    off = off + dot(A[p, p+1:n], A[p, p+1:n])
  if off <= 1e-10 * ss
    break
  for p = 1 to n-1
    for q = p+1 to n
      if abs(A[p,q]) > 1e-15 * sqrt(ss)
        axes(A[p,p], A[p,q], A[q,q], c, s)
        for k = 1 to n
          x = A[k,p]
          y = A[k,q]
          A[k,p] = c * x + s * y
          A[k,q] = c * y - s * x
        for k = 1 to n
          x = A[p,k]
          y = A[q,k]
          A[p,k] = c * x + s * y
          A[q,k] = c * y - s * x
for i = 1 to n
  lam[i] = A[i,i]
`;

export const spectrum = {
  id: 'spectrum', chapter: 5, order: 6, title: 'SPECTRUM',
  brief: card({
    from: 'Admiralty, hull vibration',
    body: `<p>For each hull section we want every frequency, not just one: the whole list of
eigenvalues of a small symmetric table. Their order does not matter.</p>
<p>You may write over <code>A</code>. <code>v</code> and <code>w</code> are spare columns.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 6), symmetric and not all zero; every figure
zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size.`,
    ret: `<code>lam</code>, the n eigenvalues of A (repeated ones repeated), in any order.`,
    accept: `put in increasing order, each figure of <code>lam</code> is within ${SPEC_TOL} &times;
‖A‖ of the Bureau's corresponding eigenvalue of the A loaded, ‖A‖ being the square root of the
sum of the squares of its entries.`,
    note: `Library available: <code>inner</code>, <code>matvec</code>, <code>dominant</code>,
<code>axes</code>. Filed as <code>spectrum(A, lam, v, w)</code>.`,
  }),
  hints: [
    `<p>Turning the axes does not change the frequencies: if J is a turn, J<sup>T</sup>AJ has
the same eigenvalues as A. A table with nothing off its diagonal has its eigenvalues on the
diagonal. NO SHEAR found the turn that clears the off-diagonal of a two-by-two; on
<em>two by two</em> that is the whole job.</p>`,
    `<p>On a larger table choose two axes p and q and turn just those two, by the angle that
<code>axes</code> gives for the two-by-two [[A[p,p], A[p,q]], [A[p,q], A[q,q]]]. Columns p and q
of A change, and then rows p and q, and A[p,q] becomes zero. Watch <em>three by hand</em>: the
next turn spoils the zero you just made. Yet add up the squares of all the off-diagonal entries
after each turn.</p>`,
    `<p>Each such turn takes exactly 2&middot;A[p,q]&sup2; out of the off-diagonal sum of squares
and puts it on the diagonal; the other figures it disturbs only trade squares among themselves. So clear every pair (p, q) in turn,
over and over, and the off-diagonal dies away (Jacobi, 1846; it took a machine to make it
practical). Stop when what is left off the diagonal is negligible against the size of A, and read
the eigenvalues off the diagonal.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['inner', 'matvec', 'dominant', 'axes'], dims: ['n'],
  routines: [{
    name: 'spectrum',
    params: [matrix('A', 'inout'), vector('lam', 'out'), vector('v', 'scratch'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[3, 2], [2, 0]] } },
      { name: 'three by hand', dims: { n: 3 }, inputs: { A: [[2, 1, 0], [1, 2, 1], [0, 1, 2]] } },
      { name: 'already clear', dims: { n: 3 }, inputs: { A: [[5, 0, 0], [0, -2, 0], [0, 0, 3]] } },
      { name: 'equal and opposite', dims: { n: 3 }, inputs: { A: [[0, 3, 4], [3, 0, 0], [4, 0, 0]] } },
      { name: 'a repeated frequency', dims: { n: 3 }, inputs: { A: [[2, 1, 1], [1, 2, 1], [1, 1, 2]] } },
      { name: 'figures left on the sheet', dims: { n: 3 }, inputs: { A: [[4, 1, 0], [1, 4, 1], [0, 1, 4]], lam: [9, 9, 9] } },
      { name: 'close pair', dims: { n: 4 }, inputs: { A: symFromSpectrum(rng, [1, 1.001, 3, -2], 5) } },
      { name: 'one section', dims: { n: 1 }, inputs: { A: [[-3.5]] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k === 1 ? 6 : rng.int(4, 6);
      decks.push({ name: `hull ${k}`, dims: { n }, inputs: { A: k === 4 ? scaleMat(randSymInt(rng, n, 9), 30) : randSymInt(rng, n, 9) } });
    }
    return decks;
  },
  check(test, mem, info) {
    return verdict(spectrumFigure(info.loaded.A, mem.lam), SPEC_TOL, 'worst eigenvalue error / ‖A‖');
  },
  limits: { cyclesPerTest: 12000 },
  par: { cycles: 25888, size: 25, error: 0.028 },
  solutions: {
    intended: { sources: { spectrum: SRC.spectrum }, expect: 'pass' },
    naive: {
      sources: { spectrum: SRC.spectrum.replace('for sweep = 1 to 20', 'for sweep = 1 to 1') },
      expect: 'fail', failsOn: 'hull 1',
    },
    'largest, then the rest': {
      // dominant eigenpair, remove it (A − λvvᵀ), repeat
      sources: { spectrum: `for k = 1 to n
  dominant(A, v, l, w)
  lam[k] = l
  for i = 1 to n
    for j = 1 to n
      A[i,j] = A[i,j] - l * v[i] * v[j]
` },
      expect: 'fail', failsOn: 'equal and opposite',
    },
  },
};

// ----------------------------------------------------------------------------- 5.7 ★ THREE DIAGONALS

const TRI_TOL = 1e-4;   // MIRROR may be off by its card's 1e-4; this job and the next inherit about half of that
const TRI_CAP = 9000;

/** Eigenvalues of the symmetric tridiagonal with diagonal d and off-diagonal e. */
function tridiagonalValues(d, e) {
  const n = d.length, T = ref.zeros(n, n);
  for (let i = 0; i < n; i++) { T[i][i] = d[i]; if (i < n - 1) T[i][i + 1] = T[i + 1][i] = e[i]; }
  return ref.symEig(T).values;
}

/** Largest |λ_k(T) − λ_k(A)| / ‖A‖ after sorting both. */
function sameSpectrum(A, d, e) {
  return spectrumFigure(A, tridiagonalValues(d, e));
}

SRC.tridiag = `for k = 1 to n-2
  if dot(A[k+2:n, k], A[k+2:n, k]) == 0
    e[k] = A[k+1, k]
  else
    mirror(A[k+1:n, k], v[k+1:n], alpha, beta)
    e[k] = alpha
    for i = k+1 to n
      w[i] = beta * dot(A[i, k+1:n], v[k+1:n])
    g = beta * dot(w[k+1:n], v[k+1:n]) / 2
    w[k+1:n] = w[k+1:n] - g * v[k+1:n]
    for i = k+1 to n
      A[i, k+1:n] = A[i, k+1:n] - v[i] * w[k+1:n] - w[i] * v[k+1:n]
  d[k] = A[k,k]
d[n-1] = A[n-1, n-1]
d[n] = A[n,n]
e[n-1] = A[n, n-1]
`;

/** Symmetric integer matrix with entries in [-k, k] that is already tridiagonal in a block. */
function blockTridiagonal() {
  return [
    [4, 1, 0, 0, 0],
    [1, 3, 0, 0, 0],
    [0, 0, 2, 5, 1],
    [0, 0, 5, -1, 2],
    [0, 0, 1, 2, 6],
  ];
}

export const threeDiagonals = {
  id: 'three-diagonals', chapter: 5, order: 7, title: 'THREE DIAGONALS', optional: true,
  brief: card({
    from: 'Admiralty, hull vibration (second card)',
    body: `<p>The hull sections have grown to eleven stations. Before we pay for the frequencies we
want the tables brought to a cheaper form: a table with nothing outside its diagonal and the two
lines next to it, with exactly the same eigenvalues as the original.</p>
<p>You may write over <code>A</code>. <code>v</code> and <code>w</code> are spare columns.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (2 &le; n &le; 11), symmetric and not all zero;
every figure zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size.`,
    ret: `<code>d</code> (n figures) and <code>e</code> (n &minus; 1 figures): the symmetric table T
with d on its diagonal, e beside it on both sides, and zero elsewhere, having the eigenvalues of
A.`,
    accept: `put in increasing order, each eigenvalue of T is within ${TRI_TOL} &times; ‖A‖ of the
corresponding eigenvalue of the A loaded; at most ${TRI_CAP.toLocaleString('en-GB')} cycles a
deck.`,
    note: `Library available: <code>inner</code>, <code>matvec</code>, <code>mirror</code>,
<code>axes</code>, <code>spectrum</code>. Filed as <code>tridiag(A, d, e, v, w)</code>.`,
  }),
  hints: [
    `<p>Which changes to A keep its eigenvalues? Replacing A by H&middot;A&middot;H for a mirror H
does (a mirror is its own inverse and its own transpose). A mirror applied on the left only does
not. Could MIRROR's reflection clear most of the first column?</p>`,
    `<p>A mirror that sends A[2:n, 1] to (alpha, 0, &hellip;, 0) and leaves row and column 1 alone
clears column 1 below the second row, and, since H&middot;A&middot;H is symmetric, row 1 too.
Why not clear everything below the diagonal, as in TRIANGLE BY MIRRORS? Because the mirror on the
right would fill it all in again: the first row and column have to be left out of the mirror, and
that costs one line below the diagonal.</p>`,
    `<p>For k = 1 to n &minus; 2: take the mirror v, &beta; that sends A[k+1:n, k] to (alpha, 0,
&hellip;), and replace the trailing block B = A[k+1:n, k+1:n] by H&middot;B&middot;H. That need not
be done as two products: put &beta;&middot;B&middot;v in w, take g = &beta;&middot;(w&middot;v)/2
and w &larr; w &minus; g&middot;v; then H&middot;B&middot;H = B &minus; v&middot;w<sup>T</sup> &minus;
w&middot;v<sup>T</sup>. Then e[k] = alpha and d[k] = A[k,k]. When A[k+2:n, k] is already zero
there is nothing to do (and MIRROR is not to be handed a column of zeros).</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['inner', 'matvec', 'mirror', 'axes', 'spectrum'], dims: ['n'],
  routines: [{
    name: 'tridiag',
    params: [matrix('A', 'inout'), vector('d', 'out'), vector('e', 'out', ['n-1']), vector('v', 'scratch'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'three by hand', dims: { n: 3 }, inputs: { A: [[1, 3, 4], [3, 2, 1], [4, 1, 3]] } },
      { name: 'two stations', dims: { n: 2 }, inputs: { A: [[5, 2], [2, 5]] } },
      { name: 'already in form', dims: { n: 5 }, inputs: { A: blockTridiagonal() } },
      { name: 'figures left on the sheet', dims: { n: 4 }, inputs: { A: [[2, 1, 1, 1], [1, 2, 1, 1], [1, 1, 2, 1], [1, 1, 1, 2]], d: [7, 7, 7, 7], e: [7, 7, 7] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k <= 2 ? 11 : rng.int(6, 10);
      decks.push({ name: `section ${k}`, dims: { n }, inputs: { A: k === 2 ? scaleMat(randSymInt(rng, n, 9), 0.01) : randSymInt(rng, n, 9) } });
    }
    return decks;
  },
  check(test, mem, info) {
    return verdict(sameSpectrum(info.loaded.A, mem.d, mem.e), TRI_TOL, 'worst eigenvalue shift / ‖A‖');
  },
  limits: { cyclesPerTest: TRI_CAP },
  par: { cycles: 9288, size: 15, error: 0.006 },
  solutions: {
    intended: { sources: { tridiag: SRC.tridiag }, expect: 'pass' },
    naive: {
      // the mirror applied on the left only, as in TRIANGLE BY MIRRORS: not a similarity
      sources: { tridiag: `for k = 1 to n-2
  if dot(A[k+2:n, k], A[k+2:n, k]) != 0
    mirror(A[k+1:n, k], v[k+1:n], alpha, beta)
    for j = 1 to n
      t = beta * dot(v[k+1:n], A[k+1:n, j])
      A[k+1:n, j] = A[k+1:n, j] - t * v[k+1:n]
for k = 1 to n
  d[k] = A[k,k]
for k = 1 to n-1
  e[k] = A[k+1, k]
` },
      expect: 'fail', failsOn: 'three by hand',
    },
    'no guard for a cleared column': {
      sources: { tridiag: SRC.tridiag.replace('  if dot(A[k+2:n, k], A[k+2:n, k]) == 0\n    e[k] = A[k+1, k]\n  else\n', '  if 0 > 1\n    e[k] = A[k+1, k]\n  else\n') },
      expect: 'fail', failsOn: 'already in form',
    },
    'turn to diagonal': {
      // SPECTRUM's turns, then the diagonal as d and zeros as e: correct, but far too slow at eleven
      sources: { tridiag: `spectrum(A, d, v, w)\nfor k = 1 to n-1\n  e[k] = 0\n` },
      expect: 'fail', failsOn: 'section 1',
    },
  },
};

// ----------------------------------------------------------------------------- 5.8 ★ SPECTRUM, LARGER

const BIG_TOL = 1e-4;
const BIG_CAP = 40000;

SRC.fullspectrum = `tridiag(A, d, e, v, w)
hi = n
for it = 1 to 30 * n
  if hi == 1
    break
  if abs(e[hi-1]) <= 1e-9 * (abs(d[hi-1]) + abs(d[hi]))
    hi = hi - 1
  else
    lo = hi - 1
    while lo > 1 and abs(e[lo-1]) > 1e-9 * (abs(d[lo-1]) + abs(d[lo]))
      lo = lo - 1
    h = (d[hi-1] - d[hi]) / 2
    r = sqrt(h * h + e[hi-1] * e[hi-1])
    if h < 0
      r = -r
    mu = d[hi] - e[hi-1] * e[hi-1] / (h + r)
    x = d[lo] - mu
    z = e[lo]
    for k = lo to hi-1
      r = sqrt(x * x + z * z)
      c = x / r
      s = z / r
      if k > lo
        e[k-1] = r
      p = d[k]
      q = d[k+1]
      f = e[k]
      d[k] = c * c * p + 2 * c * s * f + s * s * q
      d[k+1] = s * s * p - 2 * c * s * f + c * c * q
      e[k] = c * s * (q - p) + (c * c - s * s) * f
      if k < hi-1
        x = e[k]
        z = s * e[k+1]
        e[k+1] = c * e[k+1]
for i = 1 to n
  lam[i] = d[i]
`;

export const fullSpectrum = {
  id: 'spectrum-larger', chapter: 5, order: 8, title: 'SPECTRUM, LARGER', optional: true,
  brief: card({
    from: 'Admiralty, hull vibration (third card)',
    body: `<p>Every frequency of the eleven-station sections, as in SPECTRUM. The Admiralty has
seen our bill for SPECTRUM and will pay for no more than
${BIG_CAP.toLocaleString('en-GB')} cycles a section.</p>
<p>You may write over <code>A</code>; <code>d</code>, <code>e</code>, <code>v</code> and
<code>w</code> are spare.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (2 &le; n &le; 11), symmetric and not all zero;
every figure zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size.`,
    ret: `<code>lam</code>, the n eigenvalues of A, in any order.`,
    accept: `as SPECTRUM, within ${BIG_TOL} &times; ‖A‖; at most
${BIG_CAP.toLocaleString('en-GB')} cycles a deck.`,
    note: `Library available: <code>inner</code>, <code>matvec</code>, <code>mirror</code>,
<code>axes</code>, <code>spectrum</code>, <code>tridiag</code>. Filed as
<code>fullspectrum(A, lam, d, e, v, w)</code>.`,
  }),
  hints: [
    `<p>Your SPECTRUM routine spends its time refilling zeros it has already made. Hand the table
to <code>tridiag</code> first, then work on d and e alone. Clear the line below the diagonal with
turns of neighbouring axes, top to bottom (keep each turn's c and s in v and w): that writes T as
(turns) &times; (upper triangle). Now multiply the two back in the other order. The result has the
same eigenvalues (the turns are applied on both sides), and it is three-diagonal again. Repeat, and
watch e[n&minus;1]: in the long run it shrinks round by round (it may grow at first, and it never
shrinks if two eigenvalues are equal and opposite). DOMINANT, working on every shape at once.</p>`,
    `<p>It shrinks by about the ratio of the two smallest eigenvalues, which can be close to 1.
Shift, as in NEAREST: factor T &minus; &mu;I instead, and add &mu;I back after the reversed
product. With &mu; near an eigenvalue the last off-diagonal figure collapses in two or three
rounds. Take &mu; to be the eigenvalue of the bottom two-by-two nearer its bottom-right figure
(the plain bottom-right figure can stall, as <em>two stations</em> shows). When the last
off-diagonal figure is negligible against its neighbours on the diagonal, the bottom diagonal
figure is an eigenvalue: set it aside and carry on with the part above. If a figure higher up
becomes negligible, work on the part below it.</p>`,
    `<p>You need not store the turns at all. The first turn of a round is fixed by the first
column of T &minus; &mu;I: make it from x = d[lo] &minus; &mu; and z = e[lo], and apply it to T
itself, on both sides. One stray figure appears just outside the three lines; a turn of the next
pair of axes, made from the new e[k&minus;1] and the stray figure, moves it one place down, until
it falls off the end. The table that results is the one the round of the last memo would give
(Francis's implicit QR step, with Wilkinson's shift), at a few dozen cycles a row.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['inner', 'matvec', 'mirror', 'axes', 'spectrum', 'tridiag'], dims: ['n'],
  routines: [{
    name: 'fullspectrum',
    params: [matrix('A', 'inout'), vector('lam', 'out'), vector('d', 'scratch'), vector('e', 'scratch', ['n-1']), vector('v', 'scratch'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'two stations', dims: { n: 2 }, inputs: { A: [[5, 2], [2, 5]] } },
      { name: 'three by hand', dims: { n: 3 }, inputs: { A: [[1, 3, 4], [3, 2, 1], [4, 1, 3]] } },
      { name: 'already in form', dims: { n: 5 }, inputs: { A: blockTridiagonal() } },
      { name: 'close pair', dims: { n: 6 }, inputs: { A: symFromSpectrum(rng, [1, 1.0005, 3, -2, 5, 0.2], 5) } },
      { name: 'figures left on the sheet', dims: { n: 4 }, inputs: { A: [[2, 1, 1, 1], [1, 2, 1, 1], [1, 1, 2, 1], [1, 1, 1, 2]], lam: [7, 7, 7, 7] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k <= 2 ? 11 : rng.int(8, 11);
      decks.push({ name: `section ${k}`, dims: { n }, inputs: { A: k === 3 ? scaleMat(randSymInt(rng, n, 9), 50) : randSymInt(rng, n, 9) } });
    }
    return decks;
  },
  check(test, mem, info) {
    return verdict(spectrumFigure(info.loaded.A, mem.lam), BIG_TOL, 'worst eigenvalue error / ‖A‖');
  },
  limits: { cyclesPerTest: BIG_CAP },
  par: { cycles: 42636, size: 35, error: 0.013 },
  solutions: {
    intended: { sources: { fullspectrum: SRC.fullspectrum }, expect: 'pass' },
    naive: { sources: { fullspectrum: 'spectrum(A, lam, v, w)\n' }, expect: 'fail', failsOn: 'section 1' },
    'bottom figure as the shift': {
      sources: { fullspectrum: SRC.fullspectrum.replace('    mu = d[hi] - e[hi-1] * e[hi-1] / (h + r)\n', '    mu = d[hi]\n') },
      expect: 'fail', failsOn: 'two stations',
    },
    'no shift': {
      sources: { fullspectrum: SRC.fullspectrum.replace('    mu = d[hi] - e[hi-1] * e[hi-1] / (h + r)\n', '    mu = 0\n') },
      expect: 'fail', failsOn: 'section 1',
    },
    'three diagonals, then counting': {
      // Sturm counts: the negative pivots of T − xI (no exchanges) number the eigenvalues below x; halve intervals
      sources: { fullspectrum: `tridiag(A, d, e, v, w)
lo = d[1] - abs(e[1])
hi = d[1] + abs(e[1])
for i = 2 to n
  r = abs(e[i-1])
  if i < n
    r = r + abs(e[i])
  lo = min(lo, d[i] - r)
  hi = max(hi, d[i] + r)
tol = 1e-6 * max(abs(lo), abs(hi))
for k = 1 to n
  a = lo
  b = hi
  while b - a > tol
    x = (a + b) / 2
    cnt = 0
    q = d[1] - x
    if q < 0
      cnt = cnt + 1
    for i = 2 to n
      if q == 0
        q = 1e-30
      q = d[i] - x - e[i-1] * e[i-1] / q
      if q < 0
        cnt = cnt + 1
    if cnt >= k
      b = x
    else
      a = x
  lam[k] = (a + b) / 2
` },
      expect: 'pass',
    },
  },
};

/** For the chapter tests. */
export const helpers = { trialAngle, quotientRatio, FAST_RATIO };

export const jobs = [dominant, quotient, nearest, fast, noShear, spectrum, threeDiagonals, fullSpectrum];
