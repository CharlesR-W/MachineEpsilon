// Chapter 5 · Resonance (Mark IV, 7 digits): eigenvalues.
import { ref } from '../engine/index.js';
import { card, round, verdict, fmtMeasure, scalar, vector, matrix } from './util.js';

const P = 7;
const r7 = (x) => round(x, P);

export const chapter = {
  id: 'ch5', number: 5, title: 'Resonance', machine: 'Mark IV', precision: P,
  intro: `<p>The Mark IV keeps 7 significant digits, and <code>acc</code> keeps 14. The vector
unit carries over from the Mark III.</p>
<p>This chapter's clients want the frequencies at which a structure vibrates. Each frequency comes
from an eigenvalue of a symmetric matrix A (one with A[i, j] = A[j, i]). An eigenvalue is a number
&lambda; for which some vector v, not all zero, has A&middot;v = &lambda;&middot;v: A only stretches
v, by the factor &lambda;. That v is an eigenvector, and it gives the shape of the vibration. An n
by n symmetric matrix has n eigenvalues (some may be equal), and its eigenvectors can be chosen
at right angles to each other.</p>
<p>The solvers of earlier chapters need every coefficient of the equations to be known. In
(A &minus; &lambda;I)&middot;v = 0 the unknown &lambda; sits inside the coefficients, so they cannot
be used directly. The methods in this chapter repeat a step until
the answer stops changing.</p>`,
};

// ----------------------------------------------------------------------------- shared measures

const fmt = (x) => fmtMeasure(x);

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
  const msg = `The length of v is off from 1 by ${fmt(f.norm)}; A·v is off from lam·v by ${fmt(f.resid)} × ‖A‖; lam is off from the eigenvalue by ${fmt(f.value)} × ‖A‖`;
  if (tol === tolValue && tol === tolResid) {
    return verdict(Math.max(f.norm, f.resid, f.value), tol, 'the largest of the three misses below', msg);
  }
  return verdict(Math.max(f.norm / tol, f.resid / tolResid, f.value / tolValue), 1, 'the largest of the three misses below, each divided by its own limit,', msg);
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
  dominant: `n = len(A)
ss = 0
for i in range(n):
    v[i] = i + 1
    ss = ss + dot(A[i, :], A[i, :])
v[:] = v / sqrt(dot(v, v))
for it in range(400):
    w[:] = A @ v
    lam = dot(v, w)
    e = 0
    for i in range(n):
        t = w[i] - lam * v[i]
        e = e + t * t
    if e <= 1e-11 * ss:
        return lam
    v[:] = w / sqrt(dot(w, w))
return lam
`,
};

// ----------------------------------------------------------------------------- 5.1 DOMINANT

const DOM_TOL = 2e-5;
const DOM_CAP = 40000;

const EIGEN_ACCEPT = (tol, which) => `| |v| &minus; 1 | &le; ${tol}, |A&middot;v &minus;
lam&middot;v| &le; ${tol} &times; ‖A‖ and |lam &minus; &lambda;<sub>*</sub>| &le; ${tol} &times;
‖A‖, for the A loaded, the v written and the lam returned. &lambda;<sub>*</sub> is ${which}, computed by
the Bureau. ‖A‖ is the square root of the sum of the squares of all the entries of A, and |x| is
the length of a vector x, the square root of the sum of the squares of its entries.`;

/** acceptPlain for the eigenvalue jobs that measure all three figures against one tolerance. */
const EIGEN_PLAIN = (tolWords) => `v must have length 1, A&middot;v must equal lam&middot;v, and
lam must equal the eigenvalue asked for, each to within ${tolWords} (the last two measured
against ‖A‖, the size of A).`;

/** A matrix family sentence shared by the eigenvalue cards. */
const SYM = (nMax, lo = '10<sup>&minus;3</sup>', hi = '10<sup>3</sup>') => `<code>A</code>, n by n
(${nMax}), symmetric (A[i, j] = A[j, i]) and not all zero. Every entry is zero or between ${lo} and
${hi} in size.`;

/** Random-deck names: the number of the deck and its size (ONBOARDING §6.5). */
const randName = (k, n) => `random ${k}, n = ${n}`;

