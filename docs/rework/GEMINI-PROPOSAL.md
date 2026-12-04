# MACHINE EPSILON — Onboarding, Copy Rework, and Visual Design Plan

---

## 1. Onboarding Design: The First 15 Minutes

### Design principles

1. **Open on the first job, not the 45-job wall chart.** A fresh save opens straight into `0.1 TOTAL` with a short welcome card on top. The player writes and runs a 3-line program before ever seeing the campaign map.
2. **Neutral until run.** A fresh job never shows `FAULTED`, a red line-1 highlight, or a failing acceptance score. Every job opens in a calm `Ready` state, and acceptance is evaluated only when a run finishes.
3. **Teach the language in place.** A collapsible 3-line syntax strip sits above the editor during jobs `0.1`–`0.3` showing only the constructs needed for that job. The manual (`F1`) remains the full reference, never a prerequisite to starting.
4. **Reveal controls when the job actually needs them.** At `0.1 TOTAL`, 10 elements are on screen instead of 45. Every additional control unlocks at the first job where it solves a concrete problem, accompanied by a one-line, non-blocking callout.
5. **Skippable at every level.** Experienced players can unlock the full console from the very first modal or from Settings at any time.

---

### Beat-by-beat timeline (0:00 to 15:00)

#### 0:00 – 0:45 · Arrival on `0.1 TOTAL`
- **What the player sees:** The `0.1 TOTAL` workspace dimmed behind a 3-sentence welcome overlay (see Section 2). Behind it, the stripped-down workspace has only four visible zones:
  - **Top bar:** `0.1 TOTAL`, `3 digits`, `Manual (F1)`, `⋯` menu (containing sound, settings, full-UI toggle, and export/import).
  - **Left (`Job card`):** `Compute`, `Given`, `Checked by`, `Client note`, and a collapsed `Hints (0/2 — no penalty)` drawer. No `Library`, no `Cycle cap`, no red `Requisition` block.
  - **Centre (`Order code` + `Tape`):** A collapsible `Quick syntax` strip above the editor showing assignment, `for i = 1 to n`, and 1-based indexing `v[i]`. Below the editor, an empty `Tape` area with placeholder text: `Step through your code to see each calculation and its 3-digit rounding.`
  - **Right (`Memory` + `Variables`):** Vector `v` drawn as 4 large labelled cells (`v[1] = 1`, `v[2] = 2`, `v[3] = 3`, `v[4] = 4`) and `Variables` listing `n = 4` and `s = (not set)`. No `VALUE / DRIFT / LOG` tabs, no duplicate `Memory scalars` list, no call stack.
  - **Bottom bar:** Message strip (`Ready. Write your routine, then press Step (F10) or Verify (F9).`), `STEP (F10)`, `RUN (F5)`, `VERIFY (F9)`, and `Test 1/8: four numbers (n = 4)`.
- **What the player does:** Clicks `Start` (or presses `Enter`) to dismiss the welcome card. (Or clicks `Skip tutorial — show full console`.)

#### 0:45 – 2:30 · Writing and stepping `0.1 TOTAL`
- **What the player does:** Reads the 3-line card and types a loop in the editor.
  - If they write Python (`for i in range(n):`), the existing inline error fires immediately underneath the line (`Write 'for i = a to b'`) with a `Go to line` action.
  - If they forget `s = 0` and press `STEP` or `VERIFY`, the fault strip explains `'s' has no value yet` with `Rewind 1 step` and `Restart test`.
- **What the player sees on the first arithmetic `STEP`:**
  - The active line highlights in the editor; `v[1]` flashes teal in `Memory`; `s` updates to `1` in `Variables`.
  - The `Tape` records `L3  0 + 1 = 1 -> 1`. A one-line dismissible callout appears beside the tape: *"The tape logs each real operation: exact result on the left, stored 3-digit result on the right."*
  - Mid-run, no acceptance check runs and nothing turns red.
- **When Test 1 returns:** The message strip turns green: *"Test 1 passed (s = 10). Press Verify (F9) to run all 8 test decks."*

#### 2:30 – 3:30 · First `VERIFY`, Score Card, and Wall Chart
- **What the player does:** Clicks `VERIFY (F9)`.
  - If they hard-coded 4 entries (`v[1] + v[2] + v[3] + v[4]`), the Score Card opens with the per-deck table showing which decks failed and a `Step failing test` button. Clicking it loads that deck and prints *"Switched to test 2: credits and debits"* in the message strip.
  - Once all 8 decks pass, the simplified Score Card shows `ACCEPTED`, 8 passing test ticks, and the three scores (`TIME`, `SIZE`, `ERROR`) with a one-line explanation of each. (`Slot A/B/C`, `Bureau` reference column, and `memos opened` are not shown yet.)
