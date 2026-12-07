# Redesign plan (December 2026)

Branch `redesign`. This file is the shared brief for every agent on the redesign.

## 1. What the owner asked for

The owner played the game and reported (paraphrased, all of it is in scope):

- Too much text, and it reads like LLM output. The manual is far too long. Rewriting blocks
  "but shorter" does not work: this is a *redesign for legibility*. Nothing in the existing
  text or layout is precious; significant rewrites are authorised.
- Drop the rule that `n` is silently the length of some input. A size is either an argument
  or the player calls `len()`.
- More Python/NumPy comforts (`.T`, comprehensions, `zip`, indexing), unless one would defeat
  a teaching point. Less mental overhead, quicker to the interesting part.
- Job board: cards of different sizes and a view that jumps to the top when something is
  expanded. Wanted: pick a chapter, then see its jobs. Each entry should say what the job is.
- Job sidebar: no acceptance text that holds for every job (global rules are assumed). A
  job that introduces a function or syntax shows it there, so the manual need not be searched.
- Console: add breakpoints; test decks collapsed by default; remove FAST and the speed bar;
  more room for code; remove status sentences such as "Ready. Press RUN"; buttons say what they
  do and are disabled when they do not apply.
- Opening jobs: drop all but the one or two about rounding. LEDGER is good, but it needs the
  rounding rule explained first.
- Show the type (int / real) in the variable boxes.
- Colour the memory boxes a line touches: for `tmp += A[i]`, the `tmp` box and the `A[i]`
  cell, with a toggle for index variables.
- A box or tab, always at hand, listing the built-in functions and the saved library routines
  callable in this job.
- Overall: fewer things to read, look at or adapt to that are not the central loop
  (read the task → write code → run → see why it failed).

## 2. Decisions

### 2.1 Language (the "order code" is now simply called Python in player text)

Kept: decimal p-digit reals with shadows, exact ints, the cost table, faults, the
accumulator `acc` (still a per-job feature), declared workspaces (a program cannot create a
named array; jobs that teach storage limits depend on this).

Changed:

1. **No implicit dimension names.** `n`, `m` … are no longer predefined. Added: `len(v)`,
   `len(A)` (rows), `A.shape` (`m, n = A.shape`, `A.shape[0]`). The signature line above the
   editor is exactly `def name(args):` with no comment after it.
2. **Vector operations are always available** (no `vector` feature gate): slices, vector
   arithmetic, `dot(u, v)`.
3. **Added**, all at the same per-element cost as the equivalent loop, free where the loop
   would be free:
   - negative indices and slice bounds, counted from the end (out of range still faults);
   - `A.T` (a view, free), `A @ x`, `x @ y` (= `dot`), `A.T @ x`;
   - `for x in v:`, `for i, x in enumerate(v):`, `for a, b in zip(u, v):`;
   - `sum(...)`, `max(...)`, `min(...)` over a vector or a generator expression,
     accumulated left to right in p digits (`sum(a * b for a, b in zip(x, y))`);
   - list comprehension as a vector value: `x[:] = [b[i] / d[i] for i in range(n)]`,
     usable wherever a vector expression is (assignment to a slice, argument of `dot`/`sum`);
   - tuple unpacking where needed for the above.
4. **Jobs 0.1 TOTAL, 0.2 PRODUCT, 0.3 TABLE are removed.** Their library routines `inner`
   and `matvec` go: callers use `dot(x, y)` / `x @ y` and `y[:] = A @ x`. Chapter 0 becomes
   "Rounding": ADD (the rounding rule, shown on the tape), SMALL DIFFERENCE, LEDGER, in that
   order and all three required (LEDGER is no longer optional; like any job it can be skipped).
5. Every job solution in `src/jobs` and every test program is converted (dimension lines
   added, `inner`/`matvec` replaced). SIZE counts the added lines; `par` and the frozen
   baselines are regenerated. TIME and ERROR of converted solutions must not change, except
   where `dot`/`@` replaces a player routine and the figures are re-derived and checked.
6. Saves: version bump. Saved programs get the dimension lines prepended; results are marked
   stale; data for removed jobs and pins of `inner`/`matvec` are dropped.

### 2.2 Job card (schema v2, `src/jobs/card.js`)

