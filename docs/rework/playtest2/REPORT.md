# Playtest 2: new player, branch rework-onboarding @ c624844

Headless Chromium at 1366×768, fresh profile, light theme. I played as a programmer who knows what a matrix is and has never seen the game. I did not read the job files or the design docs. Order: title, then 0.0 → 0.4, 1.1 (plus 1.2–1.4, which 1.5 needs), 1.5. After that, a second fresh profile with "Skip the introduction", opening 1.5, and then the manual. Screenshots are in this folder and referred to by number.

**Short verdict:** the rework mostly worked for the first ten minutes. The title screen, 0.0 and the tape are clear and pleasant. From 0.1 on, the left column is too crowded to read at 1366×768, and the guided steps contain a few self-contradicting lines caused by template bugs. The pile of unread tips at 1.1–1.5 brings the "overwhelming" problem back.

## 1. Timeline (estimated real-player time)

| t (min) | What happened | Shots |
|---|---|---|
| 0:00 | Title screen. The painting is attractive, and the card says in two sentences what the game is. Clear. A small grey circle at the card's top-right corner looks like a stray radio button. The same circle appears on every job card. | 01 |
| 0:30 | **Start** opens 0.0 ADD with a starter program that is deliberately wrong (`s = v[1] + v[2] + v[3]`). Step 1 says "Press RUN". The screen is calm: a good first screen. The example line in "New in this job" is clipped (`# adds the firs`). | 02 |
| 1:00 | RUN fails: "error / sum of sizes is 0.93; allowed 0.02". Step 2 explains exactly what is wrong and how to fix it. But the failure line uses "sum of sizes" and "deck", which the 0.0 card never mentions (it says "within 2 % of the exact sum"). The card also collapsed to "more ▸" on RUN, which hid the acceptance rule just when it mattered. | 04, 05 |
| 2:00 | Typed `+ v[4]` and pressed F5. Accepted. Step 3 explains that 107.5 was stored as 108, the game's thesis delivered at the right moment. **Bug:** the completed step 2 now reads "Not accepted: s is 108, but the four numbers add up to 107.5". | 08 |
| 3:00 | **0.1 TOTAL.** A big jump in density. The card, "New in this job", four "got it" tips, Hints and an 8-deck list all compete for the left column. The card is clipped mid-sentence, the notes area is a ~120 px scroll box, and the Hints and tips are below its fold. | 09–12 |
| 5:00 | Wrong first attempt: loop without `s = 0`. The error is excellent ("'s' has no value yet: assign it before reading it; for a total, put s = 0 before the loop"). "(line 2)" reads as "put it at line 2". | 13, 14 |
| 6:00 | Added `s = 0`. All 8 decks passed in under a second. | 15, 16 |
| 7:00 | (Reload) **Continue** landed on the job board. The board is clear. Time/Size/Error figures appear here for the first time without explanation ("Error 0.23" for 0.0: 0.23 of what?). | 17, 18 |
| 8:00 | **0.2 PRODUCT.** Step 1 says "press STEP instead of RUN", while the status line says "Write the routine in the editor, then press RUN." STEP and the tape are a highlight (2.50 × 1.11 = 2.775 → 2.78, lost digits underlined in red). | 19–22 |
| 11:00 | **0.3 TABLE.** After I dismissed six tips, the notes box stayed scrolled to the bottom, so "New in this job" was off-screen. The matrix–vector product was correct first time. | 23, 24 |
| 14:00 | **0.4 SMALL DIFFERENCE.** The column widths changed again. "Error —" appeared in the top bar before it was introduced. Wrong first attempt: the card's formula. It failed on x = 40, and step 2 told me to switch to DRIFT. Step 3 then explains the whole diagnosis (1601 → 1600, 40 − 40 = 0), which gives most of the puzzle away. | 25–27 |
| 16:00 | Step 3 says "STEP through it, watching the tape"; the tape says "This deck ran without the tape. Restart it and STEP". Clicking the deck and pressing STEP works and shows 1601 → 1600. Hints 1 and 2 repeat step 3. Hint 3 gives the formula, and "Skip this job…" appears under it. | 31, 32 |
| 18:00 | Accepted, 11/11. The accept panel says "relative error is 0; allowed 0.03" directly above "Error 0.1, passes at 1 or less", two different error numbers with no link between them. | 33 |
| 19:00 | Board: the card summaries are noun phrases, not tasks. The 1.6 summary is unreadable to a newcomer. | 34 |
| 20:00 | **1.1 TRIANGLE.** The screen fills up again: the top bar shows Cycles/Time/Size/Error, a "New" badge, a two-paragraph chapter intro (well written), five new tips, three hints and 9 decks, all at once. Back substitution was correct first time. Time 272, "Bureau: 272". | 35, 36 |
| 24:00 | 1.2 adds FAST, a speed slider, slots and two more tips. 1.3 and 1.4 add library calls, breakpoints and the caller line, each with a tip. I never pressed "got it" after 0.3, so by 1.5 there are ten tips stacked in the 120 px box. | 37–41 |
| 35:00 | **1.5 SMALL PIVOT.** The editor starts empty, with no easy way to bring in my 1.4 code. Wrong first attempt: swap only when the pivot is exactly 0. It fails on *tiny corner*, and the status is truncated ("failed: wors…"). DRIFT shows x[1] red. Hints 1 and 2 are the best text in the game. The immediate line ("= 10000 (unrounded: 10 001)") is lovely. With partial pivoting it was accepted 10/10. Bureau figures equalled mine on all five Chapter 1 jobs. | 42–47 |
| — | **Skip the introduction** (fresh profile). This lands on 0.1 with every control showing and no tips: busy but honest. 0.0 is marked ACCEPTED though never played. There is no way to jump to 1.5: it took eight skips, each with a confirmation dialog. The hover tint on the board (1.1/1.2 solid teal when 1.6 is pointed at) looks like selection. The 1.5 card says "backsolve — Bureau routine (sealed, because you skipped this job)" above "You skipped this job.", and the two "this job"s mean different jobs. | 50–58 |
| — | **Manual (F1).** Well organised, plain and accurate; the controls and Settings tables match the game. The drift-formula block is clipped. The header says "Computation Bureau", while the title says "Bureau of Computation". | 60, 61, 63 |

