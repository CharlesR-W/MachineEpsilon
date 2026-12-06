// Chapter 1 · Triangles (Mark I, 3 digits).
import { ref } from '../engine/index.js';
import { card, round, rowError, upperOf, unitLowerOf, verdict, vector, matrix } from './util.js';

const P = 3;
/** One acceptance figure for every solve in the chapter. */
const TOL = 0.03;
const BALANCE = `for every i, |b[i] &minus; (A[i, 0]x[0] + &hellip; + A[i, n&minus;1]x[n&minus;1])| &le; ${TOL} &times;
(|A[i, 0]x[0]| + &hellip; + |A[i, n&minus;1]x[n&minus;1]| + |b[i]|)`;
/** The plain sentence for BALANCE, with M the matrix's name. */
const balancePlain = (M = 'A') => `In every equation, the two sides of ${M}&middot;x = b may differ
by at most 3 % of the sum of the sizes of that equation's terms (|b[i]| and each
|${M}[i, j]&middot;x[j]|).`;
const LABEL = 'in the worst equation, the difference between the two sides, in % of the sum of the sizes of its terms,';
const OLD_X = `<code>x</code> may hold old numbers when your routine starts: write every entry.`;

export const chapter = {
  id: 'ch1', number: 1, title: 'Triangles', machine: 'Mark I', precision: P,
  intro: `<p>Most jobs from here on are systems of linear equations, A&middot;x = b: given the
matrix A and the vector b, find the vector x. The systems have up to 8 unknowns, and the machine is
still the Mark I, with 3 significant digits. The chapter starts with triangular systems and ends
with a routine that solves any system whose solution is not sensitive to small changes in A and
b.</p>
<p>From this chapter on, each accepted routine goes into your library, and later jobs call it.
A job that calls your routine pays for its cycles and inherits its rounding errors, so a slow or
inaccurate routine makes that job slow or inaccurate too. You can come back to any job and
improve its routine.</p>`,
};

// ----------------------------------------------------------------------------- deck helpers

const r3 = (x) => round(x, P);

/**
 * A name for a random deck: `random, n = 5`. If an earlier deck already has that name, a
 * counter is added (`random, n = 5 (2)`) so that every deck name in a job is unique.
 */
function randomName(decks, what, base = 'random') {
  const first = `${base}, ${what}`;
  let name = first;
  for (let k = 2; decks.some((d) => d.name === name); k++) name = `${first} (${k})`;
  return name;
}
const randMat = (rng, n, lo = -9.99, hi = 9.99) => Array.from({ length: n }, () => Array.from({ length: n }, () => r3(rng.uniform(lo, hi))));
const randVec = (rng, n, lo = -9.99, hi = 9.99) => Array.from({ length: n }, () => r3(rng.uniform(lo, hi)));

function randUpper(rng, n) {
  const U = randMat(rng, n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) U[i][j] = 0;
    U[i][i] = r3((rng.next() < 0.5 ? -1 : 1) * rng.uniform(1, 9.99));
  }
  return U;
}

/** Strictly diagonally dominant; one-decimal entries, or whole numbers. */
function randDominant(rng, n, whole = false) {
  const entry = () => (whole ? rng.int(-5, 5) : Math.round(rng.uniform(-5, 5) * 10) / 10);
  const A = Array.from({ length: n }, () => Array.from({ length: n }, entry));
  for (let i = 0; i < n; i++) {
    const off = A[i].reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0);
    const d = whole ? off + rng.int(1, 4) : off + rng.uniform(1, 4);
    A[i][i] = r3((rng.next() < 0.5 ? -1 : 1) * d) || 0;
  }
  return A;
}

/**
 * A control for STANDING ORDER: solve that eliminates afresh for every right-hand side, keeping
 * its working copy of A in scalar variables (unrolled for each n up to maxN). Only the cycle budget
 * stops it.
 */
function unrolledResolve(maxN) {
  const out = ['n = len(b)'];
  for (let N = 1; N <= maxN; N++) {
    // The scalar names keep the old 1-based numbering (a11 holds A[0, 0]); only addresses shift.
    const L = (t, d = 1) => out.push('    '.repeat(d) + t);
    out.push(`if n == ${N}:`);
    for (let i = 1; i <= N; i++) { for (let j = 1; j <= N; j++) L(`a${i}${j} = A[${i - 1}, ${j - 1}]`); L(`c${i} = b[${i - 1}]`); }
    for (let k = 1; k < N; k++) {
      for (let i = k + 1; i <= N; i++) {
        L(`if abs(a${i}${k}) > abs(a${k}${k}):`);
        for (let j = k; j <= N; j++) L(`a${k}${j}, a${i}${j} = a${i}${j}, a${k}${j}`, 2);
        L(`c${k}, c${i} = c${i}, c${k}`, 2);
      }
      for (let i = k + 1; i <= N; i++) {
        L(`m = a${i}${k} / a${k}${k}`);
        for (let j = k + 1; j <= N; j++) L(`a${i}${j} = a${i}${j} - m * a${k}${j}`);
        L(`c${i} = c${i} - m * c${k}`);
      }
    }
    for (let i = N; i >= 1; i--) {
      L(`s = c${i}`);
      for (let j = i + 1; j <= N; j++) L(`s = s - a${i}${j} * x[${j - 1}]`);
      L(`x[${i - 1}] = s / a${i}${i}`);
    }
  }
  return out.join('\n') + '\n';
}

/** General matrix with a modest condition number. */
function randGeneral(rng, n, kmax = 100) {
  for (;;) { const A = randMat(rng, n); if (ref.cond1(A) < kmax) return A; }
}

/**
 * Small-integer matrix with a zero in the corner on which "exchange with the first row whose
 * entry is not zero" behaves well: in exact arithmetic every pivot it picks is at least a third of
 * the largest candidate, and no updated entry cancels to exactly zero (which 3-digit rounding
 * could turn into a tiny nonzero pivot).
 */
function randZeroCorner(rng, n) {
  for (let tries = 0; tries < 10000; tries++) {
    const A = Array.from({ length: n }, () => Array.from({ length: n }, () => (rng.next() < 0.3 ? 0 : rng.int(-6, 6))));
    A[0][0] = 0;
    if (ref.cond1(A) > 60) continue;
    const W = A.map((r) => r.slice());
    let good = true;
    for (let k = 0; k < n && good; k++) {
      let q = k;
      while (q < n && W[q][k] === 0) q++;
      if (q === n) { good = false; break; }
      let big = 0; for (let i = k; i < n; i++) big = Math.max(big, Math.abs(W[i][k]));
      if (Math.abs(W[q][k]) < big / 3) { good = false; break; }
      [W[k], W[q]] = [W[q], W[k]];
      for (let i = k + 1; i < n; i++) {
        if (W[i][k] === 0) continue;
        const m = W[i][k] / W[k][k];
        for (let j = k; j < n; j++) {
          W[i][j] -= m * W[k][j];
          if (j > k && Math.abs(W[i][j]) < 1e-9) good = false;
        }
        W[i][k] = 0;
      }
    }
    if (good) return A;
  }
  throw new Error('randZeroCorner: no matrix found');
}

