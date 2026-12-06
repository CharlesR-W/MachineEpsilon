// Chapter 0 · Rounding (Mark I, 3 digits).
import { card, round, scalar, vector, verdict, sizedError } from './util.js';

const P = 3;

export const chapter = {
  id: 'ch0', number: 0, title: 'Rounding', machine: 'Mark I', precision: P,
  // ONBOARDING §3.6: no Chapter 0 introduction; job 0.1 ADD does its work.
  intro: '',
};

/**
 * A name for a random deck: `random, n = 12`. If an earlier deck already has that name, a
 * counter is added (`random, n = 12 (2)`) so that every deck name in a job is unique.
 */
function randomName(decks, what) {
  const base = `random, ${what}`;
  let name = base;
  for (let k = 2; decks.some((d) => d.name === name); k++) name = `${base} (${k})`;
  return name;
}

const unsetMessage = (name) => `the routine did not return ${name}`;

// ---------------------------------------------------------------- 0.1 ADD (guided)

const ADD_TOL = 0.02;

export const add = {
  id: 'add', chapter: 0, order: 1, title: 'ADD',
  brief: card({
    ret: `Return <code>s</code>, the sum v[0] + v[1] + v[2] + v[3].`,
    given: `<code>v</code>, a vector of 4 numbers (so <code>n</code>, the length of <code>v</code>, is 4).`,
    accept: `|s &minus; exact sum| &le; ${ADD_TOL} &times; (|v[0]| + |v[1]| + |v[2]| + |v[3]|).`,
    acceptPlain: `<code>s</code> must be within 2 % of the exact sum.`,
    from: 'Stores Department, petty cash',
    body: `<p>Four amounts from this week's petty cash book. We need the total.</p>`,
    reference: { 'four numbers': { s: '107.5' } },
  }),
  hints: [
    `<p>Line 1 of the program adds v[0], v[1] and v[2]. It leaves out v[3], which is 100 on this
deck, so <code>s</code> comes out about 100 too small.</p>`,
    `<p>Change line 1 to <code>s = v[0] + v[1] + v[2] + v[3]</code> and press RUN.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'statements', manual: 'names',
        html: `A program is one statement per line. <code>s = &hellip;</code> stores a number in the
variable <code>s</code>, and <code>return s</code> ends the routine and hands <code>s</code> back as
its result. <code>v[0]</code> is the first number in <code>v</code>: arrays count from 0, so the
fourth number is <code>v[3]</code>.`,
        code: `s = v[0] + v[1]      # adds the first two numbers of v\nreturn s` },
    ],
    steps: [
      { html: `Press RUN. The machine runs your program on the numbers in memory, then checks
the result against the card.`,
        point: 'run',
        done: { on: 'checked' } },
      { html: `Not accepted: your routine returned <code>s</code> = {s}, but the four numbers add up
to 107.5. The starter's line 1 adds only v[0], v[1] and v[2]. Make line 1 read <code>s = v[0] +
v[1] + v[2] + v[3]</code> and press RUN again.`,
        point: 'editor',
        done: { on: 'checked', accepted: true } },
      { variants: [
        { when: { out: { s: 108 } },
          html: `Accepted. Your routine returned 108, and the exact sum is 107.5. EPSILON keeps 3
significant digits and rounds every result to the nearest number it can hold, so 107.5 was stored
as 108. In every later job, part of the work is to keep this rounding from spoiling the answer.` },
        { html: `Accepted. Your routine returned {s}, and the exact sum is 107.5. EPSILON keeps 3
significant digits and rounds the result of every addition, so the answer depends on the order of
the additions: v[3] + v[2] + v[1] + v[0] gives 107. In every later job, part of the work is to keep
this rounding from spoiling the answer.` },
      ],
        done: { on: 'next' },
        button: { label: 'Next job ▸', goto: 'next-job' } },
    ],
  },
  precision: P, features: [], library: [], dims: ['n'],
  // Practice only: nothing is filed in the library.
  exports: [],
  routines: [{
    name: 'add',
    params: [vector('v', 'in'), scalar('s', 'out')],
    starter: `s = v[0] + v[1] + v[2]\nreturn s\n`,
  }],
  tests() {
    return [{ name: 'four numbers', dims: { n: 4 }, inputs: { v: [1.25, 2.5, 3.75, 100] } }];
  },
  check(test, mem, info) {
    const v = info.loaded.v;
    if (mem.s === undefined) return { ok: false, message: unsetMessage('s') };
    const exact = v.reduce((a, b) => a + b, 0);
    const scale = v.reduce((a, b) => a + Math.abs(b), 0);
    return sizedError(mem.s - exact, scale, ADD_TOL, 'the error in s, in % of the exact sum,', { percent: true, explain: false });
  },
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 3, size: 1, error: 0.233 },
  solutions: {
    intended: { sources: { add: `s = v[0] + v[1] + v[2] + v[3]\nreturn s\n` }, expect: 'pass' },
    starter: { sources: { add: `s = v[0] + v[1] + v[2]\nreturn s\n` }, expect: 'fail', failsOn: 'four numbers' },
    'other order': { sources: { add: `s = v[3] + v[2] + v[1] + v[0]\nreturn s\n` }, expect: 'pass' },
  },
};

