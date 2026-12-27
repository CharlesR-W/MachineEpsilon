# Porting MACHINE EPSILON to Frames: guide for chapter agents

The owner plays this game himself and asked for the change. His words on why:

> I end up spending a lot more time thinking about index errors than I do about any of the
> algebra. [...] I can look at the things that we have set up now and it still takes me 5-10
> minutes to do a puzzle where I know the algorithm to use within the first five seconds.

Frames is the answer he approved: a program is a short list of blocks (a loop that visits the
diagonal, rows, columns or entries of an array; "repeat N times"; "once"), and each step is a
formula over named parts of the arrays cut at the loop's current position (`A.below`,
`A.belowRight`, `x.here`). A finished job becomes a tile that later jobs call. The whole game is
now being moved to Frames, one agent per chapter.

Things he has said that bind every decision here:

- The player should **invent** each method from well-chosen tests, not be led to it. A job's
  obvious first program should fail in a way that shows why. Do not breadcrumb.
- Build up levels of abstraction as fast as is reasonable: once the player has written
  something by hand, a tile or sign does it in one step from then on.
- Minimal reading; the screen should explain itself; plain words; standard mathematical terms
  ("Krylov", "sparse"), and tiles named after the method (`householderQR`, not `mirrors`), as long
  as a name does not give away the answer of the job that earns it.
- No job is ever locked. A player who has not solved an earlier job gets the Bureau's stand-in
  for its tile, which is correct but a little worse.
- It is fine to be "a little unfaithful to the original or lack some of the complexity if it
  still supports learning the basic ideas".

## 1. Where things are

