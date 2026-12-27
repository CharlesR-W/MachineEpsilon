// Chapter 12: small routines. The job format is described in ../kit.js.
//
// Most jobs here turn one number into another. The game judges them with a table driver (sweep and
// tableDriver in src/jobs/): for each value on a deck it calls the routine once, keeps a row { at, value,
// error, cycles, steps }, and fails the deck when one value takes more than its allowance of cycles or
// steps; the checker takes the worst row. fromGame(src, tol, { full: true }) brings that driver, the
// checker, the per-value allowances, the decks (all of their values) and the switched-off operations
// unchanged; the jobs below add memory, the reference and the solutions.
import * as fp from '../../engine/fp.js';
import {
  nearOne, noDivider, root, length, growth, tenToTheK, angle, evenError, takings, twoRoots, FACT, fmtValue,
} from '../../jobs/ch12-small-routines.js';
import { V, N, loop, once, repeat, until, fromGame, gameTests, tableDriver } from '../kit.js';

/** A game table job judged the game's way. Its decks bring their own inputs; more: inputs to put in instead. */
function table(src, tol, { more = null, dims = {}, calls = null } = {}) {
  const job = { ...fromGame(src, tol, { full: true, calls }), dims };
  if (more) job.tests = () => gameTests(src)().map((t) => ({ ...t, inputs: { ...t.inputs, ...more } }));
  return job;
}
const REL = (what) => ({ off: 'the worst answer is off by', of: `of ${what}` });
const COEFFS = { dims: { m: FACT.length } }; // c = 1/k!, k = 0 … 40, as the game's decks give it

// ---------- 12.1 to 12.3: no division, no square root ----------
const near = {
  ...table(nearOne, 0.003), // 20 cycles and 100 steps for each a; / and sqrt switched off (the game's)
  routine: 'near', tiles: [],
  params: [N('a'), N('x', 'out')],
  task: 'Put 1/a in x without dividing. a is between 0.9 and 1.1.',
  does: 'Returns 1/a for a between 0.9 and 1.1.',
  fresh: 'This job has no / and no sqrt.',
  accept: 'on every value of a, x is within 0.3% of 1/a.',
  words: REL('1/a'), loops: ['once', 'repeat'], signs: ['+='],
  reference: [once('t = 1 - a', 'x = 1 + t * (1 + t * (1 + t))')],
  solutions: {
    naive: { sheet: [once('x = 2 - a')], expect: 'fail', failsOn: 'a = 1.1' },
    twoTerms: { sheet: [once('t = 1 - a', 'x = 1 + t * (1 + t)')], expect: 'pass' },
    powers: { sheet: [once('t = 1 - a', 'p = 1', 'x = 1'), repeat(6, 'p = p * t', 'x += p')], expect: 'pass' },
    corrections: { sheet: [once('x = 2 - a'), repeat(2, 'x = x * (2 - a * x)')], expect: 'pass' },
    divides: { sheet: [once('x = 1 / a')], expect: 'fail', failsOn: 'a = 1' },
    dividesInPlace: { sheet: [once('x = 1', 'x /= a')], expect: 'fail', failsOn: 'a = 1' },
  },
};

const recip = {
  ...table(noDivider, 0.003), // 30 cycles and 200 steps for each a
  routine: 'recip', tiles: ['near'],
  params: [N('a'), N('x', 'out')],
  task: 'Put 1/a in x without dividing. a is between 1 and 10.',
  does: 'Returns 1/a for a between 1 and 10.',
  fresh: 'near(u) gives 1/u for u between 0.9 and 1.1.',
  accept: 'on every value of a, x is within 0.3% of 1/a.',
  words: REL('1/a'), loops: ['once', 'repeat'], signs: ['+=', 'stop if'], funcs: ['abs', 'sign'],
  reference: [once('x = 0.5466 - 0.04969 * a'), repeat(4, 'x = x * (2 - a * x)')],
  solutions: {
    naive: { sheet: [once('t = 1 - a', 'x = 1 + t * (1 + t * (1 + t))')], expect: 'fail', failsOn: 'a = 2' },
    naiveTile: { sheet: [once('x = near(a)')], expect: 'fail', failsOn: 'a = 2' },
    correction: { sheet: [once('x = 0.5466 - 0.04969 * a'), repeat(4, 'x += x * (1 - a * x)')], expect: 'pass' },
    fromTenth: { sheet: [once('x = 0.1'), repeat(7, 'x = x * (2 - a * x)')], expect: 'pass' },
    tooFew: { sheet: [once('x = 0.1'), repeat(4, 'x = x * (2 - a * x)')], expect: 'fail', failsOn: 'a = 1' },
    fromOne: { sheet: [once('x = 1'), repeat(7, 'x = x * (2 - a * x)')], expect: 'fail', failsOn: 'a = 2' },
    withNear: { sheet: [once('x = 0.5466 - 0.04969 * a'), repeat(2, 'x = x * (2 - a * x)'), once('x = x * near(a * x)')], expect: 'pass' },
    halving: { sheet: [once('x = 0.55', 'h = 0.45'), repeat(12, 'h = 0.5 * h', 'x += sign(1 - a * x) * h')], expect: 'fail', failsOn: 'a = 1' },
    untilUnchanged: {
      sheet: [once('x = 0.5466 - 0.04969 * a'), repeat(1000, 'y = x', 'x = x * (2 - a * x)', 'stop if x = y')],
      expect: 'fail', failsOn: 'a = 2.699',
    },
  },
};