function solveCheck(test, mem, info) {
  return verdict(rowError(info.loaded.A, mem.x, info.loaded.b), TOL, LABEL, '', { percent: true });
}

const systemParams = () => [matrix('A', 'inout'), vector('b', 'inout'), vector('x', 'out')];

// ----------------------------------------------------------------------------- sources

export const SRC = {
  backsolve: `n = len(b)
for i in range(n - 1, -1, -1):
    s = b[i]
    for j in range(i + 1, n):
        s = s - U[i, j] * x[j]
    x[i] = s / U[i, i]
`,
  lowersolve: `n = len(b)
for i in range(n):
    s = b[i]
    for j in range(i):
        s = s - L[i, j] * x[j]
    x[i] = s
`,
  eliminate: `n = len(b)
for k in range(n - 1):
    for i in range(k + 1, n):
        m = A[i, k] / A[k, k]
        for j in range(k + 1, n):
            A[i, j] = A[i, j] - m * A[k, j]
        b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`,
  zsolve: `n = len(b)
for k in range(n - 1):
    q = k
    while A[q, k] == 0:
        q = q + 1
    if q != k:
        for j in range(k, n):
            A[k, j], A[q, j] = A[q, j], A[k, j]
        b[k], b[q] = b[q], b[k]
    for i in range(k + 1, n):
        m = A[i, k] / A[k, k]
        for j in range(k + 1, n):
            A[i, j] = A[i, j] - m * A[k, j]
        b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`,
  gsolve: `n = len(b)
for k in range(n - 1):
    q = k
    for i in range(k + 1, n):
        if abs(A[i, k]) > abs(A[q, k]):
            q = i
    if q != k:
        for j in range(k, n):
            A[k, j], A[q, j] = A[q, j], A[k, j]
        b[k], b[q] = b[q], b[k]
    for i in range(k + 1, n):
        m = A[i, k] / A[k, k]
        for j in range(k + 1, n):
            A[i, j] = A[i, j] - m * A[k, j]
        b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`,
  factor: `n = len(A)
for k in range(n):
    p[k] = k
for k in range(n - 1):
    q = k
    for i in range(k + 1, n):
        if abs(A[i, k]) > abs(A[q, k]):
            q = i
    if q != k:
        for j in range(n):
            A[k, j], A[q, j] = A[q, j], A[k, j]
        p[k], p[q] = p[q], p[k]
    for i in range(k + 1, n):
        A[i, k] = A[i, k] / A[k, k]
        for j in range(k + 1, n):
            A[i, j] = A[i, j] - A[i, k] * A[k, j]
`,
  solve: `n = len(b)
for i in range(n):
    x[i] = b[p[i]]
lowersolve(A, x, w)
backsolve(A, w, x)
`,
  ssolve: `n = len(b)
for i in range(n):
    big = abs(b[i])
    for j in range(n):
        big = max(big, abs(A[i, j]))
    for j in range(n):
        A[i, j] = A[i, j] / big
    b[i] = b[i] / big
gsolve(A, b, x)
`,
};

// The Bureau's sealed stand-ins (job.reference): correct, but plainer and slower than SRC.
export const BUREAU = {
  backsolve: `# Bureau standard routine: tests each entry for zero, sums the known terms, then takes them from b
n = len(b)
for i in range(n - 1, -1, -1):
    s = 0
    for j in range(i + 1, n):
        if U[i, j] != 0:
            s = s + U[i, j] * x[j]
    x[i] = (b[i] - s) / U[i, i]
`,
  lowersolve: `# Bureau standard routine: tests every entry for zero before multiplying
n = len(b)
for i in range(n):
    s = b[i]
    for j in range(i):
        if L[i, j] != 0:
            s = s - L[i, j] * x[j]
    x[i] = s
`,
  eliminate: `# Bureau standard routine: divides by the pivot afresh for every entry
n = len(b)
for k in range(n - 1):
    for i in range(k + 1, n):
        for j in range(k + 1, n):
            A[i, j] = A[i, j] - A[i, k] / A[k, k] * A[k, j]
        b[i] = b[i] - A[i, k] / A[k, k] * b[k]
backsolve(A, b, x)
`,
  zsolve: `# Bureau standard routine: takes the first nonzero pivot and divides by it afresh for every entry
n = len(b)
for k in range(n - 1):
    q = k
    while A[q, k] == 0:
        q = q + 1
    if q != k:
        for j in range(k, n):
            A[k, j], A[q, j] = A[q, j], A[k, j]
        b[k], b[q] = b[q], b[k]
    for i in range(k + 1, n):
        for j in range(k + 1, n):
            A[i, j] = A[i, j] - A[i, k] / A[k, k] * A[k, j]
        b[i] = b[i] - A[i, k] / A[k, k] * b[k]
backsolve(A, b, x)
`,
  gsolve: `# Bureau standard routine: compares sizes by their squares and divides by the pivot afresh for every entry
n = len(b)
for k in range(n - 1):
    q = k
    for i in range(k + 1, n):
        if A[i, k] * A[i, k] > A[q, k] * A[q, k]:
            q = i
    if q != k:
        for j in range(k, n):
            A[k, j], A[q, j] = A[q, j], A[k, j]
        b[k], b[q] = b[q], b[k]
    for i in range(k + 1, n):
        for j in range(k + 1, n):
            A[i, j] = A[i, j] - A[i, k] / A[k, k] * A[k, j]
        b[i] = b[i] - A[i, k] / A[k, k] * b[k]
backsolve(A, b, x)
`,
  factor: `# Bureau standard routine: tests each multiplier for zero before working its row
n = len(A)
for k in range(n):
    p[k] = k
for k in range(n - 1):
    q = k
    for i in range(k + 1, n):
        if abs(A[i, k]) > abs(A[q, k]):
            q = i
    if q != k:
        for j in range(n):
            A[k, j], A[q, j] = A[q, j], A[k, j]
        p[k], p[q] = p[q], p[k]
    for i in range(k + 1, n):
        if A[i, k] != 0:
            A[i, k] = A[i, k] / A[k, k]
            for j in range(k + 1, n):
                A[i, j] = A[i, j] - A[i, k] * A[k, j]
`,
  solve: `# Bureau standard routine: puts b in pivot order, then calls the two triangle routines
n = len(b)
for i in range(n):
    x[i] = b[p[i]]
lowersolve(A, x, w)
backsolve(A, w, x)
`,
  ssolve: `# Bureau standard routine: scales each row by a power of ten, found by counting places, then calls gsolve
n = len(b)
for i in range(n):
    big = abs(b[i])
    for j in range(n):
        big = max(big, abs(A[i, j]))
    f = 1
    while f < big:
        f = f * 10
    while f > 10 * big:
        f = f / 10
    for j in range(n):
        A[i, j] = A[i, j] / f
    b[i] = b[i] / f
gsolve(A, b, x)
`,
};