- **Transition to `0.2 PRODUCT`:** Clicking `Next job` briefly shows the **Wall Chart** for the first time, with a 1-line callout: *"Your Bureau chart tracks open jobs and accepted scores."*
  - Only **Chapter 0** (5 tiles) and the locked header for **Chapter 1** are shown—no Chapters 2–7 and no dependency curves. `0.1 TOTAL` is marked accepted with its figures; `0.2 PRODUCT` is lit as `Open`. Clicking `0.2 PRODUCT` opens it.

#### 3:30 – 5:30 · `0.2 PRODUCT`
- **What unlocks:**
  - **Test-deck picker** in the bottom bar (dropdown + inline pass/fail dots), so the player can inspect any deck—such as *returns offset sales*—before verifying.
  - **Error readout** in the bottom bar (appears only after a run finishes, displaying one number: `Error: 0.14× limit`).
  - **Library note** on the job card (*"Saved to your library as `inner(x, y, s)`"*), introducing the library idea before anything calls it.
- **What the player sees & does:** The `Quick syntax` strip swaps to `*`, `+=`, and `x[i] * y[i]`. The player writes the inner product, runs `VERIFY`, and sees how scaled error handles cancelling terms.

#### 5:30 – 8:00 · `0.3 MATRIX` (formerly `TABLE`)
- **What unlocks:**
  - **2D matrix grid** in `Memory` (`A[i,j]`, row first, column second).
  - **`STOP`** (while running) and **`RESET`** (when paused mid-run) in the bottom bar.
- **What the player sees & does:** The `Quick syntax` strip shows nested `for` loops and `A[i,j]`. If the player accumulates straight into `y[i]` without initializing it, `VERIFY` catches it on *last week's sheet* (where `y` starts at `[41, 7.5, 13]`) and `Step failing test` drops them right on that deck so they can see the pre-filled cells in `Memory`.
- Once `0.3 MATRIX` is accepted, the `Quick syntax` strip folds neatly into a compact `Syntax` button in the editor header (still one click away whenever wanted).

#### 8:00 – 13:00 · `0.4 SMALL DIFFERENCE` (The Core Lesson)
- **What changes on this job:**
  - Scalars `x` and `e` (plus local scalar results) are drawn as proper labelled cells in `Memory`, so `Memory` is active and readable on scalar-only jobs.
- **Beat 1 (naive attempt):** The player reads `e = sqrt(x^2 + 1) - x`, types it directly, and clicks `VERIFY`. Small decks (`x = 0.75`, `x = 3`) pass; `x = 40` fails with `e = 0`.
- **Beat 2 (the reveal — `DRIFT` and the immediate line unlock):**
  - Clicking `Step failing test` loads `x = 40` and unlocks two tools with short callouts:
    1. **`VALUE / DRIFT` toggle** in `Memory` (auto-highlighted): *"DRIFT colours each stored number by how far it has moved from the exact unrounded calculation. Red means all 3 digits are wrong."* The `e` cell glows bright red (`stored: 0`, `exact: 0.0125`).
    2. **Immediate line** under the tape, with placeholder `Try an expression, e.g. sqrt(40*40 + 1)`: *"Test single expressions here against the current variables."*
  - Stepping the naive expression prints `1600 + 1 = 1601 -> 1600` and `40 - 40 = 0 -> 0` on the tape. The player sees cancellation happen in one line.
- **Beat 3 (solving & Score Card upgrade):**
  - The player rewrites the expression as `1 / (sqrt(x * x + 1) + x)` (or uses the hints if stuck), verifies, and passes.
  - On the `0.4` Score Card, the **`Bureau` reference column** and bottom-bar **`TIME` / `SIZE`** counters unlock, with a one-line note: *"Bureau figures show a clean reference solution. Any passing method is accepted."*

#### 13:00 – 15:00 · Chapter 0 Complete & Entering `1.1 TRIANGLE`
- **Wall Chart update:** Finishing `0.4 SMALL DIFFERENCE` opens **Chapter 1 · Triangles** immediately. `0.5 ★ LEDGER` is clearly tagged `Optional` so players know they can either tackle it now or move straight to Chapter 1. Chapter 2's locked header appears as the horizon; Chapters 3–7 stay hidden until needed.
- **If the player tries `0.5 ★ LEDGER`:** Unlocks **`FAST`** (for `n <= 200` decks) and displays the **cycle cap** badge (`6 cycles/entry`) on the card and bottom bar—the first time a cycle budget actually constrains a solution.
- **On opening `1.1 TRIANGLE`:**
  - The Chapter 1 intro card explains linear systems and the Bureau library in two short paragraphs.
  - **Save slots (`Slot A / B / C`)** unlock in the top bar (*"Keep a working routine in Slot A while testing a faster version in Slot B."*).
  - The **masked triangular matrix** view draws empty space below `U`'s diagonal so the upper-triangular structure is visible at a glance.

