# Shared interfaces for the rework (Step 0)

Status: binding, 2026-12-04, branch `rework-onboarding`. Every parallel agent (UI, four job-text
agents, manual/engine-messages agent) implements against this file. Changes go through the
coordinator. Where this file and ONBOARDING.md differ, this file wins on **shapes, names and
semantics of data**; ONBOARDING wins on behaviour that this file does not mention. §8 lists each
ambiguity in ONBOARDING that this file resolves.

Code that exists after Step 0:

| File | What | Owner after Step 0 |
|---|---|---|
| `src/jobs/card.js` | `card()`, `cardToHtml()`, `cardText()`, `isCard()` | coordinator only |
| `src/jobs/util.js` | re-exports the four functions above | coordinator only (job agents may add helpers *below* the existing ones if they must; prefer chapter-local helpers) |
| `src/ui/unlocks.js` | `UNLOCKS`, `ALWAYS_VISIBLE`, `UI_IDS`, `UNLOCK_TRIGGERS`, `uiVisible()`, `unlocksThrough()`, `unlocksForTrigger()`, `anchorOf()`, `isPointTarget()`, `fillNote()` | UI agent may edit `note` wording only; ids, `at`, `on`, `anchor` are fixed here |
| `src/ui/manual-sections.js` | `MANUAL_SECTION_IDS` (also re-exported from `src/ui/manual.js`) | fixed |
| `test/interfaces.test.js`, `test/unlocks.test.js` | tests of the above | coordinator |

Conventions used below: "HTML" means a trusted author string inserted with `innerHTML`; it may
contain `<code>`, `<em>`, `<b>`, entities and `${…}` interpolations evaluated when the module
loads. "Text" means plain text, which the UI must escape.

---

## 1. The job card

`job.brief` is the object returned by `card({...})` from `src/jobs/util.js` (or `card.js`).

```js
/**
 * @typedef {Object} Card                 frozen; produced only by card()
 * @property {string} ret                 HTML. The task: what the routine must produce, one sentence
 *                                        with symbols. Shown first, under the heading the UI chooses
 *                                        ("Task"). Must be self-contained (no "as above"), because the
 *                                        collapsed card shows only title + ret + budget (ONB §3.1, §7.4).
 * @property {string} [budget]            HTML. One sentence stating every limit the player is meant to
 *                                        meet: `limits.cycles` (TIME), `limits.size` (SIZE), any per-deck
 *                                        `cycleCap` set in tests() with its formula (LEDGER: "at most 6
 *                                        cycles per number in v"), and a `limits.cyclesPerTest` that the
 *                                        job's text treats as a requirement (STANDING ORDER's 1,800 cycles,
 *                                        OVERSHOOT's 210,000). REQUIRED on such jobs, absent elsewhere. A
 *                                        `cyclesPerTest` that is only a runaway guard (the 1e4 default of
 *                                        early jobs) is never stated on the card (ONB §2.2 "Removed
 *                                        outright"). Test: if a sensible intended solution could come
 *                                        within 3× of the cap, it is a budget; the job agent decides and
 *                                        the storage field does not.
 * @property {string} given               HTML. Every array, its shape, what may be overwritten, what is
 *                                        not initialised, size limits. Inline (no <p>).
 * @property {string} accept              HTML. The exact acceptance rule (the formula). Inline.
 * @property {string} [acceptPlain]       HTML. One plain sentence saying what `accept` means, e.g.
 *                                        "<code>s</code> must be within 2 % of the exact sum, measured
 *                                        against the sum of the sizes of the numbers". Inline, no <p>.
 *                                        Optional in the type; REQUIRED for every campaign job once the
 *                                        job agents finish (the integration test enforces it).
 * @property {string} [note]              HTML. Library line: what the player may call and the name the
 *                                        routine is filed under. Inline, one or two sentences.
 * @property {string} from                HTML. The client line ("Stores Department, monthly returns").
 * @property {string} body                HTML. The client's note, 2–4 sentences in <p> elements. Never
 *                                        adds a requirement (STYLE §2.1 rule 2).
 * @property {string} [acceptedNote]      HTML. One sentence for the Accepted result panel, e.g. 0.2:
 *                                        "Later jobs can call this as <code>inner(x, y, s)</code>."
 * @property {Object<string, Object<string, (number|string)>>} [reference]
 *                                        Exact values for the result panel (§5). Keys: deck names (as in
 *                                        tests(); must exist). Values: { outputName: exactValue }. A string
 *                                        is shown verbatim (preferred: '107.5'); a number is shown with
 *                                        String(n). Only for decks whose exact answer is fixed (hand-
 *                                        written decks), never for random decks.
 */
```

Rules:

- `card()` throws on an unknown field (there is no `task` field: the task is `ret`), on a missing
  or non-string `from`, `body`, `given`, `ret`, `accept`, and on a malformed `reference`.
- The object is frozen. Its key order is `from, body, given, ret, accept, acceptPlain, budget,
  note, acceptedNote, reference` (absent keys omitted); nothing should depend on that order.
- Converting a card to a string (`${job.brief}`, `re.test(job.brief)`) **throws** on purpose.
  Use `cardToHtml(card)` to render the legacy flattened card and `cardText(card)` to search the
  text.
- `cardToHtml(brief)`: byte-identical to the pre-rework `card()` output (from, body, Given/Return/
  Accepted when, note). It ignores `acceptPlain`, `budget`, `acceptedNote`, `reference`. A string brief is
  returned unchanged; `undefined` gives `''`. It exists so the current UI keeps working; the new
  UI renders the fields itself.
- `cardText(brief)`: all text fields (`ret, budget, given, accept, acceptPlain, note, from, body,
  acceptedNote`, then `reference` as `deck: name = value` lines) joined with `\n`, still HTML.
  Every test that inspects brief wording uses it.
- `isCard(x)`: true for a card object, false for a string.
- A string `brief` remains legal **only** for the dev fixture (`src/ui/dev-fixture.js`). The new
  UI renders a string brief as the card body with no contract fields. Campaign jobs must use
  `card()` (asserted in `test/curriculum.test.js`).

**Display order and collapse (UI)**, per STYLE §2.2 and ONB §7.4: `ret`, `budget`, `given`, accepted-when
(`acceptPlain`, with the `accept` formula behind *exact rule ▸*), `note`, then `from` + `body`.
The formula is shown expanded instead of behind *exact rule ▸* for every job at or after 0.4
SMALL DIFFERENCE in campaign order (that includes every job with a budget). If `acceptPlain` is
absent, the formula is shown expanded. The collapsed card (after the first run) shows title,
`ret`, `budget` and *more ▸*. The UI never composes budget prose from `job.limits`; it may show
the numeric TIME/SIZE limits in the figures and result panel.

