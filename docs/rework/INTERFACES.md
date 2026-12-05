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
| `memory-hierarchy` | reserved | the later cache / memory-hierarchy chapter (PLAN "Later"). Never visible. |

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
20. **Reserved id** `memory-hierarchy` for the later cache chapter; never visible, never unlocked.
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
