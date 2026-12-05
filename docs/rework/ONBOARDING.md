# Onboarding and progressive disclosure

Status: design, 2026-12-04, branch `rework-onboarding`. Nothing here is implemented yet.
Inputs: `DESIGN.md`, `docs/rework/UI-AUDIT.md` (cited as "audit"), `docs/rework/STYLE.md`, `docs/rework/TEXT-INVENTORY.md`, the concept art in `docs/rework/concept/`, and the current `src/ui/*.js` and `src/jobs/ch00-orientation.js`, `ch01-triangles.js`.

Where this document conflicts with DESIGN.md §3 ("the manual is the only place syntax is taught") or §4.3 (sealed memos), this document wins.

---

## 0. The design in one page

1. **A fresh profile starts on a job, not on the wall chart.** Title screen → *Start* → job 0.0 ADD, a 90-second guided job where the program is already written except for one term. The wall chart (renamed the **job board**) appears at 0.1 and shows only open chapters.
2. **The screen grows with the campaign.** Job 0.0 shows five things: a short job card, the editor, memory with the input, one RUN button and a result. Every other control has a fixed job where it first appears (§2). It appears with one sentence of explanation and a teal outline that goes away once the player has used it.
3. **Teaching happens in a notes column under the job card.** The notes column holds the senior analyst's notes, in three kinds: *steps* (a short checklist that ticks itself off as the player does things, only on the three guided jobs 0.0, 0.2 and 0.4), a *New in this job* box (new syntax with a short example, and new controls), and *hints* (the old memos, unsealed one at a time). Jobs declare all of this as data (§3).
4. **RUN means "run and check".** RUN animates the deck in memory, then checks every other deck without animation. If a deck fails, that deck is loaded and the result says so. The separate VERIFY button goes away (FAST is RUN without animation). This is how TIS-100 and Opus Magnum behave, and it removes a whole concept from the first job.
5. **Skipping is one click at the title screen**, plus two settings: *Show all controls* and *Guided steps*. The syntax boxes stay for skippers, because the order code is new to everyone.
6. **Nothing is judged before it has run.** A fresh job says *Ready*, with no FAULT, no red line and no acceptance figure. Status is shown in one place only.

```
Job 0.0, the whole screen (compare concept/ui-first-job.png)

+--------------------------------------------------------------------------+
| MACHINE EPSILON                                   0.0 ADD        Menu    |
+------------------------+-----------------------------+-------------------+
| 0.0 ADD                | add(in v, out s)            |  v                |
| Set s to the sum of    | 1  s = v[1] + v[2] + v[3]   |  1.25  2.50       |
| the 4 numbers in v.    |                             |  3.75  100        |
|  more ▸                |                             |  s  —             |
|------------------------|                             |                   |
| NOTES                  |                             | 3 significant     |
| 1 Press RUN. ...       |                             |   digits          |
|                        +-----------------------------+                   |
|                        |   [ RUN ]   Ready           |                   |
+------------------------+-----------------------------+-------------------+
```

```
The full screen, from about Chapter 2 on (compare concept/ui-full.png)

+--------------------------------------------------------------------------+
| MACHINE EPSILON  ◂ Jobs  2.1 BAND   TIME 9 120  SIZE 18  ERROR 0.41   A B C ⋯  Menu |
+------------------------+-----------------------------+-------------------+
| JOB CARD (task, given, | [bandsolve] [backsolve ro]  | MEMORY  VALUE DRIFT LOG  |
|  accepted when, more ▸)| editor, breakpoints         | arrays, variables, acc   |
|------------------------|                             | "in backsolve ← line 7"  |
| NOTES (chapter note,   +-----------------------------+                   |
|  new in this job,      | TAPE                        |                   |
|  hints, steps)         | › immediate line            |                   |
|------------------------+-----------------------------+                   |
| DECKS  ● two supports  | STEP  RUN  FAST  ── speed   Result line        |
|        ● forty ...     |                                                 |
+------------------------+-------------------------------------------------+
```

The final layout keeps today's three columns. Three things move: the deck list goes to the left column as a vertical list with full names (as in the concept art), TIME/SIZE/ERROR go to the top bar, and the REGISTERS panel is folded into MEMORY. A panel that is not unlocked yet is absent and its neighbours take the space, so the layout grows into its final shape without anything jumping between columns.

---

## 1. First launch flow

### 1.1 Title screen (fresh profile)

A cream sheet in the new style, with no modal and no chart behind it.

> **MACHINE EPSILON**
> Bureau of Computation, 1958
>
> You write programs for EPSILON, a computer that keeps every number to 3 significant digits. Clients send jobs such as "add up this column" or "solve these equations", and each job checks your program on a set of test inputs.
>
> **[ Start ]**
> Skip the introduction (all controls shown from the start)
> Load a saved game…

- **Start** opens job 0.0 ADD in the tutorial layout.
- **Skip the introduction** sets `showAllControls = true` and `guidedSteps = false`, marks 0.0 as done, and opens 0.1 TOTAL with the full console (§4).
- **Load a saved game** is the existing import, moved here from the chart's top bar.

### 1.2 Title screen (returning profile)

The same sheet, with **[ Continue ]** as the main button. It opens `save.last` if that job is not yet accepted; otherwise it opens the job board. Below it are links for *Job board*, *Settings* and *Load a saved game…*. Nobody sees the title screen a second time in one session, because `◂ Jobs` goes to the board.

### 1.3 From 0.0 to Chapter 1

| Moment | What the player sees |
|---|---|
| 0.0 accepted | The result panel (§6.3) says *Accepted* and has one main button, **Next job: 0.1 TOTAL ▸**. The board is not shown. |
| 0.1 opens | `◂ Jobs` appears in the top bar, with its one-sentence note (§2). |
| Any ch0 job accepted | The result panel's main button is the next open job. `◂ Jobs` is the secondary way to choose. |
| 0.4 accepted (last non-★ job of ch0) | The result panel adds: "Chapter 1 · Triangles is open." The main button is **Next job: 1.1 TRIANGLE ▸**. 0.5 LEDGER (★) is listed as optional, not forced. |
| 1.1 opens | The chapter introduction is the first item in the notes column (§3.6), not a modal bulletin. |

### 1.4 The job board (replaces the wall chart early and late)

