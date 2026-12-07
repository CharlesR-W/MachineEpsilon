// Chapter 3 · Accuracy and conditioning (Mark II, 4 digits, vector unit and double-length accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';

const P = 4;

export const chapter = {
  id: 'ch3', number: 3, title: 'Accuracy and conditioning', machine: 'Mark II', precision: P,
  intro: `<p>Measuring and improving the accuracy of a computed solution, and estimating the condition number, which bounds how much errors in A and b can grow in the solution. The machine gains <code>acc</code>, a register that keeps 8 significant digits.</p>`,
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
    summary: 'Compute the residual b − A·x accurately',
    task: `Set r to the residual b &minus; A&middot;x: r[i] = b[i] &minus; A[i, :]&middot;x for every row i.`,
    accept: `Each r[i] within ${RES_REL * 100}% of its exact value, plus 10<sup>&minus;6</sup> &times; (|b[i]| + &Sigma;<sub>j</sub> |A[i, j]&middot;x[j]|).`,
    detail: `<p>The allowance also has (n + 1) &times; 10<sup>&minus;300</sup> added, for products smaller than 10<sup>&minus;300</sup>, which the machine stores as 0.</p>`,
  }),
  intro: [
    { name: 'acc',
      text: `A register with 8 significant digits. A statement that assigns to <code>acc</code> is worked in 8 digits, so a product of two 4-digit numbers is exact there; reading <code>acc</code> in any other statement rounds it to 4.`,
      code: `acc = b[0] - A[0, 0] * x[0]   # product exact, sum kept to 8 digits\nacc -= dot(A[0, 1:], x[1:])   # dot is worked in 8 digits too\nr[0] = acc                    # rounded to 4 digits here` },
  ],
  hints: [
    `<p>On <em>nearly balanced</em>, row 0's exact residual is &minus;0.000278, and <code>b[0] - dot(A[0, :], x)</code> gives &minus;0.004. The products 1.234 &times; (&minus;5.493) = &minus;6.778362 and 2.345 &times; 5.312 = 12.45664 are stored as &minus;6.778 and 12.46, and those two roundings add up to 0.0037.</p>`,
    `<p>The digits are lost when each product is rounded to 4 digits, so no order of the additions brings them back. Each product and the running sum have to be kept in 8 digits until r[i] is stored.</p>`,
    `<p>This is computing the residual in extended precision. For each row: <code>acc = b[i] - dot(A[i, :], x)</code>, then <code>r[i] = acc</code>. Storing a product in a variable first, or computing the dot product in <code>acc</code> and subtracting it from b[i] outside, rounds it to 4 digits again.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['m', 'n'],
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
    return verdict(worst, 1, 'the worst error in r[i], in multiples of its allowance,');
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
const REF_LABEL = 'the largest error in x, as a fraction of the largest |exact x[j]|,';
const REF_KMAX = 300;

export const refine = {
  id: 'refine', chapter: 3, order: 2, title: 'REFINE',
  brief: card({
    summary: 'Solve A·x = b with x right to 0.1% of its largest entry',
    task: `Solve A&middot;x = b for <code>x</code>.`,
    accept: `Every |x[i] &minus; exact x[i]| &le; ${REF_TOL} &times; the largest |exact x[j]|.`,
    detail: `<p>The condition number &kappa; = &Vert;A&Vert;&middot;&Vert;A<sup>&minus;1</sup>&Vert; is at most ${REF_KMAX}, where &Vert;M&Vert; is the 1-norm, the largest column sum of |M[i, j]|. No entry of the exact solution is larger than 10<sup>6</sup>.</p>`,
  }),
  intro: [
    { name: 'residual(A, x, b, r)',
      text: `The RESIDUE routine: sets r to b &minus; A&middot;x, each row worked in 8 digits.`,
      code: `residual(A, x, b, r)` },
  ],
  hints: [
    `<p>On <em>sensitive, 2 by 2</em>, <code>factor</code> and <code>solve</code> give an x that is wrong in its 2nd or 3rd digit. Its residual r, from <code>residual</code>, is small but not zero.</p>`,
    `<p>If the exact solution is x + d, then A&middot;d = r. With the LU factors of A already in F and p, d costs one more <code>solve</code>, and adding it to x removes most of the error.</p>`,
    `<p>This is iterative refinement. Copy A into F, <code>factor(F, p)</code> and solve for x. Then 2 or 3 times: <code>residual(A, x, b, r)</code>; s = max |r[i]| (stop if s = 0); divide r by s, so that <code>solve</code> gets numbers of ordinary size, and set to 0 each r[i] with |r[i]| &lt; 10<sup>&minus;6</sup>; <code>solve(F, p, r, d, w)</code>; add s&middot;d to x.</p>`,
  ],
  precision: P, features: ['acc'], library: ['factor', 'solve', 'gsolve', 'residual'], dims: ['n'],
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
    if (big === 0) return err === 0 ? verdict(0, REF_TOL, REF_LABEL) : { ok: false, message: 'b is 0, so x must be 0' };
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
    summary: 'Estimate the condition number of a matrix',
    task: `Return <code>kappa</code>, an estimate of the condition number &kappa; = &Vert;A&Vert;&middot;&Vert;A<sup>&minus;1</sup>&Vert; in the 1-norm, where &Vert;M&Vert; is the largest column sum of |M[i, j]|.`,
    accept: `Between &kappa;/${SUS_FACTOR} and ${SUS_FACTOR}&kappa;.`,
    limit: `${SUS_PER}&middot;n&sup2; + ${SUS_BASE} cycles per test: 48,100 for n = 40.`,
    inputs: `F and p hold the LU factors of A in the layout <code>factor</code> leaves, each entry rounded to 4 digits.`,
    detail: `<p>Row i of L&middot;U is row p[i] of A, up to that rounding. F holds U on and above the diagonal and L below it; L's diagonal is 1 and not stored. &kappa; &le; 2000.</p>`,
  }),
  intro: [
    { name: 'sign(x)',
      text: `The int 1 if x &ge; 0, &minus;1 if x &lt; 0. <code>sign(0)</code> is 1, not 0 as in NumPy. Free.`,
      code: `t = sign(y[0])     # 1 or -1\nkappa = t * y[0]   # |y[0]|\nreturn kappa` },
  ],
  hints: [
    `<p>One solve A&middot;y = c gives &Vert;y&Vert;/&Vert;c&Vert; &le; &Vert;A<sup>&minus;1</sup>&Vert;, but c matters: on <em>nearly equal rows</em> (A = [[&minus;0.99, 1], [&minus;1, 1]]), c = (1, 1) gives y = (0, 1), a ratio of 0.5, while &Vert;A<sup>&minus;1</sup>&Vert; = 200. Solving for every column of A<sup>&minus;1</sup> goes over the limit on <em>random, n = 40</em>.</p>`,
    `<p>The best c is e<sub>j</sub> for the column j of A<sup>&minus;1</sup> with the largest sum of |entries|. The solution z of A&#7488;&middot;z = sign(y) is the gradient of &Vert;y&Vert; with respect to c: start from c[i] = 1/n, move to c = e<sub>j</sub> for the largest |z[j]|, and stop when |z[j]| &le; z&middot;c, when &Vert;y&Vert; does not grow, or after 5 rounds.</p>`,
    `<p>This is Hager's condition estimator, with Higham's extra test vector at the end. With the LU factors, A&middot;y = c is w[i] = c[p[i]], then L from the top down, then U from the bottom up; A&#7488;&middot;z = sign(y) is U&#7488; from the top down, L&#7488; from the bottom up, then z[p[i]] = w[i]. On <em>symmetric, 1 and 0.98</em> (&kappa; = 99) the search stops at its starting c with an estimate of 1, so finish with one solve for c[i] = &plusmn;(1 + i/(n&minus;1)), signs alternating (c = (1) when n = 1), keep 2&Vert;y&Vert;/(3n) if it is larger, and return &Vert;A&Vert; times the largest value.</p>`,
  ],
  precision: P, features: ['acc'], library: [], dims: ['n'],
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
    if (mem.kappa === undefined) return { ok: false, message: 'kappa was not returned: end with return kappa' };
    if (!(mem.kappa > 0)) return { ok: false, message: `kappa is ${mem.kappa}; it must be positive` };
    const k = ref.cond1(info.loaded.A);
    return verdict(Math.abs(Math.log10(mem.kappa / k)), Math.log10(SUS_FACTOR), `|log10(kappa / κ)| (a factor of ${SUS_FACTOR} is ${Math.log10(SUS_FACTOR).toFixed(2)})`);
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