// b = a·100^(−j) in [1, 100), and f = 10^j: multiplying by 100 or 0.01 rounds nothing. Each is a repeat
// until (no count: it runs until its stop if holds; it was repeat 200 times, more than a needs).
const SCALE = [
  until('stop if b < 100', 'b = 0.01 * b', 'f = 10 * f'),
  until('stop if b >= 1', 'b = 100 * b', 'f = 0.1 * f'),
];
const HERON = (n) => repeat(n, 'x = 0.5 * (x + b * recip(x))');
const rootJob = {
  ...table(root, 0.003), // 1,000 cycles and 3,000 steps for each a
  routine: 'root', tiles: ['recip'],
  params: [N('a'), N('r', 'out')],
  task: 'Put the square root of a in r without / or sqrt. a is 0, or anything from 10⁻³⁰⁰ to 10³⁰⁰.',
  does: 'Returns the square root of any number that is not negative.',
  fresh: 'recip(y) gives 1/y for y between 1 and 10.',
  accept: 'on every value of a, r is within 0.3% of the square root; the root of 0 is 0.',
  words: REL('the square root'), loops: ['once', 'repeat', 'until'], signs: ['+=', 'stop if'], funcs: ['abs', 'sign'],
  reference: [once('r = 0', 'stop if a = 0', 'b = a', 'f = 1'), ...SCALE, once('x = 1 + 0.09 * b'), HERON(4), once('r = f * x')],
  solutions: {
    naive: { sheet: [once('b = a', 'x = 1 + 0.09 * b'), HERON(4), once('r = x')], expect: 'fail', failsOn: 'a = 3e111' },
    noZero: { sheet: [once('b = a', 'f = 1'), ...SCALE, once('x = 1 + 0.09 * b'), HERON(4), once('r = f * x')], expect: 'fail', failsOn: 'zero' },
    fromTen: { sheet: [once('r = 0', 'stop if a = 0', 'b = a', 'f = 1'), ...SCALE, once('x = 10'), HERON(7), once('r = f * x')], expect: 'pass' },
    // Halving a step, with sign() choosing the way: no recip needed.
    halving: { sheet: [once('r = 0', 'stop if a = 0', 'b = a', 'f = 1'), ...SCALE, once('x = 5.5', 'h = 4.5'), repeat(12, 'h = 0.5 * h', 'x += sign(b - x * x) * h'), once('r = f * x')], expect: 'pass' },
    scaledByTen: {
      sheet: [once('r = 0', 'stop if a = 0', 'b = a', 'f = 1'),
        repeat(400, 'stop if b < 10', 'b = 0.1 * b', 'f = 3.162 * f'), repeat(400, 'stop if b >= 1', 'b = 10 * b', 'f = 0.3162 * f'),
        once('x = 1 + 0.3 * b'), HERON(4), once('r = f * x')],
      expect: 'pass',
    },
  },
};

