// Chapter 5 · Eigenvalues (Mark IV, 7 digits): eigenvalues.
import { ref } from '../engine/index.js';
import { card, round, verdict, fmtMeasure, scalar, vector, matrix } from './util.js';

const P = 7;
const r7 = (x) => round(x, P);

export const chapter = {
  id: 'ch5', number: 5, title: 'Eigenvalues', machine: 'Mark IV', precision: P,
  intro: `<p>Eigenvalues and eigenvectors of symmetric matrices: numbers &lambda; and vectors v &ne; 0 with A&middot;v = &lambda;&middot;v, each such (&lambda;, v) an eigenpair. A symmetric n &times; n matrix has n real eigenvalues, its spectrum (a repeated eigenvalue counted as often as it repeats), and n orthonormal eigenvectors (each of length 1 and orthogonal to the others). The machine now keeps 7 significant digits, and <code>acc</code> 14.</p>`,
};

// ----------------------------------------------------------------------------- shared measures

const fmt = (x) => fmtMeasure(x);
const n0 = (x) => x.toLocaleString('en-GB');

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
// figures (ignored by the game; Frames names them): each of the three errors as a multiple of its own limit.
function eigenVerdict(f, tol, tolValue = tol, tolResid = tol) {
  const msg = `| |v| − 1 | = ${fmt(f.norm)}, |A·v − lam·v| = ${fmt(f.resid)}·‖A‖, |lam − λ| = ${fmt(f.value)}·‖A‖`;
  const figures = [['norm', f.norm, tol], ['resid', f.resid, tolResid], ['value', f.value, tolValue]]
    .map(([label, q, t]) => ({ label, error: q >= 0 && Number.isFinite(q) ? q / t : Infinity }));
  if (tol === tolValue && tol === tolResid) {
    return { ...verdict(Math.max(f.norm, f.resid, f.value), tol, 'the largest of the three errors', msg), figures };
  }
  return { ...verdict(Math.max(f.norm / tol, f.resid / tolResid, f.value / tolValue), 1, 'the largest error ÷ its own limit', msg), figures };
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

/** A tolerance as card HTML: 2e-5 → 2×10⁻⁵, 1e-5 → 10⁻⁵. */
const sci = (x) => {
  const [m, e] = x.toExponential().split('e');
  return `${m === '1' ? '' : `${m}&times;`}10<sup>${Number(e) < 0 ? '&minus;' : ''}${Math.abs(Number(e))}</sup>`;
};
const NORMS = `‖A‖ is the Frobenius norm of A, the square root of the sum of the squares of its
entries, and |x| is the length (2-norm) of a vector x.`;

/** accept and detail for the eigenvalue jobs that measure all three errors against one tolerance. */
const EIGEN_ACCEPT = (tol) => `v has length 1, the residual A&middot;v &minus; lam&middot;v is 0, and
lam is the eigenvalue asked for, each to within ${sci(tol)} (the last two relative to the Frobenius
norm ‖A‖).`;
const EIGEN_DETAIL = (tol, which) => `<p>| |v| &minus; 1 | &le; ${sci(tol)}, |A&middot;v &minus;
lam&middot;v| &le; ${sci(tol)}&middot;‖A‖ and |lam &minus; &lambda;| &le; ${sci(tol)}&middot;‖A‖,
where &lambda; is ${which}. ${NORMS}</p>`;
const SPECTRUM_DETAIL = `<p>‖A‖ is the Frobenius norm of A, the square root of the sum of the squares of its entries.</p>`;

/** Random-deck names: the number of the deck and its size. */
const randName = (k, n) => `random ${k}, n = ${n}`;

export const dominant = {
  id: 'dominant', chapter: 5, order: 1, title: 'DOMINANT',
  brief: card({
    summary: 'Find the dominant eigenvalue and its eigenvector',
    task: `Return <code>lam</code>, the dominant eigenvalue of A (the one largest in absolute value;
it can be negative), and write an eigenvector for it, of length 1, into <code>v</code>.`,
    accept: EIGEN_ACCEPT(DOM_TOL),
    inputs: `A is symmetric. Its dominant eigenvalue is at least 1.25 times every other in absolute
value, and its eigenvector is within 80&deg; of (1, 2, &hellip;, n). <code>v</code> may hold old
numbers.`,
    detail: EIGEN_DETAIL(DOM_TOL, 'the dominant eigenvalue of A'),
  }),
  intro: [
    { name: '7 significant digits',
      text: `Reals now keep 7 significant digits. A statement that assigns to <code>acc</code> works to 14.`,
      code: `t = 1 / 3      # 0.3333333\nacc = 1 / 3    # 0.33333333333333` },
    { name: 'A @ x',
      text: `The matrix&ndash;vector product: entry i is <code>dot(A[i, :], x)</code>, 2n &minus; 1 cycles a row. The whole right side is worked out before anything is stored.`,
      code: `w[:] = A @ v\nv[:] = A @ v   # uses the old v in every row` },
  ],
  hints: [
    `<p>On <em>two by two</em> (A = [[3, 1], [1, 1]]), start from v = (1, 2), then multiply v by A
and rescale it to length 1, again and again: v settles where A&middot;v = 3.41421&middot;v.</p>`,
    `<p>On <em>largest one negative</em> (eigenvalue &minus;4.16228) v flips sign every round, so take
lam = v&middot;(A&middot;v), not |A&middot;v|. On <em>eigenvector (1, 0, -1)</em> a start of all 1s
has no component along the wanted eigenvector; start from (1, 2, &hellip;, n).</p>`,
    `<p>Each round: w = A&middot;v, lam = v&middot;w; stop when the residual |w &minus; lam&middot;v|
is at most about 3&times;10<sup>&minus;6</sup>&middot;‖A‖, else set v = w/|w| (this is power
iteration). Waiting for lam to settle fails on <em>close second eigenvalue</em>, and a fixed
threshold fails on <em>random ×0.001, n = 5</em>.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['n'],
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
    if (mem.lam === undefined) return { ok: false, message: 'lam was not returned' };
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
    summary: 'The dominant eigenvalue precisely, its eigenvector roughly',
    task: `Return <code>lam</code>, the dominant eigenvalue of A (the one largest in absolute
value), and write a rough eigenvector for it, of length 1, into <code>v</code>.`,
    accept: `lam within ${sci(QUO_TOL)}&middot;‖A‖ and |v| = 1 within ${sci(QUO_TOL)}, but the
residual |A&middot;v &minus; lam&middot;v| only within 1% of ‖A‖.`,
    limit: `${n0(QUO_CAP)} cycles per test.`,
    inputs: `A is symmetric. Its dominant eigenvalue is at least 1.1 times every other in
absolute value, and its eigenvector is within 80&deg; of (1, 2, &hellip;, n). <code>v</code> may hold
old numbers.`,
    detail: `<p>| |v| &minus; 1 | &le; ${sci(QUO_TOL)}, |lam &minus; &lambda;| &le;
${sci(QUO_TOL)}&middot;‖A‖ and |A&middot;v &minus; lam&middot;v| &le; ${sci(QUO_SHAPE)}&middot;‖A‖,
where &lambda; is the dominant eigenvalue of A. ${NORMS}</p>`,
  }),
  hints: [
    `<p>Your DOMINANT routine goes over ${n0(QUO_CAP)} cycles on <em>close second, n = 8</em>
(second eigenvalue about 0.9 times the first in absolute value). Watch lam: its digits settle about twice as fast as
v's.</p>`,
    `<p>If v differs from the eigenvector by a small &epsilon; orthogonal to it,
v&middot;(A&middot;v)/(v&middot;v) is off by about &epsilon;<sup>2</sup>&middot;‖A‖: when v has 3
digits right, lam has 6.</p>`,
    `<p>Stop when the Rayleigh quotient lam = v&middot;(A&middot;v) changes by less than
10<sup>&minus;7</sup>&middot;|lam| between rounds, even though v is still rough. A threshold of
3&times;10<sup>&minus;5</sup>&middot;|lam| stops too early.</p>`,
  ],
  precision: P, features: ['acc'], library: ['dominant'], dims: ['n'],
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
    if (mem.lam === undefined) return { ok: false, message: 'lam was not returned' };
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
    summary: 'Find the eigenvalue nearest a given shift',
    task: `Return <code>lam</code>, the eigenvalue of A nearest the shift <code>mu</code>, and write an
eigenvector for it, of length 1, into <code>v</code>.`,
    accept: EIGEN_ACCEPT(NEAR_TOL),
    limit: `${n0(NEAR_CAP)} cycles per test.`,
    inputs: `A is symmetric. mu is at most 0.4 times as far from the wanted eigenvalue as from any
other, and no eigenvalue is within 10<sup>&minus;5</sup>&middot;‖A‖ of mu. The wanted eigenvector
is within 80&deg; of (1, 2, &hellip;, n). <code>v</code> and <code>F</code> may hold old numbers.`,
    detail: EIGEN_DETAIL(NEAR_TOL, 'the eigenvalue of A nearest mu'),
  }),
  hints: [
    `<p>On <em>mu = 5.5, nearest is 6</em> (eigenvalues 3, 6 and 9) your DOMINANT routine finds 9.
The shifted matrix A &minus; mu&middot;I has the same eigenvectors as A, with eigenvalues &minus;2.5,
0.5 and 3.5: the one you want is now the smallest in absolute value.</p>`,
    `<p>So (A &minus; mu&middot;I)<sup>&minus;1</sup> has eigenvalues 1/(&lambda; &minus; mu), and the
one you want, 1/0.5 = 2, is now the dominant one. Multiplying v by that inverse means solving
(A &minus; mu&middot;I)&middot;w = v.</p>`,
    `<p>Copy A into F, subtract mu from its diagonal and call <code>factor(F, p)</code> once for the
LU factors of A &minus; mu&middot;I; then, from v = (1, 2, &hellip;, n)/|(1, 2, &hellip;, n)|, each
round call <code>solve(F, p, v, w, t)</code> and set v = w/|w| and lam = v&middot;(A&middot;v), until
the residual |A&middot;v &minus; lam&middot;v| is at most about 3&times;10<sup>&minus;6</sup>&middot;‖A‖
(this is inverse iteration). Do not wait
for v to settle: when the eigenvalue is below mu, v flips sign every round (<em>mu = 6.8, nearest is
6</em>).</p>`,
  ],
  precision: P, features: ['acc'], library: ['dominant', 'factor', 'solve'], dims: ['n'],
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
    if (mem.lam === undefined) return { ok: false, message: 'lam was not returned' };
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
  description: 'Solves (A − sigma·I)·x = b for this test’s A.',
  run(io) {
    const { sigma, b, x } = io.args;
    const A = io.test.inputs.A.map((row) => row.map((v) => r7(v)));
    const n = A.length;
    if (b.length !== n) io.fault(`shifted: b has ${b.length} entries; A has ${n} rows`);
    const solveWith = (sg, rhs) => {
      try { return ref.solve(A.map((row, i) => row.map((v, j) => v - (i === j ? sg : 0))), rhs); } catch { return null; }
    };
    const bv = [], bs = [];
    for (let i = 0; i < n; i++) { bv.push(b.get(i)); bs.push(b.shadow(i)); }
    // an exactly singular shift is moved by 1e-7·‖A‖, as the card says
    const nudge = 1e-7 * ref.normFro(A);
    const xv = solveWith(sigma.value, bv) || solveWith(sigma.value + nudge, bv);
    if (!xv) io.fault(`shifted: A − sigma·I cannot be solved for sigma = ${sigma.value}`);
    const xs = solveWith(sigma.shadow, bs) || solveWith(sigma.shadow + nudge, bs) || Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(xv[i])) io.fault(`shifted: x[${i}] is 10^300 or more in size`);
      x.set(i, xv[i], xs[i]);
    }
  },
};