// ----------------------------------------------------------------------------- 1.1 TRIANGLE

export const triangle = {
  id: 'triangle', chapter: 1, order: 1, title: 'TRIANGLE',
  brief: card({
    ret: `Solve U&middot;x = b for <code>x</code>, where U is upper triangular.`,
    given: `<code>U</code>, an upper triangular matrix of <code>n</code> rows: only the entries on
and above the diagonal are stored, and no diagonal entry U[i, i] is zero. <code>b</code>, a vector
of <code>n</code> numbers. n &le; 8, and every number is zero or between 10<sup>&minus;8</sup> and
10<sup>6</sup> in size. ${OLD_X}`,
    accept: BALANCE.replace(/A\[/g, 'U['),
    acceptPlain: balancePlain('U'),
    note: `Once accepted, this routine is filed in the library as <code>backsolve(U, b, x)</code>.
When a later job passes it a full matrix, <code>backsolve</code> reads only the entries on and
above the diagonal.`,
    from: 'Bridge Office, Structures Section',
    body: `<p>Our clerks have already reduced this week's equations to triangular form: the last
equation has one unknown, the one above it two, and so on up. Please finish the job.</p>`,
    acceptedNote: `Later jobs can call this as <code>backsolve(U, b, x)</code>.`,
  }),
  hints: [
    `<p>Look at the deck <em>two rows</em>: U = [[2, 3], [0, 4]] and b = [8, 8]. Its second
equation is 4&middot;x[1] = 8. That equation has only one unknown, so x[1] = 8 / 4 = 2.</p>`,
    `<p>With x[1] known, the first equation, 2&middot;x[0] + 3&middot;x[1] = 8, has one unknown
left: x[0] = (8 &minus; 3&middot;2) / 2 = 1. This works for any n: the last equation gives
x[n &minus; 1], and each equation above it then has one new unknown.</p>`,
    `<p>Work from row n &minus; 1 up to row 0 (<code>for i in range(n - 1, -1, -1):</code>). At
row i, start with s = b[i], subtract U[i, j]&middot;x[j] for each j from i + 1 to n &minus; 1, then
set x[i] = s / U[i, i]. Set the running total before adding to it: on <em>old numbers in x</em>, x
starts as 5, 5, 5.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'downto', manual: 'control',
        html: `<code>range(start, stop, step)</code> counts from <code>start</code> in steps of
<code>step</code> and stops before <code>stop</code>, so <code>range(n - 1, -1, -1)</code> counts
down from n &minus; 1 to 0. An empty range (<code>range(4, 3)</code>) runs zero times. Index
expressions such as <code>x[i + 1]</code> are allowed.`,
        code: `c = 0\nfor i in range(len(b) - 1, -1, -1):     # n - 1, n - 2, …, 0\n    for j in range(i + 1, len(b)):        # runs zero times when i = n - 1\n        c = c + U[i, j]` },
    ],
    tips: [
      { id: 'old-x', on: 'run', deck: 'old numbers in x', passed: false,
        html: `On this deck <code>x</code> starts as 5, 5, 5. If your routine reads an entry of
<code>x</code> before setting it, those numbers get into the answer. Set x[i] (or a separate running
total) before adding to it.` },
      { id: 'below-diagonal', on: 'fault', kind: 'index',
        html: `Only the entries on and above the diagonal of <code>U</code> exist: U[i, j] with
j &ge; i. Every index runs from 0 to n &minus; 1.` },
    ],
  },
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{ name: 'backsolve', params: [matrix('U', 'in', ['n', 'n'], { mask: 'upper' }), vector('b', 'in'), vector('x', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'two rows', dims: { n: 2 }, inputs: { U: [[2, 3], [0, 4]], b: [8, 8] } },
      { name: 'three rows', dims: { n: 3 }, inputs: { U: [[1, 2, 3], [0, 4, 5], [0, 0, 6]], b: [14, 23, 18] } },
      { name: 'old numbers in x', dims: { n: 3 }, inputs: { U: [[2, 1, -1], [0, 3, 2], [0, 0, 4]], b: [1, 12, 12], x: [5, 5, 5] } },
      { name: 'one row', dims: { n: 1 }, inputs: { U: [[5]], b: [2] } },
      // entries from 0.0005 to 4000
      { name: 'small and large entries', dims: { n: 3 }, inputs: { U: [[0.002, 1, 3], [0, 0.0005, 2], [0, 0, 4000]], b: [4.5, 2.5, 8000] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(3, 7);
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: { U: randUpper(rng, n), b: randVec(rng, n) } });
    }
    return decks;
  },
  check(test, mem, info) { return verdict(rowError(upperOf(info.loaded.U), mem.x, info.loaded.b), TOL, LABEL, '', { percent: true }); },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 272, size: 6, error: 0.06 },
  reference: { backsolve: BUREAU.backsolve },
  solutions: {
    intended: { sources: { backsolve: SRC.backsolve }, expect: 'pass' },
    'top down': {
      sources: { backsolve: `n = len(b)\nfor i in range(n):\n    s = b[i]\n    for j in range(i + 1, n):\n        s = s - U[i, j] * x[j]\n    x[i] = s / U[i, i]\n` },
      expect: 'fail', failsOn: 'two rows',
    },
    'by columns': {
      sources: { backsolve: `n = len(b)\nfor i in range(n):\n    x[i] = b[i]\nfor j in range(n - 1, -1, -1):\n    x[j] = x[j] / U[j, j]\n    for i in range(j):\n        x[i] = x[i] - U[i, j] * x[j]\n` },
      expect: 'pass',
    },
    'divides by at least 1': {
      sources: { backsolve: SRC.backsolve.replace('x[i] = s / U[i, i]', 'x[i] = s / (sign(U[i, i]) * max(1, abs(U[i, i])))') },
      expect: 'fail', failsOn: 'small and large entries',
    },
    'by columns, trusting a blank sheet': {
      sources: { backsolve: `n = len(b)\nfor j in range(n - 1, -1, -1):\n    x[j] = (b[j] - x[j]) / U[j, j]\n    for i in range(j):\n        x[i] = x[i] + U[i, j] * x[j]\n` },
      expect: 'fail', failsOn: 'old numbers in x',
    },
  },
};

