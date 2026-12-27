// Chapter 12: small routines. The job format is described in ../kit.js.
//
// Most jobs here turn one number into another. The game judges them with a table driver (sweep and
// tableDriver in src/jobs/): for each value on a deck it calls the routine once, keeps a row { at, value,
// error, cycles, steps }, and fails the deck when one value takes more than its allowance of cycles or
// steps; the checker takes the worst row. fromGame(src, tol, { full: true }) brings that driver, the
// checker, the per-value allowances, the decks (all of their values) and the switched-off operations
// unchanged; the jobs below add memory, the reference and the solutions. The screen does not show a
// per-value allowance among the limits, so the text of each table job states it.
//
// par is the reference's own verdict (error rounded up): time over all the tests, size, and the worst error
// as a multiple of what is allowed.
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
  task: 'Put 1/a in x without dividing. a is a number between 0.9 and 1.1. The tests run your program on 1,105 values of a, one at a time.',
  does: 'Returns 1/a for a between 0.9 and 1.1.',
  fresh: 'In this job the machine keeps 4 digits, and / and sqrt are switched off. The program works on one number, and the check names the value of a with the largest error.',
  accept: 'on every value of a, x is within 0.3% of 1/a and the program takes at most 20 cycles.',
  par: { cycles: 6630, size: 2, error: 0.183 }, views: [], // the error is the formula's, not rounding's
  hints: [
    'x = 2 − a gives 0.9 at a = 1.1, where 1/a is 0.9091. That error is 1%, and 0.3% is allowed. The formula is exact at a = 1 and gets worse as a moves away from 1.',
    'Put the distance from 1 in a variable: t = 1 − a. Then 1/a = 1/(1 − t) = 1 + t + t² + t³ + …. t is at most 0.1 in size, so each term is at most a tenth of the one before it. x = 2 − a is the first two terms, 1 + t. Keep more of them.',
    'Four terms are enough, in two steps outside a loop: one for t, one for x. Write the sum from the inside out: start with 1 + t, multiply it by t and add 1, then do the same once more. Each extra term then costs one × and one +.',
  ],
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
  task: 'Put 1/a in x without dividing. a is a number between 1 and 10. The tests run your program on 9,007 values of a, one at a time.',
  does: 'Returns 1/a for a between 1 and 10.',
  fresh: 'near(u) gives 1/u for u between 0.9 and 1.1. / and sqrt are switched off.',
  accept: 'on every value of a, x is within 0.3% of 1/a and the program takes at most 30 cycles.',
  par: { cycles: 126098, size: 3, error: 0.276 }, views: [],
  hints: [
    'At a = 2 the series from NEAR ONE returns 0, and 1/a is 0.5. A formula made for a near 1 does not reach a = 10. Start from a rough guess x and improve it. The product a × x shows how good the guess is: it is 1 when x is exactly 1/a.',
    'Write a·x = 1 − e, where e is the relative error of the guess. If you multiply x by 2 − a × x, the new product is (1 − e)·(1 + e) = 1 − e². An error of 0.1 becomes 0.01, then 0.0001. Put that step in a repeat.',
    'Set the first guess outside a loop, then repeat the step a fixed number of times (Newton\'s method). x = 0.1 works for every a and needs 7 passes. A straight line in a, from about 0.5 at a = 1 to about 0.05 at a = 10, needs 4. Do not wait for x to stop changing: at a = 2.699 its last digit alternates for ever.',
  ],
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
  task: 'Put the square root of a in r without / or sqrt. a is 0 or a number from 10⁻³⁰⁰ to 10³⁰⁰. The tests run your program on 2,339 values of a, one at a time.',
  does: 'Returns the square root of any number that is not negative.',
  fresh: 'The block "repeat until" is a repeat with no count. It runs its steps again and again until one of its stop if steps holds, for example stop if b < 100. recip(y) gives 1/y for y between 1 and 10.',
  accept: 'on every value of a, r is within 0.3% of the square root and the program takes at most 1,000 cycles. The root of 0 must be 0.',
  par: { cycles: 312585, size: 16, error: 0.273 }, views: [],
  hints: [
    'At a = 3e111 a method that works for ordinary numbers overflows, because recip takes only 1 to 10. Turn a into a number b of ordinary size first. √(100·b) = 10·√b, so each factor of 100 taken out of b puts a factor of 10 into the root. Multiplying by 100 or 0.01 changes no digit.',
    'Set r to 0 and stop if a = 0. Copy a into b and set f to 1. One repeat until makes b smaller until b < 100, another makes it larger until b ≥ 1, and each pass also changes f by a factor of 10. Then find the root x of b, and r is f × x.',
    'If x is above √b then b/x is below it, so replace x by their average, 0.5 × (x + b × recip(x)), and repeat (Heron\'s method). x must stay between 1 and 10 for recip. Starting at x = 10 takes 7 passes. A straight line in b, from 1 at b = 0 to 10 at b = 100, takes 4.',
  ],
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
  task: 'Put the length of v in s: the square root of the sum of the squares of its entries. v has 1 to 10 entries. They can be as large as 10²⁰⁰ or as small as 10⁻²⁰⁰ in magnitude, and the largest number the machine holds is about 10³⁰⁰.',
  does: 'Returns the length of a column: the square root of the sum of the squares of its entries.',
  fresh: 'max(…) gives the largest entry of a column, abs(…) drops the signs, and sqrt(…) is the square root of a number. vᵀ is the column v written as a row, so vᵀ × v is one number: the sum of the squares of the entries. In "steps outside a loop", the step "stop if" ends the whole program.',
  accept: 's is within 0.6% of the exact length. The zero vector must give zero.',
  par: { cycles: 1549, size: 3, error: 0.374 }, views: [], // the lesson is overflow, which the fault's message shows
  hints: [
    'On the test "huge" the entries are about 3e199. Their squares are about 9e398, larger than the machine can hold: this is overflow. On "tiny" the squares are too small and become 0. In both tests the length itself is a number the machine can hold.',
    'If every entry of v is divided by s, the length is divided by s too. Let s be the largest magnitude in v. Then the entries of v / s are between −1 and 1, and the sum of their squares is between 1 and 10.',
    'No loop is needed. Put the largest magnitude in s. Stop if s = 0, because s is then the answer and dividing by it would fail. Then multiply s by the square root of the sum of the squares of v / s. A row × a column, (v / s)ᵀ × (v / s), gives that sum.',
  ],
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
  task: 'Put eˣ in y, for x from −10 to 10. c holds the numbers of the series eˣ = 1 + x + x²/2! + x³/3! + …, that is 1/k! for k = 0 to 40. The tests run your program on 3,094 values of x, one at a time.',
  does: 'Returns eˣ for x from −10 to 10.', fresh: '/ is allowed in this job. sqrt is switched off.',
  earns: 'TEN TO THE K extends this program to x from −100 to 100 and earns the tile exp.',
  accept: 'on every value of x, y is within 0.6% of eˣ and the program takes at most 250 cycles.',
  par: { cycles: 263022, size: 6, error: 0.293 }, views: ['tape', 'drift'],
  hints: [
    'At x = −5, adding the series up term by term gives −0.002135, and eˣ is 0.006738. The terms 5⁴/4! and 5⁵/5! are both 26.04, with opposite signs. Rounding near 26 makes errors of up to 0.005, almost as large as the answer. More terms do not remove them.',
    'For positive x every term is positive, nothing cancels, and the sum keeps its digits. For negative x use eˣ = 1/e⁻ˣ: work with the size of x, and correct y at the end.',
    'Set z to abs(x) and y to 0. Loop over the entries of c from the last to the first: at each one, multiply y by z and add c.here (Horner\'s method). In steps outside a loop after it, stop if x ≥ 0. The next step is reached only for negative x, and turns y into 1 / y.',
  ],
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
const TENK_CYCLES = 350;
const expJob = {
  // 350 cycles, 1,000 steps for each x.
  // limit: was 300 cycles for each x (game). Comparisons cost 1 cycle in Frames, and the repeat runs up to 44 of
  // them. The reference takes at most 263; GROWTH's term-by-term sum, which is accurate enough, takes 304.
  // changed from the game: / is offered (the game switched off / and sqrt here; sqrt stays off), accepted by the
  // owner, as in GROWTH. wide is switched off (the game had no acc here): it works k·2.303 out exactly, so any
  // two 4-digit parts of ln 10 pass (twoPartsWide) and the lesson, a first part whose multiples are exact, is lost.
  ...table(tenToTheK, 0.003, COEFFS), disabled: ['sqrt', 'wide'],
  tests: () => gameTests(tenToTheK)().map((t) => ({ ...t, cycleCap: TENK_CYCLES * t.values.length })),
  driver: tableDriver({
    routine: 'exp', values: (t) => t.values, args: (x) => [x, 'c'], cycles: TENK_CYCLES, steps: 1000, format: fmtValue,
    row: (x, [y]) => ({ at: x, value: y, error: (y - Math.exp(x)) / Math.exp(x) }),
  }),
  routine: 'exp', tiles: ['recip'],
  params: [N('x'), V('c', 'in', ['m']), N('y', 'out')],
  task: 'Put eˣ in y, for x from −100 to 100. c holds 1/k! for k = 0 to 40, the numbers of the series for eˣ. The tests run your program on 3,346 values of x, one at a time.',
  does: 'Returns eˣ for x from −100 to 100.', fresh: 'sqrt and wide are switched off.',
  accept: 'on every value of x, y is within 0.3% of eˣ and the program takes at most 350 cycles.',
  par: { cycles: 356114, size: 15, error: 0.301 }, views: ['tape', 'drift'],
  hints: [
    'At x = 100 the program from GROWTH gives 2.021 × 10³², and eˣ is 2.688 × 10⁴³: 41 terms are too few for a large x. Use eˣ = 10ᵏ·e^(x − k·ln 10), with ln 10 = 2.302585, and choose k so that x − k·ln 10 is small. Multiplying by 10 changes no digit.',
    'Let z be abs(x). In a repeat, subtract ln 10 from z, add 1 to k and multiply f by 10, and stop when z is small. Sum the series at z, multiply by f, and use 1 / y for negative x. If you subtract 2.303 each time, its error of 0.0004 is made up to 43 times, and that is too much.',
    'Split ln 10 into 2.3 and 0.002585. z − 2.3 is always exact here. Stop when z ≤ 1.151, half of ln 10. After the repeat, subtract k × 0.002585 from z in one step. If a value goes over 350 cycles, sum the series as in GROWTH, from the last entry of c to the first: that takes only 2 cycles for each entry.',
  ],
  words: REL('eˣ'), loops: ['once', 'entries', 'repeat'], signs: ['+=', 'stop if'], funcs: ['abs', 'sign'],
  reference: EXPO('2.3', '1.151', 'z = z - k * 0.002585'),
  solutions: {
    naive: { sheet: growthJob.reference, expect: 'fail', failsOn: 'x = 100' },
    oneConstant: { sheet: EXPO('2.303', '1.151', null), expect: 'fail', failsOn: 'x = 100' },
    timesK: { sheet: EXPO('2.303', '1.151', 'z = abs(x) - k * 2.303'), expect: 'fail', failsOn: 'x = 100' },
    // GROWTH's other passing program, one term after another: 3 cycles for each entry of c in place of 2.
    powers: {
      sheet: [...EXPO('2.3', '1.151', 'z = z - k * 0.002585').slice(0, 3), once('p = 1'),
        loop('c', 'rows', ['y += c.here * p', 'p = p * z']), once('y = f * y', 'stop if x >= 0', 'y = 1 / y')],
      expect: 'pass',
    },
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
  hidden: true, // dropped from the list: it repeats the method of TEN TO THE K (a constant in two parts)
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
    row: (x, [p]) => ({ at: x, value: p, error: (p - Math.sin(x)) / Math.sin(x) }),
  }),
};
const POLY = (a, b, c) => [once('z = x * x', `p = x * (${a} - z * (${b} - z * ${c}))`)];
const evenJob = {
  ...evenTable,
  routine: null, tiles: [],
  params: [N('x'), N('p', 'out')], // p, as the game's check names it in its messages
  task: 'Put sin x in p, for x from 0.001 to 1.571 (a quarter turn). The series is sin x = x − x³/6 + x⁵/120 − …. The tests run your program on 27,575 values of x, one at a time.',
  does: 'Returns sin x for x from 0.001 to 1.571.', fresh: 'There is no loop in this job. You choose the numbers in the formula yourself, and the machine keeps 4 digits of each.',
  earns: 'The series needs four terms for this accuracy. Your program does it with fewer.',
  accept: 'on every value of x, p is within 0.15% of sin x and the program takes at most 7 cycles.',
  par: { cycles: 165450, size: 2, error: 0.337 }, views: [], // the error is the polynomial's, not rounding's
  hints: [
    'With three terms of the series, p is 1.004 at x = 1.571, where sin x is 1. The error is nearly 0 for small x and grows quickly past x = 1. A fourth term would remove it, but the program then takes 8 cycles.',
    'Keep three terms and change their numbers. With z = x × x, the form x × (1 − z × (0.1667 − z × 0.008333)) takes 6 cycles in all. Make 0.008333 a little smaller: the error at x = 1.571 falls, and a small error of the opposite sign appears at smaller x.',
    'Lower the last number until those two errors are about the same size: it comes out near 0.0079, and that passes. To go lower still, change 0.1667 and 1 slightly as well, until the error has several peaks of about equal size and alternating sign. A polynomial with this property is called minimax.',
  ],
  words: REL('sin x'), loops: ['once'],
  reference: POLY('0.9999', '0.166', '0.007603'),
  solutions: {
    naive: { sheet: POLY('1', '0.1667', '0.008333'), expect: 'fail', failsOn: 'x = 1.571' },
    twoTerms: { sheet: [once('p = x * (1 - 0.1667 * x * x)')], expect: 'fail', failsOn: 'x = 1' },
    fourTerms: { sheet: [once('z = x * x', 'p = x * (1 - z * (0.1667 - z * (0.008333 - z * 0.0001984)))')], expect: 'fail' },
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
  task: 'Put the sum of the entries of v in s. v holds up to 1,024 amounts. w is a working column with one entry for each power of two up to the length of v: 11 entries for 1,024 amounts. Nothing is stored in w at the start.',
  does: 'Returns the sum of a column.',
  fresh: 'In this job the machine keeps 4 digits. A loop can be one of the steps of another loop. It runs in full at every position of the outer loop. In a loop over w inside a loop over v, v.here stays the same entry while w.here moves. A stop if in the inner loop ends only the inner loop.',
  earns: 'Your program sums 1,024 amounts to within 0.8% in 4 digits, with only 11 working entries.',
  accept: 's is within 0.8% of the exact sum. For n amounts the program takes at most 3.6·n + 4 cycles, which is 3,690 for 1,024 amounts.',
  par: { cycles: 89738, size: 12, error: 0.495 }, views: ['tape', 'drift'],
  hints: [
    'On "steady takings" every amount is 0.7777. A total above 100 keeps one decimal, so each amount then counts as 0.8, and the result is 816.6 in place of 796.4. Adding two numbers of about the same size loses much less.',
    'Add two amounts, then two sums of 2, then two sums of 4, and so on. Each amount then goes through about 10 additions, not 1,000. Only one sum of each size has to wait for its partner, so w is long enough: its first entry holds 1 amount, the next a sum of 2, the next a sum of 4. 0 means free.',
    'Set w to 0. For each entry of v, put v.here in t and loop over w: keep w.here in old, store t in w.here, and stop if old = 0. If the loop goes on, the place was taken: add old to t and set w.here back to 0. After both loops, add up w from its first entry to its last. This is pairwise summation.',
  ],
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
  task: 'Put the two real roots of a·x² + b·x + c = 0 in x1 and x2, in either order. a is not 0. The two roots can be equal, and a root can be 0.',
  does: 'Returns the two real roots of a·x² + b·x + c = 0.',
  fresh: 'wide(…) works out the formula inside with twice as many digits, and rounds it once at the end. sign(b) is 1 or −1, and 1 when b is 0.',
  accept: 'each root is within 0.3% of its exact value. A root that is exactly 0 must be 0.',
  par: { cycles: 880, size: 7, error: 0.222 }, views: ['tape', 'drift'],
  hints: [
    'On "one large, one small" the equation is x² − 1,000·x + 1 = 0, with roots 999.999 and 0.001. The square root of b² − 4·a·c rounds to 1,000, so subtracting it from 1,000 gives 0 and the small root is lost. The large root adds the two numbers and comes out right.',
    'Compute only the root in which nothing cancels, and get the other from the product of the roots, c/a. sign(b) picks the safe sign: with D = b² − 4·a·c and q = −(b + sign(b)·√D)/2, the roots are q/a and c/q.',
    'On "nearly equal roots" b × b and 4 × a × c are almost equal, and rounding each of them leaves D with no correct digit. Put wide(…) around the whole formula for D. When b and c are both 0, q is 0 and c / q fails: set x1 and x2 to 0 first, then stop if q = 0 before the two divisions.',
  ],
  words: { off: 'the worse root is off by', of: 'of its size' },
  loops: ['once'], signs: ['stop if'], funcs: ['abs', 'sign', 'sqrt', 'wide'],
  reference: [once(WIDE_D, ...STABLE)],
  solutions: {
    naive: { sheet: [once(PLAIN_D, ...TEXTBOOK)], expect: 'fail', failsOn: 'one large, one small' },
    stablePlain: { sheet: [once(PLAIN_D, ...STABLE)], expect: 'fail', failsOn: 'nearly equal roots' },
    textbookWide: { sheet: [once(WIDE_D, ...TEXTBOOK)], expect: 'fail', failsOn: 'one large, one small' },
    // twice the digits for the whole textbook formula: still nothing left of the small root when c is tiny
    textbookAllWide: {
      sheet: [once('x1 = wide((-b - sqrt(b * b - 4 * a * c)) / (2 * a))', 'x2 = wide((-b + sqrt(b * b - 4 * a * c)) / (2 * a))')],
      expect: 'fail', failsOn: 'large b, tiny c',
    },
    noZero: { sheet: [once(WIDE_D, 'q = -0.5 * (b + sign(b) * sqrt(D))', 'x1 = q / a', 'x2 = c / q')], expect: 'fail', failsOn: 'all zero but a' },
  },
};

export const jobs = [near, recip, rootJob, lengthJob, growthJob, expJob, angleJob, evenJob, takingsJob, rootsJob];