---

### Progressive UI disclosure schedule

| When it appears | UI element(s) unlocked | One-line in-game note (on first appearance) |
|---|---|---|
| `0.1 TOTAL` (start) | Job card (Compute / Given / Checked by / Client / Hints), Editor + Quick syntax strip, Tape, Memory cells, Variables, Message strip, `STEP`, `RUN`, `VERIFY`, `Manual (F1)`, `⋯` menu | Welcome overlay (3 sentences) + Tape callout on first arithmetic step |
| `0.1 TOTAL` (after accept) | Wall Chart (Chapter 0 + locked Chapter 1 header), `◂ Chart` button, simplified Score Card (`TIME`, `SIZE`, `ERROR`) | *"Your Bureau chart tracks open jobs and accepted scores."* |
| `0.2 PRODUCT` | Test-deck dropdown + pass/fail dots, post-run `Error` readout, `Library` card field | *"Click any test deck to inspect or step through it."* |
| `0.3 MATRIX` | 2D matrix grid (`A[i,j]`), `STOP` / `RESET` buttons; Quick syntax strip folds into `Syntax` button on completion | *(Self-evident from matrix labels `row, col`)* |
| `0.4 SMALL DIFFERENCE` | Scalar cells in `Memory`, `VALUE / DRIFT` toggle + colour bar, Immediate line, `TIME` / `SIZE` bottom readouts, `Bureau` Score Card column | *"DRIFT colours each number by how far rounding has moved it from the exact calculation."* |
| `0.5 ★ LEDGER` (or `1.3`) | `FAST` run button, cycle cap readout (`cycles / cap`) | *"FAST skips animation and runs straight to the end or a breakpoint."* |
| `1.1 TRIANGLE` | `Slot A / B / C` + slot copy/clear menu, masked triangular matrix view, Wall Chart `"Saves <name>"` tile tag | *"Use Slots A–C to keep an accepted solution while you try another."* |
| `1.3 ELIMINATE` | `Library in use` card section, `Call stack` in Variables, Wall Chart dependency curves (shown on hover), Editor gutter breakpoints | *"Your accepted `backsolve` is now callable here. Click a line number in the gutter to set a breakpoint."* |
| `1.5 SMALL PIVOT` | `LOG` view tab in `Memory` | *"LOG colours cells by magnitude, useful when entries span many powers of ten."* |
| `1.6 STANDING ORDER` | Multi-routine editor tabs (`factor` / `solve`) | *"This job uses two routines. Switch tabs above the editor."* |
| `Ch 2` (`2.1 BAND`) | `Mark II · 4 digits` badge callout, Vector-unit syntax reference, Speed slider | *"Mark II keeps 4 significant digits and adds the vector unit (`A[i, a:b]`, `dot`)."* |
| `Ch 3` (`3.1 RESIDUE`) | `acc` double-precision register row in Variables | *"`acc` holds 2p digits. Assignments to `acc` run in double precision."* |
| `Ch 4–6` | Memory `− / +` zoom (when `n > 10`), 2D field renderer (`6.1 RELAX`) | *(Appears automatically when arrays exceed cell-label size)* |

### How onboarding can be skipped

1. **At 0:00 (Welcome overlay):** A clear secondary button, **`Skip tutorial — show full console`**, immediately unlocks all standard job-screen controls (`DRIFT`/`LOG`, slots, immediate line, `FAST`, speed slider, breakpoints, `Bureau` column, full Wall Chart) and suppresses all onboarding callouts.
2. **At any time in `⋯` → Settings:** A single checkbox, **`Guided UI (unlock controls as jobs introduce them)`**, toggles between progressive mode and full console without affecting progress or saved code.
3. **Syntax strip and callouts:** Every callout has a one-click `×` dismiss; the `Quick syntax` strip has a collapse toggle and never steals keyboard focus from the editor.
4. **Skipping a job (replacing `REQUISITION`):** Moved out of the main card body into a quiet footer link (`Stuck? Skip this job…`) and the `⋯` menu. Its confirmation dialog states plainly: *"Skip this job? It will be marked skipped, the Bureau's working routine will be installed in your library so later jobs can call it, and the next job will open. You can return and solve it yourself at any time."*