// ----------------------------------------------------------------------------- 1.2 LOWER

export const lower = {
  id: 'lower', chapter: 1, order: 2, title: 'LOWER',
  brief: card({
    ret: `Solve L&middot;x = b for <code>x</code>, where L is lower triangular and every diagonal entry
of L counts as 1.`,
    given: `<code>L</code>, a lower triangular matrix of <code>n</code> rows. The entries below the
diagonal are coefficients. Each diagonal coefficient is 1, whatever number is stored at L[i, i].
<code>b</code>, a vector of <code>n</code> numbers. n &le; 8, and every number is zero or between
10<sup>&minus;8</sup> and 10<sup>6</sup> in size. ${OLD_X}`,
    accept: `${BALANCE.replace(/A\[/g, 'L[')}, with every L[i,i] taken as 1`,
    acceptPlain: `${balancePlain('L')} Every diagonal coefficient counts as 1.`,
    note: `Once accepted, this routine is filed in the library as <code>lowersolve(L, b, x)</code>.
When a later job passes it a full matrix, <code>lowersolve</code> reads only the entries strictly
below the diagonal.`,
    from: 'Bridge Office, Structures Section',
    body: `<p>A second batch, triangular the other way up: the first equation has one unknown. To
save card space the clerks did not write the diagonal, because every diagonal coefficient is
exactly 1. The diagonal places of the matrix hold numbers from another calculation.</p>`,
    acceptedNote: `Later jobs can call this as <code>lowersolve(L, b, x)</code>.`,
  }),
  hints: [
    `<p>On the deck <em>two rows</em>, the numbers stored at L[0, 0] and L[1, 1] are 0. A routine
that divides by L[i, i] stops there with <em>division by zero</em>.</p>`,
    `<p>The card says each diagonal coefficient is 1, whatever number is stored at L[i, i]. So
equation i reads L[i, 0]&middot;x[0] + &hellip; + L[i, i&minus;1]&middot;x[i&minus;1] + x[i] = b[i],
and there is nothing to divide by. Do not read L[i, i] at all.</p>`,
    `<p>Solve from the top down, the reverse of TRIANGLE: x[0] first, then x[1], and so on. For
i from 0 to n &minus; 1, start with s = b[i], subtract L[i, j]&middot;x[j] for each j from 0 to
i &minus; 1, and set x[i] = s.</p>`,
  ],
  notes: {
    tips: [
      { id: 'old-x', on: 'run', deck: 'old numbers in x', passed: false,
        html: `On this deck <code>x</code> starts as 4, 4, 4. If your routine reads an entry of
<code>x</code> before setting it, those numbers get into the answer. Set x[i] (or a separate running
total) before adding to it.` },
    ],
  },
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{ name: 'lowersolve', params: [matrix('L', 'in', ['n', 'n'], { mask: 'lower' }), vector('b', 'in'), vector('x', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'two rows', dims: { n: 2 }, inputs: { L: [[0, 0], [3, 0]], b: [2, 7] } },
      { name: 'numbers on the diagonal', dims: { n: 3 }, inputs: { L: [[4, 0, 0], [2, 5, 0], [1, 3, 6]], b: [1, 4, 10] } },
      { name: 'old numbers in x', dims: { n: 3 }, inputs: { L: [[7, 0, 0], [1, 8, 0], [2, -1, 9]], b: [1, 3, 3], x: [4, 4, 4] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(3, 7);
      const L = randMat(rng, n, -2, 2);
      for (let i = 0; i < n; i++) { for (let j = i + 1; j < n; j++) L[i][j] = 0; L[i][i] = r3(rng.uniform(-9.99, 9.99)); }
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: { L, b: randVec(rng, n) } });
    }
    return decks;
  },
  check(test, mem, info) { return verdict(rowError(unitLowerOf(info.loaded.L), mem.x, info.loaded.b), TOL, LABEL, '', { percent: true }); },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 112, size: 6, error: 0.098 },
  reference: { lowersolve: BUREAU.lowersolve },
  solutions: {
    intended: { sources: { lowersolve: SRC.lowersolve }, expect: 'pass' },
    'divides by the diagonal': {
      sources: { lowersolve: `n = len(b)\nfor i in range(n):\n    s = b[i]\n    for j in range(i):\n        s = s - L[i, j] * x[j]\n    x[i] = s / L[i, i]\n` },
      expect: 'fail', failsOn: 'two rows',
    },
    'by columns': {
      sources: { lowersolve: `n = len(b)\nfor i in range(n):\n    x[i] = b[i]\nfor j in range(n):\n    for i in range(j + 1, n):\n        x[i] = x[i] - L[i, j] * x[j]\n` },
      expect: 'pass',
    },
    'by columns, trusting a blank sheet': {
      sources: { lowersolve: `n = len(b)\nfor j in range(n):\n    x[j] = b[j] - x[j]\n    for i in range(j + 1, n):\n        x[i] = x[i] + L[i, j] * x[j]\n` },
      expect: 'fail', failsOn: 'old numbers in x',
    },
  },
};

// ----------------------------------------------------------------------------- 1.3 ELIMINATE