// ---------- 12.4: division and square root are back ----------
const lengthJob = {
  ...fromGame(length, 0.006), routine: 'norm', maxCost: 5000, // cycleCap on each LENGTH test
  params: [V('v'), N('s', 'out')],
  task: 'Put the length of v in s: the square root of the sum of the squares of its entries. Entries can be as large as 10²⁰⁰ or as small as 10⁻²⁰⁰ in magnitude. Squaring them directly can overflow or give zero.',
  does: 'Returns the length of a column: the square root of the sum of the squares of its entries.',
  fresh: 'max(abs(v)) gives the largest magnitude in v. In a Once block, stop if ends the program when the comparison holds.',
  accept: 's is within 0.6% of the exact length. The zero vector must give zero.',
  words: { off: 's is off by', of: 'of the exact length' },
  loops: ['once', 'entries'], signs: ['+=', 'stop if'], funcs: ['abs', 'max', 'sqrt'], parts: [],
  reference: [once('s = max(abs(v))', 'stop if s = 0', "s = s * sqrt((v / s)' * (v / s))")],
  solutions: {
    naive: { sheet: [once("s = sqrt(v' * v)")], expect: 'fail', failsOn: 'huge' },
    noZero: { sheet: [once('s = max(abs(v))', "s = s * sqrt((v / s)' * (v / s))")], expect: 'fail', failsOn: 'zero vector' },
    inPlace: { sheet: [once('s = max(abs(v))', 'stop if s = 0', 'v /= s', "s = s * sqrt(v' * v)")], expect: 'pass' },
    // The old contract, without /: a power of ten brings the largest entry into [1, 10).
    powersOfTen: {
      sheet: [once('m = max(abs(v))', 's = 0', 'stop if m = 0', 'f = 1', 'g = 1'),
        repeat(300, 'stop if m < 10', 'm = 0.1 * m', 'f = 0.1 * f', 'g = 10 * g'),
        repeat(300, 'stop if m >= 1', 'm = 10 * m', 'f = 10 * f', 'g = 0.1 * g'),
        once("s = g * sqrt((f * v)' * (f * v))")],
      expect: 'pass',
    },
  },
};

const HORNER = (x) => loop('c', 'rows', [`y = y * ${x} + c.here`], 'back');
const growthJob = {
  // 250 cycles and 500 steps for each x.
  // changed from the game: / is offered (the game switched off / and sqrt here; sqrt stays off), accepted by the
  // owner: e^x = 1/e^-x is one step (docs/frames/reports/ch12.md); without /, ROOT's scaling again: withRecip.
  // wide stays on: c holds 1/k! to only 4 digits, so no wider sum saves x = -5 (powersWide fails, 51 times over).
  ...table(growth, 0.006, { ...COEFFS, calls: { grow: 'main' } }), disabled: ['sqrt'],
  routine: null, tiles: ['recip'],
  params: [N('x'), V('c', 'in', ['m']), N('y', 'out')],
  task: 'Put eˣ in y, for x from −10 to 10. c holds 1/k! for k = 0 to 40.',
  does: 'Returns eˣ for x from −10 to 10.', fresh: '', earns: 'Nothing: the next job earns exp.',
  accept: 'on every value of x, y is within 0.6% of eˣ.',
  words: REL('eˣ'), loops: ['once', 'entries', 'repeat'], signs: ['+=', 'stop if'], funcs: ['abs', 'sign'],
  reference: [once('z = abs(x)', 'y = 0'), HORNER('z'), once('stop if x >= 0', 'y = 1 / y')],
  solutions: {
    naive: { sheet: [once('y = 0', 'p = 1'), loop('c', 'rows', ['y += c.here * p', 'p = p * x'])], expect: 'fail', failsOn: 'x = -5' },
    nested: { sheet: [once('y = 0'), HORNER('x')], expect: 'fail', failsOn: 'x = -5' },
    powers: { sheet: [once('z = abs(x)', 'y = 0', 'p = 1'), loop('c', 'rows', ['y += c.here * p', 'p = p * z']), once('stop if x >= 0', 'y = 1 / y')], expect: 'pass' },
    quarter: { sheet: [once('z = 0.25 * x', 'y = 0'), HORNER('z'), repeat(2, 'y = y * y')], expect: 'fail', failsOn: 'x = -10' },
    sixteenth: { sheet: [once('z = 0.0625 * x', 'y = 0'), HORNER('z'), repeat(4, 'y = y * y')], expect: 'fail' },
    // The old contract, without /: recip takes 1 to 10 only.
    withRecip: {
      sheet: [once('z = abs(x)', 'y = 0'), HORNER('z'), once('stop if x >= 0', 'g = 1'),
        repeat(9, 'stop if y < 10', 'y = 0.1 * y', 'g = 0.1 * g'), once('y = g * recip(y)')],
      expect: 'pass',
    },
  },
};

