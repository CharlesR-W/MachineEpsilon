// Chapter 4 · Right angles (Mark III, 6 digits). The vertical slice carries only 4.5 MIRROR.
import { ref } from '../engine/index.js';
import { card, round, verdict, scalar, vector } from './util.js';

const P = 6;

export const chapter = {
  id: 'ch4', number: 4, title: 'Right angles', machine: 'Mark III', precision: P,
  intro: `<p>The Mark III has arrived: six significant figures, the vector unit and the
double-length accumulator. Six figures will not make a careless calculation careful. They only
mean that it takes longer for anyone to notice.</p>
<p>This chapter's clients want lengths and angles kept, not just equations balanced.</p>`,
};

// ----------------------------------------------------------------------------- 4.5 MIRROR

const MIRROR_TOL = 1e-4;
const r6 = (x) => round(x, P);

function mirrorCheck(test, mem, info) {
  const x = info.loaded.x, v = mem.v, { alpha, beta } = mem;
  if (alpha === undefined || beta === undefined) return { ok: false, message: 'alpha and beta must both be given values' };
  const vv = ref.dot(v, v);
  if (!(vv > 0)) return { ok: false, message: 'v is zero: that is no mirror' };
  const nx = ref.norm2(x);
  const vx = ref.dot(v, x);
  const hx = x.map((xi, i) => xi - beta * v[i] * vx - (i === 0 ? alpha : 0));
  const eMirror = Math.abs(beta * vv / 2 - 1);
  const eMap = ref.norm2(hx) / nx;
  return verdict(Math.max(eMirror, eMap), MIRROR_TOL, 'max(|β·(v·v)/2 − 1|, |Hx − αe₁| / |x|)');
}

export const SRC = {
  mirror: `s = sqrt(dot(x, x))
alpha = -sign(x[1]) * s
v[1:n] = x[1:n]
v[1] = x[1] - alpha
beta = 2 / dot(v, v)
`,
};