export const eliminate = {
  id: 'eliminate', chapter: 1, order: 3, title: 'ELIMINATE',
  brief: card({
    ret: `Solve A&middot;x = b for <code>x</code>.`,
    given: `<code>A</code>, an <code>n</code> by <code>n</code> matrix (n &le; 8) in which each
diagonal entry is larger in size than all the other entries of its row put together: |A[i, i]| &gt;
the sum of |A[i, j]| over j &ne; i. <code>b</code>, a vector of <code>n</code> numbers. No number is
larger than 100 in size. You may change <code>A</code> and <code>b</code>. ${OLD_X}`,
    accept: BALANCE,
    acceptPlain: `${balancePlain('A')} A and b are the ones sent, before your routine changed them.`,
    note: `You may call <code>backsolve(U, b, x)</code>. Once accepted, this routine is filed in the
library as <code>eliminate(A, b, x)</code>.`,
    from: 'Electricity Board, network section',
    body: `<p>Mesh equations for a distribution network. Every unknown may appear in every
equation, but in each equation the coefficient of its own unknown is larger than all the others put
together. You may write over A and b; we have copies.</p>`,
  }),
  hints: [
    `<p><code>backsolve</code> solves a system whose matrix is upper triangular (zero below the
diagonal). The job is to turn A&middot;x = b into such a system with the same solution, and then
call <code>backsolve</code>.</p>`,
    `<p>Subtracting a multiple of one equation from another does not change the solution. On
<em>two equations</em> (2&middot;x[0] + x[1] = 3 and x[0] + 3&middot;x[1] = 4), subtract 1/2 times
the first equation from the second. The second becomes 2.5&middot;x[1] = 2.5, with no x[0]. Make
the same subtraction in b: b[1] becomes 4 &minus; 1.5 = 2.5.</p>`,
    `<p>For k from 0 to n &minus; 2, and for each row i below row k: compute the multiplier
m = A[i, k] / A[k, k] (how many times to subtract row k), subtract m times row k from row i in
columns k + 1 to n &minus; 1, and subtract m&middot;b[k] from b[i]. Then call <code>backsolve(A, b, x)</code>.
It reads only the entries on and above the diagonal, so the numbers left below the diagonal do not
matter.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'calls', manual: 'calls',
        html: `Call a library routine as a statement on its own line. Arrays are passed by reference:
<code>backsolve</code> works on your <code>A</code> and <code>b</code> directly, at no extra cost.
You may change <code>A</code> and <code>b</code> here (they are <code>inout</code>).`,
        code: `backsolve(A, b, x)` },
    ],
  },
  precision: P, features: [], library: ['backsolve'], dims: ['n'],
  routines: [{ name: 'eliminate', params: systemParams(), starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'two equations', dims: { n: 2 }, inputs: { A: [[2, 1], [1, 3]], b: [3, 4] } },
      { name: 'three equations', dims: { n: 3 }, inputs: { A: [[4, 1, 2], [1, 5, 1], [2, 1, 6]], b: [12, 14, 22] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(3, 6);
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: { A: randDominant(rng, n), b: randVec(rng, n) } });
    }
    return decks;
  },
  check: solveCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 568, size: 8, error: 0.099 },
  reference: { eliminate: BUREAU.eliminate },
  solutions: {
    intended: { sources: { eliminate: SRC.eliminate }, expect: 'pass' },
    'forgets b': {
      sources: { eliminate: SRC.eliminate.replace('        b[i] = b[i] - m * b[k]\n', '') },
      expect: 'fail', failsOn: 'two equations',
    },
    'clears above as well': {
      sources: { eliminate: `n = len(b)\nfor k in range(n):\n    for i in range(n):\n        if i != k:\n            m = A[i, k] / A[k, k]\n            for j in range(k + 1, n):\n                A[i, j] = A[i, j] - m * A[k, j]\n            b[i] = b[i] - m * b[k]\nfor i in range(n):\n    x[i] = b[i] / A[i, i]\n` },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 1.4 ZERO

export const zero = {
  id: 'zero', chapter: 1, order: 4, title: 'ZERO',
  brief: card({
    ret: `Solve A&middot;x = b for <code>x</code>.`,
    given: `<code>A</code>, an <code>n</code> by <code>n</code> matrix (n &le; 6) of whole numbers no
larger than 30 in size, some of them 0; the system has exactly one solution. <code>b</code>, a
vector of <code>n</code> numbers no larger than 100 in size. You may change <code>A</code> and
<code>b</code>. The Office has checked that, during elimination, every entry of A is either
exactly 0 or not close to 0: rounding never leaves a tiny number where a 0 should be. ${OLD_X}`,
    accept: BALANCE,
    acceptPlain: `${balancePlain('A')} A and b are the ones sent, before your routine changed them.`,
    note: `You may call <code>backsolve(U, b, x)</code>. Once accepted, this routine is filed in the
library as <code>zsolve(A, b, x)</code>.`,
    from: 'Census Office, tabulation',
    body: `<p>Equations from the tabulating section. Not every unknown appears in every equation,
and the equations are in no particular order. Each system has exactly one solution.</p>`,
  }),
  hints: [
    `<p>On the deck <em>zero in the corner</em> (A = [[0, 1], [1, 1]]), the first step divides by
A[0, 0], which is 0, so the machine stops with <em>division by zero</em>. The number you divide by
at step k, A[k, k], is called the pivot. Row 1 (the second row) has a nonzero entry, 1, in
column 0.</p>`,
    `<p>You may swap two rows of A, together with the matching two entries of b, at any point.
This does not change the solution. So when the pivot A[k, k] is zero, you can swap row k with a
lower row that has a nonzero entry in column k.</p>`,
    `<p>At each step k, before eliminating: if A[k, k] is 0, look down column k for the first row
q below k with A[q, k] not 0. Swap rows k and q of A (columns k to n &minus; 1 are enough) and swap
b[k] with b[q]. This can be needed at any step, not only the first. On <em>zero appears later</em>
(A = [[1, 2, 3], [2, 4, 1], [1, 1, 1]]), A[1, 1] becomes 0 after the first step.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'if-while-swap', manual: 'control',
        html: `<code>if</code> and <code>while</code> take a condition, then a colon and an indented
block, as <code>for</code> does. <code>else:</code> takes only a block, and <code>elif</code> means
"else if". Comparisons are <code>== != &lt; &lt;= &gt; &gt;=</code>. <code>a, b = b, a</code>
exchanges two entries and costs nothing.`,
        code: `while b[0] > 1.0:          # halve b[0] until it is 1 or less\n    b[0] = b[0] / 2\nif b[0] != b[1]:\n    b[0], b[1] = b[1], b[0]` },
    ],
  },
  precision: P, features: [], library: ['backsolve'], dims: ['n'],
  routines: [{ name: 'zsolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'zero in the corner', dims: { n: 2 }, inputs: { A: [[0, 1], [1, 1]], b: [2, 3] } },
      { name: 'zero appears later', dims: { n: 3 }, inputs: { A: [[1, 2, 3], [2, 4, 1], [1, 1, 1]], b: [6, 7, 3] } },
      { name: 'two zeros in column 0', dims: { n: 3 }, inputs: { A: [[0, 2, 1], [0, 1, 3], [2, 1, 1]], b: [3, 4, 4] } },
    ];
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(3, 6);
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: { A: randZeroCorner(rng, n), b: randVec(rng, n, -9, 9).map((v) => Math.round(v) || 0) } });
    }
    for (let k = 1; k <= 2; k++) {
      const n = rng.int(3, 6);
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: { A: randDominant(rng, n, true), b: randVec(rng, n) } });
    }
    return decks;
  },
  check: solveCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 975, size: 15, error: 0.172 },
  reference: { zsolve: BUREAU.zsolve },
  solutions: {
    intended: { sources: { zsolve: SRC.zsolve }, expect: 'pass' },
    naive: { sources: { zsolve: SRC.eliminate }, expect: 'fail', failsOn: 'zero in the corner' },
    'only the first column': {
      sources: { zsolve: SRC.eliminate.replace('for k in range(n - 1):\n', 'if A[0, 0] == 0:\n    q = 1\n    while A[q, 0] == 0:\n        q = q + 1\n    for j in range(n):\n        A[0, j], A[q, j] = A[q, j], A[0, j]\n    b[0], b[q] = b[q], b[0]\nfor k in range(n - 1):\n') },
      expect: 'fail', failsOn: 'zero appears later',
    },
    'next row only': {
      sources: { zsolve: SRC.zsolve.replace('    while A[q, k] == 0:\n        q = q + 1\n', '    if A[k, k] == 0:\n        q = k + 1\n') },
      expect: 'fail', failsOn: 'two zeros in column 0',
    },
    'largest in the column': { sources: { zsolve: SRC.gsolve }, expect: 'pass' },
  },
};