// z = |x| − k·ln 10 in two parts, and f = 10^k.
const EXPO = (step, cut, fix) => [
  once('z = abs(x)', 'k = 0', 'f = 1', 'y = 0'),
  repeat(100, `stop if z <= ${cut}`, `z = z - ${step}`, 'k += 1', 'f = 10 * f'),
  ...(fix ? [once(fix)] : []), HORNER('z'),
  once('y = f * y', 'stop if x >= 0', 'y = 1 / y'),
];
const expJob = {
  // 300 cycles, 1,000 steps for each x.
  // changed from the game: / is offered (the game switched off / and sqrt here; sqrt stays off), accepted by the
  // owner, as in GROWTH. wide is switched off (the game had no acc here): it works k·2.303 out exactly, so any
  // two 4-digit parts of ln 10 pass (twoPartsWide) and the lesson, a first part whose multiples are exact, is lost.
  ...table(tenToTheK, 0.003, { ...COEFFS, calls: { expo: 'exp' } }), disabled: ['sqrt', 'wide'],
  routine: 'exp', tiles: ['recip'],
  params: [N('x'), V('c', 'in', ['m']), N('y', 'out')],
  task: 'Put eˣ in y, for x from −100 to 100. c holds 1/k! for k = 0 to 40.',
  does: 'Returns eˣ for x from −100 to 100.', fresh: '',
  accept: 'on every value of x, y is within 0.3% of eˣ.',
  words: REL('eˣ'), loops: ['once', 'entries', 'repeat'], signs: ['+=', 'stop if'], funcs: ['abs', 'sign'],
  reference: EXPO('2.3', '1.151', 'z = z - k * 0.002585'),
  solutions: {
    naive: { sheet: growthJob.reference, expect: 'fail', failsOn: 'x = 100' },
    oneConstant: { sheet: EXPO('2.303', '1.151', null), expect: 'fail', failsOn: 'x = 100' },
    timesK: { sheet: EXPO('2.303', '1.151', 'z = abs(x) - k * 2.303'), expect: 'fail', failsOn: 'x = 100' },
    // Terms in increasing order, stopping when they no longer count: a third of the time.
    stopEarly: {
      sheet: [...EXPO('2.3', '1.151', 'z = z - k * 0.002585').slice(0, 3), once('p = 1'),
        loop('c', 'rows', ['t = c.here * p', 'y += t', 'p = p * z', 'stop if abs(t) <= 0.0001 * y']), once('y = f * y', 'stop if x >= 0', 'y = 1 / y')],
      expect: 'pass',
    },
    squares: { sheet: [once('z = 0.0078125 * x', 'y = 0'), HORNER('z'), repeat(7, 'y = y * y')], expect: 'fail', failsOn: 'x = 100' },
    // passes with wide on; switched off, it faults on the first test
    twoPartsWide: { sheet: EXPO('2.303', '1.151', 'z = wide(abs(x) - k * 2.303 + k * 0.0004149)'), expect: 'fail', failsOn: 'x = 1' },
  },
};

/** ±1/(2j + 1)!: the sine is x·(c₀ + x²·(c₁ + x²·(…))). The old job gave 1/k! and left the player to pick every other one. */
const SINE = FACT.filter((_, k) => k % 2 === 1).map((c, j) => (j % 2 ? -c : c));
const SKER = [once('z = r * r', 'p = 0'), loop('c', 'rows', ['p = p * z + c.here'], 'back'), once('s = g * r * p')];
const REDUCE = (step, cut) => [
  once('r = abs(x)', 'g = sign(x)', 'k = 0'),
  repeat(100, `stop if r <= ${cut}`, `r = r - ${step}`, 'k += 1', 'g = -g'),
];
const angleJob = {
  ...table(angle, 0.003, { more: { c: SINE }, dims: { m: SINE.length } }), // 200 cycles and 1,000 steps for each x
  // wide is switched off as well as / and sqrt (the game had no acc here): it works k·3.142 out exactly, so two
  // 4-digit parts of π pass (twoPartsWide) and the lesson, a first part whose multiples are exact, is lost.
  disabled: ['/', 'sqrt', 'wide'],
  routine: 'sine', tiles: [],
  params: [N('x'), V('c', 'in', ['m']), N('s', 'out')],
  task: 'Put sin x in s, for x from −100 to 100. sin x = x·(c₁ + c₂·x² + c₃·x⁴ + …).',
  does: 'Returns sin x for x from −100 to 100.', fresh: '',
  accept: 'on every value of x, s is within 0.3% of sin x, or within 0.00003 where sin x is below 0.01.',
  words: REL('sin x'), loops: ['once', 'entries', 'repeat'], signs: ['+=', 'stop if'], funcs: ['abs', 'sign'],
  reference: [...REDUCE('3.14', '1.57'), once('r = r - k * 0.001593'), ...SKER],
  solutions: {
    naive: { sheet: [once('r = x', 'g = 1'), ...SKER], expect: 'fail', failsOn: 'x = 10' },
    oneConstant: { sheet: [...REDUCE('3.142', '1.571'), ...SKER], expect: 'fail', failsOn: 'x = 81.68' },
    twoParts: { sheet: [...REDUCE('3.142', '1.571'), once('r = abs(x) - k * 3.1', 'r = r - k * 0.04159'), ...SKER], expect: 'fail', failsOn: 'x = 81.68' },
    threeParts: { sheet: [...REDUCE('3.142', '1.571'), once('r = abs(x) - k * 3.1', 'r = r - k * 0.04', 'r = r - k * 0.001593'), ...SKER], expect: 'pass' },
    // passes with wide on; switched off, it faults on the first test
    twoPartsWide: { sheet: [...REDUCE('3.142', '1.571'), once('r = wide(abs(x) - k * 3.142 + k * 0.0004073)'), ...SKER], expect: 'fail', failsOn: 'x = 0.5' },
  },
};

