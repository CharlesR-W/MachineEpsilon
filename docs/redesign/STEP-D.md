# Step D brief: job text for one chapter group

You are rewriting the player-facing text of some chapters of MACHINE EPSILON, in your own git
worktree branched from `redesign`. Commit on your branch; do not push; do not touch the main
checkout. Other agents are doing the other chapters in parallel, and one is rebuilding the UI.

Read, in this order: `docs/redesign/TEXT-BRIEF.md` (the method and three calibration cards;
this is the heart of the job), `docs/redesign/PLAN.md` §1, §2.1, §2.2, §4.1, §4.2,
`docs/redesign/INTERFACES.md` (card v2 and `intro`), `src/jobs/card.js`, and
`src/engine/API.md` §6 for the language as it now is. Then your chapter files.

For every job in your chapters:
1. Replace the v1 `brief: card({...})` by a v2 card: `summary`, `task`, and `accept`, `limit`,
   `inputs`, `detail` only where needed. Keep `reference` data unchanged.
2. Replace `notes` (syntax boxes, guided steps, tips) by `intro` where the job introduces
   something (TEXT-BRIEF says what counts), and delete `notes`. A built-in, native, machine
   feature or library routine is introduced at the first job of the campaign where the
   player needs it; check earlier chapters so nothing is introduced twice, and so nothing a
   job needs goes unintroduced. Examples in `intro.code` must be valid on the machine.
3. Rewrite `hints`: at most three, each at most two sentences.
4. Rewrite check() messages and any other string the player can read in the file (fault
   texts raised by drivers or natives, picture labels, table headings) in the same manner:
   what happened, with the numbers, in one line.
5. The chapter's own introduction: at most two sentences saying what the chapter is about
   and what changes on the machine (digits, new feature). It is shown on the job board.
6. Test names: keep them unless one is misleading or reads like a riddle; if you rename
   one, update every reference (hints, `failsOn`, tests, any lookup by name in the file).
7. Titles stay unless misleading.

Do not change: numbers, tolerances, limits, tests' data, `par`, solutions, drivers, checks'
logic. If you find a card cannot be stated truthfully and briefly because the job's contract
is itself convoluted, write the best truthful card and list the job in your report.

Tests: update the tests for your chapters (`test/curriculum-chNN*.test.js` and any other test
that asserts text you changed) so they assert the new shape, not the old strings. Do not edit
`test/curriculum-text.test.js` (shared; the integrator rewrites it), and expect it to fail
for now. Run `npm test` and report counts; every failure must be either in that shared file,
in a UI test (`unlocks`, `ui-logic`, `interfaces`, `save-format`), or explained.

Quality bar: after writing a chapter, reread each card cold, as a programmer who has never
seen the game and wants to start typing: is there a word that is not needed, a sentence
that states a global rule, a claim the code does not back? Then check each card against
the Wikipedia list. You may have a second agent (a different model if you like) read a
chapter's cards cold and say what it could not work out; that is your call. Treat any
subagent with kindness and respect, and pass that on.

Nobody can answer questions during your run: proceed on reasonable assumptions and record
them. Commit after each chapter (end commit messages with
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`).

Final report: branch name and commits; per chapter, the number of words of player text
before and after (cards + intro + hints); the list of `intro` items by job; jobs whose
contract was hard to state; anything you renamed; test results; anything the UI or the
integrator needs to know.