---

## 2. Job `notes`

`job.notes` is optional plain data next to `hints`. Every sub-field is optional. Hints stay in
`job.hints` (an array of HTML strings) and are not part of `notes`.

### 2.1 Types

```js
/**
 * @typedef {Object} JobNotes
 * @property {SyntaxItem[]} [syntax]   shown in "New in this job"
 * @property {Step[]}       [steps]    guided checklist; only on 0.0 ADD, 0.2 PRODUCT, 0.4 SMALL DIFFERENCE
 *                                     unless the coordinator approves another job
 * @property {Tip[]}        [tips]     one-off reactive messages
 */

/**
 * @typedef {Object} SyntaxItem
 * @property {string} id       campaign-unique. Use the canonical id from §2.6 for the items
 *                             ONBOARDING §5.2 schedules; any other item is named '<jobId>:<name>'.
 * @property {string} html     HTML, one or two sentences, shown before the example.
 * @property {string} code     Text (escaped, shown in <pre>), 1–4 lines, '\n'-separated. Never the
 *                             job's answer. Must compile in the job (§2.7).
 * @property {string} manual   a MANUAL_SECTION_IDS entry (§4).
 * @property {string} [routine] routine tab the example is compiled against (default: the first routine).
 */

/**
 * @typedef {Object} Step
 * @property {string}    [html]     HTML with placeholders (§2.4). Exactly one of html / variants.
 * @property {Variant[]} [variants] alternatives; the first whose `when` matches is shown; the last
 *                                  has no `when`.
 * @property {string}    [point]    coach-mark target: a UI id (§3) or 'deck:<deck name>'.
 * @property {Condition} done       when the step ticks (§2.3).
 * @property {'run'|'failed-run'} [needs]  the step talks about a run that must still be on screen (§2.5).
 * @property {{label: string, goto?: 'next-job'}} [button]  only with done: { on: 'next' }. Default
 *                                  label "Next". goto 'next-job': after the step ticks, open the
 *                                  result panel's "next job" (same target as its main button).
 *
 * @typedef {Object} Variant
 * @property {{out: Object<string, number>}} [when]  matches when, for every listed scalar output, its
 *                                  machine value on the deck in memory === the number (exact compare
 *                                  of the stored machine number). Omitted on the last variant.
 * @property {string} html
 */

/**
 * @typedef {Object} Tip
 * @property {string} id       unique within the job (saved in the profile; keep it stable).
 * @property {string} html     HTML with placeholders.
 * @property {string} on       event name (§2.2), or the pseudo-event 'after-accept'.
 * ...the remaining properties are the condition's match fields (a Tip is a Condition plus id and html).
 */

/**
 * @typedef {Object} Condition   one of:
 *   { on: EventName, ...matchFields }     an event condition
 *   { state: 'view', is: 'value'|'drift'|'log' }   a state condition (the only state key)
 */
```

### 2.2 Events (job screen → tutorial controller)

Every event the job screen emits. Fields not listed do not exist; a condition naming any other
field is invalid. Line numbers are 1-based lines of the routine being executed; deck `index` is
0-based in the deck list; hint `k` is 1-based (the number on the button).