## 2. Text

### Unclear, wordy, or requires knowing the answer
- **Task lines that are noun phrases:** "x, the vector of n numbers with U·x = b." / "y, the vector of m numbers with y[i] = A[i,1]·x[1] + … + A[i,n]·x[n] for each row i." Write them as instructions: "Solve U·x = b for x." / "Set y = A·x."
- **1.6 board summary:** "For each of the 8 vectors b, x with A·x = b, where A is the matrix as it was sent (before factor changed it)." It has no verb and names an unknown routine. The details line "Adds factor, solve to your library; 2.5, 3.2, 5.3 call it." is ambiguous ("it" refers to two routines).
- **0.0 failure line** "error / sum of sizes is 0.93; allowed 0.02" uses terms the 0.0 card doesn't use.
- **Chapter 1 failure line** "worst equation: imbalance / sum of term sizes is 0.33" uses "imbalance", which is never defined.
- **"Deck 1, 1, 2, 3, 4 (n = 4) failed"**: the deck name runs into the deck number.
- **"put s = 0 before the loop (line 2)"** reads as "put it at line 2".
- **0.1 tip:** "Skipping opens the next job. If this job adds a routine to your library, a sealed Bureau routine stands in for it. You can come back at any time." It explains concepts the player can't use yet and doesn't say where Skip is.
- **1.2 tip:** "…the library uses the one you pin." It doesn't say how to pin.
- **1.3 tip:** "While a called routine runs, this line shows where it was called from…" There is no "this line" on screen when the tip appears.
- **1.4 card:** "every number met during elimination is either exactly 0 or not close to 0." This assumes the player already knows that pivots are what matter.
- **"x is not cleared before your routine runs and may hold numbers from an earlier job: write every entry of x."** It repeats on every card, and 0.3's "New in this job" says it again.
- **Accept panel:** "relative error is 0; allowed 0.03" sits next to "Error 0.1" without saying which deck the 0.1 comes from.
- **0.4 hints 1 and 2** repeat step 3.
- **Naming:** "Bureau of Computation" (title) vs "Computation Bureau" (manual).