// ----------------------------------------------------------------------------- 1.5 SMALL PIVOT

export const smallPivot = {
  id: 'small-pivot', chapter: 1, order: 5, title: 'SMALL PIVOT',
  brief: card({
    ret: `Solve A&middot;x = b for <code>x</code>.`,
    given: `<code>A</code>, an <code>n</code> by <code>n</code> matrix (n &le; 8), and
<code>b</code>, a vector of <code>n</code> numbers. Each system has exactly one solution, and small
changes to A or b change the solution only a little. The rows of A are on similar scales: no row's
largest entry is more than 10 times another row's. Every number is zero or between
10<sup>&minus;16</sup> and 10<sup>6</sup> in size. You may change <code>A</code> and
<code>b</code>. ${OLD_X}`,
    accept: BALANCE,
    acceptPlain: `${balancePlain('A')} A and b are the ones sent, before your routine changed them.`,
    note: `You may call <code>backsolve(U, b, x)</code>. Once accepted, this routine is filed in the
library as <code>gsolve(A, b, x)</code>.`,
    from: 'Statistical Office',
    body: `<p>General equations from several departments, with any coefficients at all. Because
small changes to A or b change the solution only a little, an accurate method can get all 3 digits
right.</p>`,
  }),
  hints: [
    `<p>Load <em>tiny corner</em> (A = [[0.0001, 1], [1, 1]] and b = [1, 2]; the exact solution is
close to x = [1, 1]) and STEP through it. The pivot A[0, 0] is 0.0001, so the multiplier for row 1
is 1 / 0.0001 = 10000. A[1, 1] becomes 1 &minus; 10000 = &minus;9999, stored as &minus;10000, and
b[1] becomes 2 &minus; 10000 = &minus;9998, also stored as &minus;10000. The 1 and the 2 of the
original row 1 are lost, and the result is x = [0, 1].</p>`,
    `<p>A pivot that is small next to the entries below it gives a large multiplier. Subtracting a
large multiple of row k from a lower row rounds away that row's own entries, so the computed x
solves a different system. A fixed threshold such as "swap when |A[k, k]| &lt; 0.01" does not fix
this: on <em>tiny everywhere</em> every entry is 0.001 or less, so the threshold calls every pivot
small, and on <em>large everywhere</em> every entry is 10 or more, so it calls every pivot large.
What matters is the size of A[k, k] compared with the entries below it
in column k.</p>`,
    `<p>At each step k, look down column k from row k to row n &minus; 1, find the row q with the
largest |A[q, k]|, and swap rows k and q (in A and in b) before eliminating. Then no multiplier is
larger than 1 in size.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'abs-max-min', manual: 'builtins',
        html: `<code>abs(x)</code> is the size of <code>x</code>, and costs nothing.
<code>max(a, b)</code> and <code>min(a, b)</code> cost 1 cycle for reals.`,
        code: `big = 0\nfor i in range(len(b)):\n    big = max(big, abs(b[i]))    # the largest |b[i]|` },
    ],
  },
  precision: P, features: [], library: ['backsolve'], dims: ['n'],
  routines: [{ name: 'gsolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'tiny corner', dims: { n: 2 }, inputs: { A: [[0.0001, 1], [1, 1]], b: [1, 2] } },
      { name: 'tiny on the way', dims: { n: 3 }, inputs: { A: [[1, 1, 1], [1, 1.01, 2], [1, 2, 3]], b: [-3, 9, 3] } },
      { name: 'tiny everywhere', dims: { n: 2 }, inputs: { A: [[1e-7, 0.001], [0.001, 0.001]], b: [0.001, 0.002] } },
      { name: 'large everywhere', dims: { n: 2 }, inputs: { A: [[10, 100000], [100000, 100000]], b: [100000, 200000] } },
      // off-diagonal entries of 1e-16, 3e-14 and 1e-11
      { name: 'tiny off the diagonal', dims: { n: 3 }, inputs: { A: [[2, 1e-16, 1], [3e-14, 3, -1e-11], [1, 0, 4]], b: [4, -3e-16, 1e-15] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(3, 7);
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: { A: randGeneral(rng, n), b: randVec(rng, n) } });
    }
    return decks;
  },
  check: solveCheck,
  limits: { cyclesPerTest: 3e4 },
  par: { cycles: 1410, size: 16, error: 0.16 },
  reference: { gsolve: BUREAU.gsolve },
  solutions: {
    intended: { sources: { gsolve: SRC.gsolve }, expect: 'pass' },
    naive: { sources: { gsolve: SRC.zsolve }, expect: 'fail', failsOn: 'tiny corner' },
    'exchange below a threshold': {
      sources: { gsolve: SRC.zsolve.replace('    while A[q, k] == 0:\n', '    while abs(A[q, k]) < 0.01:\n') },
      expect: 'fail', failsOn: 'tiny everywhere',
    },
    'exchange when below 2': {
      sources: { gsolve: SRC.gsolve.replace('    q = k\n    for i in range(k + 1, n):\n        if abs(A[i, k]) > abs(A[q, k]):\n            q = i\n',
        '    q = k\n    if abs(A[k, k]) < 2:\n        for i in range(k + 1, n):\n            if abs(A[i, k]) > abs(A[q, k]):\n                q = i\n') },
      expect: 'fail', failsOn: 'large everywhere',
    },
    'swaps whole rows': { sources: { gsolve: SRC.gsolve.replace('for j in range(k, n):', 'for j in range(n):') }, expect: 'pass' },
  },
};

// ----------------------------------------------------------------------------- 1.6 STANDING ORDER

const RHS = 8;
const WEEK = 1800; // cycles per deck: factor once and solve RHS times

