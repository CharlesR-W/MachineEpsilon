# Shared interfaces: expansion (tracks, views, limit rows)

Sections 1–8 (card v1, notes, tutorial, unlock and manual ids) were removed with the redesign; this file now holds only §9.
Where §9 describes the board or job-screen layout, `docs/redesign/PLAN.md` §2.3–§2.4 and `docs/redesign/INTERFACES.md` win.

## 9. Expansion: tracks, navigation, views, limit rows (step B′ of `docs/EXPANSION.md`)

Status: built and binding for the track chapter agents; joined to the engine's track platform
(`src/engine/API.md` §10) on 2026-12-04. Owner: the UI agent. Code: `src/ui/progress.js` (scopes), `board.js`, `views.js` (the panel), `view-model.js` (what each kind draws; pure,
tested in `test/ui-logic.test.js`), `engine-adapter.js` (the stated limits and the reasons they
add, read from the engine's documented fields). `src/jobs/ch99-demo.js` is a demonstration chapter
set: `index.html?demo` shows the core with these tracks **in place of** any real ones (`withDemo`),
under its own save key, so the demonstration and the checks that use it do not change as real
tracks arrive. Its jobs run on the real platform (an operator with a call quota and samples, a
drum with an allowance, a table driver); nothing in them is canned. It is deleted when the real
tracks cover every view kind.

**Which document says what.** The schema of `views` (what a job declares, what `data` returns, how
each key is drawn) and every engine field are in `src/engine/API.md` §10; that is the reference,
and this section does not repeat it. This section is the reference for what the screen does with
them: the board, navigation, where pictures sit and when they redraw, the comparison, the store
panel, the limit rows.

### 9.1 Chapter and job fields

| Field | On | Type | Meaning |
|---|---|---|---|
| `track` | chapter | string, `/^[a-z][a-z0-9-]*$/`, unique, not `core` | Present: the chapter is a **track**. Absent: the chapter is **Core** (today chapters 0–7). `core` is reserved: it is the scope name of the core. |
| `after` | track chapter, track job | a core chapter number, or a non-empty array of them | Advice only: "Suggested after Chapter 2". A job's `after` **adds to** its chapter's (Subspaces `after: [4, 5]`, a job of it `after: [6]` → that job reads "after Chapters 4, 5 and 6"). Never a lock: every job is open whatever `after` says. Not allowed on a core chapter or a core job; numbers that are not core chapters are an authoring error (`test/interfaces.test.js`, "chapters: track and after are well formed"). |
| `views` | job | array; schema: API §10.6 | Pictures drawn beside memory (§9.4–9.6). |

Nothing else about a chapter changes (`number`, `title`, `machine`, `precision`, `intro`). A track's
jobs are numbered `9.1`, `9.2`, … like any chapter's. A chapter number is campaign-unique. The top
bar and the board say *Track 9 · Patterns* for a track and *Chapter 3 · Trust*
for a core chapter.

A design that asks for a lock between jobs of a track (track-12: "ladder B unlocks after 12.2")
gets advice instead: the board cannot lock a job (EXPANSION §1). Such a job should
carry the sentence on its card.

### 9.2 Board

The board is the one of `docs/redesign/PLAN.md` §2.4: the chapter list (core first, then tracks),
then the selected chapter's jobs. A track's line in the list carries its machine, digits and
*after Chapter 2* from `after`.

### 9.3 Navigation scopes

`scopeOf(job)` is `'core'` for a job of a core chapter, else its chapter's `track`. Core is one
scope: Next goes from 2.6 to 3.1 as before, and from the last core job nowhere.

| Entry point | Rule |
|---|---|
| **Next job** (Accepted panel, `goto: 'next-job'`) | Among the later jobs *of the same scope*: the first required unsolved one, else the first unsolved one, else the next one. At the scope's last job there is no Next: the panel says *This is the last job of the track Patterns.* (or *of the core chapters*), how many jobs of the scope are still open, and offers *Job board*. |
| **Recommended job** (the board's outline, Start) | The active scope is the scope of the job last opened (`save.last`), or Core when there is none. Scopes are tried in the order active, Core, then tracks by chapter number; the first required unsolved job found is recommended; if every required job everywhere is accepted, the same order is tried for optional jobs; else none. |
| **Continue** (title) | The job last opened if it is unsolved, else the recommended job. |
| **Reload** | The URL hash names the job; `save.last` is in the save, so the active scope survives a reload. |
| Stale or old-code results | Count as solved for navigation, as they do today. |

There are no unlocks (redesign PLAN §2.3): every control is visible in every job, and the old
event unlocks `views` and `memory-hierarchy` are gone. The store marks on the memory grid show
whenever the job has a `store`.

### 9.4 Views

**The schema is `src/engine/API.md` §10.6** (declaration, the keys of each kind, validation, how
each key is drawn, limits). There is one mechanism: the panel asks the engine for
`run.viewData(k)`, which calls the job's `data` with protected copies, catches what it throws,
checks the result with `checkViewData` and returns a detached copy; `view-model.js` turns that copy
into what is painted. The UI has no second validator and never calls `data` itself, so what a
chapter's tests see from `run.viewData(k)` is what the panel draws.

What the panel adds:

- A job whose declaration fails `validateViews(job)` gets no picture panel (a console warning names
  the problems; `validateJob` and the curriculum suite report them first).
- A view whose `data` throws, or returns something `checkViewData` refuses, shows *No picture: this
  view could not be drawn from memory as it is now.* The reason is in the console and in the
  tooltip of that line. There is no fault and no change to the verdict (`test/ui-logic.test.js`,
  "views cannot touch the run").
- An empty grid, an empty series or one that is all gaps shows *Nothing to draw yet.*
- Colours: ink, green, brass and grey for series; warm colours only for numerical trouble (new
  entries of a `spy`). Light and dark themes read the same tokens as the memory panel.
- Each canvas carries its title and the line under it as its accessible label; pointing at a cell
  or a point shows its indices and value. On an axis of whole numbers (calls, checkpoints) the
  ticks are whole numbers.

### 9.5 Where pictures live and when they change

- **Place.** Three layouts, the same breakpoints as the job screen:
  - at least 1100 px wide and 620 px high: the pictures panel is in the memory column under the
    memory panel, each with half the column. `Larger` gives the picture the whole column (memory
    hidden; `Smaller` undoes it) and `Fold` reduces it to its tab row (`Show`, or choosing a tab,
    undoes it). The size is not saved;
  - under 1100 px wide and at least 760 px high: memory and the picture side by side under the editor;
  - lower windows (the layouts with the task strip: under 760 px high when under 1100 px wide, and
    anything under 620 px high; they include 915×400 and 900×420): memory, the tape and the pictures
    share one place, switched by the strip's `Memory | Tape | Pictures` control (`Tape` is in the
    switch only under 560 px, where the tape has no place of its own). Memory shows first.

  The Accepted panel covers the column as it covers memory; *Back to the program and its pictures*
  uncovers both.
- **Tabs.** One tab per view, in the order declared; a `role="tablist"` of buttons, with the left
  and right arrow keys moving along it.
- **Keys.** `Alt+P`: in a low window showing memory or the tape, show the pictures; otherwise the
  next picture (unfolding a folded panel). `Alt+M`: back to memory in a low window.
- **Redraw.** A picture is recomputed (its `data` called) when the state of the run in memory
  changes: another run or deck, another statement or cycle count, an immediate line, a change of
  status, another program in the editor, another tab.

  | Machine | Redraw |
  |---|---|
  | idle or paused (Step, a breakpoint, an immediate line, a test loaded, Reset) | at once, each time the state changes |
  | Run (full speed) | none: the last picture stays, dimmed, until the machine stops; then one redraw |
  | after a fault | memory as it stopped; the line under the picture ends *Stopped by a fault.* |
  | the program does not compile | the picture is drawn from the deck as loaded (nothing has run); when no deck can be loaded either: *No picture: the program does not compile, so nothing has run.* |

  A `data` call that took more than 30 ms is not repeated during a RUN until the machine stops. A
  picture that is not on screen (folded, or behind memory in a low window) is not computed. A resize
  or a change of theme repaints from the data already computed, without calling `data`.
- **Comparison (`trace`, `plot`, `store`).** The dashed line is *the last finished run of a
  different program on the same deck, in this visit to the slot*. Precisely: when a run of deck d
  that executed at least one statement finishes (accepted, rejected or faulted; by Step or Run, or as the deck a check leaves in memory), its series are stored for d with the program's
  identity (the hash of the sources and the library versions). The last four records per deck are
  kept; a record of the same program as the newest replaces it. The comparison drawn is the most
  recent record whose identity differs from the program now in the editor; so editing back to an
  earlier program compares against the one in between, and re-running the same program keeps the
  comparison. Only series with a label the current picture also has are drawn, dashed and grey,
  named *…, previous program* in the legend. A run that was stopped part-way, or changed by an
  immediate line, stores nothing; runs inside a check other than the one left in memory store
  nothing. Nothing is saved: leaving the job, reloading, or switching slot forgets it. For `store`
  the comparison is one column, *Previous program*, of fetches per array.

### 9.6 The `store` view (Track 10)

The telemetry is `run.store()`, documented in API §10.7; the panel reads it through
`run.viewData(k)` like any view. A store view has no picture after a Run for the decks that were
not kept (`DeckResult.store` holds counts only).

The panel (DOM, not a canvas) shows: lines fetched (`misses`), drum cycles (`drumCycles`),
arithmetic cycles (`cycles − drumCycles`) and cycles against the deck's allowance, marked when
over; the fast store's lines, newest first, each labelled `A row 17 · 8–15` (`c · 4–7` for a
vector; the last line of a row may be short) with its array's colour, the next to leave marked,
empty places shown; per array `fetched` and `lines`, with the previous program's count (§9.5);
*Fetches* switches the list to one cell per line of each array, tinted by how often it was fetched
(log scale, 1 to the largest count); with more than one driver-level call, `Call 2 of 3` steps
through the records of `calls` (*so far* while the machine is inside the call, *stopped* when a
fault or a cap ended it), and when that call fetched from more than one array a line under it gives
its fetches for each (`Q 3 840 · v 480 · c 16`, from the record's `byArray`); *Last access* names the touches of the statement just run (`last`, which
the engine records while tracing: under Step and Run) and which line went back to the
drum. On the memory grid, whenever the job has a `store` and the machine is not running flat out:
lines in the store are underlined (a hairline round them where a matrix is drawn as a small map),
and the lines the last statement touched are outlined, green for a line that was there and red for
one that was fetched. An array drawn with cells under 2 px has no marks.

