// Chapter 3 · Trust (Mark II, 4 digits, vector unit and double-length accumulator).
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector, matrix } from './util.js';

const P = 4;

export const chapter = {
  id: 'ch3', number: 3, title: 'Trust', machine: 'Mark II', precision: P,
  intro: `<p>The Mark II has been fitted with a double-length accumulator: one register,
<code>acc</code>, that keeps eight figures where everything else keeps four. It was not cheap,
and the Director would like to know what it is for.</p>
<p>A note on the Bridge Office's influence table. Their drawing office now multiplies the
table by each new load pattern instead of sending us the equations. That costs them n&sup2;
multiplications where a solve with the short elimination costs a few times n, and the answers are
no better. An inverse is worth having when the client wants to read the figures in it. To get
x from A&middot;x = b, solve.</p>
<p>This chapter's clients want to know how far to trust a figure, and some want every figure
right.</p>`,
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
  residual: `for i = 1 to m
  acc = b[i] - dot(A[i, :], x)
  r[i] = acc
`,
  refine: `for i = 1 to n
  F[i, :] = A[i, :]
factor(F, p)
solve(F, p, b, x, w)
for t = 1 to 2
  residual(A, x, b, r)
  s = 0
  for i = 1 to n
    s = max(s, abs(r[i]))
  if s == 0
    break
  for i = 1 to n
    r[i] = r[i] / s
    if abs(r[i]) < 1e-6
      r[i] = 0
  solve(F, p, r, d, w)
  x = x + s * d
`,
  suspect: `anorm = 0
for j = 1 to n
  s = 0
  for i = 1 to n
    s = s + abs(A[i,j])
  anorm = max(anorm, s)
x = 1 / n
est = 0
last = 0
for it = 1 to 6
  if it == 6
    last = 1
  if last == 1
    s = 1
    for i = 1 to n
      x[i] = s * (1 + (i - 1) / max(1, n - 1))
      s = -s
  for i = 1 to n
    w[i] = x[p[i]]
  for i = 1 to n
    w[i] = w[i] - dot(F[i, 1:i-1], w[1:i-1])
  for i = n downto 1
    y[i] = (w[i] - dot(F[i, i+1:n], y[i+1:n])) / F[i,i]
  t = 0
  for i = 1 to n
    t = t + abs(y[i])
  if last == 1
    est = max(est, 2 * t / (3 * n))
    break
  if it > 1 and t <= est
    last = 1
  else
    est = t
    for i = 1 to n
      w[i] = sign(y[i])
    for i = 1 to n
      w[i] = (w[i] - dot(F[1:i-1, i], w[1:i-1])) / F[i,i]
    for i = n downto 1
      w[i] = w[i] - dot(F[i+1:n, i], w[i+1:n])
    for i = 1 to n
      z[p[i]] = w[i]
    j = 1
    for i = 2 to n
      if abs(z[i]) > abs(z[j])
        j = i
    if abs(z[j]) <= dot(z, x)
      last = 1
    else
      x = 0
      x[j] = 1
kappa = anorm * est
`,
};

// ----------------------------------------------------------------------------- 3.1 RESIDUE

const RES_REL = 0.002;
const RES_ABS = 1e-6;
const RES_FLOOR = 1e-300; // the machine flushes anything smaller to nought; allowed once per term