export const standingOrder = {
  id: 'standing-order', chapter: 1, order: 6, title: 'STANDING ORDER',
  brief: card({
    ret: `Solve A&middot;x = b for <code>x</code>, for ${RHS} vectors <code>b</code> and the same matrix A,
with two routines: <code>factor</code> runs once on A, then <code>solve</code> runs once for each b.`,
    budget: `Each deck (<code>factor</code> once, then <code>solve</code> ${RHS} times) must take at
most ${WEEK.toLocaleString('en-GB')} cycles.`,
    given: `<code>A</code>, an <code>n</code> by <code>n</code> matrix (n &le; 7) of the same kind as
in SMALL PIVOT, then ${RHS} vectors <code>b</code>, one at a time. <code>factor</code> runs once, on
A. It may change A, and it fills <code>p</code>, a vector of <code>n</code> whole numbers that are all 0
when <code>factor</code> starts. <code>solve</code> then runs ${RHS} times, once for each
b. It may read A and p but not change them, and it may use <code>w</code>, a vector of
<code>n</code> numbers, as scratch space. There are no other arrays. Write every entry of
<code>x</code>.`,
    accept: `for every <code>b</code>, ${BALANCE}; and the deck takes at most ${WEEK.toLocaleString('en-GB')} cycles.`,
    acceptPlain: `For every b, each equation of A&middot;x = b (with the A that was sent) may be off by at
most 3 % of the sum of the sizes of its terms.`,
    note: `You may call <code>backsolve(U, b, x)</code> and <code>lowersolve(L, b, x)</code>. Once
accepted, these routines are filed in the library as <code>factor(A, p)</code> and
<code>solve(A, p, b, x, w)</code>.`,
    from: 'Gas Board, distribution',
    body: `<p>A standing order. The pipe network does not change from week to week, but the demands
on it do. Each week we send one matrix A and then ${RHS} vectors of demands b, one after another,
and we want the pressures x for each.</p>
<p>The Board pays for ${WEEK.toLocaleString('en-GB')} cycles of machine time a week, ${RHS}
solutions included.</p>`,
  }),
  hints: [
    `<p>On <em>random, n = 7</em>, running elimination again for every b costs far more than
${WEEK.toLocaleString('en-GB')} cycles. Elimination does the same subtractions on A whatever b is:
only b's share of the work changes. So <code>factor</code> can do A's share once, and
<code>solve</code> needs to do only b's share for each b.</p>`,
    `<p><code>solve</code> needs two things from <code>factor</code>: every multiplier, and the list
of row exchanges. Elimination makes one multiplier for each entry below the diagonal, and sets that
entry to zero. Those zeros are never read again, so <code>factor</code> can store each multiplier
in the entry it just zeroed.</p>`,
    `<p>In <code>factor</code>: start with p[k] = k, and whenever you swap rows k and q, swap whole
rows of A (stored multipliers included) and swap p[k] with p[q]. Store each multiplier
m = A[i, k] / A[k, k] in A[i, k]. A then holds a unit lower triangle L below the diagonal (with 1s on
the diagonal, not stored) and the triangle U on and above it. The product L&middot;U equals the
rows of the original A in the order p lists them. In <code>solve</code>: put b in that order
(b[p[0]], &hellip;, b[p[n &minus; 1]]), solve with L using <code>lowersolve</code>, and then solve with U
using <code>backsolve</code>.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'int-scratch', manual: 'arrays', routine: 'solve',
        html: `This job has two routines, each in its own tab. <code>p</code> holds whole numbers,
so it can record row exchanges. An entry of <code>p</code> can be used as an index.
<code>w</code> is scratch space you may use freely.`,
        code: `for i in range(len(b)):         # in solve\n    w[i] = b[p[i]]         # w gets b's entries in the order p lists them` },
    ],
    tips: [
      { id: 'cycle-limit', on: 'fault', kind: 'cycle-cap',
        html: `This deck stopped at its limit of ${WEEK.toLocaleString('en-GB')} cycles. Do the work
on A once, in <code>factor</code>. <code>solve</code> runs ${RHS} times, so it should do only the
work that depends on b.` },
    ],
  },
  precision: P, features: [], library: ['backsolve', 'lowersolve'], dims: ['n'],
  routines: [
    { name: 'factor', params: [matrix('A', 'inout'), vector('p', 'out', ['n'], 'int')], starter: '' },
    { name: 'solve', params: [matrix('A', 'in'), vector('p', 'in', ['n'], 'int'), vector('b', 'in'), vector('x', 'out'), vector('w', 'scratch')], starter: '' },
  ],
  tests(rng) {
    const rhsFor = (n) => Array.from({ length: RHS }, () => randVec(rng, n));
    const decks = [
      { name: 'zero pivot at k = 1', dims: { n: 3 }, inputs: { A: [[4, 2, 3], [2, 1, 1], [1, 3, 4]] },
        rhs: [[9, 4, 8], [1, 0, 0], [0, 1, 0], [0, 0, 1], [4, 2, 1], [3, 1, 4], [-1, 2, -3], [7.5, 0.5, 2]] },
      { name: 'tiny corner', dims: { n: 2 }, inputs: { A: [[0.0001, 1], [1, 1]] }, rhs: rhsFor(2) },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k === 1 ? 7 : rng.int(4, 7);
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: { A: randGeneral(rng, n) }, rhs: rhsFor(n) });
    }
    return decks;
  },
  *driver(ctx, test) {
    yield* ctx.call('factor');
    const xs = [];
    for (const b of test.rhs) {
      ctx.load('b', b);
      yield* ctx.call('solve');
      xs.push(ctx.read('x'));
    }
    return xs;
  },
  check(test, mem, info) {
    if (!info.result) return { ok: false, message: 'the routines did not finish' };
    let worst = 0;
    info.result.forEach((x, k) => { worst = Math.max(worst, rowError(info.loaded.A, x, test.rhs[k].map(r3))); });
    return verdict(worst, TOL, LABEL, '', { percent: true });
  },
  limits: { cyclesPerTest: WEEK },
  par: { cycles: 3116, size: 21, error: 0.237 },
  reference: { factor: BUREAU.factor, solve: BUREAU.solve },
  solutions: {
    intended: { sources: { factor: SRC.factor, solve: SRC.solve }, expect: 'pass' },
    'keeps only the triangle': {
      sources: {
        factor: SRC.factor.replace('        A[i, k] = A[i, k] / A[k, k]\n        for j in range(k + 1, n):\n            A[i, j] = A[i, j] - A[i, k] * A[k, j]\n',
          '        m = A[i, k] / A[k, k]\n        A[i, k] = 0\n        for j in range(k + 1, n):\n            A[i, j] = A[i, j] - m * A[k, j]\n'),
        solve: `n = len(b)\nfor i in range(n):\n    w[i] = b[p[i]]\nbacksolve(A, w, x)\n`,
      },
      expect: 'fail', failsOn: 'zero pivot at k = 1',
    },
    'eliminates afresh every time': {
      sources: { factor: '', solve: unrolledResolve(7) },
      expect: 'fail', failsOn: 'random, n = 7',
    },
    'exchanges only the working columns': {
      sources: { factor: SRC.factor.replace('        for j in range(n):\n            A[k, j], A[q, j]', '        for j in range(k, n):\n            A[k, j], A[q, j]'), solve: SRC.solve },
      expect: 'fail', failsOn: 'zero pivot at k = 1',
    },
  },
};

