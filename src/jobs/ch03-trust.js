// Chapter 3 · Trust (Mark II, 4 digits, vector unit and double-length accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';

const P = 4;

export const chapter = {
  id: 'ch3', number: 3, title: 'Trust', machine: 'Mark II', precision: P,
  intro: `<p>The Mark II now has a double-length accumulator: one register, <code>acc</code>,
that keeps 8 significant digits where everything else keeps 4. The box in RESIDUE shows how to use
it.</p>
<p>A note on INVERSE. The Bridge Office's drawing office now multiplies the inverse X by each new
load vector instead of sending us the equations. That costs about 2&middot;n&sup2; cycles, while
<code>bandsolve</code> costs about 14&middot;n, and the answers are no more accurate. Compute an
inverse when the client wants to read its entries. To get x from A&middot;x = b, solve the
equations.</p>
<p>This chapter's jobs measure and improve accuracy. RESIDUE computes how far an answer is from
balancing its equations. REFINE uses that to correct an answer until its digits are right. SUSPECT
estimates how much a matrix can magnify errors.</p>`,
};

// ----------------------------------------------------------------------------- exact decimals

/** A machine figure (a double holding a short decimal) as an exact { m: BigInt, e } = m·10^e. */
function dec(x) {
  if (x === 0) return { m: 0n, e: 0 };
  const s = String(x);
  const [mant, exp = '0'] = s.split('e');
  const [ip, fp = ''] = mant.split('.');
  return { m: BigInt(ip + fp), e: Number(exp) - fp.length };
}
/** Exact sum of products Σ a_k·b_k plus c, as a double (correctly rounded). */
function exactAffine(c, pairs) {
  const terms = [dec(c), ...pairs.map(([a, b]) => { const p = dec(a), q = dec(b); return { m: p.m * q.m, e: p.e + q.e }; })];
  const e0 = Math.min(...terms.map((t) => t.e));
  let s = 0n;
  for (const t of terms) s += t.m * 10n ** BigInt(t.e - e0);
  return s === 0n ? 0 : parseFloat(`${s}e${e0}`);
}

// ----------------------------------------------------------------------------- deck helpers

const r4 = (x) => round(x, P);
const randMat = (rng, m, n, lo = -9.999, hi = 9.999) => Array.from({ length: m }, () => Array.from({ length: n }, () => r4(rng.uniform(lo, hi))));
const randVec = (rng, n, lo = -9.999, hi = 9.999) => Array.from({ length: n }, () => r4(rng.uniform(lo, hi)));
/** Name a random deck by its size; a repeated size gets a suffix so that names stay unique. */
function randomName(decks, n) {
  const base = `random, n = ${n}`;
  let name = base;
  for (let k = 2; decks.some((d) => d.name === name); k++) name = `${base} (${k})`;
  return name;
}

/** Random n×n with κ₁ in [kmin, kmax]. */
function randCond(rng, n, kmin, kmax, gen = () => randMat(rng, n, n)) {
  for (let t = 0; t < 100000; t++) {
    const A = gen();
    const k = ref.cond1(A);
    if (k >= kmin && k <= kmax) return A;
  }
  throw new Error('randCond: none found');
}

// ----------------------------------------------------------------------------- sources

export const SRC = {
  residual: `m = len(b)
for i in range(m):
    acc = b[i] - dot(A[i, :], x)
    r[i] = acc
`,
  refine: `n = len(b)
for i in range(n):
    F[i, :] = A[i, :]
factor(F, p)
solve(F, p, b, x, w)
for t in range(2):
    residual(A, x, b, r)
    s = 0
    for i in range(n):
        s = max(s, abs(r[i]))
    if s == 0:
        break
    for i in range(n):
        r[i] = r[i] / s
        if abs(r[i]) < 1e-6:
            r[i] = 0
    solve(F, p, r, d, w)
    x[:] = x + s * d
`,
  suspect: `n = len(p)
anorm = 0
for j in range(n):
    s = 0
    for i in range(n):
        s = s + abs(A[i, j])
    anorm = max(anorm, s)
x[:] = 1 / n
est = 0
last = 0
for it in range(1, 7):
    if it == 6:
        last = 1
    if last == 1:
        s = 1
        for i in range(n):
            x[i] = s * (1 + i / max(1, n - 1))
            s = -s
    for i in range(n):
        w[i] = x[p[i]]
    for i in range(n):
        w[i] = w[i] - dot(F[i, :i], w[:i])
    for i in range(n - 1, -1, -1):
        y[i] = (w[i] - dot(F[i, i + 1:n], y[i + 1:n])) / F[i, i]
    t = 0
    for i in range(n):
        t = t + abs(y[i])
    if last == 1:
        est = max(est, 2 * t / (3 * n))
        break
    if it > 1 and t <= est:
        last = 1
    else:
        est = t
        for i in range(n):
            w[i] = sign(y[i])
        for i in range(n):
            w[i] = (w[i] - dot(F[:i, i], w[:i])) / F[i, i]
        for i in range(n - 1, -1, -1):
            w[i] = w[i] - dot(F[i + 1:n, i], w[i + 1:n])
        for i in range(n):
            z[p[i]] = w[i]
        j = 0
        for i in range(1, n):
            if abs(z[i]) > abs(z[j]):
                j = i
        if abs(z[j]) <= dot(z, x):
            last = 1
        else:
            x[:] = 0
            x[j] = 1
kappa = anorm * est
return kappa
`,
};