// The old job asked for three numbers and evaluated the polynomial itself. Here the player writes the
// polynomial, and seven cycles for each x leave room for three coefficients and not for a fourth.
// The game's decks, checker and switched-off operations; the driver is the game's table driver, calling the
// player's routine once for each x with 7 cycles for each (no step allowance; the deck's cap is 7 per value).
const evenTable = {
  ...fromGame(evenError, 0.0015, { full: true }),
  tests: () => gameTests(evenError)().map(({ name, values }) => ({ name, values, cycleCap: 7 * values.length })),
  driver: tableDriver({
    routine: 'main', values: (t) => t.values, cycles: 7, format: fmtValue,
    row: (x, [s]) => ({ at: x, value: s, error: (s - Math.sin(x)) / Math.sin(x) }),
  }),
};
const POLY = (a, b, c) => [once('z = x * x', `s = x * (${a} - z * (${b} - z * ${c}))`)];
const evenJob = {
  ...evenTable,
  routine: null, tiles: [],
  params: [N('x'), N('s', 'out')],
  task: 'Put sin x in s, for x from 0.001 to 1.571, in at most 7 cycles.',
  does: 'Returns sin x for x from 0.001 to 1.571.', fresh: '', earns: 'Nothing yet.',
  accept: 'on every value of x, s is within 0.15% of sin x, and the program takes at most 7 cycles.',
  words: REL('sin x'), loops: ['once'],
  reference: POLY('0.9999', '0.166', '0.007603'),
  solutions: {
    naive: { sheet: POLY('1', '0.1667', '0.008333'), expect: 'fail', failsOn: 'x = 1.571' },
    fourTerms: { sheet: [once('z = x * x', 's = x * (1 - z * (0.1667 - z * (0.008333 - z * 0.0001984)))')], expect: 'fail' },
    lastTuned: { sheet: POLY('1', '0.1667', '0.007903'), expect: 'pass' },
    twoTuned: { sheet: POLY('1', '0.1661', '0.00765'), expect: 'pass' },
  },
};