| Event | Fields | Fired when |
|---|---|---|
| `edit` | `source` | program text changes (debounced 400 ms) |
| `step` | `line`, `count`, `rounded`, `source` | each STEP. `count` = statements stepped since the deck was loaded or restarted (this one included). `rounded` = this statement's tape entries include at least one whose stored result differs from its exact result. |
| `run` | `deck`, `passed`, `fault` | a deck finishes under STEP, RUN or FAST, **including each deck finished by the unanimated check after RUN/FAST** (one event per deck actually run, in order). `fault` = fault kind string or `null`. A deck stopped with Esc fires nothing. |
| `checked` | `accepted`, `failedDeck`, `source` | a RUN or FAST check ends with a verdict: accepted (`accepted: true`, `failedDeck: null`); stopped at the first failed deck (`accepted: false`, `failedDeck` = its name); or every deck passed but the run is rejected as a whole, e.g. TIME or SIZE over the job's limit (`runner.js` `failures`; `accepted: false`, `failedDeck: null`; the result line gives the failure text). Esc fires nothing; a RUN refused before any deck runs (compile errors, empty program) fires nothing. |
| `fault` | `kind`, `line` | the machine stops on a fault (before that deck's `run` event). `kind` is the engine's `MachineFault.kind`, one of: `unassigned`, `divide-by-zero`, `sqrt-negative`, `overflow`, `integer-overflow`, `index`, `shape`, `type`, `read-only`, `call-depth`, `native`, `cycle-cap`, `step-cap`. Stopping with Esc fires no `fault` event. These identifiers are frozen: the engine-messages agent rewrites messages, never kinds. |
| `compile-error` | `message` | a compile error is shown (only when the player asks to run, step or check; never while editing) |
| `deck` | `deck`, `index` | the player loads a deck by clicking it |
| `restart` | `deck` | memory is reset to the loaded deck's inputs without running (Restart this deck, ⋯ reset deck, STEP-from-start). *Added by this file.* |
| `view` | `view` (`value`/`drift`/`log`) | the memory view changes |
| `pause` | `line`, `reason` (`breakpoint`/`stop`) | a running RUN pauses. A STEP finishing is not a pause. |
| `immediate` | `text`, `ok` | an immediate-line statement runs |
| `hint` | `k` | hint k is opened |
| `next` | — | the current step's button is pressed |
| `after-accept` | — | *pseudo-event fired by the controller, not the job screen*: once, when acceptance marks at least one not-yet-done, non-`next` step done (§2.5). Only tips may use it. ONBOARDING calls this the `afterAccept` tip. |

Order within one RUN/FAST: for each deck run: [`fault`] → `run`; then `checked`. A STEP that
finishes a deck fires `step` → [`fault`] → `run` (no `checked`).

### 2.3 Matching a condition

An event condition matches an event when `on` equals the event name and every other field matches:

- `source`: a regex **string**, compiled with `new RegExp(source)` (no flags), tested against the
  text of all the job's routines joined with `'\n'` in `job.routines` order, as it is when the
  event fires. `source` may be used with any event, not only those that carry it.
- `count`: matches when the event's `count` ≥ the value.
- every other field: strict equality (`===`) with the event's field (`null` matches `null`).

A state condition `{ state: 'view', is: X }` is true whenever the memory view is X. State
conditions are tested when a step becomes current and after every event.

Authoring JSON in JS: regex backslashes are doubled, e.g. `source: '\\S'`.

### 2.4 Placeholders in step and tip HTML

- `{<name>}` for a scalar `out`/`inout` parameter of the job's routines: its machine value on the
  deck in memory, formatted as MEMORY formats it; `—` if it has no value.
- `{failedDeck}`: the `failedDeck` of the most recent `checked` event in this visit; `—` if none.
- Substituted values are HTML-escaped. Any other `{…}` is left as written (and is an authoring error).
- Syntax `html`/`code` have no placeholders. Text must never state a value the player's own
  program might not have produced (use a placeholder or variants).

### 2.5 Controller semantics (UI agent implements; job authors rely on them)

- **Processing order for each event:** (1) update the run state (below) from the event;
  (2) test the current step against the event and the state; while it ticks, make the next step
  current and test it against the same event and state; (3) if the event is `checked` with
  `accepted: true`, apply *acceptance ends the steps*; (4) test the tips (including a fired
  `after-accept`).
- **Only the current step is tested.** A step with `needs` is tested only while its need is
  satisfied; otherwise it waits (it can still be completed by acceptance).
- **Steps never block input.** Tips are tested on every event, each shown at most once per job.
- **Acceptance ends the steps.** On `checked` with `accepted: true`, after step (2): every step
  from the current one on whose `done.on` is not `'next'` is marked done; the current step becomes
  the first remaining `next` step, if any. `after-accept` fires (once per job) if and only if this
  rule marked at least one step done, i.e. some step was completed by acceptance rather than by its
  own condition. Example, 0.4: a player who is accepted on the first RUN ticks step 1 by its
  condition; step 2 (`needs: 'failed-run'`) cannot be tested because no failed run exists; the rule
  marks steps 2 and 3 done and the tip shows. A player who follows the steps ticks step 3 by its
  own condition and sees no tip. Opening a job that is already accepted shows its steps as done
  (no `after-accept`).
- **Run state and rewind (`needs`).** The controller tracks what is on screen: `run` after a
  `step` or `run` event on the loaded deck; `failed-run` after a `run` event with `passed: false`
  or a `checked` event with a non-null `failedDeck` (the failed deck is then in memory). A
  `checked` with `failedDeck: null` sets `run` only. Both are cleared by opening the job,
  `restart` and `deck`; a new RUN replaces them with its own outcome. If the current step's `needs` is not satisfied after one
  of those, the current step moves back to the nearest earlier step whose `done.on` is
  `'checked'` (step 0 if none). A `failed-run` is also a `run`.
- **Settings.** `settings.guidedSteps === false` hides steps and tips everywhere (they are still
  tracked; tips are not marked shown while hidden). The per-job *hide* link sets the job's steps
  to done (`step = steps.length`). Skip-the-introduction sets `guidedSteps = false`.
- **New in this job** contents, in order: this job's `syntax` items; then "From earlier jobs":
  syntax items of jobs earlier in campaign order whose ids are not in `save.ui.syntaxSeen`; then
  the unlock notes for ids newly unlocked on this visit (§3), unless `showAllControls`. A syntax
  item counts as seen once it has been rendered (collapsed or expanded) in any box. With
  `showAllControls` the syntax items still show, collapsed to one line.
- **Save** (`store.js`, UI agent): `save.jobs[id].notes = { step: number /* 0-based index of the
  current step; steps.length = all done */, tips: string[] /* ids shown */, hints: number /* hints
  opened */ }`. Tips shown but not dismissed are not restored after reopening the job.

### 2.6 Canonical syntax ids and manual links (ONBOARDING §5.2)

| Job | Syntax id | Covers | `manual` |
|---|---|---|---|
| 0.0 `add` | `statements` | one statement per line, `=`, `v[0]` first entry (arrays count from 0), `+`, `return s` | `names` |
| 0.1 `total` | `for` | `for i in range(n):`, colon and indentation blocks, `#`, variables on assignment | `control` |
| 0.2 `product` | `compound-assign` | `+= -= *= /=` | `names` |
| 0.3 `table` | `matrix-index` | `A[i, j]`, nested loops, no array creation, `out` arrays not cleared | `arrays` |
| 0.4 `small-difference` | `sqrt-divide` | `sqrt`, `/`, no power operator, int/real literals | `builtins` |
| 1.1 `triangle` | `downto` | `range(start, stop, step)`, counting down with `range(n - 1, -1, -1)`, empty ranges, index expressions (the id keeps its old name) | `control` |
| 1.3 `eliminate` | `calls` | calling a routine, `inout` | `calls` |
| 1.4 `zero` | `if-while-swap` | `if`/`elif`/`else:`, `while`, comparisons, swap `a, b = b, a` | `control` |
| 1.5 `small-pivot` | `abs-max-min` | `abs`, `max`, `min` | `builtins` |
| 1.6 `standing-order` | `int-scratch` | integer arrays, array-valued index, scratch arrays | `arrays` |
| 2.1 `band` | `vector-unit` | slices, vector arithmetic, `dot` | `vector` |
| 3.1 `residue` | `acc` | `acc` | `acc` |
| 3.2 `refine` | `break-logic` | `break`, `and`/`or`/`not`, `elif` | `control` |
| 3.3 `suspect` | `sign` | `sign` | `builtins` |
| 5.1 `dominant` | `while-real` | real `while` tests and a counter cap | `control` |
| 6.1 `relax` | `return` | `return` | `control` |
| 6.1 `relax` | `div-mod` | `//`, `%` (the id keeps its old name) | `builtins` |

0.0's id is `add` (title ADD, chapter 0, `order: 0`). The 0.1 item ends its `html` with "The
manual (F1) lists the whole order code." (the `manual` unlock has no note of its own).

### 2.7 Validation (integration test, ONB §3.7; authors must satisfy it)

- `notes` has only the keys `syntax`, `steps`, `tips`; items have only the keys typed above.
- Syntax ids are unique across the campaign; `manual` ∈ `MANUAL_SECTION_IDS`; `code` compiles
  without errors in the named routine with the job's real parameters, features and library (extra
  names allowed only as scalars).
- A `kind` in a `fault` condition, and a non-null `fault` in a `run` condition, is one of the
  fault kinds in §2.2.
- `point` passes `isPointTarget(point, deckNames)` with the job's deck names (from `tests()`).
- Every condition: either `{state:'view', is}` or `on` ∈ §2.2 with only that event's fields (plus
  `source`); `after-accept` only on tips; `button` only on `next` steps; at most one `next` step
  per job; 2–4 steps when `steps` is present; variants: last without `when`, others with `when.out`
  naming scalar outputs.
- Tip ids unique within the job.

---

## 3. Unlock ids (`src/ui/unlocks.js`)

Every gated element has `data-ui="<id>"` (one element per id: the coach-mark anchor) or
`data-ui-gate="<id>"` (further elements hidden by the same id). A hidden element is not rendered
and its keyboard shortcut does nothing.

