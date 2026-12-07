// Chapter 1 · Linear systems (Mark I, 3 digits).
import { ref } from '../engine/index.js';
import { card, round, rowError, upperOf, unitLowerOf, verdict, vector, matrix } from './util.js';

const P = 3;
/** One acceptance figure for every solve in the chapter. */
const TOL = 0.03;
const ACCEPT = `Each equation's residual (b[i] minus its left side) is at most 3% of the size of its terms.`;
/** The exact acceptance rule, with M the matrix's name. */
const balanceDetail = (M = 'A', extra = '') => `<p>For every row i: |b[i] &minus; ${M}[i, :]&middot;x| &le; 0.03 &times;
(|b[i]| + &Sigma;<sub>j</sub> |${M}[i, j]&middot;x[j]|)${extra}.</p>`;
const LABEL = 'the worst equation\'s residual, in % of the size of its terms,';

export const chapter = {
  id: 'ch1', number: 1, title: 'Linear systems', machine: 'Mark I', precision: P,
  intro: `<p>Solving the linear system A&middot;x = b for a square matrix A, starting with A triangular. Later jobs call the routines you write here, so their cycles and their errors carry over.</p>`,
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
    summary: 'Solve U·x = b with U upper triangular',
    task: `Solve U&middot;x = b for <code>x</code>.`,
    accept: ACCEPT,
    inputs: `U is upper triangular (zero below the diagonal) and stores only its entries on and above the diagonal (U[1, 0] faults). No U[i, i] is 0. <code>x</code> may hold old numbers at the start.`,
    detail: balanceDetail('U'),
  }),
  intro: [
    { name: 'output arrays',
      text: `A result that is an array is written into the array passed in, here <code>x</code>; the routine returns nothing. A routine cannot create arrays.`,
      code: `x[-1] = b[-1] / U[-1, -1]` },
    { name: 'len, .shape',
      text: `Sizes come from the arguments. Free.`,
      code: `n = len(b)          # entries of b\nm, n = U.shape      # rows, columns` },
  ],
  hints: [
    `<p>On <em>two rows</em> (U = [[2, 3], [0, 4]], b = [8, 8]) the last equation is 4&middot;x[1] = 8, so x[1] = 2. Then 2&middot;x[0] + 3&middot;2 = 8 gives x[0] = 1.</p>`,
    `<p>Going up from the last row, each row has one unknown left: x[i] = (b[i] &minus; &Sigma;<sub>j&gt;i</sub> U[i, j]&middot;x[j]) / U[i, i].</p>`,
    `<p>This is back substitution: for i from n &minus; 1 down to 0 (<code>range(n - 1, -1, -1)</code>), <code>s = b[i]</code>, subtract U[i, j]&middot;x[j] for j &gt; i, then <code>x[i] = s / U[i, i]</code>. Starting from b[i], not x[i], matters on <em>old numbers in x</em>, where x starts as [5, 5, 5].</p>`,
  ],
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
    summary: 'Solve L·x = b with L unit lower triangular',
    task: `Solve L&middot;x = b for <code>x</code>, where L is unit lower triangular: zero above the diagonal, and every diagonal entry taken as 1.`,
    accept: ACCEPT,
    inputs: `<code>x</code> may hold old numbers at the start.`,
    detail: balanceDetail('L', ', with each L[i, i] taken as 1'),
  }),
  hints: [
    `<p>On <em>two rows</em> the stored L[0, 0] and L[1, 1] are 0, so dividing by them stops with <em>division by zero</em>. Equation i is L[i, 0]&middot;x[0] + &hellip; + L[i, i&minus;1]&middot;x[i&minus;1] + x[i] = b[i].</p>`,
    `<p>This is forward substitution, solving from the top: x[0] = b[0], then x[i] = b[i] &minus; &Sigma;<sub>j&lt;i</sub> L[i, j]&middot;x[j]. Start each sum from b[i]: on <em>old numbers in x</em>, x starts as [4, 4, 4].</p>`,
  ],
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
    summary: 'Solve A·x = b with A diagonally dominant',
    task: `Solve A&middot;x = b for <code>x</code>.`,
    accept: ACCEPT,
    inputs: `A is strictly diagonally dominant: in each row, |A[i, i]| is larger than the sum of the other |A[i, j]|.`,
    detail: balanceDetail('A'),
  }),
  intro: [
    { name: 'backsolve(U, b, x)',
      text: `Solves U&middot;x = b by back substitution, as in TRIANGLE; call it on a line of its own. It reads only U's entries on and above the diagonal.`,
      code: `backsolve(A, b, x)` },
  ],
  hints: [
    `<p>On <em>two equations</em> (2&middot;x[0] + x[1] = 3 and x[0] + 3&middot;x[1] = 4; x = [1, 1]), subtracting &frac12; &times; the first equation from the second leaves 2.5&middot;x[1] = 2.5. That system is upper triangular, so <code>backsolve</code> can finish it.</p>`,
    `<p>Make the same subtraction in b: b[1] becomes 4 &minus; &frac12;&middot;3 = 2.5. Subtracting a multiple of one equation from another does not change the solution.</p>`,
    `<p>This is Gaussian elimination: for k from 0 to n &minus; 2 and each row i &gt; k, compute the multiplier <code>m = A[i, k] / A[k, k]</code> and subtract m &times; row k from row i (columns k + 1 on) and m&middot;b[k] from b[i]. Then call <code>backsolve(A, b, x)</code>; what is left below the diagonal is not read.</p>`,
  ],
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
    summary: 'Solve A·x = b when a diagonal entry can be 0',
    task: `Solve A&middot;x = b for <code>x</code>. The pivot A[k, k] (the entry step k of Gaussian elimination divides by) can be 0, at the start or after some steps.`,
    accept: ACCEPT,
    detail: `${balanceDetail('A')}<p>On these tests a zero pivot is always an exact 0, never a rounded near-zero, so <code>A[k, k] == 0</code> is a safe test.</p>`,
  }),
  intro: [
    { name: 'a, b = b, a',
      text: `Swaps two entries, or two rows written as slices. Free.`,
      code: `A[0, :], A[1, :] = A[1, :], A[0, :]\nb[0], b[1] = b[1], b[0]` },
  ],
  hints: [
    `<p>On <em>zero in the corner</em> (A = [[0, 1], [1, 1]]) the first step divides by A[0, 0] = 0. Row 1 has a nonzero entry in column 0.</p>`,
    `<p>Swapping two rows of A, with the same two entries of b, does not change the solution.</p>`,
    `<p>This is pivoting by row exchange: at each step k, find the first row q &ge; k with A[q, k] &ne; 0 and swap rows k and q in A and b. It can be needed at any step: on <em>zero appears later</em>, A[1, 1] becomes 0 after step 0.</p>`,
  ],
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
    summary: 'Solve A·x = b when a pivot can be tiny',
    task: `Solve A&middot;x = b for <code>x</code>.`,
    accept: ACCEPT,
    inputs: `A is well-conditioned (small changes in A or b change x only a little), and no row's largest entry is more than 10 times another row's.`,
    detail: balanceDetail('A'),
  }),
  hints: [
    `<p>On <em>tiny corner</em> (A = [[0.0001, 1], [1, 1]], b = [1, 2]; x &asymp; [1, 1]) the multiplier is 1 / 0.0001 = 10000, and 1 &minus; 10000 and 2 &minus; 10000 are both stored as &minus;10000. Row 1's own 1 and 2 are rounded away, and x comes out [0, 1].</p>`,
    `<p>A fixed threshold such as |A[k, k]| &lt; 0.01 fails: every entry of <em>tiny everywhere</em> is 0.001 or less, and every entry of <em>large everywhere</em> is 10 or more. What matters is |A[k, k]| next to the entries below it in column k.</p>`,
    `<p>This is partial pivoting: at each step k, swap row k with the row q &ge; k that has the largest |A[q, k]|, in A and b. Then no multiplier is larger than 1 in size.</p>`,
  ],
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
    summary: `Solve A·x = b for one A and ${RHS} vectors b`,
    task: `Solve A&middot;x = b for ${RHS} vectors b and the same A: <code>factor(A, p)</code> runs once on A, then <code>solve(A, p, b, x, w)</code> runs once for each b, with A and p as <code>factor</code> left them.`,
    accept: `${ACCEPT.slice(0, -1)}, for every b.`,
    limit: `${WEEK.toLocaleString('en-GB')} cycles per test, for <code>factor</code> and all ${RHS} calls of <code>solve</code>.`,
    inputs: `A is of the kind in SMALL PIVOT.`,
    detail: balanceDetail('A'),
  }),
  intro: [
    { name: 'int array p',
      text: `<code>p</code> holds ints, so an entry of p can index another array.`,
      code: `x[0] = b[p[0]]` },
    { name: 'scratch array w',
      text: `Working space for <code>solve</code>, which cannot create arrays.`,
      code: `w[:] = b` },
    { name: 'lowersolve(L, b, x)',
      text: `Solves L&middot;x = b by forward substitution, as in LOWER. It reads only the entries below L's diagonal and takes the diagonal as 1s.`,
      code: `lowersolve(A, x, w)` },
  ],
  hints: [
    `<p>On <em>random, n = 7</em>, eliminating afresh for each b takes 3,192 cycles; the limit is ${WEEK.toLocaleString('en-GB')}. The subtractions on A are the same for every b; only b's share changes.</p>`,
    `<p><code>solve</code> needs every multiplier and every row exchange. Store each multiplier m = A[i, k] / A[k, k] in A[i, k], the entry it makes zero, and record the exchanges in p: start with p[k] = k and swap p[k] with p[q] when you swap rows.</p>`,
    `<p>This is the LU factorization: swap whole rows of A, stored multipliers included, and A then holds L below the diagonal and U on and above it, with L&middot;U equal, up to rounding, to A's rows in the order p lists them. In <code>solve</code>: <code>x[i] = b[p[i]]</code> for each i, then <code>lowersolve(A, x, w)</code> and <code>backsolve(A, w, x)</code>.</p>`,
  ],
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
    summary: 'Solve A·x = b when each row is in its own units',
    task: `Solve A&middot;x = b for <code>x</code>.`,
    accept: ACCEPT,
    inputs: `One row's entries can be 10,000 times another's. Divided by its largest entry, each row would be like those in SMALL PIVOT.`,
    detail: balanceDetail('A'),
  }),
  intro: [
    { name: 'gsolve(A, b, x)',
      text: `Solves A&middot;x = b by Gaussian elimination with partial pivoting, as in SMALL PIVOT.`,
      code: `gsolve(A, b, x)` },
  ],
  hints: [
    `<p>On <em>different units</em> (A = [[2, 20000], [1, 1]], b = [20000, 2]) the largest entry of column 0 is the 2 in row 0, and using it gives x = [0, 1], so the second equation sums to 1 instead of 2. Next to the 20000 in its own row, that 2 is tiny.</p>`,
    `<p>Multiplying an equation by 10,000 does not change x but makes its entries look large. Measured against its own row, the 2 is 2 / 20000 = 0.0001 and the 1 is 1 / 1 = 1.</p>`,
    `<p>Divide each row of A, and b[i], by the largest |A[i, j]| in that row (row equilibration), then call <code>gsolve</code>. Or pick each pivot by its size relative to the largest entry of its own row (scaled partial pivoting).</p>`,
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