---

## 2. Chapter 0 Player-Facing Text & Tutorial Lines

All text below follows `docs/rework/STYLE.md`: instruction first, optional client story last, glossary terms consistent (`number`, `entry`, `matrix`, `vector`, `zero`, `significant digits`, `test deck`, `drift`), and all technical bounds, tolerances, and cycle limits preserved unchanged.

### Tutorial lines to add

**Opening welcome overlay (shown once on a fresh save, over `0.1 TOTAL`):**
> **Welcome to the Computation Bureau**
>
> You are programming EPSILON Mark I, a decimal computer that keeps **3 significant digits** for every real number. After each addition, subtraction, multiplication, division, or square root, the result is rounded back to 3 digits.
>
> Write your code in the centre editor, step through it to watch the machine work, and click **Verify** when you are ready to check it against every **test deck** (set of test inputs).
>
> Buttons: `Start` · `Skip tutorial — show full console`

**Neutral starting message strip (replaces `FAULTED` / `EMPTY` on every fresh job):**
> Ready. Write your routine in the editor, then press **Step (F10)** to watch one line run or **Verify (F9)** to check all test decks.

**Quick syntax strip (above editor, jobs `0.1`–`0.3`):**
- On `0.1 TOTAL`:
  > Syntax: `s = 0` sets a variable · `v[1]` to `v[n]` are the entries of `v` (1-based) · loops use `for i = 1 to n` with indented lines below.
- On `0.2 PRODUCT`:
  > Syntax: multiply with `*` (`x[i] * y[i]`) · add to a variable with `s = s + ...` or `s += ...`.
- On `0.3 MATRIX`:
  > Syntax: `A[i,j]` is row `i`, column `j` · nest loops by indenting a second `for` inside the first.

**In-session one-line callouts:**
- First arithmetic `STEP` on `0.1`: *"The tape shows every real operation: exact result on the left, stored 3-digit result on the right."*
- First test completion on `0.1`: *"Test 1 passed. Press Verify (F9) to run all 8 test decks."*
- Deck switch after failed `VERIFY`: *"Switched to test {k}: {name} (first failing deck)."*
- First `0.4` failure on `x = 40` (`DRIFT` unlock): *"Switch Memory to DRIFT to see **drift**: how far each stored number has moved from the exact unrounded calculation. Red means all 3 digits are lost."*
- First `0.4` failure (`Immediate line` unlock): *"Try any single expression here (for example `sqrt(1601)`) to see how Mark I rounds it."*
- Entering `0.5 ★ LEDGER`: *"This is an optional job. You can skip ahead to Chapter 1 at any time. FAST (F6) runs long decks without animation."*

---

### Chapter 0 Intro (bulletin)

> **Chapter 0 · Orientation (Mark I, 3 digits)**
>
> EPSILON Mark I stores every real number to 3 significant digits, such as `1.23`, `45.6`, or `0.00789`. Each sum, difference, product, quotient, and square root is rounded to 3 digits before it is stored.
>
> These four short jobs introduce the order code and show what 3-digit rounding does to ordinary formulas. A fifth optional job at the end of the chapter tests how far you can push 3-digit addition.

---

### 0.1 TOTAL

- **Title:** `0.1 TOTAL`
- **Routine:** `total(in v vector[n], out s scalar)`
- **Starter comment:** `# Add v[1] through v[n] and store the result in s`
- **Compute (`ret`):** `s = v[1] + v[2] + ... + v[n]`.
- **Given (`given`):** `v`, a vector of `n` numbers (`1 <= n <= 20`), each at most `1000` in magnitude. `s` starts unset until your routine assigns to it.
- **Checked by (`accept`):** `|s - true total| <= 0.02 * (|v[1]| + ... + |v[n]|)`. Your answer must be within 2% of the sum of the entry sizes.
- **Client note (`from: Stores Department, monthly returns`):** Please add up the column of numbers on the attached card. Each **test deck** is one monthly return.
- **Hints (memos):**
  1. If the machine stopped with `'s' has no value yet`, you read `s` before giving it a starting value. If your routine passed *four numbers* (`[1, 2, 3, 4]`) and failed the later decks, check that you are looping up to `n` instead of hard-coding 4 entries.
  2. Set `s` to `0` before the loop. Then run `for i = 1 to n` and add `v[i]` to `s` on each pass.