```js
/**
 * @typedef {Object} Unlock
 * @property {string} id
 * @property {string} [at]       job id; exactly one of at / on (neither if reserved)
 * @property {string} [on]       'array-too-large' | 'pin-offered' | 'natives-job'
 * @property {?string} note      HTML, may contain {placeholders} filled by fillNote(); null = no note and no coach mark
 * @property {string} [noteIfSkipped]  used instead of note when the routine's owner job was skipped
 * @property {string} [anchor]   data-ui id that gets the coach mark if not `id`
 * @property {boolean} [reserved]
 */
uiVisible(id, progress /* save.ui: reads .unlocked */, settings /* save.settings: reads .showAllControls */) → boolean
unlocksThrough(jobId, order /* job ids in campaign order */) → string[]   // ids earned by opening jobId
unlocksForTrigger(trigger) → string[]
anchorOf(id) → string;  isPointTarget(point, deckNames?) → boolean;  fillNote(text, vars) → string
```

`uiVisible`: true for `ALWAYS_VISIBLE` ids; false for reserved ids (even with show-all); else
`settings.showAllControls || progress.unlocked.includes(id)`; **throws** on an unknown id.
On opening a job, the UI adds `unlocksThrough(job.id, order)` to `save.ui.unlocked`; ids not yet
in `save.ui.introduced` get their note in *New in this job* and a coach mark on `anchorOf(id)`.
Because the rule is "at or before the job opened", an optional `at` job (LEDGER) that is skipped
still unlocks its controls at the next job opened. Event unlocks are added when the UI calls
`unlocksForTrigger(name)`.

Always visible (valid `point` targets from 0.0): `card`, `editor`, `memory`, `digits`, `run`,
`result`, `menu`, `notes`.

> **Changed December 2026: no job is locked.** Every job of every chapter is open from the
> start, and the board shows all chapters with the first unsolved required job outlined.
> `chapterOpen()` and `jobOpen()` always return true and `jobState()` is `'open'` or `'solved'`.
> Visibility is unchanged in form: opening a job adds `unlocksThrough(job.id, order)` to
> `save.ui.unlocked`, so a job opened out of order shows every control scheduled up to it
> (notes two at a time, the rest folded) and a player who goes in order sees the same gentle
> start. A library routine whose job the player has not solved is the Bureau's sealed reference
> routine (`progress.libraryEntry()`, library version 0), so nothing has to be skipped; the
> skip dialog, the *Skip this job…* links and the `skipped` state are gone (old saves keep the
> flag; it is read as unsolved). A missing library routine is a compile error only where it is called.

| id | at / on | Gates (anchor) |
|---|---|---|
| `decks` | `total` (0.1) | deck list with pass/fail marks and per-deck reasons |
| `hints` | `total` | hint buttons |
| `jobs` | `total` | `◂ Jobs` button and the job board |
| `manual` | `total` | F1 and Menu → Manual; manual links in syntax boxes. Note: null |
| `skip` | `total` | nothing since December 2026 (every job is open; see the note below). Note: null |
| `step` | `product` (0.2) | STEP button and its keys |
| `tape` | `product` | tape panel and current-line highlight |
| `deck-load` | `table` (0.3) | clicking a deck loads it (anchor `decks`) |
| `drift` | `small-difference` (0.4) | DRIFT button is the anchor; VALUE button and colour scale use `data-ui-gate="drift"` |
| `error` | `small-difference` | ERROR figure (result panel, top bar) |
| `cycles` | `ledger` (0.5 ★) | cycle readout and per-deck cycle limit |
| `library` | `triangle` (1.1) | library line on the card |
| `mask` | `triangle` | note only, masked arrays (anchor `memory`) |
| `figures` | `lower` (1.2) | TIME, SIZE, Bureau figures (moved from 1.1 so Cycles, Time and Size do not land together) |
| `fast` | `lower` | FAST and the speed slider |
| `slots` | `zero` (1.4) | slots A/B/C, ⋯ slot menu, result columns B/C (moved from 1.2) |
| `callable` | `eliminate` (1.3) | *You may call* list, read-only library tab. Placeholders `{routine}`, `{owner}` |
| `call-line` | `eliminate` | call line above memory |
| `board-lines` | `eliminate` | library lines on the job board (hover) |
| `breakpoints` | `zero` (1.4) | breakpoints (anchor `editor`) |
| `immediate` | `small-pivot` (1.5) | immediate line |
| `log` | `small-pivot` | LOG view |
| `tabs` | `standing-order` (1.6) | routine tabs. `{routineCount}`, `{routines}` |
| `int-arrays` | `standing-order` | int/scratch labels in memory (anchor `memory`). `{intArrays}`, `{scratchArrays}` |
| `live-check` | `dominant` (5.1) | paused "if the routine stopped here" check (anchor `result`) |
| `fields` | `relax` (6.1) | field (plate) pictures (anchor `memory`). `{fieldArray}`, `{fieldShape}` |
| `zoom` | on `array-too-large` | − / + zoom |
| `pin` | on `pin-offered` | pin flow, stale marks (anchor `result`). `{routine}` |
| `natives` | on `natives-job` | black-box routine line on the card (anchor `card`). `{native}` |
| `views` | on `views-job` | the pictures panel of a job that declares `views` (§9.4). `{viewTitles}` |
| `memory-hierarchy` | on `store-job` | the Store picture and the store marks on the memory grid, for a job with a `store` cost model (§9.6; anchor `views`). `{storeLines}`, `{storeWords}`, `{storeMiss}` |

