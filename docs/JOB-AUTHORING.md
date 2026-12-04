# Writing jobs for MACHINE EPSILON

The aim of the game is to make the player reinvent numerical linear algebra.
It lives or dies on whether a job leads the player to the idea without telling
them. Read `DESIGN.md` in full (section 7 overrides earlier sections; §1, §4,
§7.6–7.13 matter most) and `src/engine/API.md` (how to define and run a job).
The finished chapters `src/jobs/ch00-orientation.js` and `ch01-triangles.js`,
with `src/jobs/util.js`, `library.js` and `test/curriculum.test.js`, are the
model to follow for structure, voice and rigour.

## What a finished job is

1. **A complete contract** (§7.6). The card says exactly what must be returned,
   the admissible input family with dimension and magnitude bounds, and the
   acceptance quantity with its tolerance. `check` implements exactly that in
   float64 on the inputs as loaded. Checkers need only be sound inside the
   stated family, but must be sound everywhere inside it (zero outputs, zero
   right-hand sides, exact cases).
2. **Decks that carry the lesson.** Small hand-designed decks, ordered so the
   obvious program passes the first ones and then fails on one whose failure
   *shows* what is wrong when watched step by step, in the drift view, or as a
   fault. A 2×2 or 3×3 the player can follow by hand beats a random 6×6. Then
   seeded random decks so special-casing does not pass. Choose numbers whose
   rounding behaviour you have checked by running them.
3. **Text**: the brief and two or three memos (§4.3) in the game's voice: a
   1958 computation bureau, dry, economical, a little wry; a job card from a
   client, memos from a senior analyst. The brief states the what, never the
   how. Memos are progressively stronger: the first points at what the failing
   deck shows; the last may give the idea or a derivation in words; none
   contains code. The textbook name of the method never appears in a title,
   brief or early memo. The player can program and remembers what a matrix,
   a linear system and an eigenvalue are, and nothing else. The order code is
   taught by a separate manual.
4. **Reference solutions** (`solutions`, never shown): the intended one; the
   naive one a player would write first, expected to fail on a named deck where
   the job has a twist; and plausible alternatives with their expected outcome
   (§7.7: a sound alternative that passes is fine). `par` equals the intended
   solution's figures.
5. **Calibrated limits**: intended at ≤ 70 % of any budget and ≤ 50 % of any
   tolerance; naive failing by a clear margin (≥ 3× tolerance, or a fault).
6. **Library**: routines are exported with parameter lists designed for later
   composition, and later jobs genuinely call earlier routines. Routines never
   allocate; scratch is a parameter.

## Lessons from review of the first chapters (each was a real defect)

- Output arrays arrive holding old figures. Include a prefilled-output deck, or
  a routine that only works on blank output passes here and breaks downstream.
- A library routine's promised input family must cover every later caller, and
  the owning job needs decks at those extremes.
- For every "tempting half-repair" you can think of (a fixed threshold, a guard
  for one special case, scaling by the wrong thing), add the deck that catches
  it and keep the half-repair in `solutions` as an expected failure.
- A budget that is meant to force an idea must be calibrated against a control
  solution that lacks the idea; keep the control in `solutions`.
- Do not promise on the card what the checker cannot enforce.
- Memos must not overclaim (say what the method prevents here, not that it is
  safe in general) and any formula in words must be unambiguous.

## Process

- One file per chapter; export `chapter` and `jobs`; register in
  `src/jobs/index.js` (other authors edit it too: re-read it immediately before
  editing and add only your own lines).
- Keep `test/curriculum.test.js` passing for all jobs; put chapter-specific
  tests in `test/curriculum-chNN.test.js`.
- Maximum precision is 7 digits. Verify must stay quick: keep a job's intended
  solution under about 3 million cycles over all decks.
- When the suite passes, get an independent adversarial critique of your jobs
  from Codex (the `codex` agent; tell it to hunt for programs that pass but
  should not, programs that fail but should pass, contract gaps, and memos that
  mislead; do not bias it with your own view), fix what is real, and re-check
  until no material objection remains.
- Then reread each job as a player who has never heard of the method: is the
  next idea reachable from what the screen shows? Revise where it is not.
- Do not modify `src/engine` or `src/ui`. If the engine lacks something, say so
  in your report with a minimal reproduction and work within what exists.
- Commit only your own files (end commit messages with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`).