- *(Note on deck labels, data unchanged: rename `nothing to report` → `two zeros`, and `return 1`..`return 4` → `batch 1`..`batch 4` so deck names do not mislead or clash with the `return` keyword. Cycle cap remains 10,000 per deck.)*

---

### 0.2 PRODUCT

- **Title:** `0.2 PRODUCT`
- **Routine:** `inner(in x vector[n], in y vector[n], out s scalar)`
- **Starter comment:** `# Compute s = x[1]*y[1] + ... + x[n]*y[n]`
- **Compute (`ret`):** `s = x[1]*y[1] + x[2]*y[2] + ... + x[n]*y[n]`.
- **Given (`given`):** `x` and `y`, two vectors of `n` numbers each (`1 <= n <= 20`), with every entry at most `1000` in magnitude. `s` starts unset.
- **Checked by (`accept`):** `|s - true value| <= 0.02 * (|x[1]*y[1]| + ... + |x[n]*y[n]|)`. Your answer must be within 2% of the sum of the product sizes.
- **Library (`note`):** Once accepted, this routine is saved to your library as `inner(x, y, s)`.
- **Client note (`from: Stores Department, valuation`):** Column `x` lists the quantity held of each item and column `y` lists its unit price. We need the total value of the stock.
- **Hints (memos):**
  1. Look at *three lines* (`x = [1, 2, 3]`, `y = [4, 5, 6]`, exact answer `32`). Each step of the loop is the same as 0.1 TOTAL, except you add `x[i] * y[i]` instead of `v[i]`.
  2. Set `s` to `0`, loop `i` from `1` to `n`, and add `x[i] * y[i]` to `s`. On *returns offset sales* (4 items whose positive sales and negative returns almost cancel to `0`), the check divides by the sum of `|x[i]*y[i]|`, so a small leftover rounding error still passes.
- *(Cycle cap remains 10,000 per deck.)*

---

### 0.3 MATRIX *(renamed from `TABLE` to match the glossary)*

- **Title:** `0.3 MATRIX`
- **Routine:** `matvec(in A matrix[m, n], in x vector[n], out y vector[m])`
- **Starter comment:** `# For each row i from 1 to m, set y[i] = A[i,1]*x[1] + ... + A[i,n]*x[n]`
- **Compute (`ret`):** `y`, a vector of `m` numbers with `y[i] = A[i,1]*x[1] + ... + A[i,n]*x[n]` for every row `i` from `1` to `m`.
- **Given (`given`):** `A`, an `m` by `n` matrix (`m <= 8`, `n <= 8`); `x`, a vector of `n` numbers. Every entry of `A` and `x` is at most `1000` in magnitude. `y` is not cleared before your routine runs and may hold numbers from an earlier test deck: write every entry of `y` without reading its starting value.
- **Checked by (`accept`):** For every row `i`, `|y[i] - true value| <= 0.02 * (|A[i,1]*x[1]| + ... + |A[i,n]*x[n]|)`. Each entry of `y` must be within 2% of the sum of the term sizes in its row; if every term in a row is `0`, `y[i]` must be `0`.
- **Library (`note`):** Once accepted, this routine is saved to your library as `matvec(A, x, y)`.
- **Client note (`from: Ministry of Supply, cost tables`):** Each row of `A` lists how much of each material goes into one product, and `x` lists the unit cost of each material. We need the total material cost of each product.
- **Hints (memos):**
  1. Look at `y` in `Memory` before your routine runs on *last week's sheet* (a 3×2 matrix where `y` arrives holding `[41, 7.5, 13]`). If your routine adds directly into `y[i]` without resetting it, those leftover numbers stay in the result.
  2. Loop `i` from `1` to `m`. For each row `i`, start a running sum `s` at `0` (or set `y[i] = 0` first), loop `j` from `1` to `n` adding `A[i,j] * x[j]`, and store the row sum in `y[i]`.
- *(Cycle cap remains 10,000 per deck.)*

---

### 0.4 SMALL DIFFERENCE

