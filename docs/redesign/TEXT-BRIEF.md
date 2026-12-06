# Text brief (steps D and E)

For every agent rewriting player-facing text. Read `PLAN.md` first (§1, §2.2, §2.5, §2.6, §4),
then `docs/rework/STYLE.md` and https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing.

## The owner's words

"there's too much text and its too llm-ese." "It seems to do pretty bad ... when told to simply
rewrite a block of text but shorter - think of what you're doing much more as a re_design_
meant to make things more legible, more tacitly intuitive." "they shouldn't say things like
acceptance criteria that always hold - its fine to assume that there's some global rules that
hold unless otherwise noted. It'd be nice if levels introduce a relevant function or similar
when they're supposed to be intro-ing that, so I dont have to dig through the manual and
guess." "I just want things to be smoother and get me to the interesting stuff more quickly."

## The reader

Knows Python and NumPy. Remembers what a matrix, a linear system and an eigenvalue are, not
the algorithms. Wants to read one or two lines and start typing.

## Method

For each job, read the whole definition (tests, check, limits, solutions) until you know what
is asked and how it is checked. Then decide what the player needs at that moment, in what
order, write that, and leave the rest out. Do not compress the old sentences: start from the
job, not from its old text.

- `task`: what to produce, in one or two sentences. Maths and code where they are shorter.
- `accept`: one plain line, only what is specific to this job. If the exact formula is long,
  the plain line goes here and the formula in `detail`.
- `limit`: only if a limit binds (a naive solution would hit it). Safety caps are not stated.
- `inputs`: only facts a solution depends on. Sizes and ranges that no strategy depends on
  are left out. A guarantee the player would otherwise have to worry about (for example
  "elimination leaves exact zeros, so `A[k, k] == 0` is a safe test") belongs here or in `detail`.
- `summary`: what the job is, for the board. It names the problem, never the method.
- `intro`: only what is new to this player at this job and specific to this machine or this
  game: a machine fact (rounding, cycle costs, `acc`), a built-in that is not plain Python or
  NumPy, a native of the job (`apply`), a library routine that first becomes callable, a place
  where the machine differs from Python. Never explain `if`, `for`, indexing or `return`.
  Each item: `name`, one line of `text`, a short `code` example that runs on the machine.
- `hints`: at most three, each at most two sentences, each stronger than the last. The first
  says what the failing test shows, with its numbers. The last may state the method in words
  or in code-like form. No questions without answers.
- No client stories, no personified machine, no statement of a global rule (PLAN §2.2 lists
  them), no mention of things the screen already shows (which arrays are writable, the
  library a job files into).
- Everything stated must be true of the job as implemented. Check tolerances, limits and
  test contents against the code. A method is never named in `summary`, `task` or `accept`.
- Player text says "test", not "deck"; "Python", not "order code"; "cycles" for cost.

## Calibration: three cards from the pilot

```js
// ADD, the first job: its intro teaches the rounding rule
brief: card({
  summary: 'Add four numbers and see how each result is rounded',
  task: `Return <code>v[0] + v[1] + v[2] + v[3]</code>.`,
  accept: `Within 2% of the exact sum.`,
  reference: { 'four numbers': { s: '107.5' } },
}),
intro: [
  { name: '3 significant digits',
    text: `Every operation on reals is rounded to 3 significant digits before the next one uses it. A tie goes to the even digit.`,
    code: `7.50 + 100      # 107.5   → 108\n1000 + 4.56     # 1004.56 → 1000\n0.01 + 0.00456  # 0.01456 → 0.0146` },
  { name: 'Tape',
    text: `Lists each operation as exact result → stored result. Press Step to go one line at a time.`,
    code: `104 + 2.50 = 106.5 → 106` },
],
hints: [
  `<p>Line 1 leaves out <code>v[3]</code>, which is 100.</p>`,
],

// LEDGER
brief: card({
  summary: 'Sum a long list without losing the small entries',
  task: `Return the sum of <code>v</code>, correct to its 3rd significant digit.`,
  accept: `Within 2 units in the 3rd digit: for a sum of 1.48, within 0.02.`,
  limit: `6 cycles per entry of <code>v</code>.`,
  detail: `<p>The unit is the 3rd digit of T = max(|exact sum|, &Sigma;|v[i]| / 10), so when the entries cancel the result is measured against a tenth of their total size.</p>`,
}),
intro: [
  { name: 'Cycles',
    text: `Real <code>+ - *</code> and comparisons cost 1 cycle, <code>/</code> costs 4, <code>sqrt</code> 8. Ints, indexing, assignment and loops are free.`,
    code: `t = a + b * c   # 2 cycles\nq = a / b       # 4 cycles` },
],
hints: [
  `<p>On <em>pence after pounds</em> (1, then 120 entries of 0.004; exact sum 1.48) each addition is 1.00 + 0.004 = 1.004 &rarr; 1.00, so a plain loop returns 1.00. Adding in another order fails on <em>pence either side</em>.</p>`,
  `<p>After <code>t = s + y</code>, the quantity <code>(t - s) - y</code> is the rounding error of that addition: here (1.00 &minus; 1.00) &minus; 0.004 = &minus;0.004.</p>`,
  `<p>Keep a correction <code>c = 0</code> beside <code>s</code>. For each entry <code>a</code>: <code>y = a - c; t = s + y; c = (t - s) - y; s = t</code>. That is 4 cycles per entry.</p>`,
],

// ZERO
brief: card({
  summary: 'Solve A·x = b when a diagonal entry can be 0',
  task: `Solve A&middot;x = b for <code>x</code>. A diagonal entry can be 0, at the start or after some elimination steps.`,
  accept: `Each equation balances to within 3% of the size of its terms.`,
  detail: `<p>For every row i: |b[i] &minus; A[i, :]&middot;x| &le; 0.03 &times; (|b[i]| + &Sigma;<sub>j</sub> |A[i, j]&middot;x[j]|). A holds whole numbers and elimination leaves exact zeros, so <code>A[k, k] == 0</code> is a safe test.</p>`,
}),
intro: [
  { name: 'a, b = b, a',
    text: `Swaps two entries, or two rows written as slices. Free.`,
    code: `A[k, :], A[q, :] = A[q, :], A[k, :]\nb[k], b[q] = b[q], b[k]` },
],
hints: [
  `<p>On <em>zero in the corner</em> (A = [[0, 1], [1, 1]]) the first step divides by A[0, 0] = 0. Row 1 has a nonzero entry in column 0.</p>`,
  `<p>Swapping two rows of A, with the same two entries of b, does not change the solution.</p>`,
  `<p>At each step k, find the first row q &ge; k with A[q, k] &ne; 0 and swap rows k and q in A and b. It can be needed at any step: on <em>zero appears later</em>, A[1, 1] becomes 0 after step 0.</p>`,
],
```