export const residue = {
  id: 'residue', chapter: 3, order: 1, title: 'RESIDUE',
  brief: card({
    from: 'Bureau, checking section',
    body: `<p>The checking section verifies other people's answers. Given equations and a
proposed answer <code>x</code>, it wants the amount by which each equation fails to balance:
r = b &minus; A&middot;x. Most answers we are sent are good ones, so most of these figures are
small.</p>`,
    given: `<code>A</code>, <code>m</code> by <code>n</code> (m, n &le; 8); <code>x</code>, a
column of <code>n</code> figures; <code>b</code>, a column of <code>m</code> figures. No figure
is larger than 10<sup>8</sup> in size.`,
    ret: `<code>r</code>, with r[i] = b[i] &minus; A[i,1]x[1] &minus; &hellip; &minus;
A[i,n]x[n], worked out from the figures exactly as sent.`,
    accept: `for every i, |r[i] &minus; true r[i]| &le; ${RES_REL} &times; |true r[i]| +
10<sup>&minus;6</sup> &times; (|b[i]| + |A[i,1]x[1]| + &hellip; + |A[i,n]x[n]|) +
(n + 1) &times; 10<sup>&minus;300</sup>: a product, or a result, smaller than 10<sup>&minus;300</sup>
is below the smallest figure the machine holds and may come out as nought.`,
    note: `Filed in the library as <code>residual(A, x, b, r)</code>.`,
  }),
  hints: [
    `<p>Run <em>nearly balanced</em> with the drift display on. The figures you were sent are exact,
so the drift of <code>r</code> shows how wrong it is. How many of its figures survive?</p>`,
    `<p>Each product A[i,j]&middot;x[j] has eight figures, and the machine keeps four of them. The
residual is the small difference left when the products nearly cancel <code>b</code>: the
SMALL DIFFERENCE trouble again, except that this time the figures you need were thrown away when
the products were rounded, before the subtraction was even reached. No rearrangement of the
sum brings them back.</p>`,
    `<p>Do the whole of each row in the accumulator: start it at b[i], subtract every product
there, where products are exact (short of underflow) and sums keep eight figures, and round only once, when the
finished figure is stored in r[i]. Rounding the products, or the sum before b[i] is taken off,
loses everything again.</p>`,
  ],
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
      { name: 'figures left on the sheet', dims: { m: 3, n: 3 }, inputs: { A: [[4, 1, 0], [1, 4, 1], [0, 1, 4]], b: [5, 6, 5], x: [1, 1, 1], r: [7, 7, 7] } },
    ];
    // near-solutions of random square systems: x is the exact answer rounded to four figures
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(3, 8);
      const A = randMat(rng, n, n), b = randVec(rng, n, -99.99, 99.99);
      const x = ref.solve(A, b).map(r4);
      decks.push({ name: `checked answer ${k}`, dims: { m: n, n }, inputs: { A, b, x } });
    }
    {
      // more equations than unknowns: x the least-squares answer to four figures
      const A = randMat(rng, 6, 3), b = randVec(rng, 6);
      const At = ref.transpose(A);
      const x = ref.solve(ref.matmul(At, A), ref.matvec(At, b)).map(r4);
      decks.push({ name: 'more equations than unknowns', dims: { m: 6, n: 3 }, inputs: { A, b, x } });
    }
    {
      const n = 5, A = randMat(rng, n, n), b = randVec(rng, n, -99.99, 99.99);
      const s = [1e-3, 1, 1e3, 0.1, 10];
      const As = A.map((row) => row.map((v, j) => r4(v * s[j])));
      const x = ref.solve(As, b).map(r4);
      decks.push({ name: 'mixed units', dims: { m: n, n }, inputs: { A: As, b, x } });
    }
    {
      // figures from far ends of the range: columns scaled by a hundred thousand either way
      const n = 3, A0 = randMat(rng, n, n), b = randVec(rng, n, -99.99, 99.99);
      const s = [1e-5, 1, 1e5];
      const A = A0.map((row) => row.map((v, j) => r4(v * s[j])));
      const x = ref.solve(A, b).map(r4);
      decks.push({ name: 'far apart', dims: { m: n, n }, inputs: { A, b, x } });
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
    return verdict(worst, 1, 'worst error / its allowance');
  },
  limits: { cyclesPerTest: 1e4 },
  par: { cycles: 424, size: 3, error: 0.138 },
  solutions: {
    intended: { sources: { residual: SRC.residual }, expect: 'pass' },
    naive: { sources: { residual: `for i = 1 to m\n  r[i] = b[i] - dot(A[i, :], x)\n` }, expect: 'fail', failsOn: 'nearly balanced' },
    'term by term in the accumulator': {
      sources: { residual: `for i = 1 to m\n  acc = b[i]\n  for j = 1 to n\n    acc = acc - A[i,j] * x[j]\n  r[i] = acc\n` },
      expect: 'pass',
    },
    'rounded products': {
      sources: { residual: `for i = 1 to m\n  acc = b[i]\n  for j = 1 to n\n    t = A[i,j] * x[j]\n    acc = acc - t\n  r[i] = acc\n` },
      expect: 'fail', failsOn: 'nearly balanced',
    },
    'b taken off too late': {
      sources: { residual: `for i = 1 to m\n  acc = dot(A[i, :], x)\n  r[i] = b[i] - acc\n` },
      expect: 'fail', failsOn: 'nearly balanced',
    },
    'compensated sum of rounded products': {
      // LEDGER's carried correction: exact additions, but the products are still rounded
      sources: { residual: `for i = 1 to m\n  s = b[i]\n  c = 0\n  for j = 1 to n\n    y = -(A[i,j] * x[j]) - c\n    t = s + y\n    c = (t - s) - y\n    s = t\n  r[i] = s\n` },
      expect: 'fail', failsOn: 'nearly balanced',
    },
    'one accumulator for every row': {
      sources: { residual: `for i = 1 to m\n  acc = acc + b[i] - dot(A[i, :], x)\n  r[i] = acc\n` },
      expect: 'fail', failsOn: 'a rough answer',
    },
  },
};