export const dominant = {
  id: 'dominant', chapter: 5, order: 1, title: 'DOMINANT',
  brief: card({
    ret: `Return <code>lam</code>, the eigenvalue of A largest in size (it may be negative), and
write into <code>v</code> an eigenvector for it of length 1.`,
    budget: `At most ${DOM_CAP.toLocaleString('en-GB')} cycles per deck.`,
    given: `${SYM('n &le; 8')} The eigenvalue largest in size is at least 1.25 times the size of
every other eigenvalue. Its eigenvector makes an angle of less than 80&deg; with the vector
(1, 2, &hellip;, n). <code>v</code> may hold old numbers when your routine starts: write every entry.
<code>w</code> is a scratch vector for your own use.`,
    accept: EIGEN_ACCEPT(DOM_TOL, 'the eigenvalue of A largest in size'),
    acceptPlain: EIGEN_PLAIN('2&times;10<sup>&minus;5</sup>'),
    note: `You may use <code>s = dot(x, y)</code> (s = x&middot;y) and
<code>y[:] = A @ x</code> (y = A&middot;x). Once accepted, this routine is filed in the
library as <code>lam = dominant(A, v, w)</code>.`,
    from: 'Aircraft Establishment, flutter section',
    body: `<p>Each matrix describes a wing: A[i, j] is how much a push at station i moves station j.
We want the strongest way the wing can vibrate: the eigenvalue largest in size, and its
eigenvector.</p>`,
  }),
  hints: [
    `<p>Start from a vector v of length 1, set w = A&middot;v, scale w to length 1, and repeat.
Step through <em>two by two</em> (A = [[3, 1], [1, 1]]) and watch v: after a few rounds its
leading digits stop changing, and A&middot;v is then a multiple of v. That multiple is the
eigenvalue, 3.41421.</p>`,
    `<p>Write the start v as a sum of eigenvectors. Each multiplication by A multiplies each part by
its own eigenvalue, so the part belonging to the eigenvalue largest in size grows fastest. Three
decks catch the usual mistakes. On <em>eigenvector (1, 0, -1)</em>
(A = [[7, 1, &minus;2], [1, 4, 1], [&minus;2, 1, 7]]) a start of all 1s has no part along the
wanted eigenvector (1, 0, &minus;1), so that part never appears. On <em>largest one negative</em>
(A = [[&minus;4, 1], [1, 2]]) the eigenvalue is &minus;4.16228: v changes sign every round, and
the length |A&middot;v| gives 4.16228 without the sign. On <em>row 0 is (1, 0, 0)</em>
(A = [[1, 0, 0], [0, 4, 2], [0, 2, 4]]) the wanted eigenvector is (0, 1, 1)/&radic;2, so
w[0]/v[0] divides by 0.</p>`,
    `<p>This is the power method. Start from v[i] = i + 1, that is (1, 2, &hellip;, n), scaled to
length 1 (the card promises this start has a part along the wanted eigenvector). Each round:
w = A&middot;v; lam = v&middot;w (for v of length 1 this keeps the sign); then measure
|w &minus; lam&middot;v| and stop if it is below about 3&times;10<sup>&minus;6</sup> &times; ‖A‖;
otherwise set v = w/|w| and go round again. Do not stop when lam stops changing: on <em>close
second eigenvalue</em> (eigenvalues 5, 4 and 1) lam settles many rounds before v does. Compare with ‖A‖, not with a fixed number: on
<em>random ×0.001, n = 5</em> (entries below 0.1) a fixed threshold such as
10<sup>&minus;5</sup> is met too early, before v is accurate.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'dominant:mark-iv', manual: 'numbers',
        html: `The Mark IV stores every number to 7 significant digits. A statement that assigns to
<code>acc</code> is worked out to 14 digits.`,
        code: `t = 1 / 3        # stored as 0.3333333\nacc = 1 / 3      # 0.33333333333333 inside acc\nreturn t` },
      { id: 'while-real', manual: 'control',
        html: `A <code>while</code> loop can test a real number, as in
<code>while dot(w, w) &gt; 0.0001:</code>. Each test costs cycles. Add a counter to the test as
well, so that a loop that never settles still stops.`,
        code: `k = 0\nwhile dot(w, w) > 0.0001 and k < 50:\n    k += 1          # ... and make w shorter\nreturn k` },
    ],
    tips: [
      { id: 'cycle-cap', on: 'fault', kind: 'cycle-cap',
        html: `The deck stopped at its limit of ${DOM_CAP.toLocaleString('en-GB')} cycles, so your
loop did not end. If the eigenvalue is negative, v changes sign every round and never stops
changing. Stop on the size of A&middot;v &minus; lam&middot;v instead.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n'],
  routines: [{
    name: 'dominant',
    params: [matrix('A', 'in'), vector('v', 'out'), scalar('lam', 'out'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const third = [0.5773503, 0.5773503, 0.5773503];
    const decks = [
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[3, 1], [1, 1]] } },
      { name: 'largest one negative', dims: { n: 2 }, inputs: { A: [[-4, 1], [1, 2]] } },
      { name: 'row 0 is (1, 0, 0)', dims: { n: 3 }, inputs: { A: [[1, 0, 0], [0, 4, 2], [0, 2, 4]] } },
      { name: 'eigenvector (1, 0, -1)', dims: { n: 3 }, inputs: { A: [[7, 1, -2], [1, 4, 1], [-2, 1, 7]] } },
      { name: 'close second eigenvalue', dims: { n: 3 }, inputs: { A: [[4.5, 0.5, 0], [0.5, 4.5, 0], [0, 0, 1]] } },
      { name: 'old numbers in v', dims: { n: 3 }, inputs: { A: [[7, 1, -2], [1, 4, 1], [-2, 1, 7]], v: third, w: third } },
      { name: 'one by one', dims: { n: 1 }, inputs: { A: [[-7]] } },
      { name: 'random ×10, n = 5', dims: { n: 5 }, inputs: { A: scaleMat(randDominantSym(rng, 5, 0.8, 0.6), 10) } },
      { name: 'random ×0.001, n = 5', dims: { n: 5 }, inputs: { A: scaleMat(randDominantSym(rng, 5, 0.8, 0.6), 0.001) } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k === 1 ? 8 : rng.int(3, 8);
      decks.push({ name: randName(k, n), dims: { n }, inputs: { A: randDominantSym(rng, n, 0.8) } });
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.lam === undefined) return { ok: false, message: 'the routine did not return lam' };
    const A = info.loaded.A;
    return eigenVerdict(eigenFigures(A, mem.v, mem.lam, dominantOf(A)), DOM_TOL);
  },
  limits: { cyclesPerTest: DOM_CAP },
  par: { cycles: 24680, size: 16, error: 0.152 },
  reference: {
    dominant: `# Bureau standard routine: measures A afresh every round, compares lengths by their square roots, and divides by v·v though v has length 1
n = len(A)
for i in range(n):
    v[i] = i + 1
v[:] = v / sqrt(dot(v, v))
for it in range(400):
    w[:] = A @ v
    lam = dot(v, w) / dot(v, v)
    ss = 0
    for i in range(n):
        ss = ss + dot(A[i, :], A[i, :])
    e = 0
    for i in range(n):
        t = w[i] - lam * v[i]
        e = e + t * t
    if sqrt(e) <= 3e-6 * sqrt(ss):
        return lam
    v[:] = w / sqrt(dot(w, w))
return lam
`,
  },
  solutions: {
    intended: { sources: { dominant: SRC.dominant }, expect: 'pass' },
    'length as the eigenvalue': {
      sources: { dominant: SRC.dominant.replace('    lam = dot(v, w)\n', '    lam = sqrt(dot(w, w))\n') },
      expect: 'fail', failsOn: 'largest one negative',
    },
    'level start': {
      sources: { dominant: SRC.dominant.replace('    v[i] = i + 1\n', '    v[i] = 1\n') },
      expect: 'fail', failsOn: 'eigenvector (1, 0, -1)',
    },
    'start on the first axis': {
      sources: { dominant: SRC.dominant.replace('    v[i] = i + 1\n', '    v[i] = 0\n').replace('v[:] = v / sqrt', 'v[0] = 1\nv[:] = v / sqrt') },
      expect: 'fail', failsOn: 'row 0 is (1, 0, 0)',
    },
    'first figures compared': {
      sources: { dominant: SRC.dominant.replace('    lam = dot(v, w)\n', '    lam = w[0] / v[0]\n') },
      expect: 'fail', failsOn: 'row 0 is (1, 0, 0)',
    },
    'stops when lambda settles': {
      sources: { dominant: `n = len(A)
for i in range(n):
    v[i] = i + 1
v[:] = v / sqrt(dot(v, v))
old = 0
for it in range(400):
    w[:] = A @ v
    lam = dot(v, w)
    if abs(lam - old) <= 1e-6 * abs(lam):
        return lam
    old = lam
    v[:] = w / sqrt(dot(w, w))
return lam
` },
      expect: 'fail', failsOn: 'close second eigenvalue',
    },
    'stops when v settles': {
      sources: { dominant: `n = len(A)
for i in range(n):
    v[i] = i + 1
v[:] = v / sqrt(dot(v, v))
for it in range(100000):
    w[:] = A @ v
    lam = dot(v, w)
    s = sqrt(dot(w, w))
    e = 0
    for i in range(n):
        t = w[i] / s - v[i]
        e = e + t * t
    v[:] = w / s
    if e <= 1e-12:
        return lam
return lam
` },
      expect: 'fail', failsOn: 'largest one negative',
    },
    'stops on a fixed figure': {
      sources: { dominant: SRC.dominant.replace('    if e <= 1e-11 * ss:\n', '    if e <= 1e-10:\n') },
      expect: 'fail', failsOn: 'random ×0.001, n = 5',
    },
    'starts from the sheet': {
      sources: { dominant: SRC.dominant.replace('    v[i] = i + 1\n', '').replace('v[:] = v / sqrt', 'if dot(v, v) == 0:\n    for i in range(n):\n        v[i] = i + 1\nv[:] = v / sqrt') },
      expect: 'fail', failsOn: 'old numbers in v',
    },
    'length with its sign': {
      sources: { dominant: SRC.dominant.replace('    lam = dot(v, w)\n', '    lam = sqrt(dot(w, w))\n    if dot(v, w) < 0:\n        lam = -lam\n') },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 5.2 QUOTIENT

const QUO_TOL = 1e-5;        // the frequency, and the length of v
const QUO_SHAPE = 1e-2;      // the shape
const QUO_CAP = 23000;

SRC.quotient = `n = len(A)
for i in range(n):
    v[i] = i + 1
v[:] = v / sqrt(dot(v, v))
old = 0
for it in range(1, 401):
    w[:] = A @ v
    lam = dot(v, w)
    v[:] = w / sqrt(dot(w, w))
    if it > 1 and abs(lam - old) <= 1e-7 * abs(lam):
        return lam
    old = lam
return lam
`;

export const quotient = {
  id: 'quotient', chapter: 5, order: 2, title: 'QUOTIENT',
  brief: card({
    ret: `Return <code>lam</code>, the eigenvalue of A largest in size, to about 5 significant
digits, and write into <code>v</code> a rough eigenvector for it of length 1.`,
    budget: `At most ${QUO_CAP.toLocaleString('en-GB')} cycles per deck.`,
    given: `${SYM('n &le; 8')} The eigenvalue largest in size is at least 1.1 times the size of
every other eigenvalue. Its eigenvector makes an angle of less than 80&deg; with the vector
(1, 2, &hellip;, n). <code>v</code> may hold old numbers when your routine starts: write every entry. <code>w</code> is a scratch vector for your own use.`,
    accept: `|lam &minus; &lambda;<sub>*</sub>| &le; ${QUO_TOL} &times; ‖A‖ and
| |v| &minus; 1 | &le; ${QUO_TOL}, but only |A&middot;v &minus; lam&middot;v| &le; ${QUO_SHAPE}
&times; ‖A‖, for the A loaded, the v written and the lam returned. &lambda;<sub>*</sub> is the
eigenvalue of A largest in size, computed by the Bureau. ‖A‖ is the square root of the sum of the
squares of all the entries of A, and |x| is the length of a vector x.`,
    acceptPlain: `lam must be right to within 10<sup>&minus;5</sup> of ‖A‖ and v must have
length 1, but A&middot;v only has to equal lam&middot;v to within 1 % of ‖A‖.`,
    note: `You may use <code>s = dot(x, y)</code>, <code>y[:] = A @ x</code> and
<code>lam = dominant(A, v, w)</code> (DOMINANT). Once accepted, this routine is filed in the
library as <code>lam = quotient(A, v, w)</code>.`,
    from: 'Turbine Division, blade section',
    body: `<p>We tune each turbine blade against its leading frequency, so we need that to 5
significant digits. The shape of the vibration only has to show the draughtsman roughly how the
blade moves. On these blades the two leading frequencies are close together.</p>`,
  }),
  hints: [
    `<p>On <em>close second, n = 8</em> (the second eigenvalue in size is about 0.9 times the
first), your DOMINANT routine gets the right answer but goes over the cycle limit. Step through
it, or type the name of your estimate of the eigenvalue (such as <code>lam</code>) on the
immediate line after each round. Count how many digits of it have stopped changing while v is
still changing.</p>`,
    `<p>lam settles about twice as fast as v. Suppose v = u + e, where u is the true eigenvector
(length 1) and e is a small error of size &epsilon; at right angles to u. Then
v&middot;(A&middot;v)/(v&middot;v) differs from the eigenvalue by about &epsilon;<sup>2</sup>
&times; ‖A‖, because the terms of size &epsilon; cancel. So when v has 3 digits right, the
quotient has about 6.</p>`,
    `<p>Stop on the Rayleigh quotient lam = v&middot;(A&middot;v), for v of length
1. Stop when it has settled to the digits that the card asks for, even though v has not. Judge
"settled" with care: on a slow deck lam creeps, and the change in the last round understates
how far it still has to go. A change below 10<sup>&minus;7</sup> &times; |lam| between two
rounds is a good test on these decks; 3&times;10<sup>&minus;5</sup> is too loose. Two equal quotients
in a row can occasionally fool it, so also check that |A&middot;v &minus; lam&middot;v| is within the
card's 1 % of ‖A‖ before you stop.</p>`,
  ],
  notes: {
    tips: [
      { id: 'cycle-cap', on: 'fault', kind: 'cycle-cap',
        html: `The deck stopped at its limit of ${QUO_CAP.toLocaleString('en-GB')} cycles. The card
wants lam to 5 digits but v only roughly; look at how many rounds ago lam stopped
changing.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['dominant'], dims: ['n'],
  routines: [{
    name: 'quotient',
    params: [matrix('A', 'in'), vector('v', 'out'), scalar('lam', 'out'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[5, 1], [1, 4]] } },
      { name: 'largest one negative', dims: { n: 2 }, inputs: { A: [[-4, 1], [1, 2]] } },
      { name: 'close second, n = 8', dims: { n: 8 }, inputs: { A: randDominantSym(rng, 8, 0.909, 0.9, 74) } },   // at the edge of the card's family
      { name: 'old numbers in v', dims: { n: 3 }, inputs: { A: [[7, 1, -2], [1, 4, 1], [-2, 1, 7]], v: [9, 9, 9], lam: 9 } },
      { name: 'random ×10, n = 6', dims: { n: 6 }, inputs: { A: scaleMat(randDominantSym(rng, 6, 0.9, 0.85), 10) } },
      { name: 'random ×0.001, n = 6', dims: { n: 6 }, inputs: { A: scaleMat(randDominantSym(rng, 6, 0.9, 0.85), 0.001) } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(4, 8);
      decks.push({ name: randName(k, n), dims: { n }, inputs: { A: randDominantSym(rng, n, 0.9, 0.7) } });
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.lam === undefined) return { ok: false, message: 'the routine did not return lam' };
    const A = info.loaded.A;
    return eigenVerdict(eigenFigures(A, mem.v, mem.lam, dominantOf(A)), QUO_TOL, QUO_TOL, QUO_SHAPE);
  },
  limits: { cyclesPerTest: QUO_CAP },
  par: { cycles: 32690, size: 12, error: 0.297 },
  reference: {
    quotient: `# Bureau standard routine: runs 50 rounds before it starts to compare lam with the round before
n = len(A)
for i in range(n):
    v[i] = i + 1
v[:] = v / sqrt(dot(v, v))
old = 0
for it in range(1, 401):
    w[:] = A @ v
    lam = dot(v, w) / dot(v, v)
    v[:] = w / sqrt(dot(w, w))
    if it > 50 and abs(lam - old) <= 1e-7 * abs(lam):
        return lam
    old = lam
return lam
`,
  },
  solutions: {
    intended: { sources: { quotient: SRC.quotient }, expect: 'pass' },
    naive: { sources: { quotient: 'lam = dominant(A, v, w)\nreturn lam\n' }, expect: 'fail', failsOn: 'close second, n = 8' },
    'largest entry as the scale': {
      sources: { quotient: `n = len(A)
for i in range(n):
    v[i] = i + 1
v[:] = v / n
old = 0
for it in range(400):
    w[:] = A @ v
    k = 0
    for i in range(1, n):
        if abs(w[i]) > abs(w[k]):
            k = i
    lam = w[k] / v[k]
    v[:] = w / w[k]
    if abs(lam - old) <= 1e-7 * abs(lam):
        break
    old = lam
v[:] = v / sqrt(dot(v, v))
return lam
` },
      // a ratio of single entries carries the error of the shape, not its square: too slow
      expect: 'fail', failsOn: 'close second, n = 8',
    },
    'stops at the first small change': {
      sources: { quotient: SRC.quotient.replace('1e-7 * abs(lam)', '3e-5 * abs(lam)') },
      expect: 'fail', failsOn: 'close second, n = 8',
    },
    'length with its sign': {
      sources: { quotient: SRC.quotient.replace('    lam = dot(v, w)\n', '    lam = sqrt(dot(w, w))\n    if dot(v, w) < 0:\n        lam = -lam\n') },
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

SRC.nearest = `n = len(A)
ss = 0
for i in range(n):
    for j in range(n):
        F[i, j] = A[i, j]
    F[i, i] = A[i, i] - mu
    ss = ss + dot(A[i, :], A[i, :])
    v[i] = i + 1
factor(F, p)
v[:] = v / sqrt(dot(v, v))
for it in range(200):
    solve(F, p, v, w, t)
    v[:] = w / sqrt(dot(w, w))
    w[:] = A @ v
    lam = dot(v, w)
    e = 0
    for i in range(n):
        s = w[i] - lam * v[i]
        e = e + s * s
    if e <= 1e-11 * ss:
        return lam
return lam
`;

const nearestParams = () => [matrix('A', 'in'), scalar('mu', 'in'), vector('v', 'out'), scalar('lam', 'out'),
  matrix('F', 'scratch'), vector('p', 'scratch', ['n'], 'int'), vector('w', 'scratch'), vector('t', 'scratch')];

export const nearest = {
  id: 'nearest', chapter: 5, order: 3, title: 'NEAREST',
  brief: card({
    ret: `Return <code>lam</code>, the eigenvalue of A nearest <code>mu</code>, and write into
<code>v</code> an eigenvector for it of length 1.`,
    budget: `At most ${NEAR_CAP.toLocaleString('en-GB')} cycles per deck.`,
    given: `${SYM('n &le; 7')} <code>mu</code>, a number. Exactly one eigenvalue is nearest mu:
mu is at most 0.4 times as far from it as from any other eigenvalue, and no eigenvalue is within
10<sup>&minus;5</sup>&middot;‖A‖ of mu. The eigenvector of the nearest eigenvalue makes an angle of less than 80&deg;
with the vector (1, 2, &hellip;, n). <code>v</code> may hold old numbers when your routine starts: write every entry. Scratch arrays for your own use: <code>F</code> (n by n),
<code>p</code> (n integers), <code>w</code> and <code>t</code> (n numbers each).`,
    accept: EIGEN_ACCEPT(NEAR_TOL, 'the eigenvalue of A nearest mu'),
    acceptPlain: EIGEN_PLAIN('2&times;10<sup>&minus;5</sup>'),
    note: `You may use <code>s = dot(x, y)</code>, <code>y[:] = A @ x</code>,
<code>lam = dominant(A, v, w)</code>, and <code>factor(A, p)</code> and
<code>solve(A, p, b, x, w)</code> (STANDING ORDER: factor a matrix once, then solve
A&middot;x = b for any b). Once accepted, this routine is filed in the library as
<code>lam = nearest(A, mu, v, F, p, w, t)</code>.`,
    from: 'Bridge Office, wind section',
    body: `<p>For each bridge we know the frequency mu at which the wind pushes it. We need the
bridge's own frequency closest to mu, which is usually in the middle of the list.</p>`,
  }),
  hints: [
    `<p>On <em>mu = 5.5, nearest is 6</em> (A = [[7, 1, &minus;2], [1, 4, 1], [&minus;2, 1, 7]],
eigenvalues 3, 6 and 9), DOMINANT finds 9. You need a matrix with the same eigenvectors as A
whose eigenvalue largest in size belongs to 6. A &minus; mu&middot;I has the same eigenvectors as A, with each eigenvalue moved down by mu: here &minus;2.5, 0.5 and 3.5 (I is the identity matrix).
The one that you want is now the smallest in size.</p>`,
    `<p>If A&middot;u = &lambda;&middot;u, then (A &minus; mu&middot;I)<sup>&minus;1</sup>&middot;u =
u / (&lambda; &minus; mu). So the inverse of A &minus; mu&middot;I has the same eigenvectors, and
its eigenvalue largest in size, 1/(&lambda; &minus; mu), belongs to the &lambda; nearest mu. Here
that is 1/0.5 = 2, against 1/3.5 and &minus;1/2.5. Repeated multiplication by the inverse brings
out that eigenvector. You never need the inverse itself: "multiply v by the inverse" means
"solve (A &minus; mu&middot;I)&middot;w = v for w".</p>`,
    `<p>This is inverse iteration. Put A &minus; mu&middot;I in F and call
<code>factor(F, p)</code> once, before the loop: factoring inside the loop goes over the cycle
limit on <em>near the limits, n = 7</em>. Start from v[i] = i + 1, scaled to length 1. Each round:
<code>solve(F, p, v, w, t)</code>, then v = w/|w|; compute lam = v&middot;(A&middot;v) for A
itself, and stop when |A&middot;v &minus; lam&middot;v| is below about
3&times;10<sup>&minus;6</sup> &times; ‖A‖. Compare with ‖A‖, not with lam, which may be nearly 0
(<em>eigenvalue 0.00005</em>). Do not stop when v stops changing: when the eigenvalue is below mu,
v changes sign every round (<em>mu = 6.8, nearest is 6</em>).</p>`,
  ],
  notes: {
    tips: [
      { id: 'cycle-cap', on: 'fault', kind: 'cycle-cap',
        html: `The deck stopped at its limit of ${NEAR_CAP.toLocaleString('en-GB')} cycles. Factoring
an n by n matrix costs far more than one call of <code>solve</code>; if your loop factors every round, factor once before the loop. If v keeps changing sign, stop on the size of
A&middot;v &minus; lam&middot;v instead.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['dominant', 'factor', 'solve'], dims: ['n'],
  routines: [{ name: 'nearest', params: nearestParams(), starter: '' }],
  tests(rng) {
    const bays = [[7, 1, -2], [1, 4, 1], [-2, 1, 7]];
    const decks = [
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[3, 1], [1, 1]], mu: 0.5 } },
      { name: 'mu = 5.5, nearest is 6', dims: { n: 3 }, inputs: { A: bays, mu: 5.5 } },
      { name: 'mu = 0, below them all', dims: { n: 3 }, inputs: { A: [[2, -1, 0], [-1, 2, -1], [0, -1, 2]], mu: 0 } },
      { name: 'mu = 6.8, nearest is 6', dims: { n: 3 }, inputs: { A: bays, mu: 6.8 } },
      { name: 'mu = 6.0005', dims: { n: 3 }, inputs: { A: bays, mu: 6.0005 } },
      { name: 'eigenvalue 0.00005', dims: { n: 3 }, inputs: { A: [[1, 1, 0], [1, 1.0001, 0], [0, 0, 5]], mu: 0.03 } },
      { name: 'old numbers in v and F', dims: { n: 3 }, inputs: { A: bays, mu: 8.2, v: [1, 0, -1], lam: 9, F: bays, w: [1, 1, 1], t: [1, 1, 1] } },
    ];
    decks.push({ name: 'near the limits, n = 7', dims: { n: 7 }, inputs: edgeSpan(rng) });   // at the edge of the card's family
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(4, 7);
      const A = randSymInt(rng, n, 9);
      decks.push({ name: randName(k, n), dims: { n }, inputs: { A, mu: shiftNear(rng, A, 0.4) } });
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.lam === undefined) return { ok: false, message: 'the routine did not return lam' };
    const A = info.loaded.A;
    return eigenVerdict(eigenFigures(A, mem.v, mem.lam, nearestOf(A, info.loaded.mu)), NEAR_TOL);
  },
  limits: { cyclesPerTest: NEAR_CAP },
  par: { cycles: 14071, size: 21, error: 0.15 },
  reference: {
    nearest: `# Bureau standard routine: runs 10 rounds before its first test, and divides by v·v though v has length 1
n = len(A)
ss = 0
for i in range(n):
    for j in range(n):
        F[i, j] = A[i, j]
    F[i, i] = A[i, i] - mu
    ss = ss + dot(A[i, :], A[i, :])
    v[i] = i + 1
factor(F, p)
v[:] = v / sqrt(dot(v, v))
for it in range(1, 201):
    solve(F, p, v, w, t)
    v[:] = w / sqrt(dot(w, w))
    w[:] = A @ v
    lam = dot(v, w) / dot(v, v)
    if it >= 10:
        e = 0
        for i in range(n):
            s = w[i] - lam * v[i]
            e = e + s * s
        if e <= 1e-11 * ss:
            return lam
return lam
`,
  },
  solutions: {
    intended: { sources: { nearest: SRC.nearest }, expect: 'pass' },
    naive: { sources: { nearest: 'lam = dominant(A, v, w)\nreturn lam\n' }, expect: 'fail', failsOn: 'mu = 5.5, nearest is 6' },
    'shifted, not inverted': {
      // multiplies by A − μI instead of solving: finds the eigenvalue farthest from μ
      sources: { nearest: `n = len(A)
for i in range(n):
    for j in range(n):
        F[i, j] = A[i, j]
    F[i, i] = A[i, i] - mu
lam = dominant(F, v, w)
lam = lam + mu
return lam
` },
      expect: 'fail', failsOn: 'mu = 5.5, nearest is 6',
    },
    'eliminates afresh each round': {
      sources: { nearest: SRC.nearest.replace('factor(F, p)\n', '').replace('    solve(F, p, v, w, t)\n', `    for i in range(n):
        for j in range(n):
            F[i, j] = A[i, j]
        F[i, i] = A[i, i] - mu
    factor(F, p)
    solve(F, p, v, w, t)
`) },
      expect: 'fail', failsOn: 'near the limits, n = 7',
    },
    'stops against lambda': {
      sources: { nearest: SRC.nearest.replace('    if e <= 1e-11 * ss:\n', '    if e <= 1e-11 * lam * lam:\n') },
      expect: 'fail', failsOn: 'eigenvalue 0.00005',
    },
    'stops when v settles': {
      sources: { nearest: `n = len(A)
for i in range(n):
    for j in range(n):
        F[i, j] = A[i, j]
    F[i, i] = A[i, i] - mu
factor(F, p)
for i in range(n):
    v[i] = i + 1
v[:] = v / sqrt(dot(v, v))
for it in range(200):
    solve(F, p, v, w, t)
    s = sqrt(dot(w, w))
    e = 0
    for i in range(n):
        d = w[i] / s - v[i]
        e = e + d * d
    v[:] = w / s
    if e <= 1e-12:
        break
w[:] = A @ v
lam = dot(v, w)
return lam
` },
      expect: 'fail', failsOn: 'mu = 6.8, nearest is 6',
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

SRC.fast = `n = len(s)
ss = 0
for i in range(n):
    ss = ss + dot(A[i, :], A[i, :])
v[:] = s / sqrt(dot(s, s))
for it in range(20):
    w[:] = A @ v
    lam = dot(v, w)
    e = 0
    for i in range(n):
        t = w[i] - lam * v[i]
        e = e + t * t
    if e <= 1e-11 * ss:
        return lam
    shifted(lam, v, w)
    v[:] = w / sqrt(dot(w, w))
return lam
`;

/** The Analogue Desk: solves (A − σI)x = b in float64 (machine values; shadows separately). */
const shiftedNative = {
  params: [scalar('sigma', 'in'), vector('b', 'in'), vector('x', 'out')],
  cost: DESK,
  run(io) {
    const { sigma, b, x } = io.args;
    const A = io.test.inputs.A.map((row) => row.map((v) => r7(v)));
    const n = A.length;
    if (b.length !== n) io.fault(`shifted: A has ${n} rows, but b has ${b.length} entries`);
    const solveWith = (sg, rhs) => {
      try { return ref.solve(A.map((row, i) => row.map((v, j) => v - (i === j ? sg : 0))), rhs); } catch { return null; }
    };
    const bv = [], bs = [];
    for (let i = 0; i < n; i++) { bv.push(b.get(i)); bs.push(b.shadow(i)); }
    // an exactly singular shift is moved by 1e-7·‖A‖, as the card says
    const nudge = 1e-7 * ref.normFro(A);
    const xv = solveWith(sigma.value, bv) || solveWith(sigma.value + nudge, bv);
    if (!xv) io.fault('shifted: cannot solve with this sigma');
    const xs = solveWith(sigma.shadow, bs) || solveWith(sigma.shadow + nudge, bs) || Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(xv[i])) io.fault('shifted: the answer is too large for the machine (10^300 or more)');
      x.set(i, xv[i], xs[i]);
    }
  },
};

export const fast = {
  id: 'fast', chapter: 5, order: 4, title: 'FAST', optional: true,
  brief: card({
    ret: `Return <code>lam</code>, the eigenvalue of A whose eigenvector is nearest the sketch
<code>s</code>, and write into <code>v</code> that eigenvector, of length 1.`,
    budget: `At most ${FAST_CAP.toLocaleString('en-GB')} cycles per deck, including the
${DESK} cycles charged for each call of <code>shifted</code>.`,
    given: `${SYM('n &le; 8', '10<sup>&minus;4</sup>', '10')} Its eigenvalues are all different.
<code>s</code>, n numbers, not all zero, within ${FAST_ANGLE}&deg; of the eigenvector of one
eigenvalue &lambda; (and so further from every other eigenvector). The quotient
&rho; = s&middot;(A&middot;s) / (s&middot;s) is at most ${FAST_RATIO} times as far from &lambda;
as from any other eigenvalue. <code>w</code> is a scratch vector for your own use.`,
    accept: EIGEN_ACCEPT(FAST_TOL, 'the eigenvalue whose eigenvector is nearest the sketch'),
    acceptPlain: EIGEN_PLAIN('2&times;10<sup>&minus;5</sup>'),
    note: `You may use <code>t = dot(x, y)</code> and <code>y[:] = A @ x</code>, and the
Bureau routine <code>shifted(sigma, b, x)</code>: it solves (A &minus; sigma&middot;I)&middot;x = b
for this deck's A and any number sigma, for a flat ${DESK} cycles a call. If
A &minus; sigma&middot;I has no inverse, it moves sigma by 10<sup>&minus;7</sup>&middot;‖A‖ and
solves that. Once accepted, this routine is filed in the library as
<code>lam = polish(A, s, v, w)</code>.`,
    from: 'Turbine Division, urgent',
    body: `<p>A blade with three frequencies close together. Our draughtsman has sketched the shape
of one of them by eye, and we need the true shape and its frequency quickly. The Analogue Section
has lent us its desk calculator, <code>shifted</code>.</p>`,
  }),
  hints: [
    `<p>In NEAREST, mu was fixed because each factorisation cost so much. Here
<code>shifted</code> costs the same ${DESK} cycles whatever sigma you give it. With NEAREST's
method and sigma fixed at the sketch's quotient s&middot;(A&middot;s)/(s&middot;s), the deck
<em>sketch 22° off, n = 4</em> goes over the cycle limit: watch the quotient of v round by round,
and see how little each round improves it.</p>`,
    `<p>With sigma fixed, each round shrinks the unwanted parts of v by the factor
|&lambda; &minus; sigma| / |&lambda;' &minus; sigma|, where &lambda; is the wanted eigenvalue and
&lambda;' the nearest other one. On <em>sketch 22° off, n = 4</em>, with sigma at the sketch's
quotient, that factor is about 0.8, so it takes dozens of rounds. But after one round v is
already better than the sketch, and so is its quotient v&middot;(A&middot;v).</p>`,
    `<p>Use the newest quotient as sigma every round: this is Rayleigh quotient iteration. Start
from v = s/|s|. Each round: w = A&middot;v, lam = v&middot;w; stop if
|w &minus; lam&middot;v| is below about 3&times;10<sup>&minus;6</sup> &times; ‖A‖; otherwise call
<code>shifted(lam, v, w)</code> and set v = w/|w|. The error in the quotient is about the
square of the error in v, and a shift that close cuts the error in v by about that factor, so the number of correct digits roughly triples each round. Test before each call: once v is
right to the last digit, another call costs ${DESK} cycles and changes nothing.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n'],
  natives: { shifted: shiftedNative },
  routines: [{
    name: 'polish',
    params: [matrix('A', 'in'), vector('s', 'in'), vector('v', 'out'), scalar('lam', 'out'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [];
    const add = (name, n, angle, centre, lo) => { const { A, s } = sketchDeck(rng, n, angle, centre, lo); decks.push({ name: typeof name === 'number' ? randName(name, n) : name, dims: { n }, inputs: { A, s } }); };
    add('sketch 22° off, n = 4', 4, 22, 3.2, 0.7);
    add('sketch 24° off, n = 6', 6, 24, -1.7);
    add('sketch 15° off, n = 6', 6, 15, 0.9);
    for (let k = 1; k <= 4; k++) add(k, rng.int(4, 8), rng.uniform(12, 24), rng.choice([-1, 1]) * rng.uniform(0.5, 4));
    return decks;
  },
  check(test, mem, info) {
    if (mem.lam === undefined) return { ok: false, message: 'the routine did not return lam' };
    const A = info.loaded.A;
    return eigenVerdict(eigenFigures(A, mem.v, mem.lam, nearestShape(A, info.loaded.s).value), FAST_TOL);
  },
  limits: { cyclesPerTest: FAST_CAP },
  par: { cycles: 10704, size: 16, error: 0.019 },
  reference: {
    polish: `# Bureau standard routine: sends v to the Desk before it looks at the test, so it always takes one solve more
n = len(s)
ss = 0
for i in range(n):
    ss = ss + dot(A[i, :], A[i, :])
v[:] = s / sqrt(dot(s, s))
for it in range(20):
    w[:] = A @ v
    lam = dot(v, w) / dot(v, v)
    e = 0
    for i in range(n):
        t = w[i] - lam * v[i]
        e = e + t * t
    shifted(lam, v, w)
    v[:] = w / sqrt(dot(w, w))
    if e <= 1e-11 * ss:
        return lam
return lam
`,
  },
  solutions: {
    intended: { sources: { polish: SRC.fast }, expect: 'pass' },
    naive: {
      // NEAREST's method with the quotient of the sketch held fixed
      sources: { polish: SRC.fast.replace('v[:] = s / sqrt(dot(s, s))\n', 'v[:] = s / sqrt(dot(s, s))\nw[:] = A @ v\nsigma = dot(v, w)\n').replace('    shifted(lam, v, w)\n', '    shifted(sigma, v, w)\n') },
      expect: 'fail', failsOn: 'sketch 22° off, n = 4',
    },
    'a shift fixed in advance': {
      sources: { polish: SRC.fast.replace('    shifted(lam, v, w)\n', '    shifted(1, v, w)\n') },
      expect: 'fail', failsOn: 'sketch 22° off, n = 4',
    },
  },
};

// ----------------------------------------------------------------------------- 5.5 NO SHEAR

const AXES_TOL = 1e-6;     // SPECTRUM stops once every pair is this nearly clear
const AXES_NORM_TOL = 3e-6;   // SPECTRUM compounds the length error of every turn

SRC.axes = `if b == 0:
    c = 1
    s = 0
    return c, s
tau = (a - d) / (2 * b)
t = sign(tau) / (abs(tau) + sqrt(tau * tau + 1))
c = 1 / sqrt(t * t + 1)
s = t * c
return c, s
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
    ret: `Return <code>c</code> and <code>s</code> with c<sup>2</sup> + s<sup>2</sup> = 1 and
|s| &le; c, such that the shear (c<sup>2</sup> &minus; s<sup>2</sup>)&middot;b +
c&middot;s&middot;(d &minus; a) is zero.`,
    given: `Three numbers <code>a</code>, <code>b</code>, <code>d</code>, the entries of the
symmetric matrix [[a, b], [b, d]]: a and d each at most 10<sup>30</sup> in size, and b zero or
between 10<sup>&minus;30</sup> and 10<sup>30</sup> in size.`,
    accept: `|c<sup>2</sup> + s<sup>2</sup> &minus; 1| &le; ${AXES_NORM_TOL}; |s| &minus; c &le;
${AXES_TOL}; and |(c<sup>2</sup> &minus; s<sup>2</sup>)&middot;b + c&middot;s&middot;(d &minus; a)|
&le; ${AXES_TOL} &times; ‖A‖, with a, b and d as loaded and
‖A‖ = &radic;(a<sup>2</sup> + 2b<sup>2</sup> + d<sup>2</sup>).`,
    acceptPlain: `(c, s) must be a turn of at most 45&deg; either way (c<sup>2</sup> + s<sup>2</sup>
= 1 to within 3&times;10<sup>&minus;6</sup>), and the shear after the turn must be 0 to within
10<sup>&minus;6</sup> of the size of the matrix.`,
    note: `Once accepted, this routine is filed in the library as
<code>c, s = axes(a, b, d)</code>.`,
    from: 'Materials Testing Laboratory',
    body: `<p>At a point of a loaded plate we measure the stress a along the first axis, the stress
d along the second, and the shear b between them. We want to turn the axes so that the plate is
only pulled or pushed along them, with no shear. The new first axis points along (c, s) and the
new second along (&minus;s, c); our gauges turn at most 45&deg; either way.</p>`,
  }),
  hints: [
    `<p>Divide the shear by c<sup>2</sup> and write t = s/c. The condition becomes
(1 &minus; t<sup>2</sup>)&middot;b + t&middot;(d &minus; a) = 0; that is, t<sup>2</sup> &minus; 2&tau;t &minus; 1 = 0 with &tau; = (d &minus; a)/(2b). Then
c = 1/&radic;(1 + t<sup>2</sup>) and s = t&middot;c. Of the two roots, one has |t| &le; 1 (a turn
of at most 45&deg;); the card forbids the other. (When d = a the roots are 1 and &minus;1, turns of exactly
45&deg;, and either is allowed.) Work <em>a = 3, b = 2, d = 0</em> in pencil:
&tau; = &minus;0.75, the roots are t = 0.5 and t = &minus;2, so c = 0.894427 and s = 0.447214.
When b = 0 the shear is already 0 and &tau; cannot be computed: c = 1, s = 0 meets the card.</p>`,
    `<p>Step through <em>a = 3, b = 0.0003, d = 1</em> with DRIFT on. Here &tau; = &minus;3333.33,
and the small root by the usual formula, &tau; + &radic;(&tau;<sup>2</sup> + 1), subtracts two
nearly equal numbers, as in SMALL DIFFERENCE. In 7 digits it comes out as 0, so the turn is no
turn at all and the shear stays.</p>`,
    `<p>The two roots multiply to &minus;1. Compute the large root without cancelling, as
&tau; + sign(&tau;)&middot;&radic;(&tau;<sup>2</sup> + 1) (both terms have the same sign), and divide
it into &minus;1 for the small one: t = &minus;sign(&tau;) / (|&tau;| +
&radic;(&tau;<sup>2</sup> + 1)). Its size is at most 1, as the card requires. Then
c = 1/&radic;(1 + t<sup>2</sup>) and s = t&middot;c. When b = 0, return c = 1 and s = 0 without
computing &tau;.</p>`,
  ],
  notes: {
    tips: [
      { id: 'divide-by-zero', on: 'fault', kind: 'divide-by-zero',
        html: `Division by zero. Look at the divisor on the line where the machine stopped. If it is
2&middot;b, then b is 0 on this deck: the shear is already 0, so return c = 1 and s = 0. If it is a
sum such as &tau; + &radic;(&tau;<sup>2</sup> + 1), the two terms cancelled to 0.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], dims: [],
  routines: [{
    name: 'axes',
    params: [scalar('a', 'in'), scalar('b', 'in'), scalar('d', 'in'), scalar('c', 'out'), scalar('s', 'out')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'a = 3, b = 2, d = 0', inputs: { a: 3, b: 2, d: 0 } },
      { name: 'b = 0', inputs: { a: 5, b: 0, d: 2 } },
      { name: 'a = d = 4, b = 1.5', inputs: { a: 4, b: 1.5, d: 4 } },
      { name: 'a = 3, b = 0.0003, d = 1', inputs: { a: 3, b: 0.0003, d: 1 } },
      { name: 'a = 1, b = 0.0003, d = 3', inputs: { a: 1, b: 0.0003, d: 3 } },
      { name: 'a = -2, b = -7, d = 5', inputs: { a: -2, b: -7, d: 5 } },
      { name: 'a = 800000, b = 0.000003', inputs: { a: 800000, b: 0.000003, d: -0.5 } },
      { name: 'a = d = 0, b = 250000', inputs: { a: 0, b: 250000, d: 0 } },
      { name: 'b = 3×10⁻²⁵', inputs: { a: 2, b: 3e-25, d: 1 } },
      { name: 'entries near 10²⁹', inputs: { a: 4e29, b: -3e29, d: 1e29 } },
      { name: 'old numbers in c and s', inputs: { a: 2, b: 1, d: 2, c: 1, s: 0 } },
    ];
    for (let k = 1; k <= 6; k++) {
      const e = () => r7(rng.choice([-1, 1]) * 10 ** rng.uniform(-3, 3));
      decks.push({ name: `random ${k}`, inputs: { a: e(), b: k % 3 === 0 ? r7(rng.uniform(-1, 1) * 1e-3) : e(), d: e() } });
    }
    return decks;
  },
  check(test, mem, info) {
    const { a, b, d } = info.loaded;
    if (mem.c === undefined || mem.s === undefined) return { ok: false, message: 'the routine did not return c and s' };
    const f = axesFigure(a, b, d, mem.c, mem.s);
    return verdict(Math.max(f.norm / AXES_NORM_TOL, f.shear / AXES_TOL, f.wide / AXES_TOL), 1, 'the largest of the three misses below, each divided by its own limit,',
      `c² + s² is off from 1 by ${fmt(f.norm)}; the shear is ${fmt(f.shear)} × the size of the matrix; |s| is larger than c by ${fmt(f.wide)}`);
  },
  limits: { cyclesPerTest: 500 },
  par: { cycles: 593, size: 8, error: 0.329 },
  reference: {
    axes: `# Bureau standard routine: takes the square root twice rather than keep it
if b == 0:
    c = 1
    s = 0
    return c, s
tau = (a - d) / b / 2
t = sign(tau) / (abs(tau) + sqrt(tau * tau + 1))
c = 1 / sqrt(t * t + 1)
s = t / sqrt(t * t + 1)
return c, s
`,
  },
  solutions: {
    intended: { sources: { axes: SRC.axes }, expect: 'pass' },
    naive: {
      sources: { axes: `if b == 0:\n    c = 1\n    s = 0\n    return c, s\ntau = (d - a) / (2 * b)\nif tau >= 0:\n    t = tau - sqrt(tau * tau + 1)\nelse:\n    t = tau + sqrt(tau * tau + 1)\nc = 1 / sqrt(t * t + 1)\ns = t * c\nreturn c, s\n` },
      expect: 'fail', failsOn: 'a = 3, b = 0.0003, d = 1',
    },
    'sign forgotten': {
      sources: { axes: SRC.axes.replace('t = sign(tau) / (abs(tau) + sqrt(tau * tau + 1))', 't = 1 / (tau + sqrt(tau * tau + 1))') },
      expect: 'fail', failsOn: 'a = 1, b = 0.0003, d = 3',
    },
    'no guard for a square plate': {
      sources: { axes: SRC.axes.replace('if b == 0:\n    c = 1\n    s = 0\n    return c, s\n', '') },
      expect: 'fail', failsOn: 'b = 0',
    },
    'by the double angle': {
      // cos 2θ = (a − d)/r, then the half-angle formulas: 1 − cos 2θ cancels when the shear is small
      sources: { axes: `r = sqrt((a - d) * (a - d) + 4 * b * b)\nif r == 0:\n    c = 1\n    s = 0\n    return c, s\nk = (a - d) / r\nc = sqrt((1 + k) / 2)\ns = sqrt((1 - k) / 2)\nif b < 0:\n    s = -s\nreturn c, s\n` },
      expect: 'fail', failsOn: 'a = 3, b = 0.0003, d = 1',
    },
    'double angle, sine kept': {
      // sin 2θ = 2b/r carries the small figure: s = sin 2θ / (2c), no cancellation
      sources: { axes: `if b == 0:\n    c = 1\n    s = 0\n    return c, s\nr = sqrt((a - d) * (a - d) + 4 * b * b)\nk = abs(a - d) / r\nc = sqrt((1 + k) / 2)\ns = b / (r * c)\nif a < d:\n    s = -s\nreturn c, s\n` },
      expect: 'pass',
    },
    'leaves a whisper of shear': {
      // no turn at all when the shear already meets the card: barely compliant, and SPECTRUM must still finish
      sources: { axes: SRC.axes.replace('if b == 0:\n', 'if abs(b) <= 9e-7 * max(abs(a), abs(d)):\n') },
      expect: 'pass',
    },
    'a square root by halving': {
      // c from Newton's rule for 1/sqrt(t² + 1), stopped once c²·(t² + 1) is within 2e-6 of 1: sound
      sources: { axes: SRC.axes.replace('c = 1 / sqrt(t * t + 1)', 'g = t * t + 1\nc = 1\nwhile abs(g * c * c - 1) > 2e-6:\n    c = (c + 1 / (g * c)) / 2') },
      expect: 'pass',
    },
    'a rough square root': {
      // the same stopped at 6e-6: turns a shade too long, which SPECTRUM compounds
      sources: { axes: SRC.axes.replace('c = 1 / sqrt(t * t + 1)', 'g = t * t + 1\nc = 1\nwhile abs(g * c * c - 1) > 6e-6:\n    c = (c + 1 / (g * c)) / 2') },
      expect: 'fail',
    },
    'the larger root': {
      // the other root of the quadratic, computed without cancelling: clears the shear, but turns more than
      // 45 degrees, which the card forbids (and which stops SPECTRUM's sweeps from settling)
      sources: { axes: SRC.axes.replace('t = sign(tau) / (abs(tau) + sqrt(tau * tau + 1))', 't = -sign(tau) * (abs(tau) + sqrt(tau * tau + 1))') },
      expect: 'fail', failsOn: 'a = 3, b = 2, d = 0',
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

SRC.spectrum = `n = len(A)
ss = 0
for i in range(n):
    ss = ss + dot(A[i, :], A[i, :])
for sweep in range(20):
    off = 0
    for p in range(n - 1):
        off = off + dot(A[p, p + 1:], A[p, p + 1:])
    if off <= 1e-10 * ss:
        break
    for p in range(n - 1):
        for q in range(p + 1, n):
            if abs(A[p, q]) > 1e-15 * sqrt(ss):
                c, s = axes(A[p, p], A[p, q], A[q, q])
                for k in range(n):
                    x = A[k, p]
                    y = A[k, q]
                    A[k, p] = c * x + s * y
                    A[k, q] = c * y - s * x
                for k in range(n):
                    x = A[p, k]
                    y = A[q, k]
                    A[p, k] = c * x + s * y
                    A[q, k] = c * y - s * x
for i in range(n):
    lam[i] = A[i, i]
`;

export const spectrum = {
  id: 'spectrum', chapter: 5, order: 6, title: 'SPECTRUM',
  brief: card({
    ret: `Set <code>lam</code> to all n eigenvalues of A (an eigenvalue that occurs twice appears twice),
in any order.`,
    budget: `At most 12,000 cycles per deck.`,
    given: `${SYM('n &le; 6')} You may overwrite <code>A</code>. <code>lam</code> may hold old numbers when your routine starts: write every entry. <code>v</code> and <code>w</code> are scratch vectors
for your own use.`,
    accept: `Sorted into increasing order, each entry of <code>lam</code> is within ${SPEC_TOL} &times; ‖A‖ of the
corresponding eigenvalue of the A loaded, computed by the Bureau. ‖A‖ is the square root of the
sum of the squares of all the entries of A.`,
    acceptPlain: `Every eigenvalue must be right to within 10<sup>&minus;4</sup> of ‖A‖, the size of
A.`,
    note: `You may use <code>s = dot(x, y)</code>, <code>y[:] = A @ x</code>,
<code>l = dominant(A, v, w)</code> and <code>c, s = axes(a, b, d)</code> (NO SHEAR). Once
accepted, this routine is filed in the library as <code>spectrum(A, lam, v, w)</code>.`,
    from: 'Admiralty, hull vibration',
    body: `<p>For each hull section we want every frequency, not only the strongest. Their order
does not matter.</p>`,
  }),
  hints: [
    `<p>Start with <em>two by two</em> (A = [[3, 2], [2, 0]]). The turn that <code>axes</code>
gives for a = 3, b = 2, d = 0 makes the off-diagonal entry 0, and then the eigenvalues, 4 and
&minus;1, are on the diagonal. Turning the axes does not change the eigenvalues: with
J = [[c, &minus;s], [s, c]], the matrix J<sup>T</sup>&middot;A&middot;J has the same eigenvalues as
A. A matrix with zeros everywhere off its diagonal has its eigenvalues on the diagonal.</p>`,
    `<p>On a larger matrix, pick two indices p &lt; q and turn just those two axes, with the c and s
that <code>axes</code> gives for a = A[p, p], b = A[p, q], d = A[q, q]. Columns p and q of A change
(each pair A[k, p], A[k, q] is turned), then rows p and q, and A[p, q] becomes 0. On <em>three by
hand</em> (A = [[2, 1, 0], [1, 2, 1], [0, 1, 2]]) the next turn spoils the zero that you just made. But
add up the squares of all the off-diagonal entries after each turn: the sum goes down every
time.</p>`,
    `<p>This is Jacobi's method (1846). Each turn moves exactly 2&middot;A[p, q]<sup>2</sup> from the
off-diagonal sum of squares onto the diagonal; the other entries that it changes only exchange squares
among themselves. So turn every pair (p, q) in order, and repeat these sweeps until the
off-diagonal sum of squares is below about 10<sup>&minus;10</sup> times the sum of the squares of
all of A. One sweep is not enough on a 6 by 6. Skip a pair whose |A[p, q]| is 0 or below
10<sup>&minus;15</sup>&middot;‖A‖: <code>axes</code> is promised only b = 0 or
|b| &ge; 10<sup>&minus;30</sup>. Then read the eigenvalues off the diagonal.</p>`,
  ],
  notes: {
    tips: [
      { id: 'equal-and-opposite', on: 'run', deck: 'eigenvalues 5, -5 and 0', passed: false,
        html: `This matrix has eigenvalues 5 and &minus;5, equal in size. Repeated multiplication by A
cannot separate them, so a routine built on <code>dominant</code> fails here.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['dominant', 'axes'], dims: ['n'],
  routines: [{
    name: 'spectrum',
    params: [matrix('A', 'inout'), vector('lam', 'out'), vector('v', 'scratch'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[3, 2], [2, 0]] } },
      { name: 'three by hand', dims: { n: 3 }, inputs: { A: [[2, 1, 0], [1, 2, 1], [0, 1, 2]] } },
      { name: 'already diagonal', dims: { n: 3 }, inputs: { A: [[5, 0, 0], [0, -2, 0], [0, 0, 3]] } },
      { name: 'eigenvalues 5, -5 and 0', dims: { n: 3 }, inputs: { A: [[0, 3, 4], [3, 0, 0], [4, 0, 0]] } },
      { name: 'a repeated eigenvalue', dims: { n: 3 }, inputs: { A: [[2, 1, 1], [1, 2, 1], [1, 1, 2]] } },
      { name: 'old numbers in lam', dims: { n: 3 }, inputs: { A: [[4, 1, 0], [1, 4, 1], [0, 1, 4]], lam: [9, 9, 9] } },
      { name: 'two close eigenvalues', dims: { n: 4 }, inputs: { A: symFromSpectrum(rng, [1, 1.001, 3, -2], 5) } },
      { name: 'one by one', dims: { n: 1 }, inputs: { A: [[-3.5]] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k === 1 ? 6 : rng.int(4, 6);
      decks.push({ name: randName(k, n), dims: { n }, inputs: { A: k === 4 ? scaleMat(randSymInt(rng, n, 9), 30) : randSymInt(rng, n, 9) } });
    }
    return decks;
  },
  check(test, mem, info) {
    return verdict(spectrumFigure(info.loaded.A, mem.lam), SPEC_TOL, 'the largest error in an eigenvalue, as a fraction of ‖A‖,');
  },
  limits: { cyclesPerTest: 12000 },
  par: { cycles: 25888, size: 26, error: 0.028 },
  reference: {
    spectrum: `# Bureau standard routine: always gives the matrix at least 5 sweeps, measuring the whole of it afresh each time, and leaves alone any pair below 1e-11 of its size
n = len(A)
for sweep in range(1, 21):
    ss = 0
    off = 0
    for i in range(n):
        for j in range(n):
            ss = ss + A[i, j] * A[i, j]
            if i != j:
                off = off + A[i, j] * A[i, j]
    if sweep > 5 and off <= 2e-10 * ss:
        break
    for p in range(n - 1):
        for q in range(p + 1, n):
            if abs(A[p, q]) > 1e-11 * sqrt(ss):
                c, s = axes(A[p, p], A[p, q], A[q, q])
                for k in range(n):
                    x = A[k, p]
                    y = A[k, q]
                    A[k, p] = c * x + s * y
                    A[k, q] = c * y - s * x
                for k in range(n):
                    x = A[p, k]
                    y = A[q, k]
                    A[p, k] = c * x + s * y
                    A[q, k] = c * y - s * x
for i in range(n):
    lam[i] = A[i, i]
`,
  },
  solutions: {
    intended: { sources: { spectrum: SRC.spectrum }, expect: 'pass' },
    naive: {
      sources: { spectrum: SRC.spectrum.replace('for sweep in range(20):', 'for sweep in range(1):') },
      expect: 'fail', failsOn: 'random 1, n = 6',
    },
    'largest, then the rest': {
      // dominant eigenpair, remove it (A − λvvᵀ), repeat
      sources: { spectrum: `n = len(A)
for k in range(n):
    l = dominant(A, v, w)
    lam[k] = l
    for i in range(n):
        for j in range(n):
            A[i, j] = A[i, j] - l * v[i] * v[j]
` },
      expect: 'fail', failsOn: 'eigenvalues 5, -5 and 0',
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

SRC.tridiag = `n = len(A)
for k in range(n - 2):
    if dot(A[k + 2:, k], A[k + 2:, k]) == 0:
        e[k] = A[k + 1, k]
    else:
        alpha, beta = mirror(A[k + 1:, k], v[k + 1:])
        e[k] = alpha
        for i in range(k + 1, n):
            w[i] = beta * dot(A[i, k + 1:], v[k + 1:])
        g = beta * dot(w[k + 1:], v[k + 1:]) / 2
        w[k + 1:] = w[k + 1:] - g * v[k + 1:]
        for i in range(k + 1, n):
            A[i, k + 1:] = A[i, k + 1:] - v[i] * w[k + 1:] - w[i] * v[k + 1:]
    d[k] = A[k, k]
d[n - 2] = A[n - 2, n - 2]
d[n - 1] = A[n - 1, n - 1]
e[n - 2] = A[n - 1, n - 2]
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
    ret: `Find <code>d</code> (n numbers) and <code>e</code> (n &minus; 1 numbers) such that T has the
same eigenvalues as A, where T is the symmetric matrix with d on its diagonal, e on the lines
just above and just below the diagonal, and zeros everywhere else.`,
    budget: `At most ${TRI_CAP.toLocaleString('en-GB')} cycles per deck.`,
    given: `${SYM('2 &le; n &le; 11')} You may overwrite <code>A</code>. <code>d</code> and <code>e</code> may hold old numbers when your routine starts: write every entry. <code>v</code> and
<code>w</code> are scratch vectors for your own use.`,
    accept: `Sorted into increasing order, each eigenvalue of T is within ${TRI_TOL} &times; ‖A‖ of
the corresponding eigenvalue of the A loaded, computed by the Bureau. ‖A‖ is the square root of
the sum of the squares of all the entries of A.`,
    acceptPlain: `The eigenvalues of T must match those of A to within 10<sup>&minus;4</sup> of
‖A‖.`,
    note: `You may use <code>s = dot(x, y)</code>, <code>y[:] = A @ x</code>,
<code>alpha, beta = mirror(x, v)</code> (MIRROR), <code>c, s = axes(a, b, d)</code> and
<code>spectrum(A, lam, v, w)</code>. Once accepted, this routine is filed in the library as
<code>tridiag(A, d, e, v, w)</code>.`,
    from: 'Admiralty, hull vibration (second card)',
    body: `<p>The hull sections now have up to eleven stations. Before we pay for the frequencies,
we want each matrix brought to a cheaper form with the same eigenvalues.</p>`,
  }),
  hints: [
    `<p>On <em>three by hand</em> (A = [[1, 3, 4], [3, 2, 1], [4, 1, 3]], eigenvalues &minus;2.86974,
1.39938 and 7.47036), a mirror applied on the left only, H&middot;A as in TRIANGLE BY MIRRORS,
changes the eigenvalues. H&middot;A&middot;H keeps them, for any mirror H: H is its own inverse
(H&middot;H = I) and symmetric, so H&middot;A&middot;H = H<sup>&minus;1</sup>&middot;A&middot;H,
and if A&middot;u = &lambda;&middot;u then (H&middot;A&middot;H)&middot;(H&middot;u) =
&lambda;&middot;(H&middot;u).</p>`,
    `<p>Take the mirror that sends A[1:, 0] to (alpha, 0, &hellip;, 0) and acts only on rows and
columns 1 to n &minus; 1. Then H&middot;A&middot;H has zeros in column 0 below row 1, and, since it
is symmetric, in row 0 to the right of column 1. You cannot also clear A[1, 0] as TRIANGLE BY
MIRRORS does: that needs a mirror acting on row 0, and applied on the right it would fill column 0
in again. So one line below the diagonal remains. Repeat on column 1 with rows 2 to n &minus; 1,
and so on.</p>`,
    `<p>This is Householder's reduction to tridiagonal form. For each k from 0 to n &minus; 3: set d[k] = A[k, k]. If A[k + 2:, k]
is already all 0, set e[k] = A[k + 1, k] and go on to the next k (<code>mirror</code> must not be
handed a column of zeros). Otherwise call <code>mirror</code> on A[k + 1:, k] to get v, alpha and beta, and
replace the block B = A[k + 1:, k + 1:] by H&middot;B&middot;H without forming H: set
w = beta&middot;B&middot;v, g = beta&middot;(w&middot;v)/2 and w = w &minus; g&middot;v; then
H&middot;B&middot;H = B &minus; v&middot;w<sup>T</sup> &minus; w&middot;v<sup>T</sup>. Set e[k] = alpha. At the end, d[n &minus; 2], d[n &minus; 1] and e[n &minus; 2] come from the
last 2 by 2 block.</p>`,
  ],
  notes: {
    tips: [
      { id: 'divide-by-zero', on: 'fault', kind: 'divide-by-zero',
        html: `Division by zero inside <code>mirror</code> usually means it was handed a column of
zeros. MIRROR's card covers only x not all zero. Check whether the column below the line under
the diagonal is already 0 before you call <code>mirror</code>.` },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['mirror', 'axes', 'spectrum'], dims: ['n'],
  routines: [{
    name: 'tridiag',
    params: [matrix('A', 'inout'), vector('d', 'out'), vector('e', 'out', ['n-1']), vector('v', 'scratch'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'three by hand', dims: { n: 3 }, inputs: { A: [[1, 3, 4], [3, 2, 1], [4, 1, 3]] } },
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[5, 2], [2, 5]] } },
      { name: 'two columns already done', dims: { n: 5 }, inputs: { A: blockTridiagonal() } },
      { name: 'old numbers in d and e', dims: { n: 4 }, inputs: { A: [[2, 1, 1, 1], [1, 2, 1, 1], [1, 1, 2, 1], [1, 1, 1, 2]], d: [7, 7, 7, 7], e: [7, 7, 7] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k <= 2 ? 11 : rng.int(6, 10);
      decks.push({ name: randName(k, n), dims: { n }, inputs: { A: k === 2 ? scaleMat(randSymInt(rng, n, 9), 0.01) : randSymInt(rng, n, 9) } });
    }
    return decks;
  },
  check(test, mem, info) {
    return verdict(sameSpectrum(info.loaded.A, mem.d, mem.e), TRI_TOL, 'the largest difference between an eigenvalue of T and one of A, as a fraction of ‖A‖,');
  },
  limits: { cyclesPerTest: TRI_CAP },
  par: { cycles: 9288, size: 16, error: 0.006 },
  reference: {
    tridiag: `# Bureau standard routine: applies each mirror from the left, then again from the right, working out v·v for every line
n = len(A)
for k in range(n - 2):
    if dot(A[k + 2:, k], A[k + 2:, k]) == 0:
        e[k] = A[k + 1, k]
    else:
        alpha, beta = mirror(A[k + 1:, k], v[k + 1:])
        for j in range(k, n):
            g = 2 * dot(v[k + 1:], A[k + 1:, j]) / dot(v[k + 1:], v[k + 1:])
            A[k + 1:, j] = A[k + 1:, j] - g * v[k + 1:]
        for i in range(k, n):
            g = 2 * dot(A[i, k + 1:], v[k + 1:]) / dot(v[k + 1:], v[k + 1:])
            A[i, k + 1:] = A[i, k + 1:] - g * v[k + 1:]
        e[k] = A[k + 1, k]
    d[k] = A[k, k]
d[n - 2] = A[n - 2, n - 2]
d[n - 1] = A[n - 1, n - 1]
e[n - 2] = A[n - 1, n - 2]
`,
  },
  solutions: {
    intended: { sources: { tridiag: SRC.tridiag }, expect: 'pass' },
    naive: {
      // the mirror applied on the left only, as in TRIANGLE BY MIRRORS: not a similarity
      sources: { tridiag: `n = len(A)
for k in range(n - 2):
    if dot(A[k + 2:, k], A[k + 2:, k]) != 0:
        alpha, beta = mirror(A[k + 1:, k], v[k + 1:])
        for j in range(n):
            t = beta * dot(v[k + 1:], A[k + 1:, j])
            A[k + 1:, j] = A[k + 1:, j] - t * v[k + 1:]
for k in range(n):
    d[k] = A[k, k]
for k in range(n - 1):
    e[k] = A[k + 1, k]
` },
      expect: 'fail', failsOn: 'three by hand',
    },
    'no guard for a cleared column': {
      sources: { tridiag: SRC.tridiag.replace('    if dot(A[k + 2:, k], A[k + 2:, k]) == 0:\n', '    if 0 > 1:\n') },
      expect: 'fail', failsOn: 'two columns already done',
    },
    'turn to diagonal': {
      // SPECTRUM's turns, then the diagonal as d and zeros as e: correct, but far too slow at eleven
      sources: { tridiag: `n = len(A)\nspectrum(A, d, v, w)\nfor k in range(n - 1):\n    e[k] = 0\n` },
      expect: 'fail', failsOn: 'random 1, n = 11',
    },
  },
};

// ----------------------------------------------------------------------------- 5.8 ★ SPECTRUM, LARGER

const BIG_TOL = 1e-4;
const BIG_CAP = 40000;

SRC.fullspectrum = `n = len(A)
tridiag(A, d, e, v, w)
hi = n - 1
for it in range(30 * n):
    if hi == 0:
        break
    if abs(e[hi - 1]) <= 1e-9 * (abs(d[hi - 1]) + abs(d[hi])):
        hi = hi - 1
    else:
        lo = hi - 1
        while lo > 0 and abs(e[lo - 1]) > 1e-9 * (abs(d[lo - 1]) + abs(d[lo])):
            lo = lo - 1
        h = (d[hi - 1] - d[hi]) / 2
        r = sqrt(h * h + e[hi - 1] * e[hi - 1])
        if h < 0:
            r = -r
        mu = d[hi] - e[hi - 1] * e[hi - 1] / (h + r)
        x = d[lo] - mu
        z = e[lo]
        for k in range(lo, hi):
            r = sqrt(x * x + z * z)
            c = x / r
            s = z / r
            if k > lo:
                e[k - 1] = r
            p = d[k]
            q = d[k + 1]
            f = e[k]
            d[k] = c * c * p + 2 * c * s * f + s * s * q
            d[k + 1] = s * s * p - 2 * c * s * f + c * c * q
            e[k] = c * s * (q - p) + (c * c - s * s) * f
            if k < hi - 1:
                x = e[k]
                z = s * e[k + 1]
                e[k + 1] = c * e[k + 1]
for i in range(n):
    lam[i] = d[i]
`;

export const fullSpectrum = {
  id: 'spectrum-larger', chapter: 5, order: 8, title: 'SPECTRUM, LARGER', optional: true,
  brief: card({
    ret: `Set <code>lam</code> to all n eigenvalues of A, in any order.`,
    budget: `At most ${BIG_CAP.toLocaleString('en-GB')} cycles per deck.`,
    given: `${SYM('2 &le; n &le; 11')} You may overwrite <code>A</code>. <code>lam</code> may hold old numbers when your routine starts: write every entry. Scratch arrays for your own use:
<code>d</code>, <code>v</code> and <code>w</code> (n numbers each) and <code>e</code>
(n &minus; 1 numbers).`,
    accept: `Sorted into increasing order, each entry of <code>lam</code> is within ${BIG_TOL} &times; ‖A‖ of the
corresponding eigenvalue of the A loaded, computed by the Bureau. ‖A‖ is the square root of the
sum of the squares of all the entries of A.`,
    acceptPlain: `Every eigenvalue must be right to within 10<sup>&minus;4</sup> of ‖A‖, the size of
A.`,
    note: `You may use <code>s = dot(x, y)</code>, <code>y[:] = A @ x</code>,
<code>alpha, beta = mirror(x, v)</code>, <code>c, s = axes(a, b, d)</code>,
<code>spectrum(A, lam, v, w)</code> and <code>tridiag(A, d, e, v, w)</code> (THREE DIAGONALS).
Once accepted, this routine is filed in the library as
<code>fullspectrum(A, lam, d, e, v, w)</code>.`,
    from: 'Admiralty, hull vibration (third card)',
    body: `<p>Every frequency of the eleven-station sections, as in SPECTRUM. The Admiralty has seen
our bill for SPECTRUM.</p>`,
  }),
  hints: [
    `<p>On <em>random 1, n = 11</em> your SPECTRUM routine goes over the cycle limit, because each
turn refills zeros made earlier. Call <code>tridiag</code> first and then work only on d and e.
Turn neighbouring axes, from the top down, to clear the line below the diagonal: this writes T as
(the turns) &times; (an upper triangular matrix). Multiply the two back in the reverse order. The
result has the same eigenvalues, because the turns are now applied on both sides, and it again
has only three diagonals. Repeat, and watch e[n &minus; 2], the last entry of e: in the long run
it shrinks each round.
It may grow at first, and it can stall when two eigenvalues are equal in size and opposite in
sign.</p>`,
    `<p>e[n &minus; 2] shrinks each round by about the ratio of the two eigenvalues smallest in size,
which can be close to 1. Shift, as in NEAREST: work on T &minus; mu&middot;I instead, and add
mu&middot;I back after multiplying in reverse order. With mu near an eigenvalue, e[n &minus; 2]
collapses in two or three rounds. For mu, take the eigenvalue of the bottom 2 by 2 block that is
nearer its bottom-right entry. Using that entry itself as mu can stall: on <em>two by two</em>
(A = [[5, 2], [2, 5]]) e[n &minus; 2] never moves. When e[n &minus; 2] is negligible against
d[n &minus; 2] and d[n &minus; 1], d[n &minus; 1] is an eigenvalue: set it aside and carry on with
rows 0 to n &minus; 2. If an e
higher up becomes negligible, work on the part below it first.</p>`,
    `<p>This is Francis's implicit QR step with Wilkinson's shift. You need not store the turns. The
first turn of a round is fixed by the first column of T &minus; mu&middot;I: make it from
x = d[lo] &minus; mu and z = e[lo], and apply it to T itself, on both sides. That puts one extra
nonzero entry just outside the three diagonals. A turn of the next pair of axes, made from the
new e[k &minus; 1] and that extra entry, moves it one place down; repeat until it falls off the
bottom. The result is the same as one round of the first hint with the shift of the second, at a
few dozen cycles per row.</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: ['mirror', 'axes', 'spectrum', 'tridiag'], dims: ['n'],
  routines: [{
    name: 'fullspectrum',
    params: [matrix('A', 'inout'), vector('lam', 'out'), vector('d', 'scratch'), vector('e', 'scratch', ['n-1']), vector('v', 'scratch'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'two by two', dims: { n: 2 }, inputs: { A: [[5, 2], [2, 5]] } },
      { name: 'three by hand', dims: { n: 3 }, inputs: { A: [[1, 3, 4], [3, 2, 1], [4, 1, 3]] } },
      { name: 'two columns already done', dims: { n: 5 }, inputs: { A: blockTridiagonal() } },
      { name: 'two close eigenvalues', dims: { n: 6 }, inputs: { A: symFromSpectrum(rng, [1, 1.0005, 3, -2, 5, 0.2], 5) } },
      { name: 'old numbers in lam', dims: { n: 4 }, inputs: { A: [[2, 1, 1, 1], [1, 2, 1, 1], [1, 1, 2, 1], [1, 1, 1, 2]], lam: [7, 7, 7, 7] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k <= 2 ? 11 : rng.int(8, 11);
      decks.push({ name: randName(k, n), dims: { n }, inputs: { A: k === 3 ? scaleMat(randSymInt(rng, n, 9), 50) : randSymInt(rng, n, 9) } });
    }
    return decks;
  },
  check(test, mem, info) {
    return verdict(spectrumFigure(info.loaded.A, mem.lam), BIG_TOL, 'the largest error in an eigenvalue, as a fraction of ‖A‖,');
  },
  limits: { cyclesPerTest: BIG_CAP },
  par: { cycles: 42636, size: 36, error: 0.013 },
  reference: {
    fullspectrum: `# Bureau standard routine: lets each off-diagonal fall further than it needs to before setting it aside
n = len(A)
tridiag(A, d, e, v, w)
hi = n - 1
for it in range(30 * n):
    if hi == 0:
        break
    if abs(e[hi - 1]) <= 1e-12 * (abs(d[hi - 1]) + abs(d[hi])):
        hi = hi - 1
    else:
        lo = hi - 1
        while lo > 0 and abs(e[lo - 1]) > 1e-12 * (abs(d[lo - 1]) + abs(d[lo])):
            lo = lo - 1
        h = (d[hi - 1] - d[hi]) / 2
        r = sqrt(h * h + e[hi - 1] * e[hi - 1])
        if h < 0:
            r = -r
        mu = d[hi] - e[hi - 1] * e[hi - 1] / (h + r)
        x = d[lo] - mu
        z = e[lo]
        for k in range(lo, hi):
            r = sqrt(x * x + z * z)
            c = x / r
            s = z / r
            if k > lo:
                e[k - 1] = r
            p = d[k]
            q = d[k + 1]
            f = e[k]
            d[k] = c * c * p + 2 * c * s * f + s * s * q
            d[k + 1] = s * s * p - 2 * c * s * f + c * c * q
            e[k] = c * s * (q - p) + (c * c - s * s) * f
            if k < hi - 1:
                x = e[k]
                z = s * e[k + 1]
                e[k + 1] = c * e[k + 1]
for i in range(n):
    lam[i] = d[i]
`,
  },
  solutions: {
    intended: { sources: { fullspectrum: SRC.fullspectrum }, expect: 'pass' },
    naive: { sources: { fullspectrum: 'spectrum(A, lam, v, w)\n' }, expect: 'fail', failsOn: 'random 1, n = 11' },
    'bottom figure as the shift': {
      sources: { fullspectrum: SRC.fullspectrum.replace('        mu = d[hi] - e[hi - 1] * e[hi - 1] / (h + r)\n', '        mu = d[hi]\n') },
      expect: 'fail', failsOn: 'two by two',
    },
    'no shift': {
      sources: { fullspectrum: SRC.fullspectrum.replace('        mu = d[hi] - e[hi - 1] * e[hi - 1] / (h + r)\n', '        mu = 0\n') },
      expect: 'fail', failsOn: 'random 1, n = 11',
    },
    'three diagonals, then counting': {
      // Sturm counts: the negative pivots of T − xI (no exchanges) number the eigenvalues below x; halve intervals
      sources: { fullspectrum: `n = len(A)
tridiag(A, d, e, v, w)
lo = d[0] - abs(e[0])
hi = d[0] + abs(e[0])
for i in range(1, n):
    r = abs(e[i - 1])
    if i < n - 1:
        r = r + abs(e[i])
    lo = min(lo, d[i] - r)
    hi = max(hi, d[i] + r)
tol = 1e-6 * max(abs(lo), abs(hi))
for k in range(n):
    a = lo
    b = hi
    while b - a > tol:
        x = (a + b) / 2
        cnt = 0
        q = d[0] - x
        if q < 0:
            cnt = cnt + 1
        for i in range(1, n):
            if q == 0:
                q = 1e-30
            q = d[i] - x - e[i - 1] * e[i - 1] / q
            if q < 0:
                cnt = cnt + 1
        if cnt > k:
            b = x
        else:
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