Not gated (derived from state instead): matrix display, digits label changes, `acc` row (exists
only when the job has `acc`), LIMIT column (only when a limit exists), board figures, ★ legend,
*Skipped*/*Stale* legends. Unlock ids and job ids are separate namespaces (`fast` the control,
`fast` the job 5.4).

Placeholder values the UI supplies: `routine` (library routine name), `owner` (its job number,
e.g. `1.1`), `routineCount` (word: "two"), `routines` ("factor and solve"), `intArrays`,
`scratchArrays`, `fieldArray` (names in `<code>`), `fieldShape` ("12 × 12"), `native` (name in
`<code>`). The UI agent may reword notes (STYLE.md) but keeps their placeholders' meaning.

---

## 4. Manual section ids

`MANUAL_SECTION_IDS` (`src/ui/manual-sections.js`, re-exported by `src/ui/manual.js`):

`intro`, `numbers`, `shadow`, `sheet`, `names`, `arith`, `arrays`, `control`, `builtins`,
`calls`, `vector`, `acc`, `timing`, `faults`, `console`, `scoring`, `bulletins`.

`showManual(app, id)` opens the manual scrolled to section `id` (anchor `#m-<id>`). The ids are
frozen: the manual agent may rewrite titles and text and add sub-headings, but must not rename,
remove or reorder these ids (`test/interfaces.test.js` checks the list against `manual.js`). New
material goes into an existing section (e.g. `div`/`mod` into `builtins`). A new section id needs
the coordinator.

---

## 5. Result panel rule (fixes ONBOARDING §6.3)

1. The Accepted panel's figures are the job's **acceptance measure**: for the deck in memory, the
   check's verdict `label` with its quantity and tolerance in words; plus ERROR once `error` is
   unlocked, and TIME/SIZE once `figures` is unlocked. Before `error` is unlocked the panel says
   *Accepted* and gives `acceptPlain`.
2. Outputs of the deck in memory are listed as `name = <machine value>`. An **"exact" value
   appears only where `card.reference[<deck name>][<output>]` exists**: `s = 108 · exact 107.5`.
   Otherwise no exact value is shown or implied.
3. The unrounded run (the "shadow" used by DRIFT) is always labelled **"unrounded run of your
   program"**, never "exact", "exact answer" or "true value", wherever it appears (panel, memory
   tooltips, tape, DRIFT legend).
4. `card.acceptedNote`, when present, is the one sentence on the Accepted panel. In Chapter 0 the
   panel says "Accepted." with no library language unless `acceptedNote` provides it.

---

## 6. Worked example: 0.2 PRODUCT

Illustrative wording (the ch0+ch1 agent writes the final text to STYLE.md); the shapes,
ids, conditions and arithmetic are binding. Deck `three items` per ONB §7.2: tape 2.50 × 1.11 =
2.775 → 2.78, 1.20 × 4.05 = 4.86, 3.00 × 0.333 = 0.999, 2.78 + 4.86 = 7.64, 7.64 + 0.999 = 8.639
→ 8.64. The exact inner product is 2.775 + 4.86 + 0.999 = 8.634.

```js
export const product = {
  id: 'product', chapter: 0, order: 2, title: 'PRODUCT',
  brief: card({
    ret: `Return <code>s</code> = x[0]&middot;y[0] + x[1]&middot;y[1] + &hellip; + x[n &minus; 1]&middot;y[n &minus; 1].`,
    given: `<code>x</code> and <code>y</code>, two vectors of <code>n</code> numbers each (1 &le; n &le; 20; <code>n</code> is the length of <code>x</code>), none larger than 1000 in size.`,
    accept: `|s &minus; exact value| &le; ${DOT_TOL} &times; (|x[0]&middot;y[0]| + &hellip; + |x[n &minus; 1]&middot;y[n &minus; 1]|).`,
    acceptPlain: `<code>s</code> must be within 2 % of the exact value, measured against the sum of the sizes of the products.`,
    note: `Once accepted, this routine is filed in the library as <code>s = inner(x, y)</code>.`,
    from: 'Stores Department, valuation',
    body: `<p>Two columns: quantities held, and the price of each item. We need the value of the stock.</p>`,
    acceptedNote: `Later jobs can call this as <code>s = inner(x, y)</code>.`,
    reference: { 'three items': { s: '8.634' } },          // optional; hand-written deck only
    // no `budget`: PRODUCT's only limit is the cyclesPerTest guard
  }),
  hints: [ /* unchanged structure: 2–3 HTML strings */ ],
  notes: {
    syntax: [
      { id: 'compound-assign', manual: 'names',
        html: `<code>+=</code>, <code>-=</code>, <code>*=</code> and <code>/=</code> are shorthand: <code>t += a</code> means <code>t = t + a</code>.`,
        code: `t = 0\nfor i in range(n):\n    t += 2 * x[i]        # the same as  t = t + 2 * x[i]\nreturn t` },
    ],
    steps: [
      { html: `Write the routine, then press STEP instead of RUN.`,
        point: 'step',
        done: { on: 'step', source: '\\S' } },
      { html: `Keep pressing STEP and watch the tape. Each multiplication and addition shows its exact result, then the 3-digit number stored.`,
        point: 'tape',
        done: { on: 'step', rounded: true } },
      { html: `Press RUN to finish this deck and check the others.`,
        point: 'run',
        done: { on: 'checked', accepted: true } },
    ],
    tips: [
      { id: 'unset-s', on: 'fault', kind: 'unassigned',
        html: `<code>s</code> has no value until you assign one. Set it to 0 before the loop.` },
    ],
  },
  /* precision, routines, tests (first deck 'three items'), check, limits, par, solutions … */
};
```

How it plays: opening 0.2 unlocks `step` and `tape` (notes in *New in this job*, coach mark on
STEP, but step 1's mark has priority and also points at STEP). Step 1 ticks on the first STEP
with a non-empty program; the same `step` event is then tested against step 2, which ticks only
if that statement stored a rounded result (on `three items`, the first product 2.775 → 2.78). If
the player presses RUN first and is accepted, steps 1–3 are all marked done and no `after-accept`
tip exists, so nothing more shows. A `fault` of kind `unassigned` (no `s = 0`) shows the tip once.
On acceptance the panel shows `s = 8.64 · exact 8.634` for `three items`, the ERROR figure is
not shown yet (unlocks at 0.4), and `acceptedNote` is the panel's sentence.

---

## 7. Things agents must not do

- Job agents: never reference an unlock id in job data except as `point`; never write unlock
  notes; never rename routine/param/job ids; rename decks only per ONB §6.5 and update `failsOn`,
  hints and `point: 'deck:…'` together.
- UI agent: never read `job.brief` as a string except through `cardToHtml`/`cardText` (string
  briefs: fixture only); render jobs whose `notes` is absent; never hard-code job ids for steps.
- Manual agent: never change `MANUAL_SECTION_IDS` or the `{ id, title, html, feature }` shape.

---

## 8. Decisions made here (resolving ONBOARDING ambiguities)

1. **Card fields.** The task field is `ret` (no `task` alias). `acceptedNote` and `reference` live on
   the card, not the job (PLAN Step 0; ONB §6.3 said "job's `acceptedNote` field"). `job.reference`
   already means the Bureau's routine sources in the engine (`runner.js:64`), so exact values are
   only ever `job.brief.reference`.
2. **`reference` shape**: `{ deckName: { output: string|number } }`, hand-written decks only.
3. **Formula expanded** from 0.4 onward in campaign order (ONB §7.4 "0.4 on, and every job with a
   budget"; every budgeted job is after 0.4), or whenever `acceptPlain` is missing.
4. **Syntax ids** are campaign-unique, with the canonical table in §2.6; extra items `<jobId>:<name>`.
   ONB's 0.1 "The manual (F1) lists the whole order code." goes in the 0.1 syntax `html`.
   ONB §5.2's 6.1 item is split into `return` (control) and `div-mod` (builtins) so each has one
   manual link.
5. **`code` is plain text**, `html` is HTML; placeholders only in step/tip HTML, values escaped.
6. **`source` regex**: no flags, tested against all routines joined with `\n`, usable with any event.
7. **Field semantics**: strict equality everywhere except `source` (regex) and `count` (≥). Hint
   `k` is 1-based, deck `index` 0-based, lines 1-based.
8. **`run` fires for every deck the check runs**, unanimated ones included; this is what lets 0.3's
   tip on `old numbers in y` work. Event order is fixed in §2.2.
9. **New `restart` event** so the `needs` rewind has a defined trigger; rewind points to the nearest
   earlier step with `done.on === 'checked'`.
10. **`afterAccept` tip** is a tip with `on: 'after-accept'`, a controller pseudo-event.
11. **Variants** replace `html`; `when.out` compares exact machine values.
12. **`button`** on `next` steps carries the label and optional `goto: 'next-job'` (0.0 step 3,
    *Next job ▸*).
13. **Only state key is `view`.** More need the coordinator.
14. **Tips persist as "shown"**, not "dismissed"; an undismissed tip is not restored on reopen.
15. **Steps on an already-accepted job** open as done.
16. **Manual gating**: the `manual` unlock (0.1) also hides manual links in syntax boxes, so 0.0's box
    has no manual link; the 0.1 syntax sentence introduces it.
17. **Job-specific unlock notes** (tabs, int/scratch arrays, field picture, callable) are
    generalised with placeholders, because a skipped job moves the note to a later job where the
    original names may be wrong.
18. **`drift`** gates VALUE, DRIFT and the scale; DRIFT is the anchor. **LOG** is its own id (1.5).
19. **Cycle readout** `at: 'ledger'` alone: the index rule gives it to 1.1 for players who skip 0.5.
20. **Reserved id** `memory-hierarchy` for the later cache chapter: superseded by §9.3. The drum
    track uses the id, on the trigger `store-job`; no id is reserved now.
21. **`budget` card field** added (not in PLAN's list): budgets such as LEDGER's per-deck
    `cycleCap` cannot be derived from `job.limits`, and the collapsed card must keep them.
    Some contractual limits are stored in `limits.cyclesPerTest`, so the job author, not the UI,
    decides what is a budget.
22. **`checked` with `failedDeck: null` and `accepted: false`** covers whole-run rejections
    (TIME/SIZE limits); it establishes `run`, not `failed-run`.
23. **Fault kinds** are the engine's actual identifiers (§2.2); ONBOARDING's `cap` is `cycle-cap`.
24. **Event processing order and the `after-accept` criterion** are fixed in §2.5.
25. **Implicit string conversion of a card throws**, so a missed migration fails loudly instead of
    testing "[object Object]".

Left to the implementing agents (not interfaces): visual design of every element; exact wording
of unlock notes (keep placeholders); listing of array outputs in the result panel (scalar outputs
must be listed; the "exact" rule in §5 applies to whatever is listed).

---

## 9. Expansion: tracks, navigation, views, limit rows (step B′ of `docs/EXPANSION.md`)

Status: built and binding for wave 1 chapter agents, 2026-12-04. Owner: the UI agent. Code:
`src/ui/progress.js` (scopes, unlock rule), `board.js`, `views.js` (the panel), `view-model.js`
(what each kind draws; pure, tested in `test/ui-logic.test.js`), `engine-adapter.js` (every engine
field marked **assumed** below is read there and nowhere else; while the engine does not supply
one, the row or picture that needs it is absent). `src/jobs/ch99-demo.js` is a demonstration
chapter set: `index.html?demo` shows the core with these tracks **in place of** any real ones
(`withDemo`), under its own save key, so the demonstration and the checks that use it do not
change as real tracks arrive. It is deleted when the real tracks cover every view kind.

### 9.1 Chapter and job fields

| Field | On | Type | Meaning |
|---|---|---|---|
| `track` | chapter | string, `/^[a-z][a-z0-9-]*$/`, unique, not `core` | Present: the chapter is a **track**. Absent: the chapter is **Core** (today chapters 0–7). `core` is reserved: it is the scope name of the core. |
| `after` | track chapter, track job | a core chapter number, or a non-empty array of them | Advice only: "Suggested after Chapter 2". A job's `after` **adds to** its chapter's (Subspaces `after: [4, 5]`, a job of it `after: [6]` → that job reads "after Chapters 4, 5 and 6"). Never a lock: every job is open whatever `after` says. Not allowed on a core chapter or a core job; numbers that are not core chapters are an authoring error (`test/interfaces.test.js`, "chapters: track and after are well formed"). |
| `views` | job | array, §9.4 | Pictures drawn beside memory. |

Nothing else about a chapter changes (`number`, `title`, `machine`, `precision`, `intro`). A track's
jobs are numbered `9.1`, `9.2`, … like any chapter's. A chapter number is campaign-unique. The top
bar, the notes column and the board say *Track 9 · Patterns* for a track and *Chapter 3 · Trust*
for a core chapter.

A design that asks for a lock between jobs of a track (track-12: "ladder B unlocks after 12.2")
gets advice instead: the board cannot lock a job (ONBOARDING §1.4, EXPANSION §1). Such a job should
carry the sentence on its card.

### 9.2 Board

Two headed groups, **Core** then **Tracks** (the headings appear only when a track is loaded). The
head of the board has a link, *Go to the 12 tracks*, because the tracks start below the core. A
chapter is drawn in one of three forms:

- **cards**: the chapter that holds the recommended job (§9.3), and the one last worked in while its job is unsolved;
- **tiles**: every other core chapter, and a track the player has opened that is not in hand;
- **line** (tracks only): one row with the track's name, machine and digits (left out under 1100 px
  of width), `3 of 9 done` (always shown), the chip *Suggested after Chapter 2*, and one pip per job (square:
  required; round: optional; filled: accepted; outlined: the recommended job). Clicking the row
  opens it; clicking again folds it. The track in hand starts open. Which tracks the player opened
  or folded is kept while the page is open, not saved.

The chip reads *✓ Chapter 2 done* once every required job of the named chapters is accepted. A job
whose own `after` adds chapters shows `after Ch. 6` on its tile or card and the full sentence in the
description drawer. Every job is a button in every form; `3 of 9 done` counts required jobs.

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

**Controls on entering a track job.** A track job stands in the unlock schedule just after the last
job of its latest `after` chapter (chapter's and job's together; a track with no `after` stands
after Chapter 0). Opening it unlocks every scheduled control up to that point, **plus** the controls
the job itself needs, derived from its definition (`neededBy` in `progress.js`): `cycles` and
`figures` when it has `limits.cycles`, `limits.size`, `limits.stepsStated`, `limits.calls`, an
`allowance`, a `store` or a card `budget`; `library`, `callable`, `call-line` when it has `library`;
`tabs` for two or more routines; `int-arrays`, `mask`, `fields` for such arrays; `step`, `tape`,
`decks`, `deck-load`, `jobs`, `hints`, `manual`, `skip`, `drift`, `error` always. Event unlocks
(`natives`, `views`, `memory-hierarchy`) fire as for any job. Notes arrive two at a time as for any
job opened out of order; the notes for `views` and `memory-hierarchy` come first on a job that has
them, since no earlier job could have given them. Core jobs keep the index rule of §3 unchanged, and visibility only grows.

**Syntax notes.** "Earlier jobs" (whose syntax items are not repeated) are, for a core job, the
core jobs before it; for a track job, the core jobs up to its entry point and the earlier jobs of
its own track. A track never counts on another track.

New unlock ids: `views` (on `views-job`: a job that declares `views` is opened; anchor: the picture
panel; placeholder `{viewTitles}`) and `memory-hierarchy`, no longer reserved (on `store-job`: a job
with a `store` cost model is opened; anchor `views`; placeholders `{storeLines}`, `{storeWords}`,
`{storeMiss}`; gates the store marks on the memory grid). A version-1 save is migrated with the
three event unlocks it always got (`LEGACY_EVENT_UNLOCKS`: zoom, pin, natives), not these.

### 9.4 Views

```js
views: [{ kind: 'spy', title: 'Pattern of L', about: 'One dot for each entry of L that is not zero.',
          data(test, mem, info) { return { cells: mem.L, base: test.pattern }; } }]