// ----------------------------------------------------------------------------- 1.7 ★ SCALE

function randScaledRows(rng, n) {
  const A = randGeneral(rng, n, 30);
  return A.map((row) => { const s = 10 ** rng.int(-3, 4) * rng.choice([1, 2, 5]); return row.map((v) => r3(v * s)); });
}

export const scale = {
  id: 'scale', chapter: 1, order: 7, title: 'SCALE', optional: true,
  brief: card({
    ret: `Solve A&middot;x = b for <code>x</code>.`,
    given: `<code>A</code>, an <code>n</code> by <code>n</code> matrix (n &le; 6), and
<code>b</code>, a vector of <code>n</code> numbers. Each equation (row) may be written in its own
units, so one row's entries can be 10,000 times larger than another's. If each row were divided
by its largest entry, the system would be like those in SMALL PIVOT. Every number is zero or
between 10<sup>&minus;8</sup> and 10<sup>7</sup> in size. You may change <code>A</code> and
<code>b</code>. ${OLD_X}`,
    accept: BALANCE,
    acceptPlain: `${balancePlain('A')} A and b are the ones sent, before your routine changed them.`,
    note: `You may call <code>backsolve(U, b, x)</code> and <code>gsolve(A, b, x)</code>. Once
accepted, this routine is filed in the library as <code>ssolve(A, b, x)</code>.`,
    from: 'Ministry of Works, combined estimates',
    body: `<p>Equations assembled from several departments, each of which kept its own equation in
its own units: tons, pounds sterling, thousandths of an inch. Each department will check its own
equation.</p>`,
  }),
  hints: [
    `<p>Load <em>different units</em> (A = [[2, 20000], [1, 1]] and b = [20000, 2]) and STEP
through it. The largest entry in column 0 is the 2 in row 0, so the method from SMALL PIVOT uses
row 0 to eliminate. Measured against its own row, though, that 2 is tiny: the largest entry of
row 0 is 20000. The 1 in row 1 is the largest entry of its row.</p>`,
    `<p>Multiplying an equation by 10,000 does not change the solution, but it makes every entry in
that row look large. Choosing the largest entry in the column works only when the rows are on
similar scales, as they were in SMALL PIVOT.</p>`,
    `<p>Either put the rows on similar scales first: divide each row i of A, and b[i], by the
largest |A[i, j]| in that row, then call <code>gsolve</code>. Or keep the rows as they are, and at
each step choose the pivot whose size is largest relative to the largest entry in its own
row.</p>`,
  ],
  precision: P, features: [], library: ['backsolve', 'gsolve'], dims: ['n'],
  routines: [{ name: 'ssolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'sensible units', dims: { n: 2 }, inputs: { A: [[1, 2], [3, 1]], b: [5, 5] } },
      { name: 'different units', dims: { n: 2 }, inputs: { A: [[2, 20000], [1, 1]], b: [20000, 2] } },
      { name: 'different units, swapped', dims: { n: 2 }, inputs: { A: [[1, 1], [2, 20000]], b: [2, 20000] } },
      { name: 'a zero in b', dims: { n: 2 }, inputs: { A: [[3, 1], [1, 2]], b: [0, 5] } },
      { name: 'tiny row, zero in b', dims: { n: 2 }, inputs: { A: [[2, 20000], [0.00001, 0.00001]], b: [20000, 0] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(3, 6);
      const A = randScaledRows(rng, n);
      const b = A.map((row) => r3(row.reduce((s, v) => s + Math.abs(v), 0) * rng.uniform(-1, 1)));
      if (k % 2) b[rng.int(0, n - 1)] = 0;
      decks.push({ name: randomName(decks, `n = ${n}`), dims: { n }, inputs: { A, b } });
    }
    return decks;
  },
  check: solveCheck,
  limits: { cyclesPerTest: 3e4 },
  par: { cycles: 1271, size: 9, error: 0.096 },
  reference: { ssolve: BUREAU.ssolve },
  solutions: {
    intended: { sources: { ssolve: SRC.ssolve }, expect: 'pass' },
    naive: { sources: { ssolve: 'gsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'different units' },
    'turn the card over': {
      // reverse the order of the equations, then eliminate without exchanges
      sources: { ssolve: `n = len(b)\ni = 0\nj = n - 1\nwhile i < j:\n    for c in range(n):\n        A[i, c], A[j, c] = A[j, c], A[i, c]\n    b[i], b[j] = b[j], b[i]\n    i = i + 1\n    j = j - 1\n` + SRC.eliminate.replace('n = len(b)\n', '') },
      expect: 'fail', failsOn: 'different units, swapped',
    },
    'scale by the right-hand side': {
      sources: { ssolve: `n = len(b)\nfor i in range(n):\n    d = abs(b[i])\n    for j in range(n):\n        A[i, j] = A[i, j] / d\n    b[i] = b[i] / d\ngsolve(A, b, x)\n` },
      expect: 'fail', failsOn: 'a zero in b',
    },
    'scale by the right-hand side, guarded': {
      sources: { ssolve: `n = len(b)\nfor i in range(n):\n    d = abs(b[i])\n    if d == 0:\n        d = 1\n    for j in range(n):\n        A[i, j] = A[i, j] / d\n    b[i] = b[i] / d\ngsolve(A, b, x)\n` },
      expect: 'fail', failsOn: 'tiny row, zero in b',
    },
    'pivot relative to its row': {
      sources: { ssolve: `n = len(b)\nfor k in range(n - 1):\n    q = k\n    best = 0\n    for i in range(k, n):\n        big = 0\n        for j in range(k, n):\n            big = max(big, abs(A[i, j]))\n        r = abs(A[i, k]) / big\n        if r > best:\n            best = r\n            q = i\n    for j in range(k, n):\n        A[k, j], A[q, j] = A[q, j], A[k, j]\n    b[k], b[q] = b[q], b[k]\n    for i in range(k + 1, n):\n        m = A[i, k] / A[k, k]\n        for j in range(k + 1, n):\n            A[i, j] = A[i, j] - m * A[k, j]\n        b[i] = b[i] - m * b[k]\nbacksolve(A, b, x)\n` },
      expect: 'pass',
    },
  },
};

export const jobs = [triangle, lower, eliminate, zero, smallPivot, standingOrder, scale];
