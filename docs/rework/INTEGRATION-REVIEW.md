<!-- agent a1d6b76e0a2c12f85, cwd /home/crw/Programming/MachineEpsilon -->
```
1. **[P2] An open job requires an untouched optional job's routine.** [ch05-resonance.js:1413](/home/crw/Programming/MachineEpsilon/src/jobs/ch05-resonance.js:1413)  
   After completing through 5.6, the board permits opening 5.8 SPECTRUM, LARGER without visiting optional 5.7. **Node repro:** `jobOpen()` returns `true`, but even `lam[1] = 0` fails compilation with `library routine 'tridiag' is not available`. Explicitly skipping 5.7 makes the identical source compile. The engine requires every listed library routine, including unused ones ([runner.js:311](/home/crw/Programming/MachineEpsilon/src/engine/runner.js:311)).  
   **Fix:** Require missing optional routines only when called, with an actionable message identifying their source job.

2. **[P2] Migration locks returning players out of Chapter 7.** [save-format.js:108](/home/crw/Programming/MachineEpsilon/src/ui/save-format.js:108)  
   Baseline `0d05ca9` leads directly from Chapter 4 to Chapter 7. Migration accommodates ADD but not the inserted Chapters 5–6. **Node repro:** migrate a valid v1 save with Chapters 0–4 completed and a RANK ONE draft. ADD becomes solved and the draft survives, but `chapterOpen(7)` becomes `false`, `continueTarget()` returns `null`, and `currentJob()` becomes `dominant`. Resuming the draft requires completing or skipping 11 newly inserted required jobs.  
   **Fix:** Preserve previously earned Chapter 7 access through an explicit migration flag, without marking the new chapters completed.

3. **[P2] The manual incorrectly promises that source edits preserve paused execution.** [manual.js:234](/home/crw/Programming/MachineEpsilon/src/ui/manual.js:234)  
   **Node repro:** execute three statements of PRODUCT's intended solution, then invoke the actual `JobScreen.onEdit()` with a comment-only change and `flushCompile()`. Execution changes from three completed statements to a new run at statement zero, status `Ready`. This contradicts the manual's promise that RUN finishes the paused deck before rechecking it.  
   **Fix:** Explain separately that immediate-line mutations preserve execution until a clean recheck, while source edits discard execution state and reload inputs.

`npm test` passed all 16 test files. Focused Node checks verified all 45 tips' fields and deck references, actual deck-tip failure paths, all 22 syntax links, and all 13 keyboard chords. No files edited.


[cx job 1204-104025-13467, exit 0; full transcript: cx log 1204-104025-13467]
```