export const fast = {
  id: 'fast', chapter: 5, order: 4, title: 'FAST', optional: true,
  brief: card({
    summary: 'Refine a sketched eigenvector in few shifted solves',
    task: `Return <code>lam</code>, the eigenvalue whose eigenvector is nearest the sketch
<code>s</code>, and write that eigenvector, of length 1, into <code>v</code>.`,
    accept: EIGEN_ACCEPT(FAST_TOL),
    limit: `${n0(FAST_CAP)} cycles per test.`,
    inputs: `A is symmetric, with distinct eigenvalues. s is within ${FAST_ANGLE}&deg; of the
eigenvector of one eigenvalue &lambda;, and its Rayleigh quotient s&middot;(A&middot;s)/(s&middot;s) is at most
${FAST_RATIO} times as far from &lambda; as from any other eigenvalue.`,
    detail: EIGEN_DETAIL(FAST_TOL, 'the eigenvalue whose eigenvector is nearest s'),
  }),
  intro: [
    { name: 'shifted(sigma, b, x)',
      text: `Solves (A &minus; sigma&middot;I)&middot;x = b for this test's A and any shift sigma, in ${DESK} cycles. If that matrix is singular it first moves sigma by 10<sup>&minus;7</sup>&middot;‖A‖.`,
      code: `shifted(2.5, v, w)   # now (A - 2.5*I) w = v` },
  ],
  hints: [
    `<p>Inverse iteration with the shift fixed at the sketch's Rayleigh quotient
s&middot;(A&middot;s)/(s&middot;s), as mu was fixed in NEAREST, goes over ${n0(FAST_CAP)} cycles on
<em>sketch 22° off, n = 4</em>: each round shrinks v's error only by a factor of about 0.8. After one
round, though, the Rayleigh quotient v&middot;(A&middot;v) is already nearer &lambda; than the
sketch's.</p>`,
    `<p>Use the newest Rayleigh quotient v&middot;(A&middot;v) as the shift every round: its error is
about the square of v's, so the correct digits roughly triple each round.</p>`,
    `<p>From v = s/|s|, each round: w = A&middot;v, lam = v&middot;w; stop if |w &minus;
lam&middot;v| &le; about 3&times;10<sup>&minus;6</sup>&middot;‖A‖, else
<code>shifted(lam, v, w)</code> and v = w/|w| (this is Rayleigh quotient iteration). Check the residual
before spending another ${DESK} cycles.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['n'],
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
    if (mem.lam === undefined) return { ok: false, message: 'lam was not returned' };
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
    summary: 'Find the rotation that diagonalizes a 2 × 2 symmetric matrix',
    task: `Return <code>c, s</code> = cos &theta;, sin &theta;, with |&theta;| &le; 45&deg;, so that
the rotation J = [[c, &minus;s], [s, c]] makes J<sup>T</sup>&middot;A&middot;J diagonal for
A = [[a, b], [b, d]]. Its off-diagonal entry is (c<sup>2</sup> &minus; s<sup>2</sup>)&middot;b +
c&middot;s&middot;(d &minus; a).`,
    accept: `c<sup>2</sup> + s<sup>2</sup> = 1 within 3&times;10<sup>&minus;6</sup>; |s| &le; c
within 10<sup>&minus;6</sup>; the off-diagonal entry within 10<sup>&minus;6</sup>&middot;‖A‖.`,
    inputs: `|a| and |d| are at most 10<sup>30</sup>; b is 0 or between 10<sup>&minus;30</sup> and
10<sup>30</sup> in size.`,
    detail: `<p>‖A‖ = &radic;(a<sup>2</sup> + 2b<sup>2</sup> + d<sup>2</sup>) is the Frobenius norm
of A. The off-diagonal entry of J<sup>T</sup>&middot;A&middot;J is (c<sup>2</sup> &minus;
s<sup>2</sup>)&middot;b + c&middot;s&middot;(d &minus; a).</p>`,
  }),
  hints: [
    `<p>On <em>a = 3, b = 2, d = 0</em> the answer is c = 0.894427, s = 0.447214. Put t = s/c: the
off-diagonal entry is zero when t<sup>2</sup> &minus; 2&tau;t &minus; 1 = 0 with &tau; = (d &minus; a)/(2b)
= &minus;0.75, whose root t = 0.5 gives c = 1/&radic;(1 + t<sup>2</sup>) and s = t&middot;c.</p>`,
    `<p>On <em>a = 3, b = 0.0003, d = 1</em>, &tau; = &minus;3333.33 and the small root
&tau; + &radic;(&tau;<sup>2</sup> + 1) cancels to 0 in 7 digits, so the off-diagonal entry stays. On
<em>b = 0</em>, computing &tau; divides by 0, but c = 1, s = 0 already leaves A diagonal.</p>`,
    `<p>The two roots multiply to &minus;1, so take the small one as t = &minus;sign(&tau;) /
(|&tau;| + &radic;(&tau;<sup>2</sup> + 1)), which never cancels and has |t| &le; 1 (here
<code>sign(0)</code> is 1, not 0). Then
c = 1/&radic;(1 + t<sup>2</sup>) and s = t&middot;c: this is the Jacobi rotation.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: [],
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
    if (mem.c === undefined || mem.s === undefined) return { ok: false, message: 'c and s were not returned' };
    const f = axesFigure(a, b, d, mem.c, mem.s);
    const figures = [['norm', f.norm / AXES_NORM_TOL], ['shear', f.shear / AXES_TOL], ['wide', f.wide / AXES_TOL]].map(([label, e]) => ({ label, error: e >= 0 ? e : Infinity }));
    return { ...verdict(Math.max(f.norm / AXES_NORM_TOL, f.shear / AXES_TOL, f.wide / AXES_TOL), 1, 'the largest error ÷ its own limit',
      `|c² + s² − 1| = ${fmt(f.norm)}, off-diagonal = ${fmt(f.shear)}·‖A‖, |s| − c = ${fmt(f.wide)}`), figures };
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
    summary: 'Find the spectrum of a symmetric matrix',
    task: `Write the spectrum of the symmetric matrix A into <code>lam</code>: all n eigenvalues, in
any order, a repeated eigenvalue as often as it occurs.`,
    accept: `With both lists sorted, each entry of lam is within ${sci(SPEC_TOL)}&middot;‖A‖ of the
matching eigenvalue.`,
    limit: `${n0(12000)} cycles per test.`,
    detail: SPECTRUM_DETAIL,
  }),
  intro: [
    { name: 'c, s = axes(a, b, d)',
      text: `Your NO SHEAR routine: the Jacobi rotation, of at most 45&deg;, that makes [[a, b], [b, d]] diagonal.`,
      code: `for q in range(1, len(A)):\n    c, s = axes(A[0, 0], A[0, q], A[q, q])` },
  ],
  hints: [
    `<p>On <em>two by two</em> (A = [[3, 2], [2, 0]]), <code>axes(3, 2, 0)</code> gives the rotation
J = [[c, &minus;s], [s, c]] with J<sup>T</sup>&middot;A&middot;J = [[4, 0], [0, &minus;1]]: the
eigenvalues are on the diagonal. A similarity transform J<sup>T</sup>&middot;A&middot;J with J
orthogonal keeps the eigenvalues, even 5 and &minus;5, which power iteration cannot separate
(<em>eigenvalues 5, -5 and 0</em>).</p>`,
    `<p>For a pair p &lt; q, take c, s = axes(A[p, p], A[p, q], A[q, q]) first, then rotate columns p
and q (each pair A[k, p], A[k, q]) and rows p and q; A[p, q] becomes 0. A later rotation refills it
(<em>three by hand</em>), but each rotation lowers the sum of squares of the off-diagonal entries by
2&middot;A[p, q]<sup>2</sup>.</p>`,
    `<p>Sweep over every pair (p, q), and repeat sweeps until the sum of squares of the off-diagonal
entries is below about 10<sup>&minus;10</sup>&middot;‖A‖<sup>2</sup>; then copy the diagonal into lam
(this is the Jacobi eigenvalue method). Skip pairs with |A[p, q]| below 10<sup>&minus;15</sup>&middot;‖A‖: <code>axes</code> is
promised b = 0 or |b| &ge; 10<sup>&minus;30</sup>.</p>`,
  ],
  precision: P, features: ['acc'], library: ['dominant', 'axes'], dims: ['n'],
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
    return verdict(spectrumFigure(info.loaded.A, mem.lam), SPEC_TOL, 'the largest eigenvalue error ÷ ‖A‖');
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
  id: 'three-diagonals', chapter: 5, order: 7, title: 'TRIDIAGONAL', optional: true,
  brief: card({
    summary: 'Reduce a symmetric matrix to tridiagonal form',
    task: `Fill <code>d</code> and <code>e</code> so that the symmetric tridiagonal matrix T (nonzero
only on the diagonal and the two next to it), with d on its diagonal and e just above and below it,
has the same eigenvalues as A.`,
    accept: `With both lists sorted, each eigenvalue of T is within ${sci(TRI_TOL)}&middot;‖A‖ of the
matching eigenvalue of A.`,
    limit: `${n0(TRI_CAP)} cycles per test.`,
    inputs: `A is symmetric, n from 2 to 11.`,
    detail: SPECTRUM_DETAIL,
  }),
  hints: [
    `<p>On <em>three by hand</em> a Householder reflection H applied from the left only, as in
TRIANGLE BY MIRRORS, changes the eigenvalues. The similarity transform H&middot;A&middot;H keeps them,
because H<sup>&minus;1</sup> = H.</p>`,
    `<p>Take the reflection that sends A[1:, 0] to (alpha, 0, &hellip;, 0), acting on rows and columns 1 to
n &minus; 1: H&middot;A&middot;H has zeros in column 0 below row 1 and in row 0 right of column 1.
Repeat on column 1 with rows 2 to n &minus; 1, and so on; where A[k + 2:, k] is already 0, set
e[k] = A[k + 1, k] and make no reflection (<code>mirror</code> must not get a column of zeros).</p>`,
    `<p>Without forming H: from alpha, beta = mirror(A[k + 1:, k], v[k + 1:]) and
B = A[k + 1:, k + 1:], set w = beta&middot;B&middot;v, g = beta&middot;(w&middot;v)/2,
w = w &minus; g&middot;v; then H&middot;B&middot;H = B &minus; v&middot;w<sup>T</sup> &minus;
w&middot;v<sup>T</sup> (this is Householder tridiagonalization). Set d[k] = A[k, k] and e[k] = alpha, and take
d[n &minus; 2], d[n &minus; 1], e[n &minus; 2] from the last 2 by 2 block.</p>`,
  ],
  precision: P, features: ['acc'], library: ['mirror', 'axes', 'spectrum'], dims: ['n'],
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
    return verdict(sameSpectrum(info.loaded.A, mem.d, mem.e), TRI_TOL, 'the largest difference between the eigenvalues of T and A ÷ ‖A‖');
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
    summary: 'The spectrum of matrices up to 11 by 11, cheaply',
    task: `Write the spectrum of the symmetric matrix A (all n eigenvalues) into <code>lam</code>, in
any order.`,
    accept: `With both lists sorted, each entry of lam is within ${sci(BIG_TOL)}&middot;‖A‖ of the
matching eigenvalue.`,
    limit: `${n0(BIG_CAP)} cycles per test.`,
    inputs: `n from 2 to 11.`,
    detail: SPECTRUM_DETAIL,
  }),
  intro: [
    { name: 'tridiag(A, d, e, v, w)',
      text: `Your TRIDIAGONAL routine: d and e get a symmetric tridiagonal matrix with the eigenvalues of A. It overwrites A.`,
      code: `tridiag(A, d, e, v, w)` },
  ],
  hints: [
    `<p>Your SPECTRUM routine goes over ${n0(BIG_CAP)} cycles on <em>random 1, n = 11</em>, because
each rotation refills zeros made earlier. Call <code>tridiag</code> first and work on d and e only.</p>`,
    `<p>With a shift mu, factor T &minus; mu&middot;I = Q&middot;R by Givens rotations of neighbouring
rows from the top down; then R&middot;Q + mu&middot;I is again tridiagonal with T's eigenvalues, and
with mu the eigenvalue of the bottom 2 by 2 block nearer d[n &minus; 1], e[n &minus; 2] shrinks fast.
Once |e[n &minus; 2]| &le; 10<sup>&minus;9</sup>&middot;(|d[n &minus; 2]| + |d[n &minus; 1]|),
d[n &minus; 1] is an eigenvalue: go on with rows 0 to n &minus; 2 only.</p>`,
    `<p>The rotations need not be stored (this is the shifted QR algorithm, as Francis's implicit QR
step with Wilkinson's shift): on the bottom block rows lo to hi with no zero in e, make the first
rotation from x = d[lo] &minus; mu and z = e[lo], apply it on both sides, and chase the bulge it
creates (the extra entry below the off-diagonal) down with rotations of the next pairs. Taking mu = d[n &minus; 1] itself
stalls on <em>two by two</em>.</p>`,
  ],
  precision: P, features: ['acc'], library: ['mirror', 'axes', 'spectrum', 'tridiag'], dims: ['n'],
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
    return verdict(spectrumFigure(info.loaded.A, mem.lam), BIG_TOL, 'the largest eigenvalue error ÷ ‖A‖');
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