```

- `kind`: `spy | heat | trace | plot | ticks | field | store`. `title`: plain text, at most 28
  characters, unique within the job (it is the tab's label). `about`: optional plain text, one or
  two sentences, shown under the tabs. `data`: a function; required except for `store`, where it is
  not called. `viewProblems(views)` in `view-model.js` checks exactly this, and a job whose
  declaration fails it gets no picture panel (a console warning names the problem).
- `data(test, mem, info)` is called in the browser, in float64, whenever the picture is redrawn
  (§9.5). It must be a pure function of its arguments and return within a few milliseconds.
  - `test`: a detached, deep-frozen **copy** of the deck, made for this call. A write throws
    `TypeError`; typed arrays, Maps and Sets inside it are copies too; the deck's functions are
    left out (a view computes from the deck's data, and a function could carry state).
  - `mem`: a fresh plain copy of memory as `check` sees it (API §2.4).
  - `info` (frozen, and everything in it a frozen copy): `{ loaded, p, dims, cycles, steps,
    finished, fault, deck: { name, index }, calls, samples, table, state, returned, published,
    store }`.
    `finished` is false while paused. `fault` is the Fault or null. The rest is **assumed** engine
    data, empty when the engine has none: `calls` `{ name: count }`; `samples`
    `[{ at, call, cycles, values: (number|null)[] }]` in order (whatever shape the engine records,
    the adapter hands views this one: a scalar measure becomes `values: [v]`); `table` the rows a
    driver kept with `ctx.keep`; `state` the natives' per-run state (`{}` when none); `returned`
    the scalars returned so far (`{}`); `published` what a driver handed over with `ctx.publish`
    (null); `store` the store telemetry of §9.6 (null).
- Returning `null` or `undefined` means "nothing to draw yet". Every kind's object may also carry
  `caption` (plain text, put first on the line under the picture, e.g. `'envelope 412 of 500
  allowed'`).