// ---------- 12.9: a loop inside a loop ----------
// The game's program (docs/frames/reports/ch12.md, R1), written with a loop in a loop. w has one entry for
// each power of two up to n, all zero at the start; w.here holds a sum of 1, 2, 4, … readings, or 0 when it
// is free. The inner loop carries t into the first free entry of w, adding in and clearing the full entries
// before it; its stop if ends the inner loop only.
const CARRY = loop('w', 'rows', ['old = w.here', 'w.here = t', 'stop if old = 0', 't = old + t', 'w.here = 0']);
// The game's 1.6 cycles a reading, times 2.25. The reference takes 3.01·n (3081 at n = 1024: 20% room under
// 3690; 1963 at n = 655: 20%; 13 at n = 4, cap 18); compensated summation takes 4·n and is still stopped.
const TAKE_RATE = 3.6;
const takingsJob = {
  ...fromGame(takings, 0.008, { full: true }), routine: null, tiles: [],
  // wide is switched off as well as / and sqrt (the game had no acc here): wide(o' * v) sums in twice the
  // digits within the cap (wideSum), and the job is about keeping digits without it.
  disabled: ['/', 'sqrt', 'wide'],
  // limit: was floor(1.6·n) + 4 for each test (game), now floor(TAKE_RATE·n) + 4: comparisons cost 1 cycle
  // in Frames, and each pass of the inner loop runs 'stop if'. See TAKE_RATE.
  tests: () => gameTests(takings)().map(({ name, dims: { n }, inputs: { v }, stepCap }) => (
    { name, dims: { n, l: Math.floor(Math.log2(n)) + 1 }, inputs: { v }, cycleCap: Math.floor(TAKE_RATE * n) + 4, stepCap })),
  params: [V('v'), V('w', 'scratch', ['l']), N('s', 'out')],
  task: 'Put the sum of the entries of v in s.', does: 'Returns the sum of a column.', fresh: '', earns: 'Nothing yet.',
  accept: 's is within 0.8% of the exact sum.',
  words: { off: 's is off by', of: 'of the exact sum' }, loops: ['once', 'entries'], nesting: true, signs: ['+=', 'stop if'],
  reference: [once('w = 0'), loop('v', 'rows', ['t = v.here', CARRY]), once('s = 0'), loop('w', 'rows', ['s = w.here + s'])],
  solutions: {
    naive: { sheet: [once('s = 0'), loop('v', 'rows', ['s += v.here'])], expect: 'fail', failsOn: 'odd length' },
    compensated: { sheet: [once('s = 0', 'c = 0'), loop('v', 'rows', ['y = v.here - c', 't = s + y', 'c = (t - s) - y', 's = t'])], expect: 'fail', failsOn: 'steady takings' },
    // passes with wide on (about 2,047 cycles at n = 1024); switched off, it faults on the first test
    wideSum: { sheet: [once('o = v', 'o = 1', "s = wide(o' * v)")], expect: 'fail', failsOn: 'four numbers' },
  },
};

// ---------- 12.10 ----------
// The game writes this with acc, its 8-digit register; here it is wide(…) (R3 in the report), which replaced
// the supplied discriminant(a, b, c) (cost 4, the same as the formula inside wide).
const rootsGame = fromGame(twoRoots, 0.003);
const PLAIN_D = 'D = b * b - 4 * a * c', WIDE_D = 'D = wide(b * b - 4 * a * c)';
const TEXTBOOK = ['s = sqrt(D)', 'x1 = (-b - s) / (2 * a)', 'x2 = (-b + s) / (2 * a)'];
const STABLE = ['q = -0.5 * (b + sign(b) * sqrt(D))', 'x1 = 0', 'x2 = 0', 'stop if q = 0', 'x1 = q / a', 'x2 = c / q'];
const rootsJob = {
  ...rootsGame, maxCost: 1000, // cycleCap on each test
  // The two roots may come in either order: the notation has no way to choose the smaller of two numbers.
  measure(test, st) {
    const { x1, x2 } = st.scal;
    if (!x1 || !x2) return Infinity;
    const scal = fp.cmp(x1, x2) <= 0 ? { ...st.scal } : { ...st.scal, x1: x2, x2: x1 };
    return rootsGame.measure(test, { ...st, scal });
  },
  routine: 'quadraticRoots', tiles: [],
  params: [N('a'), N('b'), N('c'), N('x1', 'out'), N('x2', 'out')],
  task: 'Put the two real roots of a·x² + b·x + c = 0 in x1 and x2, in either order.',
  does: 'Returns the two real roots of a·x² + b·x + c = 0.',
  fresh: 'wide(…) works out the formula inside with twice as many digits, and rounds it once at the end.',
  accept: 'each root is within 0.3%; a root that is exactly 0 must be 0.',
  words: { off: 'the worse root is off by', of: 'of its size' },
  loops: ['once'], signs: ['stop if'], funcs: ['abs', 'sign', 'sqrt', 'wide'],
  reference: [once(WIDE_D, ...STABLE)],
  solutions: {
    naive: { sheet: [once(PLAIN_D, ...TEXTBOOK)], expect: 'fail', failsOn: 'one large, one small' },
    stablePlain: { sheet: [once(PLAIN_D, ...STABLE)], expect: 'fail', failsOn: 'nearly equal roots' },
    textbookWide: { sheet: [once(WIDE_D, ...TEXTBOOK)], expect: 'fail', failsOn: 'one large, one small' },
    noZero: { sheet: [once(WIDE_D, 'q = -0.5 * (b + sign(b) * sqrt(D))', 'x1 = q / a', 'x2 = c / q')], expect: 'fail', failsOn: 'all zero but a' },
  },
};

export const jobs = [near, recip, rootJob, lengthJob, growthJob, expJob, angleJob, evenJob, takingsJob, rootsJob];
