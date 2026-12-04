# UI audit: a newcomer's first session

Date: 2026-12-04. Branch `rework-onboarding` at 12b4b8d.
Method: headless Chromium, fresh localStorage, 1366×768 and 1920×1080. I played job 0.1 TOTAL from scratch, then requisitioned my way forward to look at 0.4 SMALL DIFFERENCE, 1.1 TRIANGLE and 1.5 SMALL PIVOT, and tried the obvious naive program on 0.4 and 1.5. I read DESIGN.md §1–3 and §7 for context and did not read the job files until after playing (I read them only to fill in the "earliest job needed" column).
Screenshots are in `docs/rework/audit/` (file names below; `-1366` / `-1920` suffix). The scripts that made them are there too (`lib.mjs`, `play01.mjs`, `play2.mjs`, `play3.mjs`, `play4.mjs`, `jobs.mjs`).

Findings only. Suggestions are kept short.

---

## 1. The first five minutes

**0:00. The game opens on the full wall chart with a modal on top** (`01-first-screen`). Behind the modal are all 45 jobs in 8 chapter columns, with a mesh of teal curves between them. At 1366 the chart is wider than the screen and chapters 6–7 are cut off (`02-wallchart-1366`). The modal reads:

> Welcome to the Bureau. EPSILON Mark I keeps every number to three significant figures … Most days nobody notices.
> … Keep an eye on the drift display while your programs run: it shows how far each figure has wandered from where an unrounded machine would have put it.

This is the clearest text in the game, but it asks me to watch a "drift display" I have never seen. And after I close it, the game never tells me where that display is or how to switch it on (it is a tab called DRIFT, and it is off by default).

**0:30. The wall chart** (`02-wallchart`). There is one lit tile, 0.1 TOTAL, and 44 dark ones. The dark tiles are very low contrast; I can just read "issues backsolve", "issues symfactor, symsolve", "issues orthonorm" and so on. I don't know what "issues" means here (it means the job adds that routine to your library). The legend line ("accepted / requisitioned / stale: re-verify / open / — lines: library routines feeding later jobs (hover a job) / figures: TIME · SIZE · ERROR") explains things I can't see yet. It doesn't explain the things I can see: LOCKED, the ★, or "MARK II · 4 DIGITS". The curves are the strongest visual element on the page, and they connect jobs that don't exist for me yet.

**1:00. Job 0.1** (`04-job01-open`). Six panels and a console bar, all at once:
JOB CARD, ORDER CODE, TAPE (with an "immediate line" under it), MEMORY (VALUE/DRIFT/LOG, a colour bar, −/+), REGISTERS (with MEMORY SCALARS and CALL STACK), a message strip, and a bottom bar: STEP, RUN, FAST, STOP, RESET, a speed slider, DECK 1/8 with eight lights, cycles, size, acceptance, VERIFY. Top bar: ◂ CHART, a breadcrumb, MARK I · 3 DIGITS, SLOT A/B/C, ⋯, MANUAL, ♪ OFF.

Before I have typed anything, the screen already looks like something went wrong:
- REGISTERS says **FAULTED** and "TOTAL · line 1 · AT THE FAULT".
- The bottom bar shows **acceptance FAULT** in red, with "unassigned" under it.
- Line 1 of the editor (a comment) is highlighted in dark red.
- The message strip says "EMPTY: The routine has no statements yet. Write it in the editor, then Step (F10) to watch it run." That message is the only useful one, and it is the least prominent of the four.

It's the same on 0.4 (`20-job04`). On 1.1 and 1.5 the fresh screen instead says "DONE / deck finished" and shows a red acceptance value of "1 … ERROR 33" (`22-job11`, `23-job15`). So the starting state isn't consistent from job to job, and in every case it shows a failure before I've done anything.

**1:30. Reading the card.** The brief for 0.1 is fine ("Please add up the column of figures on the attached card."). Then comes the formal block:

> ACCEPTED WHEN |s − true total| ≤ 0.02 × (|v[1]| + … + |v[n]|).

For adding up a column, this is a lot of notation. Under it: "ROUTINES YOU WRITE total(in v vector[n], out s)", a MEMORY table (`v vector[n] in`, `s scalar out`), and "cycle cap per deck: 10 000". At 1366 the memos and the requisition button are below the fold, so you have to scroll the card to find them.