- A view never affects a run: every argument is a copy sharing nothing with the deck or the
  machine, its exceptions are caught, and nothing it returns reaches the engine. A `data` that throws, or returns an object that does not
  fit its kind, shows *No picture: this view could not be drawn from memory as it is now.* with no
  fault and no change to the verdict (`test/ui-logic.test.js`, "views cannot touch the run").

| kind | `data` returns | drawn as |
|---|---|---|
| `spy` | `{ cells: (number\|null)[][], base?: (boolean\|number)[][], threshold?: number, groups?: number[] }` | One dot per entry with `\|a\| > threshold × max\|a\|` (`threshold` default 0, 0 ≤ threshold < 1). `null` is a cell that is not stored: no dot, hatched ground. With `base` (same shape; truthy = in the pattern as sent): dots outside `base` in the warning colour (**new** entries); cells of `base` that are now zero as hollow rings. `groups[j]` (integers ≥ 0, one per column) tints column `j`'s dots by group. Under the picture: `144 not zero · 110 new`. |
| `heat` | `{ cells: (number\|null)[][], log?: boolean, floor?: number, max?: number }` | Magnitude map, paper to green. `log` (default **true**): colour by log₁₀\|a\| from `floor` to `max`; defaults: `max` the largest magnitude present, `floor` `max × 10^−(p+2)`. Zero and anything below `floor` is plain paper; non-finite entries are hatched and counted (`2 entries are not numbers`). `log: false`: linear in \|a\|/`max`. |
| `field` | `{ cells: (number\|null)[][], scale?: number }` | Signed map: positive green, negative ink, depth by \|a\|/`scale` (default the largest magnitude). |
| `trace` | `{ series: [{ label, from: 'samples' \| number[], channel?, faint? }], logy?, x?: 'calls' \| 'cycles', floor?, lines?, xlabel?, ylabel?, compare? }` | Lines against the sample's call number (or its cycle count with `x: 'cycles'`). `from: 'samples'` takes `values[channel]` of each sample (`channel` defaults to the series' position); `from: number[]` is drawn against 1, 2, 3, …. A `null`, `NaN` or missing value breaks the line. |
| `plot` | `{ x: number[], series: [{ label, y: number[], faint? }], logx?, logy?, points?, floor?, lines?, xlabels?: string[], select?, xlabel?, ylabel?, compare? }` | Series against `x`. `points: true` draws marks without joining them (x need not be sorted). `xlabels` (same length as `x`) makes the axis categorical: positions evenly spaced, labels as given. `select: true` shows one series at a time with a switch under the picture; a series with no values yet keeps the switch. |
| `ticks` | `{ truth: number[], marks: number[], log?, window?: [lo, hi], stack? }` | An axis with `truth` as tall ticks and `marks` as dots above it. Dots closer than one dot width are stacked (`stack: false` overlays them) and a stack of two or more shows its count (`×3`). Marks outside `window` are counted at the ends (`◂ 2`), not drawn. At most 2 000 of each. |
| `store` | nothing (`data` is not called) | §9.6. |