### Wrong about what the game does
- 0.2 status line "then press RUN", while step 1 says "press STEP instead of RUN".
- 0.0 completed step after acceptance: "Not accepted: s is 108…".
- 0.4 step 2 after a reload: "It failed on the deck —".
- 0.4 step 3 says "STEP through it, watching the tape", but the tape says it ran without the tape. The step should point to "Step it from the start".
- 1.5 card: "sealed, because you skipped this job" means 1.1, not 1.5.

### LLM-sounding
Little remains. The voice is plain and concrete, and the client letters are a pleasure.

## 3. UI
- The left column at 1366×768 has three nested scroll regions. The card clips mid-sentence, and the Hints sit below the fold of a 120 px notes box. The card's shadow overlaps the notes (09–12, 25, 35, 42, 46).
- Tips accumulate unless dismissed: 4 at 0.1, 6 at 0.2, 8 at 1.3, 10 at 1.5.
- 1.1 is a second cliff (35); 1.2 piles on more.
- "New" badges never clear (Error at 1.1/1.2/1.5; Test decks from 0.1 into 0.2).
- The layout jumps between jobs: gutters go from 24 px to 12 px, and the left column narrows from ~345 px to ~300 px at 0.4.
- Clipping: the 0.0 example, truncated deck names, the 1.5 status beside two buttons, the manual's formula block, and the tape's first row under the sticky header (22).
- The card collapses on RUN, hiding the acceptance rule just as a failure refers to it (05).
- "Error —" appears in the top bar before it has been introduced (0.4).
- The board hover tint looks like selection; the grey circle on every card looks like a radio button.
- The accept panel's "Next job" is lost on reload.
- No run animation is visible for short programs.

## 4. Bugs
1. **Step text re-renders from live state.** Repros: on 0.0, fail, fix, RUN, and step 2 reads "Not accepted: s is 108" (08). On 0.0, fail, reload, Continue, and step 2 reads "s is —" (06). On 0.4, fail on x = 40, reload, and step 2 reads "the deck —" (28, 30).
2. **The loaded deck and deck marks are not restored after a reload** (0.4 goes back to x = 0.75 with different marks; 1.5 loses its marks).
3. **"New" badges are never cleared.** Accept 0.4, then open 1.1, 1.2, 1.5.
4. **The 0.2 status line contradicts step 1.**
5. **The sealed-routine label names the wrong job.** Skip-intro profile, skip to 1.5, read the "You may call" row.
6. **The notes stay scrolled to the bottom after tips are dismissed** (0.2 → 0.3, shot 23).
7. **Text clipped at 1366×768** (02, 44, 61).

Worth checking, though not bugs: "Bureau: N" equalled my figures on all five Chapter 1 jobs (272, 112, 568, 975, 1 410). If that's intended, say "matches the Bureau". On a skip-intro profile, 0.0 counts as accepted.

## 5. Top 10 fixes
(Same as the list above.)

## 6. What works well
- The title and 0.0: the 107.5 → 108 moment lands the premise in two minutes.
- The tape, with lost digits underlined in red. 1601 → 1600 on 0.4.
- Error messages ("'s' has no value yet…"; compile errors with a caret under the problem).
- The 1.5 hints: concrete numbers, the actual failing case, and they rule out the fixed-threshold idea.
- DRIFT with its legend; the immediate line ("= 10000 (unrounded: 10 001)").
- The job board: compact once a chapter is done, and clear about what is locked and why.
- The Chapter 1 intro and the manual: plain and accurate, matching the game.
- The client letters.
