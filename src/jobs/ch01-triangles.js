// Chapter 1 · Triangles (Mark I, 3 digits).
import { ref } from '../engine/index.js';
import { card, round, rowError, upperOf, unitLowerOf, verdict, vector, matrix } from './util.js';

const P = 3;
/** One acceptance figure for every solve in the chapter. */
const TOL = 0.03;
const BALANCE = `every equation balances to within ${TOL} of the size of its own terms:
|b[i] &minus; (A[i,1]x[1] + &hellip; + A[i,n]x[n])| &le; ${TOL} &times; (|A[i,1]x[1]| + &hellip; + |A[i,n]x[n]| + |b[i]|) for every i`;
const LABEL = 'worst equation imbalance / its terms';

export const chapter = {
  id: 'ch1', number: 1, title: 'Triangles', machine: 'Mark I', precision: P,
  intro: `<p>Most of what comes through the door is simultaneous equations: networks, frames,
surveys, accounts. A clerk with a desk calculator can do three unknowns in an afternoon. We have
a machine; the clients expect six unknowns before lunch.</p>
<p>From now on, figures you have written and had accepted go into the Bureau library, and later
cards may call them. Write them to be used.</p>`,
};

// ----------------------------------------------------------------------------- deck helpers

const r3 = (x) => round(x, P);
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
  const out = [];
  for (let N = 1; N <= maxN; N++) {
    const L = (t, d = 1) => out.push('  '.repeat(d) + t);
    out.push(`if n == ${N}`);
    for (let i = 1; i <= N; i++) { for (let j = 1; j <= N; j++) L(`a${i}${j} = A[${i},${j}]`); L(`c${i} = b[${i}]`); }
    for (let k = 1; k < N; k++) {
      for (let i = k + 1; i <= N; i++) {
        L(`if abs(a${i}${k}) > abs(a${k}${k})`);
        for (let j = k; j <= N; j++) L(`swap a${k}${j}, a${i}${j}`, 2);
        L(`swap c${k}, c${i}`, 2);
      }
      for (let i = k + 1; i <= N; i++) {
        L(`m = a${i}${k} / a${k}${k}`);
        for (let j = k + 1; j <= N; j++) L(`a${i}${j} = a${i}${j} - m * a${k}${j}`);
        L(`c${i} = c${i} - m * c${k}`);
      }
    }
    for (let i = N; i >= 1; i--) {
      L(`s = c${i}`);
      for (let j = i + 1; j <= N; j++) L(`s = s - a${i}${j} * x[${j}]`);
      L(`x[${i}] = s / a${i}${i}`);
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
  return verdict(rowError(info.loaded.A, mem.x, info.loaded.b), TOL, LABEL);
}

const systemParams = () => [matrix('A', 'inout'), vector('b', 'inout'), vector('x', 'out')];

// ----------------------------------------------------------------------------- sources

export const SRC = {
  backsolve: `for i = n downto 1
  s = b[i]
  for j = i+1 to n
    s = s - U[i,j] * x[j]
  x[i] = s / U[i,i]
`,
  lowersolve: `for i = 1 to n
  s = b[i]
  for j = 1 to i-1
    s = s - L[i,j] * x[j]
  x[i] = s
`,
  eliminate: `for k = 1 to n-1
  for i = k+1 to n
    m = A[i,k] / A[k,k]
    for j = k+1 to n
      A[i,j] = A[i,j] - m * A[k,j]
    b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`,
  zsolve: `for k = 1 to n-1
  q = k
  while A[q,k] == 0
    q = q + 1
  if q != k
    for j = k to n
      swap A[k,j], A[q,j]
    swap b[k], b[q]
  for i = k+1 to n
    m = A[i,k] / A[k,k]
    for j = k+1 to n
      A[i,j] = A[i,j] - m * A[k,j]
    b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`,
  gsolve: `for k = 1 to n-1
  q = k
  for i = k+1 to n
    if abs(A[i,k]) > abs(A[q,k])
      q = i
  if q != k
    for j = k to n
      swap A[k,j], A[q,j]
    swap b[k], b[q]
  for i = k+1 to n
    m = A[i,k] / A[k,k]
    for j = k+1 to n
      A[i,j] = A[i,j] - m * A[k,j]
    b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`,
  factor: `for k = 1 to n
  p[k] = k
for k = 1 to n-1
  q = k
  for i = k+1 to n
    if abs(A[i,k]) > abs(A[q,k])
      q = i
  if q != k
    for j = 1 to n
      swap A[k,j], A[q,j]
    swap p[k], p[q]
  for i = k+1 to n
    A[i,k] = A[i,k] / A[k,k]
    for j = k+1 to n
      A[i,j] = A[i,j] - A[i,k] * A[k,j]
`,
  solve: `for i = 1 to n
  x[i] = b[p[i]]
lowersolve(A, x, w)
backsolve(A, w, x)
`,
  ssolve: `for i = 1 to n
  big = abs(b[i])
  for j = 1 to n
    big = max(big, abs(A[i,j]))
  for j = 1 to n
    A[i,j] = A[i,j] / big
  b[i] = b[i] / big
gsolve(A, b, x)
`,
};

// ----------------------------------------------------------------------------- 1.1 TRIANGLE

export const triangle = {
  id: 'triangle', chapter: 1, order: 1, title: 'TRIANGLE',
  brief: card({
    from: 'Bridge Office, Structures Section',
    body: `<p>Our clerks have already reduced this week's equations to the form below: the
last equation has one unknown, the one above it two, and so on up. Nothing below the diagonal of
<code>U</code> is written down at all. Please finish the job.</p>
<p>The answer sheet <code>x</code> is reused from job to job; whatever it holds on arrival is not
ours.</p>`,
    given: `<code>U</code>, an upper triangular table of <code>n</code> rows (entries on and above
the diagonal), and <code>b</code>, a column of <code>n</code> figures; n &le; 8, no diagonal entry
zero, and every figure zero or between 10<sup>&minus;8</sup> and 10<sup>6</sup> in size.`,
    ret: `<code>x</code> with U&middot;x = b.`,
    accept: BALANCE.replace(/A\[/g, 'U['),
    note: `Filed in the library as <code>backsolve(U, b, x)</code>. It reads only the upper
triangle of whatever table it is handed.`,
  }),
  hints: [
    `<p>Which unknown can you find without knowing any of the others?</p>`,
    `<p>The last equation reads U[n,n]&middot;x[n] = b[n]. Once x[n] is known, the equation above
it has only one unknown left. Work upwards.</p>`,
  ],
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{ name: 'backsolve', params: [matrix('U', 'in', ['n', 'n'], { mask: 'upper' }), vector('b', 'in'), vector('x', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'two rows', dims: { n: 2 }, inputs: { U: [[2, 3], [0, 4]], b: [8, 8] } },
      { name: 'three rows', dims: { n: 3 }, inputs: { U: [[1, 2, 3], [0, 4, 5], [0, 0, 6]], b: [14, 23, 18] } },
      { name: 'figures left on the sheet', dims: { n: 3 }, inputs: { U: [[2, 1, -1], [0, 3, 2], [0, 0, 4]], b: [1, 12, 12], x: [5, 5, 5] } },
      { name: 'one row', dims: { n: 1 }, inputs: { U: [[5]], b: [2] } },
      { name: 'fine and coarse', dims: { n: 3 }, inputs: { U: [[0.002, 1, 3], [0, 0.0005, 2], [0, 0, 4000]], b: [4.5, 2.5, 8000] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(3, 7);
      decks.push({ name: `frame ${k}`, dims: { n }, inputs: { U: randUpper(rng, n), b: randVec(rng, n) } });
    }
    return decks;
  },
  check(test, mem, info) { return verdict(rowError(upperOf(info.loaded.U), mem.x, info.loaded.b), TOL, LABEL); },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 272, size: 5, error: 0.06 },
  solutions: {
    intended: { sources: { backsolve: SRC.backsolve }, expect: 'pass' },
    'top down': {
      sources: { backsolve: `for i = 1 to n\n  s = b[i]\n  for j = i+1 to n\n    s = s - U[i,j] * x[j]\n  x[i] = s / U[i,i]\n` },
      expect: 'fail', failsOn: 'two rows',
    },
    'by columns': {
      sources: { backsolve: `for i = 1 to n\n  x[i] = b[i]\nfor j = n downto 1\n  x[j] = x[j] / U[j,j]\n  for i = 1 to j-1\n    x[i] = x[i] - U[i,j] * x[j]\n` },
      expect: 'pass',
    },
    'divides by at least 1': {
      sources: { backsolve: SRC.backsolve.replace('x[i] = s / U[i,i]', 'x[i] = s / (sign(U[i,i]) * max(1, abs(U[i,i])))') },
      expect: 'fail', failsOn: 'fine and coarse',
    },
    'by columns, trusting a blank sheet': {
      sources: { backsolve: `for j = n downto 1\n  x[j] = (b[j] - x[j]) / U[j,j]\n  for i = 1 to j-1\n    x[i] = x[i] + U[i,j] * x[j]\n` },
      expect: 'fail', failsOn: 'figures left on the sheet',
    },
  },
};

// ----------------------------------------------------------------------------- 1.2 LOWER

export const lower = {
  id: 'lower', chapter: 1, order: 2, title: 'LOWER',
  brief: card({
    from: 'Bridge Office, Structures Section',
    body: `<p>A second batch, triangular the other way up. To save card space the clerks did not
write the diagonal: every diagonal coefficient is exactly 1. The diagonal places of the table
hold figures belonging to another calculation, which are not part of these equations.</p>
<p>As before, whatever the answer sheet <code>x</code> holds on arrival is not ours.</p>`,
    given: `<code>L</code>, a lower triangular table of <code>n</code> rows: the entries below
the diagonal are coefficients; each diagonal coefficient is 1, whatever is written there.
<code>b</code>, a column of <code>n</code> figures. n &le; 8; every figure zero or between
10<sup>&minus;8</sup> and 10<sup>6</sup> in size.`,
    ret: `<code>x</code> with L&middot;x = b, taking every diagonal coefficient as 1.`,
    accept: BALANCE.replace(/A\[/g, 'L['),
    note: `Filed in the library as <code>lowersolve(L, b, x)</code>. It reads only what is
strictly below the diagonal of whatever table it is handed.`,
  }),
  hints: [
    `<p>TRIANGLE upside down: this time the first equation has a single unknown.</p>`,
    `<p>If the machine stopped on a division by zero, look at what the card says about the
diagonal: the coefficient there is 1, and the figure stored in that place is not.</p>`,
  ],
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{ name: 'lowersolve', params: [matrix('L', 'in', ['n', 'n'], { mask: 'lower' }), vector('b', 'in'), vector('x', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'two rows', dims: { n: 2 }, inputs: { L: [[0, 0], [3, 0]], b: [2, 7] } },
      { name: 'figures on the diagonal', dims: { n: 3 }, inputs: { L: [[4, 0, 0], [2, 5, 0], [1, 3, 6]], b: [1, 4, 10] } },
      { name: 'figures left on the sheet', dims: { n: 3 }, inputs: { L: [[7, 0, 0], [1, 8, 0], [2, -1, 9]], b: [1, 3, 3], x: [4, 4, 4] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(3, 7);
      const L = randMat(rng, n, -2, 2);
      for (let i = 0; i < n; i++) { for (let j = i + 1; j < n; j++) L[i][j] = 0; L[i][i] = r3(rng.uniform(-9.99, 9.99)); }
      decks.push({ name: `frame ${k}`, dims: { n }, inputs: { L, b: randVec(rng, n) } });
    }
    return decks;
  },
  check(test, mem, info) { return verdict(rowError(unitLowerOf(info.loaded.L), mem.x, info.loaded.b), TOL, LABEL); },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 112, size: 5, error: 0.098 },
  solutions: {
    intended: { sources: { lowersolve: SRC.lowersolve }, expect: 'pass' },
    'divides by the diagonal': {
      sources: { lowersolve: `for i = 1 to n\n  s = b[i]\n  for j = 1 to i-1\n    s = s - L[i,j] * x[j]\n  x[i] = s / L[i,i]\n` },
      expect: 'fail', failsOn: 'two rows',
    },
    'by columns': {
      sources: { lowersolve: `for i = 1 to n\n  x[i] = b[i]\nfor j = 1 to n\n  for i = j+1 to n\n    x[i] = x[i] - L[i,j] * x[j]\n` },
      expect: 'pass',
    },
    'by columns, trusting a blank sheet': {
      sources: { lowersolve: `for j = 1 to n\n  x[j] = b[j] - x[j]\n  for i = j+1 to n\n    x[i] = x[i] + L[i,j] * x[j]\n` },
      expect: 'fail', failsOn: 'figures left on the sheet',
    },
  },
};

// ----------------------------------------------------------------------------- 1.3 ELIMINATE

export const eliminate = {
  id: 'eliminate', chapter: 1, order: 3, title: 'ELIMINATE',
  brief: card({
    from: 'Electricity Board, network section',
    body: `<p>Mesh equations for a distribution network, full this time: every unknown may
appear in every equation. In each equation the coefficient of its own unknown is larger than all
the others in that equation put together.</p>
<p>You may write over <code>A</code> and <code>b</code>; we have copies.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code>, with |A[i,i]| greater than the sum
of the other |A[i,j]| in row i; <code>b</code>, a column of <code>n</code> figures; n &le; 8, no
figure larger than 100 in size.`,
    ret: `<code>x</code> with A&middot;x = b.`,
    accept: BALANCE,
    note: `Library available: <code>backsolve</code>.`,
  }),
  hints: [
    `<p>You already know how to finish a triangular set. Can you turn this set into one without
changing its solution?</p>`,
    `<p>Subtracting a multiple of one equation from another does not change the solution. Choose
the multiple that makes a coefficient vanish.</p>`,
    `<p>Use the first equation to remove x[1] from every equation below it, then the new second
equation to remove x[2] from those below that, and so on. Do the same subtractions to
<code>b</code>. What remains is upper triangular: hand it to <code>backsolve</code>, which ignores
whatever is left below the diagonal.</p>`,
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
      decks.push({ name: `network ${k}`, dims: { n }, inputs: { A: randDominant(rng, n), b: randVec(rng, n) } });
    }
    return decks;
  },
  check: solveCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 568, size: 7, error: 0.099 },
  solutions: {
    intended: { sources: { eliminate: SRC.eliminate }, expect: 'pass' },
    'forgets b': {
      sources: { eliminate: SRC.eliminate.replace('    b[i] = b[i] - m * b[k]\n', '') },
      expect: 'fail', failsOn: 'two equations',
    },
    'clears above as well': {
      sources: { eliminate: `for k = 1 to n\n  for i = 1 to n\n    if i != k\n      m = A[i,k] / A[k,k]\n      for j = k+1 to n\n        A[i,j] = A[i,j] - m * A[k,j]\n      b[i] = b[i] - m * b[k]\nfor i = 1 to n\n  x[i] = b[i] / A[i,i]\n` },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 1.4 ZERO

export const zero = {
  id: 'zero', chapter: 1, order: 4, title: 'ZERO',
  brief: card({
    from: 'Census Office, tabulation',
    body: `<p>Equations from the tabulating section. Not every unknown appears in every equation,
and nothing is arranged for your convenience. The equations do have a solution, and only one.</p>
<p>You may write over <code>A</code> and <code>b</code>.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 6), not singular, whole-number
coefficients no larger than 30 in size; <code>b</code>, a column of <code>n</code> figures no
larger than 100. The Office has checked these particular equations: no figure met in the course of
the working is small without being exactly zero.`,
    ret: `<code>x</code> with A&middot;x = b.`,
    accept: BALANCE,
    note: `Library available: <code>backsolve</code>.`,
  }),
  hints: [
    `<p>The machine stopped on a division. Look at the coefficient it was dividing by, and at
what the equations below it have in that column.</p>`,
    `<p>The order in which the equations are written down is the clerk's, not the problem's.
Nothing obliges you to eliminate with the equation that happens to be in row k.</p>`,
    `<p>When the coefficient in the k-th place is zero, find an equation further down with a
nonzero coefficient in column k and exchange the two rows (with their b) before going on. The
deck called <em>zero appears later</em> shows that this can be needed at any stage, not only at
the start. Any nonzero coefficient avoids the fault. Whether every nonzero coefficient is a good
one to eliminate with is another question, which the Census Office's figures are kind enough not
to ask.</p>`,
  ],
  precision: P, features: [], library: ['backsolve'], dims: ['n'],
  routines: [{ name: 'zsolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'zero in the corner', dims: { n: 2 }, inputs: { A: [[0, 1], [1, 1]], b: [2, 3] } },
      { name: 'zero appears later', dims: { n: 3 }, inputs: { A: [[1, 2, 3], [2, 4, 1], [1, 1, 1]], b: [6, 7, 3] } },
      { name: 'two zeros', dims: { n: 3 }, inputs: { A: [[0, 2, 1], [0, 1, 3], [2, 1, 1]], b: [3, 4, 4] } },
    ];
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(3, 6);
      decks.push({ name: `census ${k}`, dims: { n }, inputs: { A: randZeroCorner(rng, n), b: randVec(rng, n, -9, 9).map((v) => Math.round(v) || 0) } });
    }
    for (let k = 1; k <= 2; k++) {
      const n = rng.int(3, 6);
      decks.push({ name: `tidy ${k}`, dims: { n }, inputs: { A: randDominant(rng, n, true), b: randVec(rng, n) } });
    }
    return decks;
  },
  check: solveCheck,
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 975, size: 14, error: 0.172 },
  solutions: {
    intended: { sources: { zsolve: SRC.zsolve }, expect: 'pass' },
    naive: { sources: { zsolve: SRC.eliminate }, expect: 'fail', failsOn: 'zero in the corner' },
    'only the first column': {
      sources: { zsolve: SRC.eliminate.replace('for k = 1 to n-1\n', 'if A[1,1] == 0\n  q = 2\n  while A[q,1] == 0\n    q = q + 1\n  for j = 1 to n\n    swap A[1,j], A[q,j]\n  swap b[1], b[q]\nfor k = 1 to n-1\n') },
      expect: 'fail', failsOn: 'zero appears later',
    },
    'next row only': {
      sources: { zsolve: SRC.zsolve.replace('  while A[q,k] == 0\n    q = q + 1\n', '  if A[k,k] == 0\n    q = k + 1\n') },
      expect: 'fail', failsOn: 'two zeros',
    },
    'largest in the column': { sources: { zsolve: SRC.gsolve }, expect: 'pass' },
  },
};

// ----------------------------------------------------------------------------- 1.5 SMALL PIVOT

export const smallPivot = {
  id: 'small-pivot', chapter: 1, order: 5, title: 'SMALL PIVOT',
  brief: card({
    from: 'Statistical Office',
    body: `<p>General equations, any coefficients at all, from several departments. They have
a solution, and only one, and it does not depend delicately on the figures.</p>
<p>You may write over <code>A</code> and <code>b</code>.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 8), not singular and not
nearly so, its rows written to comparable scales; <code>b</code>, a column of <code>n</code>
figures. Every figure is zero or between 10<sup>&minus;16</sup> and 10<sup>6</sup> in size.`,
    ret: `<code>x</code> with A&middot;x = b.`,
    accept: BALANCE,
    note: `Library available: <code>backsolve</code>.`,
  }),
  hints: [
    `<p>Step through <em>tiny corner</em> by hand, two equations. Note the multiplier, and what
the second equation looks like after the subtraction. How much of the original second equation
survives in three figures?</p>`,
    `<p>Dividing by a small coefficient makes a large multiplier, and the large multiple of one
equation swamps the one it is subtracted from: its own coefficients are rounded away. The
answer then solves a different set of equations. Zero was the extreme case of a coefficient
being too small to eliminate with.</p>`,
    `<p>At each stage, look down column k from row k and exchange so that the coefficient of
largest size is in the k-th place. Then every multiplier is at most 1 in size, which rules out
the large multipliers that spoiled <em>tiny corner</em>.</p>`,
  ],
  precision: P, features: [], library: ['backsolve'], dims: ['n'],
  routines: [{ name: 'gsolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'tiny corner', dims: { n: 2 }, inputs: { A: [[0.0001, 1], [1, 1]], b: [1, 2] } },
      { name: 'tiny on the way', dims: { n: 3 }, inputs: { A: [[1, 1, 1], [1, 1.01, 2], [1, 2, 3]], b: [-3, 9, 3] } },
      { name: 'tiny everywhere', dims: { n: 2 }, inputs: { A: [[1e-7, 0.001], [0.001, 0.001]], b: [0.001, 0.002] } },
      { name: 'large everywhere', dims: { n: 2 }, inputs: { A: [[10, 100000], [100000, 100000]], b: [100000, 200000] } },
      { name: 'a hair\'s breadth', dims: { n: 3 }, inputs: { A: [[2, 1e-16, 1], [3e-14, 3, -1e-11], [1, 0, 4]], b: [4, -3e-16, 1e-15] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(3, 7);
      decks.push({ name: `survey ${k}`, dims: { n }, inputs: { A: randGeneral(rng, n), b: randVec(rng, n) } });
    }
    return decks;
  },
  check: solveCheck,
  limits: { cyclesPerTest: 3e4 },
  par: { cycles: 1410, size: 15, error: 0.16 },
  solutions: {
    intended: { sources: { gsolve: SRC.gsolve }, expect: 'pass' },
    naive: { sources: { gsolve: SRC.zsolve }, expect: 'fail', failsOn: 'tiny corner' },
    'exchange below a threshold': {
      sources: { gsolve: SRC.zsolve.replace('  while A[q,k] == 0\n', '  while abs(A[q,k]) < 0.01\n') },
      expect: 'fail', failsOn: 'tiny everywhere',
    },
    'exchange when below 2': {
      sources: { gsolve: SRC.gsolve.replace('  q = k\n  for i = k+1 to n\n    if abs(A[i,k]) > abs(A[q,k])\n      q = i\n',
        '  q = k\n  if abs(A[k,k]) < 2\n    for i = k+1 to n\n      if abs(A[i,k]) > abs(A[q,k])\n        q = i\n') },
      expect: 'fail', failsOn: 'large everywhere',
    },
    'swaps whole rows': { sources: { gsolve: SRC.gsolve.replace('for j = k to n', 'for j = 1 to n') }, expect: 'pass' },
  },
};

// ----------------------------------------------------------------------------- 1.6 STANDING ORDER

const RHS = 8;
const WEEK = 1800; // cycles per deck: factor once and solve RHS times

export const standingOrder = {
  id: 'standing-order', chapter: 1, order: 6, title: 'STANDING ORDER',
  brief: card({
    from: 'Gas Board, distribution',
    body: `<p>A standing order. The pipe network does not change from week to week, but the
demands on it do. Each week we send one set of coefficients <code>A</code> and then ${RHS} sets
of demands <code>b</code>, one after another, and we want the pressures <code>x</code> for each.</p>
<p>Two routines. <code>factor</code> is run once, on <code>A</code>, and may leave in
<code>A</code> and <code>p</code> whatever it likes. <code>solve</code> is then run ${RHS} times,
once for each <code>b</code>; it may read <code>A</code> and <code>p</code> but not alter them,
and it has one spare column, <code>w</code>. There are no other arrays.</p>
<p>The Board pays for ${WEEK.toLocaleString("en-GB")} cycles of machine time a week, ${RHS} solutions included.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> with n &le; 7, otherwise as for SMALL PIVOT; then ${RHS}
columns <code>b</code> in turn. <code>p</code> is a column of <code>n</code> whole numbers, blank
when <code>factor</code> starts, for <code>factor</code> to fill as it sees fit.`,
    ret: `for each <code>b</code>, <code>x</code> with A&middot;x = b (A as it was sent).`,
    accept: `for every <code>b</code>, ${BALANCE}; and the week's work takes at most ${WEEK.toLocaleString("en-GB")} cycles.`,
    note: `Library available: <code>backsolve</code>, <code>lowersolve</code>. Filed as
<code>factor(A, p)</code> and <code>solve(A, p, b, x, w)</code>.`,
  }),
  hints: [
    `<p>Elimination does the same subtractions whatever <code>b</code> is; only <code>b</code>'s
share of the work changes. After <code>factor</code>, what would <code>solve</code> need to know to
repeat the subtractions on a new <code>b</code>?</p>`,
    `<p>It needs every multiplier, and the row exchanges. There are as many multipliers as
there are entries below the diagonal, and elimination writes zeros into exactly those places.
Nobody needs the zeros.</p>`,
    `<p>Store each multiplier in the place it made zero, and record the exchanges in
<code>p</code>, exchanging whole rows (stored multipliers too). The lower part of <code>A</code> is
then a unit lower triangle L and the upper part is the triangle U, with L&middot;U equal to the
rows of the original A in their new order. To solve, put <code>b</code> into that order, run
<code>lowersolve</code> with L, then <code>backsolve</code> with U.</p>`,
  ],
  precision: P, features: [], library: ['backsolve', 'lowersolve'], dims: ['n'],
  routines: [
    { name: 'factor', params: [matrix('A', 'inout'), vector('p', 'out', ['n'], 'int')], starter: '' },
    { name: 'solve', params: [matrix('A', 'in'), vector('p', 'in', ['n'], 'int'), vector('b', 'in'), vector('x', 'out'), vector('w', 'scratch')], starter: '' },
  ],
  tests(rng) {
    const rhsFor = (n) => Array.from({ length: RHS }, () => randVec(rng, n));
    const decks = [
      { name: 'exchange at the second step', dims: { n: 3 }, inputs: { A: [[4, 2, 3], [2, 1, 1], [1, 3, 4]] },
        rhs: [[9, 4, 8], [1, 0, 0], [0, 1, 0], [0, 0, 1], [4, 2, 1], [3, 1, 4], [-1, 2, -3], [7.5, 0.5, 2]] },
      { name: 'tiny corner', dims: { n: 2 }, inputs: { A: [[0.0001, 1], [1, 1]] }, rhs: rhsFor(2) },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = k === 1 ? 7 : rng.int(4, 7);
      decks.push({ name: `network ${k}`, dims: { n }, inputs: { A: randGeneral(rng, n) }, rhs: rhsFor(n) });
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
    if (!info.result) return { ok: false, message: 'not finished' };
    let worst = 0;
    info.result.forEach((x, k) => { worst = Math.max(worst, rowError(info.loaded.A, x, test.rhs[k].map(r3))); });
    return verdict(worst, TOL, LABEL);
  },
  limits: { cyclesPerTest: WEEK },
  par: { cycles: 3116, size: 19, error: 0.237 },
  solutions: {
    intended: { sources: { factor: SRC.factor, solve: SRC.solve }, expect: 'pass' },
    'keeps only the triangle': {
      sources: {
        factor: SRC.factor.replace('    A[i,k] = A[i,k] / A[k,k]\n    for j = k+1 to n\n      A[i,j] = A[i,j] - A[i,k] * A[k,j]\n',
          '    m = A[i,k] / A[k,k]\n    A[i,k] = 0\n    for j = k+1 to n\n      A[i,j] = A[i,j] - m * A[k,j]\n'),
        solve: `for i = 1 to n\n  w[i] = b[p[i]]\nbacksolve(A, w, x)\n`,
      },
      expect: 'fail', failsOn: 'exchange at the second step',
    },
    'eliminates afresh every time': {
      sources: { factor: '', solve: unrolledResolve(7) },
      expect: 'fail', failsOn: 'network 1',
    },
    'exchanges only the working columns': {
      sources: { factor: SRC.factor.replace('    for j = 1 to n\n      swap A[k,j], A[q,j]', '    for j = k to n\n      swap A[k,j], A[q,j]'), solve: SRC.solve },
      expect: 'fail', failsOn: 'exchange at the second step',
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
    from: 'Ministry of Works, combined estimates',
    body: `<p>Equations assembled from several departments, each of which kept its own
equation in its own units: tons, pounds sterling, thousandths of an inch. One equation may be
written in figures ten thousand times larger than the next. Each department will check its own
equation.</p>
<p>You may write over <code>A</code> and <code>b</code>.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 6), which would be not
nearly singular if each equation were written in sensible units; <code>b</code>, a column of
<code>n</code> figures. Every figure is zero or between 10<sup>&minus;8</sup> and 10<sup>7</sup> in
size.`,
    ret: `<code>x</code> with A&middot;x = b.`,
    accept: BALANCE,
    note: `Library available: <code>backsolve</code>, <code>gsolve</code>.`,
  }),
  hints: [
    `<p>Step through <em>different units</em>. Which equation did your routine choose to
eliminate with, and why did it look like the best choice?</p>`,
    `<p>Multiplying an equation by 10,000 changes nothing about the problem, but it makes every
coefficient in it look large. "Largest in the column" is only a good rule if the rows are
written to comparable scales.</p>`,
    `<p>Either put every equation into comparable units first (divide each row, and its b,
by its largest coefficient), or keep the rows as they are and choose the pivot that is largest
relative to the largest entry in its own row.</p>`,
  ],
  precision: P, features: [], library: ['backsolve', 'gsolve'], dims: ['n'],
  routines: [{ name: 'ssolve', params: systemParams(), starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'sensible units', dims: { n: 2 }, inputs: { A: [[1, 2], [3, 1]], b: [5, 5] } },
      { name: 'different units', dims: { n: 2 }, inputs: { A: [[2, 20000], [1, 1]], b: [20000, 2] } },
      { name: 'different units, other way up', dims: { n: 2 }, inputs: { A: [[1, 1], [2, 20000]], b: [2, 20000] } },
      { name: 'nothing owed', dims: { n: 2 }, inputs: { A: [[3, 1], [1, 2]], b: [0, 5] } },
      { name: 'next to nothing', dims: { n: 2 }, inputs: { A: [[2, 20000], [0.00001, 0.00001]], b: [20000, 0] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(3, 6);
      const A = randScaledRows(rng, n);
      const b = A.map((row) => r3(row.reduce((s, v) => s + Math.abs(v), 0) * rng.uniform(-1, 1)));
      if (k % 2) b[rng.int(0, n - 1)] = 0;
      decks.push({ name: `estimates ${k}`, dims: { n }, inputs: { A, b } });
    }
    return decks;
  },
  check: solveCheck,
  limits: { cyclesPerTest: 3e4 },
  par: { cycles: 1271, size: 8, error: 0.096 },
  solutions: {
    intended: { sources: { ssolve: SRC.ssolve }, expect: 'pass' },
    naive: { sources: { ssolve: 'gsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'different units' },
    'turn the card over': {
      // reverse the order of the equations, then eliminate without exchanges
      sources: { ssolve: `i = 1\nj = n\nwhile i < j\n  for c = 1 to n\n    swap A[i,c], A[j,c]\n  swap b[i], b[j]\n  i = i + 1\n  j = j - 1\n` + SRC.eliminate },
      expect: 'fail', failsOn: 'different units, other way up',
    },
    'scale by the right-hand side': {
      sources: { ssolve: `for i = 1 to n\n  d = abs(b[i])\n  for j = 1 to n\n    A[i,j] = A[i,j] / d\n  b[i] = b[i] / d\ngsolve(A, b, x)\n` },
      expect: 'fail', failsOn: 'nothing owed',
    },
    'scale by the right-hand side, guarded': {
      sources: { ssolve: `for i = 1 to n\n  d = abs(b[i])\n  if d == 0\n    d = 1\n  for j = 1 to n\n    A[i,j] = A[i,j] / d\n  b[i] = b[i] / d\ngsolve(A, b, x)\n` },
      expect: 'fail', failsOn: 'next to nothing',
    },
    'pivot relative to its row': {
      sources: { ssolve: `for k = 1 to n-1\n  q = k\n  best = 0\n  for i = k to n\n    big = 0\n    for j = k to n\n      big = max(big, abs(A[i,j]))\n    r = abs(A[i,k]) / big\n    if r > best\n      best = r\n      q = i\n  for j = k to n\n    swap A[k,j], A[q,j]\n  swap b[k], b[q]\n  for i = k+1 to n\n    m = A[i,k] / A[k,k]\n    for j = k+1 to n\n      A[i,j] = A[i,j] - m * A[k,j]\n    b[i] = b[i] - m * b[k]\nbacksolve(A, b, x)\n` },
      expect: 'pass',
    },
  },
};

export const jobs = [triangle, lower, eliminate, zero, smallPivot, standingOrder, scale];