### 9.7 Limit rows (deck list, top bar, status line)

A row exists only when the job states the limit. `limitRows(job, deck, used)` in the adapter gives
them, from the fields of API §10.2, §10.8 and §10.9.

| Row | Exists when | Limit | Used |
|---|---|---|---|
| Cycles | the deck has an allowance; else `limits.cyclesStated` or a `cycleCap` on the deck | `deckAllowance(job, deck)`; else `deck.cycleCap ?? limits.cyclesPerTest`. With an allowance the runaway ceiling behind it (five allowances) is not shown. Without `cyclesStated`, `limits.cyclesPerTest` is never shown: a contractual budget is on the card (decision 21). | `run.vm.cycles`; `result.cycles` |
| Steps | `job.limits.stepsStated === true` | `deck.stepCap ?? limits.stepsPerTest` | `run.vm.steps`; `result.steps` |
| Calls, one row per name | the name has a quota: `deck.calls[name]`, else `limits.calls[name]` (a deck overrides the job name by name) | that number | `run.calls()[name]`; `result.calls[name]` (a denied call is counted: `41 of 40`); a name not called yet counts 0 |

Where they are shown:

- **Test decks panel**: under the list, *Deck in memory: …* with each row as `used of limit` and a
  bar, red when over; live while stepping.