- **Title:** `0.4 SMALL DIFFERENCE`
- **Routine:** `excess(in x scalar, out e scalar)`
- **Starter comment:** `# Compute e = sqrt(x*x + 1) - x to within 3%`
- **Compute (`ret`):** `e = sqrt(x^2 + 1) - x`.
- **Given (`given`):** `x`, one number with `0 <= x <= 5000`.
- **Checked by (`accept`):** `|e - true value| <= 0.03 * true value`. Your result must be within 3% of the exact value.
- **Client note (`from: County Surveyor's Office`):** Our chainmen measure a horizontal distance `x` to a stake that stands `1` unit off the line. We need the difference between the slant distance `sqrt(x^2 + 1)` and the horizontal distance `x`, for runs up to `5000` units.
- **Hints (memos):**
  1. Step through the deck *x = 40* (`x` is `40`, exact answer `0.0125`) with the tape open and `DRIFT` switched on. Watch the tape compute `40 * 40 = 1600`, then `1600 + 1 = 1601 -> 1600`, then `sqrt(1600) = 40`, then `40 - 40 = 0`. In `DRIFT`, `e` glows red because all 3 digits are wrong.
  2. In 3-digit arithmetic, `1600 + 1` rounds straight back to `1600`, so the `+ 1` is lost before `sqrt` runs. Even at `x = 10`, `sqrt(101)` rounds to `10.0`, and subtracting `x` wipes out the leading digits that both numbers share (**cancellation**). Splitting the same subtraction across extra variables cannot restore digits that were already rounded away.
  3. Rewrite the expression so it adds two positive numbers and performs no subtraction. Multiply and divide `sqrt(x^2 + 1) - x` by `sqrt(x^2 + 1) + x`. Since `(a - b)(a + b) = a^2 - b^2`, the numerator becomes `(x^2 + 1) - x^2 = 1`, giving `e = 1 / (sqrt(x^2 + 1) + x)`.
- *(Note on deck labels, data unchanged: rename `run 1`..`run 6` → `stake 1`..`stake 6` so deck names do not clash with the `RUN` button. Cycle cap remains 1,000 per deck.)*

---

### 0.5 ★ LEDGER *(optional)*

- **Title:** `0.5 ★ LEDGER`
- **Routine:** `ledger(in v vector[n], out s scalar)`
- **Starter comment:** `# Sum v[1] through v[n] accurately within 6 cycles per entry`
- **Compute (`ret`):** `s = v[1] + v[2] + ... + v[n]`.
- **Given (`given`):** `v`, a read-only vector of `n` numbers (`n <= 200`), each at most `1000` in magnitude. You cannot alter `v`, and no spare arrays are provided.
- **Checked by (`accept`):** `s` must be within `2` units in the 3rd significant digit of the exact total (for example, if the exact total is `12.74`, any answer within `0.2` passes). When entries largely cancel so `|true total| < 0.1 * (|v[1]| + ... + |v[n]|)`, the 3rd-digit unit is taken from `0.1 * (|v[1]| + ... + |v[n]|)` instead. If every entry is `0`, `s` must be `0`. Time limit: at most `6 * n` cycles (`6` cycles per entry).
- **Client note (`from: Accounts, year-end ledger`):** Our ledger mixes large receipts with small amounts of pence in a single long column. The auditors require the total accurate to its third digit, and the routine from 0.1 TOTAL loses the small entries.
- **Hints (memos):**
  1. Step through *pence after pounds* (`1` followed by `120` copies of `0.004`, exact total `1.48`) with the tape open. Every addition computes `1 + 0.004 = 1.004 -> 1.00`, dropping every small entry and returning `1.00`. Notice also *pence either side* (small entries before and after `12.5`), so summing backwards fails too.
  2. When you add a small number `y` to a larger running total `s` to get a rounded new total `t = s + y`, you can measure exactly what rounding changed. The amount that actually entered the total is `t - s`, so `(t - s) - y` is the rounding error from that step (negative when part of `y` was dropped, positive when the sum rounded up).
  3. Keep a second scalar variable `c` for the running rounding error, starting at `0` alongside `s = 0`. For each entry `v[i]`: subtract `c` from `v[i]` to form an adjusted entry `y` (putting back what earlier steps dropped); compute the new total `t` as `s + y`; update `c` to `(t - s) - y`; then set `s` to `t`. This uses `4` cycles per entry, inside the `6`-cycle limit.

---

## 3. Chapter 1 Rewrites: Intro, `1.1 TRIANGLE`, and `1.5 SMALL PIVOT`

### Chapter 1 Intro (bulletin)

> **Chapter 1 · Triangles (Mark I, 3 digits)**
>
> Most Bureau jobs ask you to solve a system of linear equations `A * x = b` for an unknown vector `x`, with up to 8 unknowns on the 3-digit Mark I. You will start with triangular systems and build up to a general solver.
>
> Accepted routines from this chapter are saved in your Bureau library, and later jobs call your code directly. Your library routines run with their real cycle count and real rounding error, so a slow or inaccurate routine makes later jobs slow or inaccurate too. You can return to any job and improve its routine at any time.

---