export const mirror = {
  id: 'mirror', chapter: 4, order: 5, title: 'MIRROR',
  brief: card({
    from: 'Royal Observatory, instrument workshop',
    body: `<p>We are setting heliostats. Each one has a plane mirror that must turn the incoming
ray, direction <code>x</code>, so that it leaves exactly along the first axis of the instrument,
either way along it. We describe a mirror by a vector <code>v</code> at right angles to its face;
it sends any ray y to</p>
<p class="formula">H y = y &minus; &beta; v (v&middot;y),&nbsp;&nbsp; with &beta;&middot;(v&middot;v) = 2.</p>
<p>Several of this season's rays arrive almost along the axis already.</p>`,
    given: `<code>x</code>, a column of <code>n</code> figures (2 &le; n &le; 8), not all zero; each
figure is zero or between 10<sup>&minus;3</sup> and 10<sup>3</sup> in size.`,
    ret: `<code>v</code> (not zero), <code>beta</code> and <code>alpha</code> with
H x = (alpha, 0, &hellip;, 0). Write the whole of <code>v</code>: the sheet is reused and may
hold old figures on arrival.`,
    accept: `|&beta;&middot;(v&middot;v)/2 &minus; 1| &le; ${MIRROR_TOL} and
|H x &minus; (alpha, 0, &hellip;, 0)| &le; ${MIRROR_TOL} &times; |x|, lengths measured
straight (square root of the sum of squares), computed from the x loaded and the v, alpha, beta
returned.`,
    note: `Filed in the library as <code>mirror(x, v, alpha, beta)</code>.`,
  }),
  hints: [
    `<p>Try <em>three, four</em> with pencil first. A mirror keeps lengths, so the ray can only
leave along the axis as (5, 0) or as (&minus;5, 0). The card's formula says H x is x less some
multiple of v; so v must point from x towards where it is sent, along x &minus; (5, 0) or along
x &minus; (&minus;5, 0). Either gives a mirror.</p>`,
    `<p>Now step through <em>nearly along the axis</em> with the drift display on and look at
v[1]. Sending x to the near end of the axis makes v[1] = x[1] &minus; |x|: the difference of two
nearly equal numbers, the SMALL DIFFERENCE trouble again. And v[1] is the figure that sets how far
the mirror is tilted. Compare <em>nearly along, backwards</em>.</p>`,
    `<p>Send x to the far end: alpha = &minus;sign(x[1])&middot;|x|. Then v[1] = x[1] &minus; alpha
adds two figures of the same sign and nothing cancels, even when x lies exactly on the axis. The
other entries of v are those of x, and &beta; = 2/(v&middot;v). (Householder's choice, 1958.)</p>`,
  ],
  precision: P, features: ['vector', 'acc'], library: [], dims: ['n'],
  routines: [{ name: 'mirror', params: [vector('x', 'in'), vector('v', 'out'), scalar('alpha', 'out'), scalar('beta', 'out')], starter: '' }],
  tests(rng) {
    const decks = [
      { name: 'three, four', dims: { n: 2 }, inputs: { x: [3, 4] } },
      { name: 'leaning back', dims: { n: 3 }, inputs: { x: [-2, 1, 2] } },
      { name: 'nearly along the axis', dims: { n: 3 }, inputs: { x: [2, 0.003, 0.004] } },
      { name: 'nearly along, backwards', dims: { n: 3 }, inputs: { x: [-2, 0.003, 0.004] } },
      { name: 'on the axis', dims: { n: 4 }, inputs: { x: [5, 0, 0, 0], v: [0, 0.5, 0, 0] } },
      { name: 'square to the axis', dims: { n: 3 }, inputs: { x: [0, 3, 4] } },
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(2, 6);
      decks.push({ name: `ray ${k}`, dims: { n }, inputs: { x: Array.from({ length: n }, () => r6(rng.uniform(-10, 10))) } });
    }
    for (let k = 1; k <= 3; k++) {
      const n = rng.int(2, 6);
      const big = r6(rng.choice([-1, 1]) * rng.uniform(1, 10));
      const x = [big, ...Array.from({ length: n - 1 }, () => r6(big * rng.choice([-1, 1]) * rng.uniform(1e-3, 3e-3)))];
      decks.push({ name: `low sun ${k}`, dims: { n }, inputs: { x } });
    }
    return decks;
  },
  check: mirrorCheck,
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 348, size: 5, error: 0.201 },
  solutions: {
    intended: { sources: { mirror: SRC.mirror }, expect: 'pass' },
    naive: {
      sources: { mirror: `s = sqrt(dot(x, x))\nalpha = s\nv[1:n] = x[1:n]\nv[1] = x[1] - s\nbeta = 2 / dot(v, v)\n` },
      expect: 'fail', failsOn: 'nearly along the axis',
    },
    'always the far end the other way': {
      sources: { mirror: `s = sqrt(dot(x, x))\nalpha = -s\nv[1:n] = x[1:n]\nv[1] = x[1] + s\nbeta = 2 / dot(v, v)\n` },
      expect: 'fail', failsOn: 'nearly along, backwards',
    },
    'short cut on the axis': {
      sources: { mirror: `t = dot(x[2:n], x[2:n])\nif t == 0\n  v[1] = 2 * x[1]\n  alpha = -x[1]\n  beta = 2 / (v[1] * v[1])\n  return\n` + SRC.mirror },
      expect: 'fail', failsOn: 'on the axis',
    },
    'sign by division': {
      sources: { mirror: SRC.mirror.replace('-sign(x[1]) * s', '-(x[1] / abs(x[1])) * s') },
      expect: 'fail', failsOn: 'square to the axis',
    },
    'naive at double length': {
      // the cancelling subtraction done in the 12-digit accumulator: sound, but still no mirror on the axis
      sources: { mirror: `acc = dot(x, x)\nacc = x[1] - sqrt(acc)\nv[1:n] = x[1:n]\nv[1] = acc\nalpha = sqrt(dot(x, x))\nbeta = 2 / dot(v, v)\n` },
      expect: 'fail', failsOn: 'on the axis',
    },
    'double length, axis handled': {
      // a sound alternative: the lost figures are recovered by the accumulator
      sources: { mirror: `acc = dot(x, x)\ns = acc\nacc = x[1] - sqrt(acc)\nv[1:n] = x[1:n]\nv[1] = acc\nalpha = sqrt(s)\nif v[1] == 0\n  v[1] = x[1] + alpha\n  alpha = -alpha\nbeta = 2 / dot(v, v)\n` },
      expect: 'pass',
    },
    'near end without cancelling': {
      // v[1] = x1 - |x| rewritten as -(x2^2 + ... + xn^2) / (x1 + |x|) when x1 > 0 (Parlett)
      sources: { mirror: `t = dot(x[2:n], x[2:n])
s = sqrt(x[1] * x[1] + t)
v[1:n] = x[1:n]
if x[1] <= 0
  alpha = s
  v[1] = x[1] - s
else if t == 0
  alpha = -s
  v[1] = x[1] + s
else
  alpha = s
  v[1] = -t / (x[1] + s)
beta = 2 / dot(v, v)
` },
      expect: 'pass',
    },
  },
};

export const jobs = [mirror];