// ---------------------------------------------------------------- 0.2 SMALL DIFFERENCE

const EXCESS_TOL = 0.03;
const excessExact = (x) => 1 / (Math.sqrt(x * x + 1) + x); // stable in float64 for x >= 0

export const smallDifference = {
  id: 'small-difference', chapter: 0, order: 2, title: 'SMALL DIFFERENCE',
  brief: card({
    ret: `Return <code>e</code> = &radic;(x&sup2; + 1) &minus; x.`,
    given: `<code>x</code>, one number, 0 &le; x &le; 5000.`,
    accept: `|e &minus; exact value| &le; ${EXCESS_TOL} &times; exact value.`,
    acceptPlain: `<code>e</code> must be within 3 % of its exact value.`,
    from: 'County Surveyor\'s Office',
    body: `<p>Our chainmen measure a level distance <code>x</code> to a stake that stands 1 unit
off the line. The slanting distance to the stake is &radic;(x&sup2; + 1). We need
to know how much longer it is than x. Distances of up to 5000 units occur.</p>`,
  }),
  hints: [
    `<p>On the deck <em>x = 40</em>, the tape shows <code>x * x + 1</code> = 1601 stored as 1600.
The square root of 1600 is exactly 40, so <code>e</code> = 40 &minus; 40 = 0, and DRIFT shows
<code>e</code> in red. The exact answer is about 0.0125.</p>`,
    `<p>The 1 is lost when 1601 is rounded to 1600. After that, &radic;(x&sup2; + 1) and x agree in
all 3 digits, and their difference has no correct digit. Writing the formula in more steps does not
help, because each step is rounded in the same way. You need a formula for <code>e</code> that does
not subtract two nearly equal numbers.</p>`,
    `<p>Multiply and divide by &radic;(x&sup2; + 1) + x. Since (&radic;(x&sup2; + 1) &minus; x)
&middot; (&radic;(x&sup2; + 1) + x) = (x&sup2; + 1) &minus; x&sup2; = 1, the excess is
e = 1 / (&radic;(x&sup2; + 1) + x). This formula only adds positive numbers, so nothing
cancels.</p>`,
  ],
  notes: {
    syntax: [
      { id: 'sqrt-divide', manual: 'builtins',
        html: `<code>sqrt(x)</code> is the square root. There is no power operator: write
<code>x * x</code>. <code>/</code> always gives a real. <code>1</code> is an integer and
<code>1.0</code> a real, and you can mix them freely.`,
        code: `h = sqrt(x + 2)\nt = 1.5 / h\nreturn t` },
    ],
    steps: [
      { html: `Compute <code>e</code> exactly as the card gives it, end with <code>return e</code>,
and press RUN.`,
        point: 'run',
        done: { on: 'checked' } },
      { html: `It failed on the deck <em>{failedDeck}</em>, which is shown as it ended. Switch memory
to DRIFT. DRIFT compares each number with its value when the same program runs without rounding:
pale cells are close, and red cells have no correct digit.`,
        point: 'drift',
        needs: 'failed-run',
        done: { state: 'view', is: 'drift' } },
      { html: `Click the deck <em>x = 40</em> to load its inputs afresh (a deck that failed during the
check was run without the tape). Then press STEP, one statement at a time, and watch the tape. Look
at the number stored for <code>x * x + 1</code> and at the value of <code>e</code>. The hints explain what goes
wrong and how to avoid it.`,
        point: 'deck:x = 40',
        done: { on: 'checked', accepted: true } },
    ],
    tips: [
      { id: 'why-direct-fails', on: 'after-accept',
        html: `Accepted. To see why the card's formula fails, load the deck <em>x = 40</em>, switch
memory to DRIFT, and STEP through <code>e = sqrt(x * x + 1) - x</code>.` },
    ],
  },
  precision: P, features: [], library: [], dims: [],
  routines: [{
    name: 'excess',
    params: [scalar('x', 'in'), scalar('e', 'out')],
    starter: '',
  }],
  tests(rng) {
    const decks = [
      { name: 'x = 0.75', inputs: { x: 0.75 } },
      { name: 'x = 3', inputs: { x: 3 } },
      { name: 'x = 40', inputs: { x: 40 } },
      { name: 'x = 10', inputs: { x: 10 } },
      { name: 'x = 0', inputs: { x: 0 } },
    ];
    for (let k = 1; k <= 6; k++) {
      const x = round(Math.exp(rng.uniform(Math.log(0.2), Math.log(5000))), P);
      decks.push({ name: randomName(decks, `x = ${x}`), inputs: { x } });
    }
    return decks;
  },
  check(test, mem, info) {
    if (mem.e === undefined) return { ok: false, message: unsetMessage('e') };
    const t = excessExact(info.loaded.x);
    return verdict(Math.abs(mem.e - t) / t, EXCESS_TOL, 'the error in e, in % of its exact value,', '', { percent: true });
  },
  limits: { cyclesPerTest: 1e3 },
  par: { cycles: 165, size: 1, error: 0.101 },
  reference: { excess: `# Bureau standard routine: takes x outside the square root when x > 1, against overflow of x * x
if x > 1:
    t = 1 / x
    e = 1 / (x * sqrt(1 + t * t) + x)
else:
    e = 1 / (sqrt(x * x + 1) + x)
return e
` },
  solutions: {
    intended: { sources: { excess: `e = 1 / (sqrt(x * x + 1) + x)\nreturn e\n` }, expect: 'pass' },
    naive: { sources: { excess: `e = sqrt(x * x + 1) - x\nreturn e\n` }, expect: 'fail', failsOn: 'x = 40' },
    'naive, rearranged': { sources: { excess: `t = x * x + 1\nr = sqrt(t)\ne = r - x\nreturn e\n` }, expect: 'fail', failsOn: 'x = 40' },
    'series, switched too late': {
      sources: { excess: `if x > 10:\n    e = 0.5 / x - 0.125 / (x * x * x)\nelse:\n    e = sqrt(x * x + 1) - x\nreturn e\n` },
      expect: 'fail', failsOn: 'x = 10',
    },
    'series for large x': {
      // 1/(2x) - 1/(8x^3) is within 1 % of the excess for x > 2, where the direct form is still good
      sources: { excess: `if x > 2:\n    e = 0.5 / x - 0.125 / (x * x * x)\nelse:\n    e = sqrt(x * x + 1) - x\nreturn e\n` },
      expect: 'pass',
    },
  },
};