Shared options of `trace` and `plot`: `logy` / `logx`: a log₁₀ axis. On a log y axis with a stated
`floor`, the floor is the bottom of the axis exactly, and values at or below it (zero and negatives
included) are drawn **on** the bottom line as hollow marks; the line under the picture says so
(`11 values at or below 1 × 10⁻⁹ are drawn hollow on the bottom line`). With no `floor` the axis
goes down to the decade at or under the smallest positive value, at most 16 decades under the
largest, and only zero, negatives and anything under that limit are hollow. On a log x
axis, points with x ≤ 0 are left out and counted. A log axis over less than a decade and a half
(inputs between 0.5 and 2) hugs the data, with ticks at 1, 2 and 5. `lines: [{ y, label? }]`:
horizontal dashed rules (a tolerance, a band); the y axis always includes them. `faint: true`: a
reference series, drawn thin and grey. `compare: false` turns off the comparison of §9.5.

Colours: ink, green, brass and grey for series; warm colours only for numerical trouble (new
entries of a `spy`). Light and dark themes read the same tokens as the memory panel.

Large data. A grid larger than the panel has pixels for is **binned**: `b × b` entries to one cell,
`b` the smallest integer that fits. A `spy` bin is *new* if any entry in it is new, else *not zero*
if any is; a `heat` or `field` bin shows the entry of largest magnitude. The line under the picture
says `1 dot = 4 × 4 entries`; counts are always of entries. A series longer than the panel is wide
is drawn as the lowest and highest point of each pixel column, so no spike is lost. Limits: grids
up to 400 × 400 and series (or samples) up to 200 000 points; beyond that the panel shows *No
picture*.

Empty and odd data: `null`, an empty grid or series, or all `null`: *Nothing to draw yet.* An
all-zero `spy`: an empty frame and `0 not zero`. An all-zero `heat` or `field`: plain paper and
`all zero`. Ragged rows, non-arrays, non-numbers (other than `null`), mismatched lengths, a bad
option (`floor: -1`): *No picture*.

Each canvas carries its title and the line under it as its accessible label; pointing at a cell or
a point shows its indices and value.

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
  | idle or paused (STEP, a breakpoint, an immediate line, a deck loaded, restart) | at once, each time the state changes |
  | RUN at a watchable speed | at most four times a second |
  | FAST, the check of the other decks, a seek | none: the last picture stays, dimmed, until the machine stops; then one redraw |
  | after a fault | memory as it stopped; the line under the picture ends *Stopped by a fault.* |
  | the program does not compile | the picture is drawn from the deck as loaded (nothing has run); when no deck can be loaded either: *No picture: the program does not compile, so nothing has run.* |

  A `data` call that took more than 30 ms is not repeated during a RUN until the machine stops. A
  picture that is not on screen (folded, or behind memory in a low window) is not computed. A resize
  or a change of theme repaints from the data already computed, without calling `data`.
- **Comparison (`trace`, `plot`, `store`).** The dashed line is *the last finished run of a
  different program on the same deck, in this visit to the slot*. Precisely: when a run of deck d
  that executed at least one statement finishes (accepted, rejected or faulted; by STEP, RUN or
  FAST, or as the deck a check leaves in memory), its series are stored for d with the program's
  identity (the hash of the sources and the library versions). The last four records per deck are
  kept; a record of the same program as the newest replaces it. The comparison drawn is the most
  recent record whose identity differs from the program now in the editor; so editing back to an
  earlier program compares against the one in between, and re-running the same program keeps the
  comparison. Only series with a label the current picture also has are drawn, dashed and grey,
  named *…, previous program* in the legend. A run that was stopped part-way, or changed by an
  immediate line, stores nothing; runs inside a check other than the one left in memory store
  nothing. Nothing is saved: leaving the job, reloading, or switching slot forgets it. For `store`
  the comparison is one column, *Previous program*, of fetches per array.

### 9.6 The `store` view (Track 10) — telemetry **assumed**

The adapter expects, from `run.store()` (or `run.store`) while a run is in memory, and from
`DeckResult.store` after it:
`{ lines, words, miss, layout: [{ name, base, rows, perRow, lines }], resident: [lineId…] (least
recently used first), fetches: number[] (per line id), misses, calls: [{ routine, byArray:
{ name: misses }, completed }], lastTouches: [{ line, hit, evicted? }] (tracing only) }`. A line id
is `base + row × perRow + ⌊column / words⌋`. Only `layout`, `resident`, `fetches`, `lines`, `words`
and `miss` are required.

The panel (DOM, not a canvas) shows: lines fetched, drum cycles (`misses × miss`), arithmetic
cycles (`cycles − drum`, when the engine's cycle count includes the drum) and cycles against the
deck's allowance; the fast store's lines, newest first, each labelled `A row 17 · 8–15` with its
array's colour, the next to leave marked, empty places shown; per array `fetched` and `lines`, with
the previous program's count (§9.5); *Fetches* switches the list to one cell per line of each array,
tinted by how often it was fetched (log scale, 1 to the largest count); with more than one
driver-level call, `Call 2 of 3` steps through them; *Last access* says which line was fetched or
found and which went back. On the memory grid, whenever the job has a `store` and the machine is
not running flat out: resident lines are underlined, and the lines the last statement touched are
outlined, green for a line that was there and red for one that was fetched (only where the array is
drawn cell by cell).

### 9.7 Limit rows (deck list, top bar, status line)

A row exists only when the job states the limit. `limitRows(job, deck, used)` in the adapter gives
them; all engine fields but `cycleCap`, `stepCap` and fault kind `step-cap` are **assumed**.

| Row | Exists when | Limit | Used |
|---|---|---|---|
| Cycles | the deck has an allowance, else a `cycleCap` | `deck.allowance ?? job.allowance(deck.dims)`, else `deck.cycleCap`. With an allowance the cap behind it (a guard several times larger) is not shown. `limits.cyclesPerTest` is never shown: a contractual budget is on the card (decision 21). | `run.vm.cycles`; `result.cycles` |
| Steps | `job.limits.stepsStated === true` | `deck.stepCap ?? limits.stepsPerTest` | `run.vm.steps`; `result.steps` |
| Calls, one row per name | `deck.calls ?? job.limits.calls` (`{ name: limit }`) | that number | `run.calls` / `result.calls` (`{ name: count }`); a name not called yet counts 0 |

Where they are shown, once `cycles` is unlocked:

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
  - over a call quota (fault `call-quota`, **assumed**): the engine's message;
  - **over allowance** (`result.overAllowance`, no fault; **assumed**): *TIME 69 032 is over this
    deck's allowance of 53 529 cycles. The answer itself passed: error 0.25 of the 1 allowed.* or
    *… The answer did not pass either: …* with the check's own reason. Whether the answer passed is
    `result.checkOk` when the engine gives it, else `result.error ≤ 1`.