| Path | What |
|---|---|
| `src/frames/lang.js` | The interpreter: parts, blocks, parsing, `execOrder`, `runSheet`. **Read it whole.** |
| `src/frames/kit.js` | Helpers for job files: `M`, `V`, `N` (parameters), `loop`, `once`, `repeat` (blocks), `fromGame` (reuse a game job's tests and checker), small test makers. |
| `src/frames/jobs.js` | The registry: `JOBS`, `MAIN_LINE`, `judge`, `loadDeck`, `routinesFor`. The job format is documented at the top of `kit.js`/`jobs.js`. |
| `src/frames/chapters/chNN.js` | **Your file.** `export const jobs = [...]`. |
| `scripts/frames-check.mjs` | `node scripts/frames-check.mjs chNN [--tests]`: judges every reference and every entry of `solutions`. |
| `src/jobs/chNN-*.js` | The game's job today: `brief`, `intro`, `hints`, `tests`, `check`, `limits`, `par`, `solutions` (intended, naive, alternatives, in the old typed language), `reference` (Bureau stand-in). Your source of truth for what the job teaches. |
| `docs/JOB-AUTHORING.md` | How the old jobs were specified (solutions, par, Bureau rule, library). |
| `docs/frames/hard-jobs.html` | What was found to fit and not fit Frames, and the proposed main line of tile-earning jobs. Read sections III–V. |
| `docs/frames/play.html` | The prototype screen (for orientation only). |

## 2. This round: feasibility (no player text, no UI)

For **every job of your chapter** decide which of these it is, and do the work that goes with it:

- **A. Fits today.** Write its Frames definition in your chapter file: `fromGame(oldJob, tol)`
  for tests and checker, `params` with roles (`in`, `out`, `inout`, `scratch`), named dimensions
  and triangle masks, the `loops`, `signs`, `funcs`, `parts` and `products` it offers, the tile
  it earns (`routine`) and a `reference` program that passes. Add
  `solutions: { intended: { sheet, expect: 'pass' }, naive: { sheet, expect: 'fail', failsOn: '<test name>' }, ... }`:
  the naive entry is what a player who has not yet had the job's idea writes first in Frames.
  Translate the old job's other solutions where they still make sense.
- **B. Fits with a supplied program.** Something small is missing (an operator the client
  supplies such as `apply`, a double-length accumulation, a primitive). Give the job a local
  `natives: { name: { params, does, native(sub, env) → cycles } }` (see `residual` in `ch03.js`)
  with an honest cycle cost, and proceed as in A. Say in your report why it is a native.
- **C. Needs the language to grow.** Do **not** edit `src/frames/lang.js`. Write the program
  you wish you could write, in the notation you propose, as a comment beside the job (or a
  disabled entry), and file a request (section 4). If a clumsy version is possible today, also
  write that so the job is checked.
- **E. Needs the judge to grow.** The notation can say the program, but `fromGame` cannot run
  the job: the old job has a `driver` (it calls one routine several times, or several routines,
  or changes inputs between calls: STANDING ORDER, TURN), the player writes more than one routine,
  the checker reads `info.result`, `info.table`, `info.calls` or samples, a test carries its own
  cycle cap, call quota (`calls`) or allowance, or the job forbids an operation (LENGTH forbids
  division and square root; today nothing stops a typed formula from using them). A platform
  agent is building this in parallel. Your part: write the Frames program(s) as far as today's
  judge lets you check them (a job-local `tests`/`measure` that imitates the driver is fine for
  now), and state in the report exactly what the judge must supply for this job: which routines,
  called in what order with what loaded between calls, what is counted or capped per test, what
  the checker needs to see. Quote the old job's file and line.
- **D. Does not belong in Frames** (the job is about indices themselves, or its lesson
  disappears when a block operation does the work). Say so, with what you would do instead:
  drop it, merge it into a neighbour, or change what it asks so the lesson survives.

For each job also answer, by running things rather than by reasoning alone:

1. **Does the lesson survive?** The old `solutions` and `hints` say what the job is for. In
   Frames, does the naive program still fail on the test meant to catch it, and the intended one
   pass with room (error at most half the tolerance)? Block operations can change the order of
   arithmetic, so check, and if the lesson moved or vanished say exactly how.
2. **What does it cost?** Report the reference's time (cycles) and size (steps) beside the old
   `par`. Note any per-test cycle limit, allowance or call quota of the old job (`limits`, deck
   `cycleCap`, `calls`) that the Frames program cannot meet or that no longer bites.
3. **Tiles.** Which earned tiles it uses, and what tile it earns for later jobs: name (after
   the method, unless that gives away this job's answer), parameter list designed for its later
   callers, and which later jobs (any chapter) would call it. A tile must do in one step only
   what the player has already written by hand.
4. **Is it still a good job?** Now that the indices are gone, is it too trivial (one obvious
   step), a near-duplicate of its neighbour, or worth keeping as is? Be candid: fewer, better
   jobs is a fine outcome.

A job can be in two categories (C and E, say); list both.

Keep `task`/`does`/`fresh`/`accept` to a rough one-liner each for now (they are placeholders;
text is written in the next round against a style guide). Do not polish.

## 3. Rules

- **Files you may change:** `src/frames/chapters/chNN.js` and `docs/frames/reports/chNN.md`
  (your report). Nothing else. If you need a helper, put it in your chapter file and mention it.
  Another agent is reworking `lang.js`, `kit.js`, `jobs.js` and the judge in its own checkout at
  the same time; it keeps the job format described in `kit.js` working, so write to that format
  and do not rely on undocumented behaviour of the interpreter.
- **Tiles from other chapters:** if your job should call a tile that another chapter's job will
  earn and that does not exist yet (ch8 wants ch4's `hessqr`), write a stand-in as a job-local
  native, and put the interface you need (name, parameters with roles and dimensions, what it
  leaves where) in the report under "Tiles I need from others".
- **Machine etiquette:** 4 cores and 8 GB are shared by a dozen agents. Run
  `node scripts/frames-check.mjs chNN` as often as you like; never run `npm test` or the UI
  checks (the integrator does); no browsers. One-off `node -e` experiments are fine. Keep
  temporary files in `/data/tmp/machine-epsilon-chNN/` and delete them when done.
- **Subagents:** allowed at your judgement (run them in the foreground, be kind to them, and
  pass on these rules), but this task rarely needs them.
- **Commit** your two files on your branch with a plain message ending with
  `Co-Authored-By: <your model name> <noreply@anthropic.com>`. Do not push or merge.
- If you are stuck on something that is not yours to decide, write it in the report and move on.

## 4. Language requests

One entry per request, in your report, in this form so they can be merged across chapters:

```
### R<n>: <short name>
Jobs that need it: 5.3 NEAREST, 5.4 FAST
What the player would write:   stop if abs(lam - old) <= 0.001 * abs(lam)
Meaning: ...   (exact; include what it costs in cycles and what is an error)
Why existing notation cannot say it: ...
Smallest alternative considered: ... (e.g. a supplied program) and why it is worse
```

Prefer the smallest addition that reads naturally to someone who has never opened a manual.
Requests already expected, so you need not argue for them, only say which jobs need them and
write the program as you would with them:
temporary vectors (`w = v / s` as a new named column), a conditional step, "repeat until",
a loop inside a loop (over the entries or columns of a part, each pass using the previous
pass's result), a loop over pairs of rows, an operator the client supplies as a parameter
(`apply(v, w)`: w = A v, counted and possibly capped per test), dimensions such as `k-1`.

## 5. The report (`docs/frames/reports/chNN.md`, at most ~120 lines)

1. A table, one row per job: number and title · category (A/B/C/D) · tests passed by the
   reference · Frames time/size vs old par · tile earned → used by · lesson (kept / changed /
   lost, in six words) · verdict (keep / merge / drop / rework).
2. Language requests (section 4).
3. Natives you supplied and why; tiles you need from other chapters; what the judge must supply
   (category E).
4. Anything about the chapter as a whole: a better order of its jobs, jobs to add or remove, what
   should be on the main line.
5. What you did not get to.

End your final message with the same table and the three most important things the orchestrator
should know; it will not read your whole transcript.