// ---------------------------------------------------------------- 0.3 LEDGER

const LEDGER_TOL = 2; // units in the third significant digit
/** The size of one unit in the third significant digit of x (x > 0). */
const unit3 = (x) => 10 ** (Math.floor(Math.log10(x)) - (P - 1));

export const ledger = {
  id: 'ledger', chapter: 0, order: 3, title: 'LEDGER',
  brief: card({
    ret: `Return <code>s</code>, the sum v[0] + v[1] + &hellip; + v[n &minus; 1].`,
    budget: `At most 6 cycles per number in <code>v</code>: a deck of <code>n</code> numbers is
stopped after 6n cycles.`,
    given: `<code>v</code>, a vector of <code>n</code> numbers (n &le; 200; <code>n</code> is the
length of <code>v</code>), none larger than 1000 in size. <code>v</code> may be read but not
changed, and there are no other arrays.`,
    accept: `|s &minus; exact sum| &le; ${LEDGER_TOL} units in the 3rd significant digit of T, where T
is the larger of |exact sum| and (|v[0]| + &hellip; + |v[n &minus; 1]|) / 10. If every entry is 0,
s must be 0. The deck must take at most 6n cycles.`,
    acceptPlain: `<code>s</code> must be within 2 units of the exact sum in its 3rd significant
digit: for a sum of 12.7&hellip;, within 0.2. When the entries nearly cancel, the unit is taken from
a tenth of the sum of their sizes instead.`,
    from: 'Accounts, year-end ledger',
    body: `<p>The ledger is a long column of entries of every size, from large receipts down to odd
pence. The auditors want the total right to 3 significant digits, and adding the entries in order can miss that mark.</p>
<p>Machine time is charged to Accounts at no more than 6 cycles an entry.</p>`,
  }),
  hints: [
    `<p>Load <em>pence after pounds</em> (1, then 120 entries of 0.004; the exact sum is 1.48) and
STEP through a few additions with the tape in view. Each addition is 1.00 + 0.004 = 1.004, stored
as 1.00, so the whole 0.004 is lost every time. A plain loop ends with <code>s</code> = 1.00.
Adding in reverse order does not help: <em>pence either side</em> has small entries before and
after one large one (12.5).</p>`,
    `<p>You can measure what each addition lost. If t = s + y is the rounded new total, then
t &minus; s is what was actually added, and (t &minus; s) &minus; y measures the rounding error of that
addition (usually exactly, as here). On <em>pence after pounds</em>, t &minus; s is 0 and y is 0.004,
so the error is &minus;0.004.</p>`,
    `<p>Keep a correction <code>c</code>, starting at 0, beside the total <code>s</code>. For each
entry: set y = v[i] &minus; c; set t = s + y; set c = (t &minus; s) &minus; y; set s = t. The
correction holds most of what the last addition dropped, and the next addition puts it back. This costs 4
cycles per entry.</p>`,
  ],
  notes: {
    tips: [
      { id: 'cycle-limit', on: 'fault', kind: 'cycle-cap',
        html: `This deck stopped at its cycle limit, 6 cycles for each number in <code>v</code>.
Each real addition, subtraction or multiplication costs 1 cycle and a division costs 4, so the
loop can do at most 6 cycles of arithmetic per entry.` },
    ],
  },
  precision: P, features: [], library: [], dims: ['n'],
  routines: [{
    name: 'ledger',
    params: [vector('v', 'in'), scalar('s', 'out')],
    starter: '',
  }],
  tests(rng) {
    const deck = (name, v) => ({ name, dims: { n: v.length }, inputs: { v }, cycleCap: 6 * v.length });
    const decks = [
      deck('pence after pounds', [1, ...Array(120).fill(0.004)]),
      // small entries at both ends: summing backwards does not help
      deck('pence either side', [...Array(40).fill(0.031), 12.5, ...Array(40).fill(0.047)]),
      // many entries of the same size: no split by size helps
      deck('steady takings', Array.from({ length: 200 }, () => round(rng.uniform(0.55, 0.95), P))),
      // receipts and refunds that cancel exactly: the zero-total rule
      deck('balanced books', [3.75, 0.042, -0.042, -3.75, 1.25, -1.25]),
    ];
    for (let k = 1; k <= 4; k++) {
      const n = rng.int(120, 200);
      const v = [];
      for (let i = 0; i < n; i++) {
        const mag = Math.exp(rng.uniform(Math.log(0.01), Math.log(40)));
        v.push(round(mag * (rng.next() < 0.15 ? -1 : 1), P));
      }
      decks.push(deck(randomName(decks, `n = ${n}`), v));
    }
    return decks;
  },
  check(test, mem, info) {
    const v = info.loaded.v;
    if (mem.s === undefined) return { ok: false, message: unsetMessage('s') };
    const exact = v.reduce((a, b) => a + b, 0);
    const size = v.reduce((a, b) => a + Math.abs(b), 0);
    const label = 'the error in s, in units of the 3rd significant digit,';
    if (size === 0) return mem.s === 0 ? verdict(0, LEDGER_TOL, label) : { ok: false, label, message: 'every entry is 0, so s must be 0' };
    return verdict(Math.abs(mem.s - exact) / unit3(Math.max(Math.abs(exact), size / 10)), LEDGER_TOL, label);
  },
  limits: {},
  par: { cycles: 4088, size: 8, error: 0.273 },
  reference: { ledger: `# Bureau standard routine: carries a correction as Accounts do, skips blank lines, and forms each correction from the larger term
n = len(v)
s = 0
c = 0
for i in range(n):
    if v[i] != 0:
        y = v[i] - c
        t = s + y
        if abs(s) >= abs(y):
            c = (t - s) - y
        else:
            c = (t - y) - s
        s = t
return s
` },
  solutions: {
    intended: { sources: { ledger: `n = len(v)\ns = 0\nc = 0\nfor i in range(n):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - y\n    s = t\nreturn s\n` }, expect: 'pass' },
    naive: { sources: { ledger: `n = len(v)\ns = 0\nfor i in range(n):\n    s = s + v[i]\nreturn s\n` }, expect: 'fail', failsOn: 'pence after pounds' },
    'backwards': { sources: { ledger: `n = len(v)\ns = 0\nfor i in range(n - 1, -1, -1):\n    s = s + v[i]\nreturn s\n` }, expect: 'fail', failsOn: 'pence either side' },
    'reversed, with correction': {
      sources: { ledger: `n = len(v)\ns = 0\nc = 0\nfor i in range(n - 1, -1, -1):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - y\n    s = t\nreturn s\n` },
      expect: 'pass',
    },
    'correction against the raw entry': {
      sources: { ledger: `n = len(v)\ns = 0\nc = 0\nfor i in range(n):\n    y = v[i] - c\n    t = s + y\n    c = (t - s) - v[i]\n    s = t\nreturn s\n` },
      expect: 'fail', failsOn: 'pence after pounds',
    },
    'small and large apart': {
      sources: { ledger: `n = len(v)\na = 0\nb = 0\nfor i in range(n):\n    if abs(v[i]) < 1:\n        a = a + v[i]\n    else:\n        b = b + v[i]\ns = a + b\nreturn s\n` },
      expect: 'fail', failsOn: 'steady takings',
    },
  },
};

export const jobs = [add, smallDifference, ledger];