### 1.1 TRIANGLE

- **Title:** `1.1 TRIANGLE`
- **Routine:** `backsolve(in U matrix[n, n] upper, in b vector[n], out x vector[n])`
- **Compute (`ret`):** `x`, a vector of `n` numbers solving `U * x = b`.
- **Given (`given`):** `U`, an `n` by `n` upper triangular matrix (`1 <= n <= 8`) where only entries on and above the diagonal (`i <= j`) exist; reading below the diagonal causes a fault, and no diagonal entry `U[i,i]` is `0`. `b`, a vector of `n` numbers. Every entry of `U` and `b` is `0` or between `10^-8` and `10^6` in magnitude. `x` is not cleared before your routine runs and may hold numbers from an earlier test deck: write every entry of `x`.
- **Checked by (`accept`):** For every row `i`, `|b[i] - (U[i,1]*x[1] + ... + U[i,n]*x[n])| <= 0.03 * (|U[i,1]*x[1]| + ... + |U[i,n]*x[n]| + |b[i]|)`. In every equation, the difference between the two sides (the **residual**) must be at most 3% of the sum of that equation's term sizes. (Entries below the diagonal are `0`.)
- **Library (`note`):** Once accepted, this routine is saved to your library as `backsolve(U, b, x)`. When a later job hands `backsolve` a full matrix, it reads only the entries on and above the diagonal (`i <= j`).
- **Client note (`from: Bridge Office, Structures Section`):** Our clerks have already reduced this week's truss equations so the bottom equation has one unknown, the one above it has two, and so on up to the top row. Please solve for the unknowns `x`.
- **Hints (memos):**
  1. Look at *two rows* (`U = [[2, 3], [0, 4]]`, `b = [8, 8]`). Row 2 is `4 * x[2] = 8`, which has only one unknown. Which row should you solve first, and in what order should you loop over `i`?
  2. Work from the bottom row up (`for i = n downto 1`). On row `i`, `x[i+1]` through `x[n]` are already known: start a running sum `s` at `b[i]`, subtract `U[i,j] * x[j]` for each `j` from `i+1` to `n`, and set `x[i] = s / U[i,i]`. Computing `s` in a separate variable avoids reading leftover numbers from `x` on *figures left on the sheet* (`x` starts at `[5, 5, 5]`).
- *(Cycle cap remains 10,000 per deck.)*

---

### 1.5 SMALL PIVOT

- **Title:** `1.5 SMALL PIVOT`
- **Routine:** `gsolve(inout A matrix[n, n], inout b vector[n], out x vector[n])`
- **Compute (`ret`):** `x`, a vector of `n` numbers solving `A * x = b`.
- **Given (`given`):** `A`, an `n` by `n` matrix (`1 <= n <= 8`), and `b`, a vector of `n` numbers. Each system has exactly one solution, and small changes to `A` or `b` change the solution only slightly. The rows of `A` have comparable scales (no row's entries are orders of magnitude larger than another's). Every entry is `0` or between `10^-16` and `10^6` in magnitude. You may overwrite `A` and `b`; `x` is not cleared on arrival, so write every entry of `x`.
- **Checked by (`accept`):** For every row `i`, `|b[i] - (A[i,1]*x[1] + ... + A[i,n]*x[n])| <= 0.03 * (|A[i,1]*x[1]| + ... + |A[i,n]*x[n]| + |b[i]|)`, checked against the original `A` and `b`. Every equation's residual must be at most 3% of the sum of its term sizes.
- **Library (`note`):** Available to call: `backsolve(U, b, x)`. Once accepted, this routine is saved to your library as `gsolve(A, b, x)`.
- **Client note (`from: Statistical Office`):** These general equation systems come from several departments and have arbitrary nonzero coefficients. Because each system has a single well-behaved solution, an accurate 3-digit method can solve all of them within the tolerance.
- **Hints (memos):**
  1. Step through *tiny corner* (`A = [[0.0001, 1], [1, 1]]`, `b = [1, 2]`, whose exact solution is close to `x = [1, 1]`) with the tape open and `DRIFT` switched on. When you eliminate row 2 without swapping rows, the multiplier `m = A[2,1] / A[1,1]` is `10000`. Look at the tape as row 2 updates: `1 - 10000` rounds to `-10000` and `2 - 10000` rounds to `-10000`. Then `backsolve` gives `x = [0, 1]`, and `x[1]` glows red in `DRIFT`.
  2. The **pivot** is the diagonal entry `A[k,k]` you divide by at elimination step `k`. When `A[k,k]` is much smaller than another entry in column `k`, the multiplier `m = A[i,k] / A[k,k]` becomes huge, and subtracting `m` times row `k` from row `i` rounds away row `i`'s original entries. A fixed cutoff like `abs(A[k,k]) < 0.01` fails on *tiny everywhere* (`A = [[1e-7, 0.001], [0.001, 0.001]]`) and *large everywhere* (`A = [[10, 100000], [100000, 100000]]`). Only the size of `A[k,k]` relative to the other entries in column `k` controls the size of the multipliers.
  3. At each step `k` from `1` to `n-1`, scan column `k` from row `k` down to row `n` to find the row `q` with the largest `abs(A[q,k])`. If `q != k`, swap row `k` and row `q` of `A` (at least from column `k` to `n`) and swap `b[k]` and `b[q]`. Then eliminate column `k` below row `k` as in 1.3 ELIMINATE and call `backsolve(A, b, x)`. Choosing the largest entry in the column guarantees `abs(m) <= 1` for every multiplier.