- **Chapters are rows**, top to bottom, and jobs are tiles in a row. The board scrolls vertically, which fixes the overflow at 1366 px (audit §4).
- **Changed December 2026: nothing is locked.** Every job is open from the start. The board draws every chapter: the chapter in hand as cards, the others as rows of small tiles, with the first unsolved required job outlined. Where a job calls a routine from a job not yet solved, the Bureau's sealed routine stands in, so there is no skipping and no "opens when" line. The next bullet describes the earlier design.
- **Only open chapters are drawn in full.** The next locked chapter appears as one header line: "Chapter 1 · Triangles · opens when 0.1–0.4 are done (accepted or skipped)". Chapters after that are not shown at all. A counter at the bottom says "6 more chapters" so the player knows the game continues.
- **The current chapter is expanded**: each tile has the number, the title, one line of task ("Sum a column."), and a state stamp (OPEN, ACCEPTED, SKIPPED, LOCKED, as in `concept/wall-chart.png`). Finished chapters collapse to a compact row of titles with their figures.
- **Library lines are drawn only while a tile is hovered or selected**, and only between visible tiles. The bottom line of the board explains them once lines can exist (from 1.3): "Lines show routines used by later jobs."
- **"Issues backsolve"** becomes "Adds backsolve to your library" in the hovered tile's detail, not on every tile.
- **The legend is built from the states present.** "Skipped" appears only after the first skip. "Stale" appears only after the first stale job. "★ optional" appears when 0.5 LEDGER is first visible.
- WORK IN HAND counts, Export, Import, Reset and sound move into **Menu** (§4.3).

---

## 2. Unlock schedule

### 2.1 Rules

- Each control has an `at` job. It is visible when the player has **opened** that job or any later job in campaign order. Visibility only grows: going back to 0.1 after reaching 1.3 keeps 1.3's controls. With *Show all controls* on, everything is visible.
- An optional (★) job can never be the only place a control is introduced. If the `at` job is ★ and the player skips it, the control appears at the next job with its note. The mechanism handles this without special cases: the note shows the first time the control becomes visible, wherever that is.
- Skipping a job opens the next one, which then shows every control up to it with all its notes, grouped in one *New in this job* box (§3.3).
- **The note** is one sentence, shown in the *New in this job* box. The control gets a teal outline (a "coach mark") until the player uses it once or dismisses the note. The same sentence is the control's tooltip, so it is never lost.
- **A screen has one filled (primary) button.** That is RUN, except while a step's coach mark points at another control. Amber marks values that changed. Red marks faults, and the far end of the DRIFT scale; nothing else.

### 2.2 Job screen