- **Each deck's line** (when the job states any limit): `1 848 of 2 600`, `51 of 82 steps`,
  `40 of 40 apply`; the figure of the row that is over, else the first row; before the deck has run,
  `limit 2 600`.
- **Top bar**: Cycles with `limit N` as today; from 1100 px of width also `Steps 51 of 82` and
  `apply calls 40 of 40`.
- **Status line**, as the reason a deck failed:
  - over the step limit (fault `step-cap` on a job with `stepsStated`): *it went over the step
    limit: at most 82 steps on this deck*. Without `stepsStated` the engine's own message stands;
  - over the cycle limit: *it went over the cycle limit: at most 2 600 cycles on this deck*;
  - over a call quota (fault `call-quota`): *it called `apply` more than the 40 times this deck allows*;
  - stopped at the runaway ceiling (fault `cycle-cap` on a deck with an allowance and no `cycleCap`
    of its own): *it was stopped at 107 620 cycles, five times this deck's allowance of 21 524*;
  - **over allowance** (`result.overAllowance`, no fault, no driver failure): *it took 69 032 cycles,
    over this deck's allowance of 53 529. The answer itself passed: error 0.25 of the 1 allowed.*
    or *… The answer did not pass either: …* with the check's own reason. The answer passed when
    `result.error ≤ 1` (the engine keeps the check's ERROR on such a deck, API §10.8).

**Paused between two calls.** A job with a driver that calls a routine or an operator many times
(a table driver) can be stopped when one call has returned and the next has not begun: the run's
`status` is `'paused'` and there is no next line (API §10.4). The screen shows it as paused
(*Paused between two calls. STEP runs the first statement of the next call; RUN continues from
here.*), with no verdict, no result panel and no deck mark; memory, the limit rows and the pictures
show the state as the last call left it.