// ----------------------------------------------------------------------------- 3.1 RESIDUE

const RES_REL = 0.002;
const RES_ABS = 1e-6;
const RES_FLOOR = 1e-300; // the machine flushes anything smaller to nought; allowed once per term

export const residue = {
  id: 'residue', chapter: 3, order: 1, title: 'RESIDUE',
  brief: card({
    ret: `Set <code>r</code> to the residual of each equation (how far it is from balancing):
r[i] = b[i] &minus; A[i, 0]x[0] &minus; &hellip; &minus; A[i, n&minus;1]x[n&minus;1], computed from
the numbers exactly as sent.`,
    given: `<code>A</code>, <code>m</code> by <code>n</code> (m, n &le; 8): <code>m</code>
equations in <code>n</code> unknowns. <code>x</code>, a vector
of <code>n</code> numbers; <code>b</code>, a vector of <code>m</code> numbers. No number is larger
than 10<sup>8</sup> in size. <code>A</code>, <code>x</code> and <code>b</code> are read-only.
<code>r</code> may hold old numbers when your routine starts: write every entry.`,
    accept: `for every i, |r[i] &minus; exact r[i]| &le; ${RES_REL} &times; |exact r[i]| +
10<sup>&minus;6</sup> &times; (|b[i]| + |A[i, 0]x[0]| + &hellip; + |A[i, n&minus;1]x[n&minus;1]|) +
(n + 1) &times; 10<sup>&minus;300</sup>. The last term allows for products and results smaller than
10<sup>&minus;300</sup>, which the machine cannot hold and stores as zero.`,
    acceptPlain: `Each r[i] must be within ${RES_REL * 100} % of the exact residual, plus a
small allowance of a millionth of the size of that equation's terms.`,
    note: `Once accepted, this routine is filed in the library as
<code>residual(A, x, b, r)</code>.`,
    from: 'Bureau, checking section',
    body: `<p>The checking section verifies answers that other offices send us. Given equations
A&middot;x = b and a proposed answer x, it wants to know by how much each equation fails to
balance. Most answers we are sent are good, so most residuals are small.</p>`,
    acceptedNote: `Later jobs can call this as <code>residual(A, x, b, r)</code>.`,
  }),
  hints: [
    `<p>Run <em>nearly balanced</em> (2 by 2, with an x that almost solves the equations) and
switch memory to DRIFT. A, x and b are exact as sent, so if your routine computes b &minus; A&middot;x
directly, the unrounded run of your program is the exact residual, and the drift of r is all of its
rounding error. In row 0 the exact residual is &minus;0.000278, and a plain 4-digit calculation gives &minus;0.004: none
of its digits is right.</p>`,
    `<p>Each product A[i, j]&middot;x[j] of two 4-digit numbers has up to 8 digits, and the machine
keeps 4. In row 0 of <em>nearly balanced</em>, 1.234 &times; (&minus;5.493) = &minus;6.778362 is
stored as &minus;6.778, and 2.345 &times; 5.312 = 12.45664 is stored as 12.46. Those two roundings
change the sum by about 0.0037, more than ten times the exact residual. This is the loss of digits
from SMALL DIFFERENCE (subtracting nearly equal numbers). Here, though, the digits are lost when the
products are rounded, before any subtraction. No reordering of the sum brings them back.</p>`,
    `<p>Use <code>acc</code> for the whole of each row. Start it at b[i] and subtract every product
A[i, j]&middot;x[j] from it, either one product per statement or with one <code>dot</code> inside
the <code>acc</code> statement. Store it in r[i] only at the end. In <code>acc</code> each product is exact (unless it is
smaller than 10<sup>&minus;300</sup>) and the sum keeps 8 digits, so the only rounding to 4 digits
happens when r[i] is stored. Rounding any product to 4 digits first, or rounding the sum of products
to 4 digits before it is subtracted from b[i], loses the digits again.</p>`,
  ],
  notes: {
    syntax: [
      {
        id: 'acc', manual: 'acc',
        html: `<code>acc</code> is a register that keeps 8 significant digits instead of 4. A
statement that assigns to <code>acc</code> computes its value in 8 digits, so the product of
two 4-digit numbers is exact there. Reading <code>acc</code> in any other statement rounds it to 4
digits.`,
        code: `acc = x[0] * x[1]     # the product is exact
acc += b[0] * b[1]    # the sum is kept to 8 digits
t = acc               # rounded to 4 digits once, here`,
      },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], dims: ['m', 'n'],
  routines: [{
    name: 'residual',
    params: [matrix('A', 'in', ['m', 'n']), vector('x', 'in', ['n']), vector('b', 'in', ['m']), vector('r', 'out', ['m'])],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'a rough answer', dims: { m: 2, n: 2 }, inputs: { A: [[2, 1], [1, 3]], b: [3, 4], x: [1, 2] } },
      { name: 'nearly balanced', dims: { m: 2, n: 2 }, inputs: { A: [[1.234, 2.345], [3.456, 4.567]], b: [5.678, 6.789], x: [-5.493, 5.312] } },
      { name: 'old numbers in r', dims: { m: 3, n: 3 }, inputs: { A: [[4, 1, 0], [1, 4, 1], [0, 1, 4]], b: [5, 6, 5], x: [1, 1, 1], r: [7, 7, 7] } },
    ];
    // near-solutions of random square systems: x is the exact answer rounded to four figures
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(3, 8);
      const A = randMat(rng, n, n), b = randVec(rng, n, -99.99, 99.99);
      const x = ref.solve(A, b).map(r4);
      decks.push({ name: randomName(decks, n), dims: { m: n, n }, inputs: { A, b, x } });
    }
    {
      // more equations than unknowns: x the least-squares answer to four figures
      const A = randMat(rng, 6, 3), b = randVec(rng, 6);
      const At = ref.transpose(A);
      const x = ref.solve(ref.matmul(At, A), ref.matvec(At, b)).map(r4);
      decks.push({ name: 'six equations, three unknowns', dims: { m: 6, n: 3 }, inputs: { A, b, x } });
    }
    {
      const n = 5, A = randMat(rng, n, n), b = randVec(rng, n, -99.99, 99.99);
      const s = [1e-3, 1, 1e3, 0.1, 10];
      const As = A.map((row) => row.map((v, j) => r4(v * s[j])));
      const x = ref.solve(As, b).map(r4);
      decks.push({ name: 'columns of mixed scale', dims: { m: n, n }, inputs: { A: As, b, x } });
    }
    {
      // figures from far ends of the range: columns scaled by a hundred thousand either way
      const n = 3, A0 = randMat(rng, n, n), b = randVec(rng, n, -99.99, 99.99);
      const s = [1e-5, 1, 1e5];
      const A = A0.map((row) => row.map((v, j) => r4(v * s[j])));
      const x = ref.solve(A, b).map(r4);
      decks.push({ name: 'extreme column scales', dims: { m: n, n }, inputs: { A, b, x } });
    }
    decks.push({ name: 'exactly balanced', dims: { m: 2, n: 3 }, inputs: { A: [[1.5, -2.25, 4], [0.5, 1, -1]], x: [2, 4, 1.5], b: [-2, 3] } });
    return decks;
  },
  check(test, mem, info) {
    const { A, x, b } = info.loaded;
    let worst = 0;
    for (let i = 0; i < A.length; i++) {
      const exact = exactAffine(b[i], A[i].map((a, j) => [-a, x[j]]));
      const scale = Math.abs(b[i]) + A[i].reduce((s, a, j) => s + Math.abs(a * x[j]), 0);
      const allow = RES_REL * Math.abs(exact) + RES_ABS * scale + (A[i].length + 1) * RES_FLOOR;
      const err = Math.abs(mem.r[i] - exact);
      const e = err / allow;
      if (!(e <= worst)) worst = Number.isNaN(e) ? Infinity : e;
    }
    return verdict(worst, 1, 'the largest error in an r[i], as a multiple of its allowance,');
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 424, size: 4, error: 0.138 },
  reference: {
    residual: `# Bureau standard routine: works every row twice, once from each end, as a check on the machine
m, n = A.shape
for i in range(m):
    acc = b[i] - dot(A[i, :], x)
    r[i] = acc
    acc = b[i]
    for j in range(n - 1, -1, -1):
        acc = acc - A[i, j] * x[j]
    t = acc
    # if the two workings disagree, the second stands
    if t != r[i]:
        r[i] = t
`,
  },
  solutions: {
    intended: { sources: { residual: SRC.residual }, expect: 'pass' },
    naive: { sources: { residual: `m = len(b)\nfor i in range(m):\n    r[i] = b[i] - dot(A[i, :], x)\n` }, expect: 'fail', failsOn: 'nearly balanced' },
    'term by term in the accumulator': {
      sources: { residual: `m, n = A.shape\nfor i in range(m):\n    acc = b[i]\n    for j in range(n):\n        acc = acc - A[i, j] * x[j]\n    r[i] = acc\n` },
      expect: 'pass',
    },
    'rounded products': {
      sources: { residual: `m, n = A.shape\nfor i in range(m):\n    acc = b[i]\n    for j in range(n):\n        t = A[i, j] * x[j]\n        acc = acc - t\n    r[i] = acc\n` },
      expect: 'fail', failsOn: 'nearly balanced',
    },
    'b taken off too late': {
      sources: { residual: `m = len(b)\nfor i in range(m):\n    acc = dot(A[i, :], x)\n    r[i] = b[i] - acc\n` },
      expect: 'fail', failsOn: 'nearly balanced',
    },
    'compensated sum of rounded products': {
      // LEDGER's carried correction: exact additions, but the products are still rounded
      sources: { residual: `m, n = A.shape\nfor i in range(m):\n    s = b[i]\n    c = 0\n    for j in range(n):\n        y = -(A[i, j] * x[j]) - c\n        t = s + y\n        c = (t - s) - y\n        s = t\n    r[i] = s\n` },
      expect: 'fail', failsOn: 'nearly balanced',
    },
    'one accumulator for every row': {
      sources: { residual: `m = len(b)\nfor i in range(m):\n    acc = acc + b[i] - dot(A[i, :], x)\n    r[i] = acc\n` },
      expect: 'fail', failsOn: 'a rough answer',
    },
  },
};