| Element | First at | How it is introduced (the in-game sentence) |
|---|---|---|
| Job card: number, title, task (`ret`), given, client line | 0.0 | (Step 1 of 0.0 points at it.) |
| Card *Accepted when* as one plain sentence; the formula behind *exact rule ▸* | 0.0 | none needed |
| Editor, line numbers, routine heading `add(in v, out s)` | 0.0 | (0.0 step 2) |
| Inline compile errors with a suggested fix | 0.0 | none needed: they explain themselves |
| MEMORY: arrays as cells, **variables as cells** (s, i, t…) | 0.0 | (0.0 step 1) |
| Read/write flashes in memory during RUN | 0.0 | none |
| Digits label under memory ("3 significant digits"; it changes with the job's precision, and with `acc` shows "acc: 8 digits") | 0.0 | (0.0 step 3 explains it) |
| RUN (turns into STOP while running; Esc also stops) | 0.0 | (0.0 step 1) |
| Result line and result panel (§6.3) | 0.0 | none |
| Menu (settings, manual, save, sound) | 0.0 | none: always present, top right |
| Notes column (steps, new-in-this-job, hints) | 0.0 | none |
| Deck list with pass/fail marks | 0.1 | "Each job is checked on several decks: sets of test inputs. RUN runs the deck in memory first, then the others. If one fails, it is loaded so you can look at it." |
| Hints | 0.1 | "Hints get more specific one at a time; opening one costs nothing." |
| `◂ Jobs` (the job board) | 0.1 | "◂ Jobs lists every job you can open." |
| Manual (F1, also in Menu) | 0.1 | Part of the 0.1 syntax box: "The manual (F1) lists the whole order code." |
| *Skip this job…* | 0.1 | Shown under the last hint once it is open, and always in Menu: "Skipping opens the next job. If this job adds a routine to your library, a sealed Bureau routine stands in for it. You can come back at any time." |
| STEP | 0.2 | "STEP runs one statement and stops; the highlighted line is the next to run." |
| Tape (and the current-line highlight) | 0.2 | "The tape lists each arithmetic operation: the exact result, the 3-digit number stored, and the cost, as in 2.50 × 1.11 = 2.775 → 2.78." |
| Clicking a deck to load it without running | 0.3 | "Click a deck to load its inputs into memory without running anything." |
| Matrix display in memory | 0.3 | none: it looks like a matrix |
| VALUE / DRIFT toggle and the colour scale | 0.4 | "DRIFT colours each number by how far rounding has moved it from the same program run without rounding: pale means close, red means no digit is right." |
| ERROR figure (result panel and top bar) | 0.4 | "ERROR is the worst deck's error divided by the error the card allows; 1 or less passes." |
| Cycle readout, and a cycle limit when the job has one | 0.5 ★ (else 1.1) | "Each operation costs cycles (+ − × 1, ÷ 4, sqrt 8); this job limits the cycles per deck." |
| TIME and SIZE figures, with the Bureau's own figures | 1.1 | "TIME is the number of cycles over all decks. SIZE is the number of statements. Neither has a limit here; the Bureau's figures are there to beat if you want to." |
| Library note on the card ("Later jobs call this as backsolve(U, b, x)") | 1.1 | "Accepted routines go into your library; later jobs call them and pay their TIME and ERROR." |
| Masked (triangular) arrays drawn with missing cells | 1.1 | "Only the upper triangle of U is stored; reading a grey cell stops the machine." |
| FAST and the speed slider | 1.2 | "FAST checks every deck without animation; the slider sets RUN's speed." |
| Slots A / B / C and the ⋯ slot menu (copy, clear, reset deck) | 1.2 | "Slots A, B and C hold three versions of this program; the library uses the one you pin." |
| *You may call* list on the card, read-only tab for a library routine's source | 1.3 | "You may call backsolve, your routine from 1.1. Click its name to read it." If the player skipped 1.1: "You may call backsolve. You skipped 1.1, so the Bureau's sealed routine stands in; open 1.1 to write your own." |
| Call line above memory ("in backsolve, called from eliminate line 7") | 1.3 | "While a called routine runs, this line shows where it was called from; click it to see the caller's variables." |
| Breakpoints (click a line number) | 1.4 | "Click a line number to set a breakpoint; RUN and FAST stop there." |
| Immediate line | 1.5 | "Type an expression on the immediate line and press Enter to work it out on the machine; try 1.0 + 10000.0." |
| LOG view | 1.5 | "LOG colours each number by its order of magnitude, so 0.0001 among numbers near 1 stands out." |
| Routine tabs (two routines in one job) | 1.6 | "This job has two routines, factor and solve; each has a tab." |
| Integer arrays and scratch arrays labelled in memory | 1.6 | "p holds whole numbers only; w is scratch space, set to zero at the start of each deck." |
| Digits label changes (4 at 2.1, 6 at 4.1, 7 at 5.1) | 2.1, 4.1, 5.1 | Generated from the chapter: "This chapter runs on the Mark II, which keeps 4 significant digits." |
| Zoom (− / +) | when an array first does not fit at full size (2.1 BAND) | "Large arrays are drawn small; − and + change the size, and hovering a cell shows its number." |
| Pin a new version / stale marks | event: first time a different version of a library routine is accepted | "This accepted version of backsolve differs from the one in your library; the table shows how their TIME, SIZE and ERROR compare. Pin it to put it in the library. Jobs that call backsolve are then marked for re-checking." |
| `acc` row in memory | 3.1 | (syntax box, §5) |
| Live check while paused ("if the routine stopped here: ERROR 3.2") | 5.1 | "While paused, the check shows what ERROR would be if the routine stopped now." |
| Black-box routines with a stated cost | first job with `natives` the player opens (5.4 ★ `shifted`, else 6.1 `apply`) | Generated from the native's declaration: "`apply` is a Bureau routine you cannot read. The card gives its cost in cycles." |
| Field pictures (a vector drawn as a plate) | 6.1 | "u is drawn as a 12 × 12 plate, one cell per entry, coloured by value." |

**Removed outright**: the separate VERIFY button (RUN/FAST check every deck), RESET in the console (editing, STEP after a finished deck, and the ⋯ menu cover it), tape CLEAR (the tape clears at each run), the REGISTERS status word, the MEMORY SCALARS sub-list, "GUTTER: BREAKPOINTS", "OPERANDS · EXACT · STORED", the card's *Routines you write* and *Memory* tables (the editor heading and memory panel show the same facts), the card's "cycle cap per deck" (shown only in the fault that hits it), "memos opened: n of m", and the "Mark I" name on the job screen (digits only).

### 2.3 Score figures and results

| Element | First at | Note |
|---|---|---|
| Accepted / not accepted, with one plain reason | 0.0 | — |
| Per-deck pass/fail with the reason on hover, in the deck list | 0.1 | (deck list note) |
| ERROR | 0.4 | as above |
| TIME, SIZE, Bureau figures | 1.1 | as above |
| LIMIT column | only on jobs that have a limit | the card states the limit |
| Columns for slots B and C | 1.2, and only when that slot has a result | — |

### 2.4 Job board

| Element | First at | Note |
|---|---|---|
| The board itself | 0.1 | as above |
| Figures on accepted tiles | first acceptance | none |
| ★ optional tiles | when 0.5 LEDGER first shows | Legend line: "★ optional: skipping it never blocks anything." |
| Next chapter's header line | 0.1 | none |
| Library lines on hover | 1.3 | "Lines show routines used by later jobs." |
| *Skipped* legend | first skip | "Skipped: a sealed Bureau routine stands in; open the job to try it again." |
| *Stale* legend | first stale job | "Stale: a routine this job calls has changed; RUN it again to re-check." |

---

## 3. Tutorial mechanism

### 3.1 The notes column

The left column holds the job card above the notes. Once the player has run the program once, the card collapses to its title, the task (`ret`), any budget, and *more ▸*. Collapse is allowed only for a job whose `ret` is self-contained (it states the formula or result in full, never "as above"); the curriculum test checks for "as above" and similar back-references. The notes column contains, top to bottom:

1. **Chapter note** (first job of a chapter only, collapsible): the chapter introduction, rewritten to STYLE.md.
2. **Steps** (tutorial jobs only): a numbered checklist. Only the current step is shown in full. Finished steps shrink to one ticked line, and later steps are not shown. The header reads "Steps · 2 of 3" with a *hide* link.
3. **New in this job**: the job's syntax items (§5), each with a short code example and a manual link, followed by the notes for controls unlocked on this visit (§2). Once read, items collapse to one line and expand on click.
4. **Tips**: one-off reactive messages from the analyst, triggered by events (a fault of a given kind, a specific deck failing). A tip appears at the top of the notes with a soft flash and stays until dismissed.
5. **Hints**: "Hint 1", "Hint 2"… buttons. Hint *k*+1 can be opened only after hint *k*. There are no seals and no count on the result. Once the last hint is open, *Skip this job…* appears under it.

The voice is the senior analyst's: a colleague at the next desk. Every string follows STYLE.md: the instruction comes first, technical terms are defined on first use, and there is no flourish at the end.

### 3.2 Coach marks

A step or an unlock note may name a control by its `data-ui` id (`run`, `step`, `editor`, `drift`, `deck:old numbers in y`…). That control gets a teal outline and a small tag with the step number. At most one coach mark shows at a time, and a step's mark takes priority over an unlock mark. A mark whose target is hidden (locked or scrolled out) is not drawn. The mark never blocks input or dims the screen.

### 3.3 Data format: what a job declares

The format is plain data in the job module, next to `hints`. Every field is optional.

```js
export const smallDifference = {
  id: 'small-difference', /* … existing fields … */,
  notes: {
    // 1. New syntax. Shown in "New in this job". html is one or two sentences; code is
    //    an example that is NOT the answer; manual is a manual section id.
    syntax: [
      { html: `<code>sqrt(x)</code> is the square root (8 cycles). There is no power
               operator: write <code>x * x</code>.`,
        code: `d = sqrt(a * a + b * b)\nt = 1.5 / d`,
        manual: 'builtins' },
    ],

    // 2. Steps: done in order; each ticks when its condition is met.
    steps: [
      { html: `Write <code>e</code> exactly as the card gives it, and press RUN.`,
        point: 'run',
        done: { on: 'checked' } },
      { html: `It failed on the deck <em>{failedDeck}</em>, shown as it ended. Switch memory to DRIFT.`,
        point: 'drift',
        done: { state: 'view', is: 'drift' } },
      { html: `Now STEP through it and watch the tape …`,
        point: 'step',
        done: { on: 'checked', accepted: true } },
    ],

    // 3. Tips: shown once each, when an event matches. No order.
    tips: [
      { on: 'fault', kind: 'unassigned', html: `<code>e</code> has no value until you assign one.` },
      { on: 'run', deck: 'x = 0', passed: false, html: `At x = 0 the answer is exactly 1.` },
    ],
  },
};
```

Rules for job authors:

- Optional step fields: `needs` (§3.4: rewind when the run it talks about is gone) and `variants` (alternative texts, each with a `when` condition on outputs, e.g. `{ out: { s: 108 } }`; the first match is shown, and the last has no `when`).
- `point` is a `data-ui` id from `src/ui/unlocks.js` (§3.5), or `deck:<deck name>`.
- `done` is one **condition**: an event name plus fields that must match (§3.4). A step with `done: { on: 'next' }` shows a *Next* button. Use it only for a step that is pure explanation, at most once per job.
- A tutorial job should have **2–4 steps**. The steps teach the screen. They never contain the method the job is meant to make the player find. Hints and memos keep that role.
- Each syntax item has an `id` (e.g. `'for'`). The player's seen syntax ids are saved in `save.ui.syntaxSeen`. When a job opens, any syntax item from an **earlier** job that the player has not seen (because they skipped that job, or skipped the introduction) is shown in this job's box under "From earlier jobs". Skipping a job never hides the language.
- `syntax` and `tips` may appear on any job. `steps` are for the guided jobs (0.0, 0.2, 0.4); add them to a later job only when it introduces a control that a hint cannot explain. The table in §2 does not use `steps`: unlock notes come from `unlocks.js`, so a job author never writes them.

### 3.4 Events and conditions

The job screen emits these events to the tutorial controller (`src/ui/tutorial.js`). A condition matches when `on` equals the event name and every other field in the condition equals the event's field. The one exception is `source`, which is a regex string tested against the text of all routines. `count: k` means "at least k".

| Event | Fields | Fired when |
|---|---|---|
| `edit` | `source` | the program text changes (debounced 400 ms) |
| `step` | `line`, `count` (steps since the deck was loaded), `rounded` (true if this statement's tape entry stored a rounded result), `source` | each STEP |
| `run` | `deck` (name), `passed`, `fault` (kind or null) | a deck finishes under STEP, RUN or FAST |
| `checked` | `accepted`, `failedDeck` (name or null), `source` | a RUN or FAST attempt ends: either every deck passed (`accepted: true`) or it stopped at the first failed deck (`accepted: false`, `failedDeck` set). Stopping with Esc fires nothing. |
| `fault` | `kind` (`unassigned`, `divide-by-zero`, `index`, `cap`, …), `line` | the machine stops on a fault |
| `compile-error` | `message` | a compile error is shown (after the debounce) |
| `deck` | `deck` (name), `index` | the player loads a deck by clicking it |
| `view` | `view` (`value`, `drift`, `log`) | the memory view changes |
| `pause` | `line`, `reason` (`breakpoint`, `stop`) | a run pauses |
| `immediate` | `text`, `ok` | an immediate-line statement runs |
| `hint` | `k` | hint k is opened |
| `next` | — | the step's *Next* button is pressed |

Semantics, kept simple on purpose:

- A condition may also test current state instead of an event: `{ state: 'view', is: 'drift' }` is true whenever memory is already in DRIFT. State conditions are re-tested after every event, so a player who switched to DRIFT early is not asked to do it again.
- Only the **current** step is tested. When an event completes it, the same event is tested against the next step, and so on. One RUN can therefore complete "press RUN" and "get it accepted" together, so a player who works ahead is never told to do something they have already done.
- Steps never block anything. Every control stays usable, and a player can ignore the steps completely.
- Tips are tested on every event and shown at most once per job (recorded in the save).
- **Acceptance ends the steps.** When the job is accepted, every remaining step is marked done, whatever its condition, except steps with `done: { on: 'next' }`, which are still shown in turn (0.0's closing explanation is one). If the job has an `afterAccept` tip and some steps were skipped this way, that tip is shown. So a player who solves the job before following the steps is never left with an unfinished checklist.
- **Placeholders.** Step and tip text may contain `{s}` (the machine value of output `s` on the deck in memory, formatted as memory shows it) and `{failedDeck}`. Text never states a value that the player's own program may not have produced.
- **Steps that depend on a run rewind when the run is gone.** A step may declare `needs: 'failed-run'` (or `'run'`). If that step is the current one and the job is reopened, or the deck is restarted, so that the execution state no longer exists, the controller goes back to the nearest earlier step whose condition is a RUN (0.4 step 2 rewinds to step 1: "Press RUN"). A leave-and-reopen test covers 0.4.
- Progress is saved per job: `save.jobs[id].notes = { step: 2, tips: ['k0'], hints: 1 }`.

### 3.5 Global unlock table

One file, `src/ui/unlocks.js`, lists every gated control. Job authors never edit it to add a job.

```js
export const UNLOCKS = [
  { id: 'decks',  at: 'total',   note: `Each job is checked on several decks …` },
  { id: 'step',   at: 'product', note: `STEP runs one statement and stops; …` },
  { id: 'tape',   at: 'product', note: `The tape lists each arithmetic operation: …` },
  { id: 'drift',  at: 'small-difference', note: `DRIFT colours each number by …` },
  { id: 'fast',   at: 'lower',   note: `FAST checks every deck without animation; …` },
  // event-driven: no `at`; shown the first time the event happens
  { id: 'pin',    on: 'pin-offered', note: `…` },
  { id: 'zoom',   on: 'array-too-large', note: `…` },
];
```

Implementation:

- Every gated element in `jobscreen.js`, `main.js` and `wallchart.js` gets `data-ui="<id>"`.
- One function `uiVisible(id)` returns `settings.showAllControls || save.ui.unlocked.includes(id)`. On opening a job, every id whose `at` index is ≤ the job's index is added to `save.ui.unlocked`.
- An id that is newly added, and not yet in `save.ui.introduced`, puts its note into *New in this job* and its coach mark on the control.
- A gated element that is not visible is not rendered (`hidden`), so it takes no space.
- The keyboard shortcut of a hidden control also does nothing.

New save fields (`store.js`, with defaults in `blank()` and checks in `validate()`): `settings.showAllControls` (false), `settings.guidedSteps` (true), `ui.unlocked` ([]), `ui.introduced` ([]), `ui.syntaxSeen` ([]), `ui.reached` (the furthest job index opened), and `jobs[id].notes`.

**Migration of existing saves** (`version: 1` → `2`, applied in `load()` and in `importJSON()`):
- 0.0 ADD is marked done for any save that already has a solved or skipped job, so inserting it never locks a chapter (`progress.js:24` requires every non-★ job of the previous chapter).
- `ui.reached` is set from the furthest job that is solved or skipped, plus the next open job. It is not inferred from the mere existence of a job record, because the board creates records while rendering.
- `ui.unlocked`, `ui.introduced` and `ui.syntaxSeen` are filled from `ui.reached`, so a returning player sees no flood of "new" notes.
- Opened memos become opened hints (`jobs[id].memos` → `jobs[id].notes.hints`).
- A test loads a version-1 save paused in Chapter 1 and checks that Chapter 1 stays open and no notes are pending.

### 3.6 Chapter introductions

`chapter.intro` stops being a modal bulletin. It is shown as the chapter note at the top of the notes column in the first job of that chapter, and in the board's chapter header (click to expand). The manual keeps its *Bulletins* section. Ch0's intro is deleted, because 0.0 does its job. The other intros get the STYLE.md rewrite (Part 3 already has ch2 and ch4).

### 3.7 Validation (curriculum test)

`test/curriculum.test.js` gains a check that:
- every `point` names an id in `UNLOCKS`, or `deck:` followed by a real deck name;
- every `done`/tip names an event from §3.4 with known fields;
- every syntax `manual` names a manual section id;
- every `at` in `UNLOCKS` names a real job.

Each syntax example is compiled against its introducing job's real parameters and features (extra names are allowed only as scalars; they never stand in for arrays), and must compile without errors. A syntax item may name the routine tab it targets (`routine: 'solve'`).

For 0.0, a headless test plays the tutorial: it runs the starter program (expects `checked`, not accepted), applies the edit (expects accepted), and checks that the controller ends on the last step.

---

## 4. Skipping

### 4.1 At first launch

*Skip the introduction* on the title screen:
- sets `showAllControls = true` and `guidedSteps = false`;
- marks 0.0 ADD as accepted with no figures. It exports nothing, so nothing in the library changes;
- opens 0.1 TOTAL.

The player then sees the full console from the start. Steps and tips are hidden. Unlock notes and coach marks are not shown, because nothing is "new" to someone who chose to see everything. **The syntax boxes still show**, collapsed to one line each ("New: `for i = 1 to n` loops ▸"). The order code is new to every player, and these boxes replace the manual as the first place to look.

### 4.2 Per job

The steps header has a *hide* link, which sets the job's steps to done for that job only. On a job whose steps are done, the header reads "Steps (done) ▸" and can be reopened to read them again.

### 4.3 Settings (Menu → Settings)

| Setting | Default | Effect |
|---|---|---|
| Show all controls | off (on after a skip) | Every gated control is visible. Turning it off returns to the schedule (whatever the player has reached). |
| Guided steps and tips | on (off after a skip) | Off hides steps and tips everywhere. Syntax boxes, hints and unlock notes are unaffected. |
| Sound | off | as now |
| Reset progress… | — | as now, with confirmation |
| Save to file… / Load from file… | — | the existing export/import |

Menu also holds the **Manual (F1)** and **Keyboard** (a short list of the shortcuts, §6.6).

---

## 5. Syntax teaching

### 5.1 Principle

Each construct is taught in the job that first needs it. The player gets one or two sentences and a 2–4 line example that is not the answer. The example sits in the *New in this job* box, one click from the editor, with a link to the manual section that has the full rules. Inline compile errors stay as the second line of teaching. The manual becomes the reference, not the place where the player first meets syntax. Its intro sentence "Read Sections 1 to 6 before submitting your first job" is deleted.

The examples below are the player-facing text (rewritten to STYLE.md). A jobs pass may adjust the numbers.

### 5.2 Schedule

**0.0 ADD**: one statement per line; assignment; `v[i]` counts from 1; `+`.
> A program is one statement per line. `s = …` stores a result in `s`. `v[1]` is the first number in `v`: arrays count from 1.
```
s = v[1] + v[2]      # adds the first two numbers of v
```

**0.1 TOTAL**: `for … to`, blocks by indentation, `#` remarks, variables come into being when assigned, an `out` result has no value until assigned.
> A `for` loop runs the indented lines under it once for each value of `i`, from 1 up to `n`. There is no colon; the block ends where the indentation ends. A variable exists once you assign to it, and `s` has no value until your routine sets it.
```
# p = v[1] × v[2] × … × v[n]
p = 1
for i = 1 to n
  p = p * v[i]
```
> The manual (F1) lists the whole order code.

**0.2 PRODUCT**: `*`, compound assignment.
> `+=`, `-=`, `*=` and `/=` are shorthand: `t += a` means `t = t + a`.
```
t += 2 * x[i]        # the same as  t = t + 2 * x[i]
```

**0.3 TABLE**: matrix indexing, nested loops, several dimensions, `out` arrays are not cleared.
> `A[i, j]` is the entry in row `i`, column `j`. This job has two dimensions: `m` rows and `n` columns. Programs cannot create arrays: every array you may use is shown in memory. An `out` array is not cleared before your routine runs, so write every entry of `y`.
```
t = 0
for i = 1 to m
  for j = 1 to n
    t += A[i, j]           # adds up every entry of A
```

**0.4 SMALL DIFFERENCE**: `sqrt`, `/`, parentheses, no power operator, integer and real literals.
> `sqrt(x)` is the square root. There is no power operator: write `x * x`. `/` always gives a real. `1` is an integer and `1.0` a real, and you can mix them freely.
```
d = sqrt(a * a + b * b)
t = 1.5 / d
```

**1.1 TRIANGLE**: `downto`, empty ranges, integer expressions in indices.
> `for i = n downto 1` counts down. A range that is empty (`for j = 4 to 3`) runs zero times. Index expressions like `x[i+1]` are allowed.
```
for i = n downto 1          # n, n-1, …, 1
  for j = i+1 to n          # runs zero times when i = n
    c = c + U[i, j]
```

**1.3 ELIMINATE**: calling a routine; `inout` arrays.
> Call a library routine as a statement on its own line. Arrays are passed by reference: `backsolve` works on your `A` and `b` directly, at no extra cost. You may change `A` and `b` here (they are `inout`).
```
backsolve(A, b, x)
```

**1.4 ZERO**: `if` / `else`, `while`, comparisons, `swap`.
> `if`, `else` and `while` take a condition and an indented block, with no colon. Comparisons are `== != < <= > >=`. `swap` exchanges two entries and costs nothing.
```
if b[i] < 0
  b[i] = 0
else
  c += 1
while t > 1.0
  t = t / 2
swap b[i], b[j]
```

**1.5 SMALL PIVOT**: `abs`, `max`, `min`.
> `abs(x)` is the size of `x`, and costs nothing. `max(a, b)` and `min(a, b)` cost 1 cycle for reals.
```
big = max(big, abs(b[i]))
```

**1.6 STANDING ORDER**: two routines, integer arrays, an index taken from an array, scratch arrays.
> This job has two routines, each in its own tab. `p` holds whole numbers, so it can record row exchanges. An entry of `p` can be used as an index. `w` is scratch space you may use freely.
```
for i = 1 to n         # in solve
  w[i] = b[p[i]]       # w gets b's entries in the order p lists them
```

**2.1 BAND**: the vector unit (slices, vector arithmetic, `dot`).
> The vector unit treats part of a row or column as one quantity. It shortens programs (SIZE) and costs the same cycles per entry as a loop. Slices: `v[a:b]`, `A[i, a:b]`, `A[a:b, j]`; `:` alone means the whole row or column.
```
A[i, k:n] -= m * A[k, k:n]    # one statement for a whole loop
x[1:n] = 0                    # fill
s = dot(b, x)                 # inner product, added left to right
```
(The BAND lesson is the cycle budget, not the vector unit. The vector unit is introduced here because it is fitted to the Mark II.)

**3.1 RESIDUE**: `acc`.
> `acc` is a register that keeps 8 digits instead of 4. A statement that assigns to `acc` is worked out entirely in 8 digits, so the product of two 4-digit numbers is exact. Reading `acc` anywhere else rounds it to 4 digits.
```
acc = f * g          # exact
acc += c * h         # still 8 digits
s = acc              # rounded to 4 digits once, here
```

**3.2 REFINE**: `break`, `and` / `or` / `not`, `else if`.
> `break` leaves the innermost loop. Conditions can be joined with `and`, `or` and `not`. Use `else if` for a second test.
```
for k = 1 to 10
  if abs(delta) < 0.001 and k > 2
    break
  else if delta > big
    big = delta
```

**3.3 SUSPECT**: `sign`.
> `sign(x)` is the integer 1 or −1 (`sign(0)` is 1), and costs nothing.
```
w[i] = sign(y[i])
```

**5.1 DOMINANT**: `while` on a real stopping test, and the live check (§2).
> A `while` loop with a real condition (`while e > 0.0001`) costs a cycle per test. Cap it with a counter as well, so that a loop that never converges stops.
```
k = 0
while e > 0.0001 and k < 50
  k += 1
```

**6.1 RELAX**: `return`, `div`, `mod`, black-box routines.
> `return` leaves the routine at once. `div(a, b)` and `mod(a, b)` are integer quotient and remainder. Use them to turn a cell number into a row and column.
```
r = div(c - 1, 12) + 1
q = mod(c - 1, 12) + 1
if k > 500
  return
```

### 5.3 Compile errors that teach

Inline errors already catch `for i in range(n):`, a trailing `:`, `**` and `elif` (audit §5). The jobs pass adds three that a programmer will hit in the first ten minutes:
- `v[0]` is a fault with the message "arrays count from 1: the first entry is v[1]".
- `s = s + v[i]` on a fresh `s` (the `unassigned` fault) gets a 0.1 tip: "`s` has no value until you assign one; set it to 0 before the loop."
- `return s` is a compile error: "routines hand back results through their parameters: assign s, then the routine ends at its last line".

---

## 6. Fixes for the audit's broken-looking states

### 6.1 Fault shown before any code exists

- A fresh job, or a job reopened with saved code, starts in **Ready**. Inputs are loaded and shown in memory, nothing runs, no line is highlighted, and the result line says "Ready: press RUN, or STEP to go one statement at a time" (the STEP part only once STEP is unlocked).
- The compiler does not run on an empty or comment-only program. If RUN is pressed on one, the result says "The routine is empty: write it in the editor first."
- Compile errors are never shown while editing. They appear, on the line and in the status line, when the player asks to run, step or check a program that does not compile, and clear at the next edit.
- The current-line highlight exists only while stepping or paused.

### 6.2 Contradictory readouts

- **One status location.** It is the result line under the editor (concept art: under RUN), plus the result panel after a check. The REGISTERS status word and the console acceptance box are removed. The failure bar (message strip) becomes the result line.
- **No judging mid-run.** The acceptance check runs only when a deck finishes. While paused, nothing says ✗. From 5.1, the live check is labelled "if the routine stopped here" and drawn grey, never red.
- **One variable list.** Variables are drawn in MEMORY as cells under the arrays. An `out` scalar shows the routine's live value (read from the frame) with a small "out" tag, so there is no second display that could disagree. The copy-back semantics are unchanged.
- **The paused check (from 5.1) reads the same values.** `checkNow()` today reads root memory, where an `out` scalar is still unset until return (runner.js:610), so it would report "lambda was never given a value" next to a cell showing lambda. The preview check therefore builds a snapshot: root memory plus every `out` scalar the outermost routine frame has assigned so far. If an `out` is still unassigned, the readout says "check: waiting for lambda" in grey instead of judging.
- **One name and one number for error.** The player-facing figure is **ERROR = (job's measure) / (allowed)**, shown to 2 significant digits, with "1 or less passes" in its tooltip. A value that rounds to 1.0 but is above 1 is shown as "> 1" and marked failed, so the number never contradicts the verdict. A deck that faults or exceeds a cycle limit shows the fault or "over the cycle limit", never an ERROR figure. The job's own measure is given in words in the deck's hover detail, e.g. "s is off by 0.31; allowed 0.15 (2 % of the sum of sizes)". There is no e-notation anywhere in player-facing results. Numbers below 0.001 or above 99 999 are written as 3.1 × 10⁻⁴.
- **The fresh state is the same on every job.** It is *Ready*, as in 6.1. The "DONE / deck finished" state with a red acceptance figure on a fresh 1.1 cannot happen, because nothing runs until asked.
- **The deck change is announced.** When a check loads a failed deck, the result line says: "Deck 3, *one number* (n = 1), failed: s has no value. It is loaded now." The audit's silent switch to deck 2 cannot happen again.

### 6.3 The result panel

After RUN or FAST finishes checking, the result panel replaces the MEMORY column. It is not a modal, so the notes stay readable next to it.

- **Accepted**: a stamp, the figures unlocked so far (§2.3), the outputs of the deck in memory with their exact values beside them (for 0.0: "s = 108 · exact 107.5"), one sentence taken from the job's `acceptedNote` field (e.g. 0.2: "Later jobs can call this as inner(x, y, s)."), and the buttons **Next job ▸** (primary) and **Back to the program**. The panel covers the MEMORY column, but memory's output cells are repeated in it, so the numbers the notes talk about stay on screen.
- **Not accepted**: no panel. The failed deck is shown **as it ended**: memory, variables and tape keep the state of the failing run, so DRIFT has something to colour. The result line explains (6.2) and offers *Restart this deck* (and *Step it from the start* once STEP is unlocked). Decks after the failed one are marked "not checked" in the deck list, not failed.
- The pin and stale flow appears here only when it applies (§2).

### 6.4 0.4's drift lesson invisible for scalar jobs

- Scalars and variables are drawn in MEMORY as cells (6.2), so DRIFT colours them like array entries. The colour scale for a variable uses its own magnitude, since it has no array. A routine's local variables stay on display, greyed, after the routine returns, until the next run.
- On *x = 40* with the direct formula, the intermediates drift a little and `e` drifts completely: `t` is 1600 against an unrounded 1601 (pale amber), `r` is 40.0 against 40.0125 (pale), and `e` is 0 against 0.0125 (red: no digit right). That contrast is the lesson, and the 0.4 notes describe it this way.
- The 0.4 steps (§7.2) walk the player to exactly this view.
- Memo 2's "the drift display shows the result glowing red" becomes true. The jobs pass rewrites it anyway, to STYLE.md: "On *x = 40*, `x * x + 1` is 1601, stored as 1600. The square root is exactly 40, so `e` is 0, and DRIFT shows `e` red."

### 6.5 Deck naming

Rules for the jobs pass, enforced by a curriculum test:
- A deck name says what is in the deck, in lowercase words, and is at most 24 characters.
- It is never a keyword or control name (`run`, `return`, `step`, `for`, `if`, `while`, `fast`, `reset`, `verify`), and never a joke that contradicts the deck ("nothing to report" holds two numbers).
- Random decks are named `random, n = 12` (or `random, x = 1234` for scalar inputs), so the size is part of the name.
- The deck list shows the full name. When the player hovers a deck or a failure names it, the dimensions are given too.

Renames in Chapter 0: `nothing to report` → `two zeros`; `return 1…4` → `random, n = …`; `last week's sheet` → `old numbers in y`; `run 1…6` → `random, x = …`. Every `failsOn` and hint that names a deck is updated with it (TEXT-INVENTORY lists the couplings).

### 6.6 The `1` key typing into the editor

Every shortcut is either an F-key or a chord with Ctrl or Alt, and all of them work with the editor focused. Bare-letter and bare-digit shortcuts are removed.

| Action | Keys |
|---|---|
| RUN (or STOP while running) | Ctrl+Enter, F5 |
| STEP | Ctrl+Shift+Enter, F10 |
| FAST | F6 |
| STOP | Esc |
| Previous / next deck | Alt+↑ / Alt+↓ |
| Memory view VALUE / DRIFT / LOG | Alt+V / Alt+D / Alt+L (not Alt+digits, which switch browser tabs on Linux) |
| Manual | F1 |

This table is the only definition. One module (`src/ui/keys.js`) holds it, and the key handler, the button labels, Menu → Keyboard and the manual's console section are all generated from it. Alt+V now means VALUE, not VERIFY.

Ctrl+Enter moves from STEP to RUN, because RUN is the action a player wants most often from the keyboard. Buttons show their main key in small type. The playtest must check each chord in Chrome and Firefox on Linux and Windows, because Alt+letter can open a browser menu. Any chord that a browser takes is dropped, not remapped to a bare key.

### 6.7 Other audit items folded in

- "Start s at nothing" and "the manual's section on for": hint 1 of 0.1 becomes "Set `s` to 0, then add the numbers to it one at a time with a `for` loop (see *New in this job*)."
- "First acceptance. Your total is now in the library": in Chapter 0 the result says "Accepted." Library language starts at 1.1, where the library first matters.
- LIMIT "—": columns exist only when there is a limit (§2.3).
- Locked tiles at low contrast and spaghetti lines: locked chapters are not drawn (§1.4), and lines appear on hover only.
- Requisition: renamed *Skip this job*, moved under the hints and into the ⋯ menu, never a large red button.
- "issues", "bureau 3", "bureau issue (sealed)": now "adds X to your library", "Bureau: 61" with tooltip "the Bureau's own routine", and "Bureau routine (sealed, because you skipped this job)".
- Card density at 1366: the card collapses after the first run, the memory table is gone, and the deck list moves under the notes. Nothing important sits below the fold at 1366×768.

---

## 7. Changes to mechanics and the early job list

### 7.1 Chapter 0, new list

| Job | Change | Why |
|---|---|---|
| **0.0 ADD** (new, guided) | Code given except one term; one deck; 3 steps | Teaches the screen and the 3-digit rounding in 90 seconds, before the player has to write anything. |
| 0.1 TOTAL | Syntax box and tips; no steps; decks renamed | First real program. The syntax box gives the loop; the tips catch the two likely mistakes. |
| 0.2 PRODUCT | Becomes the STEP and tape job; 3 steps; new first deck that rounds | The tape is the best teacher in the game (audit §5). It needs a program with a few multiplications to show rounding happening. |
| 0.3 TABLE | Deck rename; tip on the `old numbers in y` failure | Its lesson (an `out` array is not cleared) is needed from 1.1 on. Unchanged otherwise. |
| 0.4 SMALL DIFFERENCE | Becomes the DRIFT job; 3 steps; scalars visible | The first real numerical lesson. It needs the drift view to work for scalars (6.4). |
| 0.5 ★ LEDGER | Unchanged; introduces cycle limits if played | Optional. Cycles are introduced again at 1.1 for players who skip it. |

No other job is added, split, reordered or cut. The order of teaching in Chapters 1–7 stays as it is. The unlock schedule spreads controls over 1.1–1.6 so that no job introduces more than three new controls, plus its syntax box.

### 7.2 Tutorial steps for the guided jobs

**0.0 ADD.** Card: "Set `s` to v[1] + v[2] + v[3] + v[4]." Deck: `v = [1.25, 2.50, 3.75, 100]`. Starter: `s = v[1] + v[2] + v[3]`. Accepted when `s` is within 2 % of the sum of sizes (as for TOTAL).

1. "Press RUN. The machine runs your program on the numbers in memory, then checks the result against the card." `point: 'run'`, `done: { on: 'checked' }`.
2. "Not accepted: `s` is {s}, but the four numbers add up to 107.5. The starter's line 1 adds only v[1] to v[3]. Add `+ v[4]` to the end of it and press RUN again." `point: 'editor'`, `done: { on: 'checked', accepted: true }`.
3. Two variants, chosen by the accepted value of `s` (a step may carry `variants: [{ when: { out: { s: 108 } }, html }, { html }]`, the first matching one shown):
   - `s` is 108: "Accepted. `s` holds 108; the exact sum is 107.5. EPSILON keeps 3 significant digits and rounds every result to the nearest number it can hold, so 107.5 was stored as 108. Every later job asks you to keep this rounding from spoiling the answer."
   - otherwise: "Accepted. `s` holds {s}; the exact sum is 107.5. EPSILON keeps 3 significant digits and rounds after every addition, so the result depends on the order you add in (v[4] + v[3] + v[2] + v[1] gives 107). Every later job asks you to keep this rounding from spoiling the answer."

   `done: { on: 'next' }`, button label *Next job ▸*. The result panel shows `s = {s} · exact 107.5` beside it (§6.3).

(Arithmetic: 1.25 + 2.50 = 3.75; + 3.75 = 7.50; + 100 = 107.5, a tie, rounded to the even neighbour 108. The error is 0.5 of 107.5, under the 2 % limit.)

**0.2 PRODUCT.** The first deck changes from `[1, 2, 3] · [4, 5, 6]` (where every product and sum is exact) to `x = [2.50, 1.20, 3.00]`, `y = [1.11, 4.05, 0.333]`, named `three items`. Its tape: 2.50 × 1.11 = 2.775 → 2.78 (a tie, to the even neighbour); 1.20 × 4.05 = 4.86 exactly; 3.00 × 0.333 = 0.999; 2.78 + 4.86 = 7.64; 7.64 + 0.999 = 8.639 → 8.64.
1. "Write the routine, then press STEP instead of RUN." `point: 'step'`, `done: { on: 'step', source: '\\S' }`.
2. "Keep pressing STEP and watch the tape. Each multiplication and addition shows its exact result, then the 3-digit number stored." `point: 'tape'`, `done: { on: 'step', rounded: true }`.
3. "Press RUN to finish this deck and check the others." `point: 'run'`, `done: { on: 'checked', accepted: true }`.

**0.4 SMALL DIFFERENCE.**
1. "Write `e` exactly as the card gives it, and press RUN." `point: 'run'`, `done: { on: 'checked' }`.
2. "It failed on the deck *{failedDeck}*, shown as it ended. Switch memory to DRIFT: pale cells are close to the unrounded value, red cells have no correct digit." `point: 'drift'`, `needs: 'failed-run'`, `done: { state: 'view', is: 'drift' }`.
3. "Restart the deck and STEP through it, watching the tape and the colours. On *x = 40*, `x * x + 1` is 1601, stored as 1600; the square root is then exactly 40, and `e` = 40 − 40 = 0. Find a way to compute `e` that does not subtract two nearly equal numbers. The hints help." `point: 'step'`, `done: { on: 'checked', accepted: true }`.

`afterAccept` tip, shown if the player was accepted before reaching step 3: "Accepted. To see why the card's formula fails, run `e = sqrt(x * x + 1) - x` on *x = 40* with DRIFT on."

Tips for 0.1 and 0.3 (no steps):
- 0.1, `fault` `unassigned`: "`s` has no value until you assign one. Set it to 0 before the loop."
- 0.1, `{ on: 'checked', accepted: false, source: '^(?![\\s\\S]*\\bfor\\b)' }` (failed, and the program has no `for`): "Each deck has a different `n`. A program that names v[1] to v[4] works only when n = 4. Use a loop up to `n`."
- 0.3, `run` on `old numbers in y` with `passed: false`: "On this deck `y` starts with 41, 7.50 and 13 from an earlier job. Set each `y[i]` before you add to it."

### 7.3 RUN checks every deck

Today there are separate RUN (one deck, animated) and VERIFY (all decks, scored) buttons. The new rule:

- **RUN** animates the deck in memory. From Ready or a finished deck it starts from fresh inputs. From a clean pause (after STEP, a breakpoint or STOP, with the program and memory untouched) it resumes where it is, cycles intact, and runs past the breakpoint it is paused on, as the current UI does (jobscreen.js:419). FAST behaves the same way but does not stop at breakpoints. If that deck passes, RUN checks the remaining decks without animation and then shows the result panel. If any deck fails, it shows the first failed deck as it ended and stops, with the message from 6.2.
- **Scores come only from clean runs.** If the player has paused and changed memory with the immediate line (the engine already marks such runs `tampered`, runner.js:652), or edited the program while paused, the animated deck does not count: the check reruns it from its inputs, unanimated, with the current source and library versions. A breakpoint pauses the animated deck only; the unanimated checking of the other decks ignores breakpoints.
- **FAST** does the same with no animation at all (F6). F9 is kept as a second key for FAST, for players used to VERIFY.
- **STEP** works on the loaded deck only. When the deck finishes under STEP, the result line reports that deck alone ("Deck passed. RUN checks the others."), and no score is given.
- The score is recorded only after a full check, as VERIFY records it today.

The result is one verb for "try my program", one deck to look at when it fails, and no state in which the player wonders whether they have "submitted".

### 7.4 The job card

- Order per STYLE.md §2.2: task, given, accepted when, library, then the client's note.
- Each job gets an `acceptPlain` field: one sentence ("`s` must be within 2 % of the exact sum, measured against the sum of the sizes of the numbers"). The formula moves behind *exact rule ▸*. On jobs where the formula is the lesson (0.4 on, and every job with a budget), the formula is shown expanded.
- After the first run the card collapses to title + task + budget + *more ▸*, so `ret` must state the whole task. 0.4's `ret` becomes "`e` = √(x² + 1) − x".

### 7.5 Smaller mechanics

- **`out` scalars display live** (6.2). The semantics are unchanged.
- **Hints** stop counting against anything visible, and the score card no longer reports them. The save still records them, for the designers.
- **Chapter bulletins** are no longer modal (3.6).
- **The machine name** (Mark I–IV) appears on the board's chapter headers and in the chapter note. The job screen shows only "3 significant digits".
- **The speed default** is set so that 0.0's RUN animation takes about 2 seconds and 0.1's longest deck about 4.

### 7.6 Implementation order

1. Ready state, single status location, variables in memory, ERROR wording, shortcut change (§6). These fix the audit's worst screens and need no tutorial code.
2. RUN-checks-all (§7.3) and the result panel (§6.3).
3. `unlocks.js`, `data-ui` attributes, `uiVisible`, save fields, Settings (§2, §3.5, §4).
4. Notes column, tutorial controller, events, coach marks (§3).
5. Job 0.0, notes for 0.1–0.4, the syntax boxes for later jobs, and the deck renames (§5, §7.1–7.2), together with the curriculum checks (§3.7, §6.5).
6. The manual, in the same change as each control it describes: §14 (console) and §15 (scoring, slots, memos) are rewritten for RUN-checks-all, the new keys, the merged memory panel, hints without a count, and Menu; the intro loses "Read Sections 1 to 6"; §3–§8 stay as the reference the syntax boxes link to.
7. Title screen and job board (§1), in the new cream-and-teal look.

Steps 1–2 are worth shipping alone. The playtest after step 5 should follow the audit's method: fresh profile, 1366×768, a programmer who has not seen the game, timed to the first acceptance of 0.1 (target: under 5 minutes) and of 0.4 (target: under 20).