```js
brief: card({
  summary: 'Solve A·x = b when a pivot can be zero',  // board line, ≤ 60 chars, no trailing period
  task:    'Solve A·x = b for <code>x</code>.',        // 1–2 sentences: what to produce
  accept:  'Each row of A·x is within 3% of b.',       // optional, one line, only what is specific
  limit:   'At most 6 cycles per entry of v.',         // optional, one line
  inputs:  'A can have zeros on its diagonal.',        // optional, one line: facts the signature
                                                       // and the memory panel do not show
  detail:  '<p>…</p>',                                 // optional fine print behind a "details"
                                                       // disclosure: exact formula, input family
  reference: {...},                                    // unchanged
}),
intro: [                                               // replaces notes.syntax / unlock notes
  { name: 'a, b = b, a', text: 'Swap two entries. Free.', code: 'b[k], b[q] = b[q], b[k]' },
],
hints: ['…'],                                          // ≤ 3, each ≤ 2 sentences, plain HTML
```

`from`, `body`, `given`, `ret`, `acceptPlain`, `note`, `acceptedNote`, `budget` are removed.
The client story is dropped from cards (a chapter may keep one sentence of setting in its
intro). `intro` lists every built-in, syntax form, machine feature (`acc`), native (`apply`)
or library routine the player first needs in that job, each with a one-line description and
a short example. A job that introduces nothing has no `intro`.

**Global rules** are stated once (manual, "Rules") and never on a card:
inputs are as described; "A", "b" in an acceptance rule mean the inputs as sent; any method that passes is accepted; arrays shown as read-only
fault when written; no program creates arrays; results are checked in ordinary double
precision against the inputs as loaded (a job that checks differently says so on its card);
the error figure is measure ÷ tolerance and
passes at ≤ 1; TIME is cycles summed over all tests, SIZE is statements.

### 2.3 Job screen

```
[‹ Jobs]  1.4 ZERO                           time 1 048   size 14   error 0.12      [A B C] [☰]
+-- Brief (≈270px) ------+-- Code ---------------------------+-- Machine ----------------+
| Solve A·x = b for x.   | def zsolve(A, b, x):              | A 2×2      b       x       |
| Accept  …              |  1 ● for k in range(n - 1):       | [cells]                    |
| NEW  a, b = b, a  …    |  2     …                          | k int 0   m real 1.00      |
| Hints ▸                |                                   +----------------------------+
| Tests ●●●○○○○○ ▸       | [▶ Run] [Step] [Reset]            | [Tape] [Library] [Try]     |
+------------------------+-----------------------------------+----------------------------+
```

- The editor has the full height of the centre column. The tape, the library list and the
  immediate line ("Try") are tabs under the memory panel.
- **Run** runs every test at full speed, stops at a breakpoint or at the first failing test,
  paused where it failed with memory shown. **Step** executes one statement of the selected
  test. While paused, Run reads **Continue**. **Reset** clears the run. FAST and the speed
  slider are removed. Buttons that do not apply are disabled. There is no status sentence:
  a failure is one line next to the failing test ("test 2 · division by zero · line 10");
  success shows the three figures and a "Next job" button.
- **Breakpoints**: click the gutter. Always available.
- **Tests** are a row of dots, collapsed; expanding lists names, limits and results;
  clicking one selects it for Step.
- **Access colours**: while paused, the memory cells and variable boxes that the *next*
  statement reads (one colour) and writes (another) are outlined, and the same names in the
  highlighted source line are tinted to match. A toggle "indices" (default off) includes
  variables used only inside subscripts.