// ----------------------------------------------------------------------------- 3.2 REFINE

const REF_TOL = 1e-3;
const REF_LABEL = 'the largest error in an entry of x, as a fraction of the largest entry of the exact solution,';
const REF_KMAX = 300;

export const refine = {
  id: 'refine', chapter: 3, order: 2, title: 'REFINE',
  brief: card({
    ret: `Solve A&middot;x = b for <code>x</code>, with every entry within ${REF_TOL} times the largest
entry of the exact solution.`,
    given: `<code>A</code>, <code>n</code> by <code>n</code>, where <code>n</code> (at most 7) is the
number of equations, with &Vert;A&Vert;&middot;&Vert;A<sup>&minus;1</sup>&Vert; at most ${REF_KMAX}, where &Vert;M&Vert; is the
largest column sum of the sizes of M's entries. <code>b</code>, a vector of <code>n</code> numbers.
Every number is zero or between 10<sup>&minus;4</sup> and 10<sup>4</sup> in size, and no entry of
the exact solution is larger than 10<sup>6</sup> in size. <code>A</code> and <code>b</code> are
exact as written and read-only. <code>F</code> (<code>n</code> by <code>n</code>), <code>p</code>
(<code>n</code> integers), <code>r</code>, <code>d</code> and <code>w</code> (<code>n</code> numbers
each) are scratch for your own use. <code>x</code> may hold old numbers when your routine starts: write every entry.`,
    accept: `|x[i] &minus; exact x[i]| &le; ${REF_TOL} &times; (largest |exact x[j]|) for every i,
where exact x is the exact solution of the equations as sent.`,
    acceptPlain: `Every entry of <code>x</code> must be within ${REF_TOL} times the size of the
largest entry of the exact solution. An x that only balances the equations well is not enough.`,
    note: `You may call <code>factor</code>, <code>solve</code>, <code>gsolve</code> and
<code>residual</code>. Once accepted, this routine is filed in the library as
<code>refine(A, b, x, F, p, r, d, w)</code>.`,
    from: 'National Physical Laboratory, standards division',
    body: `<p>Calibration equations. Our numbers are exact as written, and we want the answer as
near right as 4 digits allow. Some of these equations are sensitive: a change in the last digit of
one entry of A can change the answer in its second or third digit.</p>`,
    acceptedNote: `Filed in the library as <code>refine(A, b, x, F, p, r, d, w)</code>.`,
  }),
  hints: [
    `<p>Solve <em>sensitive, 2 by 2</em> with <code>factor</code> and <code>solve</code>, then pass
A, your x and b to <code>residual</code> (your RESIDUE routine) and look at r. This x balances the
equations to within the 3 % that SMALL PIVOT accepted, but r is not zero, and x is wrong in its
second or third digit.</p>`,
    `<p>Suppose x is wrong by d, so that the exact solution is x + d. Then A&middot;d = b &minus;
A&middot;x = r. You already have the factors of A in F and p, so finding d costs only one more
solve. d is computed with the same 4-digit rounding as x, but d is small, so its error is small
compared with x. Adding d to x removes most of the error in x. This works only if r itself is
accurate. A residual computed in 4 digits is mostly rounding error (see RESIDUE).</p>`,
    `<p>Copy A into F (A is read-only) and factor F once. Solve for x. Then repeat 2 or 3 times:
compute r = b &minus; A&middot;x with <code>residual</code>, using the original A and b; solve
A&middot;d = r with the same factors; add d to x. <code>solve</code> expects numbers of ordinary
size, but r is tiny. So let s be the largest |r[i]|. If s is zero, x is already exact: stop.
Otherwise, before calling <code>solve</code>, divide r by s and set to zero any entry whose size is
then below 10<sup>&minus;6</sup>. Multiply d by s when you add it to x. Because
<code>residual</code> computes r in 8 digits (and only then stores it in 4), the corrections
converge on the exact solution.</p>`,
  ],
  notes: {
    syntax: [
      {
        id: 'break-logic', manual: 'control',
        html: `<code>break</code> leaves the innermost loop. Conditions can be joined with
<code>and</code> and <code>or</code>, and reversed with <code>not</code>; write <code>elif</code>
for a second test after an <code>if</code>.`,
        code: `for k in range(len(b)):
    if abs(r[k]) < 0.001 and k > 1:
        break
    d[k] = r[k]`,
      },
    ],
    tips: [
      {
        id: 'copy-a', on: 'compile-error', source: '(^|\\n)[ \\t]*factor\\s*\\(\\s*A\\s*[,)[]',
        html: `<code>A</code> and <code>b</code> are read-only in this job, and
<code>factor</code> writes over the matrix it is given. Copy A into F and factor F.`,
      },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: ['factor', 'solve', 'gsolve', 'residual'], dims: ['n'],
  routines: [{
    name: 'refine',
    params: [matrix('A', 'in'), vector('b', 'in'), vector('x', 'out'), matrix('F', 'scratch'), vector('p', 'scratch', ['n'], 'int'),
      vector('r', 'scratch'), vector('d', 'scratch'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'well-behaved', dims: { n: 3 }, inputs: { A: [[4, 1, 2], [1, 5, 1], [2, 1, 6]], b: [1.234, 5.678, 9.012] } },
      { name: 'sensitive, 2 by 2', dims: { n: 2 }, inputs: { A: [[-3.78, 1.54], [2.66, -1.05]], b: [3.43, 0.722] } },
      { name: 'sensitive, 3 by 3', dims: { n: 3 }, inputs: { A: [[-6.27, -6.17, -6.63], [-1.89, -9.34, -3.34], [9.09, -7.72, 7]], b: [4.09, -5.94, -8] } },
      { name: 'old numbers in x', dims: { n: 2 }, inputs: { A: [[2.5, 1.5], [1, 3]], b: [1, 2], x: [6, 6] } },
      { name: 'b all zero', dims: { n: 3 }, inputs: { A: [[-6.27, -6.17, -6.63], [-1.89, -9.34, -3.34], [9.09, -7.72, 7]], b: [0, 0, 0] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(3, 7);
      decks.push({ name: randomName(decks, n), dims: { n }, inputs: { A: randCond(rng, n, 100, REF_KMAX), b: randVec(rng, n) } });
    }
    return decks;
  },
  check(test, mem, info) {
    const xs = ref.solve(info.loaded.A, info.loaded.b);
    const big = ref.normInf(xs);
    const err = ref.normInf(ref.sub(mem.x, xs));
    if (big === 0) return err === 0 ? verdict(0, REF_TOL, REF_LABEL) : { ok: false, message: 'b is zero, so every entry of x must be zero' };
    return verdict(err / big, REF_TOL, REF_LABEL);
  },
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 2284, size: 18, error: 0.336 },
  reference: {
    refine: `# Bureau standard routine: makes four corrections, needed or not, stopping early only when the residual is exactly zero
n = len(b)
for i in range(n):
    F[i, :] = A[i, :]
factor(F, p)
solve(F, p, b, x, w)
for t in range(4):
    residual(A, x, b, r)
    s = 0
    for i in range(n):
        s = max(s, abs(r[i]))
    if s == 0:
        break
    for i in range(n):
        r[i] = r[i] / s
        if abs(r[i]) < 1e-6:
            r[i] = 0
    solve(F, p, r, d, w)
    x[:] = x + s * d
`,
  },
  solutions: {
    intended: { sources: { refine: SRC.refine }, expect: 'pass' },
    naive: { sources: { refine: `n = len(b)\nfor i in range(n):\n    F[i, :] = A[i, :]\nfactor(F, p)\nsolve(F, p, b, x, w)\n` }, expect: 'fail', failsOn: 'sensitive, 2 by 2' },
    'four-figure residual': {
      sources: { refine: SRC.refine.replace('    residual(A, x, b, r)\n', '    for i in range(n):\n        r[i] = b[i] - dot(A[i, :], x)\n') },
      expect: 'fail', failsOn: 'sensitive, 2 by 2',
    },
    'substitutions in the accumulator': {
      // factor as usual, then both substitutions with eight-figure sums: the factors' rounding remains
      sources: { refine: `n = len(b)\nfor i in range(n):\n    F[i, :] = A[i, :]\nfactor(F, p)\nfor i in range(n):\n    acc = b[p[i]] - dot(F[i, :i], w[:i])\n    w[i] = acc\nfor i in range(n - 1, -1, -1):\n    acc = w[i] - dot(F[i, i + 1:n], x[i + 1:n])\n    x[i] = acc / F[i, i]\n` },
      expect: 'fail', failsOn: 'sensitive, 2 by 2',
    },
    'one correction': {
      sources: { refine: SRC.refine.replace('for t in range(2):', 'for t in range(1):') },
      expect: 'pass',
    },
    'until the correction vanishes': {
      sources: { refine: SRC.refine.replace('for t in range(2):\n', 'for t in range(10):\n').replace('    x[:] = x + s * d\n', '    x[:] = x + s * d\n    big = 0\n    for i in range(n):\n        big = max(big, abs(s * d[i]))\n    if big == 0:\n        break\n') },
      expect: 'pass',
    },
  },
};

// ----------------------------------------------------------------------------- 3.3 SUSPECT

const SUS_FACTOR = 3;
const SUS_PER = 30; // cycles per n²
const SUS_BASE = 100;

/** The Bureau's filing of A's factors: float64 elimination with row exchanges, to four figures. */
function bureauFactors(A) {
  const { LU, perm } = ref.lu(A);
  return { F: LU.map((row) => row.map(r4)), p: perm.slice() };
}

/** Order code for y = A⁻¹x with the filed factors (w is scratch); for the controls. */
const SOLVE_Y = `for i in range(n):
    w[i] = x[p[i]]
for i in range(n):
    w[i] = w[i] - dot(F[i, :i], w[:i])
for i in range(n - 1, -1, -1):
    y[i] = (w[i] - dot(F[i, i + 1:n], y[i + 1:n])) / F[i, i]
t = 0
for i in range(n):
    t = t + abs(y[i])
`;
const indent = (src, k) => src.split('\n').map((l) => (l ? ' '.repeat(k) + l : l)).join('\n');
const NORM_A = (src) => src.split('x[:] = 1 / n')[0];

function susDeck(name, A) {
  const n = A.length;
  return { name, dims: { n }, inputs: { A, ...bureauFactors(A) }, cycleCap: SUS_PER * n * n + SUS_BASE };
}

export const suspect = {
  id: 'suspect', chapter: 3, order: 3, title: 'SUSPECT',
  brief: card({
    ret: `Return <code>kappa</code>, an estimate of &kappa; = &Vert;A&Vert;&middot;&Vert;A<sup>&minus;1</sup>&Vert;
within a factor of ${SUS_FACTOR} either way, where &Vert;M&Vert; is the largest column sum of the
sizes of M's entries.`,
    budget: `At most ${SUS_PER}&middot;n&sup2; + ${SUS_BASE} cycles per deck (48,100 for
n = 40).`,
    given: `<code>A</code>, <code>n</code> by <code>n</code>, where <code>n</code> (at most 40) is the
number of equations, not singular, with &kappa;
at most 2000. Every number is zero or between 10<sup>&minus;4</sup> and 10<sup>4</sup> in size.
<code>F</code> (<code>n</code> by <code>n</code>) and <code>p</code> (<code>n</code> integers), the
factors of A as filed by the Bureau: L&middot;U = A with its rows taken in the order p[0], &hellip;,
p[n&minus;1], with each entry of L and U rounded to 4 digits. F holds the multipliers of L below its
diagonal and U on and above the diagonal. L's diagonal entries are all 1 and are not stored.
<code>A</code>, <code>F</code> and <code>p</code> are read-only. <code>x</code>, <code>y</code>,
<code>z</code> and <code>w</code> (<code>n</code> numbers each) are scratch for your own use.`,
    accept: `on every deck, |log<sub>10</sub>(kappa / &kappa;)| &le; log<sub>10</sub>&nbsp;${SUS_FACTOR}.
No estimate this cheap is right for every possible matrix. The decks are the matrices the Bureau
has on file, and your estimate is judged on those.`,
    acceptPlain: `<code>kappa</code> must lie between &kappa;/${SUS_FACTOR} and
${SUS_FACTOR}&kappa; on every deck.`,
    note: `Once accepted, this routine is filed in the library as
<code>kappa = suspect(A, F, p, x, y, z, w)</code>.`,
    from: 'Bureau, the Director',
    body: `<p>Before a client's equations go on the machine, I want a number that says how far to
trust the answer. For A&middot;x = b, a small relative change in b or in A can be magnified in x by
up to about &kappa;. With 4 digits, expect to lose about log<sub>10</sub>&nbsp;&kappa; of them. That
is the worst case; most answers do better.</p>
<p>The equations will already have been factored, and the estimate must cost little more than a
few solves.</p>`,
    acceptedNote: `Filed in the library as <code>kappa = suspect(A, F, p, x, y, z, w)</code>.`,
  }),
  hints: [
    `<p>&Vert;A&Vert; costs about n&sup2; cycles: add the sizes in each column and take the
largest sum. &Vert;A<sup>&minus;1</sup>&Vert; is the largest column sum of the inverse. Computing
every column takes n solves, which is over the limit for large n. One
solve A&middot;y = c gives &Vert;y&Vert;/&Vert;c&Vert;, which is never larger than
&Vert;A<sup>&minus;1</sup>&Vert;. On <em>nearly equal rows</em> (A = [[&minus;0.99, 1], [&minus;1,
1]]), c = (1, 1) gives y = (0, 1), a ratio of 0.5, while &Vert;A<sup>&minus;1</sup>&Vert; is 200.
The choice of c matters.</p>`,
    `<p>The best c is the unit vector e<sub>j</sub> (1 in place j, 0 elsewhere) for the column j of
A<sup>&minus;1</sup> with the largest sum. To find j, look at how &Vert;y&Vert; changes as c moves
toward each e<sub>j</sub>. Let s be the vector of signs of y. Then &Vert;y&Vert; = s&middot;y =
s&middot;A<sup>&minus;1</sup>c = (A<sup>&minus;ᵀ</sup>s)&middot;c. So z = A<sup>&minus;ᵀ</sup>s gives
that rate of change for every j at once. Find z with one solve of the transposed equations
Aᵀ&middot;z = s. The largest |z[j]| gives the next column to try.</p>`,
    `<p>To solve A&middot;y = c with the factors: set w[i] = c[p[i]], solve with L from the top
down, then with U from the bottom up. To solve Aᵀ&middot;z = s: solve with Uᵀ from the top down
(column i of U is row i of Uᵀ), then with Lᵀ from the bottom up, then put the result back in the
original order, z[p[i]] = its entry i. The search: start with c = (1/n, &hellip;, 1/n). Solve
A&middot;y = c and note &Vert;y&Vert;. Take s = the signs of y, solve Aᵀ&middot;z = s, and find the
j where |z[j]| is largest. Stop if |z[j]| &le; z&middot;c, or if &Vert;y&Vert; did not grow;
otherwise set c = e<sub>j</sub> and repeat. Two or three rounds are usually enough; stop after
5 in any case. The search can stop at the wrong column when no early guess points to it (deck
<em>symmetric, 1 and 0.98</em>). So finish with one more solve, for c[i] =
&plusmn;(1 + i/(n&minus;1)) with alternating signs (c = (1) when n = 1), and use
2&Vert;y&Vert;/(3n) if that is larger. kappa is &Vert;A&Vert; times the largest
value found.</p>`,
  ],
  notes: {
    syntax: [
      {
        id: 'sign', manual: 'builtins',
        html: `<code>sign(x)</code> is the integer 1 when x &ge; 0 (so <code>sign(0)</code> is 1)
and &minus;1 when x &lt; 0. It costs no cycles.`,
        code: `t = sign(z[0])          # 1 or -1
w[0] = t * abs(w[0])    # w[0] with the sign of z[0]
kappa = abs(w[0])
return kappa            # suspect ends by handing back kappa`,
      },
    ],
    tips: [
      {
        id: 'over-limit', on: 'fault', kind: 'cycle-cap',
        html: `This deck allows ${SUS_PER}&middot;n&sup2; + ${SUS_BASE} cycles. A solve with the
factors costs about 2&middot;n&sup2; cycles, so there is room for about a dozen solves: not one for
each column of A<sup>&minus;1</sup>.`,
      },
    ],
  },
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n'],
  routines: [{
    name: 'suspect',
    params: [matrix('A', 'in'), matrix('F', 'in'), vector('p', 'in', ['n'], 'int'), scalar('kappa', 'out'),
      vector('x', 'scratch'), vector('y', 'scratch'), vector('z', 'scratch'), vector('w', 'scratch')],
    starter: '',
  }],
  tests(rng) {
    const n8 = 8;
    const noSmallPivot = Array.from({ length: n8 }, (_, i) => Array.from({ length: n8 }, (_, j) => (j === i ? 1 : j > i ? -1 : 0)));
    const decks = [
      susDeck('two by two', [[2, 1], [1, 3]]),
      susDeck('nearly equal rows', [[-0.99, 1], [-1, 1]]),
      susDeck('first entry 0.01', [[0.01, 0.99, 0.99, -0.99], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]),
      susDeck('every pivot 1, n = 8', noSmallPivot),
      susDeck('random, n = 40', randCond(rng, 40, 50, 2000)),
      susDeck('symmetric, 1 and 0.98', [[1, 0.98], [0.98, 1]]),
      susDeck('diagonal 1, 0.001, 1', [[1, 0, 0], [0, 0.001, 0], [0, 0, 1]]),
    ];
    {
      // one equation written a hundred times too small: its column of the inverse dominates
      const B = randCond(rng, 6, 5, 20);
      const k = rng.int(1, 4);
      decks.push(susDeck('one row scaled by 0.01', B.map((row, i) => (i === k ? row.map((v) => r4(v / 100)) : row))));
    }
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(5, 20);
      decks.push(susDeck(randomName(decks, n), randCond(rng, n, 10, 2000)));
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.kappa === undefined) return { ok: false, message: 'suspect did not return kappa: end it with return kappa' };
    if (!(mem.kappa > 0)) return { ok: false, message: 'kappa must be a positive number' };
    const k = ref.cond1(info.loaded.A);
    return verdict(Math.abs(Math.log10(mem.kappa / k)), Math.log10(SUS_FACTOR), `log10 of the factor between kappa and the exact κ (a factor of ${SUS_FACTOR} is ${Math.log10(SUS_FACTOR).toFixed(2)})`);
  },
  par: { cycles: 25710, size: 50, error: 0.101 },
  reference: {
    suspect: `# Bureau standard routine: divides through by the pivot term by term in the solve with U
n = len(p)
anorm = 0
for j in range(n):
    s = 0
    for i in range(n):
        s = s + abs(A[i, j])
    anorm = max(anorm, s)
x[:] = 1 / n
est = 0
last = 0
for it in range(1, 7):
    if it == 6:
        last = 1
    if last == 1:
        s = 1
        for i in range(n):
            x[i] = s * (1 + i / max(1, n - 1))
            s = -s
    for i in range(n):
        w[i] = x[p[i]]
    for i in range(n):
        w[i] = w[i] - dot(F[i, :i], w[:i])
    for i in range(n - 1, -1, -1):
        y[i] = w[i] / F[i, i] - dot(F[i, i + 1:n] / F[i, i], y[i + 1:n])
    t = 0
    for i in range(n):
        t = t + abs(y[i])
    if last == 1:
        est = max(est, 2 * t / (3 * n))
        break
    if it > 1 and t <= est:
        last = 1
    else:
        est = t
        for i in range(n):
            w[i] = sign(y[i])
        for i in range(n):
            w[i] = (w[i] - dot(F[:i, i], w[:i])) / F[i, i]
        for i in range(n - 1, -1, -1):
            w[i] = w[i] - dot(F[i + 1:n, i], w[i + 1:n])
        for i in range(n):
            z[p[i]] = w[i]
        j = 0
        for i in range(1, n):
            if abs(z[i]) > abs(z[j]):
                j = i
        if abs(z[j]) <= dot(z, x):
            last = 1
        else:
            x[:] = 0
            x[j] = 1
kappa = anorm * est
return kappa
`,
  },
  solutions: {
    intended: { sources: { suspect: SRC.suspect }, expect: 'pass' },
    'every column': {
      sources: { suspect: NORM_A(SRC.suspect) + `est = 0\nfor j in range(n):\n    x[:] = 0\n    x[j] = 1\n` + indent(SOLVE_Y, 4) + `    est = max(est, t)\nkappa = anorm * est\nreturn kappa\n` },
      expect: 'fail', failsOn: 'random, n = 40',
    },
    'all ones': {
      sources: { suspect: NORM_A(SRC.suspect) + `x[:] = 1 / n\n` + SOLVE_Y + `kappa = anorm * t\nreturn kappa\n` },
      expect: 'fail', failsOn: 'nearly equal rows',
    },
    'ones and alternate signs': {
      sources: { suspect: NORM_A(SRC.suspect) + `est = 0\nfor it in range(1, 3):\n    s = 1\n    for i in range(n):\n        x[i] = s\n        if it == 2:\n            s = -s\n` + indent(SOLVE_Y, 4) + `    est = max(est, t / n)\nkappa = anorm * est\nreturn kappa\n` },
      expect: 'fail', failsOn: 'first entry 0.01',
    },
    'smallest pivot': {
      sources: { suspect: NORM_A(SRC.suspect) + `u = abs(F[0, 0])\nfor i in range(1, n):\n    u = min(u, abs(F[i, i]))\nkappa = anorm / u\nreturn kappa\n` },
      expect: 'fail', failsOn: 'every pivot 1, n = 8',
    },
    'the last column, doubled': {
      sources: { suspect: NORM_A(SRC.suspect) + `x[:] = 0\nx[n - 1] = 1\n` + SOLVE_Y + `kappa = 2 * anorm * t\nreturn kappa\n` },
      expect: 'fail', failsOn: 'diagonal 1, 0.001, 1',
    },
    'search without the final check': {
      sources: { suspect: SRC.suspect.replace('    if it == 6:\n        last = 1\n', '    if it == 6:\n        break\n').replace('    if last == 1:\n        s = 1\n', '    if last == 1:\n        break\n    if last == 2:\n        s = 1\n') },
      expect: 'fail', failsOn: 'symmetric, 1 and 0.98',
    },
  },
};

export const jobs = [residue, refine, suspect];