**2:00. How do I write code?** Nothing on the job screen shows the syntax. The only clue is the starter comment `# s = v[1] + v[2] + ... + v[n]`. As a programmer I typed `for i in range(n):`, and got a good inline error under the line: "write 'for i = a to b'" (`10-play01-python-syntax`). That's the best teaching moment in the session.

Memo 1 says:

> Start s at nothing and take the figures one at a time. The manual's section on for covers the rest.

"Start s at nothing" made me stop and think. Does "nothing" mean zero, or no value? Memo 2 then uses "holds no value" to mean *unassigned*, so these two memos use "nothing" and "no value" for different things. "The manual's section on for" reads as broken English unless you notice that `for` is a keyword (in the memo it isn't set in code type).

**2:30. The manual** (F1, `07-manual`). It's a 16-section in-fiction reference. It begins "Read Sections 1 to 6 before submitting your first job". Six sections, including ties-to-even rounding, exponent ranges and the shadow/drift formula, before I'm allowed to add four numbers. The prose itself is clean and has good examples. In fact §3 contains the complete answer to 0.1 as its example (`s = 0 / for i = 1 to n / s = s + x[i]`). So the tutorial does exist, but it's buried in a modal, behind a key the player has no reason to press.

**3:00. First attempt: hard-code the deck I can see.** `s = v[1] + v[2] + v[3] + v[4]` → VERIFY (`11-play01-hardcoded-verify`). The score card is clear and the per-deck table is useful. The deck names are a problem, though: "return 1" … "return 4" (which clash with the `return` keyword; they are monthly returns), and "nothing to report", which turns out to have two figures. The verdict column is in scientific notation ("error / sum of sizes 2.77e-1 > 2.0e-2"), and the ERROR column uses a different unit (14, 12, 30, 36 = error ÷ tolerance) right next to it.

**3:30. Second attempt: forget to initialise.** The fault is plain: "'s' has no value yet", with buttons TO JUST BEFORE THE FAULT and RESTART DECK (`12-play01-unassigned`). Good. One confusion: after the verify, the console had switched to deck 2 without telling me, so I was now stepping a different deck from the one shown in memory a moment before.

**4:00. Stepping the correct program** (`13-play01-stepping`). The tape is excellent: `L3 0 + 2.50 = 2.5 → 2.50  1c`. But in the middle of a correct run:
- the acceptance box shows a red **✗ "s was never given a value"**, i.e. it judges a run that hasn't finished;
- REGISTERS shows `s 1.25` in the routine frame, while MEMORY SCALARS just below shows `s —`. The same variable shows two different values in one panel. (I assume `out` scalars are only copied back on return. A newcomer just sees a contradiction.)

**4:30. Verify → ACCEPTED** (`15-play01-verify`). "First acceptance. Your total is now in the library." The score card's TIME 61 / SIZE 3 / ERROR 0.096 exactly equal the BUREAU column. Nothing tells me whether that's good. LIMIT shows "—" for TIME and SIZE, so I don't know if they matter. The card also says "memos opened: 0 of 2" in a way that suggests opening memos counts against you. The manual says it doesn't.

**Later, 0.4 SMALL DIFFERENCE** (`20-job04`, `30`, `35`, `39`). This is the first job with a real lesson, and its key visual promise is broken. Memo 2 says "the drift display shows the result glowing red". But 0.4 has only scalars, and the MEMORY panel says "no memory: step the program to load a deck" even after the deck has loaded and run (`39-job04-naive-onestep-drift`). The only drift indicator is a tiny red square next to `e 0` in REGISTERS. The tape carries the lesson instead (`1600 + 1.00 = 1601 → 1600`, `40.0 − 40.0 = 0 → 0`), and it does it well. The bottom bar reports "relative error 1 · tol 0.03 · ERROR 33": two different numbers that are both called error.

**Later, 1.5 SMALL PIVOT** (`23-job15`, `36`, `38`). With matrices, the DRIFT view works and looks good: x[1] lights up red on "tiny corner" (`36-job15-naive-drift`), and the 6×6 survey deck shows a readable heat map (`38-job15-survey-drift`). This is the screen the whole game is built around, and it takes a dozen jobs to reach it. The deck lights wrap to a second row at 1366, and the deck name shrinks to "t…" / "s…".

---

## 2. Inventory: what's on screen, and when it's actually needed

"Needed at 0.1" is what a first-time player must use to finish 0.1. "Earliest real need" is my judgement from playing and from the job definitions (features, library, memory specs).

### Wall chart

| Element | Needed at 0.1? | Earliest real need |
|---|---|---|
| Brand / title bar | no | — |
| MANUAL button | no (the answer is in §3, though) | reference only |
| ♪ OFF sound toggle | no | settings |
| EXPORT / IMPORT / RESET | no | settings; never on the main screen |
| "WORK IN HAND" counts (accepted · requisitioned · 45 on the books) | no | end of ch 0 at the earliest |
| Legend line (accepted / requisitioned / stale / open / lines / figures) | no | piece by piece: "accepted" after 0.1; "requisitioned" on first skip; "stale" only after re-pinning an improved library routine (ch 1+); "lines" ch 1 |
| Chapter header tiles (name, Mark, digits, progress bar) | ch 0 only | the next chapter's header when it opens; Mark II at ch 2 |
| Job tiles: number, title, OPEN/LOCKED | the one open tile | one chapter at a time |
| "issues ⟨routine⟩" on tiles | no | 1.1 (first job whose routine is called later, by 1.3) |
| ★ optional marker | no | 0.5 LEDGER is the first ★; it's not in the legend |
| TIME·SIZE·ERROR figures on solved tiles | no | after the first acceptance |
| Library dependency curves | no | ch 1 (backsolve → 1.3+), and only for jobs you can reach |
| Chapter bulletin modal | yes (it's the only intro) | each chapter |
| Toast ("Requisitioned. Next: LEDGER") | no | on requisition |

### Job screen: top bar

| Element | Needed at 0.1? | Earliest real need |
|---|---|---|
| ◂ CHART | yes (to leave) | 0.1 |
| Breadcrumb (CH 0 · ORIENTATION / 0.1 TOTAL) | no | — |
| MARK I · 3 DIGITS tag | marginal | 0.4 (where 3 digits is the point); Mark changes at ch 2 |
| SLOT A / B / C | no | after the first acceptance, when you want to keep a working version and try another; realistically ch 1 |
| ⋯ slot menu (copy/clear) | no | same as slots |
| MANUAL F1 | helpful | reference |
| ♪ sound | no | settings |

### Job card (left panel)

| Element | Needed at 0.1? | Earliest real need |
|---|---|---|
| Title / number / status | yes | 0.1 |
| BRIEF (FROM … + client letter) | yes | 0.1 |
| GIVEN / RETURN | yes | 0.1 |
| ACCEPTED WHEN (formal tolerance) | no (any correct sum passes) | 0.4 (3 % relative error is the point) |
| "Filed in the library as …" note | no | 1.1 |
| ROUTINES YOU WRITE (signature) | duplicates the editor heading | 1.6 (first two-routine job, factor + solve) |
| MEMORY table: name / shape / in·out | partly (v in, s out) | `inout` 1.3/1.5; `upper`/`lower` mask 1.1/1.2; `int` arrays and `scratch` 1.6 |
| cycle cap per deck | no | only when a deck hits it (infinite loop), or 2.2 ARROW where the budget is the lesson |
| LIBRARY IN USE (bureau issue sealed / open) | no | 1.3 ELIMINATE (first library call) |
| MEMOS (sealed sequence, n/m opened) | yes, de facto (memo 1 is the tutorial) | 0.1 |
| Requisition paragraph + button | no | anywhere, but not as the third-largest red button on job 0.1 |

### Order code / tape (centre)

| Element | Needed at 0.1? | Earliest real need |
|---|---|---|
| Routine tab(s) | no (single routine) | 1.6 (two routines) |
| Signature heading line | yes (shows names) | 0.1 |
| Editor + line numbers | yes | 0.1 |
| Inline compile error + "GO TO LINE" | yes | 0.1 |
| Current-line highlight when stepping | yes | 0.1 |
| GUTTER: BREAKPOINTS (click line number) | no | 1.3+ (loops long enough that stepping to a point is tedious); never required |
| TAPE (operands · exact · stored, cycle cost) | yes: it's the best teacher | 0.1 (to see what happened); essential at 0.4 |
| Tape CLEAR | no | — |
| Tape "fast — tape records only the last statements of each frame" | no | when FAST is introduced |
| Immediate line (+ history) | no | 0.4 (try `sqrt(1601.)` by hand) at the earliest; optional throughout |

### Memory / registers (right)

| Element | Needed at 0.1? | Earliest real need |
|---|---|---|
| Array cell grids with name · size · mode | yes (shows v) | 0.1 |
| Read/write flashes | helpful | 0.1 |
| VALUE / DRIFT / LOG tabs | no | DRIFT at 0.4 (but it shows nothing for scalars there, see §1) and properly at 1.5; LOG at 1.5 (tiny pivots) or ch 2 growth |
| Colour scale bar (10^-3 … 1 ▨ DIVERGED; "WORST") | no | with DRIFT |
| − / + zoom | no | ch 4–6 (large arrays, fields) |
| Masked triangle drawing | no | 1.1 |
| Field pictures | no | ch 6 |
| REGISTERS: status word (PAUSED / FAULTED / DONE) | no (duplicated in three places) | — |
| Frame variables (s, n, i) | yes | 0.1 |
| MEMORY SCALARS sub-list | no, and it confuses (shows `s —` while the frame shows `s 1.25`) | 0.4 (scalar-only job), but it should be the scalar display there |
| ACC row | no | 3.1 (feature `acc`) |
| CALL STACK (click caller) | no | 1.3 (first library call) |

### Message strip and console (bottom)

| Element | Needed at 0.1? | Earliest real need |
|---|---|---|
| Message strip (EMPTY / COMPILE ERROR / FAULT / NOT ACCEPTED / DECK ACCEPTED / ACCEPTED + action buttons) | yes, it's the main feedback | 0.1 |
| STEP | yes | 0.1 |
| RUN (animated) | one of RUN/FAST is enough | 0.1 |
| FAST | no | 1.x (bigger decks) |
| STOP | only with RUN | 0.1 if RUN exists |
| RESET | rarely (editing reloads anyway) | — |
| Speed slider | no | never strictly |
| Deck label + n | yes | 0.1 |
| Deck lights (8–10) | partly: you need to see which decks fail | after the first VERIFY |
| Pass count ("4/11 pass") | no | after VERIFY |
| cycles (cap · steps) | no | 2.2 ARROW (budget lesson); TIME scoring is optional before that |
| size (bureau N) | no | optional optimisation; never gating |
| acceptance figure (label · value · tol · ERROR) | no at 0.1 (misleading before a run finishes) | 0.4 |
| VERIFY | yes | 0.1 |
| Keyboard shortcuts (F5/F6/F8/F9/F10, V D L, 1–9) | no | the letter/digit ones only work outside the editor: pressing `1` with the editor focused types a `1` into the program (`33-shortcut-typed-into-editor-1366`) |

### Overlays

| Element | Needed at 0.1? | Earliest real need |
|---|---|---|
| Score card: stamp, verdict line | yes | 0.1 |
| Score card: SLOT A/B/C columns, LIMIT, BUREAU | no | slots ch 1; LIMIT when a budget exists; BUREAU optional |
| Score card: per-deck table | yes on failure | 0.1 |
| "memos opened: n of m" | no | — |
| WATCH IT FAULT / STEP THE FAILING DECK / NEXT ▸ | yes | 0.1 |
| Pin-new-version / stale flow | no | only after improving an accepted library routine (ch 1+) |
| Manual (16 sections + bulletins) | §3–§7 would help; the rest no | reference |
| Requisition dialog | no | anywhere |

Rough count: about 45 distinct controls and readouts are on screen at 0.1. About 10 are needed to solve it: card brief/given/return, editor, compile error, STEP, VERIFY, tape, memory cells, registers frame, message strip, score card.

---

## 3. Text that confused me (quoted)

Grouped by problem. In every case the person who wrote it already knew what it meant.

**Undefined bureau jargon used as UI labels**
- "issues backsolve" (wall chart tiles). "Issues" means "adds to your library".
- "REQUISITION…" / "requisitioned" means "skip". "Stuck? The bureau can requisition this job: it is marked skipped, the bureau's own routine is issued to your library, and the next job opens." The idea is fine, but it takes a sentence to decode.
- "deck", "DECK 1/8", "cycle cap per deck" mean test case. It's never defined on screen.
- "MARK I · 3 DIGITS". The Mark name and the digit count are both shown; only the digits matter.
- "GUTTER: BREAKPOINTS" (panel header). It's an instruction disguised as a label.
- "TAPE OPERANDS · EXACT · STORED". These are column headings for a log that has no columns.
- "bureau 3" under size; "bureau issue (sealed)" / "open" in LIBRARY IN USE.
- "LIBRARY IN USE … backsolve bureau issue (sealed) open". I couldn't parse it. "open" is a link, I think.
- "Bulletins are kept in the manual."

**Sentences that only make sense once you already know the answer**
- 0.1 memo 1: "Start s at nothing and take the figures one at a time. The manual's section on for covers the rest."
- 1.1 brief: "The answer sheet x is reused from job to job; whatever it holds on arrival is not ours." (Meaning: x is not zeroed, so don't read it before you write it.)
- 1.1: "Filed in the library as backsolve(U, b, x). It reads only the upper triangle of whatever table it is handed."
- 1.5 brief: "They have a solution, and only one, and it does not depend delicately on the figures." / "not singular and not nearly so, its rows written to comparable scales". These are well-conditioned and row-scaled, said in a way that only someone who knows those terms will decode.
- Ch 0 bulletin: "Keep an eye on the drift display while your programs run" (before the drift display exists for the player). "Most days nobody notices."
- Ch 1 bulletin: "From now on, figures you have written and had accepted go into the Bureau library". "Figures" means numbers everywhere else; here it means routines.
- 0.4 memo 2: "the drift display shows the result glowing red". In 0.4 it doesn't (scalars aren't drawn in MEMORY).

**Formal statements where plain ones would do**
- 0.1: "ACCEPTED WHEN |s − true total| ≤ 0.02 × (|v[1]| + … + |v[n]|)."
- 1.1 / 1.5: "every equation balances to within 0.03 of the size of its own terms: |b[i] − (A[i,1]x[1] + … + A[i,n]x[n])| ≤ 0.03 × (|A[i,1]x[1]| + … + |A[i,n]x[n]| + |b[i]|) for every i". This is the third-longest block on the card.
- 1.1: "every figure zero or between 10⁻⁸ and 10⁶ in size". This is range information, and only a hint for 1.5 (10⁻¹⁶).

**Status text that contradicts itself or alarms for no reason**
- Fresh job: "FAULTED", "TOTAL · line 1 · AT THE FAULT", "acceptance FAULT unassigned" before any code exists.
- Mid-run: "✗ s was never given a value" while s is being accumulated.
- "relative error 1 · tol 0.03 · ERROR 33" and the score card's "error / sum of sizes 1.53e-3 ≤ 2.0e-2" next to an ERROR column of "0.077". Two quantities are both called error, one of them in e-notation.
- "memos opened: 0 of 2" on the score card reads like a penalty.
- "fast — tape records only the last statements of each frame".
- "cap 10 000 · 1 steps".

**Deck names**
- 0.1: "nothing to report" (has 2 figures), "return 1" … "return 4" (clashes with the keyword). 0.4: "run 1" … "run 6" (clashes with RUN).

**The manual**
- "Read Sections 1 to 6 before submitting your first job." Six sections, including §1 ties-to-even and exponent range and §2 the drift formula, before a four-line program.
- The prose is otherwise clear. It's the least LLM-y text in the game, and §3's example is exactly the 0.1 solution.

On (a) "LLM-y": the syntax problem I noticed most is the constant bureau-pastiche register ("Our chainmen measure a level run x to a stake…", "a clerk with a desk calculator can do three unknowns in an afternoon"). It's charming once, but it sits in front of every instruction, so the instruction is always the second thing you read. The bigger problem is the one the owner names: compressed, allusive sentences that point at a concept instead of stating it ("does not depend delicately", "whatever it holds on arrival is not ours", "start s at nothing").

---

## 4. Visual design

- **Nothing draws the eye to the next action.** Amber is used for the title, the active slot, variable names, numbers in memory, the cycle readout, the VERIFY outline, the memo "OPENED" tags and the bulletin heading. Red is used for faults, for the line-1 highlight on an empty editor, and for the acceptance placeholder. The brightest objects on a fresh 0.1 are the red "FAULT" and the four amber memory cells, not the editor.
- **Density.** Six bordered panels, each with an uppercase letter-spaced header, plus a message strip and a 12-control console, all at once. Every panel has 2–4 small sub-labels (e.g. TAPE · OPERANDS · EXACT · STORED · CLEAR).
- **Font sizes.** Panel headers, deck labels, the legend, "cap … steps", "bureau N", "tol … ERROR" and the wall-chart "issues" lines are roughly 10–11 px, uppercase and letter-spaced. They're hard to read at 1366 and not much easier at 1920. The editor and card body are a comfortable size.
- **Contrast.** Locked wall-chart tiles are dark grey on near-black and close to illegible (`02-wallchart-1366`). The sealed-memo rows and the "requisition" paragraph are similar. The disabled STOP button is hard to tell apart from the enabled ones.
- **Wall chart.** The dependency curves are the most prominent element, and they're spaghetti, drawn among locked jobs. At 1366 the chart overflows horizontally (chapters 6–7 cut off). The single playable tile is a small box in the top-left corner.
- **Space use.** At 1920 the MEMORY panel is a huge empty grid holding one 4-cell vector (`04-job01-open-1920`). The job card still has to scroll at 1366 (memos and requisition are below the fold) and is cramped even at 1920 on 1.5.
- **Status is said three times.** The REGISTERS status word, the message strip and the acceptance box all report state, and they sometimes disagree (DONE + red acceptance on a fresh 1.1).
- **The deck area.** Lights wrap to two rows at 1366 for 10–11 decks, and the deck name truncates to one character ("t…").
- **Scalar-only jobs** leave MEMORY empty ("no memory: step the program to load a deck") while the values sit in REGISTERS.

---

## 5. What's good and should stay

- **The tape.** `L1 1600 + 1.00 = 1601 → 1600  1c` is the single best teaching device in the game. It shows the rounding happen, in the player's own program, with cost. It teaches 0.4 on its own.
- **Inline compile errors with a fix in them.** "write 'for i = a to b'" under the offending token, plus GO TO LINE.
- **Plain fault messages with a rewind.** "'s' has no value yet" + TO JUST BEFORE THE FAULT / RESTART DECK.
- **The drift heat map on matrices** (1.5, `36`, `38`): readable, striking, and clearly the signature.
- **The score card's per-deck table** with verdict per deck, and WATCH IT FAULT / STEP THE FAILING DECK.
- **Memos that escalate** from nudge to method. The last memo of 0.4 and of 1.5 are clear and correct. These are the right kind of in-game teaching. They just arrive behind seals and below the fold.
- **The order code itself.** It's familiar enough for a programmer (Python-ish indentation, `for i = 1 to n`, 1-based arrays) and differs from Python in exactly the places the error messages catch.
- **Memory cells that show all p digits** with in/out labels; masked triangles drawn as missing.
- **Requisition as a no-dead-end rule.** It just needs a plainer name and a quieter place.
- **The look**: dark phosphor theme, monospace, ruled panels. It's distinctive and coherent, and it isn't the problem. The problem is how much of it appears at once.
- **The manual's prose**, which is plain and example-led and could be cut into in-game lessons almost verbatim.

---

## 6. Brief suggestions (not a redesign)

- Start a fresh profile on job 0.1, not on the wall chart. Show the chart after the first acceptance, with only the current chapter (and maybe the next chapter's header) visible.
- On a fresh job, show a neutral "ready" state: no FAULT, no red line, no red acceptance value. Don't judge acceptance until a run finishes.
- At 0.1, show only: card (brief/given/return), editor, STEP, RUN, VERIFY, tape, memory cells, variables, message strip. Bring in the rest at the jobs listed in §2, each with a one-line in-game note when it first appears.
- Put the syntax in the game: a short worked example in or next to the editor for 0.1–0.3 (manual §3–§7 is already the right material), not a pointer to F1.
- Rewrite card and memo text so it says the thing directly; keep at most one sentence of bureau flavour per card, after the instructions.
- Give acceptance one name and one number, and drop e-notation in the verdict column.
- Draw scalars in MEMORY (with drift colouring) so 0.4's lesson shows up where the memo says it will.
- Rename the decks that clash with keywords, and "nothing to report".
- Make every on-screen shortcut work from the editor, or show only the F-keys.