- *(Cycle cap remains 30,000 per deck.)*

---

## 4. Five Visual Design Changes

The dark phosphor palette, monospace type, thin technical rules, tape, and matrix drift heat map give the game a distinct identity and should stay. Five targeted visual changes fix the readability and hierarchy problems found in the audit:

1. **Give colour a strict meaning (stop spending amber and red on chrome).**
   Right now amber marks eight unrelated things (titles, slots, variable names, memory numbers, cycle counters, Verify outline, opened memos, bulletin headings), and red fires on empty editors before the player has typed a line. Move resting numbers, panel borders, and chrome to neutral light-grey/muted-phosphor tones. Reserve **amber** for the active focal point (the primary next button such as `VERIFY` or `STEP`, the active execution line, and cells just written) and **red** strictly for real runtime faults, failed runs, and high-drift cells.

2. **Unify status into one bar and fix typography and contrast.**
   Remove the redundant status badge from `Variables`/`Registers` and hide the acceptance judgement until a test deck finishes so the three status readouts can never contradict each other. Make the bottom message strip the single source of truth for machine state and its one contextual action button (`Rewind 1 step`, `Step failing test`, `Verify`). Raise tiny 10–11 px uppercase letter-spaced labels (`TAPE · OPERANDS · EXACT · STORED`, `cap … steps`, deck names, chart legends) to 12–13 px sentence case, and lift locked-tile, disabled-button, and sealed-hint contrast so disabled states look clearly different from enabled controls without becoming illegible.

3. **Draw scalar parameters as full cells in `Memory` and rebalance the 3-column split.**
   On scalar jobs (`0.4 SMALL DIFFERENCE`), `Memory` currently shows an empty `"no memory"` placeholder, breaking the entire visual lesson of `DRIFT`. Render scalar `in`/`out` parameters (and `Variables` scalars) as first-class cells in `Memory` with the exact same `VALUE / DRIFT / LOG` colour mapping and exact-vs-stored tooltip, and drop the duplicate `Memory scalars` subsection that previously disagreed with the frame readout on `0.1`. At 1366×768 and 1920×1080, give the left `Job card` slightly more width/breathing room so `Hints` stay visible above the fold instead of giving half the viewport to an empty grid around a 4-cell vector.

4. **Make the Wall Chart progressive and reveal dependency curves on hover.**
   Opening on 45 dark tiles across 8 columns overflows 1366×768 horizontally (clipping Chapters 6–7) and buries the one playable job under a dense mesh of teal curves between locked tiles. Render only unlocked chapters plus one compact locked preview column for the next chapter (with a `Show all chapters` toggle for returning players). Keep dependency lines hidden at rest and draw them when hovering or selecting a job—teal for routines it calls, amber for downstream jobs that call it—so the graph reads as a clear tool instead of background clutter.

5. **Replace the wrapping deck-light row with a clean deck pill, one error readout, and editor-safe shortcuts.**
   At 1366×768, 10–11 deck lights wrap onto two lines and crush the deck name to `"t…"`. Replace that cluster with a fixed-width deck selector pill (`Test 1/10: tiny corner ▾`) that never truncates the name below ~18 characters, with per-deck pass/fail dots inside the picker (and a compact `4/10 passed` counter beside it). Show **one** error figure in consistent units (`0.08× limit` or `33× limit`, plain decimals instead of `2.77e-1 > 2.0e-2`, with raw values in a tooltip). Finally, label buttons only with F-key shortcuts (`F1`, `F5`, `F6`, `F9`, `F10`) so every displayed shortcut works even while the editor has focus.