// ----------------------------------------------------------------------------- 3.2 REFINE

const REF_TOL = 1e-3;
const REF_KMAX = 300;

export const refine = {
  id: 'refine', chapter: 3, order: 2, title: 'REFINE',
  brief: card({
    from: 'National Physical Laboratory, standards division',
    body: `<p>Calibration equations. Our figures are exact as written, and we want the answer
as near right as four figures allow: every figure of it correct to within a thousandth part of
the largest, not merely an answer that balances the equations. These equations are touchy: a change in the last figure of one coefficient can move
the answer in its second or third figure.</p>
<p><code>A</code> and <code>b</code> are to be left as sent. <code>F</code>, <code>p</code>,
<code>r</code>, <code>d</code> and <code>w</code> are yours.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 7), with
&Vert;A&Vert;&middot;&Vert;A<sup>&minus;1</sup>&Vert; at most ${REF_KMAX} (largest column sum of
sizes, for both); <code>b</code>, a column of <code>n</code> figures. Every figure is zero or
between 10<sup>&minus;4</sup> and 10<sup>4</sup> in size, and no figure of the true answer is
larger than 10<sup>6</sup>.`,
    ret: `<code>x</code>, the solution of A&middot;x = b.`,
    accept: `|x[i] &minus; true x[i]| &le; ${REF_TOL} &times; (largest |true x[j]|) for every i,
where true x is the exact solution of the equations as sent.`,
    note: `Library available: <code>factor</code>, <code>solve</code>, <code>gsolve</code>,
<code>residual</code>. Filed as <code>refine(A, b, x, F, p, r, d, w)</code>.`,
  }),
  hints: [
    `<p>Your answer to <em>touchy</em> balances its equations well enough for SMALL PIVOT. Hand it
to your RESIDUE routine all the same: is the residual zero?</p>`,
    `<p>If x is out by an amount d, then A&middot;d = b &minus; A&middot;x, the residual. You already
hold the factors of A, so that costs only one more solve. The new d is no more exact than the
old x was, but it is a small figure, and its error is a small part of a small figure.</p>`,
    `<p>Copy A into F and factor F once. Solve for x. Then, a few times over: compute the residual
of x against the original A and b in the accumulator, solve A&middot;d = r with the same factors,
and add d to x. <code>solve</code> was promised figures of ordinary size, and a residual is tiny,
so divide r by its largest figure first (setting to nought any that fall below a millionth),
and multiply d by the same amount when adding it. A residual worked to four figures is mostly rounding and the corrections are
noise; it is the eight-figure residual that makes the corrections converge on the true
answer.</p>`,
  ],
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
      { name: 'touchy', dims: { n: 2 }, inputs: { A: [[-3.78, 1.54], [2.66, -1.05]], b: [3.43, 0.722] } },
      { name: 'touchier', dims: { n: 3 }, inputs: { A: [[-6.27, -6.17, -6.63], [-1.89, -9.34, -3.34], [9.09, -7.72, 7]], b: [4.09, -5.94, -8] } },
      { name: 'figures left on the sheet', dims: { n: 2 }, inputs: { A: [[2.5, 1.5], [1, 3]], b: [1, 2], x: [6, 6] } },
      { name: 'nothing to measure', dims: { n: 3 }, inputs: { A: [[-6.27, -6.17, -6.63], [-1.89, -9.34, -3.34], [9.09, -7.72, 7]], b: [0, 0, 0] } },
    ];
    for (let k = 1; k <= 5; k++) {
      const n = rng.int(3, 7);
      decks.push({ name: `calibration ${k}`, dims: { n }, inputs: { A: randCond(rng, n, 100, REF_KMAX), b: randVec(rng, n) } });
    }
    return decks;
  },
  check(test, mem, info) {
    const xs = ref.solve(info.loaded.A, info.loaded.b);
    const big = ref.normInf(xs);
    const err = ref.normInf(ref.sub(mem.x, xs));
    if (big === 0) return err === 0 ? { quantity: 0, tolerance: REF_TOL, label: 'error / largest |x|' } : { ok: false, message: 'b is zero, so x must be zero' };
    return verdict(err / big, REF_TOL, 'worst error / largest |true x|');
  },
  limits: { cyclesPerTest: 2e4 },
  par: { cycles: 2284, size: 17, error: 0.336 },
  solutions: {
    intended: { sources: { refine: SRC.refine }, expect: 'pass' },
    naive: { sources: { refine: `for i = 1 to n\n  F[i, :] = A[i, :]\nfactor(F, p)\nsolve(F, p, b, x, w)\n` }, expect: 'fail', failsOn: 'touchy' },
    'four-figure residual': {
      sources: { refine: SRC.refine.replace('  residual(A, x, b, r)\n', '  for i = 1 to n\n    r[i] = b[i] - dot(A[i, :], x)\n') },
      expect: 'fail', failsOn: 'touchy',
    },
    'substitutions in the accumulator': {
      // factor as usual, then both substitutions with eight-figure sums: the factors' rounding remains
      sources: { refine: `for i = 1 to n\n  F[i, :] = A[i, :]\nfactor(F, p)\nfor i = 1 to n\n  acc = b[p[i]] - dot(F[i, 1:i-1], w[1:i-1])\n  w[i] = acc\nfor i = n downto 1\n  acc = w[i] - dot(F[i, i+1:n], x[i+1:n])\n  x[i] = acc / F[i,i]\n` },
      expect: 'fail', failsOn: 'touchy',
    },
    'one correction': {
      sources: { refine: SRC.refine.replace('for t = 1 to 2', 'for t = 1 to 1') },
      expect: 'pass',
    },
    'until the correction vanishes': {
      sources: { refine: SRC.refine.replace('for t = 1 to 2\n', 'for t = 1 to 10\n').replace('  x = x + s * d\n', '  x = x + s * d\n  big = 0\n  for i = 1 to n\n    big = max(big, abs(s * d[i]))\n  if big == 0\n    break\n') },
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
  return { F: LU.map((row) => row.map(r4)), p: perm.map((i) => i + 1) };
}

/** Order code for y = A⁻¹x with the filed factors (w is scratch); for the controls. */
const SOLVE_Y = `for i = 1 to n
  w[i] = x[p[i]]
for i = 1 to n
  w[i] = w[i] - dot(F[i, 1:i-1], w[1:i-1])
for i = n downto 1
  y[i] = (w[i] - dot(F[i, i+1:n], y[i+1:n])) / F[i,i]
t = 0
for i = 1 to n
  t = t + abs(y[i])
`;
const indent = (src, k) => src.split('\n').map((l) => (l ? ' '.repeat(k) + l : l)).join('\n');
const NORM_A = (src) => src.split('x = 1 / n')[0];

function susDeck(name, A) {
  const n = A.length;
  return { name, dims: { n }, inputs: { A, ...bureauFactors(A) }, cycleCap: SUS_PER * n * n + SUS_BASE };
}

export const suspect = {
  id: 'suspect', chapter: 3, order: 3, title: 'SUSPECT',
  brief: card({
    from: 'Bureau, the Director',
    body: `<p>Before a client's equations go on the machine, I want a figure that says how far to
trust what comes off it. For equations A&middot;x = b, the worst case is this: a small relative
change in b, or in A, can be magnified in x by up to about</p>
<p class="formula">&kappa; = &Vert;A&Vert;&middot;&Vert;A<sup>&minus;1</sup>&Vert;,</p>
<p>where &Vert;M&Vert; is the largest column sum of the sizes of M's entries. With four figures,
expect to lose about log<sub>10</sub>&nbsp;&kappa; of them. It is a warning, not a forecast:
most answers do better.</p>
<p>The equations will already have been factored by the time you see them, and the figure must
cost little more than a few solves: ${SUS_PER}&middot;n&sup2; + ${SUS_BASE} cycles at most.</p>`,
    given: `<code>A</code>, <code>n</code> by <code>n</code> (n &le; 40), not singular, with
&kappa; at most 2000; every figure zero or between 10<sup>&minus;4</sup> and 10<sup>4</sup> in
size. <code>F</code> and <code>p</code>, its factors as filed by the Bureau: the rows of A in
the order p[1], &hellip;, p[n] equal L&middot;U to four figures, with the multipliers of L below
the diagonal of F (L's diagonal is all 1, not stored) and U on and above it.`,
    ret: `<code>kappa</code>, an estimate of &kappa;.`,
    accept: `on every table in the Bureau's file (the decks), kappa within a factor of
${SUS_FACTOR} of &kappa;, either way: |log<sub>10</sub>(kappa/&kappa;)| &le;
log<sub>10</sub>&nbsp;${SUS_FACTOR}; and the deck takes at most ${SUS_PER}&middot;n&sup2; +
${SUS_BASE} cycles. No figure this cheap is right for every table there could be; the file is
the Bureau's record of the tables that have come in, and it is the standard yours is held to.`,
    note: `Filed as <code>suspect(A, F, p, kappa, x, y, z, w)</code>.`,
  }),
  hints: [
    `<p>&Vert;A&Vert; is cheap. &Vert;A<sup>&minus;1</sup>&Vert; is the largest column total of
the inverse, and you cannot afford to compute every column. One solve A&middot;y = c gives
&Vert;y&Vert;/&Vert;c&Vert;, which never exceeds &Vert;A<sup>&minus;1</sup>&Vert;. Try a c of
all ones on <em>nines</em>, by hand, and see why it can fall far short.</p>`,
    `<p>The best c is the unit vector e<sub>j</sub> that picks out the largest column. To find j,
ask how the total &Vert;y&Vert; would change if c moved toward each e<sub>j</sub>. With
s = the signs of y, the total is s&middot;y = s&middot;A<sup>&minus;1</sup>c =
(A<sup>&minus;ᵀ</sup>s)&middot;c, so z = A<sup>&minus;ᵀ</sup>s, one solve with the transposed
equations, gives that rate for every j at once.</p>`,
    `<p>Start with c = (1/n, &hellip;, 1/n). Solve A&middot;y = c; note &Vert;y&Vert;. Take s =
signs of y, solve Aᵀ&middot;z = s, and find the j where |z[j]| is largest. If |z[j]| is no
larger than z&middot;c, stop; otherwise set c = e<sub>j</sub> and go round again, stopping too when
&Vert;y&Vert; stops growing. Two or three rounds usually suffice. For Aᵀ, the factors give
Aᵀ = Uᵀ&middot;Lᵀ with the rows reordered: solve Uᵀ downward (U's column i is row i of Uᵀ), Lᵀ
upward, then put the result back in the original order, z[p[i]] = the i-th figure. The search
can stop on the wrong column when every early guess misses it (try <em>a near twin</em>), so
finish with one more solve, for c with alternating signs and growing sizes,
c[i] = &plusmn;(1 + (i&minus;1)/(n&minus;1)), and take 2&Vert;y&Vert;/(3n) if that is larger. The
answer is &Vert;A&Vert; times the largest figure found.</p>`,
  ],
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
      susDeck('two by hand', [[2, 1], [1, 3]]),
      susDeck('nines', [[-0.99, 1], [-1, 1]]),
      susDeck('a row of nines', [[0.01, 0.99, 0.99, -0.99], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]),
      susDeck('no small pivot', noSmallPivot),
      susDeck('forty by forty', randCond(rng, 40, 50, 2000)),
      susDeck('a near twin', [[1, 0.98], [0.98, 1]]),
      susDeck('one weak equation', [[1, 0, 0], [0, 0.001, 0], [0, 0, 1]]),
    ];
    {
      // one equation written a hundred times too small: its column of the inverse dominates
      const B = randCond(rng, 6, 5, 20);
      const k = rng.int(1, 4);
      decks.push(susDeck('a weak equation among strong', B.map((row, i) => (i === k ? row.map((v) => r4(v / 100)) : row))));
    }
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(5, 20);
      decks.push(susDeck(`client ${k}`, randCond(rng, n, 10, 2000)));
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.kappa === undefined) return { ok: false, message: 'kappa was never given a value' };
    if (!(mem.kappa > 0)) return { ok: false, message: 'kappa must be a positive figure' };
    const k = ref.cond1(info.loaded.A);
    return verdict(Math.abs(Math.log10(mem.kappa / k)), Math.log10(SUS_FACTOR), '|log10(kappa / true κ)|');
  },
  par: { cycles: 25710, size: 49, error: 0.101 },
  solutions: {
    intended: { sources: { suspect: SRC.suspect }, expect: 'pass' },
    'every column': {
      sources: { suspect: NORM_A(SRC.suspect) + `est = 0\nfor j = 1 to n\n  x = 0\n  x[j] = 1\n` + indent(SOLVE_Y, 2) + `  est = max(est, t)\nkappa = anorm * est\n` },
      expect: 'fail', failsOn: 'forty by forty',
    },
    'all ones': {
      sources: { suspect: NORM_A(SRC.suspect) + `x = 1 / n\n` + SOLVE_Y + `kappa = anorm * t\n` },
      expect: 'fail', failsOn: 'nines',
    },
    'ones and alternate signs': {
      sources: { suspect: NORM_A(SRC.suspect) + `est = 0\nfor it = 1 to 2\n  s = 1\n  for i = 1 to n\n    x[i] = s\n    if it == 2\n      s = -s\n` + indent(SOLVE_Y, 2) + `  est = max(est, t / n)\nkappa = anorm * est\n` },
      expect: 'fail', failsOn: 'a row of nines',
    },
    'smallest pivot': {
      sources: { suspect: NORM_A(SRC.suspect) + `u = abs(F[1,1])\nfor i = 2 to n\n  u = min(u, abs(F[i,i]))\nkappa = anorm / u\n` },
      expect: 'fail', failsOn: 'no small pivot',
    },
    'the last column, doubled': {
      sources: { suspect: NORM_A(SRC.suspect) + `x = 0\nx[n] = 1\n` + SOLVE_Y + `kappa = 2 * anorm * t\n` },
      expect: 'fail', failsOn: 'one weak equation',
    },
    'search without the final check': {
      sources: { suspect: SRC.suspect.replace('  if it == 6\n    last = 1\n', '  if it == 6\n    break\n').replace('  if last == 1\n    s = 1\n', '  if last == 1\n    break\n  if last == 2\n    s = 1\n') },
      expect: 'fail', failsOn: 'a near twin',
    },
  },
};

export const jobs = [residue, refine, suspect];