- **Types**: each variable box shows `int` or `real`.
- **Library tab**: built-ins available in this job (signature, one line, cost), natives of
  this job with cost, and library routines callable here (signature, one line, whose source:
  yours or the Bureau's; click shows the source read-only).
- **No gradual unlocking, no guided tutorial steps, no coach marks.** `unlocks.js`,
  `tutorial.js` and the notes machinery are removed; everything above is visible from the
  first job. The first job's `intro` box carries what a newcomer needs.
- Slots A/B/C, VALUE/DRIFT and hints stay but are small. Anything else on the screen has to
  justify itself against "is it part of the loop".

### 2.4 Job board

Two panes. Left: the list of chapters (number, name, done/total), core chapters first, then
tracks. Right: the selected chapter: one or two sentences of introduction, then its jobs as
rows of equal height: number, title, `summary`, state (new / done with the three figures /
stale), and "adds `zsolve`" when the job files a library routine. Clicking a row opens the
job. No hover drawer, no expanding rows, no scroll jumps; the selected chapter is remembered.

### 2.5 Manual

One sheet, three short parts, about one screen each at most:
1. **The machine**: digits and the rounding rule with one worked line; drift; the cost table.
2. **Python on this machine**: a cheat-sheet table of what exists, and the list of
   differences from Python (short).
3. **Rules and scoring**: the global rules of 2.2; keys.
The 1958 story is cut to at most two sentences on the title screen. Chapter introductions
live on the board.

### 2.6 Text

All player-facing text is rewritten to `docs/rework/STYLE.md` and
https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing. The method is to decide what
the player needs at that moment, in what order, and delete the rest; it is not to compress
the existing sentences. Maths and code in place of prose wherever they say it shorter.

## 3. Work order

| Step | What | Files | Depends on |
|---|---|---|---|
| A | Language additions (2.1 items 2–3), `accesses` of the next statement for the UI, card schema v2 accepted alongside v1 | `src/engine/*`, `src/jobs/card.js`, engine tests, `API.md` §6 | — |
| B | Remove implicit dimensions; convert every solution and test; remove TOTAL/PRODUCT/TABLE and `inner`/`matvec`; regenerate `par` and baselines; save migration | `src/engine/*`, `src/jobs/*` (code only, not text), `src/ui/save-format.js`, `src/ui/store.js`, tests | A |
| C | UI: job screen, board, manual shell, library tab (2.3–2.5) | `index.html`, `styles/*`, `src/ui/*` (not save-format/store), `scripts/ui-*.mjs` | A |
| D | Text: cards, intro boxes, hints, chapter intros, test names, check messages, by chapter group | `src/jobs/chNN-*.js` text fields, matching tests | B |
| E | Manual text, built-in descriptions for the Library tab, fault and compile messages | `src/ui/manual-text.js` (new), `src/engine` message strings | A |
| F | Integration: merge, delete v1 card support and dead code, full tests, `npm run ui-check`, screenshots reviewed, deploy | all | all |

B and C run in parallel in separate worktrees; D and E follow B (D and E in parallel with
the rest of C). Each agent commits after every stage with `npm test` green for its area.

## 4. Amendments after the Codex review (these override anything above that conflicts)

**4.1 Semantics of the new forms.** Each is defined by what it does to the machine, so that
it can be tested. Step A writes these into `API.md` §6 with tests of values, cycles, steps,
drum touches and aliasing.
- `x @ y` is `dot(x, y)` exactly (first product seeds the sum; ints become reals; 2n−1
  cycles). `A @ x` is the vector whose entry i is `dot(A[i, :], x)`, rows in order. Like every
  vector expression it is fully evaluated before anything is stored: `x[:] = A @ x` uses the
  old `x` in every row. `A @ B` is not provided.
- `A.T` is a view of the same storage: read-only flag kept, no copy, free. On an array with
  a triangular mask it is a fault with a plain message.
- `sum`, `max`, `min` over a vector, generator or comprehension: seeded with the first
  element, then left to right (n−1 operations at the usual cost; int operands stay exact and
  free). Empty: `sum` gives int 0, `max`/`min` fault. Two-argument `max(a, b)` is unchanged.
- In a statement that assigns to `acc`, `sum`, `dot` and `@` are evaluated at double length,
  as `dot` is today.
- `for x in v`, `enumerate`, `zip`: each iteration costs one step, as a `range` loop does,
  and reads its elements at the start of the iteration. `zip` of unequal lengths faults.
- Generators and comprehensions: one step per candidate (filtered-out ones included; an
  `if` filter is allowed); the step cap and the stop button are honoured inside the
  traversal, in Run and in Try. A comprehension value is a temporary: it can be the right
  side of a slice assignment or an argument of `dot`/`sum`/`max`/`min`/`@`; it cannot be
  bound to a name or passed to a routine. Its length is capped at the size of the largest
  array in the job's memory.
- Existing rule, restated: a vector statement reads all its operands, then writes. On drum
  jobs that is a different access order from the element loop and costs accordingly.
- Out-of-range indices (either sign) and masked cells still fault.

**4.2 Dimensions, routine by routine.** A size that a routine's arguments determine is
taken with `len`/`.shape`. A size they do not determine (the grid side `m` in Chapter 6)
becomes an explicit int argument. Shape checks between arguments stay inside the engine.
The implicit bindings in the immediate line go too.

**4.3 Saves.** One known player, who has said nothing is precious. v3 → v4: dimension lines
are prepended to saved programs (best effort; a program that then fails to compile simply
shows its error), every library pin is cleared (callers fall back to the Bureau routine
until the job is run again), results are marked stale, removed jobs are dropped. Old v1/v2
archives are discarded. The migration is one pure function with tests:
`migrateV3toV4(save, info)` in `src/ui/save-migrate-v4.js`, written by step B, wired in by C.

**4.4 Run, as an engine contract** (step A, `docs/redesign/INTERFACES.md`). One call runs
the tests in order, traced and pausable, with breakpoints, and ends in exactly one of:
`breakpoint` (paused; Continue passes it once), `fault` (paused on the faulting line),
`rejected` (a test finished and its check failed: its end state is shown with the check's
message), `over-limit` (every test passed but an aggregate limit failed: shown beside the
figures), `accepted`. A statement typed into Try while paused changes memory; the job is
graded only by a fresh Run.
**Access preview**: a side-effect-free query for the statement about to run: scalar reads,
scalar writes, cell reads, cell writes (a cell both read and written is marked as both),
and which scalars occur only inside subscripts. It must not touch memory, tape, drum
recency or native call counts. For `a and b` it covers `a` only when `a` decides. On a call
line it reports the caller's argument arrays (whole views) and scalars.

**4.5 Library tab.** For each routine callable in the job: signature, one line, cost if a
native, and whose it is. The player's own source can be viewed. Bureau source stays sealed
while the job it comes from is unsolved.

**4.6 Things the mock-up left out.** A job with several routines has a tab per routine above
the editor. A job with a picture (drum fetches, signed-error plot, field) shows it as a tab
beside Tape/Library/Try and switches to it when it first has data. "Use in library" (pin)
stays reachable from the result line.

**4.7 Ownership.**
- A: `src/engine/*`, `src/jobs/card.js`, engine tests, `API.md`, and
  `docs/redesign/INTERFACES.md` (Run outcomes, access preview, card v2 and `intro`, the
  callable listing `libraryListing(job, …)`, the signature of `migrateV3toV4`). A writes
  INTERFACES.md first and commits it before implementing.
- B: `src/jobs/*` code (not text), `test/curriculum*`, baselines, `save-migrate-v4.js`.
  Before converting, B records TIME and ERROR per test for every listed solution and asserts
  afterwards that they are unchanged, listing every exception with its reason.
- C: everything else under `src/ui`, `styles`, `index.html`, `scripts/ui-*.mjs`, and the
  tests `ui-logic`, `unlocks`, `save-format`, `interfaces`, `store` (UI). C removes
  `unlocks.js`, the tutorial and the notes machinery, keeps "hints opened" and the
  fresh-save test working without them, and gives the dev fixture v2 cards.
- D: text fields of `src/jobs/chNN-*.js` and `test/curriculum-text.test.js`.
- F regenerates the wording-sensitive platform fingerprints after reviewing numerical
  differences separately.

**4.8 After the re-check.**
- A computed vector operand (a comprehension or vector expression) of `@`, `dot`, `sum` is
  evaluated once into its temporary, then used; a memory-backed operand is read by each
  row's `dot` as it is reached.
- Comprehension length cap: the largest array in the job's memory, or 64 if larger.
- Stopping inside a statement: traversals count steps and yield to the time slice like
  statements do, so Run can be stopped mid-traversal (the statement's pending writes are
  discarded, as for a fault). Try runs synchronously under a small step budget and rolls
  back with a plain message when it exceeds it. The access preview never runs a generator:
  for a statement containing one it reports the whole arrays and the scalars named in it.
- Run outcomes: `rejected` covers every test that finished without a fault and is not ok
  (failed check, per-test allowance exceeded, a driver's `ctx.fail`), with the engine's
  reason and end state. `over-limit` is for aggregate limits only. The paused line may be
  null (a fault raised by a driver).
- Global rule wording: "ERROR ≤ 1 meets the numerical tolerance" (a test can still fail its
  allowance).
- Pictures: a job with several keeps the existing selector; the console switches to the
  picture tab automatically at most once per job visit.
- Ownership corrections: `test/store.test.js` is an engine test (A, then B). B also owns the
  engine's dimension-removal changes and tests, after A lands. `src/ui/manual-text.js`: C
  writes a placeholder, E replaces it. D owns test-name references and assertions when it
  renames tests. The numerical baseline for B's before/after comparison is captured from
  commit `4813ec6` (before A), with `scripts/baseline.mjs`, Bureau sources included, so
  that a change introduced by A is caught as well.
